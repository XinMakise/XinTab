import { useSyncExternalStore } from "react";

import {
  fetchLatestRelease,
  findReleaseZipUrl,
  isNewerVersion,
  normalizeVersion,
  UpdateCheckError,
  type GithubRelease,
  type UpdateCheckErrorKind,
} from "../lib/githubReleases";
import { readUpdateCache, writeUpdateCache, type UpdateCache } from "../lib/updateCache";
import {
  clearUpdateCooldown,
  readUpdateCooldown,
  writeUpdateCooldown,
} from "../lib/updateCooldown";

/**
 * 手动「立即检查更新」的最小间隔。
 *
 * 纯手动模式下不存在自动请求，这个冷却只为挡住误双击；
 * 真正的长退避交给 `updateCooldown`（限流按 GitHub 给的恢复时间）。
 */
const MANUAL_CHECK_COOLDOWN_MS = 5_000;

/** 被限流但拿不到恢复时间时的兜底冷却。 */
const RATE_LIMIT_FALLBACK_COOLDOWN_MS = 60_000;

/**
 * 非限流类失败（断网、超时、响应格式异常）的重试间隔。
 *
 * 纯手动模式下不需要长时间退避（不会有自动请求把配额烧掉），
 * 一分钟足够挡住"失败后立刻狂点"。
 */
const FAILURE_BACKOFF_MS = 60_000;

/** 构建期由 vite define 注入；`typeof` 兜底避免在未注入的环境里抛 ReferenceError。 */
export const CURRENT_VERSION =
  typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0";

export type UpdateStatus = "idle" | "checking" | "ready" | "error";

export type UpdateState = {
  status: UpdateStatus;
  latestVersion: string | null;
  releaseUrl: string | null;
  downloadUrl: string | null;
  publishedAt: string | null;
  notes: string | null;
  /** 最近一次**成功**拿到数据的时间；检查失败时不会被覆盖。 */
  checkedAt: number | null;
  error: string | null;
  /** 失败原因分类；界面据此区分「被限流」和「真的没查到」。 */
  errorKind: UpdateCheckErrorKind | null;
  /** 早于这个时间点不允许再手动检查（限流恢复时间 / 手动间隔冷却）。 */
  cooldownUntil: number | null;
};

const INITIAL_STATE: UpdateState = {
  status: "idle",
  latestVersion: null,
  releaseUrl: null,
  downloadUrl: null,
  publishedAt: null,
  notes: null,
  checkedAt: null,
  error: null,
  errorKind: null,
  cooldownUntil: null,
};

let state: UpdateState = INITIAL_STATE;
const listeners = new Set<() => void>();

function setState(next: UpdateState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function toCache(release: GithubRelease): UpdateCache {
  return {
    checkedAt: Date.now(),
    latestVersion: normalizeVersion(release.tag_name),
    releaseUrl: release.html_url,
    downloadUrl: findReleaseZipUrl(release),
    publishedAt: release.published_at ?? null,
    notes: release.body ?? null,
  };
}

function fromCache(cache: UpdateCache, cooldownUntil: number | null = null): UpdateState {
  return {
    status: "ready",
    latestVersion: cache.latestVersion,
    releaseUrl: cache.releaseUrl,
    downloadUrl: cache.downloadUrl,
    publishedAt: cache.publishedAt,
    notes: cache.notes,
    checkedAt: cache.checkedAt,
    error: null,
    errorKind: null,
    cooldownUntil,
  };
}

let inFlight: Promise<void> | null = null;

/**
 * 只读本地缓存，不发任何网络请求。
 *
 * 设置面板打开时调用：让用户看到"上次检查到哪个版本、什么时候查的"，
 * 而打开新标签页、打开设置面板都不会消耗 GitHub 配额。
 *
 * 如果上次检查失败且退避还没结束，会把失败态一起恢复出来——否则界面会
 * 在旧缓存上错误地宣称"已是最新版本"。
 */
export async function loadCachedUpdateState(): Promise<void> {
  if (inFlight) return;

  try {
    const [cached, persisted] = await Promise.all([readUpdateCache(), readUpdateCooldown()]);
    const now = Date.now();

    if (persisted && persisted.cooldownUntil > now) {
      setState({
        ...(cached ? fromCache(cached, persisted.cooldownUntil) : state),
        status: "error",
        error: persisted.error,
        errorKind: persisted.kind,
        cooldownUntil: persisted.cooldownUntil,
      });
      return;
    }

    if (cached && !state.latestVersion) {
      setState(fromCache(cached, null));
    }
  } catch {
    // 读不到缓存就保持 idle，界面会提示"还没有检查过版本信息"。
  }
}

/**
 * 从 GitHub Releases 检查新版本。
 *
 * 放在模块级 store 而不是组件 hook 里：设置面板读取结果、按钮触发请求，
 * 两处共用同一份状态才不会出现重复请求。
 *
 * 注意：只有 `force: true`（用户点击按钮）才会真正发起网络请求。
 * 失败一律静默——网络不通不该影响新标签页的正常使用。
 */
export function checkForUpdate({ force = false }: { force?: boolean } = {}): Promise<void> {
  if (inFlight) return inFlight;

  // 更新检查只在用户主动点击「立即检查更新」时发起请求。
  // 非手动调用退化为"只读本地缓存"，不产生任何网络请求——这样即使将来
  // 有人在启动流程里又加回一次调用，也不会悄悄消耗 GitHub 配额。
  if (!force) return loadCachedUpdateState();

  inFlight = (async () => {
    const startedAt = Date.now();
    try {
      // 退避记录优先于一切：恢复时间由 GitHub 给出，硬点只会再换来一个 403。
      const persisted = await readUpdateCooldown();
      if (persisted && startedAt < persisted.cooldownUntil) {
        setState({
          ...state,
          status: "error",
          error: persisted.error,
          errorKind: persisted.kind,
          cooldownUntil: persisted.cooldownUntil,
        });
        return;
      }

      // 先落盘"最近尝试时间"，便于排查"上一次检查是什么时候"。
      await writeUpdateCooldown({
        cooldownUntil: 0,
        kind: null,
        error: "",
        lastAttemptAt: startedAt,
      });

      setState({
        ...state,
        status: "checking",
        error: null,
        cooldownUntil: startedAt + MANUAL_CHECK_COOLDOWN_MS,
      });

      const release = await fetchLatestRelease();
      const cache = toCache(release);
      await writeUpdateCache(cache);
      await clearUpdateCooldown();
      // 成功后保留短暂冷却：避免误双击连发请求。
      setState(fromCache(cache, Date.now() + MANUAL_CHECK_COOLDOWN_MS));
    } catch (error) {
      // 失败时保留上一次成功的结果（latestVersion / checkedAt），只是把状态标成 error：
      // 界面上必须能让用户看出「这次没查成功」，而不是继续宣称已是最新版本。
      const isRateLimited = error instanceof UpdateCheckError && error.kind === "rate-limited";
      const retryAt = isRateLimited ? (error as UpdateCheckError).retryAt : null;
      const kind = error instanceof UpdateCheckError ? error.kind : null;
      const message = error instanceof Error ? error.message : "检查更新失败";
      const cooldownUntil = isRateLimited
        ? (retryAt ?? Date.now() + RATE_LIMIT_FALLBACK_COOLDOWN_MS)
        : Date.now() + FAILURE_BACKOFF_MS;

      setState({
        ...state,
        status: "error",
        error: message,
        errorKind: kind,
        cooldownUntil,
      });

      // 失败也要落盘：否则新标签页读不到退避，会立刻再发起一次请求。
      await writeUpdateCooldown({
        cooldownUntil,
        kind,
        error: message,
        lastAttemptAt: startedAt,
      });
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

export function subscribeUpdateState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getUpdateState(): UpdateState {
  return state;
}

function getServerSnapshot(): UpdateState {
  return INITIAL_STATE;
}

/** 订阅更新检查结果；`checkNow` 跳过缓存强制重查。 */
export function useUpdateCheck() {
  const snapshot = useSyncExternalStore(
    subscribeUpdateState,
    getUpdateState,
    getServerSnapshot,
  );

  return {
    ...snapshot,
    currentVersion: CURRENT_VERSION,
    hasUpdate: snapshot.latestVersion
      ? isNewerVersion(snapshot.latestVersion, CURRENT_VERSION)
      : false,
    checkNow: () => checkForUpdate({ force: true }),
  };
}

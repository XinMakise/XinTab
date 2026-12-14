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

/**
 * 至少间隔 24 小时才重新请求。
 *
 * GitHub 未认证 API 限流是 60 次/小时/IP，而新标签页打开频率极高，
 * 不做节流会直接把配额打满。
 */
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

/**
 * 手动「立即检查更新」的最小间隔。
 *
 * 手动检查走的是 `force`，会跳过 24 小时缓存；连点几下就能把未认证配额
 * （60 次/小时/IP）打满，之后一小时全是 403。按钮层面直接冷却，比事后报错好。
 */
const MANUAL_CHECK_COOLDOWN_MS = 30_000;

/** 被限流但拿不到恢复时间时的兜底冷却。 */
const RATE_LIMIT_FALLBACK_COOLDOWN_MS = 60_000;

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
 * 从 GitHub Releases 检查新版本。
 *
 * 放在模块级 store 而不是组件 hook 里：检查要在应用启动时静默跑一次，
 * 而设置面板只是读取结果，两处共用同一份状态才不会出现重复请求。
 *
 * 失败一律静默——网络不通不该影响新标签页的正常使用。
 */
export function checkForUpdate({ force = false }: { force?: boolean } = {}): Promise<void> {
  const coolingDown = state.cooldownUntil !== null && Date.now() < state.cooldownUntil;
  // 冷却期内的手动点击直接忽略：放行只会白烧一次配额，再换来一个 403。
  if (force && coolingDown) return Promise.resolve();
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      if (!force) {
        const cached = await readUpdateCache();
        if (cached && Date.now() - cached.checkedAt < CHECK_INTERVAL_MS) {
          setState(fromCache(cached, state.cooldownUntil));
          return;
        }
      }

      setState({
        ...state,
        status: "checking",
        error: null,
        cooldownUntil: force ? Date.now() + MANUAL_CHECK_COOLDOWN_MS : state.cooldownUntil,
      });

      const release = await fetchLatestRelease();
      const cache = toCache(release);
      await writeUpdateCache(cache);
      setState(fromCache(cache));
    } catch (error) {
      // 失败时保留上一次成功的结果（latestVersion / checkedAt），只是把状态标成 error：
      // 界面上必须能让用户看出「这次没查成功」，而不是继续宣称已是最新版本。
      const isRateLimited = error instanceof UpdateCheckError && error.kind === "rate-limited";
      const retryAt = isRateLimited ? (error as UpdateCheckError).retryAt : null;
      setState({
        ...state,
        status: "error",
        error: error instanceof Error ? error.message : "检查更新失败",
        errorKind: error instanceof UpdateCheckError ? error.kind : null,
        // 被限流时按 GitHub 给的恢复时间冷却，拿不到就退到一分钟。
        cooldownUntil: isRateLimited
          ? (retryAt ?? Date.now() + RATE_LIMIT_FALLBACK_COOLDOWN_MS)
          : state.cooldownUntil,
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

import { useSyncExternalStore } from "react";

import {
  fetchLatestRelease,
  findReleaseZipUrl,
  isNewerVersion,
  normalizeVersion,
  UpdateCheckError,
  type GithubRelease,
} from "../lib/githubReleases";
import {
  isUpdateCacheFresh,
  readUpdateCache,
  RATE_LIMIT_BACKOFF_MS,
  writeUpdateCache,
  type UpdateCache,
} from "../lib/updateCache";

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
  checkedAt: number | null;
  error: string | null;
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

function fromCache(cache: UpdateCache): UpdateState {
  return {
    status: "ready",
    latestVersion: cache.latestVersion,
    releaseUrl: cache.releaseUrl,
    downloadUrl: cache.downloadUrl,
    publishedAt: cache.publishedAt,
    notes: cache.notes,
    checkedAt: cache.checkedAt,
    error: null,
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
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      if (!force) {
        const cached = await readUpdateCache();
        if (cached && isUpdateCacheFresh(cached)) {
          setState(fromCache(cached));
          return;
        }
      }

      setState({ ...state, status: "checking", error: null });

      const release = await fetchLatestRelease();
      const cache = toCache(release);
      await writeUpdateCache(cache);
      setState(fromCache(cache));
    } catch (error) {
      // 限流时写退避标记：否则每次打开新标签页都会重试，反而让配额一直不恢复。
      // 保留上次成功的结果，避免把"有更新"的信息冲掉。
      if (error instanceof UpdateCheckError && error.rateLimited) {
        const now = Date.now();
        await writeUpdateCache({
          checkedAt: now,
          retryNotBefore: now + RATE_LIMIT_BACKOFF_MS,
          latestVersion: state.latestVersion,
          releaseUrl: state.releaseUrl,
          downloadUrl: state.downloadUrl,
          publishedAt: state.publishedAt,
          notes: state.notes,
        }).catch(() => {});
      }

      setState({
        ...state,
        status: "error",
        error: error instanceof Error ? error.message : "检查更新失败",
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

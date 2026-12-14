import { callChromeApi, getChrome } from "@/shared/browser/chrome";

/**
 * 更新检查缓存。
 *
 * 刻意存 `chrome.storage.local` 而不是通用的 `storage`（它优先写 sync）：
 * "上次什么时候查过"是设备级状态，同步到其他设备只会让每台设备都被限流。
 */
const UPDATE_CACHE_KEY = "xintab:update-check:v1";

export type UpdateCache = {
  checkedAt: number;
  latestVersion: string | null;
  releaseUrl: string | null;
  downloadUrl: string | null;
  publishedAt: string | null;
  notes: string | null;
};

export async function readUpdateCache(): Promise<UpdateCache | null> {
  const area = getChrome()?.storage?.local;

  if (area?.get) {
    try {
      const items = await callChromeApi<Record<string, unknown>>(
        (done) => area.get([UPDATE_CACHE_KEY], (result) => done(result)),
        "读取更新检查缓存失败",
      );
      const cached = items?.[UPDATE_CACHE_KEY];
      return isUpdateCache(cached) ? cached : null;
    } catch {
      return null;
    }
  }

  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isUpdateCache(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function writeUpdateCache(cache: UpdateCache): Promise<void> {
  const area = getChrome()?.storage?.local;

  if (area?.set) {
    try {
      await callChromeApi<undefined>(
        (done) => area.set({ [UPDATE_CACHE_KEY]: cache }, () => done(undefined)),
        "写入更新检查缓存失败",
      );
    } catch {
      // 写不进缓存只意味着下次会重新请求，不能因此把这次成功的检查判成失败。
    }
    return;
  }

  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // 缓存写不进去只意味着下次会重新请求，不影响功能。
  }
}

function isUpdateCache(value: unknown): value is UpdateCache {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.checkedAt === "number" &&
    (record.latestVersion === null || typeof record.latestVersion === "string")
  );
}

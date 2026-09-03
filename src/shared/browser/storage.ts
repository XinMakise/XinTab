import { getChrome, hasChromeStorageLocal, hasChromeStorageSync } from "./chrome";

// chrome.storage.sync 限制
const SYNC_QUOTA_BYTES_PER_ITEM = 8192; // 单个 key 最大 8KB
const LOCAL_FALLBACK_MARKER = "__xintab_chrome_storage_local__";

export class StorageQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageQuotaError";
  }
}

/**
 * 估算 JSON 序列化后的字节大小
 */
function estimateBytes(value: unknown): number {
  const json = JSON.stringify(value);
  // UTF-8 编码，中文字符约 3 字节
  return new Blob([json]).size;
}

function isLocalFallbackMarker(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as Record<string, unknown>).__xintabStorageLocation === LOCAL_FALLBACK_MARKER
  );
}

function isQuotaError(message: string): boolean {
  // 匹配单项配额 (QUOTA_BYTES_PER_ITEM / MAX_ITEM_SIZE) 与总配额 (QUOTA_BYTES)，
  // 但排除写入频次错误 (MAX_WRITE_OPERATIONS_PER_MINUTE 等)。
  return /QUOTA_BYTES|MAX_ITEM_SIZE/i.test(message);
}

function getBrowserLocalStorageItem<T>(key: string): T | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function getChromeStorageItem<T>(areaName: "sync" | "local", key: string): Promise<T | null> {
  const c = getChrome();
  const area = c?.storage?.[areaName];
  if (!area?.get) return null;

  return await new Promise((resolve, reject) => {
    area.get([key], (items) => {
      if (c?.runtime?.lastError) {
        reject(new Error(c.runtime.lastError.message));
        return;
      }
      resolve((items?.[key] as T) ?? null);
    });
  });
}

async function setChromeStorageItem<T>(areaName: "sync" | "local", key: string, value: T): Promise<void> {
  const c = getChrome();
  const area = c?.storage?.[areaName];
  if (!area?.set) throw new Error(`chrome.storage.${areaName} 不可用`);

  await new Promise<void>((resolve, reject) => {
    area.set({ [key]: value }, () => {
      if (c?.runtime?.lastError) {
        const msg = c.runtime.lastError.message ?? "存储失败";
        if (isQuotaError(msg)) {
          reject(new StorageQuotaError(`存储配额不足: ${msg}`));
        } else {
          reject(new Error(msg));
        }
        return;
      }
      resolve();
    });
  });
}

async function removeChromeStorageItem(areaName: "sync" | "local", key: string): Promise<void> {
  const c = getChrome();
  const area = c?.storage?.[areaName];
  await new Promise<void>((resolve, reject) => {
    if (!area?.remove) {
      resolve();
      return;
    }
    area.remove([key], () => {
      if (c?.runtime?.lastError) {
        reject(new Error(c.runtime.lastError.message ?? "删除存储数据失败"));
        return;
      }
      resolve();
    });
  });
}

async function setChromeLocalFallback<T>(key: string, value: T): Promise<void> {
  if (!hasChromeStorageLocal()) {
    throw new StorageQuotaError(
      `数据过大 (${Math.round(estimateBytes(value) / 1024)}KB)，超过 chrome.storage.sync 单项限制 (8KB)。`,
    );
  }

  await setChromeStorageItem("local", key, value);
  try {
    await setChromeStorageItem("sync", key, {
      __xintabStorageLocation: LOCAL_FALLBACK_MARKER,
    });
  } catch {
    await removeChromeStorageItem("sync", key);
  }
}

export const storage = {
  async get<T>(key: string): Promise<T | null> {
    if (hasChromeStorageSync()) {
      const synced = await getChromeStorageItem<T | Record<string, unknown>>("sync", key);
      if (isLocalFallbackMarker(synced)) {
        return await getChromeStorageItem<T>("local", key);
      }
      if (synced !== null) return synced as T;
      if (hasChromeStorageLocal()) {
        return await getChromeStorageItem<T>("local", key);
      }
      return null;
    }

    return getBrowserLocalStorageItem<T>(key);
  },

  async set<T>(key: string, value: T): Promise<void> {
    if (hasChromeStorageSync()) {
      const bytes = estimateBytes(value);
      if (bytes > SYNC_QUOTA_BYTES_PER_ITEM) {
        await setChromeLocalFallback(key, value);
        return;
      }

      try {
        await setChromeStorageItem("sync", key, value);
        if (hasChromeStorageLocal()) {
          await removeChromeStorageItem("local", key);
        }
      } catch (error) {
        if (!(error instanceof StorageQuotaError)) throw error;
        await setChromeLocalFallback(key, value);
      }
      return;
    }

    // localStorage 通常有 5MB 限制
    try {
      const json = JSON.stringify(value);
      localStorage.setItem(key, json);
    } catch (e) {
      if (e instanceof DOMException && e.name === "QuotaExceededError") {
        throw new StorageQuotaError("localStorage 存储空间不足");
      }
      throw e;
    }
  },

  /**
   * 删除指定 key
   */
  async remove(key: string): Promise<void> {
    if (hasChromeStorageSync()) {
      await removeChromeStorageItem("sync", key);
      if (hasChromeStorageLocal()) {
        await removeChromeStorageItem("local", key);
      }
      return;
    }
    localStorage.removeItem(key);
  },
};

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ChromeLike } from "@/shared/browser/chrome";
import { StorageQuotaError, storage } from "@/shared/browser/storage";

const chromeHost = globalThis as typeof globalThis & { chrome?: ChromeLike };
const originalChrome = chromeHost.chrome;

function setGlobalChrome(chrome: ChromeLike | undefined) {
  if (chrome === undefined) {
    delete chromeHost.chrome;
    return;
  }

  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    writable: true,
    value: chrome,
  });
}

function createChromeStorageMock(): {
  chrome: ChromeLike;
  localStore: Record<string, unknown>;
  syncStore: Record<string, unknown>;
} {
  const localStore: Record<string, unknown> = {};
  const syncStore: Record<string, unknown> = {};

  const createArea = (store: Record<string, unknown>) => ({
    get: (keys: string[] | string, cb: (items: Record<string, unknown>) => void) => {
      const requestedKeys = Array.isArray(keys) ? keys : [keys];
      const result: Record<string, unknown> = {};

      for (const key of requestedKeys) {
        if (key in store) {
          result[key] = store[key];
        }
      }

      cb(result);
    },
    set: (items: Record<string, unknown>, cb: () => void) => {
      Object.assign(store, items);
      cb();
    },
    remove: (keys: string[], cb: () => void) => {
      for (const key of keys) {
        delete store[key];
      }
      cb();
    },
  });

  const chrome: ChromeLike = {
    runtime: {},
    storage: {
      local: createArea(localStore),
      sync: createArea(syncStore),
    },
  };

  return { chrome, localStore, syncStore };
}

beforeEach(() => {
  localStorage.clear();
  setGlobalChrome(undefined);
});

afterEach(() => {
  localStorage.clear();
  setGlobalChrome(originalChrome);
});

describe("storage", () => {
  it("reads and writes localStorage when chrome sync is unavailable", async () => {
    await storage.set("prefs", { theme: "light" });

    expect(localStorage.getItem("prefs")).toBe(JSON.stringify({ theme: "light" }));
    await expect(storage.get<{ theme: string }>("prefs")).resolves.toEqual({ theme: "light" });

    await storage.remove("prefs");

    expect(localStorage.getItem("prefs")).toBeNull();
  });

  it("returns null for invalid localStorage JSON", async () => {
    localStorage.setItem("broken", "{");

    await expect(storage.get("broken")).resolves.toBeNull();
  });

  it("uses chrome.storage.sync when available", async () => {
    const { chrome, syncStore } = createChromeStorageMock();
    setGlobalChrome(chrome);

    await storage.set("prefs", { theme: "dark" });
    await expect(storage.get<{ theme: string }>("prefs")).resolves.toEqual({ theme: "dark" });

    expect(syncStore.prefs).toEqual({ theme: "dark" });

    await storage.remove("prefs");

    expect(syncStore.prefs).toBeUndefined();
  });

  it("falls back to chrome.storage.local when a chrome sync item exceeds the per-item limit", async () => {
    const { chrome, localStore, syncStore } = createChromeStorageMock();
    setGlobalChrome(chrome);

    const oversizedPayload = { value: "中".repeat(4000) };

    await storage.set("oversized", oversizedPayload);

    expect(localStore.oversized).toEqual(oversizedPayload);
    expect(syncStore.oversized).toEqual({
      __xintabStorageLocation: "__xintab_chrome_storage_local__",
    });
    await expect(storage.get("oversized")).resolves.toEqual(oversizedPayload);
  });

  it("falls back to chrome.storage.local when the sync total quota is exceeded", async () => {
    const { chrome, localStore, syncStore } = createChromeStorageMock();
    const originalSyncSet = chrome.storage!.sync!.set;
    let syncSetCalls = 0;
    chrome.storage!.sync!.set = (items, callback) => {
      syncSetCalls += 1;
      if (syncSetCalls === 1) {
        chrome.runtime!.lastError = { message: "QUOTA_BYTES quota exceeded" };
        callback();
        delete chrome.runtime!.lastError;
        return;
      }
      originalSyncSet(items, callback);
    };
    setGlobalChrome(chrome);

    const payload = { theme: "dark" };

    await storage.set("prefs", payload);

    expect(localStore.prefs).toEqual(payload);
    expect(syncStore.prefs).toEqual({
      __xintabStorageLocation: "__xintab_chrome_storage_local__",
    });
    await expect(storage.get("prefs")).resolves.toEqual(payload);
  });

  it("throws StorageQuotaError when a chrome sync item exceeds the limit and local storage is unavailable", async () => {
    const { chrome } = createChromeStorageMock();
    delete chrome.storage?.local;
    setGlobalChrome(chrome);

    const oversizedPayload = { value: "中".repeat(4000) };

    await expect(storage.set("oversized", oversizedPayload)).rejects.toBeInstanceOf(StorageQuotaError);
  });

  it("propagates chrome runtime errors when removing data", async () => {
    const { chrome } = createChromeStorageMock();
    chrome.storage!.sync!.remove = (_keys, callback) => {
      chrome.runtime!.lastError = { message: "remove failed" };
      callback();
      delete chrome.runtime!.lastError;
    };
    setGlobalChrome(chrome);

    await expect(storage.remove("prefs")).rejects.toThrow("remove failed");
  });

  it("does not use local fallback for chrome write-frequency quota errors", async () => {
    const { chrome, localStore } = createChromeStorageMock();
    chrome.storage!.sync!.set = (_items, callback) => {
      chrome.runtime!.lastError = {
        message: "MAX_WRITE_OPERATIONS_PER_MINUTE quota exceeded",
      };
      callback();
      delete chrome.runtime!.lastError;
    };
    setGlobalChrome(chrome);

    await expect(storage.set("prefs", { theme: "dark" }))
      .rejects.toThrow("MAX_WRITE_OPERATIONS_PER_MINUTE quota exceeded");
    expect(localStore.prefs).toBeUndefined();
  });

  it("falls back to local data when the sync read fails", async () => {
    const { chrome, localStore } = createChromeStorageMock();
    localStore.prefs = { theme: "light" };
    chrome.storage!.sync!.get = () => {
      throw new Error("sync unavailable");
    };
    setGlobalChrome(chrome);

    await expect(storage.get("prefs")).resolves.toEqual({ theme: "light" });
  });

  it("rejects with the sync error when both sync and local reads fail", async () => {
    const { chrome } = createChromeStorageMock();
    chrome.storage!.sync!.get = () => {
      throw new Error("sync unavailable");
    };
    chrome.storage!.local!.get = () => {
      throw new Error("local unavailable");
    };
    setGlobalChrome(chrome);

    await expect(storage.get("prefs")).rejects.toThrow("sync unavailable");
  });

  it("keeps a successful sync save when local fallback cleanup fails", async () => {
    const { chrome, syncStore } = createChromeStorageMock();
    chrome.storage!.local!.remove = (_keys, callback) => {
      chrome.runtime!.lastError = { message: "local cleanup failed" };
      callback();
      delete chrome.runtime!.lastError;
    };
    setGlobalChrome(chrome);

    await expect(storage.set("prefs", { theme: "dark" })).resolves.toBeUndefined();
    expect(syncStore.prefs).toEqual({ theme: "dark" });
  });

  it("propagates marker cleanup failures during local fallback", async () => {
    const { chrome, localStore } = createChromeStorageMock();
    chrome.storage!.sync!.set = (_items, callback) => {
      chrome.runtime!.lastError = { message: "marker write failed" };
      callback();
      delete chrome.runtime!.lastError;
    };
    chrome.storage!.sync!.remove = (_keys, callback) => {
      chrome.runtime!.lastError = { message: "marker cleanup failed" };
      callback();
      delete chrome.runtime!.lastError;
    };
    setGlobalChrome(chrome);
    const oversizedPayload = { value: "中".repeat(4000) };

    await expect(storage.set("oversized", oversizedPayload))
      .rejects.toThrow("marker cleanup failed");
    expect(localStore.oversized).toEqual(oversizedPayload);
  });
});

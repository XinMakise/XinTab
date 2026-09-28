import { afterEach, describe, expect, it, vi } from "vitest";

import {
  callChromeApi,
  getChrome,
  hasChromeBookmarks,
  hasChromeHistory,
  hasChromeStorageLocal,
  hasChromeStorageSync,
  type ChromeLike,
} from "@/shared/browser/chrome";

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

afterEach(() => {
  setGlobalChrome(originalChrome);
});

describe("chrome runtime guards", () => {
  it("returns undefined when chrome is unavailable", () => {
    setGlobalChrome(undefined);

    expect(getChrome()).toBeUndefined();
    expect(hasChromeBookmarks()).toBe(false);
    expect(hasChromeHistory()).toBe(false);
    expect(hasChromeStorageLocal()).toBe(false);
    expect(hasChromeStorageSync()).toBe(false);
  });

  it("detects bookmarks, history, and storage capabilities from the global chrome object", () => {
    const chrome: ChromeLike = {
      bookmarks: {
        getTree: () => {},
      },
      history: {
        search: () => {},
      },
      storage: {
        local: {
          get: () => {},
          set: () => {},
        },
        sync: {
          get: () => {},
          set: () => {},
        },
      },
    };

    setGlobalChrome(chrome);

    expect(getChrome()).toBe(chrome);
    expect(hasChromeBookmarks()).toBe(true);
    expect(hasChromeHistory()).toBe(true);
    expect(hasChromeStorageLocal()).toBe(true);
    expect(hasChromeStorageSync()).toBe(true);
  });

  it("converts callback errors from runtime.lastError into rejected promises", async () => {
    setGlobalChrome({ runtime: { lastError: { message: "权限不足" } } });

    await expect(
      callChromeApi<void>((done) => done(), "读取失败"),
    ).rejects.toThrow("权限不足");
  });

  it("rejects synchronous API errors", async () => {
    await expect(
      callChromeApi<void>(() => {
        throw new Error("调用失败");
      }),
    ).rejects.toThrow("调用失败");
  });

  it("rejects when a callback API never responds", async () => {
    vi.useFakeTimers();
    try {
      const pending = callChromeApi<void>(() => {}, "读取失败", 100);
      const rejection = expect(pending).rejects.toThrow("读取失败：响应超时");
      await vi.advanceTimersByTimeAsync(100);
      await rejection;
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails fast when the requested Chrome method is missing", async () => {
    setGlobalChrome({ bookmarks: { getTree: () => {} } });
    const { removeBookmark } = await import("@/features/bookmarks/lib/chromeBookmarkEditor");

    await expect(removeBookmark("missing")).rejects.toThrow("remove API is not available");
  });
});

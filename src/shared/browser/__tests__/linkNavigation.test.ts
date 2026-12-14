import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  navigateToUrl,
  openExtensionDetailsPage,
  queryFileSchemeAccess,
} from "@/shared/browser/linkNavigation";
import type { ChromeLike } from "@/shared/browser/chrome";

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

type CreateCall = { url: string; active?: boolean };

function buildChrome(options: {
  fileAccess?: boolean | null;
  createBehavior?: "success" | "last-error";
  runtimeId?: string;
} = {}) {
  const calls: CreateCall[] = [];
  const chrome: ChromeLike = {
    runtime: { id: options.runtimeId ?? "ext-id" },
    tabs: {
      create: (props: CreateCall, callback?: (tab: unknown) => void) => {
        calls.push(props);
        if (options.createBehavior === "last-error") {
          chrome.runtime = { ...chrome.runtime, lastError: { message: "Cannot open file" } };
          callback?.({});
          return;
        }
        callback?.({ id: 1 });
      },
    },
  };

  if (options.fileAccess !== null) {
    chrome.extension = {
      isAllowedFileSchemeAccess: (callback?: (isAllowed: boolean) => void) => {
        const allowed = options.fileAccess === true;
        callback?.(allowed);
        return Promise.resolve(allowed);
      },
    };
  }

  return { chrome, calls };
}

let openSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
});

afterEach(() => {
  setGlobalChrome(originalChrome);
  openSpy.mockRestore();
});

describe("linkNavigation", () => {
  it("keeps normal web links on window.open", async () => {
    const { chrome, calls } = buildChrome({ fileAccess: true });
    setGlobalChrome(chrome);

    const result = await navigateToUrl("https://example.com");

    expect(result).toEqual({ status: "opened" });
    expect(openSpy).toHaveBeenCalledWith(
      "https://example.com",
      "_blank",
      "noopener,noreferrer",
    );
    expect(calls).toHaveLength(0);
  });

  it("opens local files through the tabs api", async () => {
    const { chrome, calls } = buildChrome({ fileAccess: true });
    setGlobalChrome(chrome);

    const result = await navigateToUrl("D:\\图库\\a.html");

    expect(result).toEqual({ status: "opened" });
    expect(openSpy).not.toHaveBeenCalled();
    expect(calls[0]?.url).toBe("file:///D:/%E5%9B%BE%E5%BA%93/a.html");
  });

  it("asks for file access instead of silently failing", async () => {
    const { chrome, calls } = buildChrome({ fileAccess: false });
    setGlobalChrome(chrome);

    const result = await navigateToUrl("file:///C:/a.html");

    expect(result).toEqual({ status: "file-access-required" });
    expect(calls).toHaveLength(0);
    expect(openSpy).not.toHaveBeenCalled();
  });

  it("still tries when the file access state cannot be queried", async () => {
    const { chrome, calls } = buildChrome({ fileAccess: null });
    setGlobalChrome(chrome);

    const result = await navigateToUrl("file:///C:/a.html");

    expect(result).toEqual({ status: "opened" });
    expect(calls).toHaveLength(1);
  });

  it("opens privileged protocols through the tabs api", async () => {
    const { chrome, calls } = buildChrome({ fileAccess: true });
    setGlobalChrome(chrome);

    await navigateToUrl("chrome://extensions");

    expect(calls[0]?.url).toBe("chrome://extensions");
  });

  it("surfaces runtime.lastError as a failure", async () => {
    const { chrome } = buildChrome({ fileAccess: true, createBehavior: "last-error" });
    setGlobalChrome(chrome);

    const result = await navigateToUrl("file:///C:/a.html");

    expect(result.status).toBe("failed");
    expect(result.status === "failed" && result.message).toContain("Cannot open file");
  });

  it("falls back to a new window when the tabs api is unavailable", async () => {
    setGlobalChrome({ runtime: { id: "ext-id" } });

    const result = await navigateToUrl("file:///C:/a.html");

    expect(result.status).toBe("failed");
    expect(openSpy).toHaveBeenCalled();
  });

  it("reports null when the file access api is missing", async () => {
    setGlobalChrome({});
    await expect(queryFileSchemeAccess()).resolves.toBeNull();
  });

  it("opens this extension's own details page", async () => {
    const { chrome, calls } = buildChrome({ fileAccess: true, runtimeId: "abcdef" });
    setGlobalChrome(chrome);

    await expect(openExtensionDetailsPage()).resolves.toBe(true);
    expect(calls[0]?.url).toBe("chrome://extensions/?id=abcdef");
  });
});

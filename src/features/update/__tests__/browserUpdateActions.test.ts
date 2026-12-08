import { afterEach, describe, expect, it, vi } from "vitest";

import {
  canDownloadRelease,
  canReloadExtension,
  downloadRelease,
  releaseZipName,
  reloadExtension,
  revealDownload,
} from "@/features/update/lib/browserUpdateActions";

/** 把假 chrome 挂到 globalThis 上，用完必须摘掉，否则会污染其他用例。 */
function installChrome(value: unknown) {
  Object.defineProperty(globalThis, "chrome", {
    value,
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "chrome");
});

describe("releaseZipName", () => {
  it("reads the asset file name out of a release url", () => {
    expect(
      releaseZipName(
        "https://github.com/XinMakise/XinTab/releases/download/v0.4.1.2/XinTab-v0.4.1.2.zip",
      ),
    ).toBe("XinTab-v0.4.1.2.zip");
  });

  it("returns null when the url does not point at a zip", () => {
    expect(releaseZipName("https://github.com/XinMakise/XinTab")).toBeNull();
  });
});

describe("capability guards", () => {
  it("reports unsupported when chrome is absent", () => {
    expect(canDownloadRelease()).toBe(false);
    expect(canReloadExtension()).toBe(false);
  });

  it("detects the downloads and reload apis", () => {
    installChrome({
      downloads: { download: vi.fn() },
      runtime: { reload: vi.fn() },
    });

    expect(canDownloadRelease()).toBe(true);
    expect(canReloadExtension()).toBe(true);
  });
});

describe("downloadRelease", () => {
  it("resolves the download id from the promise style api", async () => {
    installChrome({ downloads: { download: vi.fn().mockResolvedValue(42) } });

    await expect(
      downloadRelease("https://github.com/XinMakise/XinTab/releases/download/v1/x.zip"),
    ).resolves.toBe(42);
  });

  it("resolves the download id from the callback style api", async () => {
    const download = vi.fn(
      (_options: unknown, callback?: (id?: number) => void) => {
        callback?.(7);
        return undefined;
      },
    );
    installChrome({ downloads: { download } });

    await expect(
      downloadRelease("https://github.com/XinMakise/XinTab/releases/download/v1/x.zip"),
    ).resolves.toBe(7);
    expect(download).toHaveBeenCalledWith(
      expect.objectContaining({ filename: "x.zip", conflictAction: "uniquify" }),
      expect.any(Function),
    );
  });

  it("rejects when chrome has no downloads api", async () => {
    installChrome({});

    await expect(downloadRelease("https://example.com/x.zip")).rejects.toThrow(
      "当前环境不支持直接下载",
    );
  });

  it("surfaces runtime.lastError instead of hanging", async () => {
    installChrome({
      downloads: {
        download: (_options: unknown, callback?: (id?: number) => void) => {
          // Chrome 的 callback 形态下错误通过 runtime.lastError 传递。
          (globalThis as { chrome?: { runtime?: { lastError?: { message?: string } } } }).chrome!.runtime =
            { lastError: { message: "网络错误" } };
          callback?.(undefined);
          return undefined;
        },
      },
      runtime: {},
    });

    await expect(downloadRelease("https://example.com/x.zip")).rejects.toThrow("网络错误");
  });
});

describe("reloadExtension", () => {
  it("calls chrome.runtime.reload once", () => {
    const reload = vi.fn();
    installChrome({ runtime: { reload } });

    reloadExtension();

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("throws a actionable message when reload is unavailable", () => {
    installChrome({});

    expect(() => reloadExtension()).toThrow("chrome://extensions");
  });
});

describe("revealDownload", () => {
  it("returns false when the downloads api cannot reveal a file", () => {
    installChrome({ downloads: { download: vi.fn() } });

    expect(revealDownload(1)).toBe(false);
  });

  it("delegates to downloads.show when available", () => {
    const show = vi.fn();
    installChrome({ downloads: { download: vi.fn(), show } });

    expect(revealDownload(3)).toBe(true);
    expect(show).toHaveBeenCalledWith(3);
  });
});

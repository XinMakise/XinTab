import { describe, expect, it, vi } from "vitest";

import {
  fetchLatestRelease,
  findReleaseZipUrl,
  isNewerVersion,
  normalizeVersion,
  UpdateCheckError,
  type GithubRelease,
} from "@/features/update";

function createResponse(
  body: unknown,
  {
    ok = true,
    status = 200,
    headers = {},
  }: { ok?: boolean; status?: number; headers?: Record<string, string> } = {},
) {
  return {
    ok,
    status,
    headers: new Headers(headers),
    json: async () => body,
  } as Response;
}

const releaseBody = {
  tag_name: "v0.5.0",
  html_url: "https://github.com/XinMakise/XinTab/releases/tag/v0.5.0",
  name: "XinTab v0.5.0",
  body: "更新说明",
  published_at: "2026-12-09T08:00:00Z",
  draft: false,
  prerelease: false,
  assets: [
    {
      name: "xintab-v0.5.0.zip",
      browser_download_url:
        "https://github.com/XinMakise/XinTab/releases/download/v0.5.0/xintab-v0.5.0.zip",
    },
    {
      name: "checksums.txt",
      browser_download_url:
        "https://github.com/XinMakise/XinTab/releases/download/v0.5.0/checksums.txt",
    },
  ],
};

describe("normalizeVersion", () => {
  it("strips the v prefix and surrounding whitespace", () => {
    expect(normalizeVersion(" v0.4.1 ")).toBe("0.4.1");
    expect(normalizeVersion("0.4.1")).toBe("0.4.1");
    expect(normalizeVersion("V1.0.0")).toBe("1.0.0");
  });
});

describe("isNewerVersion", () => {
  it("compares numeric segments instead of strings", () => {
    expect(isNewerVersion("0.4.1", "0.4.0")).toBe(true);
    expect(isNewerVersion("0.4.0", "0.4.1")).toBe(false);
    expect(isNewerVersion("0.10.0", "0.9.0")).toBe(true);
  });

  it("treats missing trailing segments as zero", () => {
    expect(isNewerVersion("1.0", "1.0.0")).toBe(false);
    expect(isNewerVersion("1.0.1", "1.0")).toBe(true);
  });

  it("ignores the v prefix on either side", () => {
    expect(isNewerVersion("v0.5.0", "0.4.0")).toBe(true);
    expect(isNewerVersion("0.4.0", "v0.5.0")).toBe(false);
  });

  it("returns false for the same version", () => {
    expect(isNewerVersion("0.4.0", "0.4.0")).toBe(false);
  });
});

describe("findReleaseZipUrl", () => {
  it("picks the XinTab zip asset", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(createResponse(releaseBody));
    const release = await fetchLatestRelease({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(findReleaseZipUrl(release)).toBe(
      "https://github.com/XinMakise/XinTab/releases/download/v0.5.0/xintab-v0.5.0.zip",
    );
  });

  it("returns null when the release ships no matching asset", () => {
    const release: GithubRelease = {
      tag_name: "v0.5.0",
      html_url: "https://github.com/XinMakise/XinTab/releases/tag/v0.5.0",
      name: null,
      body: null,
      published_at: null,
      draft: false,
      prerelease: false,
      assets: [],
    };

    expect(findReleaseZipUrl(release)).toBeNull();
  });
});

describe("fetchLatestRelease", () => {
  it("parses the latest release", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(createResponse(releaseBody));

    const release = await fetchLatestRelease({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(release.tag_name).toBe("v0.5.0");
    expect(fetchImpl).toHaveBeenCalledWith(
      expect.stringContaining("api.github.com"),
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("reports a missing release as a friendly error instead of a crash", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(createResponse({ message: "Not Found" }, { ok: false, status: 404 }));

    await expect(
      fetchLatestRelease({ fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toBeInstanceOf(UpdateCheckError);
  });

  it("rejects when the payload does not match the expected shape", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(createResponse({ unexpected: true }));

    await expect(
      fetchLatestRelease({ fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toThrow("GitHub 返回的数据格式无法识别。");
  });

  it("wraps network failures", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(
      fetchLatestRelease({ fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toThrow("无法连接 GitHub");
  });

  it("reports rate limiting distinctly", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(createResponse({}, { ok: false, status: 403 }));

    await expect(
      fetchLatestRelease({ fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toThrow("403");
  });

  it("marks a 403 without reset headers as rate limiting with a stable hint", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(createResponse({}, { ok: false, status: 403 }));

    await expect(
      fetchLatestRelease({ fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toMatchObject({ kind: "rate-limited", retryAt: null });
  });

  it("uses x-ratelimit-reset to tell the user how long to wait", async () => {
    const resetAt = Math.floor(Date.now() / 1000) + 600;
    const fetchImpl = vi.fn().mockResolvedValue(
      createResponse(
        { message: "API rate limit exceeded" },
        {
          ok: false,
          status: 403,
          headers: {
            "x-ratelimit-remaining": "0",
            "x-ratelimit-reset": String(resetAt),
          },
        },
      ),
    );

    const error = await fetchLatestRelease({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    }).catch((caught: unknown) => caught as UpdateCheckError);

    expect(error).toBeInstanceOf(UpdateCheckError);
    expect(error.kind).toBe("rate-limited");
    expect(error.retryAt).toBe(resetAt * 1000);
    expect(error.message).toMatch(/约 (9|10) 分钟后重试/);
  });

  it("marks a missing release as no-release instead of a generic failure", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(createResponse({ message: "Not Found" }, { ok: false, status: 404 }));

    await expect(
      fetchLatestRelease({ fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toMatchObject({ kind: "no-release" });
  });
});

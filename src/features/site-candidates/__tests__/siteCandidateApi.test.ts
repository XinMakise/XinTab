import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildAutoSiteIconCandidates, clearCuratedSiteIconCandidates } from "@/entities/link";
import {
  loadSiteCandidateCatalog,
  parseSiteCandidateCatalog,
  SiteCandidateCatalogError,
} from "@/features/site-candidates";

const validCatalog = {
  schemaVersion: 1,
  catalogVersion: "test",
  updatedAt: "2026-05-25T00:00:00+08:00",
  locale: "zh-CN",
  categories: [{ id: "dev", name: "开发编程", priority: 20 }],
  sites: [
    {
      id: "github",
      title: "GitHub",
      url: "https://github.com",
      categoryIds: ["dev"],
      tags: ["代码"],
      priority: 10,
      icon: { type: "image", url: "https://xintab-site-catalog.pages.dev/v1/icons/github.svg" },
      reviewedAt: "2026-05-25",
    },
  ],
};

let imageConstructor: ReturnType<typeof vi.fn>;

describe("siteCandidateApi", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearCuratedSiteIconCandidates();
    imageConstructor = vi.fn(() => ({ src: "", decoding: "sync", referrerPolicy: "" }));
    vi.stubGlobal("Image", imageConstructor);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses and sorts a valid catalog", () => {
    const catalog = parseSiteCandidateCatalog({
      ...validCatalog,
      categories: [
        { id: "z", name: "Z", priority: 20 },
        { id: "a", name: "A", priority: 10 },
      ],
    });

    expect(catalog.categories.map((item) => item.id)).toEqual(["a", "z"]);
    expect(catalog.sites).toHaveLength(1);
  });

  it("rejects catalog site urls that are not http or https", () => {
    expect(() =>
      parseSiteCandidateCatalog({
        ...validCatalog,
        sites: [
          {
            ...validCatalog.sites[0],
            url: "javascript:alert(1)",
          },
        ],
      }),
    ).toThrow(SiteCandidateCatalogError);
  });

  it("loads a remote catalog, stores a session cache, and avoids eager icon preloading", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => validCatalog,
    });

    const result = await loadSiteCandidateCatalog({ fetchImpl });

    expect(result.fromCache).toBe(false);
    expect(result.catalog.sites[0]?.id).toBe("github");
    expect(window.sessionStorage.length).toBe(1);
    expect(imageConstructor).not.toHaveBeenCalled();
    expect(buildAutoSiteIconCandidates("https://github.com")).toContain(
      "https://xintab-site-catalog.pages.dev/v1/icons/github.svg",
    );
    expect(buildAutoSiteIconCandidates("https://github.com")[0]).toBe(
      "https://xintab-site-catalog.pages.dev/v1/icons/github.svg",
    );
  });

  it("does not preload or register catalog icons over insecure http", async () => {
    const insecureCatalog = {
      ...validCatalog,
      sites: [
        {
          ...validCatalog.sites[0],
          icon: { type: "image", url: "http://xintab-site-catalog.pages.dev/v1/icons/github.svg" },
        },
      ],
    };

    await loadSiteCandidateCatalog({
      fetchImpl: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => insecureCatalog,
      }),
    });

    expect(imageConstructor).not.toHaveBeenCalled();
    expect(buildAutoSiteIconCandidates("https://github.com")).not.toContain(
      "http://xintab-site-catalog.pages.dev/v1/icons/github.svg",
    );
  });

  it("falls back to the previous session cache when the network fails", async () => {
    await loadSiteCandidateCatalog({
      fetchImpl: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => validCatalog,
      }),
    });

    const result = await loadSiteCandidateCatalog({
      fetchImpl: vi.fn().mockRejectedValue(new Error("offline")),
    });

    expect(result.fromCache).toBe(true);
    expect(result.warning).toBe("当前显示上次加载结果。");
    expect(result.catalog.sites[0]?.id).toBe("github");
  });

  it("throws a user-facing error when there is no cache", async () => {
    await expect(
      loadSiteCandidateCatalog({
        fetchImpl: vi.fn().mockRejectedValue(new Error("offline")),
      }),
    ).rejects.toBeInstanceOf(SiteCandidateCatalogError);
  });
});

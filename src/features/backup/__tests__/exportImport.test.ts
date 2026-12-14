import { beforeEach, describe, expect, it, vi } from "vitest";

import { APPEARANCE_STORAGE_KEY } from "@/features/appearance";
import { SITE_ICON_SETTINGS_KEY } from "@/entities/link";
import { MANUAL_NAV_STORAGE_KEY } from "@/features/manual-nav/model/manualNavStateShared";
import { SEARCH_SETTINGS_KEY, SEARCH_SUGGESTIONS_OPACITY_DEFAULT } from "@/features/search";

const storageSetMock = vi.fn();
const storageGetMock = vi.fn();
const storageRemoveMock = vi.fn();
const saveAppearanceMock = vi.fn();
const setCurrentAppearanceMock = vi.fn();
const loadAppearanceMock = vi.fn();
const getBackgroundImageDataUrlMock = vi.fn();
const setBackgroundImageDataUrlMock = vi.fn();
const removeBackgroundImageMock = vi.fn();
const markAppearancePersistedMock = vi.fn();
const getCurrentBackgroundImageDataUrlMock = vi.fn();
const getCurrentAppearanceMock = vi.fn();
const getCurrentSearchSettingsMock = vi.fn();
const markSearchSettingsPersistedMock = vi.fn();

vi.mock("@/shared/browser/storage", () => ({
  storage: {
    set: (...args: Parameters<typeof storageSetMock>) => storageSetMock(...args),
    get: (...args: Parameters<typeof storageGetMock>) => storageGetMock(...args),
    remove: (...args: Parameters<typeof storageRemoveMock>) => storageRemoveMock(...args),
  },
}));

vi.mock("@/features/appearance", () => {
  const createDefaultAppearance = () => ({
    mode: "preset" as const,
    themeMode: "light" as const,
    presetGroupId: "default" as const,
    custom: {
      backgroundHex: "#ffffff",
      foregroundHex: "#111111",
      primaryHex: "#222222",
    },
    radiusRem: 0,
    fontScale: 1,
    uiScaleMode: "auto" as const,
    layoutDensity: "standard" as const,
    font: "dm_sans" as const,
    cardOpacity: 1,
    categoryButtonOpacity: 1,
    cardMaterial: "transparent" as const,
    categoryContainerEnabled: true,
    leftCategoryWidthPx: 120,
    topNavOpacity: 0.8,
    topNavMaterial: "blur" as const,
    searchBarOpacity: 0.8,
    searchBarMaterial: "blur" as const,
    backgroundImageKey: null,
  });

  return {
    APPEARANCE_STORAGE_KEY: "appearance",
    defaultAppearance: createDefaultAppearance,
    loadAppearance: (...args: Parameters<typeof loadAppearanceMock>) => loadAppearanceMock(...args),
    normalizeAppearanceSettings: (value: unknown) => {
      const defaults = createDefaultAppearance();
      const input = typeof value === "object" && value !== null
        ? value as Record<string, unknown>
        : {};
      const custom = typeof input.custom === "object" && input.custom !== null
        ? input.custom as Record<string, unknown>
        : {};

      return {
        ...defaults,
        ...input,
        custom: {
          ...defaults.custom,
          ...custom,
        },
      };
    },
    saveAppearance: (...args: Parameters<typeof saveAppearanceMock>) => saveAppearanceMock(...args),
    setCurrentAppearance: (...args: Parameters<typeof setCurrentAppearanceMock>) => setCurrentAppearanceMock(...args),
    markAppearancePersisted: (...args: Parameters<typeof markAppearancePersistedMock>) => markAppearancePersistedMock(...args),
    getCurrentAppearance: (...args: Parameters<typeof getCurrentAppearanceMock>) => getCurrentAppearanceMock(...args),
    getCurrentBackgroundImageDataUrl: (...args: Parameters<typeof getCurrentBackgroundImageDataUrlMock>) => getCurrentBackgroundImageDataUrlMock(...args),
  };
});

vi.mock("@/features/appearance/lib/backgroundImageStore", () => ({
  APPEARANCE_BG_KEY: "appearance_bg",
  getBackgroundImageDataUrl: (...args: Parameters<typeof getBackgroundImageDataUrlMock>) =>
    getBackgroundImageDataUrlMock(...args),
  setBackgroundImageDataUrl: (...args: Parameters<typeof setBackgroundImageDataUrlMock>) =>
    setBackgroundImageDataUrlMock(...args),
  removeBackgroundImage: (...args: Parameters<typeof removeBackgroundImageMock>) =>
    removeBackgroundImageMock(...args),
}));

vi.mock("@/features/search", async () => {
  const actual = await vi.importActual<typeof import("@/features/search")>("@/features/search");
  return {
    ...actual,
    getCurrentSearchSettings: (...args: Parameters<typeof getCurrentSearchSettingsMock>) =>
      getCurrentSearchSettingsMock(...args),
    markSearchSettingsPersisted: (...args: Parameters<typeof markSearchSettingsPersistedMock>) =>
      markSearchSettingsPersistedMock(...args),
  };
});

import { executeImport, exportData, parseImportFile } from "@/features/backup/lib/exportImport";

describe("parseImportFile", () => {
  it("rejects import files larger than 5MB", () => {
    const oversized = " ".repeat(5 * 1024 * 1024 + 1);

    expect(() => parseImportFile(oversized)).toThrow("文件过大，最大支持 5MB");
  });

  it("strips prototype-pollution keys while parsing import data", () => {
    const raw = `{
      "version": 1,
      "exportedAt": "2026-03-30T00:00:00.000Z",
      "__proto__": { "polluted": true },
      "categories": [
        {
          "id": "cat-1",
          "name": "常用",
          "links": [
            {
              "id": "link-1",
              "title": "Example",
              "url": "https://example.com",
              "constructor": { "prototype": { "polluted": true } }
            }
          ]
        }
      ]
    }`;

    const { data } = parseImportFile(raw);
    const link = data.categories[0]?.links[0] as Record<string, unknown>;

    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.hasOwn(data, "__proto__")).toBe(false);
    expect(Object.hasOwn(link, "constructor")).toBe(false);
  });

  it("rejects an import without any category", () => {
    const raw = JSON.stringify({
      version: 1,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [],
    });

    expect(() => parseImportFile(raw)).toThrow("导入文件至少需要一个分类");
  });

  it("rejects imported links with non-http protocols", () => {
    const raw = JSON.stringify({
      version: 1,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [
        {
          id: "cat-1",
          name: "常用",
          links: [{ id: "link-1", title: "Unsafe", url: "javascript:alert(1)" }],
        },
      ],
    });

    expect(() => parseImportFile(raw)).toThrow("链接 URL 仅支持 http 或 https");
  });

  it("rejects imported background content that is not a raster image data url", () => {
    const raw = JSON.stringify({
      version: 1,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [{ id: "cat-1", name: "常用", links: [] }],
      backgroundImage: "data:text/html;base64,PHNjcmlwdD4=",
    });

    expect(() => parseImportFile(raw)).toThrow("背景图片格式错误");
  });

  it("rejects duplicate IDs and IDs containing the DnD separator", () => {
    const duplicateLinkIds = JSON.stringify({
      version: 1,
      categories: [
        {
          id: "cat-1",
          name: "常用",
          links: [{ id: "link-1", title: "A", url: "https://a.example" }],
        },
        {
          id: "cat-2",
          name: "学习",
          links: [{ id: "link-1", title: "B", url: "https://b.example" }],
        },
      ],
    });
    const invalidCategoryId = JSON.stringify({
      version: 1,
      categories: [{ id: "cat:1", name: "常用", links: [] }],
    });

    expect(() => parseImportFile(duplicateLinkIds)).toThrow("链接 ID 重复: link-1");
    expect(() => parseImportFile(invalidCategoryId)).toThrow("分类 ID不能包含字符 :");
  });

  it("treats a null searchSettings section as missing instead of resetting to defaults", () => {
    const raw = JSON.stringify({
      version: 1,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [{ id: "cat-1", name: "常用", links: [] }],
      searchSettings: null,
    });

    const { data, preview } = parseImportFile(raw);

    expect(data.searchSettings).toBeUndefined();
    expect(preview.hasSearchSettings).toBe(false);
  });

  it("rejects a non-object searchSettings section", () => {
    const raw = JSON.stringify({
      version: 1,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [{ id: "cat-1", name: "常用", links: [] }],
      searchSettings: "yes-please",
    });

    expect(() => parseImportFile(raw)).toThrow("搜索设置格式错误");
  });

  it("normalizes malformed optional search settings", () => {
    const raw = JSON.stringify({
      version: 1,
      categories: [{ id: "cat-1", name: "常用", links: [] }],
      searchSettings: {
        activeEngineId: "missing",
        customEngines: [
          { id: "unsafe", name: "Unsafe", urlTemplate: "javascript:{query}" },
        ],
        showSearchBar: "yes",
      },
    });

    const { data } = parseImportFile(raw);

    expect(data.searchSettings).toEqual(expect.objectContaining({
      activeEngineId: "bing",
      customEngines: [],
      showSearchBar: true,
    }));
  });

  it("keeps site icon settings in the parsed backup", () => {
    const raw = JSON.stringify({
      version: 1,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [{ id: "cat-1", name: "常用", links: [] }],
      siteIconSettings: { useThirdPartyIconServices: true },
    });

    const { data, preview } = parseImportFile(raw);

    expect(data.siteIconSettings).toEqual({ useThirdPartyIconServices: true });
    expect(preview.hasSiteIconSettings).toBe(true);
  });

  it("rejects a non-object site icon settings section", () => {
    const raw = JSON.stringify({
      version: 1,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [{ id: "cat-1", name: "常用", links: [] }],
      siteIconSettings: "on",
    });

    expect(() => parseImportFile(raw)).toThrow("站点图标设置格式错误");
  });
});

describe("exportData", () => {
  it("exports runtime settings even when persistence is still queued", async () => {
    const appearance = {
      mode: "preset" as const,
      themeMode: "dark" as const,
      presetGroupId: "default" as const,
      custom: { backgroundHex: "#000000", foregroundHex: "#ffffff", primaryHex: "#111111" },
      radiusRem: 1,
      fontScale: 1,
      uiScaleMode: "auto" as const,
      layoutDensity: "standard" as const,
      font: "dm_sans" as const,
      cardOpacity: 1,
      categoryButtonOpacity: 1,
      cardMaterial: "transparent" as const,
      categoryContainerEnabled: true,
      leftCategoryWidthPx: 120,
      topNavOpacity: 0.8,
      topNavMaterial: "blur" as const,
      searchBarOpacity: 0.8,
      searchBarMaterial: "blur" as const,
      backgroundImageKey: null,
    };
    const searchSettings = {
      activeEngineId: "google",
      customEngines: [],
      showSearchBar: true,
      showSearchSuggestions: false,
      suggestionsOpacity: 92,
      suggestionsMaterial: "transparent" as const,
    };
    getCurrentAppearanceMock.mockReturnValue(appearance);
    getCurrentSearchSettingsMock.mockReturnValue(searchSettings);
    storageGetMock.mockResolvedValueOnce(null);

    const data = await exportData(
      {
        categories: [{ id: "cat-1", name: "常用", links: [] }],
        ui: { categoryLayout: "top" },
      },
      true,
      false,
    );

    expect(data.appearance).toEqual(appearance);
    expect(data.searchSettings).toEqual(searchSettings);
    expect(data.siteIconSettings).toEqual({ useThirdPartyIconServices: false });
    expect(storageGetMock).toHaveBeenCalledTimes(2);
  });
});

describe("executeImport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageGetMock.mockResolvedValue(null);
    storageSetMock.mockResolvedValue(undefined);
    storageRemoveMock.mockResolvedValue(undefined);
    saveAppearanceMock.mockResolvedValue(undefined);
    setCurrentAppearanceMock.mockResolvedValue(undefined);
    getBackgroundImageDataUrlMock.mockResolvedValue(null);
    setBackgroundImageDataUrlMock.mockResolvedValue(undefined);
    removeBackgroundImageMock.mockResolvedValue(undefined);
    markAppearancePersistedMock.mockReset();
    getCurrentBackgroundImageDataUrlMock.mockReturnValue(null);
    markSearchSettingsPersistedMock.mockReset();
    loadAppearanceMock.mockResolvedValue({
      mode: "preset",
      themeMode: "light",
      presetGroupId: "default",
      custom: {
        backgroundHex: "#ffffff",
        foregroundHex: "#111111",
        primaryHex: "#222222",
      },
      radiusRem: 0,
      fontScale: 1,
      uiScaleMode: "auto",
      layoutDensity: "standard",
      font: "dm_sans",
      cardOpacity: 1,
      categoryButtonOpacity: 1,
      cardMaterial: "transparent",
      categoryContainerEnabled: true,
      leftCategoryWidthPx: 120,
      topNavOpacity: 0.8,
      topNavMaterial: "blur",
      searchBarOpacity: 0.8,
      searchBarMaterial: "blur",
      backgroundImageKey: null,
    });
  });

  it("overwrites categories, ui, search settings, and appearance in overwrite mode", async () => {
    const currentState = {
      categories: [{ id: "cat-old", name: "旧分类", links: [{ id: "old-link", title: "Old", url: "https://old.com" }] }],
      ui: { categoryLayout: "top" as const, columnsPerRow: 4, maxVisibleRows: 2 },
    };
    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [{ id: "cat-new", name: "新分类", links: [{ id: "new-link", title: "New", url: "https://new.com" }] }],
      ui: { categoryLayout: "all" as const, columnsPerRow: 6, maxVisibleRows: 5 },
      searchSettings: { activeEngineId: "google", customEngines: [], showSearchBar: false },
      appearance: { mode: "preset" as const, themeMode: "dark" as const, presetGroupId: "default" as const },
    };

    const { state: nextState } = await executeImport(importData, "overwrite", currentState);

    expect(nextState).toEqual({
      categories: importData.categories,
      ui: importData.ui,
    });
    expect(storageSetMock).toHaveBeenCalledWith(MANUAL_NAV_STORAGE_KEY, nextState);
    expect(storageSetMock).toHaveBeenCalledWith(SEARCH_SETTINGS_KEY, {
      activeEngineId: "google",
      customEngines: [],
      showSearchBar: false,
      showSearchSuggestions: true,
      suggestionsOpacity: SEARCH_SUGGESTIONS_OPACITY_DEFAULT,
      suggestionsMaterial: "transparent",
    });
    expect(saveAppearanceMock).toHaveBeenCalledWith(expect.objectContaining({
      mode: "preset",
      themeMode: "dark",
      presetGroupId: "default",
    }));
    expect(setCurrentAppearanceMock).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "preset",
        themeMode: "dark",
        presetGroupId: "default",
      }),
      { persist: false },
    );
  });

  it("restores site icon settings so the backup covers every user setting", async () => {
    const currentState = {
      categories: [{ id: "cat-1", name: "常用", links: [] }],
      ui: { categoryLayout: "top" as const },
    };
    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: currentState.categories,
      siteIconSettings: { useThirdPartyIconServices: true },
    };

    await executeImport(importData, "overwrite", currentState);

    expect(storageSetMock).toHaveBeenCalledWith(SITE_ICON_SETTINGS_KEY, {
      useThirdPartyIconServices: true,
    });
  });

  it("merges imported links into existing and same-name categories", async () => {
    const currentState = {
      categories: [
        { id: "cat-1", name: "常用", links: [{ id: "link-1", title: "GitHub", url: "https://github.com" }] },
        { id: "cat-2", name: "学习", links: [{ id: "link-2", title: "MDN", url: "https://developer.mozilla.org" }] },
      ],
      ui: { categoryLayout: "top" as const, columnsPerRow: 5, maxVisibleRows: 3 },
    };
    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [
        { id: "cat-1", name: "常用", links: [{ id: "link-3", title: "Vite", url: "https://vite.dev" }] },
        { id: "cat-3", name: "学习", links: [{ id: "link-4", title: "TypeScript", url: "https://typescriptlang.org" }] },
      ],
    };

    const { state: nextState } = await executeImport(importData, "merge", currentState);

    expect(nextState.categories).toEqual([
      {
        id: "cat-1",
        name: "常用",
        links: [
          { id: "link-1", title: "GitHub", url: "https://github.com" },
          { id: "link-3", title: "Vite", url: "https://vite.dev" },
        ],
      },
      {
        id: "cat-2",
        name: "学习",
        links: [
          { id: "link-2", title: "MDN", url: "https://developer.mozilla.org" },
          { id: "link-4", title: "TypeScript", url: "https://typescriptlang.org" },
        ],
      },
    ]);
    expect(nextState.ui).toEqual(currentState.ui);
    expect(storageSetMock).toHaveBeenCalledTimes(1);
    expect(storageSetMock).toHaveBeenCalledWith(MANUAL_NAV_STORAGE_KEY, nextState);
    expect(saveAppearanceMock).not.toHaveBeenCalled();
  });

  it("deduplicates same-id links during merge", async () => {
    const currentState = {
      categories: [
        { id: "cat-1", name: "常用", links: [{ id: "link-1", title: "GitHub", url: "https://github.com" }] },
      ],
      ui: { categoryLayout: "top" as const },
    };
    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [
        { id: "cat-1", name: "常用", links: [{ id: "link-1", title: "GitHub", url: "https://github.com" }] },
      ],
    };

    const { state: nextState } = await executeImport(importData, "merge", currentState);

    expect(nextState.categories[0]?.links).toHaveLength(1);
    expect(nextState.categories[0]?.links[0]?.id).toBe("link-1");
  });

  it("deduplicates equivalent URLs with different ids during merge", async () => {
    const currentState = {
      categories: [
        { id: "cat-1", name: "常用", links: [{ id: "link-1", title: "GitHub", url: "https://github.com" }] },
      ],
      ui: { categoryLayout: "top" as const },
    };
    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [
        {
          id: "cat-1",
          name: "常用",
          links: [
            { id: "link-other-device", title: "GitHub", url: "https://www.github.com/" },
            { id: "link-vite", title: "Vite", url: "https://vite.dev" },
          ],
        },
      ],
    };

    const { state, skippedLinkCount } = await executeImport(importData, "merge", currentState);

    expect(skippedLinkCount).toBe(1);
    expect(state.categories[0]?.links.map((link) => link.id)).toEqual(["link-1", "link-vite"]);
  });

  it("allows the same URL in different categories during merge", async () => {
    const currentState = {
      categories: [
        { id: "cat-1", name: "常用", links: [{ id: "link-1", title: "GitHub", url: "https://github.com" }] },
      ],
      ui: { categoryLayout: "top" as const },
    };
    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [
        {
          id: "cat-2",
          name: "开发",
          links: [{ id: "link-2", title: "GitHub Dev", url: "https://github.com/" }],
        },
      ],
    };

    const { state, skippedLinkCount } = await executeImport(importData, "merge", currentState);

    expect(skippedLinkCount).toBe(0);
    expect(state.categories.map((category) => category.links.map((link) => link.id))).toEqual([
      ["link-1"],
      ["link-2"],
    ]);
  });

  it("reports skipped duplicate links in merge mode", async () => {
    const currentState = {
      categories: [
        { id: "cat-1", name: "常用", links: [{ id: "link-1", title: "GitHub", url: "https://github.com" }] },
      ],
      ui: { categoryLayout: "top" as const },
    };
    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [
        {
          id: "cat-1",
          name: "常用",
          links: [
            { id: "link-1", title: "GitHub (imported)", url: "https://github.com" },
            { id: "link-2", title: "Vite", url: "https://vite.dev" },
          ],
        },
      ],
    };

    const { state, skippedLinkCount } = await executeImport(importData, "merge", currentState);

    expect(skippedLinkCount).toBe(1);
    expect(state.categories[0]?.links.map((link) => link.id)).toEqual(["link-1", "link-2"]);
  });

  it("reports zero skipped links in overwrite mode", async () => {
    const currentState = {
      categories: [
        { id: "cat-1", name: "常用", links: [{ id: "link-1", title: "GitHub", url: "https://github.com" }] },
      ],
      ui: { categoryLayout: "top" as const },
    };
    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [
        { id: "cat-1", name: "常用", links: [{ id: "link-1", title: "New", url: "https://new.com" }] },
      ],
    };

    const { state, skippedLinkCount } = await executeImport(importData, "overwrite", currentState);

    expect(skippedLinkCount).toBe(0);
    expect(state.categories).toEqual(importData.categories);
  });

  it("keeps fixed image icons when imported links are merged", async () => {
    const currentState = {
      categories: [{ id: "cat-1", name: "常用", links: [] }],
      ui: { categoryLayout: "top" as const },
    };
    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [
        {
          id: "cat-1",
          name: "常用",
          links: [
            {
              id: "link-1",
              title: "GitHub",
              url: "https://github.com",
              icon: { type: "image" as const, url: "https://github.com/apple-touch-icon.png" },
            },
          ],
        },
      ],
    };

    const { state: nextState } = await executeImport(importData, "merge", currentState);

    expect(nextState.categories[0]?.links[0]?.icon).toEqual({
      type: "image",
      url: "https://github.com/apple-touch-icon.png",
    });
  });

  it("deep-merges partial appearance settings and applies an imported background immediately", async () => {
    const backgroundImage = "data:image/png;base64,aGVsbG8=";
    const currentState = {
      categories: [{ id: "cat-1", name: "常用", links: [] }],
      ui: { categoryLayout: "top" as const },
    };
    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [{ id: "cat-1", name: "常用", links: [] }],
      appearance: {
        mode: "custom" as const,
        custom: { backgroundHex: "#000000" },
      },
      backgroundImage,
    };

    await executeImport(importData as never, "overwrite", currentState);

    expect(setBackgroundImageDataUrlMock).toHaveBeenCalledWith("appearance_bg", backgroundImage);
    expect(saveAppearanceMock).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "custom",
        backgroundImageKey: "appearance_bg",
        custom: {
          backgroundHex: "#000000",
          foregroundHex: "#111111",
          primaryHex: "#222222",
        },
      }),
    );
    expect(setCurrentAppearanceMock).toHaveBeenCalledWith(
      expect.objectContaining({ backgroundImageKey: "appearance_bg" }),
      { persist: false, backgroundImageDataUrl: backgroundImage },
    );
    expect(setBackgroundImageDataUrlMock.mock.invocationCallOrder[0]).toBeLessThan(
      setCurrentAppearanceMock.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
  });

  it("restores all touched storage when a later import write fails", async () => {
    const previousState = {
      categories: [{ id: "old", name: "旧分类", links: [] }],
      ui: { categoryLayout: "top" as const },
    };
    const previousSearch = {
      activeEngineId: "google",
      customEngines: [],
      showSearchBar: true,
      showSearchSuggestions: true,
      suggestionsOpacity: 92,
      suggestionsMaterial: "transparent" as const,
    };
    const previousAppearance = { mode: "preset", themeMode: "light" };
    storageGetMock.mockImplementation((key: string) => Promise.resolve({
      [MANUAL_NAV_STORAGE_KEY]: previousState,
      [SEARCH_SETTINGS_KEY]: previousSearch,
      [APPEARANCE_STORAGE_KEY]: previousAppearance,
      bookmarks_ui_v1: null,
    }[key] ?? null));
    saveAppearanceMock.mockRejectedValueOnce(new Error("appearance write failed"));

    const importData = {
      version: 1 as const,
      exportedAt: "2026-03-30T00:00:00.000Z",
      categories: [{ id: "new", name: "新分类", links: [] }],
      searchSettings: { activeEngineId: "bing", customEngines: [], showSearchBar: false },
      appearance: { mode: "preset" as const, themeMode: "dark" as const },
      backgroundImage: "data:image/png;base64,aGVsbG8=",
    };

    await expect(executeImport(importData as never, "overwrite", previousState))
      .rejects.toThrow("appearance write failed");

    expect(storageSetMock).toHaveBeenCalledWith(MANUAL_NAV_STORAGE_KEY, previousState);
    expect(storageSetMock).toHaveBeenCalledWith(SEARCH_SETTINGS_KEY, previousSearch);
    expect(storageSetMock).toHaveBeenCalledWith(APPEARANCE_STORAGE_KEY, previousAppearance);
    expect(removeBackgroundImageMock).toHaveBeenCalledWith("appearance_bg");
    expect(setCurrentAppearanceMock).not.toHaveBeenCalled();
  });
});

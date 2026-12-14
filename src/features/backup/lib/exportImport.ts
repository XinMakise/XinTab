import type { BookmarksUIState } from "@/shared/types/bookmarks";
import type { Category } from "@/shared/types/category";
import type { ManualNavState } from "@/shared/types/manual-nav";
import type { SearchSettings } from "@/shared/types/search";
import {
  APPEARANCE_STORAGE_KEY,
  getCurrentAppearance,
  getCurrentBackgroundImageDataUrl,
  markAppearancePersisted,
  normalizeAppearanceSettings,
  saveAppearance,
  setCurrentAppearance,
  type AppearanceSettings,
} from "@/features/appearance";
import {
  APPEARANCE_BG_KEY,
  getBackgroundImageDataUrl,
  removeBackgroundImage,
  setBackgroundImageDataUrl,
} from "@/features/appearance/lib/backgroundImageStore";
import {
  SEARCH_SETTINGS_KEY,
  applySearchSettings,
  getCurrentSearchSettings,
  markSearchSettingsPersisted,
  normalizeSearchSettings,
} from "@/features/search";
import {
  MANUAL_NAV_STORAGE_KEY,
  normalizeHiddenRecentVisitIds,
} from "@/features/manual-nav/model/manualNavStateShared";
import { storage } from "@/shared/browser/storage";
import {
  applySiteIconSettings,
  getComparableSiteUrl,
  normalizeSiteIconSettings,
  normalizeSiteLinkIcon,
  normalizeSiteUrl,
  SITE_ICON_SETTINGS_KEY,
  type SiteIconSettings,
} from "@/entities/link";
import { MAX_ID_LENGTH, MAX_CATEGORY_NAME_LENGTH, MAX_LINK_TITLE_LENGTH, MAX_URL_LENGTH } from "@/shared/lib/limits";
import type { SiteLink } from "@/shared/types/link";

const EXPORT_VERSION = 1;
const BOOKMARKS_UI_KEY = "bookmarks_ui_v1";
const MAX_IMPORT_SIZE = 5 * 1024 * 1024;
const MAX_CATEGORIES = 200;
const MAX_LINKS_PER_CATEGORY = 500;
const MAX_TOTAL_LINKS = 5_000;
const DND_ID_SEPARATOR = ":";
const BLOCKED_IMPORT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const SUPPORTED_BACKGROUND_IMAGE_DATA_URL =
  /^data:image\/(?:png|jpe?g|webp|gif|avif|bmp);base64,[a-z0-9+/]+={0,2}$/i;

function normalizeImportedSiteUrl(value: string): string | null {
  const trimmed = value.trim();
  // 只放行 http(s) 与本地文件（file://）：其余协议具备执行能力，不接受外部文件注入。
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  if (hasScheme && !/^https?:/i.test(trimmed) && !/^file:/i.test(trimmed)) {
    return null;
  }

  const normalized = normalizeSiteUrl(trimmed);
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol === "file:") return normalized;
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? normalized : null;
  } catch {
    return null;
  }
}

function isSupportedBackgroundImageDataUrl(value: unknown): value is string {
  return typeof value === "string" && SUPPORTED_BACKGROUND_IMAGE_DATA_URL.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeOptionalInteger(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function normalizeImportedManualUi(value: unknown): ManualNavState["ui"] {
  if (!isRecord(value)) return undefined;
  const next: NonNullable<ManualNavState["ui"]> = {};

  if (value.categoryLayout === "top" || value.categoryLayout === "left" || value.categoryLayout === "all") {
    next.categoryLayout = value.categoryLayout;
  }
  const maxVisibleRows = normalizeOptionalInteger(value.maxVisibleRows, 1, 10);
  const columnsPerRow = normalizeOptionalInteger(value.columnsPerRow, 3, 8);
  const recentVisitsRows = normalizeOptionalInteger(value.recentVisitsRows, 1, 2);
  const recentVisitsCount = normalizeOptionalInteger(value.recentVisitsCount, 1, 50);
  const recentVisitsCardSize = normalizeOptionalInteger(value.recentVisitsCardSize, 80, 120);
  if (maxVisibleRows !== undefined) next.maxVisibleRows = maxVisibleRows;
  if (columnsPerRow !== undefined) next.columnsPerRow = columnsPerRow;
  if (recentVisitsRows !== undefined) next.recentVisitsRows = recentVisitsRows;
  if (recentVisitsCount !== undefined) next.recentVisitsCount = recentVisitsCount;
  if (recentVisitsCardSize !== undefined) next.recentVisitsCardSize = recentVisitsCardSize;
  if (typeof value.showRecentVisits === "boolean") next.showRecentVisits = value.showRecentVisits;
  if (Array.isArray(value.hiddenRecentVisitIds)) {
    next.hiddenRecentVisitIds = normalizeHiddenRecentVisitIds(
      value.hiddenRecentVisitIds as string[],
    );
  }

  return next;
}

function normalizeImportedBookmarksUi(value: unknown): BookmarksUIState {
  if (!isRecord(value)) return {};
  const next: BookmarksUIState = {};

  if (Array.isArray(value.categoryOrder)) {
    next.categoryOrder = value.categoryOrder
      .filter((item): item is string => typeof item === "string" && item.length > 0)
      .slice(0, MAX_CATEGORIES);
  }
  if (value.categoryLayout === "top" || value.categoryLayout === "left" || value.categoryLayout === "all") {
    next.categoryLayout = value.categoryLayout;
  }
  const maxVisibleRows = normalizeOptionalInteger(value.maxVisibleRows, 1, 10);
  const columnsPerRow = normalizeOptionalInteger(value.columnsPerRow, 3, 8);
  if (maxVisibleRows !== undefined) next.maxVisibleRows = maxVisibleRows;
  if (columnsPerRow !== undefined) next.columnsPerRow = columnsPerRow;
  return next;
}

function validateId(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${label}不能为空`);
  }

  const id = value.trim();
  if (id.length > MAX_ID_LENGTH) {
    throw new Error(`${label}长度不能超过 ${MAX_ID_LENGTH} 个字符`);
  }
  if (id.includes(DND_ID_SEPARATOR)) {
    throw new Error(`${label}不能包含字符 ${DND_ID_SEPARATOR}`);
  }
  return id;
}

function validateText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${label}不能为空`);
  }

  const text = value.trim();
  if (text.length > maxLength) {
    throw new Error(`${label}长度不能超过 ${maxLength} 个字符`);
  }
  return text;
}

function normalizeImportedCategories(value: unknown): Category[] {
  if (!Array.isArray(value)) {
    throw new Error("缺少分类数据");
  }
  if (value.length === 0) {
    throw new Error("导入文件至少需要一个分类");
  }
  if (value.length > MAX_CATEGORIES) {
    throw new Error(`分类数量不能超过 ${MAX_CATEGORIES} 个`);
  }

  const categoryIds = new Set<string>();
  const linkIds = new Set<string>();
  let totalLinks = 0;

  return value.map((candidate) => {
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
      throw new Error("分类数据格式错误");
    }

    const category = candidate as Record<string, unknown>;
    const id = validateId(category.id, "分类 ID");
    if (categoryIds.has(id)) {
      throw new Error(`分类 ID 重复: ${id}`);
    }
    categoryIds.add(id);

    const name = validateText(category.name, "分类名称", MAX_CATEGORY_NAME_LENGTH);
    if (!Array.isArray(category.links)) {
      throw new Error("分类缺少 links 数组");
    }
    if (category.links.length > MAX_LINKS_PER_CATEGORY) {
      throw new Error(`单个分类的链接数量不能超过 ${MAX_LINKS_PER_CATEGORY} 个`);
    }

    totalLinks += category.links.length;
    if (totalLinks > MAX_TOTAL_LINKS) {
      throw new Error(`链接总数不能超过 ${MAX_TOTAL_LINKS} 个`);
    }

    const links = category.links.map((candidateLink): SiteLink => {
      if (
        typeof candidateLink !== "object"
        || candidateLink === null
        || Array.isArray(candidateLink)
      ) {
        throw new Error("链接数据格式错误");
      }

      const link = candidateLink as Record<string, unknown>;
      const linkId = validateId(link.id, "链接 ID");
      if (linkIds.has(linkId)) {
        throw new Error(`链接 ID 重复: ${linkId}`);
      }
      linkIds.add(linkId);

      const title = validateText(link.title, "链接标题", MAX_LINK_TITLE_LENGTH);
      if (typeof link.url !== "string" || link.url.length > MAX_URL_LENGTH) {
        throw new Error(`链接 URL 长度不能超过 ${MAX_URL_LENGTH} 个字符`);
      }
      const url = normalizeImportedSiteUrl(link.url);
      if (!url) {
        throw new Error("链接 URL 仅支持 http 或 https");
      }

      const icon = normalizeSiteLinkIcon(link.icon as never);
      if ("icon" in link && link.icon !== undefined && !icon) {
        throw new Error("链接 icon 字段格式错误");
      }

      return { id: linkId, title, url, ...(icon ? { icon } : {}) };
    });

    return { id, name, links };
  });
}

/**
 * 导出数据结构
 */
export type ExportData = {
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  categories: Category[];
  ui?: ManualNavState["ui"];
  searchSettings?: SearchSettings;
  appearance?: AppearanceSettings;
  backgroundImage?: string;
  bookmarksUI?: BookmarksUIState;
  siteIconSettings?: SiteIconSettings;
};

/**
 * 导入模式
 */
export type ImportMode = "overwrite" | "merge";

/**
 * 导入执行结果
 */
export type ImportResult = {
  state: ManualNavState;
  /** merge 模式下因 ID 重复被跳过的链接数,overwrite 模式恒为 0 */
  skippedLinkCount: number;
};

/**
 * 导入预览信息
 */
export type ImportPreview = {
  categoryCount: number;
  linkCount: number;
  hasUI: boolean;
  hasSearchSettings: boolean;
  hasAppearance: boolean;
  hasSiteIconSettings: boolean;
};

/**
 * 导出数据为 JSON
 */
export async function exportData(
  state: ManualNavState,
  includeAppearance = true,
  includeBackgroundImage = false,
): Promise<ExportData> {
  // Use the runtime snapshots so settings still queued for persistence are not
  // missing from a backup taken right after a change.
  const searchSettings = getCurrentSearchSettings();
  const appearance = includeAppearance ? getCurrentAppearance() : undefined;
  const backgroundImage = includeBackgroundImage
    ? (getCurrentBackgroundImageDataUrl() ?? undefined)
    : undefined;

  const bookmarksUI = await storage.get<BookmarksUIState>(BOOKMARKS_UI_KEY);
  // 站点图标设置直接读持久化值：它可能在用户从未打开该面板时仍是非默认值，
  // 而运行时快照此时还停在默认值上。
  const siteIconSettings = normalizeSiteIconSettings(
    await storage.get<Partial<SiteIconSettings>>(SITE_ICON_SETTINGS_KEY),
  );

  return {
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    categories: state.categories,
    ui: state.ui,
    searchSettings,
    appearance,
    backgroundImage,
    bookmarksUI: bookmarksUI ?? undefined,
    siteIconSettings,
  };
}

/**
 * 将导出数据转换为 JSON 字符串并触发下载
 */
export function downloadExportData(data: ExportData, filename?: string): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename ?? `my-favorites-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * 解析导入文件并返回预览信息
 */
export function parseImportFile(jsonString: string): { data: ExportData; preview: ImportPreview } {
  if (new Blob([jsonString]).size > MAX_IMPORT_SIZE) {
    throw new Error("文件过大，最大支持 5MB");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString, (key, value) => {
      if (BLOCKED_IMPORT_KEYS.has(key)) return undefined;
      return value;
    });
  } catch {
    throw new Error("无效的 JSON 格式");
  }

  // 验证基本结构
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("无效的数据格式");
  }

  const data = parsed as Record<string, unknown>;

  // 验证版本
  if (typeof data.version !== "number") {
    throw new Error("缺少版本号");
  }
  if (data.version > EXPORT_VERSION) {
    throw new Error(`不支持的版本号: ${data.version}，当前支持最高版本: ${EXPORT_VERSION}`);
  }

  data.categories = normalizeImportedCategories(data.categories);

  if (data.ui !== undefined && !isRecord(data.ui)) {
    throw new Error("导航 UI 设置格式错误");
  }
  if (data.ui !== undefined) data.ui = normalizeImportedManualUi(data.ui);

  if (data.searchSettings === null) {
    delete data.searchSettings;
  } else if (data.searchSettings !== undefined) {
    if (!isRecord(data.searchSettings)) {
      throw new Error("搜索设置格式错误");
    }
    data.searchSettings = normalizeSearchSettings(data.searchSettings);
  }

  if (data.appearance !== undefined && !isRecord(data.appearance)) {
    throw new Error("外观设置格式错误");
  }

  if (data.backgroundImage !== undefined && !isSupportedBackgroundImageDataUrl(data.backgroundImage)) {
    throw new Error("背景图片格式错误");
  }

  if (
    data.bookmarksUI !== undefined
    && !isRecord(data.bookmarksUI)
  ) {
    throw new Error("书签 UI 设置格式错误");
  }
  if (data.bookmarksUI !== undefined) {
    data.bookmarksUI = normalizeImportedBookmarksUi(data.bookmarksUI);
  }

  if (data.siteIconSettings !== undefined && !isRecord(data.siteIconSettings)) {
    throw new Error("站点图标设置格式错误");
  }
  if (data.siteIconSettings !== undefined) {
    data.siteIconSettings = normalizeSiteIconSettings(
      data.siteIconSettings as Partial<SiteIconSettings>,
    );
  }

  const exportData = data as unknown as ExportData;
  const linkCount = exportData.categories.reduce((sum, cat) => sum + cat.links.length, 0);

  return {
    data: exportData,
    preview: {
      categoryCount: exportData.categories.length,
      linkCount,
      hasUI: !!exportData.ui,
      hasSearchSettings: !!exportData.searchSettings,
      hasAppearance: !!exportData.appearance,
      hasSiteIconSettings: !!exportData.siteIconSettings,
    },
  };
}

/**
 * 执行导入
 */
export async function executeImport(
  data: ExportData,
  mode: ImportMode,
  currentState: ManualNavState
): Promise<ImportResult> {
  let newCategories: Category[];
  let skippedLinkCount = 0;

  if (mode === "overwrite") {
    // 覆盖模式：直接使用导入的数据
    newCategories = data.categories;
  } else {
    // 合并模式：链接 ID 全局唯一，规范化 URL 只在目标分类内去重
    const categoryMap = new Map<string, Category>();
    const categoryUrlKeys = new Map<string, Set<string>>();
    const existingLinkIds = new Set<string>();

    const buildUrlKeys = (links: SiteLink[]): Set<string> => new Set(
      links
        .map((link) => getComparableSiteUrl(link.url))
        .filter((key): key is string => !!key),
    );

    const tryMergeLink = (
      target: SiteLink[],
      targetUrlKeys: Set<string>,
      link: SiteLink,
    ): boolean => {
      const urlKey = getComparableSiteUrl(link.url);
      if (existingLinkIds.has(link.id) || (!!urlKey && targetUrlKeys.has(urlKey))) {
        skippedLinkCount += 1;
        return false;
      }

      target.push(link);
      existingLinkIds.add(link.id);
      if (urlKey) targetUrlKeys.add(urlKey);
      return true;
    };

    // 先添加现有分类
    for (const cat of currentState.categories) {
      categoryMap.set(cat.id, { ...cat, links: [...cat.links] });
      categoryUrlKeys.set(cat.id, buildUrlKeys(cat.links));
      cat.links.forEach((link) => existingLinkIds.add(link.id));
    }

    // 合并导入的分类
    for (const importCat of data.categories) {
      const existing = categoryMap.get(importCat.id)
        ?? [...categoryMap.values()].find((category) => category.name === importCat.name);

      if (existing) {
        const targetUrlKeys = categoryUrlKeys.get(existing.id) ?? buildUrlKeys(existing.links);
        categoryUrlKeys.set(existing.id, targetUrlKeys);
        importCat.links.forEach((link) => tryMergeLink(existing.links, targetUrlKeys, link));
        continue;
      }

      const links: SiteLink[] = [];
      const targetUrlKeys = new Set<string>();
      importCat.links.forEach((link) => tryMergeLink(links, targetUrlKeys, link));
      if (links.length > 0) {
        categoryMap.set(importCat.id, { ...importCat, links });
        categoryUrlKeys.set(importCat.id, targetUrlKeys);
      }
    }

    newCategories = [...categoryMap.values()];
  }

  const newState: ManualNavState = {
    categories: newCategories,
    ui: data.ui ?? currentState.ui,
  };

  const snapshot = {
    manualNav: await storage.get<ManualNavState>(MANUAL_NAV_STORAGE_KEY),
    searchSettings: data.searchSettings
      ? await storage.get<SearchSettings>(SEARCH_SETTINGS_KEY)
      : null,
    appearance: data.appearance || data.backgroundImage
      ? await storage.get<unknown>(APPEARANCE_STORAGE_KEY)
      : null,
    backgroundImage: data.backgroundImage
      ? await getBackgroundImageDataUrl(APPEARANCE_BG_KEY)
      : null,
    bookmarksUI: data.bookmarksUI
      ? await storage.get<BookmarksUIState>(BOOKMARKS_UI_KEY)
      : null,
    siteIconSettings: data.siteIconSettings
      ? await storage.get<SiteIconSettings>(SITE_ICON_SETTINGS_KEY)
      : null,
  };
  const nextSearchSettings = data.searchSettings
    ? normalizeSearchSettings(data.searchSettings)
    : null;
  const nextSiteIconSettings = data.siteIconSettings
    ? normalizeSiteIconSettings(data.siteIconSettings)
    : null;
  const currentAppearance = normalizeAppearanceSettings(snapshot.appearance);
  let nextAppearance = data.appearance
    ? normalizeAppearanceSettings(data.appearance)
    : currentAppearance;

  if (data.backgroundImage && !isSupportedBackgroundImageDataUrl(data.backgroundImage)) {
    throw new Error("背景图片格式错误");
  }
  if (data.backgroundImage) {
    nextAppearance = { ...nextAppearance, backgroundImageKey: APPEARANCE_BG_KEY };
  } else if (data.appearance) {
    nextAppearance = {
      ...nextAppearance,
      backgroundImageKey: currentAppearance.backgroundImageKey ?? null,
    };
  }

  const touched = {
    manualNav: false,
    searchSettings: false,
    appearance: false,
    backgroundImage: false,
    bookmarksUI: false,
    siteIconSettings: false,
  };

  try {
    touched.manualNav = true;
    await storage.set(MANUAL_NAV_STORAGE_KEY, newState);

    if (nextSearchSettings) {
      touched.searchSettings = true;
      await storage.set(SEARCH_SETTINGS_KEY, nextSearchSettings);
    }
    if (data.backgroundImage) {
      touched.backgroundImage = true;
      await setBackgroundImageDataUrl(APPEARANCE_BG_KEY, data.backgroundImage);
    }
    if (data.appearance || data.backgroundImage) {
      touched.appearance = true;
      await saveAppearance(nextAppearance);
    }
    if (data.bookmarksUI) {
      touched.bookmarksUI = true;
      await storage.set(BOOKMARKS_UI_KEY, data.bookmarksUI);
    }
    if (nextSiteIconSettings) {
      touched.siteIconSettings = true;
      await storage.set(SITE_ICON_SETTINGS_KEY, nextSiteIconSettings);
    }
  } catch (error) {
    const restoreStorageValue = async (key: string, value: unknown) => {
      if (value === null) await storage.remove(key);
      else await storage.set(key, value);
    };
    const rollbackTasks: Array<() => Promise<void>> = [];

    if (touched.siteIconSettings) {
      rollbackTasks.push(() => restoreStorageValue(SITE_ICON_SETTINGS_KEY, snapshot.siteIconSettings));
    }
    if (touched.bookmarksUI) {
      rollbackTasks.push(() => restoreStorageValue(BOOKMARKS_UI_KEY, snapshot.bookmarksUI));
    }
    if (touched.appearance) {
      rollbackTasks.push(() => restoreStorageValue(APPEARANCE_STORAGE_KEY, snapshot.appearance));
    }
    if (touched.backgroundImage) {
      rollbackTasks.push(() => snapshot.backgroundImage === null
        ? removeBackgroundImage(APPEARANCE_BG_KEY)
        : setBackgroundImageDataUrl(APPEARANCE_BG_KEY, snapshot.backgroundImage));
    }
    if (touched.searchSettings) {
      rollbackTasks.push(() => restoreStorageValue(SEARCH_SETTINGS_KEY, snapshot.searchSettings));
    }
    if (touched.manualNav) {
      rollbackTasks.push(() => restoreStorageValue(MANUAL_NAV_STORAGE_KEY, snapshot.manualNav));
    }

    const rollbackResults = await Promise.allSettled(rollbackTasks.map((restore) => restore()));
    if (rollbackResults.some((result) => result.status === "rejected")) {
      throw new Error("导入失败，且部分旧数据未能恢复，请刷新页面后检查数据");
    }
    throw error;
  }

  if (nextSearchSettings) {
    applySearchSettings(nextSearchSettings);
    markSearchSettingsPersisted(nextSearchSettings);
  }
  if (data.appearance || data.backgroundImage) {
    await setCurrentAppearance(nextAppearance, {
      persist: false,
      ...(data.backgroundImage ? { backgroundImageDataUrl: data.backgroundImage } : {}),
    });
    markAppearancePersisted(
      nextAppearance,
      data.backgroundImage ? data.backgroundImage : getCurrentBackgroundImageDataUrl(),
    );
  }
  if (nextSiteIconSettings) {
    // 设置已经写进存储，这里同步运行时快照，设置面板与图标解析无需刷新即可生效。
    applySiteIconSettings(nextSiteIconSettings);
  }

  return { state: newState, skippedLinkCount };
}

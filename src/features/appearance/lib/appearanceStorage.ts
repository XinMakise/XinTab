import { storage } from "@/shared/browser/storage";
import { normalizeSurfaceMaterial } from "@/shared/lib/surfaceMaterial";
import {
  normalizeLayoutDensity,
  normalizeUiScale,
  normalizeUiScaleMode,
} from "./appearanceScale";
import { appearancePresets } from "./appearancePresets";
import {
  APPEARANCE_STORAGE_KEY,
  type AppearanceSettings,
} from "./appearanceTypes";

/**
 * 外观配置的结构版本。
 *
 * v2 之前没有这个字段，且默认是深色；升到 v2 时默认改成浅色并配了内置背景，
 * 老配置在**读取时**迁移一次（见 `migrateStoredAppearance`），导入备份不受影响。
 */
const APPEARANCE_SCHEMA_VERSION = 2;

export function defaultAppearance(): AppearanceSettings {
  return {
    schemaVersion: APPEARANCE_SCHEMA_VERSION,
    mode: "preset",
    // 默认浅色：新标签页主要在白天使用，浅色配默认背景图的观感更接近「空白纸」。
    themeMode: "light",
    presetGroupId: "rose_pine",
    custom: {
      backgroundHex: "#f4f7fb",
      foregroundHex: "#0f172a",
      primaryHex: "#334155",
    },
    radiusRem: 1.25,
    fontScale: 1,
    uiScaleMode: "auto",
    layoutDensity: "standard",
    // 无衬线体做默认：这是一个效率型起始页，衬线体与定位不符。
    // 也与 AppearancePanel 里"DM Sans（默认）"的标注一致（此前两者矛盾）。
    font: "dm_sans",
    cardOpacity: 0.5,
    categoryButtonOpacity: 1,
    cardMaterial: "transparent",
    categoryContainerEnabled: true,
    leftCategoryWidthPx: 120,
    topNavOpacity: 0.1,
    topNavMaterial: "transparent",
    searchBarOpacity: 0.3,
    searchBarMaterial: "transparent",
    backgroundImageKey: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim()) ? value.trim() : fallback;
}

export function normalizeAppearanceSettings(value: unknown): AppearanceSettings {
  const defaults = defaultAppearance();
  const saved = isRecord(value) ? value : {};  const custom = isRecord(saved.custom) ? saved.custom : {};
  const savedFontScale =
    typeof saved.fontScale === "number" && Number.isFinite(saved.fontScale)
      ? saved.fontScale
      : defaults.fontScale;
  const hasExplicitUiScaleMode = saved.uiScaleMode === "auto" || saved.uiScaleMode === "manual";
  const presetGroupId = appearancePresets.some((preset) => preset.id === saved.presetGroupId)
    ? (saved.presetGroupId as AppearanceSettings["presetGroupId"])
    : defaults.presetGroupId;
  const cardOpacity = clampNumber(saved.cardOpacity, defaults.cardOpacity, 0, 1);

  return {
    schemaVersion: APPEARANCE_SCHEMA_VERSION,
    mode: saved.mode === "custom" ? "custom" : "preset",
    // 缺失或非法的取值落到默认的浅色，而不是硬编码成深色。
    themeMode: saved.themeMode === "dark" ? "dark" : "light",
    presetGroupId,
    custom: {
      backgroundHex: normalizeHexColor(custom.backgroundHex, defaults.custom.backgroundHex),
      foregroundHex: normalizeHexColor(custom.foregroundHex, defaults.custom.foregroundHex),
      primaryHex: normalizeHexColor(custom.primaryHex, defaults.custom.primaryHex),
    },
    radiusRem: clampNumber(saved.radiusRem, defaults.radiusRem, 0, 1.25),
    fontScale: normalizeUiScale(savedFontScale),
    uiScaleMode: hasExplicitUiScaleMode
      ? normalizeUiScaleMode(saved.uiScaleMode)
      : savedFontScale !== defaults.fontScale
        ? "manual"
        : defaults.uiScaleMode,
    layoutDensity: normalizeLayoutDensity(saved.layoutDensity),
    font:
      saved.font === "dm_sans"
      || saved.font === "system"
      || saved.font === "crimson_pro"
      || saved.font === "lxgw_wenkai"
        ? saved.font
        : defaults.font,
    cardOpacity,
    categoryButtonOpacity: clampNumber(
      saved.categoryButtonOpacity,
      typeof saved.cardOpacity === "number" && Number.isFinite(saved.cardOpacity)
        ? cardOpacity
        : defaults.categoryButtonOpacity,
      0,
      1,
    ),
    cardMaterial: normalizeSurfaceMaterial(saved.cardMaterial, defaults.cardMaterial),
    categoryContainerEnabled:
      typeof saved.categoryContainerEnabled === "boolean"
        ? saved.categoryContainerEnabled
        : defaults.categoryContainerEnabled,
    leftCategoryWidthPx: clampNumber(
      saved.leftCategoryWidthPx,
      defaults.leftCategoryWidthPx,
      120,
      220,
    ),
    topNavOpacity: clampNumber(saved.topNavOpacity, defaults.topNavOpacity, 0, 1),
    topNavMaterial: normalizeSurfaceMaterial(saved.topNavMaterial, defaults.topNavMaterial),
    searchBarOpacity: clampNumber(saved.searchBarOpacity, defaults.searchBarOpacity, 0, 1),
    searchBarMaterial: normalizeSurfaceMaterial(
      saved.searchBarMaterial,
      defaults.searchBarMaterial,
    ),
    backgroundImageKey:
      typeof saved.backgroundImageKey === "string" && saved.backgroundImageKey.trim()
        ? saved.backgroundImageKey
        : null,
  };
}

/**
 * 老配置（没有 schemaVersion 或低于当前版本）只迁移主题模式：
 * 默认改浅色这件事应该对已在用的用户生效，否则他们永远见不到新默认值。
 * 只动 `themeMode`，其余选项一律按原样保留。
 */
function migrateStoredAppearance(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const version = typeof value.schemaVersion === "number" ? value.schemaVersion : 1;
  if (version >= APPEARANCE_SCHEMA_VERSION) return value;
  return { ...value, schemaVersion: APPEARANCE_SCHEMA_VERSION, themeMode: "light" };
}

export async function loadAppearance(): Promise<AppearanceSettings> {
  const saved = await storage.get<unknown>(APPEARANCE_STORAGE_KEY);
  return normalizeAppearanceSettings(migrateStoredAppearance(saved));
}

export async function saveAppearance(next: AppearanceSettings): Promise<void> {
  await storage.set(APPEARANCE_STORAGE_KEY, normalizeAppearanceSettings(next));
}

import { emitAppLayoutScaleChange } from "@/shared/lib/appScale";
import { subscribeViewportEnvironmentChange } from "@/shared/lib/viewportStore";
import {
  getSurfaceMaterialTokens,
  normalizeSurfaceMaterial,
} from "@/shared/lib/surfaceMaterial";
import {
  APPEARANCE_BG_KEY,
  getBackgroundImageDataUrl,
  removeBackgroundImage,
  setBackgroundImageDataUrl,
} from "./backgroundImageStore";
import { appearancePresets } from "./appearancePresets";
import {
  BACKGROUND_NONE_KEY,
  BUILTIN_BACKGROUND_URL,
  isStoredBackgroundKey,
} from "./defaultBackground";
import {
  getAppearanceLayoutMetrics,
  normalizeUiScale,
  normalizeUiScaleMode,
  scaleCssPx,
} from "./appearanceScale";
import {
  defaultAppearance,
  loadAppearance,
  normalizeAppearanceSettings,
  saveAppearance,
} from "./appearanceStorage";
import type { AppearanceSettings, ColorVars } from "./appearanceTypes";

/**
 * 浅色主题下的背景压白层。
 *
 * 默认背景是一张明度偏低的插画，浅色主题的深色文字直接压上去读不清。
 * 上浓下淡：顶部是搜索栏和文字最密的地方，需要更高的对比度；
 * 越往下越透，把插画本身的颜色留出来，不至于整页发灰。
 * 深色主题不加这一层，否则背景图的暗部会被冲淡。觉得太重/太轻就调这一个值。
 */
const LIGHT_BACKGROUND_SCRIM =
  "linear-gradient(hsl(0 0% 100% / 0.42) 0%, hsl(0 0% 100% / 0.2) 55%, hsl(0 0% 100% / 0.14) 100%)";

export type {
  AppearancePreset,
  AppearancePresetGroupId,
  AppearanceSettings,
  ColorVars,
  FontChoice,
  LayoutDensity,
  ThemeMode,
  UIScaleMode,
} from "./appearanceTypes";
export { APPEARANCE_STORAGE_KEY } from "./appearanceTypes";
export { appearancePresets } from "./appearancePresets";
export {
  LAYOUT_DENSITY_OPTIONS,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  UI_SCALE_MODE_OPTIONS,
  getAppearanceLayoutMetrics,
  normalizeLayoutDensity,
  normalizeUiScale,
  normalizeUiScaleMode,
  resolveAppearanceUiScale,
  resolveAutoUiScale,
} from "./appearanceScale";
export {
  defaultAppearance,
  loadAppearance,
  normalizeAppearanceSettings,
  saveAppearance,
} from "./appearanceStorage";

let currentAppearance: AppearanceSettings = defaultAppearance();let currentBackgroundImageDataUrl: string | null = null;
let persistedAppearance: AppearanceSettings = currentAppearance;
let persistedBackgroundImageDataUrl: string | null = null;
const listeners = new Set<(next: AppearanceSettings) => void>();
let appearanceHydrated = false;
let appearanceHydrationPromise: Promise<AppearanceRuntimeSnapshot> | null = null;
let appearanceRevision = 0;
let appearanceWriteQueue: Promise<void> = Promise.resolve();

export type AppearanceRuntimeSnapshot = {
  settings: AppearanceSettings;
  backgroundImageDataUrl: string | null;
};

export function getCurrentAppearance(): AppearanceSettings {
  return currentAppearance;
}

export function getCurrentBackgroundImageDataUrl(): string | null {
  return currentBackgroundImageDataUrl;
}

export function markAppearancePersisted(  settings: AppearanceSettings,
  backgroundImageDataUrl = currentBackgroundImageDataUrl,
): void {
  persistedAppearance = normalizeAppearanceSettings(settings);
  persistedBackgroundImageDataUrl = backgroundImageDataUrl;
}

/**
 * 背景图 key → 真正可用的图片地址。
 *
 * - `null` / `undefined`：没选过，用内置默认背景
 * - `"none"`：用户主动移除，确实不要背景
 * - 其它：IndexedDB 里的用户图片；取不到时退回默认背景，避免整页空白
 */
export async function resolveBackgroundImageUrl(
  key: string | null | undefined,
): Promise<string | null> {
  if (key === BACKGROUND_NONE_KEY) return null;
  if (!isStoredBackgroundKey(key)) return BUILTIN_BACKGROUND_URL;

  try {
    const stored = await getBackgroundImageDataUrl(key);
    return stored ?? BUILTIN_BACKGROUND_URL;
  } catch (error) {
    // IndexedDB 不可用不该让整页变成无背景，退到内置图。
    console.warn("Failed to load appearance background image", error);
    return BUILTIN_BACKGROUND_URL;
  }
}

/** 只读取并应用一次外观配置，供入口和设置面板共享。 */
export function hydrateAppearance(): Promise<AppearanceRuntimeSnapshot> {
  if (appearanceHydrated) {
    return Promise.resolve({
      settings: currentAppearance,
      backgroundImageDataUrl: currentBackgroundImageDataUrl,
    });
  }

  if (appearanceHydrationPromise) return appearanceHydrationPromise;

  const revisionAtStart = appearanceRevision;
  appearanceHydrationPromise = (async () => {
    const settings = await loadAppearance();
    const backgroundImageDataUrl = await resolveBackgroundImageUrl(settings.backgroundImageKey);
    if (revisionAtStart !== appearanceRevision) {
      appearanceHydrated = true;
      return {
        settings: currentAppearance,
        backgroundImageDataUrl: currentBackgroundImageDataUrl,
      };
    }
    await setCurrentAppearance(settings, {
      persist: false,
      backgroundImageDataUrl,
    });
    persistedAppearance = currentAppearance;
    persistedBackgroundImageDataUrl = backgroundImageDataUrl;
    appearanceHydrated = true;
    return { settings: currentAppearance, backgroundImageDataUrl };
  })().finally(() => {
    appearanceHydrationPromise = null;
  });

  return appearanceHydrationPromise;
}

export function subscribeAppearance(fn: (next: AppearanceSettings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * 不查存储就能定的背景地址：内置默认图 / 没有背景。
 * 用户上传的图只能在 IndexedDB 里异步取，这里返回 null 表示「交给异步解析」。
 */
function staticBackgroundUrl(key: string | null | undefined): string | null {
  if (key === BACKGROUND_NONE_KEY) return null;
  if (!isStoredBackgroundKey(key)) return BUILTIN_BACKGROUND_URL;
  return null;
}

function applyCurrentAppearance(
  next: AppearanceSettings,
  backgroundImageDataUrl?: string | null,
): void {
  const normalized = normalizeAppearanceSettings(next);
  currentAppearance = normalized;
  if (backgroundImageDataUrl !== undefined) {
    // 传 null 只代表「没有用户上传的图」，不代表「不要背景」：
    // 恢复默认外观时传的就是 null，但此时应该画出内置默认背景。
    currentBackgroundImageDataUrl =
      backgroundImageDataUrl ?? staticBackgroundUrl(normalized.backgroundImageKey);
  }
  applyAppearance(currentAppearance, { backgroundImageDataUrl: currentBackgroundImageDataUrl });
  listeners.forEach((listener) => listener(currentAppearance));
}

/** 顺序写入外观和背景图，失败时恢复最近一次已持久化快照。 */
export async function persistAppearance(
  next: AppearanceSettings,
  opts?: { backgroundImageDataUrl?: string | null },
): Promise<void> {
  if (!appearanceHydrated) {
    // Never save defaults over existing user settings when the initial read
    // failed; callers surface the error and the app can retry.
    await hydrateAppearance();
  }

  const hasBackgroundUpdate = Object.prototype.hasOwnProperty.call(opts ?? {}, "backgroundImageDataUrl");
  const backgroundImageDataUrl = hasBackgroundUpdate
    ? opts?.backgroundImageDataUrl ?? null
    : currentBackgroundImageDataUrl;
  const normalized = normalizeAppearanceSettings(next);
  const revision = ++appearanceRevision;

  applyCurrentAppearance(
    normalized,
    hasBackgroundUpdate ? backgroundImageDataUrl : undefined,
  );

  const queuedWrite = appearanceWriteQueue
    .catch(() => undefined)
    .then(async () => {
      if (hasBackgroundUpdate) {
        if (backgroundImageDataUrl) {
          await setBackgroundImageDataUrl(APPEARANCE_BG_KEY, backgroundImageDataUrl);
        } else {
          await removeBackgroundImage(APPEARANCE_BG_KEY);
        }
      }
      await saveAppearance(normalized);
      persistedAppearance = normalized;
      persistedBackgroundImageDataUrl = backgroundImageDataUrl;
    });

  const write = queuedWrite.catch(async (error) => {
    try {
      if (hasBackgroundUpdate) {
        if (persistedBackgroundImageDataUrl) {
          await setBackgroundImageDataUrl(APPEARANCE_BG_KEY, persistedBackgroundImageDataUrl);
        } else {
          await removeBackgroundImage(APPEARANCE_BG_KEY);
        }
      }
    } catch (rollbackError) {
      console.warn("Failed to rollback background image", rollbackError);
    }
    if (revision === appearanceRevision) {
      applyCurrentAppearance(persistedAppearance, persistedBackgroundImageDataUrl);
    }
    throw error;
  });

  appearanceWriteQueue = write.catch(() => undefined);
  await write;
}

export async function setCurrentAppearance(
  next: AppearanceSettings,
  opts?: { persist?: boolean; backgroundImageDataUrl?: string | null },
): Promise<void> {
  if (opts?.persist) {
    await persistAppearance(next, opts);
    return;
  }

  applyCurrentAppearance(
    next,
    Object.prototype.hasOwnProperty.call(opts ?? {}, "backgroundImageDataUrl")
      ? opts?.backgroundImageDataUrl ?? null
      : undefined,
  );
}

export function refreshCurrentAppearanceLayout(): void {
  if (normalizeUiScaleMode(currentAppearance.uiScaleMode) !== "auto") return;
  applyAppearance(currentAppearance, { backgroundImageDataUrl: currentBackgroundImageDataUrl });
}

export function subscribeAppearanceLayoutEnvironment(): () => void {
  if (typeof window === "undefined") return () => {};

  // Raw viewport/DPR changes only; app scale changes are emitted by this
  // function itself and would otherwise create a feedback loop.
  return subscribeViewportEnvironmentChange(() => refreshCurrentAppearanceLayout());
}

function setCssVar(name: string, value: string) {
  document.documentElement.style.setProperty(name, value);
}

function applyVars(vars: ColorVars) {
  const map: Record<keyof Required<ColorVars>, string> = {
    background: "--background",
    foreground: "--foreground",
    card: "--card",
    cardForeground: "--card-foreground",
    popover: "--popover",
    popoverForeground: "--popover-foreground",
    primary: "--primary",
    primaryForeground: "--primary-foreground",
    secondary: "--secondary",
    secondaryForeground: "--secondary-foreground",
    muted: "--muted",
    mutedForeground: "--muted-foreground",
    accent: "--accent",
    accentForeground: "--accent-foreground",
    border: "--border",
    input: "--input",
    ring: "--ring",
  };

  (Object.keys(map) as Array<keyof Required<ColorVars>>).forEach((k) => {
    const v = vars[k];
    if (typeof v === "string" && v.trim()) setCssVar(map[k], v);
  });
}

export function hexToHslTriplet(hex: string): string | null {
  const normalized = hex.trim().replace(/^#/, "");
  if (![3, 6].includes(normalized.length)) return null;
  const full =
    normalized.length === 3
      ? normalized
          .split("")
          .map((c) => c + c)
          .join("")
      : normalized;

  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  if ([r, g, b].some((n) => Number.isNaN(n))) return null;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  const hh = Math.round(h);
  const ss = Math.round(s * 100);
  const ll = Math.round(l * 100);
  return `${hh} ${ss}% ${ll}%`;
}

export function applyAppearance(
  settings: AppearanceSettings,
  opts?: { backgroundImageDataUrl?: string | null },
) {
  // Enable base dark tokens in index.css (default/custom mode relies on this)
  document.documentElement.classList.toggle("dark", settings.themeMode === "dark");

  const preset = appearancePresets.find((p) => p.id === settings.presetGroupId);
  if (settings.mode === "preset" && preset) {
    applyVars(settings.themeMode === "dark" ? preset.dark : preset.light);
  } else {
    const bg = hexToHslTriplet(settings.custom.backgroundHex);
    const fg = hexToHslTriplet(settings.custom.foregroundHex);
    const primary = hexToHslTriplet(settings.custom.primaryHex);
    if (bg) setCssVar("--background", bg);
    if (fg) setCssVar("--foreground", fg);
    if (primary) {
      setCssVar("--primary", primary);
      // primary-foreground: keep existing; user can switch preset if they want stronger contrast.
    }
    // Keep other tokens as-is; avoids broken contrast while still allowing personal tint.
  }

  const cardMaterial = normalizeSurfaceMaterial(settings.cardMaterial, "transparent");
  const topNavMaterial = normalizeSurfaceMaterial(settings.topNavMaterial, "blur");
  const searchBarMaterial = normalizeSurfaceMaterial(settings.searchBarMaterial, "blur");
  const cardMaterialTokens = getSurfaceMaterialTokens(cardMaterial);
  const topNavMaterialTokens = getSurfaceMaterialTokens(topNavMaterial);
  const searchBarMaterialTokens = getSurfaceMaterialTokens(searchBarMaterial);
  const categoryButtonOpacity = Number.isFinite(settings.categoryButtonOpacity)
    ? settings.categoryButtonOpacity
    : 1;
  const layoutMetrics = getAppearanceLayoutMetrics(settings);
  const baseLeftCategoryWidth = Math.min(
    220,
    Math.max(120, settings.leftCategoryWidthPx ?? 192),
  );

  setCssVar("--radius", `${Math.max(0, settings.radiusRem)}rem`);
  setCssVar("--app-ui-scale", String(layoutMetrics.uiScale));
  setCssVar("--app-density-scale", String(layoutMetrics.densityScale));
  setCssVar("--app-font-scale", String(normalizeUiScale(layoutMetrics.uiScale)));
  setCssVar("--app-link-card-min-width", layoutMetrics.linkCardMinWidth);
  setCssVar("--app-link-card-icon-only-size", layoutMetrics.linkCardIconOnlySize);
  setCssVar("--app-recent-visits-card-scale", String(layoutMetrics.contentScale));
  setCssVar("--app-recent-visits-min-column-width", layoutMetrics.recentVisitsMinColumnWidth);
  setCssVar(
    "--app-card-opacity",
    String(Math.min(1, Math.max(0, settings.cardOpacity))),
  );
  setCssVar(
    "--app-category-button-opacity",
    String(Math.min(1, Math.max(0, categoryButtonOpacity))),
  );
  setCssVar("--app-card-material-filter", cardMaterialTokens.filter);
  setCssVar("--app-card-material-overlay", cardMaterialTokens.overlay);
  setCssVar(
    "--app-left-category-width",
    scaleCssPx(baseLeftCategoryWidth, layoutMetrics.uiScale),
  );
  setCssVar(
    "--app-topnav-opacity",
    String(Math.min(1, Math.max(0, settings.topNavOpacity ?? 0.8))),
  );
  setCssVar("--app-topnav-material-filter", topNavMaterialTokens.filter);
  setCssVar("--app-topnav-material-overlay", topNavMaterialTokens.overlay);
  setCssVar(
    "--app-searchbar-opacity",
    String(Math.min(1, Math.max(0, settings.searchBarOpacity ?? 0.8))),
  );
  setCssVar("--app-searchbar-material-filter", searchBarMaterialTokens.filter);
  setCssVar("--app-searchbar-material-overlay", searchBarMaterialTokens.overlay);
  setCssVar(
    "--app-font-family",
    settings.font === "system"
      ? "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'Noto Sans', sans-serif"
      : settings.font === "crimson_pro"
        ? "'Crimson Pro', ui-serif, Georgia, Cambria, 'Times New Roman', Times, 'Songti SC', 'SimSun', 'Noto Serif CJK SC', serif"
        : "'DM Sans', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'Noto Sans', sans-serif",
  );

  const dataUrl = opts?.backgroundImageDataUrl ?? null;
  const imageLayer = dataUrl ? `url('${dataUrl.replace(/'/g, "\\'")}')` : null;
  const scrim = settings.themeMode === "light" ? LIGHT_BACKGROUND_SCRIM : null;
  const bgUrl = imageLayer ? (scrim ? `${scrim}, ${imageLayer}` : imageLayer) : "none";

  // Keep CSS var for existing styling, but also set <body> directly so the
  // background image works even if CSS layering/selector changes.
  setCssVar("--app-bg-image", bgUrl);
  if (typeof document !== "undefined") {
    document.body.style.backgroundImage = bgUrl;
    document.body.style.backgroundRepeat = "no-repeat";
    document.body.style.backgroundSize = "cover";
    document.body.style.backgroundPosition = "center";
    document.body.style.backgroundAttachment = "fixed";
  }

  emitAppLayoutScaleChange();
}

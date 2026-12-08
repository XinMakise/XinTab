import {
  BASE_LINK_CARD_ICON_ONLY_SIZE,
  BASE_LINK_CARD_MIN_WIDTH,
  BASE_RECENT_VISITS_CARD_MIN_WIDTH,
} from "@/shared/lib/appScale";
import type { AppearanceSettings, LayoutDensity, UIScaleMode } from "./appearanceTypes";

export const UI_SCALE_MIN = 0.9;
export const UI_SCALE_MAX = 1.4;
export const UI_SCALE_DEFAULT = 1;

// The interface is tuned for a 150% Windows desktop scale. On a 125% display
// scale the same CSS dimensions occupy less physical space, so compensate by
// scaling the desktop UI up to the same physical size.
const AUTO_SCALE_REFERENCE_DPR = 1.5;
const AUTO_SCALE_DESKTOP_MIN_WIDTH = 1200;

export const UI_SCALE_MODE_OPTIONS: Array<{
  value: UIScaleMode;
  label: string;
  description: string;
}> = [
  {
    value: "auto",
    label: "自动适配",
    description: "根据系统缩放和可用视口自动调整界面大小。",
  },
  {
    value: "manual",
    label: "手动调整",
    description: "完全使用下方界面大小。",
  },
];

export const LAYOUT_DENSITY_OPTIONS: Array<{
  value: LayoutDensity;
  label: string;
  description: string;
}> = [
  {
    value: "compact",
    label: "紧凑",
    description: "显示更多卡片，适合大屏或高信息密度。",
  },
  {
    value: "standard",
    label: "标准",
    description: "平衡可读性和数量。",
  },
  {
    value: "comfortable",
    label: "舒适",
    description: "卡片更大，适合高分小屏。",
  },
];

const LAYOUT_DENSITY_SCALE: Record<LayoutDensity, number> = {
  compact: 0.92,
  standard: 1,
  comfortable: 1.12,
};

export type UIScaleEnvironment = {
  devicePixelRatio?: number;
  viewportWidth?: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundScale(value: number): number {
  return Number(value.toFixed(3));
}

function toCssPx(value: number): string {
  return `${Number(value.toFixed(3))}px`;
}

export function normalizeUiScale(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return UI_SCALE_DEFAULT;
  return roundScale(clamp(value, UI_SCALE_MIN, UI_SCALE_MAX));
}

export function normalizeUiScaleMode(value: unknown): UIScaleMode {
  return value === "manual" ? "manual" : "auto";
}

export function normalizeLayoutDensity(value: unknown): LayoutDensity {
  return value === "compact" || value === "comfortable" ? value : "standard";
}

export function getBrowserUiScaleEnvironment(): UIScaleEnvironment {
  if (typeof window === "undefined") return {};

  return {
    devicePixelRatio: window.devicePixelRatio,
    viewportWidth: window.visualViewport?.width ?? window.innerWidth,
  };
}

export function resolveAutoUiScale(env: UIScaleEnvironment = getBrowserUiScaleEnvironment()): number {
  const dpr = typeof env.devicePixelRatio === "number" ? env.devicePixelRatio : 1;
  const width = typeof env.viewportWidth === "number" ? env.viewportWidth : Number.POSITIVE_INFINITY;

  if (!Number.isFinite(dpr) || !Number.isFinite(width)) return UI_SCALE_DEFAULT;
  if (
    width >= AUTO_SCALE_DESKTOP_MIN_WIDTH &&
    dpr >= 1.25 &&
    dpr < AUTO_SCALE_REFERENCE_DPR
  ) {
    return normalizeUiScale(AUTO_SCALE_REFERENCE_DPR / dpr);
  }
  if (dpr >= 1.75 && width >= 1280 && width <= 1800) return 1.14;
  if (dpr >= 1.5 && width >= 1400 && width <= 1900) return 1.1;

  return UI_SCALE_DEFAULT;
}

export function resolveAppearanceUiScale(
  settings: Pick<AppearanceSettings, "fontScale" | "uiScaleMode">,
  env: UIScaleEnvironment = getBrowserUiScaleEnvironment(),
): number {
  const baseScale = normalizeUiScale(settings.fontScale);
  const mode = normalizeUiScaleMode(settings.uiScaleMode);

  if (mode !== "auto") return baseScale;

  // 「自动适配」下停在 100% 表示交给系统缩放补偿；一旦用户拖动过滑块，
  // 就按用户设定生效。
  // 旧实现是 Math.max(baseScale, 自动补偿)，而自动补偿恒 >= 1，
  // 于是把界面大小往 100% 以下调（90%~99%）永远没有效果。
  if (baseScale === UI_SCALE_DEFAULT) return resolveAutoUiScale(env);

  return baseScale;
}

export function getLayoutDensityScale(value: unknown): number {
  return LAYOUT_DENSITY_SCALE[normalizeLayoutDensity(value)];
}

export function scaleCssPx(basePx: number, uiScale: number, densityScale = 1): string {
  return toCssPx(basePx * uiScale * densityScale);
}

export function getAppearanceLayoutMetrics(
  settings: Pick<AppearanceSettings, "fontScale" | "uiScaleMode" | "layoutDensity">,
  env: UIScaleEnvironment = getBrowserUiScaleEnvironment(),
) {
  const uiScale = resolveAppearanceUiScale(settings, env);
  const densityScale = getLayoutDensityScale(settings.layoutDensity);
  const contentScale = uiScale * densityScale;

  return {
    uiScale,
    densityScale,
    contentScale: roundScale(contentScale),
    linkCardMinWidth: scaleCssPx(BASE_LINK_CARD_MIN_WIDTH, uiScale, densityScale),
    linkCardIconOnlySize: scaleCssPx(BASE_LINK_CARD_ICON_ONLY_SIZE, uiScale, densityScale),
    recentVisitsMinColumnWidth: scaleCssPx(BASE_RECENT_VISITS_CARD_MIN_WIDTH, uiScale, densityScale),
  };
}

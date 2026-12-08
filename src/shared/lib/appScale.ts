export const APP_LAYOUT_SCALE_CHANGE_EVENT = "xintab:layout-scale-change";

export const DEFAULT_APP_UI_SCALE = 1;
export const DEFAULT_APP_DENSITY_SCALE = 1;
export const BASE_LINK_CARD_MIN_WIDTH = 80;
export const BASE_LINK_CARD_ICON_ONLY_SIZE = 65.333;
export const BASE_RECENT_VISITS_CARD_MIN_WIDTH = 176;

function parseCssNumber(value: string | null | undefined): number | null {
  if (!value) return null;

  const parsed = Number.parseFloat(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function readRootCssValue(name: string): string | null {
  if (typeof document === "undefined") return null;

  const root = document.documentElement;
  const inlineValue = root.style.getPropertyValue(name);
  if (inlineValue.trim()) return inlineValue;

  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return null;
  }

  return window.getComputedStyle(root).getPropertyValue(name);
}

export function readRootCssNumber(name: string, fallback: number): number {
  return parseCssNumber(readRootCssValue(name)) ?? fallback;
}

export function readRootCssPx(name: string, fallback: number): number {
  return readRootCssNumber(name, fallback);
}

export function getRuntimeAppUiScale(): number {
  return readRootCssNumber("--app-ui-scale", DEFAULT_APP_UI_SCALE);
}

export function getRuntimeAppDensityScale(): number {
  return readRootCssNumber("--app-density-scale", DEFAULT_APP_DENSITY_SCALE);
}

export function getRuntimeLinkCardMinWidth(): number {
  return readRootCssPx("--app-link-card-min-width", BASE_LINK_CARD_MIN_WIDTH);
}

export function getRuntimeLinkCardIconOnlySize(): number {
  return readRootCssPx("--app-link-card-icon-only-size", BASE_LINK_CARD_ICON_ONLY_SIZE);
}

/**
 * 卡片窄到放不下标题+域名时，退化为纯图标方块。
 *
 * 栅格层（useResponsiveGridStyle）按容器实测列宽判定，这里是唯一的判定公式，
 * 避免渲染层与栅格层各写一份阈值。
 */
export function shouldUseIconOnlyLinkCard(
  cardWidth: number,
  threshold = BASE_LINK_CARD_MIN_WIDTH,
) {
  return cardWidth > 0 && cardWidth <= threshold;
}

export function getRuntimeRecentVisitsCardScale(): number {
  return readRootCssNumber(
    "--app-recent-visits-card-scale",
    DEFAULT_APP_UI_SCALE * DEFAULT_APP_DENSITY_SCALE,
  );
}

/**
 * 根字号（px）。`src/index.css` 把 html font-size 设为 `16px * --app-font-scale`，
 * 而 AppShell 的 `max-w-6xl`、`px-4/6/8` 都是 rem 单位，所以按视口推算容器宽度时
 * 必须跟着根字号走，否则界面缩放后估算值与真实布局对不上。
 */
export function getRuntimeRootFontSize(): number {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return 16;
  }

  const parsed = Number.parseFloat(
    window.getComputedStyle(document.documentElement).fontSize,
  );
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 16;
}

export function getRuntimeRecentVisitsMinColumnWidth(): number {
  return readRootCssPx(
    "--app-recent-visits-min-column-width",
    BASE_RECENT_VISITS_CARD_MIN_WIDTH,
  );
}

export function emitAppLayoutScaleChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(APP_LAYOUT_SCALE_CHANGE_EVENT));
}

export function subscribeAppLayoutScaleChange(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  window.addEventListener(APP_LAYOUT_SCALE_CHANGE_EVENT, callback);
  return () => window.removeEventListener(APP_LAYOUT_SCALE_CHANGE_EVENT, callback);
}

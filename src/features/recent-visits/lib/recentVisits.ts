import {
  callChromeApi,
  getChrome,
  hasChromeHistory,
  type ChromeHistoryItem,
} from "@/shared/browser/chrome";
import {
  BASE_RECENT_VISITS_CARD_MIN_WIDTH,
  getRuntimeRootFontSize,
} from "@/shared/lib/appScale";
import { extractSiteName, normalizeComparableHost } from "@/entities/link";
import type { RecentVisitItem } from "@/shared/types/recent-visit";

export const RECENT_VISITS_LIMIT = 10;
export const RECENT_VISITS_MIN = 4;
export const RECENT_VISITS_MAX = 20;
export const RECENT_VISITS_CARD_SIZE_DEFAULT = 100;
export const RECENT_VISITS_CARD_SIZE_MIN = 80;
export const RECENT_VISITS_CARD_SIZE_MAX = 120;
export const RECENT_VISITS_ROWS_DEFAULT = 2;
export const RECENT_VISITS_ROWS_MIN = 1;
export const RECENT_VISITS_ROWS_MAX = 2;
export const RECENT_VISITS_CONTENT_MAX_WIDTH = 1152;

// AppShell 内容列的布局约束：`<main className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">`。
// 这三个值必须与 Tailwind 的 `max-w-6xl`（72rem）和 `px-4/6/8`（1/1.5/2rem）保持一致，
// 并且断点用的是 Tailwind 默认的 sm=640px / lg=1024px。
const APP_SHELL_MAX_WIDTH_REM = 72;
const APP_SHELL_PADDING_BASE_REM = 1;
const APP_SHELL_PADDING_SM_REM = 1.5;
const APP_SHELL_PADDING_LG_REM = 2;
const TAILWIND_SM_BREAKPOINT = 640;
const TAILWIND_LG_BREAKPOINT = 1024;

const RECENT_VISITS_GRID_GAP = 12;
const RECENT_VISITS_CARD_MIN_WIDTH_BASE = BASE_RECENT_VISITS_CARD_MIN_WIDTH;
const HISTORY_SEARCH_MAX_RESULTS = 1000;
const DISTINCT_RECENT_VISITS_MULTIPLIER = 5;
const DISTINCT_RECENT_VISITS_MIN_WINDOW = 50;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeRecentVisitsLimit(value: number | undefined): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return RECENT_VISITS_LIMIT;
  }

  return clamp(Math.round(value), RECENT_VISITS_MIN, RECENT_VISITS_MAX);
}

function normalizeRecentVisitsFetchLimit(value: number | undefined): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return RECENT_VISITS_LIMIT;
  }

  return clamp(Math.round(value), 1, HISTORY_SEARCH_MAX_RESULTS);
}

export function normalizeRecentVisitsCardSize(value: number | undefined): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return RECENT_VISITS_CARD_SIZE_DEFAULT;
  }

  return clamp(Math.round(value), RECENT_VISITS_CARD_SIZE_MIN, RECENT_VISITS_CARD_SIZE_MAX);
}

export function normalizeRecentVisitsRows(
  value: number | undefined,
  legacyCount?: number,
): number {
  if (typeof value === "number" && !Number.isNaN(value)) {
    return clamp(Math.round(value), RECENT_VISITS_ROWS_MIN, RECENT_VISITS_ROWS_MAX);
  }

  if (typeof legacyCount === "number" && !Number.isNaN(legacyCount)) {
    return legacyCount <= 6 ? 1 : 2;
  }

  return RECENT_VISITS_ROWS_DEFAULT;
}

export function getRecentVisitsMinColumnWidth(cardSize?: number, layoutScale = 1): number {
  return Math.round(
    RECENT_VISITS_CARD_MIN_WIDTH_BASE * (normalizeRecentVisitsCardSize(cardSize) / 100) * layoutScale,
  );
}

export function getRecentVisitsColumnsPerRow(
  containerWidth: number,
  cardSize?: number,
  layoutScale = 1,
): number {
  const minColumnWidth = getRecentVisitsMinColumnWidth(cardSize, layoutScale);
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return 1;
  }

  return Math.max(
    1,
    Math.floor(
      (Math.max(containerWidth, minColumnWidth) + RECENT_VISITS_GRID_GAP)
        / (minColumnWidth + RECENT_VISITS_GRID_GAP),
    ),
  );
}

export function getRecentVisitsVisibleCount(
  containerWidth: number,
  rows?: number,
  cardSize?: number,
  layoutScale = 1,
): number {
  return getRecentVisitsColumnsPerRow(containerWidth, cardSize, layoutScale) * normalizeRecentVisitsRows(rows);
}

/**
 * 按布局视口宽度推算最近访问栅格的可用宽度。
 *
 * 仅在没有 DOM 可测量时作为兜底（SSR、测试、首次渲染前）。有 DOM 时请改用
 * `useRecentVisitsContentWidth`，它直接量 AppShell 的内容列，两者永远一致。
 *
 * 公式必须复刻 `<main className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">`：
 * `max-w-6xl` 约束的是 border-box，padding 还要再减一次；padding 与 max-width
 * 都是 rem，界面缩放会改根字号，必须跟着换算。
 *
 * @param layoutViewportWidth 不含滚动条的布局视口宽度（`window.innerWidth` 含滚动条，会偏大）
 */
export function estimateRecentVisitsContentWidth(layoutViewportWidth?: number): number {
  if (typeof layoutViewportWidth !== "number" || Number.isNaN(layoutViewportWidth)) {
    return RECENT_VISITS_CONTENT_MAX_WIDTH;
  }

  const rootFontSize = getRuntimeRootFontSize();
  const paddingRem =
    layoutViewportWidth >= TAILWIND_LG_BREAKPOINT
      ? APP_SHELL_PADDING_LG_REM
      : layoutViewportWidth >= TAILWIND_SM_BREAKPOINT
        ? APP_SHELL_PADDING_SM_REM
        : APP_SHELL_PADDING_BASE_REM;
  const borderBoxWidth = Math.min(
    layoutViewportWidth,
    APP_SHELL_MAX_WIDTH_REM * rootFontSize,
  );
  const contentWidth = borderBoxWidth - paddingRem * 2 * rootFontSize;

  return Math.max(getRecentVisitsMinColumnWidth(), Math.round(contentWidth));
}

function isSupportedHistoryUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeRecentVisitTitle(title: string | undefined, url: string): string {
  const normalizedTitle = title?.trim();
  if (normalizedTitle) return normalizedTitle;
  return extractSiteName(url);
}

function toRecentVisitItem(item: ChromeHistoryItem): RecentVisitItem | null {
  if (!item.url || !isSupportedHistoryUrl(item.url)) return null;

  try {
    const parsed = new URL(item.url);
    const origin = parsed.origin;
    const host = normalizeComparableHost(parsed.hostname) || parsed.hostname;

    return {
      id: host,
      title: normalizeRecentVisitTitle(item.title, item.url),
      url: item.url,
      origin,
      lastVisitedAt: item.lastVisitTime ?? 0,
    };
  } catch {
    return null;
  }
}

export function normalizeRecentVisitItems(
  items: ChromeHistoryItem[],
  limit = RECENT_VISITS_LIMIT,
): RecentVisitItem[] {
  const ordered = [...items].sort(
    (a, b) => (b.lastVisitTime ?? 0) - (a.lastVisitTime ?? 0),
  );
  const seenDomains = new Set<string>();
  const normalized: RecentVisitItem[] = [];

  for (const item of ordered) {
    const visit = toRecentVisitItem(item);
    if (!visit || seenDomains.has(visit.id)) continue;

    seenDomains.add(visit.id);
    normalized.push(visit);

    if (normalized.length >= limit) break;
  }

  return normalized;
}

function getRecentVisitsSearchWindow(limit: number): number {
  return clamp(
    Math.max(
      limit,
      limit * DISTINCT_RECENT_VISITS_MULTIPLIER,
      DISTINCT_RECENT_VISITS_MIN_WINDOW,
    ),
    1,
    HISTORY_SEARCH_MAX_RESULTS,
  );
}

export async function getRecentVisitItems(
  limit = RECENT_VISITS_LIMIT,
): Promise<RecentVisitItem[]> {
  if (!hasChromeHistory()) return [];

  const chrome = getChrome();
  const normalizedLimit = normalizeRecentVisitsFetchLimit(limit);
  const searchWindow = getRecentVisitsSearchWindow(normalizedLimit);

  const search = chrome?.history?.search;
  if (!search) throw new Error("Chrome history search API is not available");
  const items = await callChromeApi<ChromeHistoryItem[]>(
    (done) => search(
      {
        text: "",
        startTime: 0,
        maxResults: searchWindow,
      },
      (result) => done(result),
    ),
    "读取 Chrome 历史失败",
  );
  return normalizeRecentVisitItems(items, normalizedLimit);
}

export function formatRecentVisitTime(lastVisitedAt: number, now = Date.now()): string {
  if (!lastVisitedAt) return "刚刚";

  const diffMs = Math.max(0, now - lastVisitedAt);
  const diffMinutes = Math.floor(diffMs / 60_000);

  if (diffMinutes < 1) return "刚刚";
  if (diffMinutes < 60) return `${diffMinutes} 分钟前`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} 小时前`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} 天前`;

  const visitDate = new Date(lastVisitedAt);
  return `${visitDate.getMonth() + 1} 月 ${visitDate.getDate()} 日`;
}

export function formatRecentVisitUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const pathname =
      parsed.pathname && parsed.pathname !== "/"
        ? parsed.pathname.replace(/\/$/, "")
        : "";
    return `${parsed.host}${pathname}`;
  } catch {
    return url;
  }
}

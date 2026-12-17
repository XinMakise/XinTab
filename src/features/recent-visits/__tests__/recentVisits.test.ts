import { afterEach, describe, expect, it } from "vitest";

import type { ChromeHistoryItem, ChromeLike } from "@/shared/browser/chrome";
import {
  RECENT_VISITS_CONTENT_MAX_WIDTH,
  RECENT_VISITS_LIMIT,
  RECENT_VISITS_MAX,
  estimateRecentVisitsContentWidth,
  formatRecentVisitTime,
  formatRecentVisitUrl,
  getRecentVisitItems,
  getRecentVisitsColumnsPerRow,
  getRecentVisitsMinColumnWidth,
  normalizeRecentVisitItems,
} from "@/features/recent-visits";

const chromeHost = globalThis as typeof globalThis & { chrome?: ChromeLike };
const originalChrome = chromeHost.chrome;

function setGlobalChrome(chrome: ChromeLike | undefined) {
  if (chrome === undefined) {
    delete chromeHost.chrome;
    return;
  }

  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    writable: true,
    value: chrome,
  });
}

afterEach(() => {
  setGlobalChrome(originalChrome);
});

describe("recentVisits", () => {
  it("scales the recent visits minimum column width", () => {
    expect(getRecentVisitsMinColumnWidth(110, 1.2)).toBe(232);
  });

  describe("estimateRecentVisitsContentWidth", () => {
    const originalGetComputedStyle = window.getComputedStyle;

    afterEach(() => {
      window.getComputedStyle = originalGetComputedStyle;
    });

    /** 模拟 `html { font-size: calc(16px * --app-font-scale) }` 的结果。 */
    function mockRootFontSize(px: number) {
      window.getComputedStyle = ((element: Element) => {
        if (element === document.documentElement) {
          return { fontSize: `${px}px` } as CSSStyleDeclaration;
        }
        return originalGetComputedStyle(element);
      }) as typeof window.getComputedStyle;
    }

    it("treats max-w-6xl as border-box and subtracts padding on wide viewports", () => {
      mockRootFontSize(16);

      // 1440 → border-box 被 max-w-6xl (72rem = 1152) 截断，再减 lg padding 2 × 32
      expect(estimateRecentVisitsContentWidth(1440)).toBe(1088);
      expect(estimateRecentVisitsContentWidth(1920)).toBe(1088);
      // 1100 未触发 max-width：1100 - 64 = 1036
      expect(estimateRecentVisitsContentWidth(1100)).toBe(1036);
    });

    it("applies the sm breakpoint padding (1.5rem per side) between sm and lg", () => {
      mockRootFontSize(16);

      expect(estimateRecentVisitsContentWidth(1000)).toBe(952);
      expect(estimateRecentVisitsContentWidth(640)).toBe(592);
    });

    it("applies the base padding (1rem per side) below the sm breakpoint", () => {
      mockRootFontSize(16);

      expect(estimateRecentVisitsContentWidth(630)).toBe(598);
    });

    it("scales padding and max width with the root font size", () => {
      mockRootFontSize(22.4); // fontScale = 1.4

      // max-w-6xl = 72 × 22.4 = 1612.8；1920 - 2 × 44.8 = 1830.4 → 取 1612.8 - 89.6
      expect(estimateRecentVisitsContentWidth(1920)).toBe(1523);
      // 1200 - 89.6 = 1110.4
      expect(estimateRecentVisitsContentWidth(1200)).toBe(1110);
    });

    it("falls back to the max content width without a viewport", () => {
      expect(estimateRecentVisitsContentWidth(undefined)).toBe(RECENT_VISITS_CONTENT_MAX_WIDTH);
    });
  });

  describe("getRecentVisitsColumnsPerRow", () => {
    it("matches CSS auto-fit column count", () => {
      // 容器 1152、最小列宽 176、间距 12 → floor((1152 + 12) / (176 + 12)) = 6
      expect(getRecentVisitsColumnsPerRow(1152, 100, 1)).toBe(6);
      // 6 列至少需要 6 * 176 + 5 * 12 = 1116；少 1px 就退到 5 列
      expect(getRecentVisitsColumnsPerRow(1116, 100, 1)).toBe(6);
      expect(getRecentVisitsColumnsPerRow(1115, 100, 1)).toBe(5);
    });

    it("returns a single column for unusable widths", () => {
      expect(getRecentVisitsColumnsPerRow(0, 100, 1)).toBe(1);
      expect(getRecentVisitsColumnsPerRow(Number.NaN, 100, 1)).toBe(1);
    });
  });

  it("merges www and apex hosts into a single recent visit", () => {
    const items: ChromeHistoryItem[] = [
      { url: "https://www.example.com/a", title: "WWW", lastVisitTime: 2_000 },
      { url: "https://example.com/b", title: "Apex", lastVisitTime: 1_000 },
    ];

    const normalized = normalizeRecentVisitItems(items);

    expect(normalized).toHaveLength(1);
    expect(normalized[0]).toMatchObject({
      id: "example.com",
      title: "WWW",
      url: "https://www.example.com/a",
    });
  });

  it("filters non-http urls, deduplicates by normalized hostname, and keeps the newest items first", () => {
    const items: ChromeHistoryItem[] = [
      {
        url: "https://github.com/openai/openai",
        title: "OpenAI Repo",
        lastVisitTime: 3_000,
      },
      {
        url: "https://github.com/docs",
        title: "GitHub Docs",
        lastVisitTime: 2_000,
      },
      {
        url: "http://github.com/features",
        title: "GitHub Features",
        lastVisitTime: 3_500,
      },
      {
        url: "https://docs.github.com/en",
        title: "Docs",
        lastVisitTime: 2_500,
      },
      {
        url: "chrome://settings",
        title: "Settings",
        lastVisitTime: 4_000,
      },
      {
        url: "https://developer.mozilla.org/en-US/docs",
        title: "",
        lastVisitTime: 1_500,
      },
    ];

    expect(normalizeRecentVisitItems(items, RECENT_VISITS_LIMIT)).toEqual([
      {
        id: "github.com",
        title: "GitHub Features",
        url: "http://github.com/features",
        origin: "http://github.com",
        lastVisitedAt: 3_500,
      },
      {
        id: "docs.github.com",
        title: "Docs",
        url: "https://docs.github.com/en",
        origin: "https://docs.github.com",
        lastVisitedAt: 2_500,
      },
      {
        id: "developer.mozilla.org",
        title: "developer.mozilla.org/en-US",
        url: "https://developer.mozilla.org/en-US/docs",
        origin: "https://developer.mozilla.org",
        lastVisitedAt: 1_500,
      },
    ]);
  });

  it("queries chrome history and returns normalized recent visits", async () => {
    const chrome: ChromeLike = {
      runtime: {},
      history: {
        search: (_query, callback) => {
          callback([
            {
              url: "https://react.dev/learn",
              title: "Learn React",
              lastVisitTime: 7_000,
            },
            {
              url: "https://react.dev/blog",
              title: "React Blog",
              lastVisitTime: 6_000,
            },
            {
              url: "https://vite.dev/guide/",
              title: "Vite Guide",
              lastVisitTime: 5_000,
            },
          ]);
        },
      },
    };

    setGlobalChrome(chrome);

    await expect(getRecentVisitItems(10)).resolves.toEqual([
      {
        id: "react.dev",
        title: "Learn React",
        url: "https://react.dev/learn",
        origin: "https://react.dev",
        lastVisitedAt: 7_000,
      },
      {
        id: "vite.dev",
        title: "Vite Guide",
        url: "https://vite.dev/guide/",
        origin: "https://vite.dev",
        lastVisitedAt: 5_000,
      },
    ]);
  });

  it("over-fetches raw history so repeated same-domain pages do not collapse the card list", async () => {
    let requestedMaxResults: number | undefined;
    const chrome: ChromeLike = {
      runtime: {},
      history: {
        search: (query, callback) => {
          requestedMaxResults = query.maxResults;

          if (query.maxResults <= 3) {
            callback([
              {
                url: "https://openai.com/a",
                title: "A",
                lastVisitTime: 9_000,
              },
              {
                url: "https://openai.com/b",
                title: "B",
                lastVisitTime: 8_000,
              },
              {
                url: "https://openai.com/c",
                title: "C",
                lastVisitTime: 7_000,
              },
            ]);
            return;
          }

          callback([
            {
              url: "https://openai.com/a",
              title: "A",
              lastVisitTime: 9_000,
            },
            {
              url: "https://openai.com/b",
              title: "B",
              lastVisitTime: 8_000,
            },
            {
              url: "https://openai.com/c",
              title: "C",
              lastVisitTime: 7_000,
            },
            {
              url: "https://react.dev/learn",
              title: "React",
              lastVisitTime: 6_000,
            },
            {
              url: "https://vite.dev/guide",
              title: "Vite",
              lastVisitTime: 5_000,
            },
          ]);
        },
      },
    };

    setGlobalChrome(chrome);

    await expect(getRecentVisitItems(3)).resolves.toEqual([
      {
        id: "openai.com",
        title: "A",
        url: "https://openai.com/a",
        origin: "https://openai.com",
        lastVisitedAt: 9_000,
      },
      {
        id: "react.dev",
        title: "React",
        url: "https://react.dev/learn",
        origin: "https://react.dev",
        lastVisitedAt: 6_000,
      },
      {
        id: "vite.dev",
        title: "Vite",
        url: "https://vite.dev/guide",
        origin: "https://vite.dev",
        lastVisitedAt: 5_000,
      },
    ]);
    expect(requestedMaxResults).toBeGreaterThan(3);
  });

  it("paginates older history when recent pages are concentrated on one domain", async () => {
    const calls: Array<{ endTime?: number; maxResults: number }> = [];
    const chrome: ChromeLike = {
      runtime: {},
      history: {
        search: (query, callback) => {
          calls.push({ endTime: query.endTime, maxResults: query.maxResults });

          if (query.endTime === undefined) {
            // 第一页全是同一站点的不同页面
            callback(
              Array.from({ length: query.maxResults }, (_, index) => ({
                url: `https://video.example.com/watch?v=${index}`,
                title: `Video ${index}`,
                lastVisitTime: 10_000 - index,
              })),
            );
            return;
          }

          callback([
            { url: "https://github.com/a", title: "GitHub", lastVisitTime: 5_000 },
            { url: "https://react.dev/learn", title: "React", lastVisitTime: 4_000 },
            { url: "https://vite.dev/guide", title: "Vite", lastVisitTime: 3_000 },
          ]);
        },
      },
    };

    setGlobalChrome(chrome);

    const result = await getRecentVisitItems(3);

    expect(result.map((item) => item.id)).toEqual([
      "video.example.com",
      "github.com",
      "react.dev",
    ]);
    expect(calls).toHaveLength(2);
    // 第二页以第一页最旧条目的时间戳 + 1 作为上界，避免同一毫秒的条目被跳过
    expect(calls[1].endTime).toBe(10_000 - calls[0].maxResults + 1 + 1);
  });

  it("stops paginating when older pages only repeat already-seen urls", async () => {
    let callCount = 0;
    const chrome: ChromeLike = {
      runtime: {},
      history: {
        search: (_query, callback) => {
          callCount += 1;
          callback([
            {
              url: "https://single.example.com/home",
              title: "Single",
              lastVisitTime: 9_000,
            },
          ]);
        },
      },
    };

    setGlobalChrome(chrome);

    const result = await getRecentVisitItems(5);

    expect(result.map((item) => item.id)).toEqual(["single.example.com"]);
    expect(callCount).toBe(2);
  });

  it("supports fetching more than the visible cap for homepage backfill", async () => {
    let requestedMaxResults: number | undefined;
    const chrome: ChromeLike = {
      runtime: {},
      history: {
        search: (query, callback) => {
          requestedMaxResults = query.maxResults;
          callback(
            Array.from({ length: RECENT_VISITS_MAX + 1 }, (_, index) => ({
              url: `https://site-${index}.example/page`,
              title: `Site ${index}`,
              lastVisitTime: 10_000 - index,
            })),
          );
        },
      },
    };

    setGlobalChrome(chrome);

    await expect(getRecentVisitItems(RECENT_VISITS_MAX + 1)).resolves.toHaveLength(
      RECENT_VISITS_MAX + 1,
    );
    expect(requestedMaxResults).toBeGreaterThanOrEqual(RECENT_VISITS_MAX + 1);
  });

  it("formats visit meta for the card subtitle", () => {
    expect(formatRecentVisitUrl("https://docs.github.com/en/actions?query=1#top")).toBe(
      "docs.github.com/en/actions",
    );
    expect(formatRecentVisitTime(60_000, 90_000)).toBe("刚刚");
    expect(formatRecentVisitTime(60_000, 180_000)).toBe("2 分钟前");
  });
});

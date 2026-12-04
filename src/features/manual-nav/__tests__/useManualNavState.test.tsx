import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useManualNavState } from "@/features/manual-nav";
import { RECENT_VISITS_CARD_SIZE_MIN } from "@/features/recent-visits";
import { storage } from "@/shared/browser/storage";
import { MAX_HIDDEN_RECENT_VISITS } from "@/shared/lib/limits";
import { toast } from "@/shared/ui/primitives/use-toast";
import type { ManualNavState } from "@/shared/types/manual-nav";

vi.mock("@/shared/lib/hooks/useDebounce", () => ({
  useDebouncedCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback,
}));

vi.mock("@/shared/browser/storage", () => ({
  storage: {
    get: vi.fn(),
    set: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock("@/shared/ui/primitives/use-toast", () => ({
  toast: vi.fn(),
}));

const mockedStorage = vi.mocked(storage);
const mockedToast = vi.mocked(toast);

const savedState: ManualNavState = {
  categories: [
    {
      id: "saved",
      name: "已保存",
      links: [{ id: "link-1", title: "Example", url: "https://example.com" }],
    },
  ],
  ui: {
    categoryLayout: "left",
    columnsPerRow: 2,
    recentVisitsCount: 4,
  },
};

describe("useManualNavState", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads saved state and merges missing UI defaults", async () => {
    mockedStorage.get.mockResolvedValueOnce(savedState);
    const setActiveCategoryId = vi.fn();

    const { result } = renderHook(() => useManualNavState({ setActiveCategoryId }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.state.categories[0]?.id).toBe("saved");
    expect(result.current.categoryLayout).toBe("left");
    expect(result.current.columnsPerRow).toBe(2);
    expect(result.current.showRecentVisits).toBe(true);
    expect(result.current.recentVisitsRows).toBe(1);
    expect(result.current.hiddenRecentVisitIds).toEqual([]);
    expect(setActiveCategoryId).toHaveBeenCalledWith("saved");
  });

  it("normalizes and caps hidden recent visit ids", async () => {
    const hiddenRecentVisitIds = [
      ...Array.from({ length: MAX_HIDDEN_RECENT_VISITS + 5 }, (_, index) => `https://www.site-${index}.example`),
      "https://www.example.com/",
    ];
    mockedStorage.get.mockResolvedValueOnce({
      categories: savedState.categories,
      ui: { hiddenRecentVisitIds },
    });
    const setActiveCategoryId = vi.fn();

    const { result } = renderHook(() => useManualNavState({ setActiveCategoryId }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.hiddenRecentVisitIds).toHaveLength(MAX_HIDDEN_RECENT_VISITS);
    expect(result.current.hiddenRecentVisitIds).toContain("example.com");
    expect(result.current.hiddenRecentVisitIds.every((id) => !id.startsWith("www."))).toBe(true);
  });

  it("persists normalized UI settings after updates", async () => {
    mockedStorage.get.mockResolvedValueOnce(undefined);
    const setActiveCategoryId = vi.fn();

    const { result } = renderHook(() => useManualNavState({ setActiveCategoryId }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.state.categories).toEqual([
      {
        id: "quick",
        name: "常用",
        links: [
          { id: "github", title: "GitHub", url: "https://github.com" },
          { id: "weibo", title: "微博", url: "https://weibo.com" },
          { id: "xiaohongshu", title: "小红书", url: "https://www.xiaohongshu.com" },
          { id: "bilibili", title: "哔哩哔哩", url: "https://www.bilibili.com" },
        ],
      },
    ]);
    expect(result.current.categoryLayout).toBe("left");
    expect(result.current.columnsPerRow).toBe(6);
    expect(result.current.recentVisitsRows).toBe(1);
    expect(result.current.recentVisitsCardSize).toBe(RECENT_VISITS_CARD_SIZE_MIN);

    mockedStorage.set.mockClear();

    act(() => {
      result.current.handleCategoryLayoutChange("all");
      result.current.handleMaxVisibleRowsChange(4);
      result.current.handleColumnsPerRowChange(3);
      result.current.handleShowRecentVisitsChange(false);
      result.current.handleRecentVisitsRowsChange(1);
      result.current.handleRecentVisitsCardSizeChange(1);
      result.current.handleHideRecentVisit("https://openai.com");
    });

    await waitFor(() => {
      expect(mockedStorage.set).toHaveBeenCalled();
    });

    expect(mockedStorage.set).toHaveBeenLastCalledWith(
      "manual_nav_v1",
      expect.objectContaining({
        ui: expect.objectContaining({
          categoryLayout: "all",
          maxVisibleRows: 4,
          columnsPerRow: 3,
          showRecentVisits: false,
          recentVisitsRows: 1,
          recentVisitsCardSize: RECENT_VISITS_CARD_SIZE_MIN,
          hiddenRecentVisitIds: ["openai.com"],
        }),
      }),
    );
  });

  it("persists icon updates for links outside the first category", async () => {
    mockedStorage.get.mockResolvedValueOnce({
      categories: [
        {
          id: "quick",
          name: "常用",
          links: [{ id: "link-1", title: "First", url: "https://first.example" }],
        },
        {
          id: "tools",
          name: "工具",
          links: [{ id: "link-2", title: "Second", url: "https://second.example" }],
        },
      ],
      ui: { categoryLayout: "all" },
    });
    const setActiveCategoryId = vi.fn();

    const { result } = renderHook(() => useManualNavState({ setActiveCategoryId }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    mockedStorage.set.mockClear();

    act(() => {
      result.current.onUpdateLink("tools", {
        id: "link-2",
        title: "Second",
        url: "https://second.example",
        icon: { type: "image", url: "https://second.example/favicon.ico" },
      });
    });

    await waitFor(() => {
      expect(mockedStorage.set).toHaveBeenCalled();
    });

    expect(mockedStorage.set).toHaveBeenLastCalledWith(
      "manual_nav_v1",
      expect.objectContaining({
        categories: [
          expect.objectContaining({
            id: "quick",
            links: [expect.objectContaining({ id: "link-1" })],
          }),
          expect.objectContaining({
            id: "tools",
            links: [
              expect.objectContaining({
                id: "link-2",
                icon: { type: "image", url: "https://second.example/favicon.ico" },
              }),
            ],
          }),
        ],
      }),
    );
  });

  it("selects the first category after an import", async () => {
    mockedStorage.get.mockResolvedValueOnce(undefined);
    const setActiveCategoryId = vi.fn();

    const { result } = renderHook(() => useManualNavState({ setActiveCategoryId }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    act(() => {
      result.current.handleImport({
        categories: [
          { id: "imported", name: "导入", links: [] },
          { id: "imported-2", name: "导入 2", links: [] },
        ],
        ui: { categoryLayout: "top" },
      });
    });

    expect(result.current.state.categories.map((category) => category.id)).toEqual([
      "imported",
      "imported-2",
    ]);
    expect(setActiveCategoryId).toHaveBeenLastCalledWith("imported");
  });

  it("prevents adding equivalent URLs to the same category", async () => {
    mockedStorage.get.mockResolvedValueOnce(savedState);
    const setActiveCategoryId = vi.fn();

    const { result } = renderHook(() => useManualNavState({ setActiveCategoryId }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    mockedStorage.set.mockClear();

    let added: boolean | undefined;
    act(() => {
      added = result.current.onAddLink("saved", {
        id: "link-duplicate",
        title: "Example duplicate",
        url: "https://www.example.com/",
      });
    });

    expect(added).toBe(false);
    expect(result.current.state.categories[0]?.links).toHaveLength(1);
    expect(mockedStorage.set).not.toHaveBeenCalled();
    expect(mockedToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "已存在" }),
    );
  });

  it("rejects editing a link to an equivalent URL already in the category", async () => {
    mockedStorage.get.mockResolvedValueOnce({
      categories: [
        {
          id: "saved",
          name: "已保存",
          links: [
            { id: "link-1", title: "Example", url: "https://example.com" },
            { id: "link-2", title: "Other", url: "https://other.example" },
          ],
        },
      ],
      ui: {},
    });
    const setActiveCategoryId = vi.fn();

    const { result } = renderHook(() => useManualNavState({ setActiveCategoryId }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    let saved: boolean | undefined;
    act(() => {
      saved = result.current.onUpdateLink("saved", {
        id: "link-2",
        title: "Other",
        url: "https://www.example.com/",
      });
    });

    expect(saved).toBe(false);
    expect(result.current.state.categories[0]?.links[1]?.url).toBe("https://other.example");
    expect(mockedToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "已存在" }),
    );
  });
});




import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useBookmarksPageState } from "@/features/bookmarks";
import { getBookmarksByFolders } from "@/features/bookmarks/lib/bookmarks";
import {
  createBookmark,
  moveBookmark,
  removeBookmarkFolder,
  updateBookmark,
} from "@/features/bookmarks/lib/chromeBookmarkEditor";
import { storage } from "@/shared/browser/storage";
import type { Category } from "@/shared/types/category";

vi.mock("@/shared/lib/hooks/useDebounce", () => ({
  useDebouncedCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback,
}));

vi.mock("@/shared/browser/storage", () => ({
  storage: {
    get: vi.fn(),
    set: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock("@/features/bookmarks/lib/bookmarks", () => ({
  getBookmarksByFolders: vi.fn(),
  getBookmarksBarId: vi.fn(() => Promise.resolve("bookmarks-bar")),
}));

vi.mock("@/features/bookmarks/lib/chromeBookmarkEditor", () => ({
  createBookmark: vi.fn(),
  createBookmarkFolder: vi.fn(),
  moveBookmark: vi.fn(),
  removeBookmark: vi.fn(),
  removeBookmarkFolder: vi.fn(),
  updateBookmark: vi.fn(),
}));

vi.mock("@/shared/ui/primitives/use-toast", () => ({
  toast: vi.fn(),
}));

const mockedStorage = vi.mocked(storage);
const mockedGetBookmarksByFolders = vi.mocked(getBookmarksByFolders);
const mockedCreateBookmark = vi.mocked(createBookmark);
const mockedMoveBookmark = vi.mocked(moveBookmark);
const mockedRemoveBookmarkFolder = vi.mocked(removeBookmarkFolder);
const mockedUpdateBookmark = vi.mocked(updateBookmark);

const categories: Category[] = [
  {
    id: "folder-1",
    name: "开发",
    links: [{ id: "link-1", title: "GitHub", url: "https://github.com" }],
  },
  {
    id: "folder-2",
    name: "学习",
    links: [{ id: "link-2", title: "MDN", url: "https://developer.mozilla.org" }],
  },
];

describe("useBookmarksPageState", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetBookmarksByFolders.mockResolvedValue(categories);
    mockedCreateBookmark.mockResolvedValue({ id: "new-link" });
    mockedMoveBookmark.mockResolvedValue(undefined);
    mockedRemoveBookmarkFolder.mockResolvedValue(undefined);
    mockedUpdateBookmark.mockResolvedValue(undefined);
  });

  it("loads saved UI state and applies custom category order", async () => {
    mockedStorage.get.mockResolvedValueOnce({
      categoryLayout: "left",
      columnsPerRow: 2,
      maxVisibleRows: 1,
      categoryOrder: ["folder-2", "folder-1"],
    });

    const { result } = renderHook(() => useBookmarksPageState());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.layout).toBe("left");
    expect(result.current.columnsPerRow).toBe(2);
    expect(result.current.orderedCategories.map((category) => category.id)).toEqual([
      "folder-2",
      "folder-1",
    ]);
  });

  it("persists updated bookmarks UI preferences", async () => {
    mockedStorage.get.mockResolvedValueOnce(undefined);

    const { result } = renderHook(() => useBookmarksPageState());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    mockedStorage.set.mockClear();

    act(() => {
      result.current.handleLayoutChange("all");
      result.current.handleColumnsPerRowChange(3);
      result.current.handleMaxVisibleRowsChange(5);
      result.current.handleCategoryOrderChange(["folder-2", "folder-1"]);
    });

    await waitFor(() => {
      expect(mockedStorage.set).toHaveBeenCalled();
    });

    expect(mockedStorage.set).toHaveBeenLastCalledWith("bookmarks_ui_v1", {
      categoryOrder: ["folder-2", "folder-1"],
      categoryLayout: "all",
      maxVisibleRows: 5,
      columnsPerRow: 3,
    });
  });

  it("loads empty folders and preserves them in the category list", async () => {
    mockedStorage.get.mockResolvedValueOnce(undefined);
    const withEmpty: Category[] = [
      ...categories,
      { id: "empty-folder", name: "空分类", links: [] },
    ];
    mockedGetBookmarksByFolders.mockResolvedValueOnce(withEmpty);

    const { result } = renderHook(() => useBookmarksPageState());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(mockedGetBookmarksByFolders).toHaveBeenCalledWith({ includeEmpty: true });
    expect(result.current.categories.some((category) => category.id === "empty-folder")).toBe(true);
  });

  it("inserts a new bookmark at the top in both Chrome and the local list", async () => {
    mockedStorage.get.mockResolvedValueOnce(undefined);

    const { result } = renderHook(() => useBookmarksPageState());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.handleAddBookmark("folder-1", {
        id: "draft-link",
        title: "New Link",
        url: "https://new.example",
      });
    });

    expect(mockedCreateBookmark).toHaveBeenCalledWith(
      "folder-1",
      "New Link",
      "https://new.example",
      0,
    );
    expect(result.current.categories[0]?.links[0]?.id).toBe("new-link");
  });

  it("reloads the tree after deleting a folder so descendant categories disappear", async () => {
    mockedStorage.get.mockResolvedValueOnce(undefined);
    const withChild: Category[] = [
      categories[0],
      { id: "folder-1-child", name: "子分类", links: [] },
      categories[1],
    ];
    mockedGetBookmarksByFolders
      .mockResolvedValueOnce(withChild)
      .mockResolvedValueOnce([categories[1]]);

    const { result } = renderHook(() => useBookmarksPageState());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.handleDeleteFolder(withChild[0]);
    });

    expect(mockedRemoveBookmarkFolder).toHaveBeenCalledWith("folder-1");
    expect(result.current.categories.map((category) => category.id)).toEqual(["folder-2"]);
    expect(result.current.activeId).toBe("folder-2");
  });

  it("refreshes when the window regains focus", async () => {
    mockedStorage.get.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useBookmarksPageState());
    await waitFor(() => expect(result.current.loading).toBe(false));

    mockedGetBookmarksByFolders.mockResolvedValueOnce([
      { id: "folder-1", name: "开发", links: [] },
    ]);

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    await waitFor(() => {
      expect(result.current.categories.map((category) => category.id)).toEqual(["folder-1"]);
    });
  });

  it("reloads Chrome bookmarks when a multi-step edit partially fails", async () => {
    mockedStorage.get.mockResolvedValueOnce(undefined);
    const refreshed: Category[] = [
      { id: "folder-1", name: "开发", links: [] },
      {
        id: "folder-2",
        name: "学习",
        links: [{ id: "link-1", title: "GitHub Updated", url: "https://github.com" }],
      },
    ];
    mockedMoveBookmark.mockRejectedValueOnce(new Error("move failed"));
    const { result } = renderHook(() => useBookmarksPageState());

    await waitFor(() => expect(result.current.loading).toBe(false));
    mockedGetBookmarksByFolders.mockResolvedValueOnce(refreshed);

    await act(async () => {
      await result.current.handleUpdateBookmark(
        { id: "link-1", title: "GitHub Updated", url: "https://github.com" },
        "folder-2",
        "folder-1",
      );
    });

    expect(mockedUpdateBookmark).toHaveBeenCalledWith("link-1", {
      title: "GitHub Updated",
    });
    expect(mockedMoveBookmark).toHaveBeenCalledWith("link-1", { parentId: "folder-2", index: 0 });
    expect(result.current.categories).toEqual(refreshed);
    expect(mockedGetBookmarksByFolders).toHaveBeenCalledTimes(2);
  });
});



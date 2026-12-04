import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChromeLike } from "@/shared/browser/chrome";
import type { SearchSuggestionItem } from "@/shared/types/search";

const searchHistorySuggestionsMock = vi.fn();
const searchBookmarkSuggestionsMock = vi.fn();

vi.mock("@/features/search/lib/suggestions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/search/lib/suggestions")>();
  return {
    ...actual,
    searchHistorySuggestions: (...args: unknown[]) => searchHistorySuggestionsMock(...args),
    searchBookmarkSuggestions: (...args: unknown[]) => searchBookmarkSuggestionsMock(...args),
  };
});

import { useSearchSuggestions } from "@/features/search/model/useSearchSuggestions";

const chromeHost = globalThis as typeof globalThis & { chrome?: ChromeLike };
const originalChrome = chromeHost.chrome;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function historySuggestion(id: string): SearchSuggestionItem {
  return {
    id: `history:${id}`,
    source: "history",
    title: id,
    url: `https://${id}.example`,
    subtitle: `${id}.example`,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  chromeHost.chrome = {
    runtime: {},
    history: { search: vi.fn() },
    bookmarks: { getTree: vi.fn(), search: vi.fn() },
  };
});

afterEach(() => {
  vi.useRealTimers();
  if (originalChrome) chromeHost.chrome = originalChrome;
  else delete chromeHost.chrome;
});

describe("useSearchSuggestions", () => {
  it("does not let an older request refill results after the query changes", async () => {
    const oldHistory = deferred<SearchSuggestionItem[]>();
    const oldBookmarks = deferred<SearchSuggestionItem[]>();
    const nextItem = historySuggestion("new");
    searchHistorySuggestionsMock
      .mockReturnValueOnce(oldHistory.promise)
      .mockResolvedValueOnce([nextItem]);
    searchBookmarkSuggestionsMock
      .mockReturnValueOnce(oldBookmarks.promise)
      .mockResolvedValueOnce([]);
    const { result, rerender } = renderHook(({ query }) => useSearchSuggestions(query), {
      initialProps: { query: "old" },
    });

    await act(async () => {
      vi.advanceTimersByTime(150);
    });
    rerender({ query: "new" });
    expect(result.current.suggestions).toEqual([]);

    await act(async () => {
      vi.advanceTimersByTime(150);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.suggestions.map((item) => item.id)).toEqual([nextItem.id]);

    await act(async () => {
      oldHistory.resolve([historySuggestion("old")]);
      oldBookmarks.resolve([]);
      await Promise.resolve();
    });

    expect(result.current.suggestions.map((item) => item.id)).toEqual([nextItem.id]);
  });

  it("keeps in-flight suggestions when the query reverts inside the debounce window", async () => {
    const history = deferred<SearchSuggestionItem[]>();
    const bookmarks = deferred<SearchSuggestionItem[]>();
    const gitItem = historySuggestion("git");
    searchHistorySuggestionsMock.mockReturnValueOnce(history.promise);
    searchBookmarkSuggestionsMock.mockReturnValueOnce(bookmarks.promise);
    const { result, rerender } = renderHook(({ query }) => useSearchSuggestions(query), {
      initialProps: { query: "git" },
    });

    await act(async () => {
      vi.advanceTimersByTime(150);
    });
    rerender({ query: "gith" });
    rerender({ query: "git" });
    expect(result.current.suggestions).toEqual([]);

    await act(async () => {
      vi.advanceTimersByTime(150);
      history.resolve([gitItem]);
      bookmarks.resolve([]);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.suggestions.map((item) => item.id)).toEqual([gitItem.id]);
  });

  it("keeps results from one source when the other source fails", async () => {
    const bookmarkItem: SearchSuggestionItem = {
      id: "bookmark:1",
      source: "bookmark",
      title: "Docs",
      url: "https://docs.example",
      subtitle: "docs.example",
    };
    searchHistorySuggestionsMock.mockRejectedValue(new Error("history unavailable"));
    searchBookmarkSuggestionsMock.mockResolvedValue([bookmarkItem]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result } = renderHook(() => useSearchSuggestions("docs"));

    await act(async () => {
      vi.advanceTimersByTime(150);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.suggestions.map((item) => item.id)).toEqual([bookmarkItem.id]);
  });
});

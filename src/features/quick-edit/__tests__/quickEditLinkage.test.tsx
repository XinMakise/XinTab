import { useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { QuickEditDialog } from "@/features/quick-edit/ui/QuickEditDialog";
import { qeBookmarkLinkId, qeManualCategoryId } from "@/shared/lib/dnd/dndUtils";
import type { Category } from "@/shared/types/category";
import type { SiteLink } from "@/shared/types/link";

const bookmarkLink: SiteLink = {
  id: "bookmark-1",
  title: "Docs",
  url: "https://docs.example.com",
};

const { dragBookmarkIntoCategoryMock } = vi.hoisted(() => ({
  dragBookmarkIntoCategoryMock: vi.fn<() => void>(),
}));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.mock("@/shared/ui/primitives/use-toast", () => ({
  toast: vi.fn(),
}));

vi.mock("@/features/bookmarks/model/useBookmarkOverview", () => ({
  useBookmarkOverview: () => ({
    categories: [
      {
        id: "bookmark-folder",
        name: "开发",
        links: [bookmarkLink],
      },
    ],
    loading: false,
    refresh: vi.fn(),
    chromeAvailable: true,
  }),
}));

vi.mock("@/features/quick-edit/model/useQuickEditBookmarkActions", () => ({
  useQuickEditBookmarkActions: () => ({
    editingBookmark: null,
    editingBookmarkCategoryId: "",
    openEditBookmark: vi.fn(),
    handleSaveBookmark: vi.fn(),
    handleRemoveBookmark: vi.fn(),
    handleQuickAddBookmark: vi.fn(),
    clearEditingBookmark: vi.fn(),
  }),
}));

vi.mock("@/features/quick-edit/model/useQuickEditDnd", async () => {
  const actual = await vi.importActual<typeof import("@/features/quick-edit/model/useQuickEditDnd")>(
    "@/features/quick-edit/model/useQuickEditDnd",
  );

  return {
    ...actual,
    useQuickEditDnd: (options: Parameters<typeof actual.useQuickEditDnd>[0]) => {
      const result = actual.useQuickEditDnd(options);
      dragBookmarkIntoCategoryMock.mockImplementation(() => {
        result.onDragEnd({
          active: {
            id: qeBookmarkLinkId(bookmarkLink.id),
            data: { current: { type: "bookmark-link", link: bookmarkLink } },
          },
          over: { id: qeManualCategoryId("cat-1") },
        } as never);
      });
      return result;
    },
  };
});

function QuickEditHarness() {
  const [categories, setCategories] = useState<Category[]>([
    { id: "cat-1", name: "常用", links: [] },
  ]);

  return (
    <QuickEditDialog
      open
      onOpenChange={() => {}}
      categories={categories}
      onAddLink={(categoryId, link) => {
        setCategories((prev) =>
          prev.map((category) =>
            category.id === categoryId
              ? { ...category, links: [...category.links, link] }
              : category,
          ),
        );
      }}
      onRemoveLink={() => {}}
      onUpdateLinkTitle={() => {}}
      onMoveLink={() => {}}
      onCreateCategory={() => {}}
      onDeleteCategory={() => {}}
    />
  );
}

describe("quick edit linkage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dragBookmarkIntoCategoryMock.mockReset();
    globalThis.ResizeObserver = ResizeObserverMock as typeof ResizeObserver;
    HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
    HTMLElement.prototype.setPointerCapture = vi.fn();
    HTMLElement.prototype.releasePointerCapture = vi.fn();
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("adds a dragged Chrome bookmark into the target manual category", async () => {
    render(<QuickEditHarness />);

    await waitFor(() => {
      expect(screen.getByText("我的导航")).toBeInTheDocument();
    }, { timeout: 3000 });
    expect(screen.queryByText("Docs")).not.toBeInTheDocument();

    act(() => {
      dragBookmarkIntoCategoryMock();
    });

    await waitFor(() => {
      expect(screen.getByText("Docs")).toBeInTheDocument();
    });
    // 该用例串起多段异步等待，全量并行时 CPU 争用可能超过默认 5s；放宽到 20s。
  }, 20_000);
});

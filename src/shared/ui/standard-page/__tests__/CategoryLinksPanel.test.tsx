import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { dndContainerId, dndLinkId } from "@/shared/lib/dnd/dndUtils";
import type { Category } from "@/shared/types/category";
import type { SiteLink } from "@/shared/types/link";

/**
 * 把 DndContext 的当前状态换成固定值。
 * 其余 dnd-kit 导出（useDroppable / useSortable）走真实实现，在无 DndContext
 * 的情况下会退化为 noop，不影响被测的渲染逻辑。
 */
const dndState: {
  active: { id: string; data: { current: { type: string } } } | null;
  over: { id: string } | null;
} = { active: null, over: null };

vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  return { ...actual, useDndContext: () => dndState };
});

vi.mock("@/features/manual-nav/ui/AddWebsiteDialog", () => ({
  AddWebsiteDialog: () => <div data-testid="add-website" />,
}));

// 站点图标会异步取 favicon，避免测试里出现 act(...) 噪音。
vi.mock("@/shared/ui/links/SiteIcon", () => ({
  SiteIcon: () => <span data-testid="site-icon" />,
}));

const { CategoryLinksPanel } = await import(
  "@/shared/ui/standard-page/CategoryLinksPanel"
);

const links: SiteLink[] = [
  { id: "a", title: "A", url: "https://a.example.com" },
  { id: "b", title: "B", url: "https://b.example.com" },
  { id: "c", title: "C", url: "https://c.example.com" },
];

const categories: Category[] = [{ id: "cat-1", name: "常用", links }];

function renderPanel() {
  return render(
    <CategoryLinksPanel
      categoryId="cat-1"
      links={links}
      categories={categories}
      columnsPerRow={4}
      onRemove={() => {}}
      onEdit={() => {}}
      onAdd={() => {}}
    />,
  );
}

describe("CategoryLinksPanel drop indicator", () => {
  beforeEach(() => {
    dndState.active = null;
    dndState.over = null;
  });

  it("renders no indicator while dragging a card inside the same category", () => {
    // 回归用例：拖到末尾时 over 会回退到容器。此前这里会插入指示器，
    // 网格凭空多一格导致所有卡片重排，表现为拖拽中闪一下。
    dndState.active = { id: dndLinkId("a"), data: { current: { type: "link" } } };
    dndState.over = { id: dndContainerId("cat-1") };

    renderPanel();

    expect(screen.queryByTestId("drop-indicator")).not.toBeInTheDocument();
  });

  it("still shows the trailing indicator when a link comes from outside", () => {
    dndState.active = { id: dndLinkId("x"), data: { current: { type: "link" } } };
    dndState.over = { id: dndContainerId("cat-1") };

    renderPanel();

    expect(screen.getByTestId("drop-indicator")).toBeInTheDocument();
  });
});

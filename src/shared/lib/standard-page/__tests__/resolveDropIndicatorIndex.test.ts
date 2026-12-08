import { describe, expect, it } from "vitest";

import { dndContainerId, dndLinkId } from "@/shared/lib/dnd/dndUtils";
import { resolveDropIndicatorIndex } from "@/shared/lib/standard-page/resolveDropIndicatorIndex";
import type { SiteLink } from "@/shared/types/link";

function link(id: string): SiteLink {
  return { id, title: id, url: `https://${id}.example.com` } as SiteLink;
}

const links = [link("a"), link("b"), link("c")];

describe("resolveDropIndicatorIndex", () => {
  it("skips the indicator for same-category drags even when over is the container", () => {
    // 回归用例：拖到分类末尾时 over 会回退到容器，此前这里返回 links.length，
    // 指示器挤进网格导致所有卡片重排，表现为拖拽中「小卡预览 + 大虚线卡片」闪一下。
    expect(
      resolveDropIndicatorIndex({
        links,
        categoryId: "cat-1",
        activeId: dndLinkId("a"),
        activeType: "link",
        overId: dndContainerId("cat-1"),
      }),
    ).toBeNull();
  });

  it("skips the indicator for same-category drags over another card", () => {
    expect(
      resolveDropIndicatorIndex({
        links,
        categoryId: "cat-1",
        activeId: dndLinkId("a"),
        activeType: "link",
        overId: dndLinkId("c"),
      }),
    ).toBeNull();
  });

  it("appends to the end when an outside link hovers the container", () => {
    expect(
      resolveDropIndicatorIndex({
        links,
        categoryId: "cat-1",
        activeId: dndLinkId("x"),
        activeType: "link",
        overId: dndContainerId("cat-1"),
      }),
    ).toBe(links.length);
  });

  it("points at the hovered card for links dragged in from outside", () => {
    expect(
      resolveDropIndicatorIndex({
        links,
        categoryId: "cat-1",
        activeId: dndLinkId("x"),
        activeType: "recent-link",
        overId: dndLinkId("b"),
      }),
    ).toBe(1);
  });

  it("handles empty categories", () => {
    expect(
      resolveDropIndicatorIndex({
        links: [],
        categoryId: "cat-1",
        activeId: dndLinkId("x"),
        activeType: "link",
        overId: dndContainerId("cat-1"),
      }),
    ).toBe(0);
  });

  it("ignores non-link drags and missing over targets", () => {
    expect(
      resolveDropIndicatorIndex({
        links,
        categoryId: "cat-1",
        activeId: "cat-btn:cat-2",
        activeType: "category-button",
        overId: dndLinkId("b"),
      }),
    ).toBeNull();

    expect(
      resolveDropIndicatorIndex({
        links,
        categoryId: "cat-1",
        activeId: dndLinkId("x"),
        activeType: "link",
        overId: null,
      }),
    ).toBeNull();
  });
});

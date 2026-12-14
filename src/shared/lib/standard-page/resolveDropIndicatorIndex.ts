import type { UniqueIdentifier } from "@dnd-kit/core";

import { dndContainerId, parseDndLinkId } from "@/shared/lib/dnd/dndUtils";
import type { SiteLink } from "@/shared/types/link";

const LINK_DRAG_TYPES = new Set(["link", "nav-link", "recent-link"]);

type ResolveDropIndicatorIndexArgs = {
  links: SiteLink[];
  categoryId: string;
  activeId: UniqueIdentifier | null | undefined;
  activeType: unknown;
  overId: UniqueIdentifier | null | undefined;
};

/**
 * 计算当前分类里落点指示器应插在哪个链接之前（等于 links.length 表示追加到末尾）。
 * 返回 null 表示不渲染指示器。
 *
 * 关键约束：**同分类内拖拽永远返回 null**。
 *
 * 分类内拖拽时，被拖卡片本身已经退化成虚线占位（SortableLinkCard 的 isDragging 态），
 * 位置由 dnd-kit 的 transform 接管，不需要额外指示器。若此时因为指针越过最后一行
 * 而把 over 判到分类容器、进而插入一个 DropIndicator，就会往网格里凭空多塞一个
 * item：网格重排 → 所有卡片（包括占位卡）位移一帧 → 表现为「小预览卡和一张大虚线
 * 卡片同时闪一下」。而从后往前拖时指针始终落在某张卡片上，不会触发这条路，所以
 * 只有「前 → 后」才会闪。
 *
 * 外部拖入（跨分类 / 最近访问）才需要指示器：此时网格里没有占位卡，多一个 item
 * 正是「空出一个位置」的预期效果。
 */
export function resolveDropIndicatorIndex({
  links,
  categoryId,
  activeId,
  activeType,
  overId,
}: ResolveDropIndicatorIndexArgs): number | null {
  if (activeId === null || activeId === undefined) return null;
  if (overId === null || overId === undefined) return null;

  if (!LINK_DRAG_TYPES.has(activeType as string)) return null;

  const activeLinkId = parseDndLinkId(activeId);
  if (activeLinkId && links.some((link) => link.id === activeLinkId)) {
    // 同分类内拖拽：占位卡已经表达了一切，再插指示器会导致网格重排闪烁。
    return null;
  }

  if (overId === dndContainerId(categoryId)) {
    // over 是分类容器 = 追加到末尾（空分类，或指针越过最后一行卡片）。
    return links.length;
  }

  const overLinkId = parseDndLinkId(overId);
  if (!overLinkId) return null;

  const overIndex = links.findIndex((link) => link.id === overLinkId);
  if (overIndex < 0) return null;

  return overIndex;
}

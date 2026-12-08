import React, { useState } from "react";
import { CSS } from "@dnd-kit/utilities";
import { useSortable } from "@dnd-kit/sortable";
import { useDndContext } from "@dnd-kit/core";

import type { SiteLink } from "@/shared/types/link";
import { LinkCardContent } from "@/shared/ui/links/LinkCardContent";
import { LINK_CARD_ICON_ONLY_SIZE } from "@/shared/ui/links/linkCardLayout";
import { cn } from "@/shared/lib/cn";
import { standardPageCardAnimateLayoutChanges } from "@/shared/ui/links/sortableLinkCardAnimateLayoutChanges";

/** 同一批挂载的卡片按序错开入场，上限 160ms，避免长列表整屏同时闪动。 */
const CARD_STAGGER_STEP_MS = 20;
const CARD_STAGGER_MAX_MS = 160;

export const SortableLinkCard = React.memo(function SortableLinkCard({
  id,
  link,
  onRemove,
  onEdit,
  iconOnly = false,
  iconOnlySize = LINK_CARD_ICON_ONLY_SIZE,
  staggerIndex = 0,
}: {
  id: string;
  link: SiteLink;
  onRemove?: (id: string) => void;
  onEdit?: (link: SiteLink) => void;
  iconOnly?: boolean;
  iconOnlySize?: number;
  staggerIndex?: number;
}) {
  const { active } = useDndContext();
  const isAnyDragging = !!active;
  // 只在首次挂载时决定是否播放入场动画。拖拽进行中挂载的卡片（跨分类落位）
  // 已经由 DragOverlay 播放落位动画，再淡入会出现两个卡片重叠。
  const [animateIn] = useState(() => !active);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    data: { type: "link", linkId: link.id },
    animateLayoutChanges: standardPageCardAnimateLayoutChanges,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    // 仅在拖拽期间接管过渡。此前非拖拽时写死 `transform 0ms linear`，
    // 内联 transition 简写会连带覆盖 .interactive-card 的 hover 抬升与阴影过渡，
    // 导致卡片悬浮时是瞬移而不是 200ms 缓动。
    transition: isAnyDragging
      ? (transition ?? "transform var(--duration-base) var(--ease-out)")
      : undefined,
    zIndex: isDragging ? 50 : undefined,
    backgroundColor: "hsl(var(--card) / var(--app-card-opacity, 1))",
    touchAction: "none",
    "--card-stagger": `${Math.min(staggerIndex * CARD_STAGGER_STEP_MS, CARD_STAGGER_MAX_MS)}ms`,
    ...(iconOnly
      ? {
          width: `${iconOnlySize}px`,
          minWidth: `${iconOnlySize}px`,
          maxWidth: `${iconOnlySize}px`,
          height: `${iconOnlySize}px`,
          minHeight: `${iconOnlySize}px`,
          maxHeight: `${iconOnlySize}px`,
          justifySelf: "center",
        }
      : {}),
  } as React.CSSProperties;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group relative overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm",
        iconOnly ? "p-0" : "p-3",
        // 拖拽进行中 transform 由 dnd-kit 接管，暂停 hover 抬升避免抖动。
        !isAnyDragging && "interactive-card cursor-grab active:cursor-grabbing",
        isDragging && "border-dashed border-primary/50 bg-primary/5 ring-2 ring-primary/30",
        animateIn && "animate-card-in",
      )}
      {...attributes}
      {...listeners}
    >
      <div className={cn(iconOnly && "h-full w-full", "card-placeholder-content", isDragging && "opacity-0")}>
        <LinkCardContent
          link={link}
          onRemove={onRemove}
          onEdit={onEdit}
          isDragging={isAnyDragging}
          iconOnly={iconOnly}
        />
      </div>
    </div>
  );
});

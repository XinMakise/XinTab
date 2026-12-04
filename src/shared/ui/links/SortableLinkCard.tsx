import React from "react";
import { CSS } from "@dnd-kit/utilities";
import { useSortable } from "@dnd-kit/sortable";
import { useDndContext } from "@dnd-kit/core";

import type { SiteLink } from "@/shared/types/link";
import { LinkCardContent } from "@/shared/ui/links/LinkCardContent";
import { LINK_CARD_ICON_ONLY_SIZE } from "@/shared/ui/links/linkCardLayout";
import { cn } from "@/shared/lib/cn";
import { standardPageCardAnimateLayoutChanges } from "@/shared/ui/links/sortableLinkCardAnimateLayoutChanges";

export const SortableLinkCard = React.memo(function SortableLinkCard({
  id,
  link,
  onRemove,
  onEdit,
  iconOnly = false,
  iconOnlySize = LINK_CARD_ICON_ONLY_SIZE,
}: {
  id: string;
  link: SiteLink;
  onRemove?: (id: string) => void;
  onEdit?: (link: SiteLink) => void;
  iconOnly?: boolean;
  iconOnlySize?: number;
}) {
  const { active } = useDndContext();
  const isAnyDragging = !!active;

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

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: isAnyDragging
      ? (transition ?? "transform 200ms ease")
      : "transform 0ms linear",
    zIndex: isDragging ? 50 : undefined,
    backgroundColor: "hsl(var(--card) / var(--app-card-opacity, 1))",
    touchAction: "none",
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
  };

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
      )}
      {...attributes}
      {...listeners}
    >
      <div className={cn(iconOnly && "h-full w-full", isDragging && "invisible")}>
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

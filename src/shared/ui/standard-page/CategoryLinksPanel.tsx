import React, { useMemo } from "react";
import { SortableContext, rectSortingStrategy } from "@dnd-kit/sortable";
import { useDndContext } from "@dnd-kit/core";

import { SortableLinkCard } from "@/shared/ui/links/SortableLinkCard";
import { AddWebsiteDialog } from "@/features/manual-nav/ui/AddWebsiteDialog";
import { CategoryDropTarget } from "@/shared/ui/standard-page/CategoryDropTarget";
import { DropIndicator } from "@/shared/ui/standard-page/DropIndicator";
import { useResponsiveGridStyle } from "@/shared/lib/standard-page/useResponsiveGridStyle";
import { resolveDropIndicatorIndex } from "@/shared/lib/standard-page/resolveDropIndicatorIndex";
import { dndContainerId, dndLinkId } from "@/shared/lib/dnd/dndUtils";
import { cn } from "@/shared/lib/cn";
import type { Category } from "@/shared/types/category";
import type { SiteLink } from "@/shared/types/link";

type CategoryLinksPanelProps = {
  categoryId: string;
  links: SiteLink[];
  categories: Category[];
  columnsPerRow: number;
  onRemove: (linkId: string) => void;
  onEdit: (link: SiteLink) => void;
  onAdd: (categoryId: string, link: SiteLink) => void;
  showAddCard?: boolean;
  enableCustomIcon?: boolean;
  highlightWhenOver?: boolean;
};

function useDropIndicatorIndex(
  links: SiteLink[],
  categoryId: string,
): number | null {
  const { active, over } = useDndContext();

  // 判定逻辑见 resolveDropIndicatorIndex：同分类内拖拽一律不渲染指示器，
  // 否则拖到末尾时指示器会挤进网格、导致所有卡片重排闪一下。
  return resolveDropIndicatorIndex({
    links,
    categoryId,
    activeId: active?.id,
    activeType: active?.data.current?.type,
    overId: over?.id,
  });
}

export function CategoryLinksPanel({
  categoryId,
  links,
  categories,
  columnsPerRow,
  onRemove,
  onEdit,
  onAdd,
  showAddCard = true,
  enableCustomIcon = true,
  highlightWhenOver = false,
}: CategoryLinksPanelProps) {
  const { containerRef, gridStyle, iconOnly, iconOnlySize } =
    useResponsiveGridStyle(columnsPerRow);
  const dropBeforeIndex = useDropIndicatorIndex(links, categoryId);

  const sortableIds = useMemo(
    () => links.map((link) => dndLinkId(link.id)),
    [links],
  );

  return (
    <CategoryDropTarget id={dndContainerId(categoryId)}>
      {({ setNodeRef, isOver }) => (
        <div
          ref={setNodeRef}
          className={cn(
            highlightWhenOver && isOver && "rounded-lg ring-2 ring-primary ring-offset-2 ring-offset-background",
          )}
        >
          <SortableContext
            id={dndContainerId(categoryId)}
            items={sortableIds}
            strategy={rectSortingStrategy}
          >
            <div ref={containerRef} className="grid gap-3" style={gridStyle}>
              {links.map((link, index) => (
                <React.Fragment key={link.id}>
                  {index === dropBeforeIndex && <DropIndicator />}
                  <SortableLinkCard
                    id={dndLinkId(link.id)}
                    link={link}
                    onRemove={onRemove}
                    onEdit={onEdit}
                    iconOnly={iconOnly}
                    iconOnlySize={iconOnlySize}
                    staggerIndex={index}
                  />
                </React.Fragment>
              ))}
              {dropBeforeIndex === links.length && <DropIndicator />}
              {showAddCard ? (
                <AddWebsiteDialog
                  categories={categories}
                  defaultCategoryId={categoryId}
                  onAdd={onAdd}
                  enableCustomIcon={enableCustomIcon}
                />
              ) : null}
            </div>
          </SortableContext>
        </div>
      )}
    </CategoryDropTarget>
  );
}

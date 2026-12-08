import { DragOverlay, type Modifier } from "@dnd-kit/core";

import { CompactLinkDragPreview } from "@/shared/ui/links/CompactLinkDragPreview";
import { Button } from "@/shared/ui/primitives/button";
import { DROP_ANIMATION } from "@/shared/lib/dnd";
import type { Category } from "@/shared/types/category";
import type { RecentVisitItem } from "@/shared/types/recent-visit";
import type { SiteLink } from "@/shared/types/link";

type ManualNavDragOverlayProps = {
  activeRecentVisit: RecentVisitItem | null;
  activeDragLink: SiteLink | null;
  activeDragCategory: Category | null;
  modifiers: Modifier[];
};

export function ManualNavDragOverlay({
  activeRecentVisit,
  activeDragLink,
  activeDragCategory,
  modifiers,
}: ManualNavDragOverlayProps) {
  return (
    <DragOverlay dropAnimation={DROP_ANIMATION} modifiers={modifiers}>
      {activeRecentVisit ? (
        <CompactLinkDragPreview
          title={activeRecentVisit.title}
          url={activeRecentVisit.url}
        />
      ) : activeDragLink ? (
        <CompactLinkDragPreview
          title={activeDragLink.title}
          url={activeDragLink.url}
          icon={activeDragLink.icon}
        />
      ) : activeDragCategory ? (
        <Button variant="default" className="animate-drag-lift cursor-grabbing shadow-lg ring-2 ring-primary/50">
          <span className="truncate">{activeDragCategory.name}</span>
          {activeDragCategory.links.length > 0 ? (
            <span className="ml-2 rounded-sm bg-muted px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
              {activeDragCategory.links.length}
            </span>
          ) : null}
        </Button>
      ) : null}
    </DragOverlay>
  );
}



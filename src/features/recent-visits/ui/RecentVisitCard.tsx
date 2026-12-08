import React, { useMemo } from "react";
import { useDraggable, useDndContext } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { Clock3, X } from "lucide-react";

import { SiteIcon } from "@/shared/ui/links/SiteIcon";
import { recentVisitLinkId } from "@/shared/lib/dnd/dndUtils";
import { cn } from "@/shared/lib/cn";
import { handleLinkClick } from "@/shared/lib/openLink";
import { Button } from "@/shared/ui/primitives/button";
import {
  formatRecentVisitTime,
  formatRecentVisitUrl,
  normalizeRecentVisitsCardSize,
} from "@/features/recent-visits";
import type { RecentVisitItem } from "@/shared/types/recent-visit";

/**
 * 卡片尺寸全部由一组 `--rv-*` 变量驱动。
 *
 * 过去这里逐项算出十几个 px 值写进内联 style，每张卡片每次渲染都要重算；
 * 现在只在 scale 变化时生成一次变量表，具体尺寸交给 CSS 计算。
 */
function buildScaleVars(scale: number): React.CSSProperties {
  return {
    "--rv-icon": `${Math.round(36 * scale)}px`,
    "--rv-pad": `${Math.round(12 * scale)}px`,
    "--rv-gap": `${Math.round(12 * scale)}px`,
    "--rv-min-h": `${Math.round(108 * scale)}px`,
    "--rv-title": `${(14 * scale).toFixed(1)}px`,
    "--rv-title-lh": `${(20 * scale).toFixed(1)}px`,
    "--rv-meta": `${(12 * scale).toFixed(1)}px`,
    "--rv-time": `${(11 * scale).toFixed(1)}px`,
    "--rv-time-gap": `${(4 * scale).toFixed(1)}px`,
    "--rv-time-mt": `${Math.round(12 * scale)}px`,
    "--rv-url-mt": `${Math.round(4 * scale)}px`,
    "--rv-clock": `${Math.round(12 * scale)}px`,
  } as React.CSSProperties;
}

export const RecentVisitCard = React.memo(function RecentVisitCard({
  item,
  cardSize,
  layoutScale = 1,
  onRemove,
}: {
  item: RecentVisitItem;
  cardSize?: number;
  layoutScale?: number;
  onRemove?: (itemId: string) => void;
}) {
  const { active } = useDndContext();
  const isAnyDragging = !!active;
  const normalizedCardSize = normalizeRecentVisitsCardSize(cardSize);
  const scale = (normalizedCardSize / 100) * layoutScale;

  const scaleVars = useMemo(() => buildScaleVars(scale), [scale]);

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: recentVisitLinkId(item.id),
    data: { type: "recent-link", recentVisitId: item.id },
  });

  const style: React.CSSProperties = {
    ...scaleVars,
    transform: CSS.Translate.toString(transform),
    zIndex: isDragging ? 50 : undefined,
    opacity: isDragging ? 0 : 1,
    touchAction: "none",
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group relative overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm",
        "cursor-grab active:cursor-grabbing",
        // 拖拽进行中 transform 由 dnd-kit 接管，暂停 hover 抬升避免抖动。
        !isAnyDragging && "interactive-card",
        isDragging && "ring-2 ring-dashed ring-muted-foreground/50",
      )}
      {...attributes}
      {...listeners}
    >
      <a
        href={item.url}
        rel="noreferrer"
        className="flex h-full items-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        draggable={false}
        onDragStart={(event) => event.preventDefault()}
        style={{
          minHeight: "var(--rv-min-h)",
          padding: "var(--rv-pad)",
          gap: "var(--rv-gap)",
          userSelect: "none",
          pointerEvents: isAnyDragging ? "none" : "auto",
        }}
        onClick={(event) => {
          if (isAnyDragging) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          handleLinkClick(event, item.url);
        }}
      >
        <SiteIcon
          url={item.url}
          title={item.title}
          style={{ width: "var(--rv-icon)", height: "var(--rv-icon)" }}
          className="transition-transform duration-base ease-out group-hover:scale-105"
        />
        <div className="min-w-0 flex-1">
          <div
            className="line-clamp-2 font-medium"
            style={{ fontSize: "var(--rv-title)", lineHeight: "var(--rv-title-lh)" }}
          >
            {item.title}
          </div>
          <div
            className="truncate text-muted-foreground"
            style={{ marginTop: "var(--rv-url-mt)", fontSize: "var(--rv-meta)" }}
          >
            {formatRecentVisitUrl(item.url)}
          </div>
          <div
            className="flex items-center text-muted-foreground"
            style={{
              marginTop: "var(--rv-time-mt)",
              gap: "var(--rv-time-gap)",
              fontSize: "var(--rv-time)",
            }}
          >
            <Clock3
              className="shrink-0"
              style={{ width: "var(--rv-clock)", height: "var(--rv-clock)" }}
              aria-hidden="true"
            />
            <span>{formatRecentVisitTime(item.lastVisitedAt)}</span>
          </div>
        </div>
      </a>

      {onRemove ? (
        <div
          className={cn(
            "absolute right-1 top-1",
            "opacity-0 transition-opacity duration-fast",
            "group-hover:opacity-100 focus-within:opacity-100",
          )}
          style={{ display: isAnyDragging ? "none" : undefined }}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`从首页隐藏 ${item.title}`}
            className="h-7 w-7 bg-background/70 backdrop-blur-sm"
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onRemove(item.id);
            }}
          >
            <X className="h-3.5 w-3.5 text-muted-foreground/80" />
          </Button>
        </div>
      ) : null}
    </div>
  );
});

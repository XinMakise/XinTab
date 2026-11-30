import { useLayoutEffect, useRef, useState } from "react";
import { History } from "lucide-react";

import { getRuntimeRecentVisitsCardScale } from "@/shared/lib/appScale";
import { useViewportMetrics } from "@/shared/lib/hooks/useViewportMetrics";
import { RecentVisitCard } from "@/features/recent-visits/ui/RecentVisitCard";
import {
  estimateRecentVisitsContentWidth,
  getRecentVisitsMinColumnWidth,
  getRecentVisitsVisibleCount,
  normalizeRecentVisitsCardSize,
  normalizeRecentVisitsRows,
} from "@/features/recent-visits";
import type { RecentVisitItem } from "@/shared/types/recent-visit";

export function RecentVisitsSection({
  items,
  rows,
  cardSize,
  onRemoveItem,
}: {
  items: RecentVisitItem[];
  rows?: number;
  cardSize?: number;
  onRemoveItem?: (itemId: string) => void;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const { width: viewportWidth, version: layoutScaleVersion } = useViewportMetrics();
  const [containerWidth, setContainerWidth] = useState(() =>
    estimateRecentVisitsContentWidth(typeof window === "undefined" ? undefined : window.innerWidth),
  );
  const normalizedCardSize = normalizeRecentVisitsCardSize(cardSize);
  const normalizedRows = normalizeRecentVisitsRows(rows);
  const recentVisitsLayoutScale = getRuntimeRecentVisitsCardScale();
  const minColumnWidth = getRecentVisitsMinColumnWidth(
    normalizedCardSize,
    recentVisitsLayoutScale,
  );
  const visibleCount = getRecentVisitsVisibleCount(
    containerWidth,
    normalizedRows,
    normalizedCardSize,
    recentVisitsLayoutScale,
  );
  const visibleItems = items.slice(0, visibleCount);

  useLayoutEffect(() => {
    const node = sectionRef.current;
    const updateWidth = () => {
      setContainerWidth(
        node?.clientWidth ||
          estimateRecentVisitsContentWidth(
            viewportWidth,
          ),
      );
    };

    updateWidth();
    if (!node || typeof ResizeObserver === "undefined") return;

    // Layout/sidebar changes (e.g. switching top/left layout or dragging the
    // category width) do not necessarily resize the viewport.
    const observer = new ResizeObserver(updateWidth);
    observer.observe(node);
    return () => observer.disconnect();
  }, [items.length, layoutScaleVersion, viewportWidth]);

  if (!items.length) return null;

  return (
    <section ref={sectionRef} className="mb-6 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <History className="h-4 w-4 text-primary" />
          <span>最近访问网站</span>
        </div>
      </div>

      <div
        className="grid gap-3"
        style={{
          gridTemplateColumns: `repeat(auto-fit, minmax(${minColumnWidth}px, 1fr))`,
        }}
      >
        {visibleItems.map((item) => (
          <RecentVisitCard
            key={item.id}
            item={item}
            cardSize={normalizedCardSize}
            layoutScale={recentVisitsLayoutScale}
            onRemove={onRemoveItem}
          />
        ))}
      </div>
    </section>
  );
}

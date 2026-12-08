import { History } from "lucide-react";

import { getRuntimeRecentVisitsCardScale } from "@/shared/lib/appScale";
import { RecentVisitCard } from "@/features/recent-visits/ui/RecentVisitCard";
import {
  getRecentVisitsMinColumnWidth,
  getRecentVisitsVisibleCount,
  normalizeRecentVisitsCardSize,
  normalizeRecentVisitsRows,
  useRecentVisitsContentWidth,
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
  const containerWidth = useRecentVisitsContentWidth();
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

  if (!items.length) return null;

  return (
    <section aria-labelledby="recent-visits-heading" className="mb-8 space-y-3">
      <h2 id="recent-visits-heading" className="section-heading">
        <History className="h-4 w-4 text-primary" aria-hidden="true" />
        <span>最近访问网站</span>
      </h2>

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

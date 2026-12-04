import { useLayoutEffect, useRef, useState } from "react";

import {
  BASE_LINK_CARD_MIN_WIDTH,
  getRuntimeLinkCardIconOnlySize,
  getRuntimeLinkCardMinWidth,
  shouldUseIconOnlyLinkCard,
} from "@/shared/lib/appScale";
import { useAppLayoutScaleVersion } from "@/shared/lib/hooks/useAppLayoutScaleVersion";

const DEFAULT_GRID_GAP = 12; // gap-3 at the default root font size
export const STANDARD_PAGE_CARD_MIN_WIDTH = BASE_LINK_CARD_MIN_WIDTH;

export function getResponsiveGridColumnWidth(
  containerWidth: number,
  columnsPerRow: number,
  minColumnWidth = STANDARD_PAGE_CARD_MIN_WIDTH,
  gridGap = DEFAULT_GRID_GAP,
) {
  if (containerWidth <= 0) return 0;

  return Math.max(
    minColumnWidth,
    Math.floor(
      (containerWidth - gridGap * (columnsPerRow - 1)) / columnsPerRow,
    ),
  );
}

export function getResponsiveGridTemplateColumns(
  containerWidth: number,
  columnsPerRow: number,
  minColumnWidth = STANDARD_PAGE_CARD_MIN_WIDTH,
  gridGap = DEFAULT_GRID_GAP,
) {
  if (containerWidth <= 0) {
    return `repeat(${columnsPerRow}, minmax(0, 1fr))`;
  }

  const maxColumnWidth = getResponsiveGridColumnWidth(
    containerWidth,
    columnsPerRow,
    minColumnWidth,
    gridGap,
  );

  return `repeat(auto-fit, minmax(min(100%, ${maxColumnWidth}px), ${maxColumnWidth}px))`;
}

function getElementColumnGap(el: HTMLElement): number {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return DEFAULT_GRID_GAP;
  }

  const columnGap = Number.parseFloat(window.getComputedStyle(el).columnGap);
  return Number.isFinite(columnGap) ? columnGap : DEFAULT_GRID_GAP;
}

export function useResponsiveGridStyle(columnsPerRow: number) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [gridGap, setGridGap] = useState(DEFAULT_GRID_GAP);
  const layoutScaleVersion = useAppLayoutScaleVersion();

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateLayoutMetrics = (width: number) => {
      if (Number.isFinite(width)) setContainerWidth(width);
      setGridGap(getElementColumnGap(el));
    };

    const ro = new ResizeObserver((entries) => {
      updateLayoutMetrics(entries[0]?.contentRect.width ?? el.clientWidth);
    });

    ro.observe(el);
    updateLayoutMetrics(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setContainerWidth(el.clientWidth);
    setGridGap(getElementColumnGap(el));
  }, [layoutScaleVersion]);

  const minColumnWidth = getRuntimeLinkCardMinWidth();
  const columnWidth = getResponsiveGridColumnWidth(
    containerWidth,
    columnsPerRow,
    minColumnWidth,
    gridGap,
  );
  const iconOnly = shouldUseIconOnlyLinkCard(columnWidth, minColumnWidth);
  const iconOnlySize = getRuntimeLinkCardIconOnlySize();
  const gridStyle = {
    gridTemplateColumns: getResponsiveGridTemplateColumns(
      containerWidth,
      columnsPerRow,
      minColumnWidth,
      gridGap,
    ),
  };

  return { columnWidth, containerRef, gridStyle, iconOnly, iconOnlySize };
}

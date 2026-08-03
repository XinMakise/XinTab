import * as React from "react";

import {
  BASE_LINK_CARD_ICON_ONLY_SIZE,
  BASE_LINK_CARD_MIN_WIDTH,
  getRuntimeLinkCardIconOnlySize,
  getRuntimeLinkCardMinWidth,
} from "@/shared/lib/appScale";
import { useAppLayoutScaleVersion } from "@/shared/lib/hooks/useAppLayoutScaleVersion";

export const LINK_CARD_ICON_ONLY_THRESHOLD = BASE_LINK_CARD_MIN_WIDTH;
export const LINK_CARD_ICON_ONLY_SIZE = BASE_LINK_CARD_ICON_ONLY_SIZE;

export function shouldUseIconOnlyLinkCard(
  cardWidth: number,
  threshold = LINK_CARD_ICON_ONLY_THRESHOLD,
) {
  return cardWidth > 0 && cardWidth <= threshold;
}

export function useIconOnlyLinkCard() {
  const [measureNode, setMeasureNode] = React.useState<HTMLElement | null>(null);
  const [iconOnly, setIconOnly] = React.useState(false);
  const layoutScaleVersion = useAppLayoutScaleVersion();

  React.useLayoutEffect(() => {
    if (!measureNode || typeof ResizeObserver === "undefined") return;

    const updateIconOnly = () => {
      const nextIconOnly = shouldUseIconOnlyLinkCard(
        measureNode.clientWidth,
        getRuntimeLinkCardMinWidth(),
      );
      setIconOnly((prev) => (prev === nextIconOnly ? prev : nextIconOnly));
    };

    const ro = new ResizeObserver(updateIconOnly);
    ro.observe(measureNode);
    updateIconOnly();

    return () => ro.disconnect();
  }, [layoutScaleVersion, measureNode]);

  return {
    iconOnly,
    iconOnlySize: getRuntimeLinkCardIconOnlySize(),
    setIconOnlyMeasureNode: setMeasureNode,
  };
}

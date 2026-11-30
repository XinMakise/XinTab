import { useSyncExternalStore } from "react";

import {
  getDevicePixelRatioSnapshot,
  getViewportMetricsSnapshot,
  subscribeViewportMetrics,
  type ViewportMetrics,
} from "@/shared/lib/viewportStore";

export type { ViewportMetrics } from "@/shared/lib/viewportStore";

export function useViewportMetrics(): ViewportMetrics {
  return useSyncExternalStore(
    subscribeViewportMetrics,
    getViewportMetricsSnapshot,
    getViewportMetricsSnapshot,
  );
}

/** Subscribes to DPR only, so width/height-only resizes do not re-render. */
export function useDevicePixelRatio(): number {
  return useSyncExternalStore(
    subscribeViewportMetrics,
    getDevicePixelRatioSnapshot,
    getDevicePixelRatioSnapshot,
  );
}

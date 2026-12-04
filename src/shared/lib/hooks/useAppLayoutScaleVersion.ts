import { useViewportMetrics } from "./useViewportMetrics";

export function useAppLayoutScaleVersion(): number {
  return useViewportMetrics().version;
}

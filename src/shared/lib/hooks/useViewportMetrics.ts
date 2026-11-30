import { useEffect, useState } from "react";

import { subscribeAppLayoutScaleChange } from "@/shared/lib/appScale";

export type ViewportMetrics = {
  width: number;
  height: number;
  devicePixelRatio: number;
  version: number;
};

function readViewportMetrics(version = 0): ViewportMetrics {
  if (typeof window === "undefined") {
    return { width: 1280, height: 720, devicePixelRatio: 1, version };
  }

  const viewport = window.visualViewport;
  return {
    width: viewport?.width ?? window.innerWidth,
    height: viewport?.height ?? window.innerHeight,
    devicePixelRatio: window.devicePixelRatio || 1,
    version,
  };
}

export function useViewportMetrics(): ViewportMetrics {
  const [metrics, setMetrics] = useState<ViewportMetrics>(() => readViewportMetrics());

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const update = () => {
      setMetrics((previous) => readViewportMetrics(previous.version + 1));
    };
    const unsubscribeScale = subscribeAppLayoutScaleChange(update);
    const resolutionQuery = typeof window.matchMedia === "function"
      ? window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
      : null;

    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    resolutionQuery?.addEventListener("change", update);
    return () => {
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      resolutionQuery?.removeEventListener("change", update);
      unsubscribeScale();
    };
  }, []);

  return metrics;
}

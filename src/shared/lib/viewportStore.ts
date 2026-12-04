import { subscribeAppLayoutScaleChange } from "./appScale";

export type ViewportMetrics = {
  width: number;
  height: number;
  devicePixelRatio: number;
  version: number;
};

const FALLBACK_METRICS: ViewportMetrics = {
  width: 1280,
  height: 720,
  devicePixelRatio: 1,
  version: 0,
};

function readViewportMetrics(version: number): ViewportMetrics {
  if (typeof window === "undefined") {
    return { ...FALLBACK_METRICS, version };
  }

  const viewport = window.visualViewport;
  return {
    width: viewport?.width ?? window.innerWidth,
    height: viewport?.height ?? window.innerHeight,
    devicePixelRatio: window.devicePixelRatio || 1,
    version,
  };
}

let snapshot: ViewportMetrics = readViewportMetrics(0);
const metricListeners = new Set<() => void>();
const environmentListeners = new Set<() => void>();
let cleanupEnvironment: (() => void) | null = null;
let resolutionQuery: MediaQueryList | null = null;

function subscriberCount(): number {
  return metricListeners.size + environmentListeners.size;
}

function refreshSnapshot(forceVersion: boolean): void {
  const next = readViewportMetrics(snapshot.version);
  const changed =
    next.width !== snapshot.width ||
    next.height !== snapshot.height ||
    next.devicePixelRatio !== snapshot.devicePixelRatio;

  if (!changed && !forceVersion) return;

  snapshot = { ...next, version: snapshot.version + 1 };
  metricListeners.forEach((listener) => listener());
}

function notifyEnvironment(): void {
  environmentListeners.forEach((listener) => listener());
}

function handleResolutionChange(): void {
  // The old query stops matching as soon as DPR changes. Recreate it for the
  // new DPR so a second zoom step is not silently missed.
  bindResolutionQuery();
  refreshSnapshot(false);
  notifyEnvironment();
}

function bindResolutionQuery(): void {
  resolutionQuery?.removeEventListener("change", handleResolutionChange);
  resolutionQuery = null;

  if (typeof window.matchMedia !== "function") return;
  resolutionQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  resolutionQuery.addEventListener("change", handleResolutionChange);
}

function handleWindowChange(): void {
  refreshSnapshot(false);
  notifyEnvironment();
}

function ensureEnvironmentListeners(): void {
  if (cleanupEnvironment || typeof window === "undefined") return;

  window.addEventListener("resize", handleWindowChange);
  window.visualViewport?.addEventListener("resize", handleWindowChange);
  const unsubscribeAppScale = subscribeAppLayoutScaleChange(() => {
    // App scale changes do not move the viewport, but consumers that read CSS
    // variables need a new version to recompute their layout values.
    refreshSnapshot(true);
  });
  bindResolutionQuery();

  // Sync with the current window before the first subscriber reads a snapshot.
  refreshSnapshot(false);

  cleanupEnvironment = () => {
    window.removeEventListener("resize", handleWindowChange);
    window.visualViewport?.removeEventListener("resize", handleWindowChange);
    unsubscribeAppScale();
    resolutionQuery?.removeEventListener("change", handleResolutionChange);
    resolutionQuery = null;
    cleanupEnvironment = null;
  };
}

function releaseEnvironmentListenersIfIdle(): void {
  if (subscriberCount() > 0) return;
  cleanupEnvironment?.();
}

export function subscribeViewportMetrics(listener: () => void): () => void {
  metricListeners.add(listener);
  ensureEnvironmentListeners();

  return () => {
    metricListeners.delete(listener);
    releaseEnvironmentListenersIfIdle();
  };
}

/**
 * Raw viewport/DPR changes only. Unlike `subscribeViewportMetrics`, this does
 * not fire for app scale changes, so appearance can recompute auto scale
 * without creating an app-scale feedback loop.
 */
export function subscribeViewportEnvironmentChange(listener: () => void): () => void {
  environmentListeners.add(listener);
  ensureEnvironmentListeners();

  return () => {
    environmentListeners.delete(listener);
    releaseEnvironmentListenersIfIdle();
  };
}

export function getViewportMetricsSnapshot(): ViewportMetrics {
  return snapshot;
}

export function getDevicePixelRatioSnapshot(): number {
  return snapshot.devicePixelRatio;
}

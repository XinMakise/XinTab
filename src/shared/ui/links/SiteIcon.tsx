import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import {
  buildAutoSiteIconCandidates,
  clearCachedAutoSiteIconSrc,
  getAutoSiteIconCacheKey,
  getCachedAutoSiteIconSrc,
  getCurrentSiteIconSettings,
  isAutoSiteIconUpgradeProbed,
  isCacheableAutoSiteIconSrc,
  isHighResolutionAutoSiteIconSrc,
  isThirdPartyAutoSiteIconSrc,
  isUsableAutoSiteIconImage,
  loadSiteIconSettings,
  markAutoSiteIconUpgradeProbed,
  normalizeChromeFaviconSize,
  selectAutoSiteIconUpgradeCandidates,
  setCachedAutoSiteIconSrc,
  subscribeSiteIconSettings,
} from "@/entities/link";
import {
  getSiteIconForeground,
  getSiteIconKey,
  getSiteIconPreset,
  getSiteIconTextLayout,
  getSuggestedSiteIconText,
  normalizeSiteLinkIcon,
} from "@/entities/link";
import { getRuntimeAppUiScale } from "@/shared/lib/appScale";
import { cn } from "@/shared/lib/cn";
import { useAppLayoutScaleVersion } from "@/shared/lib/hooks/useAppLayoutScaleVersion";
import { useDevicePixelRatio } from "@/shared/lib/hooks/useViewportMetrics";
import type { SiteLinkIcon } from "@/shared/types/link";

const DEFAULT_ICON_SIZE = 36;
// A single icon probe is cheap; waiting long on it is not. Anything slower than
// this is treated as a miss so the next ranked source can start.
const AUTO_ICON_LOAD_TIMEOUT_MS = 1200;
const AUTO_ICON_DIRECT_TIMEOUT_MS = 1200;
// Sources are started in quality order with a small stagger: a fast low quality
// hit cannot beat a high resolution source that is one request away, and a
// hanging source cannot block the rest of the ladder.
const AUTO_ICON_PROBE_STAGGER_MS = 120;
const AUTO_ICON_UPGRADE_DEADLINE_MS = 2600;
const AUTO_ICON_FALLBACK_DEADLINE_MS = 3500;
const AUTO_ICON_TEXT_PLACEHOLDER_DELAY_MS = 240;
const AUTO_ICON_UPGRADE_PROBE_LIMIT = 5;
// A subdomain can have 12 first-party candidates before the first third-party
// one; keep the whole ladder reachable instead of truncating the ico fallback.
const AUTO_ICON_FALLBACK_PROBE_LIMIT = 16;
const AUTO_ICON_LOW_QUALITY_CHROME_MAX_SIZE = 32;
const MAX_CONCURRENT_ICON_PROBES = 6;

function safeHostname(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function initialFromHost(host: string) {
  const cleaned = host.replace(/^www\./, "");
  return (cleaned[0] || "?").toUpperCase();
}

function getAutoPlaceholderText(title: string | undefined, url: string, host: string): string {
  const text = title ? getSuggestedSiteIconText(title, url) : initialFromHost(host);
  return Array.from(text.trim())[0] ?? "?";
}

function parsePixelValue(value?: React.CSSProperties["width"]): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }

  if (typeof value === "string") {
    const matched = value.trim().match(/^(\d+(?:\.\d+)?)px$/i);
    if (matched) {
      const parsed = Number.parseFloat(matched[1] ?? "");
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }

  return null;
}

function resolveIconSize(style?: React.CSSProperties): number | null {
  const width = parsePixelValue(style?.width);
  const height = parsePixelValue(style?.height);

  if (width && height) return Math.min(width, height);
  if (width) return width;
  if (height) return height;
  return null;
}

function isChromeFaviconCandidate(src: string): boolean {
  try {
    const url = new URL(src);
    return url.protocol === "chrome-extension:" && url.pathname === "/_favicon/";
  } catch {
    return false;
  }
}

function getSourceLabel(src: string): string {
  if (src.includes("google.com/s2/favicons")) return "google";
  if (src.includes("icons.duckduckgo.com")) return "duckduckgo";
  if (src.includes("cdn.simpleicons.org")) return "simpleicons";
  if (src.includes("/_favicon/")) return "chrome";
  if (src.includes("/favicon.ico") || src.includes("/apple-touch-icon") || src.includes("/favicon.svg")) return "origin";
  return "other";
}

type IconDebugEntry = { label: string; result: string; ms: number; w: number; h: number; url: string };

const ICON_DEBUG_MAX_ENTRIES = 200;
const ICON_DEBUG: IconDebugEntry[] = [];
const isDevRuntime = ((import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV ?? false) === true;
if (isDevRuntime && typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__iconDebug = ICON_DEBUG;
}

function recordIconDebug(entry: IconDebugEntry): void {
  if (!isDevRuntime) return;
  ICON_DEBUG.push(entry);
  if (ICON_DEBUG.length > ICON_DEBUG_MAX_ENTRIES) {
    ICON_DEBUG.splice(0, ICON_DEBUG.length - ICON_DEBUG_MAX_ENTRIES);
  }
}

/**
 * Caps how many icon probes run at once. A new tab page can mount dozens of
 * cards at the same time; without this every card would open its own requests.
 */
const iconProbeQueue: Array<() => void> = [];
let activeIconProbes = 0;

function acquireIconProbeSlot(): Promise<void> {
  if (activeIconProbes < MAX_CONCURRENT_ICON_PROBES) {
    activeIconProbes += 1;
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    iconProbeQueue.push(() => {
      activeIconProbes += 1;
      resolve();
    });
  });
}

function releaseIconProbeSlot() {
  activeIconProbes = Math.max(0, activeIconProbes - 1);
  const next = iconProbeQueue.shift();
  if (next) next();
}

type AutoIconInflight = {
  promise: Promise<string | null>;
  cancel: () => void;
  consumers: number;
  settled: boolean;
};

const autoIconInflight = new Map<string, AutoIconInflight>();

function settleAutoIconInflight(src: string) {
  const inflight = autoIconInflight.get(src);
  if (!inflight) return;
  inflight.settled = true;
  if (inflight.consumers === 0) autoIconInflight.delete(src);
}

function preloadAutoIconCandidate(src: string): {
  promise: Promise<string | null>;
  release: (cancelIfUnused?: boolean) => void;
} {
  if (typeof window === "undefined" || typeof window.Image === "undefined") {
    return { promise: Promise.resolve(null), release: () => undefined };
  }

  const makeRelease = (key: string) => {
    let released = false;
    return (cancelIfUnused = false) => {
      if (released) return;
      released = true;
      const current = autoIconInflight.get(key);
      if (!current) return;
      current.consumers = Math.max(0, current.consumers - 1);
      if (cancelIfUnused && !current.settled && current.consumers === 0) current.cancel();
      if (current.settled && current.consumers === 0) autoIconInflight.delete(key);
    };
  };

  const existing = autoIconInflight.get(src);
  if (existing) {
    existing.consumers += 1;
    return { promise: existing.promise, release: makeRelease(src) };
  }

  const label = isDevRuntime ? getSourceLabel(src) : "";
  const startTime = isDevRuntime ? performance.now() : 0;

  let settled = false;
  let cancelled = false;
  let finishLoad: (value: string | null, result?: string) => void = () => undefined;

  const settle = (value: string | null, result: string, width: number, height: number) => {
    if (settled) return;
    settled = true;
    settleAutoIconInflight(src);
    recordIconDebug({
      label,
      result,
      ms: isDevRuntime ? Math.round(performance.now() - startTime) : 0,
      w: width,
      h: height,
      url: src,
    });
  };

  // Replaced with an image-aware version once the probe actually starts. The
  // queue wait is cancellable too, otherwise a card that scrolled away would
  // still fetch its icon later.
  let cancel = () => {
    cancelled = true;
    settle(null, "cancelled", 0, 0);
  };

  const promise = (async () => {
    await acquireIconProbeSlot();
    try {
      if (cancelled || settled) return null;

      return await new Promise<string | null>((resolve) => {
        const image = new window.Image();
        const timeoutId = window.setTimeout(() => finishLoad(null, "timeout"), AUTO_ICON_LOAD_TIMEOUT_MS);

        finishLoad = (value, result) => {
          if (settled) return;
          window.clearTimeout(timeoutId);
          image.onload = null;
          image.onerror = null;
          const width = image.naturalWidth ?? 0;
          const height = image.naturalHeight ?? 0;
          settle(value, result ?? (value ? "ok" : "fail"), width, height);
          resolve(value);
        };

        cancel = () => {
          cancelled = true;
          if (settled) return;
          image.src = "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=";
          finishLoad(null, "cancelled");
        };

        image.decoding = "async";
        image.referrerPolicy = "no-referrer";
        image.onload = () => {
          if (!isUsableAutoSiteIconImage(image.naturalWidth, image.naturalHeight, src)) {
            finishLoad(null);
            return;
          }

          finishLoad(src);
        };
        image.onerror = () => finishLoad(null);
        image.src = src;
      });
    } finally {
      releaseIconProbeSlot();
    }
  })();

  autoIconInflight.set(src, {
    promise,
    cancel: () => cancel(),
    consumers: 1,
    settled: false,
  });

  return { promise, release: makeRelease(src) };
}

type ProbeOutcome = {
  src: string | null;
  /** False when the deadline stopped the ladder before every source settled. */
  completed: boolean;
};

/**
 * Starts every candidate in the given order, one per `staggerMs`, and resolves
 * with the first success. Cheaper than waiting for each source to time out and
 * still quality-biased because the ordering is by icon quality, not by speed.
 */
function probeAutoIconCandidates(
  candidates: string[],
  options: { staggerMs: number; deadlineMs: number },
): { promise: Promise<ProbeOutcome>; cancel: () => void } {
  const handles = new Map<string, ReturnType<typeof preloadAutoIconCandidate>>();
  const timers = new Set<number>();
  let settled = false;
  let pending = candidates.length;
  let resolveOutcome: (outcome: ProbeOutcome) => void = () => undefined;

  const promise = new Promise<ProbeOutcome>((resolve) => {
    resolveOutcome = resolve;
  });

  const finish = (src: string | null, completed: boolean) => {
    if (settled) return;
    settled = true;
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    handles.forEach((handle) => handle.release(true));
    handles.clear();
    resolveOutcome({ src, completed });
  };

  if (candidates.length === 0) {
    finish(null, true);
    return { promise, cancel: () => finish(null, false) };
  }

  timers.add(window.setTimeout(() => finish(null, false), options.deadlineMs));

  candidates.forEach((candidate, index) => {
    const startId = window.setTimeout(() => {
      timers.delete(startId);
      if (settled) return;

      const handle = preloadAutoIconCandidate(candidate);
      handles.set(candidate, handle);

      void handle.promise.then((src) => {
        if (settled) return;
        handles.delete(candidate);
        handle.release();

        if (src) {
          finish(src, true);
          return;
        }

        pending -= 1;
        if (pending === 0) finish(null, true);
      });
    }, index * options.staggerMs);

    timers.add(startId);
  });

  return { promise, cancel: () => finish(null, false) };
}

export const SiteIcon = React.memo(function SiteIcon({
  url,
  title,
  icon,
  className,
  style,
}: {
  url: string;
  title?: string;
  icon?: SiteLinkIcon;
  className?: string;
  style?: React.CSSProperties;
}) {
  const host = useMemo(() => safeHostname(url), [url]);
  // Subscribe to layout scale changes so the CSS variable is read again after
  // the root font size changes.
  useAppLayoutScaleVersion();
  const devicePixelRatio = useDevicePixelRatio();
  // The icon box is `h-9` (2.25rem); the root font size is scaled by the app
  // UI scale. Keep the Chrome request and text glyphs in sync with that box.
  const iconSize = resolveIconSize(style) ?? DEFAULT_ICON_SIZE * getRuntimeAppUiScale();
  const normalizedIcon = useMemo(() => normalizeSiteLinkIcon(icon), [icon]);
  const iconKey = useMemo(() => getSiteIconKey(normalizedIcon), [normalizedIcon]);
  const cacheKey = useMemo(() => getAutoSiteIconCacheKey(url), [url]);

  // Chrome's `_favicon` endpoint scales whatever bitmap it cached into the
  // requested size, so ask for the device-pixel size of this icon box.
  const chromeFaviconSize = useMemo(
    () => normalizeChromeFaviconSize(iconSize * devicePixelRatio),
    [devicePixelRatio, iconSize],
  );

  const siteIconSettings = useSyncExternalStore(
    subscribeSiteIconSettings,
    getCurrentSiteIconSettings,
    getCurrentSiteIconSettings,
  );

  useEffect(() => {
    void loadSiteIconSettings().catch((error) => {
      console.warn("Failed to load site icon settings", error);
    });
  }, []);

  const candidates = useMemo(
    () =>
      buildAutoSiteIconCandidates(url, {
        useThirdPartyIconServices: siteIconSettings.useThirdPartyIconServices,
        chromeFaviconSize,
      }),
    [url, siteIconSettings.useThirdPartyIconServices, chromeFaviconSize],
  );

  const chromeQuickSrc = useMemo(() => candidates.find(isChromeFaviconCandidate), [candidates]);

  const [resolvedAutoIconSrc, setResolvedAutoIconSrc] = useState<string | undefined>();
  const [failedAutoIconSrcs, setFailedAutoIconSrcs] = useState<string[]>([]);
  const [quickFailed, setQuickFailed] = useState(false);
  const [quickLoaded, setQuickLoaded] = useState(false);
  const [chromeQuickNaturalSize, setChromeQuickNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [imageIconFailed, setImageIconFailed] = useState(false);
  const [showAutoTextPlaceholder, setShowAutoTextPlaceholder] = useState(false);

  const shouldResolveAutoIcon = !normalizedIcon || (normalizedIcon.type === "image" && imageIconFailed);

  useEffect(() => {
    setResolvedAutoIconSrc(undefined);
    setFailedAutoIconSrcs((current) => (current.length === 0 ? current : []));
    setQuickFailed(false);
    setQuickLoaded(false);
    setChromeQuickNaturalSize(null);
    setImageIconFailed(false);
    setShowAutoTextPlaceholder(false);
  }, [cacheKey, chromeQuickSrc, iconKey, url]);

  const effectiveResolvedAutoIconSrc =
    resolvedAutoIconSrc
    && !failedAutoIconSrcs.includes(resolvedAutoIconSrc)
    && (
      siteIconSettings.useThirdPartyIconServices
      || !isThirdPartyAutoSiteIconSrc(resolvedAutoIconSrc)
    )
      ? resolvedAutoIconSrc
      : undefined;

  const chromeQuickIsLowQuality = chromeQuickNaturalSize !== null
    && Math.min(chromeQuickNaturalSize.width, chromeQuickNaturalSize.height)
      <= AUTO_ICON_LOW_QUALITY_CHROME_MAX_SIZE;

  useEffect(() => {
    if (!shouldResolveAutoIcon) {
      setResolvedAutoIconSrc(undefined);
      setShowAutoTextPlaceholder(false);
      return;
    }

    const showQuick = !!chromeQuickSrc && !quickFailed;
    const cached = getCachedAutoSiteIconSrc(cacheKey);
    if (cached && !siteIconSettings.useThirdPartyIconServices && isThirdPartyAutoSiteIconSrc(cached)) {
      clearCachedAutoSiteIconSrc(cacheKey);
    }
    const usableCached = cached
      && (siteIconSettings.useThirdPartyIconServices || !isThirdPartyAutoSiteIconSrc(cached))
      && !failedAutoIconSrcs.includes(cached)
      ? cached
      : undefined;
    const surface = usableCached ?? (showQuick ? chromeQuickSrc : undefined);
    const surfaceIsLowQualityChrome = !!surface
      && surface === chromeQuickSrc
      && chromeQuickIsLowQuality;

    if (usableCached) setResolvedAutoIconSrc(usableCached);

    // Nothing better can be found for this host: skip the extra requests until
    // the cached source stops loading. A low quality Chrome placeholder still
    // needs the ico ladder so a real site icon can replace it.
    if (surface && !surfaceIsLowQualityChrome && isAutoSiteIconUpgradeProbed(cacheKey)) {
      setShowAutoTextPlaceholder(false);
      return;
    }

    const targets = selectAutoSiteIconUpgradeCandidates(candidates, {
      limit: surface && !surfaceIsLowQualityChrome
        ? AUTO_ICON_UPGRADE_PROBE_LIMIT
        : AUTO_ICON_FALLBACK_PROBE_LIMIT,
      // Undefined threshold lets a low quality Chrome placeholder compete with
      // favicon.ico, which is normally ranked below Chrome.
      currentSrc: surfaceIsLowQualityChrome ? undefined : surface,
      exclude: failedAutoIconSrcs,
    });

    if (targets.length === 0) {
      setShowAutoTextPlaceholder(!surface);
      return;
    }

    let cancelled = false;
    const placeholderTimeoutId = surface
      ? undefined
      : window.setTimeout(() => {
        if (!cancelled) setShowAutoTextPlaceholder(true);
      }, AUTO_ICON_TEXT_PLACEHOLDER_DELAY_MS);

    const probe = probeAutoIconCandidates(targets, {
      staggerMs: AUTO_ICON_PROBE_STAGGER_MS,
      deadlineMs: surface && !surfaceIsLowQualityChrome
        ? AUTO_ICON_UPGRADE_DEADLINE_MS
        : AUTO_ICON_FALLBACK_DEADLINE_MS,
    });

    void (async () => {
      const outcome = await probe.promise;
      if (cancelled) return;

      if (placeholderTimeoutId !== undefined) window.clearTimeout(placeholderTimeoutId);

      if (outcome.src) {
        if (isCacheableAutoSiteIconSrc(outcome.src)) {
          setCachedAutoSiteIconSrc(cacheKey, outcome.src);
          if (!isHighResolutionAutoSiteIconSrc(outcome.src)) {
            markAutoSiteIconUpgradeProbed(cacheKey);
          }
        }
        setShowAutoTextPlaceholder(false);
        setResolvedAutoIconSrc(outcome.src);
        return;
      }

      // Only remember the miss when the ladder actually finished. A deadline
      // hit usually means a slow network, so retry on the next render. A low
      // quality Chrome placeholder is kept but not treated as "nothing better
      // exists", so the ico ladder can run again later.
      if (outcome.completed && !surfaceIsLowQualityChrome) {
        markAutoSiteIconUpgradeProbed(cacheKey);
      }
      setShowAutoTextPlaceholder(!surface);
    })();

    return () => {
      cancelled = true;
      probe.cancel();
      if (placeholderTimeoutId !== undefined) window.clearTimeout(placeholderTimeoutId);
    };
  }, [
    cacheKey,
    candidates,
    chromeQuickIsLowQuality,
    chromeQuickSrc,
    failedAutoIconSrcs,
    quickFailed,
    shouldResolveAutoIcon,
    siteIconSettings.useThirdPartyIconServices,
  ]);

  useEffect(() => {
    if (!chromeQuickSrc || quickFailed || quickLoaded) return;

    const timeoutId = window.setTimeout(() => setQuickFailed(true), AUTO_ICON_DIRECT_TIMEOUT_MS);
    return () => window.clearTimeout(timeoutId);
  }, [chromeQuickSrc, quickFailed, quickLoaded]);

  const markAutoIconSourceFailed = (src: string) => {
    if (src === getCachedAutoSiteIconSrc(cacheKey)) {
      clearCachedAutoSiteIconSrc(cacheKey);
    }
    setFailedAutoIconSrcs((previous) => (previous.includes(src) ? previous : [...previous, src]));
    setResolvedAutoIconSrc(undefined);
  };

  if (normalizedIcon?.type === "image" && !imageIconFailed) {
    return (
      <img
        src={normalizedIcon.url}
        alt={title ? `${title} 图标` : `${host} 图标`}
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        className={cn("h-9 w-9 rounded-md border bg-card object-contain", className)}
        style={style}
        onError={() => setImageIconFailed(true)}
      />
    );
  }

  if (normalizedIcon && normalizedIcon.type !== "image") {
    const backgroundColor = normalizedIcon.color ?? "#0F766E";
    const foregroundColor = getSiteIconForeground(backgroundColor);
    const preset = normalizedIcon.type === "preset" ? getSiteIconPreset(normalizedIcon.name) : undefined;
    const PresetIcon = preset?.icon;
    const textContent =
      normalizedIcon.type === "text"
        ? normalizedIcon.text
        : title
          ? getSuggestedSiteIconText(title, url)
          : initialFromHost(host);
    const layout = getSiteIconTextLayout(textContent);

    return (
      <div
        className={cn(
          "flex h-9 w-9 items-center justify-center overflow-hidden rounded-md border text-sm font-medium shadow-sm",
          className,
        )}
        style={{
          ...style,
          backgroundColor,
          color: foregroundColor,
          borderColor: `${backgroundColor}55`,
        }}
        aria-label={title || host}
        title={title || host}
      >
        {PresetIcon ? (
          <PresetIcon
            style={{
              width: `${Math.max(12, Math.round(iconSize * 0.44))}px`,
              height: `${Math.max(12, Math.round(iconSize * 0.44))}px`,
            }}
            strokeWidth={2.2}
          />
        ) : (
          <span
            className="max-w-[84%] overflow-hidden text-center leading-none whitespace-nowrap"
            style={{
              fontSize: `${Math.max(10, Math.round(iconSize * layout.fontScale))}px`,
              fontWeight: layout.fontWeight,
              letterSpacing: layout.letterSpacing,
            }}
          >
            {textContent}
          </span>
        )}
      </div>
    );
  }

  if (effectiveResolvedAutoIconSrc) {
    return (
      <img
        src={effectiveResolvedAutoIconSrc}
        alt={title ? `${title} 图标` : `${host} 图标`}
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        className={cn("h-9 w-9 rounded-md border bg-card object-contain", className)}
        style={style}
        onError={() => markAutoIconSourceFailed(effectiveResolvedAutoIconSrc)}
      />
    );
  }

  if (chromeQuickSrc && !quickFailed) {
    return (
      <img
        src={chromeQuickSrc}
        alt={title ? `${title} 图标` : `${host} 图标`}
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        className={cn("h-9 w-9 rounded-md border bg-card object-contain", className)}
        style={style}
        onLoad={(event) => {
          const image = event.currentTarget;
          if (!isUsableAutoSiteIconImage(image.naturalWidth, image.naturalHeight, chromeQuickSrc)) {
            setQuickFailed(true);
            setShowAutoTextPlaceholder(false);
            return;
          }

          setChromeQuickNaturalSize({
            width: image.naturalWidth,
            height: image.naturalHeight,
          });
          setQuickLoaded(true);
        }}
        onError={() => {
          setChromeQuickNaturalSize(null);
          setQuickLoaded(true);
          setQuickFailed(true);
          setShowAutoTextPlaceholder(true);
          markAutoIconSourceFailed(chromeQuickSrc);
        }}
      />
    );
  }

  if (!showAutoTextPlaceholder) {
    return (
      <div
        className={cn(
          "flex h-9 w-9 items-center justify-center overflow-hidden rounded-md border bg-muted",
          className,
        )}
        style={style}
        aria-label={title || host}
        title={title || host}
      />
    );
  }

  const initial = getAutoPlaceholderText(title, url, host);
  const layout = getSiteIconTextLayout(initial);
  return (
    <div
      className={cn(
        "flex h-9 w-9 items-center justify-center overflow-hidden rounded-md border bg-muted text-sm font-medium",
        className,
      )}
      style={style}
      aria-label={title || host}
      title={title || host}
    >
      <span
        className="max-w-[84%] overflow-hidden text-center leading-none whitespace-nowrap"
        style={{
          fontSize: `${Math.max(10, Math.round(iconSize * layout.fontScale))}px`,
          fontWeight: layout.fontWeight,
          letterSpacing: layout.letterSpacing,
        }}
      >
        {initial}
      </span>
    </div>
  );
});

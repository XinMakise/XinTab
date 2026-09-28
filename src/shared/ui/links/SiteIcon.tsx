import React, { useEffect, useMemo, useState } from "react";

import {
  buildAutoSiteIconCandidates,
  clearCachedAutoSiteIconSrc,
  getAutoSiteIconSourcePriority,
  getAutoSiteIconCacheKey,
  getCachedAutoSiteIconSrc,
  getCurrentSiteIconSettings,
  isCacheableAutoSiteIconSrc,
  isUsableAutoSiteIconImage,
  loadSiteIconSettings,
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
import { cn } from "@/shared/lib/cn";
import type { SiteLinkIcon } from "@/shared/types/link";

const DEFAULT_ICON_SIZE = 36;
const AUTO_ICON_LOAD_TIMEOUT_MS = 2500;
const AUTO_ICON_TEXT_PLACEHOLDER_DELAY_MS = 240;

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

function resolveIconSize(style?: React.CSSProperties): number {
  const width = parsePixelValue(style?.width);
  const height = parsePixelValue(style?.height);

  if (width && height) return Math.min(width, height);
  if (width) return width;
  if (height) return height;
  return DEFAULT_ICON_SIZE;
}

function isThirdPartyIconServiceCandidate(src: string): boolean {
  try {
    const parsed = new URL(src);
    return (
      (parsed.hostname === "www.google.com" && parsed.pathname === "/s2/favicons")
      || parsed.hostname === "icons.duckduckgo.com"
      || parsed.hostname === "favicon.im"
      || parsed.hostname === "cdn.simpleicons.org"
    );
  } catch {
    return false;
  }
}

function buildCandidates(url: string, cacheKey: string, useThirdPartyIconServices: boolean): string[] {
  const cached = getCachedAutoSiteIconSrc(cacheKey);
  const candidates = buildAutoSiteIconCandidates(url, { useThirdPartyIconServices });
  if (!cached || (!useThirdPartyIconServices && isThirdPartyIconServiceCandidate(cached))) return candidates;

  const bestCandidatePriority = Math.min(...candidates.map(getAutoSiteIconSourcePriority));
  if (getAutoSiteIconSourcePriority(cached) > bestCandidatePriority) {
    return [...candidates, cached].filter((candidate, index, items) => items.indexOf(candidate) === index);
  }

  return [cached, ...candidates.filter((c) => c !== cached)];
}

function getBestAutoIconCandidate(candidates: string[]): string | undefined {
  return candidates.reduce<string | undefined>((best, candidate) => {
    if (!best) return candidate;

    const bestPriority = getAutoSiteIconSourcePriority(best);
    const candidatePriority = getAutoSiteIconSourcePriority(candidate);
    if (candidatePriority < bestPriority) return candidate;
    return best;
  }, undefined);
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

function preloadAutoIconCandidate(src: string): Promise<string | null> {
  if (typeof window === "undefined" || typeof window.Image === "undefined") {
    return Promise.resolve(null);
  }
  const label = isDevRuntime ? getSourceLabel(src) : "";
  const startTime = isDevRuntime ? performance.now() : 0;

  return new Promise((resolve) => {
    const image = new window.Image();
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      finish(null, "timeout");
    }, AUTO_ICON_LOAD_TIMEOUT_MS);

    const finish = (value: string | null, result?: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      image.onload = null;
      image.onerror = null;
      recordIconDebug({
        label,
        result: result ?? (value ? "ok" : "fail"),
        ms: isDevRuntime ? Math.round(performance.now() - startTime) : 0,
        w: image.naturalWidth ?? 0,
        h: image.naturalHeight ?? 0,
        url: src,
      });
      resolve(value);
    };

    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      if (!isUsableAutoSiteIconImage(image.naturalWidth, image.naturalHeight, src)) {
        finish(null);
        return;
      }

      void (image.decode?.() ?? Promise.resolve())
        .catch(() => undefined)
        .then(() => finish(src));
    };
    image.onerror = () => finish(null);
    image.src = src;
  });
}

async function resolveAutoIconCandidate(candidates: string[]): Promise<string | null> {
  const tiers = [...new Set(candidates.map(getAutoSiteIconSourcePriority))].sort((a, b) => a - b);

  for (const tier of tiers) {
    const tierCandidates = candidates.filter((candidate) => getAutoSiteIconSourcePriority(candidate) === tier);
    const resolved = await new Promise<string | null>((resolve) => {
      let pending = tierCandidates.length;
      if (pending === 0) {
        resolve(null);
        return;
      }

      for (const candidate of tierCandidates) {
        void preloadAutoIconCandidate(candidate).then((src) => {
          if (src) {
            resolve(src);
            return;
          }

          pending -= 1;
          if (pending === 0) {
            resolve(null);
          }
        });
      }
    });

    if (resolved) return resolved;
  }

  return null;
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
  const iconSize = useMemo(() => resolveIconSize(style), [style]);
  const normalizedIcon = useMemo(() => normalizeSiteLinkIcon(icon), [icon]);
  const iconKey = useMemo(() => getSiteIconKey(normalizedIcon), [normalizedIcon]);
  const cacheKey = useMemo(() => getAutoSiteIconCacheKey(url), [url]);
  const [siteIconSettings, setSiteIconSettings] = useState(() => getCurrentSiteIconSettings());

  useEffect(() => {
    void loadSiteIconSettings().then((saved) => {
      setSiteIconSettings(saved);
    });
    return subscribeSiteIconSettings((next) => {
      setSiteIconSettings(next);
    });
  }, []);

  const candidates = useMemo(
    () => buildCandidates(url, cacheKey, siteIconSettings.useThirdPartyIconServices),
    [url, cacheKey, siteIconSettings.useThirdPartyIconServices],
  );
  const bestAutoIconCandidate = useMemo(() => getBestAutoIconCandidate(candidates), [candidates]);
  const directAutoIconSrc = useMemo(
    () => candidates.find(isChromeFaviconCandidate),
    [candidates],
  );
  const [resolvedAutoIconSrc, setResolvedAutoIconSrc] = useState<string | undefined>();
  const [imageIconFailed, setImageIconFailed] = useState(false);
  const [directAutoIconFailed, setDirectAutoIconFailed] = useState(false);
  const [showAutoTextPlaceholder, setShowAutoTextPlaceholder] = useState(false);
  const shouldResolveAutoIcon = !normalizedIcon || (normalizedIcon.type === "image" && imageIconFailed);
  const shouldRenderDirectAutoIcon =
    shouldResolveAutoIcon
    && !!directAutoIconSrc
    && !directAutoIconFailed
    && bestAutoIconCandidate === directAutoIconSrc;

  useEffect(() => {
    setResolvedAutoIconSrc(undefined);
    setImageIconFailed(false);
    setDirectAutoIconFailed(false);
    setShowAutoTextPlaceholder(false);
  }, [iconKey, url, cacheKey]);

  useEffect(() => {
    if (!shouldResolveAutoIcon) {
      setResolvedAutoIconSrc(undefined);
      setShowAutoTextPlaceholder(false);
      return;
    }

    if (shouldRenderDirectAutoIcon) {
      setResolvedAutoIconSrc(undefined);
      setShowAutoTextPlaceholder(false);
      return;
    }

    let cancelled = false;
    const fallbackCandidates = candidates;
    const placeholderTimeoutId =
      fallbackCandidates.length > 0 && !shouldRenderDirectAutoIcon
        ? window.setTimeout(() => {
          if (!cancelled) setShowAutoTextPlaceholder(true);
        }, AUTO_ICON_TEXT_PLACEHOLDER_DELAY_MS)
        : undefined;

    setResolvedAutoIconSrc(undefined);
    setShowAutoTextPlaceholder(
      directAutoIconFailed || (!shouldRenderDirectAutoIcon && fallbackCandidates.length === 0),
    );

    void (async () => {
      const resolvedSrc = await resolveAutoIconCandidate(fallbackCandidates);
      if (cancelled) return;

      if (resolvedSrc) {
        if (isCacheableAutoSiteIconSrc(resolvedSrc)) {
          setCachedAutoSiteIconSrc(cacheKey, resolvedSrc);
        }
        if (placeholderTimeoutId !== undefined) window.clearTimeout(placeholderTimeoutId);
        setShowAutoTextPlaceholder(false);
        setResolvedAutoIconSrc(resolvedSrc);
        return;
      }

      for (const candidate of fallbackCandidates) {
        if (candidate === getCachedAutoSiteIconSrc(cacheKey)) {
          clearCachedAutoSiteIconSrc(cacheKey);
          break;
        }
      }

      if (!cancelled) setShowAutoTextPlaceholder(true);
    })();

    return () => {
      cancelled = true;
      if (placeholderTimeoutId !== undefined) window.clearTimeout(placeholderTimeoutId);
    };
  }, [
    cacheKey,
    candidates,
    directAutoIconFailed,
    directAutoIconSrc,
    shouldRenderDirectAutoIcon,
    shouldResolveAutoIcon,
  ]);

  if (normalizedIcon?.type === "image" && !imageIconFailed) {
    return (
      <img
        src={normalizedIcon.url}
        alt={title ? `${title} 图标` : `${host} 图标`}
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        className={cn("h-9 w-9 rounded-md border bg-card object-cover", className)}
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

  if (resolvedAutoIconSrc) {
    return (
      <img
        src={resolvedAutoIconSrc}
        alt={title ? `${title} 图标` : `${host} 图标`}
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        className={cn("h-9 w-9 rounded-md border bg-card object-cover", className)}
        style={style}
        onError={() => {
          if (resolvedAutoIconSrc === getCachedAutoSiteIconSrc(cacheKey)) {
            clearCachedAutoSiteIconSrc(cacheKey);
          }
          setResolvedAutoIconSrc(undefined);
        }}
      />
    );
  }

  if (shouldRenderDirectAutoIcon) {
    return (
      <img
        src={directAutoIconSrc}
        alt={title ? `${title} 图标` : `${host} 图标`}
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        className={cn("h-9 w-9 rounded-md border bg-card object-cover", className)}
        style={style}
        onLoad={(event) => {
          const image = event.currentTarget;
          if (!isUsableAutoSiteIconImage(image.naturalWidth, image.naturalHeight, directAutoIconSrc)) {
            setDirectAutoIconFailed(true);
            setShowAutoTextPlaceholder(false);
          }
        }}
        onError={() => {
          if (directAutoIconSrc === getCachedAutoSiteIconSrc(cacheKey)) {
            clearCachedAutoSiteIconSrc(cacheKey);
          }
          setDirectAutoIconFailed(true);
          setShowAutoTextPlaceholder(true);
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

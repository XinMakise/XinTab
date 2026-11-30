import { normalizeSiteUrl } from "./siteLinks";
import { getHostVariants, getRegistrableDomain, normalizeComparableHost } from "./siteHost";

const AUTO_SITE_ICON_CACHE_KEY = "xintab:auto-site-icon-cache:v4";
const CURATED_SITE_ICON_CACHE_KEY = "xintab:curated-site-icon-cache:v1";
const MAX_AUTO_SITE_ICON_CACHE_SIZE = 200;
const MAX_CURATED_SITE_ICON_CACHE_SIZE = 500;
const MIN_USABLE_AUTO_ICON_SIZE = 16;

// Chrome's `_favicon` endpoint scales whatever bitmap it has cached into the
// requested size, so the size caps quality instead of improving it. Ask for the
// device-pixel size of the rendered icon so retina screens get a sharp bitmap
// rather than an upscaled 32px one.
const DEFAULT_CHROME_FAVICON_SIZE = 128;
const MIN_CHROME_FAVICON_SIZE = 32;
const MAX_CHROME_FAVICON_SIZE = 256;

/**
 * Icon quality rank, lowest is best. This is the single ordering used for both
 * "which source wins" and "is a newly resolved source worth swapping in".
 *
 * Order rationale (see docs/local research): the only reliably high resolution
 * sources are the site's own vector icon and its touch/PWA PNGs. A site's
 * `favicon.ico` is usually 16-32px, and Chrome's cached favicon is a scaled
 * copy of whatever the site declared, so it beats a bare `.ico` but loses to a
 * real 180/192px asset.
 */
const SITE_ICON_PRIORITY = {
  curated: 10,
  faviconSvg: 20,
  appleTouch: 24,
  android192: 28,
  android512: 32,
  png32: 40,
  chrome: 50,
  ico: 60,
  google: 70,
  duckduckgo: 75,
  faviconIm: 80,
  simpleIcons: 90,
  unknown: 100,
} as const;

const HIGH_RESOLUTION_PRIORITY_THRESHOLD = SITE_ICON_PRIORITY.chrome;

type AutoSiteIconCacheEntry = {
  /** Best icon source resolved so far for this host. */
  src?: string;
  /** Whether the high resolution upgrade probe already ran for this host. */
  probed?: boolean;
};

const autoSiteIconCache = new Map<string, AutoSiteIconCacheEntry>();
const curatedSiteIconCache = new Map<string, string>();
let autoSiteIconCacheHydrated = false;
let curatedSiteIconCacheHydrated = false;

function parseSiteUrl(rawUrl: string): URL | null {
  const normalizedUrl = normalizeSiteUrl(rawUrl);
  if (!normalizedUrl) return null;

  try {
    return new URL(normalizedUrl);
  } catch {
    return null;
  }
}

function isHttpsUrl(rawUrl: string): boolean {
  try {
    return new URL(rawUrl).protocol === "https:";
  } catch {
    return false;
  }
}

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".").map((part) => Number.parseInt(part, 10));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }

  const [first, second] = parts;
  return (
    first === 10 ||
    first === 127 ||
    first === 0 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

function isPrivateIpv6(host: string): boolean {
  const normalized = host.replace(/^\[|\]$/g, "").split("%")[0]?.toLowerCase() ?? "";
  if (!normalized.includes(":")) return false;
  if (normalized === "::" || normalized === "::1") return true;

  const embeddedIpv4 = normalized.match(/(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})$/)?.[1];
  if (embeddedIpv4 && isPrivateIpv4(embeddedIpv4)) return true;

  if (normalized.startsWith("::ffff:")) {
    const mappedParts = normalized.slice("::ffff:".length).split(":");
    if (mappedParts.length === 2) {
      const high = Number.parseInt(mappedParts[0] ?? "", 16);
      const low = Number.parseInt(mappedParts[1] ?? "", 16);
      if (Number.isInteger(high) && Number.isInteger(low)) {
        const mappedIpv4 = [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".");
        if (isPrivateIpv4(mappedIpv4)) return true;
      }
    }
  }

  const firstHextet = Number.parseInt(normalized.split(":")[0] ?? "", 16);
  if (!Number.isFinite(firstHextet)) return false;

  return (
    (firstHextet & 0xfe00) === 0xfc00 ||
    (firstHextet & 0xffc0) === 0xfe80
  );
}

function isPrivateSiteHost(host: string): boolean {
  const normalizedHost = normalizeComparableHost(host).replace(/^\[|\]$/g, "");
  if (!normalizedHost) return true;
  if (
    normalizedHost === "localhost" ||
    normalizedHost.endsWith(".localhost") ||
    normalizedHost.endsWith(".local") ||
    normalizedHost.endsWith(".lan") ||
    normalizedHost.endsWith(".internal")
  ) {
    return true;
  }

  if (normalizedHost.includes(":")) return isPrivateIpv6(normalizedHost);
  if (!normalizedHost.includes(".")) return true;
  if (isPrivateIpv4(normalizedHost)) return true;

  return false;
}

function buildOriginIconCandidates(origin: string): string[] {
  // Ordered high resolution first. `/favicon.svg` is vector and stays sharp at
  // any density; the touch/PWA PNGs are 180-512px; `favicon.ico` is the
  // last-resort 16-32px file almost every site ships.
  const paths = [
    "/favicon.svg",
    "/apple-touch-icon.png",
    "/android-chrome-192x192.png",
    "/android-chrome-512x512.png",
    "/favicon-32x32.png",
    "/favicon.ico",
  ];

  return paths.map((path) => new URL(path, origin).toString());
}

function normalizeBrandSlug(value: string): string {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "");
}

function buildSimpleIconCandidates(hostVariants: string[]): string[] {
  const slugs = new Set<string>();

  for (const host of hostVariants) {
    const labels = host.split(".").filter(Boolean);
    const base = labels.length >= 2 ? labels.at(-2) : labels[0];
    const slug = base ? normalizeBrandSlug(base) : "";
    if (slug && slug.length >= 2) slugs.add(slug);
  }

  return [...slugs].map((slug) => `https://cdn.simpleicons.org/${encodeURIComponent(slug)}`);
}

// Chrome keeps a cache entry per (pageUrl, size). Quantising the requested size
// keeps that cache small while still covering the device-pixel size of the icon
// box, so a retina screen never gets an upscaled 32px bitmap.
const CHROME_FAVICON_SIZE_STEPS = [32, 48, 64, 96, 128, 192, 256] as const;

function normalizeChromeFaviconSize(size?: number): number {
  const requested =
    typeof size === "number" && Number.isFinite(size) ? Math.round(size) : DEFAULT_CHROME_FAVICON_SIZE;
  const clamped = Math.min(
    MAX_CHROME_FAVICON_SIZE,
    Math.max(MIN_CHROME_FAVICON_SIZE, requested),
  );

  return CHROME_FAVICON_SIZE_STEPS.find((step) => step >= clamped) ?? MAX_CHROME_FAVICON_SIZE;
}

function buildChromeFaviconCandidates(pageUrl: string, requestedSize?: number): string[] {
  const runtime = (globalThis as {
    chrome?: { runtime?: { getURL?: (path: string) => string } };
  }).chrome?.runtime;

  if (!runtime?.getURL) return [];
  const getRuntimeUrl = runtime.getURL;
  const size = normalizeChromeFaviconSize(requestedSize);

  try {
    const stablePageUrl = new URL(pageUrl);
    stablePageUrl.search = "";
    stablePageUrl.hash = "";
    const registrableHost = getRegistrableDomain(stablePageUrl.hostname);
    const relevantHosts = [...new Set([
      stablePageUrl.hostname,
      registrableHost,
      ...(registrableHost.includes(".") ? [`www.${registrableHost}`] : []),
    ])];

    const pageUrlVariants = [
      stablePageUrl.toString(),
      stablePageUrl.origin,
      ...relevantHosts.flatMap((host) => {
        const origin = `${stablePageUrl.protocol}//${host}`;
        const variants = [origin];
        if (!host.startsWith("www.") && host.includes(".")) {
          variants.push(`${stablePageUrl.protocol}//www.${host}`);
        }
        return variants;
      }),
    ];

    return pageUrlVariants
      .map((variant) => {
        const url = new URL(getRuntimeUrl("/_favicon/"));
        url.searchParams.set("pageUrl", variant);
        url.searchParams.set("size", String(size));
        return url.toString();
      })
      .filter((candidate, index, items) => items.indexOf(candidate) === index);
  } catch {
    return [];
  }
}

function buildGoogleFaviconCandidates(origin: string, hostVariants: string[]): string[] {
  return [
    `https://www.google.com/s2/favicons?domain_url=${encodeURIComponent(origin)}&sz=128`,
    ...hostVariants.map((host) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`),
  ];
}

function buildDuckDuckGoFaviconCandidates(hostVariants: string[]): string[] {
  return hostVariants.map((host) => `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`);
}

function buildFaviconServiceCandidates(hostVariants: string[]): string[] {
  return hostVariants.map(
    (host) => `https://favicon.im/${encodeURIComponent(host)}?larger=true&throw-error-on-404=true`,
  );
}

function isGoogleFaviconCandidate(parsed: URL): boolean {
  return parsed.hostname === "www.google.com" && parsed.pathname === "/s2/favicons";
}

function isSiteOwnIconCandidate(parsed: URL): boolean {
  return getSiteIconPathPriority(parsed.pathname) !== undefined;
}

function getSiteIconPathPriority(pathname: string): number | undefined {
  if (pathname.endsWith("/favicon.svg")) return SITE_ICON_PRIORITY.faviconSvg;
  if (pathname.includes("apple-touch-icon")) return SITE_ICON_PRIORITY.appleTouch;
  if (pathname.endsWith("/android-chrome-192x192.png")) return SITE_ICON_PRIORITY.android192;
  if (pathname.endsWith("/android-chrome-512x512.png")) return SITE_ICON_PRIORITY.android512;
  if (pathname.endsWith("/favicon-32x32.png")) return SITE_ICON_PRIORITY.png32;
  if (pathname.endsWith("/favicon.ico")) return SITE_ICON_PRIORITY.ico;
  return undefined;
}

/**
 * True when the source is expected to render sharply in a small icon box: the
 * site's vector icon or one of its touch/PWA bitmaps. Used to decide whether an
 * already shown icon is still worth upgrading.
 */
export function isHighResolutionAutoSiteIconSrc(src: string): boolean {
  return getAutoSiteIconSourcePriority(src) < HIGH_RESOLUTION_PRIORITY_THRESHOLD;
}

function isChromeFaviconUrl(parsed: URL): boolean {
  return parsed.protocol === "chrome-extension:" && parsed.pathname === "/_favicon/";
}

/**
 * Picks the subset of candidates worth probing next.
 *
 * Used for two jobs with the same rule: upgrading an icon that is already on
 * screen, and building the fallback ladder when nothing is shown yet. Only
 * sources strictly better than `currentSrc` are returned, Chrome's own endpoint
 * is never probed (it is already rendered directly), and the result is capped
 * because every extra probe is a request — usually a 404 — to the site.
 */
export function selectAutoSiteIconUpgradeCandidates(
  candidates: string[],
  options: { limit?: number; currentSrc?: string; exclude?: readonly string[] } = {},
): string[] {
  const limit = Math.max(0, options.limit ?? 3);
  const threshold = options.currentSrc
    ? getAutoSiteIconSourcePriority(options.currentSrc)
    : Number.POSITIVE_INFINITY;
  const excluded = new Set(options.exclude ?? []);
  if (options.currentSrc) excluded.add(options.currentSrc);

  const selected: string[] = [];
  if (limit === 0) return selected;

  for (const candidate of candidates) {
    if (selected.length >= limit) break;
    if (excluded.has(candidate)) continue;

    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      continue;
    }

    if (isChromeFaviconUrl(parsed)) continue;
    if (getAutoSiteIconSourcePriority(candidate) >= threshold) continue;

    excluded.add(candidate);
    selected.push(candidate);
  }

  return selected;
}

function hydrateCuratedSiteIconCache() {
  if (curatedSiteIconCacheHydrated || typeof window === "undefined") return;
  curatedSiteIconCacheHydrated = true;

  try {
    const raw = window.localStorage.getItem(CURATED_SITE_ICON_CACHE_KEY);
    if (!raw) return;

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;

    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof key === "string" && typeof value === "string" && isHttpsUrl(value)) {
        curatedSiteIconCache.set(key, value);
      }
    }
  } catch {
    curatedSiteIconCache.clear();
  }
}

function persistCuratedSiteIconCache() {
  if (typeof window === "undefined") return;

  try {
    const entries = Array.from(curatedSiteIconCache.entries()).slice(-MAX_CURATED_SITE_ICON_CACHE_SIZE);
    window.localStorage.setItem(
      CURATED_SITE_ICON_CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch {
    // Runtime registration is best-effort; explicit link icons still work.
  }
}

function buildCuratedIconCandidates(hostVariants: string[]): string[] {
  hydrateCuratedSiteIconCache();
  return hostVariants.flatMap((host) => {
    const cacheKey = normalizeComparableHost(host);
    const src = curatedSiteIconCache.get(cacheKey);
    return src ? [src] : [];
  });
}

function hydrateAutoSiteIconCache() {
  if (autoSiteIconCacheHydrated || typeof window === "undefined") return;
  autoSiteIconCacheHydrated = true;

  try {
    const raw = window.localStorage.getItem(AUTO_SITE_ICON_CACHE_KEY);
    if (!raw) return;

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;

    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof key !== "string") continue;

      if (typeof value === "string") {
        autoSiteIconCache.set(key, { src: value, probed: true });
        continue;
      }

      if (!value || typeof value !== "object") continue;

      const entry = value as AutoSiteIconCacheEntry;
      autoSiteIconCache.set(key, {
        src: typeof entry.src === "string" ? entry.src : undefined,
        probed: entry.probed === true,
      });
    }
  } catch {
    autoSiteIconCache.clear();
  }
}

function persistAutoSiteIconCache() {
  if (typeof window === "undefined") return;

  try {
    const entries = Array.from(autoSiteIconCache.entries()).slice(-MAX_AUTO_SITE_ICON_CACHE_SIZE);
    window.localStorage.setItem(
      AUTO_SITE_ICON_CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch {
    // Ignore storage failures; runtime cache still works for this session.
  }
}

export function getAutoSiteIconCacheKey(url: string): string {
  const parsed = parseSiteUrl(url);
  if (!parsed) return url.trim().toLowerCase();
  return normalizeComparableHost(parsed.hostname);
}

export type BuildAutoSiteIconCandidatesOptions = {
  useThirdPartyIconServices?: boolean;
  /**
   * Pixel size requested from Chrome's `_favicon` endpoint. Should be the
   * device-pixel size of the rendered icon (cssSize * devicePixelRatio) so
   * retina screens are not fed an upscaled 32px bitmap.
   */
  chromeFaviconSize?: number;
};

export function buildAutoSiteIconCandidates(
  url: string,
  options: BuildAutoSiteIconCandidatesOptions = {},
): string[] {
  const parsed = parseSiteUrl(url);
  if (!parsed) return [];

  const hostVariants = getHostVariants(parsed.hostname);
  const iconHosts = [...new Set([parsed.hostname, getRegistrableDomain(parsed.hostname)])];
  const candidateOrigins = parsed.protocol === "https:"
    ? iconHosts.map((host) => host === parsed.hostname ? parsed.origin : `https://${host}`)
    : [];
  const originCandidates = candidateOrigins.flatMap((origin) => buildOriginIconCandidates(origin));
  const curatedCandidates = buildCuratedIconCandidates(hostVariants);
  const chromeFaviconCandidates = buildChromeFaviconCandidates(parsed.href, options.chromeFaviconSize);
  const shouldUseThirdPartyServices =
    options.useThirdPartyIconServices === true && !isPrivateSiteHost(parsed.hostname);

  const candidates = shouldUseThirdPartyServices
    ? [
      ...curatedCandidates,
      ...originCandidates,
      ...chromeFaviconCandidates,
      ...buildGoogleFaviconCandidates(parsed.origin, iconHosts),
      ...buildDuckDuckGoFaviconCandidates(iconHosts),
      ...buildFaviconServiceCandidates(iconHosts),
      ...buildSimpleIconCandidates(iconHosts),
    ]
    : [...curatedCandidates, ...originCandidates, ...chromeFaviconCandidates];

  const deduped = candidates.filter((candidate, index) => candidates.indexOf(candidate) === index);

  // Stable sort by quality so callers that probe in order always try the best
  // source first, regardless of which builder produced it.
  return deduped
    .map((candidate, index) => ({ candidate, index, priority: getAutoSiteIconSourcePriority(candidate) }))
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
    .map((entry) => entry.candidate);
}

export function isUsableAutoSiteIconImage(width: number, height: number, src?: string): boolean {
  if (width < MIN_USABLE_AUTO_ICON_SIZE || height < MIN_USABLE_AUTO_ICON_SIZE) return false;

  // Google returns a small generic favicon when no real site icon is available.
  // Treat that result as a miss so the resolver can continue to the next source.
  if (src) {
    try {
      const parsed = new URL(src);
      if (isGoogleFaviconCandidate(parsed)) {
        return width > MIN_USABLE_AUTO_ICON_SIZE && height > MIN_USABLE_AUTO_ICON_SIZE;
      }
    } catch {
      return false;
    }
  }

  return true;
}

export function isSelectableAutoSiteIconCandidate(src: string): boolean {
  try {
    const parsed = new URL(src);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isSelectableResolvedAutoSiteIconImage(src: string, width: number, height: number): boolean {
  if (!isSelectableAutoSiteIconCandidate(src)) return false;
  if (!isUsableAutoSiteIconImage(width, height, src)) return false;

  try {
    const parsed = new URL(src);
    if (parsed.hostname === "www.google.com" && parsed.pathname === "/s2/favicons") {
      return width > MIN_USABLE_AUTO_ICON_SIZE && height > MIN_USABLE_AUTO_ICON_SIZE;
    }
    return true;
  } catch {
    return false;
  }
}

export function getAutoSiteIconCandidateDedupKey(src: string): string {
  try {
    const parsed = new URL(src);
    if (isGoogleFaviconCandidate(parsed)) return "source:google";
    if (parsed.hostname === "icons.duckduckgo.com") return "source:duckduckgo";
    if (parsed.hostname === "favicon.im") return "source:favicon.im";
    if (parsed.hostname === "cdn.simpleicons.org") return "source:simple-icons";
    if (parsed.hostname === "xintab-site-catalog.pages.dev") return "source:curated";
    if (isSiteOwnIconCandidate(parsed)) {
      return "source:site";
    }
    return `host:${normalizeComparableHost(parsed.hostname)}`;
  } catch {
    return src;
  }
}

export function getAutoSiteIconSourceLabel(src: string): string {
  try {
    const parsed = new URL(src);
    if (parsed.protocol === "chrome-extension:" && parsed.pathname === "/_favicon/") return "Chrome";
    if (parsed.hostname === "xintab-site-catalog.pages.dev") return "精选";
    if (isGoogleFaviconCandidate(parsed)) return "Google";
    if (parsed.hostname === "icons.duckduckgo.com") return "DuckDuckGo";
    if (parsed.hostname === "favicon.im") return "Favicon.im";
    if (parsed.hostname === "cdn.simpleicons.org") return "Simple Icons";
    if (isSiteOwnIconCandidate(parsed)) {
      return "网站";
    }
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return "其他";
  }
}

export function registerCuratedSiteIconCandidates(
  items: Array<{ url: string; iconUrl?: string }>,
) {
  hydrateCuratedSiteIconCache();

  let changed = false;
  for (const item of items) {
    if (!item.iconUrl || !isHttpsUrl(item.iconUrl)) continue;

    const cacheKey = getAutoSiteIconCacheKey(item.url);
    if (!cacheKey || isPrivateSiteHost(cacheKey)) continue;
    if (curatedSiteIconCache.get(cacheKey) === item.iconUrl) continue;

    curatedSiteIconCache.set(cacheKey, item.iconUrl);
    changed = true;
  }

  while (curatedSiteIconCache.size > MAX_CURATED_SITE_ICON_CACHE_SIZE) {
    const firstKey = curatedSiteIconCache.keys().next().value;
    if (!firstKey) break;
    curatedSiteIconCache.delete(firstKey);
    changed = true;
  }

  if (changed) persistCuratedSiteIconCache();
}

export function clearCuratedSiteIconCandidates() {
  hydrateCuratedSiteIconCache();
  curatedSiteIconCache.clear();
  persistCuratedSiteIconCache();
}

export function isCacheableAutoSiteIconSrc(src: string): boolean {
  try {
    const parsed = new URL(src);
    if (parsed.protocol === "chrome-extension:" && parsed.pathname === "/_favicon/") return false;
    if (parsed.hostname === "cdn.simpleicons.org") return false;
    if (isGoogleFaviconCandidate(parsed)) return false;
    if (parsed.hostname === "icons.duckduckgo.com") return false;
    return true;
  } catch {
    return false;
  }
}

export function getAutoSiteIconSourcePriority(src: string): number {
  try {
    const parsed = new URL(src);
    if (parsed.hostname === "xintab-site-catalog.pages.dev") return SITE_ICON_PRIORITY.curated;
    if (isSiteOwnIconCandidate(parsed)) {
      return getSiteIconPathPriority(parsed.pathname) ?? SITE_ICON_PRIORITY.unknown;
    }
    if (parsed.protocol === "chrome-extension:" && parsed.pathname === "/_favicon/") {
      return SITE_ICON_PRIORITY.chrome;
    }
    if (isGoogleFaviconCandidate(parsed)) return SITE_ICON_PRIORITY.google;
    if (parsed.hostname === "icons.duckduckgo.com") return SITE_ICON_PRIORITY.duckduckgo;
    if (parsed.hostname === "favicon.im") return SITE_ICON_PRIORITY.faviconIm;
    if (parsed.hostname === "cdn.simpleicons.org") return SITE_ICON_PRIORITY.simpleIcons;
    return SITE_ICON_PRIORITY.unknown;
  } catch {
    return SITE_ICON_PRIORITY.unknown;
  }
}

export function getCachedAutoSiteIconSrc(cacheKey: string): string | undefined {
  hydrateAutoSiteIconCache();
  return autoSiteIconCache.get(cacheKey)?.src;
}

/**
 * True when the high resolution upgrade probe already ran for this host and
 * found nothing better, so the next render can skip the extra requests.
 */
export function isAutoSiteIconUpgradeProbed(cacheKey: string): boolean {
  hydrateAutoSiteIconCache();
  return autoSiteIconCache.get(cacheKey)?.probed === true;
}

function touchAutoSiteIconCacheEntry(
  cacheKey: string,
  next: AutoSiteIconCacheEntry,
): boolean {
  const cached = autoSiteIconCache.get(cacheKey);
  if (cached && cached.src === next.src && cached.probed === next.probed) return false;

  // Re-insert so the insertion order keeps the most recently used entries last.
  autoSiteIconCache.delete(cacheKey);
  autoSiteIconCache.set(cacheKey, next);

  while (autoSiteIconCache.size > MAX_AUTO_SITE_ICON_CACHE_SIZE) {
    const firstKey = autoSiteIconCache.keys().next().value;
    if (!firstKey) break;
    autoSiteIconCache.delete(firstKey);
  }

  return true;
}

export function markAutoSiteIconUpgradeProbed(cacheKey: string) {
  hydrateAutoSiteIconCache();

  const cached = autoSiteIconCache.get(cacheKey);
  if (cached?.probed === true) return;
  if (!cached) {
    touchAutoSiteIconCacheEntry(cacheKey, { probed: true });
    persistAutoSiteIconCache();
    return;
  }

  touchAutoSiteIconCacheEntry(cacheKey, { ...cached, probed: true });
  persistAutoSiteIconCache();
}

export function clearCachedAutoSiteIconSrc(cacheKey?: string) {
  hydrateAutoSiteIconCache();

  if (cacheKey) {
    autoSiteIconCache.delete(cacheKey);
  } else {
    autoSiteIconCache.clear();
  }

  persistAutoSiteIconCache();
}

export function setCachedAutoSiteIconSrc(cacheKey: string, src: string) {
  hydrateAutoSiteIconCache();

  // A high resolution source is the best this host can offer, so the probe is
  // done. A low resolution one keeps `probed: false` until the caller confirms
  // the whole ladder already ran, so a later render may still find better.
  if (!touchAutoSiteIconCacheEntry(cacheKey, { src, probed: isHighResolutionAutoSiteIconSrc(src) })) {
    return;
  }

  persistAutoSiteIconCache();
}

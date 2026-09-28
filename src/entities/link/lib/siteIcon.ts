import { normalizeSiteUrl } from "./siteLinks";
import { getHostVariants, normalizeComparableHost } from "./siteHost";

const AUTO_SITE_ICON_CACHE_KEY = "xintab:auto-site-icon-cache:v3";
const CURATED_SITE_ICON_CACHE_KEY = "xintab:curated-site-icon-cache:v1";
const MAX_AUTO_SITE_ICON_CACHE_SIZE = 200;
const MAX_CURATED_SITE_ICON_CACHE_SIZE = 500;
const MIN_USABLE_AUTO_ICON_SIZE = 16;
const CHROME_FAVICON_SIZE = 256;

const autoSiteIconCache = new Map<string, string>();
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
  const paths = [
    "/apple-touch-icon.png",
    "/apple-touch-icon-180x180.png",
    "/android-chrome-512x512.png",
    "/android-chrome-192x192.png",
    "/favicon.svg",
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

function buildChromeFaviconCandidates(pageUrl: string, hostVariants: string[]): string[] {
  const runtime = (globalThis as {
    chrome?: { runtime?: { getURL?: (path: string) => string } };
  }).chrome?.runtime;

  if (!runtime?.getURL) return [];
  const getRuntimeUrl = runtime.getURL;

  try {
    const stablePageUrl = new URL(pageUrl);
    stablePageUrl.search = "";
    stablePageUrl.hash = "";

    const pageUrlVariants = [
      stablePageUrl.toString(),
      stablePageUrl.origin,
      ...hostVariants.flatMap((host) => {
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
        url.searchParams.set("size", String(CHROME_FAVICON_SIZE));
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

function isChromeFaviconCandidate(parsed: URL): boolean {
  return parsed.protocol === "chrome-extension:" && parsed.pathname === "/_favicon/";
}

function isSiteOwnIconCandidate(parsed: URL): boolean {
  return (
    parsed.pathname.endsWith("/favicon.ico") ||
    parsed.pathname.endsWith("/favicon.svg") ||
    parsed.pathname.includes("apple-touch-icon") ||
    parsed.pathname.includes("android-chrome")
  );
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
      if (typeof key === "string" && typeof value === "string") {
        autoSiteIconCache.set(key, value);
      }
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
};

export function buildAutoSiteIconCandidates(
  url: string,
  options: BuildAutoSiteIconCandidatesOptions = {},
): string[] {
  const parsed = parseSiteUrl(url);
  if (!parsed) return [];

  const protocol = parsed.protocol === "http:" ? "http:" : "https:";
  const hostVariants = getHostVariants(parsed.hostname);
  const candidateOrigins = hostVariants.map((host) =>
    host === parsed.hostname ? parsed.origin : `${protocol}//${host}`,
  );
  const originCandidates = candidateOrigins.flatMap((origin) => buildOriginIconCandidates(origin));
  const curatedCandidates = buildCuratedIconCandidates(hostVariants);
  const chromeFaviconCandidates = buildChromeFaviconCandidates(parsed.href, hostVariants);
  const shouldUseThirdPartyServices =
    options.useThirdPartyIconServices === true && !isPrivateSiteHost(parsed.hostname);

  const candidates = shouldUseThirdPartyServices
    ? [
      ...chromeFaviconCandidates,
      ...buildGoogleFaviconCandidates(parsed.origin, hostVariants),
      ...buildDuckDuckGoFaviconCandidates(hostVariants),
      ...originCandidates,
      ...curatedCandidates,
      ...buildFaviconServiceCandidates(hostVariants),
      ...buildSimpleIconCandidates(hostVariants),
    ]
    : [...chromeFaviconCandidates, ...originCandidates, ...curatedCandidates];

  return candidates.filter((candidate, index) => candidates.indexOf(candidate) === index);
}

export function isUsableAutoSiteIconImage(width: number, height: number, src?: string): boolean {
  if (width < MIN_USABLE_AUTO_ICON_SIZE || height < MIN_USABLE_AUTO_ICON_SIZE) return false;

  // Chrome and Google return a small generic favicon when no real site icon is available.
  // Treat that result as a miss so the resolver can continue to the next source.
  if (src) {
    try {
      const parsed = new URL(src);
      if (isChromeFaviconCandidate(parsed) || isGoogleFaviconCandidate(parsed)) {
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
    if (parsed.protocol === "chrome-extension:" && parsed.pathname === "/_favicon/") return 10;
    if (isGoogleFaviconCandidate(parsed)) return 20;
    if (parsed.hostname === "icons.duckduckgo.com") return 25;
    if (isSiteOwnIconCandidate(parsed)) return 30;
    if (parsed.hostname === "xintab-site-catalog.pages.dev") return 40;
    if (parsed.hostname === "favicon.im") return 70;
    if (parsed.hostname === "cdn.simpleicons.org") return 90;
    return 60;
  } catch {
    return 100;
  }
}

export function getCachedAutoSiteIconSrc(cacheKey: string): string | undefined {
  hydrateAutoSiteIconCache();
  return autoSiteIconCache.get(cacheKey);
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

  const cached = autoSiteIconCache.get(cacheKey);
  if (cached === src) {
    return;
  }

  if (cached) {
    autoSiteIconCache.delete(cacheKey);
  }

  autoSiteIconCache.set(cacheKey, src);

  while (autoSiteIconCache.size > MAX_AUTO_SITE_ICON_CACHE_SIZE) {
    const firstKey = autoSiteIconCache.keys().next().value;
    if (!firstKey) break;
    autoSiteIconCache.delete(firstKey);
  }

  persistAutoSiteIconCache();
}

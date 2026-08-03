import { z } from "zod";

import { registerCuratedSiteIconCandidates } from "@/entities/link";
import type { SiteCandidateCatalog, SiteCandidateLoadResult } from "../types";

export const DEFAULT_SITE_CANDIDATE_CATALOG_URL =
  import.meta.env.VITE_SITE_CANDIDATE_CATALOG_URL ||
  "https://xintab-site-catalog.pages.dev/v1/catalog.zh-CN.json?v=2026.06.1";

const SITE_CANDIDATE_CACHE_KEY = "xintab:site-candidates:catalog-cache:v1";
const TRUSTED_CATALOG_ICON_HOST = "xintab-site-catalog.pages.dev";
const DEFAULT_TIMEOUT_MS = 5000;
const preloadedSiteCandidateIconUrls = new Set<string>();

const siteIconSchema = z.union([
  z.object({
    type: z.literal("preset"),
    name: z.enum([
      "globe",
      "sparkles",
      "code",
      "terminal",
      "book",
      "briefcase",
      "palette",
      "message",
      "shopping",
      "music",
      "video",
      "gamepad",
      "mail",
      "calendar",
      "cloud",
    ]),
    color: z.string().optional(),
  }),
  z.object({
    type: z.literal("text"),
    text: z.string().min(1).max(4),
    color: z.string().optional(),
  }),
  z.object({
    type: z.literal("image"),
    url: z.string().url(),
  }),
]);

const siteCandidateCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  priority: z.number().finite(),
});

const httpSiteUrlSchema = z.string().url().refine((value) => {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
});

const siteCandidateSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  url: httpSiteUrlSchema,
  description: z.string().optional(),
  categoryIds: z.array(z.string().min(1)).min(1),
  tags: z.array(z.string()).default([]),
  aliases: z.array(z.string()).optional(),
  priority: z.number().finite(),
  icon: siteIconSchema.optional(),
  sourceNote: z.string().optional(),
  reviewedAt: z.string().min(1),
});

const siteCandidateCatalogSchema = z.object({
  schemaVersion: z.number().int().positive(),
  catalogVersion: z.string().min(1),
  updatedAt: z.string().min(1),
  locale: z.string().min(1),
  categories: z.array(siteCandidateCategorySchema),
  sites: z.array(siteCandidateSchema),
});

export class SiteCandidateCatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SiteCandidateCatalogError";
  }
}

function sortCatalog(catalog: SiteCandidateCatalog): SiteCandidateCatalog {
  return {
    ...catalog,
    categories: [...catalog.categories].sort((a, b) => a.priority - b.priority),
    sites: [...catalog.sites].sort((a, b) => a.priority - b.priority || a.title.localeCompare(b.title)),
  };
}

export function parseSiteCandidateCatalog(value: unknown): SiteCandidateCatalog {
  try {
    return sortCatalog(siteCandidateCatalogSchema.parse(value));
  } catch {
    throw new SiteCandidateCatalogError("推荐网站数据暂不可用。");
  }
}

function readCachedCatalog(): SiteCandidateCatalog | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(SITE_CANDIDATE_CACHE_KEY);
    if (!raw) return null;
    return parseSiteCandidateCatalog(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeCachedCatalog(catalog: SiteCandidateCatalog) {
  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.setItem(SITE_CANDIDATE_CACHE_KEY, JSON.stringify(catalog));
  } catch {
    // Session cache is best-effort; the picker can still use the live response.
  }
}

function isTrustedCatalogIconUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === TRUSTED_CATALOG_ICON_HOST;
  } catch {
    return false;
  }
}

function preloadSiteCandidateIcons(catalog: SiteCandidateCatalog) {
  if (typeof window === "undefined" || typeof window.Image === "undefined") return;

  for (const site of catalog.sites) {
    if (
      site.icon?.type !== "image" ||
      !isTrustedCatalogIconUrl(site.icon.url) ||
      preloadedSiteCandidateIconUrls.has(site.icon.url)
    ) {
      continue;
    }

    preloadedSiteCandidateIconUrls.add(site.icon.url);
    const image = new window.Image();
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.src = site.icon.url;
  }
}

function registerSiteCandidateIcons(catalog: SiteCandidateCatalog) {
  registerCuratedSiteIconCandidates(
    catalog.sites
      .filter((site) => site.icon?.type === "image" && isTrustedCatalogIconUrl(site.icon.url))
      .map((site) => ({
        url: site.url,
        iconUrl: site.icon?.type === "image" ? site.icon.url : undefined,
      })),
  );
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new SiteCandidateCatalogError("推荐网站数据暂不可用。");
    }

    return await response.json();
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new SiteCandidateCatalogError("推荐网站加载时间过长，请稍后重试。");
    }

    if (error instanceof SiteCandidateCatalogError) {
      throw error;
    }

    throw new SiteCandidateCatalogError("推荐网站加载失败，请检查网络后重试。");
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function loadSiteCandidateCatalog({
  catalogUrl = DEFAULT_SITE_CANDIDATE_CATALOG_URL,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
}: {
  catalogUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
} = {}): Promise<SiteCandidateLoadResult> {
  try {
    const json = await fetchJsonWithTimeout(catalogUrl, timeoutMs, fetchImpl);
    const catalog = parseSiteCandidateCatalog(json);
    registerSiteCandidateIcons(catalog);
    preloadSiteCandidateIcons(catalog);
    writeCachedCatalog(catalog);
    return { catalog, fromCache: false };
  } catch (error) {
    const cached = readCachedCatalog();
    if (cached) {
      registerSiteCandidateIcons(cached);
      preloadSiteCandidateIcons(cached);
      return {
        catalog: cached,
        fromCache: true,
        warning: "当前显示上次加载结果。",
      };
    }

    if (error instanceof SiteCandidateCatalogError) {
      throw error;
    }

    throw new SiteCandidateCatalogError("推荐网站加载失败，请检查网络后重试。");
  }
}

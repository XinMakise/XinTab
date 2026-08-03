import type { SiteCandidate, SiteCandidateCatalog } from "../types";

export const ALL_SITE_CANDIDATE_CATEGORIES = "all";

function normalizeSearchText(value: string): string {
  return value.trim().toLowerCase();
}

export function getSiteCandidateDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\/(www\.)?/, "");
  }
}

function candidateMatchesQuery(candidate: SiteCandidate, query: string): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;

  const domain = getSiteCandidateDomain(candidate.url);
  const fields = [
    candidate.title,
    domain,
    candidate.description ?? "",
    ...candidate.tags,
    ...(candidate.aliases ?? []),
  ];

  return fields.some((field) => normalizeSearchText(field).includes(normalizedQuery));
}

export function searchSiteCandidates({
  catalog,
  query,
  categoryId = ALL_SITE_CANDIDATE_CATEGORIES,
}: {
  catalog: SiteCandidateCatalog;
  query: string;
  categoryId?: string;
}): SiteCandidate[] {
  return catalog.sites.filter((candidate) => {
    const matchesCategory =
      categoryId === ALL_SITE_CANDIDATE_CATEGORIES || candidate.categoryIds.includes(categoryId);

    return matchesCategory && candidateMatchesQuery(candidate, query);
  });
}

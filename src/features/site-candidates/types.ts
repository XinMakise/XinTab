import type { SiteLinkIcon } from "@/shared/types/link";

export type SiteCandidateCategory = {
  id: string;
  name: string;
  description?: string;
  priority: number;
};

export type SiteCandidate = {
  id: string;
  title: string;
  url: string;
  description?: string;
  categoryIds: string[];
  tags: string[];
  aliases?: string[];
  priority: number;
  icon?: SiteLinkIcon;
  sourceNote?: string;
  reviewedAt: string;
};

export type SiteCandidateCatalog = {
  schemaVersion: number;
  catalogVersion: string;
  updatedAt: string;
  locale: string;
  categories: SiteCandidateCategory[];
  sites: SiteCandidate[];
};

export type SiteCandidateLoadResult = {
  catalog: SiteCandidateCatalog;
  fromCache: boolean;
  warning?: string;
};

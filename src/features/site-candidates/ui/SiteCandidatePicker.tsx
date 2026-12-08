import { useMemo, useState } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select";
import { isSameSiteUrl, normalizeSiteLinkIcon } from "@/entities/link";
import { LinkGridSkeleton } from "@/shared/ui/skeletons";
import type { SiteLink } from "@/shared/types/link";

import {
  ALL_SITE_CANDIDATE_CATEGORIES,
  searchSiteCandidates,
} from "../lib/searchSiteCandidates";
import { useSiteCandidates } from "../model/useSiteCandidates";
import type { SiteCandidate } from "../types";
import { SiteCandidateCard } from "./SiteCandidateCard";

function candidateToLink(candidate: SiteCandidate): SiteLink {
  return {
    id: crypto.randomUUID(),
    title: candidate.title,
    url: candidate.url,
    icon: normalizeSiteLinkIcon(candidate.icon),
  };
}

export function SiteCandidatePicker({
  enabled,
  catalogUrl,
  existingLinks,
  canAdd,
  onAdd,
  onManualInput,
}: {
  enabled: boolean;
  catalogUrl?: string;
  existingLinks: SiteLink[];
  canAdd: boolean;
  onAdd: (link: SiteLink) => void;
  onManualInput: () => void;
}) {
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState(ALL_SITE_CANDIDATE_CATEGORIES);
  const { catalog, status, errorMessage, fromCache, reload } = useSiteCandidates({
    enabled,
    catalogUrl,
  });

  const isExistingSite = useMemo(
    () => (candidateUrl: string) =>
      existingLinks.some((link) => isSameSiteUrl(link.url, candidateUrl)),
    [existingLinks],
  );

  const filteredSites = useMemo(() => {
    if (!catalog) return [];
    return searchSiteCandidates({ catalog, query, categoryId });
  }, [catalog, categoryId, query]);

  if (status === "loading" || status === "idle") {
    return (
      <div role="status" aria-label="正在加载推荐网站">
        <LinkGridSkeleton count={6} />
      </div>
    );
  }

  if (status === "error" || !catalog) {
    return (
      <div role="alert" className="space-y-3 rounded-md border border-dashed p-5">
        <div className="space-y-1">
          <p className="text-sm font-medium">推荐网站加载失败</p>
          <p className="text-sm text-muted-foreground">
            {errorMessage || "请检查网络后重试。你仍然可以手动输入网址添加。"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void reload()}>
            重试
          </Button>
          <Button size="sm" variant="secondary" onClick={onManualInput}>
            手动输入
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {fromCache || errorMessage ? (
        <div className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
          {errorMessage || "当前显示上次加载结果。"}
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-[1fr_180px]">
        <div className="space-y-2">
          <Label htmlFor="site-candidate-search">搜索推荐网站</Label>
          <Input
            id="site-candidate-search"
            placeholder="搜索名称、域名或标签"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label>分类</Label>
          <Select value={categoryId} onValueChange={setCategoryId}>
            <SelectTrigger>
              <SelectValue placeholder="全部分类" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_SITE_CANDIDATE_CATEGORIES}>全部分类</SelectItem>
              {catalog.categories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {filteredSites.length > 0 ? (
        <div className="grid max-h-[46vh] gap-2 overflow-y-auto pr-1 md:grid-cols-2">
          {filteredSites.map((candidate) => (
            <SiteCandidateCard
              key={candidate.id}
              candidate={candidate}
              added={isExistingSite(candidate.url)}
              canAdd={canAdd}
              onAdd={(item) => onAdd(candidateToLink(item))}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-md border border-dashed p-5 text-sm text-muted-foreground">
          暂无匹配网站，请尝试其他关键词。
        </div>
      )}
    </div>
  );
}

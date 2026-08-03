import { Check } from "lucide-react";

import { Button } from "@/shared/ui/primitives/button";
import { Card } from "@/shared/ui/primitives/card";
import { SiteIcon } from "@/shared/ui/links/SiteIcon";
import { cn } from "@/shared/lib/cn";

import { getSiteCandidateDomain } from "../lib/searchSiteCandidates";
import type { SiteCandidate } from "../types";

export function SiteCandidateCard({
  candidate,
  added,
  canAdd,
  onAdd,
}: {
  candidate: SiteCandidate;
  added: boolean;
  canAdd: boolean;
  onAdd: (candidate: SiteCandidate) => void;
}) {
  const domain = getSiteCandidateDomain(candidate.url);

  return (
    <Card className="flex min-h-[104px] items-start gap-3 p-3">
      <SiteIcon
        url={candidate.url}
        title={candidate.title}
        icon={candidate.icon}
        className="mt-0.5 shrink-0"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{candidate.title}</div>
            <div className="truncate text-xs text-muted-foreground">{domain}</div>
          </div>
          <Button
            size="sm"
            variant={added ? "secondary" : "default"}
            className={cn("h-8 shrink-0 px-2.5", added && "text-muted-foreground")}
            disabled={added || !canAdd}
            onClick={() => onAdd(candidate)}
          >
            {added ? (
              <>
                <Check className="h-3.5 w-3.5" />
                已添加
              </>
            ) : canAdd ? (
              "添加"
            ) : (
              "选择分类"
            )}
          </Button>
        </div>
        {candidate.description ? (
          <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
            {candidate.description}
          </p>
        ) : null}
        {candidate.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1 pt-1">
            {candidate.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="rounded-sm bg-muted px-1.5 py-0.5 text-[11px] leading-none text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

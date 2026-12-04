import { useCallback, useEffect, useState } from "react";

import {
  DEFAULT_SITE_CANDIDATE_CATALOG_URL,
  loadSiteCandidateCatalog,
  SiteCandidateCatalogError,
} from "../lib/siteCandidateApi";
import type { SiteCandidateCatalog } from "../types";

export type SiteCandidateStatus = "idle" | "loading" | "success" | "error";

export function useSiteCandidates({
  enabled,
  catalogUrl = DEFAULT_SITE_CANDIDATE_CATALOG_URL,
}: {
  enabled: boolean;
  catalogUrl?: string;
}) {
  const [catalog, setCatalog] = useState<SiteCandidateCatalog | null>(null);
  const [status, setStatus] = useState<SiteCandidateStatus>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [fromCache, setFromCache] = useState(false);

  const load = useCallback(async () => {
    setStatus((prev) => (prev === "success" && catalog ? "success" : "loading"));
    setErrorMessage("");

    try {
      const result = await loadSiteCandidateCatalog({ catalogUrl });
      setCatalog(result.catalog);
      setFromCache(result.fromCache);
      setErrorMessage(result.warning ?? "");
      setStatus("success");
    } catch (error) {
      setFromCache(false);
      setStatus("error");
      setErrorMessage(
        error instanceof SiteCandidateCatalogError
          ? error.message
          : "推荐网站加载失败，请检查网络后重试。",
      );
    }
  }, [catalog, catalogUrl]);

  useEffect(() => {
    if (!enabled || status !== "idle") return;
    void load();
  }, [enabled, load, status]);

  return {
    catalog,
    status,
    errorMessage,
    fromCache,
    reload: load,
  };
}

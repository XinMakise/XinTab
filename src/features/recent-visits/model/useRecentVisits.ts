import { useCallback, useEffect, useRef, useState } from "react";

import { hasChromeHistory } from "@/shared/browser/chrome";
import { getRecentVisitItems } from "@/features/recent-visits";
import type { RecentVisitItem } from "@/shared/types/recent-visit";

type Options = {
  enabled: boolean;
  count: number;
};

export const useRecentVisits = ({ enabled, count }: Options) => {
  const historyAvailable = hasChromeHistory();
  const [recentVisits, setRecentVisits] = useState<RecentVisitItem[]>([]);
  const requestSeqRef = useRef(0);

  const loadRecentVisits = useCallback(async () => {
    if (!historyAvailable) {
      setRecentVisits([]);
      return;
    }

    const seq = ++requestSeqRef.current;
    try {
      const items = await getRecentVisitItems(count);
      if (seq !== requestSeqRef.current) return;
      setRecentVisits(items);
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      console.warn("Failed to load recent visits", error);
      setRecentVisits([]);
    }
  }, [count, historyAvailable]);

  useEffect(() => {
    if (!historyAvailable || !enabled) {
      requestSeqRef.current += 1;
      setRecentVisits([]);
      return;
    }

    void loadRecentVisits();
  }, [enabled, historyAvailable, loadRecentVisits]);

  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!historyAvailable || !enabled) return;

    const refresh = () => {
      void loadRecentVisits();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [enabled, historyAvailable, loadRecentVisits]);

  return { recentVisits, historyAvailable };
};



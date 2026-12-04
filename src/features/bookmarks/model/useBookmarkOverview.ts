import { useCallback, useEffect, useRef, useState } from "react";

import { getBookmarkOverview } from "@/features/bookmarks/lib/bookmarks";
import { hasChromeBookmarks } from "@/shared/browser/chrome";
import type { Category } from "@/shared/types/category";

export function useBookmarkOverview(enabled: boolean) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const requestSeqRef = useRef(0);
  const chromeAvailable = hasChromeBookmarks();

  const refresh = useCallback(() => {
    if (!chromeAvailable) {
      setCategories([]);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoading(true);
    return getBookmarkOverview({ includeEmpty: true })
      .then(({ categories: nextCategories }) => {
        if (seq !== requestSeqRef.current) return;
        setCategories(nextCategories);
      })
      .catch(() => {
        if (seq !== requestSeqRef.current) return;
        setCategories([]);
      })
      .finally(() => {
        if (seq !== requestSeqRef.current) return;
        setLoading(false);
      });
  }, [chromeAvailable]);

  useEffect(() => {
    if (!enabled || !chromeAvailable) return;
    void refresh();
  }, [enabled, chromeAvailable, refresh]);

  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
    };
  }, []);

  return { categories, loading, refresh, chromeAvailable };
}


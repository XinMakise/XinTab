import { useEffect, useState } from "react";

import {
  defaultAppearance,
  hydrateAppearance,
  subscribeAppearanceLayoutEnvironment,
  subscribeAppearance,
  type AppearanceSettings,
} from "../lib/appearance";

export function useAppearance() {
  const [appearance, setAppearance] = useState<AppearanceSettings>(defaultAppearance);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    hydrateAppearance().then((snapshot) => {
      if (!cancelled) {
        setAppearance(snapshot.settings);
        setIsReady(true);
      }
    }).catch(() => {
      if (!cancelled) {
        setIsReady(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeAppearance((next) => {
      setAppearance(next);
    });
    return unsubscribe;
  }, []);

  useEffect(() => subscribeAppearanceLayoutEnvironment(), []);

  return { appearance, isReady };
}

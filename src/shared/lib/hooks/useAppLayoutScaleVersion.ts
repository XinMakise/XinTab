import { useEffect, useState } from "react";

import { subscribeAppLayoutScaleChange } from "@/shared/lib/appScale";

export function useAppLayoutScaleVersion(): number {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    return subscribeAppLayoutScaleChange(() => {
      setVersion((current) => current + 1);
    });
  }, []);

  return version;
}

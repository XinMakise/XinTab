import { useEffect } from "react";

import { AppProviders } from "@/app/providers/AppProviders";
import { AppRouter } from "@/app/router";
import { useAppearance } from "@/features/appearance";

const App = () => {
  const { isReady } = useAppearance();

  useEffect(() => {
    if (!isReady) return;

    const root = document.getElementById("root");
    root?.classList.add("app-ready");

    // 动态导入：更新检查要用 zod 校验 GitHub 响应，不该把 zod 拖进首屏主包。
    // 外观就绪后再触发，首屏渲染优先；检查自带 24 小时缓存不会重复请求。
    void import("@/features/update").then(({ checkForUpdate }) => checkForUpdate());
  }, [isReady]);

  return (
    <AppProviders>
      <AppRouter />
    </AppProviders>
  );
};

export default App;

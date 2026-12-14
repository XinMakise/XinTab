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

    // 更新检查只在用户于设置面板点击「立即检查更新」时发起：
    // GitHub 未认证 API 只有 60 次/小时/IP，而新标签页打开频率极高，
    // 任何形式的自动检查都会把配额打满，且用户对此毫无感知。
  }, [isReady]);

  return (
    <AppProviders>
      <AppRouter />
    </AppProviders>
  );
};

export default App;

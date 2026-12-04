import type { ReactNode } from "react";

import { TopNav } from "./TopNav";

/**
 * 页面骨架：顶栏 + 居中内容列。
 *
 * 新标签页是全屏入口页，内容列的留白随视口分级放大（窄屏 16px → 宽屏 32px），
 * 避免大屏上内容贴边，也避免窄屏上两侧被过度压缩。
 */
export function AppShell({
  title,
  description,
  children,
  hideHeader,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  hideHeader?: boolean;
}) {
  return (
    <div className="min-h-screen bg-transparent">
      <TopNav />
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {!hideHeader ? (
          <header className="mb-6">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {description ? (
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </header>
        ) : null}
        {children}
      </main>
    </div>
  );
}

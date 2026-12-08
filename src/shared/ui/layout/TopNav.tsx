import { Bookmark, Home, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { Button } from "@/shared/ui/primitives/button";
import {
  getCurrentAppearance,
  setCurrentAppearance,
  subscribeAppearance,
} from "@/features/appearance";
import { cn } from "@/shared/lib/cn";
import { toast } from "@/shared/ui/primitives/use-toast";

const items = [
  { to: "/", label: "主页", icon: Home },
  { to: "/bookmarks", label: "收藏", icon: Bookmark },
];

/**
 * 顶部导航。
 *
 * 新标签页的主角是搜索与链接，导航只是低频入口：因此不做通栏实心底栏，
 * 改成居中的胶囊分段控件 + 右侧独立主题开关，把纵向空间还给内容。
 */
export function TopNav() {
  const location = useLocation();
  const [mode, setMode] = useState(() => getCurrentAppearance().themeMode);

  useEffect(() => {
    return subscribeAppearance((next) => setMode(next.themeMode));
  }, []);

  const toggleMode = () => {
    const cur = getCurrentAppearance();
    const nextMode = cur.themeMode === "dark" ? "light" : "dark";
    void setCurrentAppearance({ ...cur, themeMode: nextMode }, { persist: true }).catch((error) => {
      toast({
        title: "主题设置保存失败",
        description: error instanceof Error ? error.message : "浏览器存储不可用",
        variant: "destructive",
      });
    });
  };

  return (
    <header className="sticky top-0 z-10 w-full">
      <div className="relative mx-auto flex h-14 w-full max-w-6xl items-center justify-center px-4 sm:px-6 lg:px-8">
        <nav
          aria-label="主导航"
          className="flex items-center gap-1 rounded-full border bg-topnav p-1 shadow-sm"
        >
          {items.map((it) => {
            const active = location.pathname === it.to;
            const Icon = it.icon;
            return (
              <Button
                key={it.to}
                asChild
                variant="ghost"
                className={cn(
                  "gap-2 rounded-full transition-colors duration-base",
                  active && "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:text-primary-foreground",
                )}
              >
                <Link to={it.to} aria-current={active ? "page" : undefined}>
                  <Icon className="h-4 w-4" />
                  <span>{it.label}</span>
                </Link>
              </Button>
            );
          })}
        </nav>

        <Button
          variant="ghost"
          size="icon"
          className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full sm:right-6 lg:right-8"
          aria-label={mode === "dark" ? "切换到日间模式" : "切换到夜间模式"}
          onClick={toggleMode}
        >
          {mode === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </div>
    </header>
  );
}

import { Bookmark, Home, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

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

/** 滚轮累积到该值才切换，避免触控板轻微滑动就翻页。 */
const WHEEL_SWITCH_THRESHOLD = 24;
/** 切换后的冷却时间，防止一次长滚动连续翻过多个页签。 */
const WHEEL_SWITCH_COOLDOWN_MS = 280;
/** 两段滚动间隔超过该值就重新累积，慢速滚动不会误触发。 */
const WHEEL_IDLE_RESET_MS = 200;

/**
 * 顶部导航。
 *
 * 新标签页的主角是搜索与链接，导航只是低频入口：因此不做通栏实心底栏，
 * 改成居中的胶囊分段控件 + 右侧独立主题开关，把纵向空间还给内容。
 *
 * 胶囊上支持鼠标滚轮切换页签：只切相邻一页，且带累积阈值与冷却，
 * 触控板的惯性滚动不会被误判成一串翻页。
 */
export function TopNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);
  // 累积值与冷却时间要跨路由切换保留，否则刚切完一页就会立刻被惯性滚动切回去。
  const wheelRef = useRef({
    accumulator: 0,
    lastSwitchAt: Number.NEGATIVE_INFINITY,
    lastEventAt: 0,
  });
  const [mode, setMode] = useState(() => getCurrentAppearance().themeMode);

  useEffect(() => {
    return subscribeAppearance((next) => setMode(next.themeMode));
  }, []);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    const activeIndex = items.findIndex((item) => item.to === location.pathname);
    // 只有停在顶栏的页签上才有"相邻页"可切；其它页面保持原生滚动。
    if (activeIndex < 0) return;

    const onWheel = (event: WheelEvent) => {
      // 竖向滚动优先；横向手势（触控板左右滑）同样可以切换。
      const delta =
        Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (!delta) return;

      const state = wheelRef.current;
      const now = performance.now();
      if (now - state.lastEventAt > WHEEL_IDLE_RESET_MS) state.accumulator = 0;
      state.lastEventAt = now;

      if (now - state.lastSwitchAt < WHEEL_SWITCH_COOLDOWN_MS) {
        state.accumulator = 0;
        return;
      }

      state.accumulator += delta;
      if (Math.abs(state.accumulator) < WHEEL_SWITCH_THRESHOLD) return;

      const nextItem = items[activeIndex + (state.accumulator > 0 ? 1 : -1)];
      state.accumulator = 0;
      if (!nextItem) return;

      // 滚动被用来切换页签时不再滚动页面。
      event.preventDefault();
      state.lastSwitchAt = now;
      navigate(nextItem.to);
    };

    nav.addEventListener("wheel", onWheel, { passive: false });
    return () => nav.removeEventListener("wheel", onWheel);
  }, [location.pathname, navigate]);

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
          ref={navRef}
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
                  "gap-2 rounded-full font-bold transition-colors duration-base",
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

        <div className="absolute right-4 top-1/2 flex -translate-y-1/2 items-center rounded-full border bg-topnav p-1 shadow-sm sm:right-6 lg:right-8">
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full"
            aria-label={mode === "dark" ? "切换到日间模式" : "切换到夜间模式"}
            onClick={toggleMode}
          >
            {mode === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </header>
  );
}

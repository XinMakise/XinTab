import { lazy, Suspense, useMemo, useState } from "react";
import {
  DatabaseBackup,
  History,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Palette,
  Search,
  type LucideIcon,
} from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/ui/primitives/sheet";
import { ListRowSkeleton } from "@/shared/ui/skeletons";
import { cn } from "@/shared/lib/cn";

import type { SettingsSheetModel } from "../model/types";
import { LayoutSettingsPanel } from "./LayoutSettingsPanel";
import {
  RecentVisitsSettingsPanel,
  SearchSettingsPanel,
  SiteIconSettingsPanel,
} from "./SearchSettingsPanel";

const AppearancePanel = lazy(() =>
  import("@/features/appearance/ui/AppearancePanel").then(({ AppearancePanel: panel }) => ({
    default: panel,
  })),
);
const DataManagePanel = lazy(() =>
  import("@/features/backup/ui/DataManagePanel").then(({ DataManagePanel: panel }) => ({
    default: panel,
  })),
);
// 更新面板只在切到「关于与更新」时才需要，不进首屏主包。
const UpdatePanel = lazy(() =>
  import("@/features/update/ui/UpdatePanel").then(({ UpdatePanel: panel }) => ({
    default: panel,
  })),
);

type SectionId =
  | "appearance"
  | "layout"
  | "search"
  | "recent-visits"
  | "site-icon"
  | "data"
  | "about";

type SectionDef = {
  id: SectionId;
  label: string;
  icon: LucideIcon;
  /** 仅主页可用：书签页没有搜索、最近访问与数据备份。 */
  manualOnly?: boolean;
};

/**
 * 设置分组。
 *
 * 此前是六个手风琴平铺，且分组边界串味（"布局"里放卡片密度、"搜索"里放站点图标）。
 * 现在按"用户想改什么"重排：外观 / 布局 / 搜索 / 最近访问 / 站点图标 / 数据与备份，
 * 每个分组只回答一个问题。
 */
const SECTIONS: SectionDef[] = [
  { id: "appearance", label: "外观", icon: Palette },
  { id: "layout", label: "布局", icon: LayoutGrid },
  { id: "search", label: "搜索", icon: Search, manualOnly: true },
  { id: "recent-visits", label: "最近访问", icon: History, manualOnly: true },
  { id: "site-icon", label: "站点图标", icon: ImageIcon, manualOnly: true },
  { id: "data", label: "数据与备份", icon: DatabaseBackup, manualOnly: true },
  { id: "about", label: "关于与更新", icon: Info },
];

export function SettingsSheet({
  model,
  trigger,
  open,
  onOpenChange,
}: {
  model: SettingsSheetModel;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const manualModel = model.kind === "manual" ? model : null;
  const bookmarksModel = model.kind === "bookmarks" ? model : null;

  const sections = useMemo(
    () => SECTIONS.filter((section) => !section.manualOnly || model.kind === "manual"),
    [model.kind],
  );

  const [activeSection, setActiveSection] = useState<SectionId>("appearance");
  // 切换页面模型时（如从主页跳到收藏页）当前分组可能不存在，回落到第一项。
  const currentSection = sections.some((section) => section.id === activeSection)
    ? activeSection
    : sections[0].id;

  const renderSection = () => {
    switch (currentSection) {
      case "appearance":
        return (
          <Suspense fallback={<ListRowSkeleton count={6} />}>
            <AppearancePanel />
          </Suspense>
        );
      case "layout":
        if (manualModel) {
          return (
            <LayoutSettingsPanel
              layout={manualModel.layout.categoryLayout}
              onLayoutChange={manualModel.layout.onCategoryLayoutChange}
              maxVisibleRows={manualModel.layout.maxVisibleRows}
              onMaxVisibleRowsChange={manualModel.layout.onMaxVisibleRowsChange}
              columnsPerRow={manualModel.layout.columnsPerRow}
              onColumnsPerRowChange={manualModel.layout.onColumnsPerRowChange}
            />
          );
        }
        if (bookmarksModel) {
          return (
            <LayoutSettingsPanel
              layout={bookmarksModel.layout.bookmarksLayout}
              onLayoutChange={bookmarksModel.layout.onBookmarksLayoutChange}
              maxVisibleRows={bookmarksModel.layout.maxVisibleRows}
              onMaxVisibleRowsChange={bookmarksModel.layout.onMaxVisibleRowsChange}
              columnsPerRow={bookmarksModel.layout.columnsPerRow}
              onColumnsPerRowChange={bookmarksModel.layout.onColumnsPerRowChange}
            />
          );
        }
        return null;
      case "search":
        return <SearchSettingsPanel />;
      case "recent-visits":
        return manualModel ? (
          <RecentVisitsSettingsPanel
            showRecentVisits={manualModel.recentVisits.showRecentVisits}
            onShowRecentVisitsChange={manualModel.recentVisits.onShowRecentVisitsChange}
            recentVisitsRows={manualModel.recentVisits.recentVisitsRows}
            onRecentVisitsRowsChange={manualModel.recentVisits.onRecentVisitsRowsChange}
            recentVisitsCardSize={manualModel.recentVisits.recentVisitsCardSize}
            onRecentVisitsCardSizeChange={manualModel.recentVisits.onRecentVisitsCardSizeChange}
          />
        ) : null;
      case "site-icon":
        return <SiteIconSettingsPanel />;
      case "data":
        return manualModel ? (
          <Suspense fallback={<ListRowSkeleton count={4} />}>
            <DataManagePanel
              state={manualModel.dataManagement.state}
              onImport={manualModel.dataManagement.onImport}
            />
          </Suspense>
        ) : null;
      case "about":
        // 书签页没有数据分组，所以不提供"更新前先备份"的跳转。
        return (
          <Suspense fallback={<ListRowSkeleton count={4} />}>
            <UpdatePanel
              onOpenBackup={manualModel ? () => setActiveSection("data") : undefined}
            />
          </Suspense>
        );
      default:
        return null;
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {trigger ? <SheetTrigger asChild>{trigger}</SheetTrigger> : null}
      <SheetContent
        side="left"
        className="flex w-[min(100vw,720px)] flex-col gap-0 p-0 sm:max-w-[720px]"
      >
        <SheetHeader className="shrink-0 space-y-0 border-b px-6 py-4 text-left">
          <SheetTitle>设置</SheetTitle>
          <SheetDescription className="sr-only">
            应用设置和配置选项
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav
            aria-label="设置分组"
            className={cn(
              "flex shrink-0 gap-1 overflow-x-auto border-b p-3 scrollbar-transparent",
              "sm:w-44 sm:flex-col sm:overflow-y-auto sm:border-b-0 sm:border-r",
            )}
          >
            {sections.map((section) => {
              const Icon = section.icon;
              const isActive = section.id === currentSection;
              return (
                <button
                  key={section.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setActiveSection(section.id)}
                  className={cn(
                    "flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium",
                    "transition-colors duration-fast",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    // 选中态用主题主色做底，比 bg-muted 在暗色预设下更容易分辨。
                    isActive
                      ? "bg-primary/15 font-semibold text-foreground"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">{section.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-6 py-5 scrollbar-transparent">
            {renderSection()}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

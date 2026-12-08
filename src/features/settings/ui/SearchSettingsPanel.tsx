import { useEffect, useState } from "react";

import { Label } from "@/shared/ui/primitives/label";
import { Slider } from "@/shared/ui/primitives/slider";
import { Switch } from "@/shared/ui/primitives/switch";
import { toast } from "@/shared/ui/primitives/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select";
import { SURFACE_MATERIAL_OPTIONS } from "@/shared/lib/surfaceMaterial";
import {
  applySearchSettings,
  getCurrentSearchSettings,
  hideSearchSuggestionsOpacityPreview,
  loadSearchSettings,
  normalizeSearchSuggestionsOpacity,
  persistSearchSettings,
  SEARCH_SUGGESTIONS_OPACITY_DEFAULT,
  SEARCH_SUGGESTIONS_OPACITY_MAX,
  SEARCH_SUGGESTIONS_OPACITY_MIN,
  showSearchSuggestionsOpacityPreview,
  subscribeSearchSettings,
} from "@/features/search";
import {
  applySiteIconSettings,
  getCurrentSiteIconSettings,
  loadSiteIconSettings,
  persistSiteIconSettings,
  subscribeSiteIconSettings,
  type SiteIconSettings,
} from "@/entities/link";
import {
  getRecentVisitsVisibleCount,
  normalizeRecentVisitsCardSize,
  normalizeRecentVisitsRows,
  RECENT_VISITS_CARD_SIZE_DEFAULT,
  RECENT_VISITS_CARD_SIZE_MAX,
  RECENT_VISITS_CARD_SIZE_MIN,
  RECENT_VISITS_ROWS_DEFAULT,
  RECENT_VISITS_ROWS_MAX,
  RECENT_VISITS_ROWS_MIN,
  useRecentVisitsContentWidth,
} from "@/features/recent-visits";
import { getRuntimeRecentVisitsCardScale } from "@/shared/lib/appScale";
import type { SearchSettings } from "@/shared/types/search";

function SurfaceMaterialSelectField({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: SearchSettings["suggestionsMaterial"];
  onValueChange: (value: SearchSettings["suggestionsMaterial"]) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Select value={value} onValueChange={(next) => onValueChange(next as SearchSettings["suggestionsMaterial"])}>
        <SelectTrigger>
          <SelectValue placeholder="选择材质" />
        </SelectTrigger>
        <SelectContent>
          {SURFACE_MATERIAL_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-md border bg-muted/20 p-3">
      <div className="space-y-1">
        <div className="text-sm font-medium">{title}</div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

/** 搜索栏与搜索建议的持久化读写；三个面板按需各自订阅，互不干扰。 */
function useSearchSettingsState() {
  const [searchSettings, setSearchSettings] = useState<SearchSettings>(() => getCurrentSearchSettings());

  useEffect(() => {
    void loadSearchSettings()
      .then((saved) => {
        setSearchSettings(saved);
      })
      .catch((error) => {
        console.warn("Failed to load search settings", error);
      });
  }, []);

  useEffect(() => {
    return subscribeSearchSettings((next) => {
      setSearchSettings(next);
    });
  }, []);

  const previewSearchSettings = (next: SearchSettings) => {
    const normalized = applySearchSettings(next);
    setSearchSettings(normalized);
    return normalized;
  };

  const saveSearchSettings = async (next: SearchSettings) => {
    const normalized = previewSearchSettings(next);
    try {
      await persistSearchSettings(normalized);
    } catch (error) {
      console.warn("Failed to save search settings", error);
      toast({
        title: "搜索设置保存失败",
        description: error instanceof Error ? error.message : "浏览器存储不可用",
        variant: "destructive",
      });
    }
  };

  return { searchSettings, previewSearchSettings, saveSearchSettings };
}

/** 搜索栏与搜索建议。 */
export function SearchSettingsPanel() {
  const { searchSettings, previewSearchSettings, saveSearchSettings } = useSearchSettingsState();

  return (
    <SettingsSection
      title="搜索"
      description="控制主页搜索栏和建议面板的显示方式。"
    >
      <div className="flex items-center justify-between py-1">
        <div className="space-y-0.5">
          <Label>显示搜索栏</Label>
          <p className="text-xs text-muted-foreground">在主页顶部显示搜索栏</p>
        </div>
        <Switch
          checked={searchSettings.showSearchBar}
          onCheckedChange={(checked) =>
            saveSearchSettings({ ...searchSettings, showSearchBar: checked })
          }
        />
      </div>

      <div className="flex items-center justify-between py-1">
        <div className="space-y-0.5">
          <Label>开启搜索建议</Label>
          <p className="text-xs text-muted-foreground">显示历史记录和 Chrome 收藏建议</p>
        </div>
        <Switch
          checked={searchSettings.showSearchSuggestions}
          onCheckedChange={(checked) => {
            if (!checked) hideSearchSuggestionsOpacityPreview();
            void saveSearchSettings({ ...searchSettings, showSearchSuggestions: checked });
          }}
        />
      </div>

      {searchSettings.showSearchSuggestions ? (
        <div className="space-y-3 rounded-md border bg-background/60 p-3">
          <SurfaceMaterialSelectField
            label="建议面板材质"
            value={searchSettings.suggestionsMaterial}
            onValueChange={(suggestionsMaterial) => {
              showSearchSuggestionsOpacityPreview(1200);
              void saveSearchSettings({
                ...searchSettings,
                suggestionsMaterial,
              });
            }}
          />

          <div className="flex items-center justify-between gap-2">
            <Label>建议面板透明度</Label>
            <div className="text-xs text-muted-foreground">
              {searchSettings.suggestionsOpacity}%
            </div>
          </div>
          <Slider
            value={[searchSettings.suggestionsOpacity]}
            min={SEARCH_SUGGESTIONS_OPACITY_MIN}
            max={SEARCH_SUGGESTIONS_OPACITY_MAX}
            step={5}
            onValueChange={(value) => {
              showSearchSuggestionsOpacityPreview();
              previewSearchSettings({
                ...searchSettings,
                suggestionsOpacity: normalizeSearchSuggestionsOpacity(
                  value[0] ?? SEARCH_SUGGESTIONS_OPACITY_DEFAULT,
                ),
              });
            }}
            onValueCommit={(value) => {
              showSearchSuggestionsOpacityPreview(1200);
              void saveSearchSettings({
                ...searchSettings,
                suggestionsOpacity: normalizeSearchSuggestionsOpacity(
                  value[0] ?? SEARCH_SUGGESTIONS_OPACITY_DEFAULT,
                ),
              });
            }}
          />
        </div>
      ) : null}
    </SettingsSection>
  );
}

/** 最近访问模块。 */
export function RecentVisitsSettingsPanel({
  showRecentVisits,
  onShowRecentVisitsChange,
  recentVisitsRows,
  onRecentVisitsRowsChange,
  recentVisitsCardSize,
  onRecentVisitsCardSizeChange,
}: {
  showRecentVisits?: boolean;
  onShowRecentVisitsChange?: (checked: boolean) => void;
  recentVisitsRows?: number;
  onRecentVisitsRowsChange?: (rows: number) => void;
  recentVisitsCardSize?: number;
  onRecentVisitsCardSizeChange?: (size: number) => void;
}) {
  // 与主页渲染用同一个测量来源，"当前显示 N 张"才不会和实际排布对不上。
  const contentWidth = useRecentVisitsContentWidth();
  const recentVisitsLayoutScale = getRuntimeRecentVisitsCardScale();

  const normalizedRows = normalizeRecentVisitsRows(recentVisitsRows);
  const normalizedCardSize = normalizeRecentVisitsCardSize(recentVisitsCardSize);
  const estimatedVisibleCount = getRecentVisitsVisibleCount(
    contentWidth,
    normalizedRows,
    normalizedCardSize,
    recentVisitsLayoutScale,
  );

  if (typeof showRecentVisits !== "boolean" || !onShowRecentVisitsChange) return null;

  return (
    <SettingsSection
      title="最近访问"
      description="控制最近访问模块的显示、行数和卡片密度。"
    >
      <div className="flex items-center justify-between gap-3 py-1">
        <div className="space-y-0.5">
          <Label>显示最近访问</Label>
          <p className="text-xs text-muted-foreground">仅在 Chrome 扩展且有历史权限时显示</p>
        </div>
        <Switch
          checked={showRecentVisits}
          onCheckedChange={onShowRecentVisitsChange}
        />
      </div>

      {showRecentVisits ? (
        <div className="space-y-4 rounded-md border bg-background/60 p-3">
          {onRecentVisitsRowsChange ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>行数</Label>
                <div className="text-xs text-muted-foreground">
                  {normalizedRows} 行
                </div>
              </div>
              <Slider
                value={[normalizedRows]}
                min={RECENT_VISITS_ROWS_MIN}
                max={RECENT_VISITS_ROWS_MAX}
                step={1}
                onValueChange={(value) => {
                  onRecentVisitsRowsChange(
                    normalizeRecentVisitsRows(value[0] ?? RECENT_VISITS_ROWS_DEFAULT),
                  );
                }}
              />
            </div>
          ) : null}

          {onRecentVisitsCardSizeChange ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>卡片大小</Label>
                <div className="text-xs text-muted-foreground">
                  {normalizedCardSize}%
                </div>
              </div>
              <Slider
                value={[normalizedCardSize]}
                min={RECENT_VISITS_CARD_SIZE_MIN}
                max={RECENT_VISITS_CARD_SIZE_MAX}
                step={5}
                onValueChange={(value) => {
                  onRecentVisitsCardSizeChange(
                    value[0] ?? RECENT_VISITS_CARD_SIZE_DEFAULT,
                  );
                }}
              />
              <p className="text-xs text-muted-foreground">
                当前显示 {estimatedVisibleCount} 张
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </SettingsSection>
  );
}

/** 站点图标解析策略。 */
export function SiteIconSettingsPanel() {
  const [siteIconSettings, setSiteIconSettings] = useState<SiteIconSettings>(() => getCurrentSiteIconSettings());

  useEffect(() => {
    void loadSiteIconSettings()
      .then((saved) => {
        setSiteIconSettings(saved);
      })
      .catch((error) => {
        console.warn("Failed to load site icon settings", error);
      });
    return subscribeSiteIconSettings((next) => {
      setSiteIconSettings(next);
    });
  }, []);

  const saveSiteIconSettings = async (next: SiteIconSettings) => {
    const normalized = applySiteIconSettings(next);
    setSiteIconSettings(normalized);
    try {
      await persistSiteIconSettings(normalized);
    } catch (error) {
      console.warn("Failed to save site icon settings", error);
      toast({
        title: "图标设置保存失败",
        description: error instanceof Error ? error.message : "浏览器存储不可用",
        variant: "destructive",
      });
    }
  };

  return (
    <SettingsSection
      title="站点图标"
      description="控制自动图标解析是否访问外部图标服务。"
    >
      <div className="flex items-center justify-between gap-3 py-1">
        <div className="space-y-0.5">
          <Label>使用第三方图标服务</Label>
          <p className="text-xs text-muted-foreground">
            默认关闭。开启后允许使用 Google、DuckDuckGo、Simple Icons、favicon.im 补全站点图标
          </p>
        </div>
        <Switch
          checked={siteIconSettings.useThirdPartyIconServices}
          onCheckedChange={(checked) =>
            void saveSiteIconSettings({
              ...siteIconSettings,
              useThirdPartyIconServices: checked,
            })
          }
        />
      </div>
    </SettingsSection>
  );
}

import { useState, useEffect, useCallback, useRef } from "react";
import { ChevronDown, Plus, Search, Trash2 } from "lucide-react";

import { Button } from "@/shared/ui/primitives/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/primitives/dropdown-menu";
import { Input } from "@/shared/ui/primitives/input";
import {
  buildSearchUrl,
  getAllEngines,
  PRESET_SEARCH_ENGINES,
} from "@/features/search/lib/searchEngines";
import {
  isSearchSuggestionsOpacityPreviewActive,
  subscribeSearchSuggestionsOpacityPreview,
} from "@/features/search/lib/searchSettingsStore";
import { useSearchSettings } from "@/features/search/model/useSearchSettings";
import { useSearchSuggestions } from "@/features/search/model/useSearchSuggestions";
import { isImeComposing } from "@/shared/lib/keyboard";
import { cn } from "@/shared/lib/cn";
import { openLink } from "@/shared/lib/openLink";
import type { SearchEngine, SearchSettings, SearchSuggestionItem } from "@/shared/types/search";

import { AddSearchEngineDialog } from "./AddSearchEngineDialog";
import { SearchSuggestionsPanel } from "./SearchSuggestionsPanel";

interface SearchBarProps {
  onSettingsChange?: (settings: SearchSettings) => void;
}

export function SearchBar({ onSettingsChange }: SearchBarProps) {
  const { settings, loading, saveSettings } = useSearchSettings(onSettingsChange);
  const [query, setQuery] = useState("");
  const [inputFocused, setInputFocused] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [showSuggestionsOpacityPreview, setShowSuggestionsOpacityPreview] = useState(() =>
    isSearchSuggestionsOpacityPreviewActive(),
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeSearchSuggestionsOpacityPreview((active) => {
      setShowSuggestionsOpacityPreview(active);
    });
  }, []);

  // 新标签页的主入口是搜索：按 "/" 直接聚焦，与主流起始页一致。
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      event.preventDefault();
      inputRef.current?.focus();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const allEngines = getAllEngines(settings);
  const activeEngine =
    allEngines.find((e) => e.id === settings.activeEngineId) || PRESET_SEARCH_ENGINES[0];
  const {
    historySuggestions,
    bookmarkSuggestions,
    suggestions,
    loading: suggestionsLoading,
    historyAvailable,
    bookmarkAvailable,
  } = useSearchSuggestions(query);
  const hasSuggestionSources = historyAvailable || bookmarkAvailable;
  const showSuggestions =
    settings.showSearchSuggestions &&
    inputFocused &&
    query.trim().length > 0;
  const showEmptySuggestionsPreview =
    settings.showSearchSuggestions &&
    showSuggestionsOpacityPreview &&
    !showSuggestions;
  const showSuggestionsPanel = showSuggestions || showEmptySuggestionsPreview;
  const emptySuggestionMessage = !hasSuggestionSources
    ? "当前页面不是扩展新标签页，Chrome 历史和收藏建议不可用"
    : "未找到匹配的历史记录或收藏";

  useEffect(() => {
    setActiveSuggestionIndex(-1);
  }, [query]);

  useEffect(() => {
    if (activeSuggestionIndex < suggestions.length) return;
    setActiveSuggestionIndex(-1);
  }, [activeSuggestionIndex, suggestions.length]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      setInputFocused(false);
      setActiveSuggestionIndex(-1);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  const handleSearch = useCallback(() => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const url = buildSearchUrl(activeEngine, trimmed);
    window.open(url, "_blank", "noopener,noreferrer");
  }, [query, activeEngine]);

  const handleOpenSuggestion = useCallback((item: SearchSuggestionItem) => {
    // 建议里可能混着本地书签（file://），统一走链接打开器，避免点了没反应。
    openLink(item.url);
    setInputFocused(false);
    setActiveSuggestionIndex(-1);
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    // Enter/Arrow keys during Chinese/Japanese/Korean composition belong to
    // the IME candidate window, not to the search bar.
    if (isImeComposing(e)) return;

    if (e.key === "ArrowDown" && suggestions.length > 0) {
      e.preventDefault();
      setActiveSuggestionIndex((prev) => (prev + 1 + suggestions.length) % suggestions.length);
      return;
    }

    if (e.key === "ArrowUp" && suggestions.length > 0) {
      e.preventDefault();
      setActiveSuggestionIndex((prev) =>
        prev <= 0 ? suggestions.length - 1 : prev - 1,
      );
      return;
    }

    if (e.key === "Escape") {
      setInputFocused(false);
      setActiveSuggestionIndex(-1);
      return;
    }

    if (e.key === "Enter") {
      if (showSuggestions && activeSuggestionIndex >= 0) {
        e.preventDefault();
        handleOpenSuggestion(suggestions[activeSuggestionIndex]);
        return;
      }

      handleSearch();
    }
  }, [
    activeSuggestionIndex,
    handleOpenSuggestion,
    handleSearch,
    showSuggestions,
    suggestions,
  ]);

  const handleAddEngine = useCallback((engine: SearchEngine) => {
    saveSettings({
      ...settings,
      customEngines: [...settings.customEngines, engine],
    });
  }, [settings, saveSettings]);

  const handleRemoveEngine = useCallback((engineId: string) => {
    const newCustomEngines = settings.customEngines.filter((e) => e.id !== engineId);
    const newActiveId =
      settings.activeEngineId === engineId ? "bing" : settings.activeEngineId;
    saveSettings({
      ...settings,
      customEngines: newCustomEngines,
      activeEngineId: newActiveId,
    });
  }, [settings, saveSettings]);

  if (loading || !settings.showSearchBar) return null;

  return (
    // relative + z-[1]：搜索建议面板必须压住下方卡片。
    // 卡片带 will-change: transform（.interactive-card），每张都是一个
    // stacking context（z:auto = 0 层）；搜索栏本身也被 animate-rise 的
    // transform 变成 stacking context。两者 z 相同时按 DOM 顺序绘制，
    // 卡片在后就盖住了面板里的 z-20 —— z-index 只在同一 stacking context
    // 内比较，面板再怎么调高也跨不出去。这里给搜索栏一个 > 0 的 z，
    // 同时保持低于吸顶导航的 z-10，滚动时仍会被顶栏正确遮住。
    <div ref={rootRef} className="relative z-[1] mx-auto mb-8 w-full max-w-2xl animate-rise">
      <div className="relative">
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border bg-searchbar p-2",
            "transition-[box-shadow,border-color,transform] duration-base ease-out",
            "shadow-sm",
            inputFocused && "shadow-lg ring-2 ring-ring/40",
          )}
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="shrink-0 gap-1 px-2">
                {activeEngine.icon && (
                  <img
                    src={activeEngine.icon}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-4 w-4"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = "none";
                    }}
                  />
                )}
                <span className="hidden text-sm sm:inline">{activeEngine.name}</span>
                <ChevronDown className="h-3 w-3 opacity-50" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              {allEngines.map((engine) => (
                <DropdownMenuItem
                  key={engine.id}
                  className="flex items-center justify-between"
                  onClick={() => saveSettings({ ...settings, activeEngineId: engine.id })}
                >
                  <div className="flex items-center gap-2">
                    {engine.icon && (
                      <img
                        src={engine.icon}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-4 w-4"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = "none";
                        }}
                      />
                    )}
                    <span>{engine.name}</span>
                  </div>
                  {!engine.isPreset && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`删除 ${engine.name}`}
                      className="h-6 w-6 p-0 hover:bg-destructive hover:text-destructive-foreground"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveEngine(engine.id);
                      }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  )}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <AddSearchEngineDialog
                onAdd={handleAddEngine}
                trigger={(
                  <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                    <Plus className="mr-2 h-4 w-4" />
                    添加搜索引擎
                  </DropdownMenuItem>
                )}
              />
            </DropdownMenuContent>
          </DropdownMenu>

          <Input
            ref={inputRef}
            type="text"
            placeholder={`在 ${activeEngine.name} 中搜索...`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setInputFocused(true)}
            className="flex-1 border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
          />

          <kbd
            aria-hidden="true"
            className={cn(
              "hidden shrink-0 select-none rounded border px-1.5 py-0.5",
              "font-mono text-[11px] leading-none text-muted-foreground sm:inline-block",
              inputFocused && "hidden",
            )}
          >
            /
          </kbd>

          <Button
            size="sm"
            variant="ghost"
            aria-label="搜索"
            onClick={handleSearch}
            disabled={!query.trim()}
            className="shrink-0"
          >
            <Search className="h-4 w-4" />
          </Button>
        </div>

        {showSuggestionsPanel ? (
          <SearchSuggestionsPanel
            historySuggestions={showSuggestions ? historySuggestions : []}
            bookmarkSuggestions={showSuggestions ? bookmarkSuggestions : []}
            activeIndex={activeSuggestionIndex}
            loading={showSuggestions ? suggestionsLoading : false}
            emptyMessage={showSuggestions ? emptySuggestionMessage : undefined}
            forceEmptyPanel={showEmptySuggestionsPreview}
            material={settings.suggestionsMaterial}
            opacity={settings.suggestionsOpacity}
            onActiveIndexChange={setActiveSuggestionIndex}
            onSelect={handleOpenSuggestion}
          />
        ) : null}
      </div>
    </div>
  );
}

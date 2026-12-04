import { useCallback, useEffect, useRef, useState } from "react";

import {
  applySearchSettings,
  getCurrentSearchSettings,
  loadSearchSettings,
  persistSearchSettings,
  subscribeSearchSettings,
} from "@/features/search/lib/searchSettingsStore";
import { isSameSearchSettings } from "@/features/search/lib/searchEngines";
import { toast } from "@/shared/ui/primitives/use-toast";
import type { SearchSettings } from "@/shared/types/search";

const PERSIST_DEBOUNCE_MS = 300;

export type UseSearchSettingsResult = {
  settings: SearchSettings;
  /** 首次读取完成前为 true，调用方据此避免用默认值闪一下界面。 */
  loading: boolean;
  /** 写入设置：立即应用到运行时，防抖落盘。 */
  saveSettings: (next: SearchSettings) => void;
};

/**
 * 搜索设置的读取、订阅与防抖持久化。
 *
 * 从 SearchBar 抽出，让视图组件只负责渲染与键盘交互。
 * 落盘前会重新比对运行时快照：若等待期间其他入口（如备份导入）已替换设置，
 * 则丢弃这次写入，避免把旧值写回。
 */
export function useSearchSettings(
  onSettingsChange?: (settings: SearchSettings) => void,
): UseSearchSettingsResult {
  const [settings, setSettings] = useState<SearchSettings>(() => getCurrentSearchSettings());
  const [loading, setLoading] = useState(true);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSettingsRef = useRef<SearchSettings | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadSearchSettings().then((saved) => {
      if (cancelled) return;
      setSettings(saved);
      setLoading(false);
    }).catch(() => {
      // 读取失败时保留运行时默认值，不阻塞搜索栏渲染。
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => subscribeSearchSettings(setSettings), []);

  const flushPendingSettings = useCallback(() => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }

    const pending = pendingSettingsRef.current;
    pendingSettingsRef.current = null;
    if (!pending) return;

    // Another surface (e.g. a backup import) may have replaced the settings
    // while the debounce was waiting; never write the stale value back.
    if (!isSameSearchSettings(getCurrentSearchSettings(), pending)) return;

    void persistSearchSettings(pending).catch((error) => {
      toast({
        title: "搜索设置保存失败",
        description: error instanceof Error ? error.message : "浏览器存储不可用",
        variant: "destructive",
      });
    });
  }, []);

  useEffect(() => {
    // Flush instead of dropping a save scheduled right before navigation.
    return () => flushPendingSettings();
  }, [flushPendingSettings]);

  const saveSettings = useCallback((next: SearchSettings) => {
    const normalized = applySearchSettings(next);
    pendingSettingsRef.current = normalized;
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null;
      flushPendingSettings();
    }, PERSIST_DEBOUNCE_MS);
    onSettingsChange?.(normalized);
  }, [flushPendingSettings, onSettingsChange]);

  return { settings, loading, saveSettings };
}

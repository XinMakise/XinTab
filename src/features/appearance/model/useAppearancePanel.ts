import { useCallback, useEffect, useId, useRef, useState } from "react";

import { toast } from "@/shared/ui/primitives/use-toast";

import { APPEARANCE_BG_KEY } from "../lib/backgroundImageStore";
import { BACKGROUND_NONE_KEY, BUILTIN_BACKGROUND_URL } from "../lib/defaultBackground";
import {
  getCurrentAppearance,
  getCurrentBackgroundImageDataUrl,
  defaultAppearance,
  hydrateAppearance,
  persistAppearance,
  setCurrentAppearance,
  subscribeAppearance,
  type AppearanceSettings,
} from "../lib/appearance";

type PersistOptions = {
  bgDataUrl?: string | null;
  bgTouched?: boolean;
};

function readFileAsDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === "string" ? reader.result : null);
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("读取图片失败"));
    };
    reader.readAsDataURL(file);
  });
}

export function useAppearancePanel() {
  const [appearance, setAppearance] = useState<AppearanceSettings>(() => getCurrentAppearance());
  const [bgPreview, setBgPreview] = useState<string | null>(null);
  const bgPreviewRef = useRef<string | null>(null);
  const bgInputId = useId();
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeAppearance((next) => {
      setAppearance(next);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void hydrateAppearance()
      .then((snapshot) => {
        if (cancelled) return;
        setBgPreview(snapshot.backgroundImageDataUrl);
        bgPreviewRef.current = snapshot.backgroundImageDataUrl;
      })
      .catch((error) => console.warn("Failed to load appearance", error));
    return () => {
      cancelled = true;
    };
  }, []);

  const preview = useCallback((next: AppearanceSettings) => {
    void hydrateAppearance().then(() => {
      void setCurrentAppearance(next, { persist: false });
    }).catch((error) => {
      console.warn("Failed to hydrate appearance before preview", error);
    });
  }, []);

  const persist = useCallback(async (
    next: AppearanceSettings,
    opts?: PersistOptions,
  ) => {
    const bgTouched = opts?.bgTouched === true;
    const bg = bgTouched ? (opts?.bgDataUrl ?? null) : bgPreviewRef.current;

    // `backgroundImageKey` 由调用方决定（上传 = 用户图 / 移除 = "none" /
    // 恢复默认 = null → 内置图），这里不再按「有没有图」反推，否则
    // 「恢复默认」会被当成「移除背景」，默认背景就再也回不来了。
    const toSave: AppearanceSettings = { ...next };

    if (bgTouched) {
      bgPreviewRef.current = bg;
      setBgPreview(bg);
    }

    try {
      await persistAppearance(toSave, bgTouched ? { backgroundImageDataUrl: bg } : undefined);
    } catch (error) {
      const restoredBg = getCurrentBackgroundImageDataUrl();
      bgPreviewRef.current = restoredBg;
      setBgPreview(restoredBg);
      console.warn("Failed to auto-save appearance", error);
      toast({
        title: "外观保存失败",
        description: "可能是背景图过大或浏览器存储受限。可尝试移除背景图。",
      });
    }
  }, []);

  const openBackgroundPicker = useCallback(() => {
    bgInputRef.current?.click();
  }, []);

  const removeBackground = useCallback(() => {
    bgPreviewRef.current = null;
    setBgPreview(null);
    void persist(
      { ...appearance, backgroundImageKey: BACKGROUND_NONE_KEY },
      { bgTouched: true, bgDataUrl: null },
    );
  }, [appearance, persist]);

  const resetAppearance = useCallback(() => {
    // 恢复默认 = 回到内置背景，而不是「无背景」。
    bgPreviewRef.current = BUILTIN_BACKGROUND_URL;
    setBgPreview(BUILTIN_BACKGROUND_URL);
    void persist(defaultAppearance(), { bgTouched: true, bgDataUrl: null });
  }, [persist]);

  const handleBackgroundFileChange = useCallback((file: File | null) => {
    if (!file) return;

    void (async () => {
      try {
        const dataUrl = await readFileAsDataUrl(file);
        if (!dataUrl) return;

        bgPreviewRef.current = dataUrl;
        void persist(
          { ...appearance, backgroundImageKey: APPEARANCE_BG_KEY },
          { bgTouched: true, bgDataUrl: dataUrl },
        );

        toast({
          title: "背景图片已设置",
          description: "已保存",
        });
      } catch (error) {
        toast({
          title: "图片处理失败",
          description: error instanceof Error ? error.message : "未知错误",
          variant: "destructive",
        });
      }
    })();
  }, [appearance, persist]);

  return {
    appearance,
    bgPreview,
    bgInputId,
    bgInputRef,
    preview,
    persist,
    openBackgroundPicker,
    removeBackground,
    resetAppearance,
    handleBackgroundFileChange,
  };
}

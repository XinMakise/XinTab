import { useEffect, useMemo, useState } from "react";

import { SiteIcon } from "@/shared/ui/links/SiteIcon";
import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";
import {
  buildAutoSiteIconCandidates,
  DEFAULT_SITE_ICON_COLOR,
  DEFAULT_SITE_ICON_PRESET,
  getAutoSiteIconCandidateDedupKey,
  getAutoSiteIconSourceLabel,
  getCurrentSiteIconSettings,
  getSuggestedSiteIconText,
  isSelectableResolvedAutoSiteIconImage,
  isSelectableAutoSiteIconCandidate,
  loadSiteIconSettings,
  normalizeSiteLinkIcon,
  SITE_ICON_COLORS,
  SITE_ICON_PRESETS,
  subscribeSiteIconSettings,
  type SiteIconSettings,
} from "@/entities/link";
import { cn } from "@/shared/lib/cn";
import type { SiteLinkIcon } from "@/shared/types/link";

type IconMode = "auto" | "preset" | "text" | "image";
const AUTO_ICON_CANDIDATE_LOAD_TIMEOUT_MS = 2500;
const MAX_VALIDATED_AUTO_ICON_CANDIDATES = 12;

function getIconMode(icon?: SiteLinkIcon): IconMode {
  if (!icon) return "auto";
  return icon.type;
}

function areSiteIconSettingsEqual(a: SiteIconSettings, b: SiteIconSettings): boolean {
  return a.useThirdPartyIconServices === b.useThirdPartyIconServices;
}

function AutoIconCandidateButton({
  url,
  selected,
  onSelect,
  onInvalid,
}: {
  url: string;
  selected: boolean;
  onSelect: () => void;
  onInvalid: () => void;
}) {
  const sourceLabel = getAutoSiteIconSourceLabel(url);

  return (
    <button
      type="button"
      title={url}
      aria-label={`选择${sourceLabel}图标`}
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-md border bg-background px-2 py-2 text-left text-xs transition-colors hover:bg-accent",
        selected ? "border-primary bg-primary/10" : "border-input",
      )}
      onClick={onSelect}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-card">
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full w-full object-contain"
          onError={onInvalid}
        />
      </span>
      <span className="min-w-0 truncate">{sourceLabel}</span>
    </button>
  );
}

function preloadSelectableAutoIconCandidate(src: string): Promise<string | null> {
  if (typeof window === "undefined" || typeof window.Image === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const image = new window.Image();
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      finish(null);
    }, AUTO_ICON_CANDIDATE_LOAD_TIMEOUT_MS);

    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      image.onload = null;
      image.onerror = null;
      resolve(value);
    };

    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      if (!isSelectableResolvedAutoSiteIconImage(src, image.naturalWidth ?? 0, image.naturalHeight ?? 0)) {
        finish(null);
        return;
      }

      void (image.decode?.() ?? Promise.resolve())
        .catch(() => undefined)
        .then(() => finish(src));
    };
    image.onerror = () => finish(null);
    image.src = src;
  });
}

async function resolveSelectableAutoIconCandidates(candidates: string[]): Promise<string[]> {
  const resolved = await Promise.all(candidates.map(preloadSelectableAutoIconCandidate));
  const resolvedSet = new Set(resolved.filter((candidate): candidate is string => !!candidate));
  const deduped: string[] = [];
  const seenSources = new Set<string>();

  for (const candidate of candidates) {
    if (!resolvedSet.has(candidate)) continue;

    const sourceKey = getAutoSiteIconCandidateDedupKey(candidate);
    if (seenSources.has(sourceKey)) continue;

    seenSources.add(sourceKey);
    deduped.push(candidate);
    if (deduped.length >= MAX_VALIDATED_AUTO_ICON_CANDIDATES) break;
  }

  return deduped;
}

function clearValidatedAutoIconCandidates(
  setValidatedAutoIconCandidates: React.Dispatch<React.SetStateAction<string[]>>,
  setValidatingAutoIconCandidates: React.Dispatch<React.SetStateAction<boolean>>,
) {
  setValidatedAutoIconCandidates((current) => (current.length === 0 ? current : []));
  setValidatingAutoIconCandidates((current) => (current ? false : current));
}

export function SiteLinkIconEditor({
  value,
  title,
  url,
  onChange,
}: {
  value?: SiteLinkIcon;
  title: string;
  url: string;
  onChange: (icon?: SiteLinkIcon) => void;
}) {
  const normalizedValue = normalizeSiteLinkIcon(value);
  const mode = getIconMode(value);
  const [siteIconSettings, setSiteIconSettings] = useState<SiteIconSettings>(() => getCurrentSiteIconSettings());
  const [validatedAutoIconCandidates, setValidatedAutoIconCandidates] = useState<string[]>([]);
  const [validatingAutoIconCandidates, setValidatingAutoIconCandidates] = useState(false);
  const previewTitle = title.trim() || "网站";
  const previewUrl = url || "https://example.com";
  const suggestedText = getSuggestedSiteIconText(previewTitle, url);
  const activeColor =
    normalizedValue?.type === "preset" || normalizedValue?.type === "text"
      ? normalizedValue.color ?? DEFAULT_SITE_ICON_COLOR
      : DEFAULT_SITE_ICON_COLOR;
  const autoIconCandidatesToValidate = useMemo(() => {
    if (!url) return [];

    return buildAutoSiteIconCandidates(url, {
      useThirdPartyIconServices: siteIconSettings.useThirdPartyIconServices,
    })
      .filter(isSelectableAutoSiteIconCandidate)
      .filter((candidate, index, items) => items.indexOf(candidate) === index);
  }, [siteIconSettings.useThirdPartyIconServices, url]);

  useEffect(() => {
    // Compare against the latest value before scheduling a render: the settings
    // load resolves from a microtask, and a same-value update would still count
    // as an update outside the caller's act() scope.
    const applyIfChanged = (next: SiteIconSettings) => {
      if (areSiteIconSettingsEqual(getCurrentSiteIconSettings(), next)) return;
      setSiteIconSettings(next);
    };

    void loadSiteIconSettings().then((saved) => {
      applyIfChanged(saved);
    });
    return subscribeSiteIconSettings((next) => {
      applyIfChanged(next);
    });
  }, []);

  useEffect(() => {
    if (mode !== "auto" || !siteIconSettings.useThirdPartyIconServices || autoIconCandidatesToValidate.length === 0) {
      clearValidatedAutoIconCandidates(setValidatedAutoIconCandidates, setValidatingAutoIconCandidates);
      return;
    }

    let cancelled = false;
    setValidatedAutoIconCandidates((current) => (current.length === 0 ? current : []));
    setValidatingAutoIconCandidates(true);

    void resolveSelectableAutoIconCandidates(autoIconCandidatesToValidate).then((candidates) => {
      if (cancelled) return;
      setValidatedAutoIconCandidates(candidates);
      setValidatingAutoIconCandidates(false);
    });

    return () => {
      cancelled = true;
    };
  }, [autoIconCandidatesToValidate, mode, siteIconSettings.useThirdPartyIconServices]);

  const switchMode = (nextMode: IconMode) => {
    if (nextMode === "auto") {
      onChange(undefined);
      return;
    }

    if (nextMode === "preset") {
      onChange({
        type: "preset",
        name: normalizedValue?.type === "preset" ? normalizedValue.name : DEFAULT_SITE_ICON_PRESET,
        color: activeColor,
      });
      return;
    }

    if (nextMode === "text") {
      onChange({
        type: "text",
        text: normalizedValue?.type === "text" ? normalizedValue.text : suggestedText,
        color: activeColor,
      });
    }
  };

  const updateColor = (color: string) => {
    if (mode === "preset") {
      onChange({
        type: "preset",
        name: value?.type === "preset" ? value.name : DEFAULT_SITE_ICON_PRESET,
        color,
      });
      return;
    }

    if (mode === "text") {
      onChange({
        type: "text",
        text: value?.type === "text" ? value.text : suggestedText,
        color,
      });
    }
  };

  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <div className="flex items-start justify-between gap-3">
        <Label>图标</Label>
        <SiteIcon
          url={previewUrl}
          title={previewTitle}
          icon={normalizedValue}
          className="h-10 w-10 rounded-lg"
        />
      </div>

      <div className={cn("grid gap-2", mode === "image" ? "grid-cols-4" : "grid-cols-3")}>
        {[
          { value: "auto", label: "自动" },
          { value: "preset", label: "Lucide" },
          { value: "text", label: "文字" },
          ...(mode === "image" ? [{ value: "image", label: "远程" }] : []),
        ].map((option) => (
          <Button
            key={option.value}
            type="button"
            variant={mode === option.value ? "default" : "outline"}
            className="h-8"
            disabled={option.value === "image"}
            onClick={() => switchMode(option.value as IconMode)}
          >
            {option.label}
          </Button>
        ))}
      </div>

      {mode === "auto" && (
        <div className="space-y-2">
          {siteIconSettings.useThirdPartyIconServices ? (
            <>
              <div className="text-xs text-muted-foreground">自动图标候选</div>
              {validatingAutoIconCandidates ? (
                <div className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
                  正在获取可用图标...
                </div>
              ) : validatedAutoIconCandidates.length > 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  {validatedAutoIconCandidates.map((candidate) => (
                    <AutoIconCandidateButton
                      key={candidate}
                      url={candidate}
                      selected={normalizedValue?.type === "image" && normalizedValue.url === candidate}
                      onSelect={() => onChange({ type: "image", url: candidate })}
                      onInvalid={() =>
                        setValidatedAutoIconCandidates((current) => current.filter((item) => item !== candidate))
                      }
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
                  当前网址暂无可保存的自动图标候选。
                </div>
              )}
            </>
          ) : (
            <div className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
              在设置中开启外部图标服务后，可从多个来源选择并固定图标。
            </div>
          )}
        </div>
      )}

      {mode === "preset" && (
        <div className="space-y-2">
          <div className="text-xs text-muted-foreground">图标库</div>
          <div className="grid grid-cols-5 gap-2">
            {SITE_ICON_PRESETS.map((preset) => {
              const PresetIcon = preset.icon;
              const selected = normalizedValue?.type === "preset" && normalizedValue.name === preset.name;

              return (
                <button
                  key={preset.name}
                  type="button"
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-md border px-2 py-2 text-[11px] transition-colors",
                    selected
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-input bg-background hover:bg-accent",
                  )}
                  onClick={() =>
                    onChange({
                      type: "preset",
                      name: preset.name,
                      color: activeColor,
                    })
                  }
                >
                  <PresetIcon className="h-4 w-4" />
                  <span className="leading-none">{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mode === "text" && (
        <div className="space-y-2">
          <Label htmlFor="site-icon-text">文字</Label>
          <Input
            id="site-icon-text"
            maxLength={2}
            placeholder={suggestedText}
            value={value?.type === "text" ? value.text : ""}
            onChange={(event) =>
              onChange({
                type: "text",
                text: Array.from(event.target.value).slice(0, 2).join(""),
                color: activeColor,
              })
            }
          />
        </div>
      )}

      {mode === "image" && (
        <div className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
          当前使用已固定的远程图标。保存后会直接加载该图标，并随数据备份一起导出。
        </div>
      )}

      {mode !== "auto" && mode !== "image" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="site-icon-color">颜色</Label>
            <input
              id="site-icon-color"
              type="color"
              value={activeColor}
              onChange={(event) => updateColor(event.target.value)}
              className="h-9 w-14 cursor-pointer rounded-md border border-input bg-background p-1"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {SITE_ICON_COLORS.map((color) => (
              <button
                key={color.value}
                type="button"
                title={color.label}
                aria-label={`选择${color.label}`}
                className={cn(
                  "h-6 w-6 rounded-full border transition-transform",
                  activeColor === color.value ? "scale-110 border-foreground" : "border-background",
                )}
                style={{ backgroundColor: color.value }}
                onClick={() => updateColor(color.value)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}




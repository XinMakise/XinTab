import { normalizeSurfaceMaterial } from "@/shared/lib/surfaceMaterial";
import type { SearchEngine, SearchSettings } from "@/shared/types/search";

export const SEARCH_SETTINGS_KEY = "search_settings_v1";
export const SEARCH_SUGGESTIONS_OPACITY_DEFAULT = 92;
export const SEARCH_SUGGESTIONS_OPACITY_MIN = 40;
export const SEARCH_SUGGESTIONS_OPACITY_MAX = 100;
const SEARCH_ENGINE_ID_PATTERN = /^[a-z0-9_-]+$/i;
const SEARCH_ENGINE_ID_MAX_LENGTH = 128;
const SEARCH_ENGINE_NAME_MAX_LENGTH = 80;
const SEARCH_ENGINE_URL_MAX_LENGTH = 2048;

export const PRESET_SEARCH_ENGINES: SearchEngine[] = [
  {
    id: "bing",
    name: "Bing",
    urlTemplate: "https://www.bing.com/search?q={query}",
    icon: "https://www.bing.com/favicon.ico",
    isPreset: true,
  },
  {
    id: "baidu",
    name: "百度",
    urlTemplate: "https://www.baidu.com/s?wd={query}",
    icon: "https://www.baidu.com/favicon.ico",
    isPreset: true,
  },
  {
    id: "google",
    name: "Google",
    urlTemplate: "https://www.google.com/search?q={query}",
    icon: "https://www.google.com/favicon.ico",
    isPreset: true,
  },
  {
    id: "duckduckgo",
    name: "DuckDuckGo",
    urlTemplate: "https://duckduckgo.com/?q={query}",
    icon: "https://duckduckgo.com/favicon.ico",
    isPreset: true,
  },
];

export function defaultSearchSettings(): SearchSettings {
  return {
    activeEngineId: "bing",
    customEngines: [],
    showSearchBar: true,
    showSearchSuggestions: true,
    suggestionsOpacity: SEARCH_SUGGESTIONS_OPACITY_DEFAULT,
    suggestionsMaterial: "transparent",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeSearchEngineIcon(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > SEARCH_ENGINE_URL_MAX_LENGTH) return undefined;

  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function isValidSearchEngineUrlTemplate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > SEARCH_ENGINE_URL_MAX_LENGTH || !trimmed.includes("{query}")) {
    return false;
  }

  try {
    const parsed = new URL(trimmed.split("{query}").join("xintab-query"));
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeCustomSearchEngine(value: unknown): SearchEngine | null {
  if (!isRecord(value)) return null;

  const id = typeof value.id === "string" ? value.id.trim() : "";
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const urlTemplate = typeof value.urlTemplate === "string" ? value.urlTemplate.trim() : "";
  if (
    !id
    || id.length > SEARCH_ENGINE_ID_MAX_LENGTH
    || !SEARCH_ENGINE_ID_PATTERN.test(id)
    || !name
    || name.length > SEARCH_ENGINE_NAME_MAX_LENGTH
    || !isValidSearchEngineUrlTemplate(urlTemplate)
  ) {
    return null;
  }

  const icon = normalizeSearchEngineIcon(value.icon);
  return {
    id,
    name,
    urlTemplate,
    ...(icon ? { icon } : {}),
    isPreset: false,
  };
}

export function normalizeSearchSuggestionsOpacity(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return SEARCH_SUGGESTIONS_OPACITY_DEFAULT;
  }

  return Math.min(
    SEARCH_SUGGESTIONS_OPACITY_MAX,
    Math.max(SEARCH_SUGGESTIONS_OPACITY_MIN, Math.round(value)),
  );
}

export function normalizeSearchSettings(settings?: unknown): SearchSettings {
  const defaults = defaultSearchSettings();
  const saved = isRecord(settings) ? settings : {};
  const reservedIds = new Set(PRESET_SEARCH_ENGINES.map((engine) => engine.id));
  const customEngines: SearchEngine[] = [];

  if (Array.isArray(saved.customEngines)) {
    for (const candidate of saved.customEngines) {
      const engine = normalizeCustomSearchEngine(candidate);
      if (!engine || reservedIds.has(engine.id)) continue;
      reservedIds.add(engine.id);
      customEngines.push(engine);
    }
  }

  const activeEngineId =
    typeof saved.activeEngineId === "string" && reservedIds.has(saved.activeEngineId)
      ? saved.activeEngineId
      : defaults.activeEngineId;

  return {
    activeEngineId,
    customEngines,
    showSearchBar:
      typeof saved.showSearchBar === "boolean" ? saved.showSearchBar : defaults.showSearchBar,
    suggestionsOpacity: normalizeSearchSuggestionsOpacity(saved.suggestionsOpacity),
    suggestionsMaterial: normalizeSurfaceMaterial(
      saved.suggestionsMaterial,
      defaults.suggestionsMaterial,
    ),
    showSearchSuggestions:
      typeof saved.showSearchSuggestions === "boolean"
        ? saved.showSearchSuggestions
        : defaults.showSearchSuggestions,
  };
}

export function getAllEngines(settings: SearchSettings): SearchEngine[] {
  return [...PRESET_SEARCH_ENGINES, ...settings.customEngines];
}

export function isSameSearchSettings(left: SearchSettings, right: SearchSettings): boolean {
  return (
    left.activeEngineId === right.activeEngineId
    && left.showSearchBar === right.showSearchBar
    && left.showSearchSuggestions === right.showSearchSuggestions
    && left.suggestionsOpacity === right.suggestionsOpacity
    && left.suggestionsMaterial === right.suggestionsMaterial
    && left.customEngines.length === right.customEngines.length
    && left.customEngines.every((engine, index) => {
      const other = right.customEngines[index];
      return (
        !!other
        && engine.id === other.id
        && engine.name === other.name
        && engine.urlTemplate === other.urlTemplate
        && engine.icon === other.icon
      );
    })
  );
}

export function buildSearchUrl(engine: SearchEngine, query: string): string {
  const template = isValidSearchEngineUrlTemplate(engine.urlTemplate)
    ? engine.urlTemplate
    : PRESET_SEARCH_ENGINES[0].urlTemplate;
  return template.split("{query}").join(encodeURIComponent(query));
}


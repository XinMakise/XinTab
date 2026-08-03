import { storage } from "@/shared/browser/storage";

export const SITE_ICON_SETTINGS_KEY = "site_icon_settings_v1";

export type SiteIconSettings = {
  useThirdPartyIconServices: boolean;
};

const DEFAULT_SITE_ICON_SETTINGS: SiteIconSettings = {
  useThirdPartyIconServices: false,
};

let currentSiteIconSettings = DEFAULT_SITE_ICON_SETTINGS;
let loadSiteIconSettingsPromise: Promise<SiteIconSettings> | null = null;
let siteIconSettingsHydrated = false;
const listeners = new Set<(settings: SiteIconSettings) => void>();

export function defaultSiteIconSettings(): SiteIconSettings {
  return { ...DEFAULT_SITE_ICON_SETTINGS };
}

export function normalizeSiteIconSettings(
  settings?: Partial<SiteIconSettings> | null,
): SiteIconSettings {
  return {
    useThirdPartyIconServices:
      typeof settings?.useThirdPartyIconServices === "boolean"
        ? settings.useThirdPartyIconServices
        : DEFAULT_SITE_ICON_SETTINGS.useThirdPartyIconServices,
  };
}

function updateCurrentSiteIconSettings(
  next: Partial<SiteIconSettings> | SiteIconSettings | null | undefined,
) {
  currentSiteIconSettings = normalizeSiteIconSettings(next);
  listeners.forEach((listener) => listener(currentSiteIconSettings));
  return currentSiteIconSettings;
}

export function getCurrentSiteIconSettings(): SiteIconSettings {
  return currentSiteIconSettings;
}

export function subscribeSiteIconSettings(
  listener: (settings: SiteIconSettings) => void,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function loadSiteIconSettings(): Promise<SiteIconSettings> {
  if (siteIconSettingsHydrated) return currentSiteIconSettings;

  loadSiteIconSettingsPromise ??= storage
    .get<Partial<SiteIconSettings>>(SITE_ICON_SETTINGS_KEY)
    .then((saved) => {
      siteIconSettingsHydrated = true;
      return updateCurrentSiteIconSettings(saved);
    })
    .finally(() => {
      loadSiteIconSettingsPromise = null;
    });

  return loadSiteIconSettingsPromise;
}

export function applySiteIconSettings(
  next: Partial<SiteIconSettings> | SiteIconSettings,
): SiteIconSettings {
  siteIconSettingsHydrated = true;
  return updateCurrentSiteIconSettings(next);
}

export async function persistSiteIconSettings(
  next: Partial<SiteIconSettings> | SiteIconSettings,
): Promise<SiteIconSettings> {
  const normalized = normalizeSiteIconSettings(next);
  await storage.set(SITE_ICON_SETTINGS_KEY, normalized);
  siteIconSettingsHydrated = true;
  loadSiteIconSettingsPromise = null;
  return updateCurrentSiteIconSettings(normalized);
}

import { storage } from "@/shared/browser/storage";

import { invalidateAutoSiteIconProbes } from "./siteIcon";

export const SITE_ICON_SETTINGS_KEY = "site_icon_settings_v1";

export type SiteIconSettings = {
  useThirdPartyIconServices: boolean;
};

const DEFAULT_SITE_ICON_SETTINGS: SiteIconSettings = {
  useThirdPartyIconServices: false,
};

let currentSiteIconSettings = DEFAULT_SITE_ICON_SETTINGS;
let persistedSiteIconSettings = currentSiteIconSettings;
let loadSiteIconSettingsPromise: Promise<SiteIconSettings> | null = null;
let siteIconSettingsHydrated = false;
let siteIconSettingsRevision = 0;
let siteIconSettingsWriteQueue: Promise<void> = Promise.resolve();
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
  const revisionAtStart = siteIconSettingsRevision;

  loadSiteIconSettingsPromise ??= storage
    .get<Partial<SiteIconSettings>>(SITE_ICON_SETTINGS_KEY)
    .then((saved) => {
      if (revisionAtStart !== siteIconSettingsRevision) return currentSiteIconSettings;
      siteIconSettingsHydrated = true;
      const normalized = updateCurrentSiteIconSettings(saved);
      persistedSiteIconSettings = normalized;
      return normalized;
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
  const previous = currentSiteIconSettings;
  const revision = ++siteIconSettingsRevision;
  siteIconSettingsHydrated = true;
  loadSiteIconSettingsPromise = null;
  updateCurrentSiteIconSettings(normalized);

  if (previous.useThirdPartyIconServices !== normalized.useThirdPartyIconServices) {
    // A negative probe made while third-party services were off must not hide
    // newly allowed sources until its 10 minute TTL expires.
    invalidateAutoSiteIconProbes();
  }

  const write = siteIconSettingsWriteQueue
    .catch(() => undefined)
    .then(async () => {
      await storage.set(SITE_ICON_SETTINGS_KEY, normalized);
      persistedSiteIconSettings = normalized;
    });

  siteIconSettingsWriteQueue = write.catch(() => undefined);

  await write.catch((error) => {
    if (revision === siteIconSettingsRevision) {
      updateCurrentSiteIconSettings(persistedSiteIconSettings);
    }
    throw error;
  });
  return normalized;
}

export { useAppearance } from "./model/useAppearance";
export {
  useAppearanceSelector,
  useCategoryContainerEnabled,
} from "./model/useAppearanceSelector";
export { AppearancePanel } from "./ui/AppearancePanel";
export {
  appearancePresets,
  applyAppearance,
  defaultAppearance,
  getAppearanceLayoutMetrics,
  getCurrentAppearance,
  getCurrentBackgroundImageDataUrl,
  markAppearancePersisted,
  hydrateAppearance,
  LAYOUT_DENSITY_OPTIONS,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  UI_SCALE_MODE_OPTIONS,
  hexToHslTriplet,
  loadAppearance,
  normalizeAppearanceSettings,
  normalizeLayoutDensity,
  normalizeUiScale,
  normalizeUiScaleMode,
  persistAppearance,
  resolveAutoUiScale,
  resolveBackgroundImageUrl,
  saveAppearance,
  setCurrentAppearance,
  subscribeAppearanceLayoutEnvironment,
  subscribeAppearance,
  type AppearancePreset,
  type AppearancePresetGroupId,
  type AppearanceSettings,
  type ColorVars,
  type FontChoice,
  type LayoutDensity,
  type ThemeMode,
  type UIScaleMode,
  type AppearanceRuntimeSnapshot,
  APPEARANCE_STORAGE_KEY,
} from "./lib/appearance";
export {
  APPEARANCE_BG_KEY,
  getBackgroundImageDataUrl,
  removeBackgroundImage,
  setBackgroundImageDataUrl,
} from "./lib/backgroundImageStore";
export {
  BACKGROUND_NONE_KEY,
  BUILTIN_BACKGROUND_URL,
} from "./lib/defaultBackground";

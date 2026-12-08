import { describe, expect, it } from "vitest";

import {
  applyAppearance,
  BACKGROUND_NONE_KEY,
  defaultAppearance,
  getAppearanceLayoutMetrics,
  normalizeAppearanceSettings,
  resolveAutoUiScale,
  setCurrentAppearance,
  subscribeAppearanceLayoutEnvironment,
} from "@/features/appearance";

describe("appearance", () => {
  it("uses the bundled default appearance settings", () => {
    expect(defaultAppearance()).toMatchObject({
      mode: "preset",
      themeMode: "light",
      presetGroupId: "rose_pine",
      radiusRem: 1.25,
      fontScale: 1,
      uiScaleMode: "auto",
      layoutDensity: "standard",
      font: "dm_sans",
      cardOpacity: 0.5,
      categoryButtonOpacity: 1,
      cardMaterial: "transparent",
      categoryContainerEnabled: true,
      leftCategoryWidthPx: 120,
      topNavOpacity: 0.1,
      topNavMaterial: "transparent",
      searchBarOpacity: 0.3,
      searchBarMaterial: "transparent",
      backgroundImageKey: null,
    });
  });

  it("resolves an auto scale for desktop display scales", () => {
    expect(resolveAutoUiScale({ devicePixelRatio: 1.25, viewportWidth: 1536 })).toBe(1.2);
    expect(resolveAutoUiScale({ devicePixelRatio: 1.5, viewportWidth: 1280 })).toBe(1);
    expect(resolveAutoUiScale({ devicePixelRatio: 1.75, viewportWidth: 1500 })).toBe(1.14);
    expect(resolveAutoUiScale({ devicePixelRatio: 1.5, viewportWidth: 1700 })).toBe(1.1);
    expect(resolveAutoUiScale({ devicePixelRatio: 1, viewportWidth: 1700 })).toBe(1);
  });

  it("does not apply the desktop compensation to narrow viewports", () => {
    expect(resolveAutoUiScale({ devicePixelRatio: 1.25, viewportWidth: 900 })).toBe(1);
  });

  it("applies interface scales below 100% even in auto mode", () => {
    const metrics = getAppearanceLayoutMetrics(
      { ...defaultAppearance(), fontScale: 0.9, uiScaleMode: "auto" },
      { devicePixelRatio: 1.25, viewportWidth: 1536 },
    );

    expect(metrics.uiScale).toBe(0.9);
  });

  it("keeps the automatic compensation while the slider sits at 100%", () => {
    const metrics = getAppearanceLayoutMetrics(
      { ...defaultAppearance(), fontScale: 1, uiScaleMode: "auto" },
      { devicePixelRatio: 1.25, viewportWidth: 1536 },
    );

    expect(metrics.uiScale).toBe(1.2);
  });

  it("applies layout scale metrics from ui scale and density", () => {
    const metrics = getAppearanceLayoutMetrics(
      {
        ...defaultAppearance(),
        fontScale: 1.2,
        uiScaleMode: "manual",
        layoutDensity: "comfortable",
      },
      { devicePixelRatio: 1, viewportWidth: 1440 },
    );

    expect(metrics).toMatchObject({
      uiScale: 1.2,
      densityScale: 1.12,
      contentScale: 1.344,
      linkCardMinWidth: "107.52px",
      recentVisitsMinColumnWidth: "236.544px",
    });
  });

  it("clamps and applies the category width css variable with interface scale", () => {
    applyAppearance({
      ...defaultAppearance(),
      uiScaleMode: "manual",
      fontScale: 1.2,
      leftCategoryWidthPx: 240,
    });

    expect(
      document.documentElement.style.getPropertyValue("--app-left-category-width"),
    ).toBe("264px");
  });

  it("applies interface scale css variables", () => {
    applyAppearance({
      ...defaultAppearance(),
      uiScaleMode: "manual",
      fontScale: 1.4,
      layoutDensity: "compact",
    });

    expect(document.documentElement.style.getPropertyValue("--app-ui-scale")).toBe("1.4");
    expect(document.documentElement.style.getPropertyValue("--app-density-scale")).toBe("0.92");
    expect(document.documentElement.style.getPropertyValue("--app-font-scale")).toBe("1.4");
    expect(document.documentElement.style.getPropertyValue("--app-link-card-min-width")).toBe("103.04px");
  });

  it("applies the category button opacity css variable", () => {
    applyAppearance({
      ...defaultAppearance(),
      categoryButtonOpacity: 0.42,
    });

    expect(
      document.documentElement.style.getPropertyValue("--app-category-button-opacity"),
    ).toBe("0.42");
  });

  it("defaults invalid category button opacity values and clamps the bounds", () => {
    applyAppearance({
      ...defaultAppearance(),
      categoryButtonOpacity: Number.NaN,
    });

    expect(
      document.documentElement.style.getPropertyValue("--app-category-button-opacity"),
    ).toBe("1");

    applyAppearance({
      ...defaultAppearance(),
      categoryButtonOpacity: -1,
    });

    expect(
      document.documentElement.style.getPropertyValue("--app-category-button-opacity"),
    ).toBe("0");
  });

  it("normalizes partial and malformed appearance data", () => {
    expect(
      normalizeAppearanceSettings({
        mode: "custom",
        custom: { backgroundHex: "#000" },
        cardOpacity: "0.5",
      }),
    ).toMatchObject({
      mode: "custom",
      custom: {
        backgroundHex: "#000",
        foregroundHex: "#0f172a",
        primaryHex: "#334155",
      },
      cardOpacity: 0.5,
    });
  });

  it("paints the bundled default background when nothing was chosen", async () => {
    await setCurrentAppearance(defaultAppearance(), {
      persist: false,
      backgroundImageDataUrl: null,
    });

    // 断言 CSS 变量：index.css 里 body 的 background-image 读的就是它。
    expect(document.documentElement.style.getPropertyValue("--app-bg-image")).toContain(
      "backgrounds/default.webp",
    );
  });

  it("keeps the page backgroundless after the user removes it", async () => {
    await setCurrentAppearance(
      { ...defaultAppearance(), backgroundImageKey: BACKGROUND_NONE_KEY },
      { persist: false, backgroundImageDataUrl: null },
    );

    expect(document.documentElement.style.getPropertyValue("--app-bg-image")).toBe("none");
  });

  it("recalculates automatic interface scale when the viewport environment changes", async () => {
    const originalDpr = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
    const originalInnerWidth = Object.getOwnPropertyDescriptor(window, "innerWidth");
    const unsubscribe = subscribeAppearanceLayoutEnvironment();

    try {
      Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 1 });
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 2000 });
      await setCurrentAppearance(defaultAppearance(), {
        persist: false,
        backgroundImageDataUrl: null,
      });
      expect(document.documentElement.style.getPropertyValue("--app-ui-scale")).toBe("1");

      Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 1.75 });
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 1500 });
      window.dispatchEvent(new Event("resize"));

      expect(document.documentElement.style.getPropertyValue("--app-ui-scale")).toBe("1.14");
    } finally {
      unsubscribe();
      if (originalDpr) Object.defineProperty(window, "devicePixelRatio", originalDpr);
      if (originalInnerWidth) Object.defineProperty(window, "innerWidth", originalInnerWidth);
    }
  });
});

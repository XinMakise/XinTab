import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { emitAppLayoutScaleChange } from "@/shared/lib/appScale";
import {
  getResponsiveGridColumnWidth,
  getResponsiveGridTemplateColumns,
  useResponsiveGridStyle,
} from "@/shared/lib/standard-page/useResponsiveGridStyle";

describe("getResponsiveGridTemplateColumns", () => {
  it("keeps the configured columns when the container is wide enough", () => {
    expect(getResponsiveGridColumnWidth(747, 5)).toBe(139);
    expect(getResponsiveGridTemplateColumns(747, 5)).toBe(
      "repeat(auto-fit, minmax(min(100%, 139px), 139px))",
    );
  });

  it("stops shrinking cards below the minimum width without stretching sparse rows", () => {
    expect(getResponsiveGridColumnWidth(345, 5)).toBe(80);
    expect(getResponsiveGridTemplateColumns(345, 5)).toBe(
      "repeat(auto-fit, minmax(min(100%, 80px), 80px))",
    );
  });

  it("uses the scaled minimum width when provided", () => {
    expect(getResponsiveGridColumnWidth(345, 5, 96)).toBe(96);
    expect(getResponsiveGridTemplateColumns(345, 5, 96)).toBe(
      "repeat(auto-fit, minmax(min(100%, 96px), 96px))",
    );
  });

  it("uses the actual rendered gap when calculating the fixed column width", () => {
    expect(getResponsiveGridColumnWidth(1044, 6, 80, 12)).toBe(164);
    expect(getResponsiveGridColumnWidth(1044, 6, 80, 16.8)).toBe(160);
    expect(getResponsiveGridTemplateColumns(1044, 6, 80, 16.8)).toBe(
      "repeat(auto-fit, minmax(min(100%, 160px), 160px))",
    );
  });

  it("reports zero column width before the container is measured", () => {
    expect(getResponsiveGridColumnWidth(0, 5)).toBe(0);
  });

  it("remeasures the container when layout scale changes", () => {
    let width = 747;
    const element = document.createElement("div");
    Object.defineProperty(element, "clientWidth", {
      configurable: true,
      get: () => width,
    });
    window.getComputedStyle = () => ({
      columnGap: "12px",
      getPropertyValue: () => "",
    }) as unknown as CSSStyleDeclaration;

    const { result } = renderHook(() => useResponsiveGridStyle(5));

    act(() => {
      result.current.containerRef.current = element;
      emitAppLayoutScaleChange();
    });

    expect(result.current.gridStyle.gridTemplateColumns).toBe(
      "repeat(auto-fit, minmax(min(100%, 139px), 139px))",
    );
    expect(result.current.iconOnly).toBe(false);

    width = 1000;
    act(() => {
      emitAppLayoutScaleChange();
    });

    expect(result.current.gridStyle.gridTemplateColumns).toBe(
      "repeat(auto-fit, minmax(min(100%, 190px), 190px))",
    );

    width = 345;
    act(() => {
      emitAppLayoutScaleChange();
    });

    expect(result.current.iconOnly).toBe(true);
  });
  it("falls back to equal-width columns before the container is measured", () => {
    expect(getResponsiveGridTemplateColumns(0, 5)).toBe(
      "repeat(5, minmax(0, 1fr))",
    );
  });
});

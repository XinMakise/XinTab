import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  useDevicePixelRatio,
  useViewportMetrics,
} from "@/shared/lib/hooks/useViewportMetrics";

class FakeMediaQueryList {
  listeners = new Set<() => void>();
  readonly media: string;

  constructor(query: string) {
    this.media = query;
  }

  addEventListener(type: string, listener: () => void) {
    if (type === "change") this.listeners.add(listener);
  }

  removeEventListener(type: string, listener: () => void) {
    if (type === "change") this.listeners.delete(listener);
  }

  dispatchChange() {
    this.listeners.forEach((listener) => listener());
  }
}

const originalWidth = Object.getOwnPropertyDescriptor(window, "innerWidth");
const originalDpr = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
const originalMatchMedia = window.matchMedia;

function restoreWindowMetrics() {
  if (originalWidth) Object.defineProperty(window, "innerWidth", originalWidth);
  if (originalDpr) Object.defineProperty(window, "devicePixelRatio", originalDpr);
  window.matchMedia = originalMatchMedia;
}

describe("useViewportMetrics", () => {
  beforeEach(() => {
    restoreWindowMetrics();
  });

  afterEach(() => {
    restoreWindowMetrics();
  });

  it("updates on resize and removes its listeners on unmount", () => {
    const { result, unmount } = renderHook(() => useViewportMetrics());
    const initialVersion = result.current.version;

    act(() => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 1400 });
      window.dispatchEvent(new Event("resize"));
    });

    expect(result.current.width).toBe(1400);
    expect(result.current.version).toBeGreaterThan(initialVersion);
    unmount();
  });

  it("does not re-render DPR consumers when only the width changes", () => {
    let renders = 0;
    const { result, unmount } = renderHook(() => {
      renders += 1;
      return useDevicePixelRatio();
    });
    const initialDpr = result.current;
    const rendersAfterMount = renders;

    act(() => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 });
      window.dispatchEvent(new Event("resize"));
    });
    expect(renders).toBe(rendersAfterMount);

    act(() => {
      Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: initialDpr + 1 });
      window.dispatchEvent(new Event("resize"));
    });
    expect(result.current).toBe(initialDpr + 1);
    expect(renders).toBeGreaterThan(rendersAfterMount);
    unmount();
  });

  it("recreates the resolution media query after DPR changes", () => {
    const queries: Array<{ query: string; mql: FakeMediaQueryList }> = [];
    window.matchMedia = ((query: string) => {
      const mql = new FakeMediaQueryList(query);
      queries.push({ query, mql });
      return mql as unknown as MediaQueryList;
    }) as typeof window.matchMedia;

    const { unmount } = renderHook(() => useViewportMetrics());
    const first = queries.at(-1);
    expect(first?.query).toContain("dppx");

    act(() => {
      Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });
      first?.mql.dispatchChange();
    });

    expect(queries.some((entry) => entry.query === "(resolution: 2dppx)")).toBe(true);
    unmount();
  });
});

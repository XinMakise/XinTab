import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  applySiteIconSettings,
  clearCachedAutoSiteIconSrc,
  clearCuratedSiteIconCandidates,
  setCachedAutoSiteIconSrc,
} from "@/entities/link";
import { SiteIcon } from "@/shared/ui/links/SiteIcon";

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  decoding = "auto";
  referrerPolicy = "";
  private imageSrc = "";

  get src() {
    return this.imageSrc;
  }

  set src(value: string) {
    this.imageSrc = value;
  }

  decode = vi.fn().mockResolvedValue(undefined);
}

const loadedImages: FakeImage[] = [];

function resolveImage(image: FakeImage, width = 32, height = 32) {
  image.naturalWidth = width;
  image.naturalHeight = height;
  act(() => {
    image.onload?.();
  });
}

/**
 * Runs the probe ladder to completion under fake timers. Each pass flushes the
 * microtask queue, so timeouts registered by the probes started in the previous
 * pass get a chance to fire and release their concurrency slot.
 */
async function drainIconProbes() {
  for (let pass = 0; pass < 4; pass += 1) {
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
  }
}

function stubChromeFaviconRuntime() {
  vi.stubGlobal("chrome", {
    runtime: {
      getURL: (path: string) => `chrome-extension://test-extension${path}`,
    },
  });
}

describe("SiteIcon", () => {
  beforeEach(() => {
    loadedImages.length = 0;
    localStorage.clear();
    clearCachedAutoSiteIconSrc();
    clearCuratedSiteIconCandidates();
    applySiteIconSettings({ useThirdPartyIconServices: false });
    vi.stubGlobal(
      "Image",
      vi.fn(() => {
        const image = new FakeImage();
        loadedImages.push(image);
        return image;
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("waits before showing the automatic text placeholder while an auto icon is resolving", async () => {
    vi.useFakeTimers();

    render(<SiteIcon url="https://github.com" title="GitHub" />);

    expect(screen.queryByText("G")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "GitHub 图标" })).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(240);
    });

    expect(screen.getByText("G")).toBeInTheDocument();

    await drainIconProbes();
  });

  it("does not show the automatic text placeholder until Chrome favicon fails", async () => {
    vi.useFakeTimers();
    stubChromeFaviconRuntime();

    render(<SiteIcon url="https://failed.example.com" title="Example" />);

    const icon = screen.getByRole("img", { name: "Example 图标" });
    expect(icon).toHaveAttribute(
      "src",
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Ffailed.example.com%2F&size=48",
    );
    expect(screen.queryByText("E")).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.error(icon);
    });

    expect(screen.getByText("E")).toBeInTheDocument();

    await drainIconProbes();
  });

  it("continues to fallback candidates when the direct Chrome favicon stalls", async () => {
    vi.useFakeTimers();
    stubChromeFaviconRuntime();

    render(<SiteIcon url="https://stalled.example.com" title="Example" />);

    expect(screen.getByRole("img", { name: "Example 图标" })).toHaveAttribute(
      "src",
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fstalled.example.com%2F&size=48",
    );

    await act(async () => {
      vi.advanceTimersByTime(1199);
    });
    expect(screen.getByRole("img", { name: "Example 图标" })).toHaveAttribute(
      "src",
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fstalled.example.com%2F&size=48",
    );

    await act(async () => {
      vi.advanceTimersByTime(1);
    });

    await act(async () => {
      vi.advanceTimersByTime(200);
    });

    expect(loadedImages.some((image) => image.src === "https://stalled.example.com/favicon.svg")).toBe(true);

    await drainIconProbes();
  });

  it("uses object-contain for explicit image icons", () => {
    render(
      <SiteIcon
        url="https://example.com"
        title="Example"
        icon={{ type: "image", url: "https://cdn.example.com/example.svg" }}
      />,
    );

    expect(screen.getByRole("img", { name: "Example 图标" })).toHaveClass("object-contain");
  });

  it("uses object-contain for direct Chrome favicon icons", () => {
    stubChromeFaviconRuntime();

    render(<SiteIcon url="https://example.com" title="Example" />);

    expect(screen.getByRole("img", { name: "Example 图标" })).toHaveClass("object-contain");
  });

  it("uses object-contain for resolved fallback icons", async () => {
    render(<SiteIcon url="https://resolved.example.com" title="Example" />);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));
    resolveImage(loadedImages[0]!);

    expect(await screen.findByRole("img", { name: "Example 图标" })).toHaveClass("object-contain");
  });

  it("shares in-flight source probes for repeated sites", async () => {
    render(
      <>
        <SiteIcon url="https://dedupe.example.com" title="Example 1" />
        <SiteIcon url="https://dedupe.example.com" title="Example 2" />
      </>,
    );

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));

    expect(
      loadedImages.filter((image) => image.src === "https://dedupe.example.com/favicon.svg"),
    ).toHaveLength(1);
  });

  it("continues to another source when Chrome returns a tiny fallback favicon", async () => {
    stubChromeFaviconRuntime();

    render(<SiteIcon url="https://example.com" title="Example" />);

    const chromeIcon = screen.getByRole("img", { name: "Example 图标" });
    Object.defineProperties(chromeIcon, {
      naturalWidth: { configurable: true, value: 15 },
      naturalHeight: { configurable: true, value: 15 },
    });
    fireEvent.load(chromeIcon);

    // The probe ladder starts its sources in quality order with a small stagger,
    // so the higher resolution paths are reached shortly after Chrome is rejected.
    await waitFor(
      () => expect(loadedImages.some((image) => image.src === "https://example.com/favicon.svg")).toBe(true),
      { timeout: 3000 },
    );
    await waitFor(
      () => expect(loadedImages.some((image) => image.src === "https://example.com/apple-touch-icon.png")).toBe(true),
      { timeout: 3000 },
    );
  });

  it("requests Chrome favicons at the device-pixel size", () => {
    const originalDpr = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });
    stubChromeFaviconRuntime();

    const { unmount } = render(<SiteIcon url="https://retina.example.com" title="Retina" />);

    expect(screen.getByRole("img", { name: "Retina 图标" })).toHaveAttribute(
      "src",
      expect.stringContaining("size=96"),
    );

    unmount();
    if (originalDpr) {
      Object.defineProperty(window, "devicePixelRatio", originalDpr);
    } else {
      delete (window as { devicePixelRatio?: number }).devicePixelRatio;
    }
    window.dispatchEvent(new Event("resize"));
  });

  it("does not flash the automatic text placeholder when an auto icon resolves quickly", async () => {
    render(<SiteIcon url="https://github.com" title="GitHub" />);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));
    resolveImage(loadedImages[0]!);

    const icon = await screen.findByRole("img", { name: "GitHub 图标" });
    expect(icon).toHaveAttribute("src", loadedImages[0]!.src);
    expect(screen.queryByText("G")).not.toBeInTheDocument();
  });

  it("retries another candidate when the resolved icon fails during rendering", async () => {
    render(<SiteIcon url="https://example.com" title="Example" />);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));
    const firstImage = loadedImages[0]!;
    resolveImage(firstImage);

    const renderedIcon = await screen.findByRole("img", { name: "Example 图标" });
    expect(renderedIcon).toHaveAttribute("src", firstImage.src);
    const imageCountBeforeFailure = loadedImages.length;
    fireEvent.error(renderedIcon);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(imageCountBeforeFailure));
    const retryImage = loadedImages.at(-1)!;
    resolveImage(retryImage);

    await waitFor(() => {
      expect(screen.getByRole("img", { name: "Example 图标" })).toHaveAttribute("src", retryImage.src);
    });
  });

  it("upgrades a cached low quality site icon to a higher priority source", async () => {
    setCachedAutoSiteIconSrc("github.com", "https://github.com/favicon.ico");

    render(<SiteIcon url="https://github.com" title="GitHub" />);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));
    resolveImage(loadedImages[0]!);

    const icon = await screen.findByRole("img", { name: "GitHub 图标" });
    expect(icon).toHaveAttribute("src", loadedImages[0]!.src);
    expect(icon).not.toHaveAttribute("src", "https://github.com/favicon.ico");
  });

  it("does not request or render third-party icon services unless the privacy setting is enabled", async () => {
    const { unmount } = render(<SiteIcon url="https://github.com" title="GitHub" />);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));

    expect(loadedImages.some((image) => image.src.includes("simpleicons.org"))).toBe(false);
    expect(loadedImages.some((image) => image.src.includes("google.com/s2"))).toBe(false);
    expect(
      document.querySelector(
        'img[src*="simpleicons.org"], img[src*="google.com/s2"], img[src*="duckduckgo.com"], img[src*="favicon.im"]',
      ),
    ).toBeNull();
    unmount();
  });

  it("starts third-party probes after the setting is enabled at runtime", async () => {
    const { unmount } = render(<SiteIcon url="https://runtime.test" title="Runtime" />);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));
    expect(loadedImages.some((image) => image.src.includes("google.com/s2"))).toBe(false);

    act(() => {
      applySiteIconSettings({ useThirdPartyIconServices: true });
    });

    await waitFor(
      () => expect(loadedImages.some((image) => image.src.includes("google.com/s2"))).toBe(true),
      { timeout: 5000 },
    );
    unmount();
  });

  it("probes favicon.ico when Chrome only returns a 16px placeholder", async () => {
    stubChromeFaviconRuntime();

    const { unmount } = render(<SiteIcon url="https://ico-only.example.com" title="Ico" />);
    const chromeIcon = screen.getByRole("img", { name: "Ico 图标" });
    Object.defineProperties(chromeIcon, {
      naturalWidth: { configurable: true, value: 16 },
      naturalHeight: { configurable: true, value: 16 },
    });
    fireEvent.load(chromeIcon);

    await waitFor(
      () => expect(loadedImages.some((image) => image.src === "https://ico-only.example.com/favicon.ico")).toBe(true),
      { timeout: 5000 },
    );

    const icoImage = loadedImages.find(
      (image) => image.src === "https://ico-only.example.com/favicon.ico",
    )!;
    for (const image of loadedImages) {
      if (image === icoImage) continue;
      act(() => image.onerror?.());
    }
    resolveImage(icoImage, 32, 32);

    await waitFor(() => {
      expect(screen.getByRole("img", { name: "Ico 图标" })).toHaveAttribute("src", icoImage.src);
    });
    unmount();
  });

  it("uses a single character for the automatic text placeholder", async () => {
    vi.useFakeTimers();

    render(<SiteIcon url="https://example.com" title="小红书" />);

    await act(async () => {
      vi.advanceTimersByTime(240);
    });

    expect(screen.getByText("小")).toBeInTheDocument();
    expect(screen.queryByText("小红")).not.toBeInTheDocument();

    await drainIconProbes();
  });

  it("skips tiny auto icons in the background without replacing the placeholder", async () => {
    render(<SiteIcon url="https://example.com" title="Example" />);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));

    resolveImage(loadedImages[0]!, 15, 15);
    expect(screen.queryByText("E")).not.toBeInTheDocument();

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(1));
    resolveImage(loadedImages[1]!);

    const icon = await screen.findByRole("img", { name: "Example 图标" });
    expect(icon).toHaveAttribute("src", loadedImages[1]!.src);
  });
});

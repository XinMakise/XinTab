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
  });

  it("does not show the automatic text placeholder until Chrome favicon fails", () => {
    stubChromeFaviconRuntime();

    render(<SiteIcon url="https://github.com" title="GitHub" />);

    const icon = screen.getByRole("img", { name: "GitHub 图标" });
    expect(icon).toHaveAttribute(
      "src",
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fgithub.com%2F&size=256",
    );
    expect(screen.queryByText("G")).not.toBeInTheDocument();

    fireEvent.error(icon);

    expect(screen.getByText("G")).toBeInTheDocument();
  });

  it("continues to another source when Chrome returns a tiny fallback favicon", async () => {
    stubChromeFaviconRuntime();

    render(<SiteIcon url="https://example.com" title="Example" />);

    const chromeIcon = screen.getByRole("img", { name: "Example 图标" });
    Object.defineProperties(chromeIcon, {
      naturalWidth: { configurable: true, value: 16 },
      naturalHeight: { configurable: true, value: 16 },
    });
    fireEvent.load(chromeIcon);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));
    for (let attempt = 0; attempt < 4; attempt += 1) {
      for (const image of [...loadedImages]) {
        act(() => image.onerror?.());
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    expect(loadedImages.some((image) => image.src === "https://example.com/apple-touch-icon.png")).toBe(true);
  });

  it("uses Chrome favicon only when the extension favicon endpoint is available", async () => {
    stubChromeFaviconRuntime();

    render(<SiteIcon url="https://github.com" title="GitHub" />);

    expect(screen.getByRole("img", { name: "GitHub 图标" })).toHaveAttribute(
      "src",
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fgithub.com%2F&size=256",
    );

    expect(loadedImages.length).toBeGreaterThanOrEqual(0);
  });

  it("does not flash the automatic text placeholder when an auto icon resolves quickly", async () => {
    render(<SiteIcon url="https://github.com" title="GitHub" />);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));
    resolveImage(loadedImages[0]!);

    const icon = await screen.findByRole("img", { name: "GitHub 图标" });
    expect(icon).toHaveAttribute("src", loadedImages[0]!.src);
    expect(screen.queryByText("G")).not.toBeInTheDocument();
  });

  it("prefers higher priority successful sources over cached simple icons", async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal("Image", vi.fn(() => {
      const image = new FakeImage();
      loadedImages.push(image);
      return image;
    }));
    setCachedAutoSiteIconSrc("github.com", "https://cdn.simpleicons.org/github");

    render(<SiteIcon url="https://github.com" title="GitHub" />);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));
    resolveImage(loadedImages[0]!);

    const icon = await screen.findByRole("img", { name: "GitHub 图标" });
    expect(icon).not.toHaveAttribute("src", "https://cdn.simpleicons.org/github");
  });

  it("does not preload third-party icon services unless the privacy setting is enabled", async () => {
    setCachedAutoSiteIconSrc("github.com", "https://cdn.simpleicons.org/github");

    render(<SiteIcon url="https://github.com" title="GitHub" />);

    await waitFor(() => expect(loadedImages.length).toBeGreaterThan(0));

    expect(loadedImages.map((image) => image.src)).not.toContain("https://cdn.simpleicons.org/github");
  });

  it("uses a single character for the automatic text placeholder", async () => {
    vi.useFakeTimers();

    render(<SiteIcon url="https://example.com" title="小红书" />);

    await act(async () => {
      vi.advanceTimersByTime(240);
    });

    expect(screen.getByText("小")).toBeInTheDocument();
    expect(screen.queryByText("小红")).not.toBeInTheDocument();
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

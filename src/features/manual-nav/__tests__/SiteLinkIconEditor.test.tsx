import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  applySiteIconSettings,
  clearCachedAutoSiteIconSrc,
  clearCuratedSiteIconCandidates,
} from "@/entities/link";
import { SiteLinkIconEditor } from "@/features/manual-nav/ui/SiteLinkIconEditor";

vi.mock("@/shared/ui/links/SiteIcon", () => ({
  SiteIcon: () => null,
}));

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

describe("SiteLinkIconEditor", () => {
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
  });

  it("revalidates candidates when the third-party setting changes after mount", async () => {
    render(
      <SiteLinkIconEditor
        url="https://settings.example.com"
        title="Settings"
        onChange={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(loadedImages.some((image) => image.src === "https://settings.example.com/favicon.svg")).toBe(true);
    });
    expect(loadedImages.some((image) => image.src.includes("google.com/s2"))).toBe(false);

    act(() => {
      applySiteIconSettings({ useThirdPartyIconServices: true });
    });

    await waitFor(() => {
      expect(loadedImages.some((image) => image.src.includes("google.com/s2"))).toBe(true);
    });
  });
});

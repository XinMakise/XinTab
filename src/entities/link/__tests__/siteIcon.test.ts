import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildAutoSiteIconCandidates,
  clearCuratedSiteIconCandidates,
  clearCachedAutoSiteIconSrc,
  getAutoSiteIconCacheKey,
  getCachedAutoSiteIconSrc,
  isAutoSiteIconUpgradeProbed,
  isCacheableAutoSiteIconSrc,
  isHighResolutionAutoSiteIconSrc,
  isSelectableResolvedAutoSiteIconImage,
  isUsableAutoSiteIconImage,
  getAutoSiteIconSourcePriority,
  markAutoSiteIconUpgradeProbed,
  normalizeSiteIconSettings,
  registerCuratedSiteIconCandidates,
  selectAutoSiteIconUpgradeCandidates,
  setCachedAutoSiteIconSrc,
} from "@/entities/link";

beforeEach(() => {
  localStorage.clear();
  clearCachedAutoSiteIconSrc();
  clearCuratedSiteIconCandidates();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubChromeFaviconRuntime() {
  vi.stubGlobal("chrome", {
    runtime: {
      getURL: (path: string) => `chrome-extension://test-extension${path}`,
    },
  });
}

describe("siteIcon", () => {
  it("builds multiple auto icon candidates for a site url", () => {
    const candidates = buildAutoSiteIconCandidates("github.com", { useThirdPartyIconServices: true });

    expect(candidates).toContain("https://github.com/favicon.ico");
    expect(candidates).toContain("https://www.google.com/s2/favicons?domain=github.com&sz=128");
    expect(candidates).toContain("https://icons.duckduckgo.com/ip3/github.com.ico");
    expect(candidates).toContain("https://favicon.im/github.com?larger=true&throw-error-on-404=true");
    expect(candidates).toContain("https://cdn.simpleicons.org/github");
    expect(candidates).not.toContain("https://logo.clearbit.com/github.com");
    expect(candidates.indexOf("https://github.com/favicon.ico")).toBeLessThan(
      candidates.indexOf("https://cdn.simpleicons.org/github"),
    );
  });

  it("does not include third-party favicon services by default", () => {
    const candidates = buildAutoSiteIconCandidates("https://example.com/path");

    expect(candidates).toContain("https://example.com/favicon.svg");
    expect(candidates).toContain("https://example.com/apple-touch-icon.png");
    expect(candidates).toContain("https://example.com/favicon-32x32.png");
    expect(candidates).toContain("https://example.com/favicon.ico");
    expect(candidates.some((candidate) => candidate.includes("google.com/s2"))).toBe(false);
    expect(candidates.some((candidate) => candidate.includes("favicon.im"))).toBe(false);
    expect(candidates.some((candidate) => candidate.includes("cdn.simpleicons.org"))).toBe(false);
  });

  it("offers high resolution origin paths before the low resolution ico", () => {
    const candidates = buildAutoSiteIconCandidates("https://example.com/path");

    expect(candidates.indexOf("https://example.com/favicon.svg")).toBeLessThan(
      candidates.indexOf("https://example.com/apple-touch-icon.png"),
    );
    expect(candidates.indexOf("https://example.com/apple-touch-icon.png")).toBeLessThan(
      candidates.indexOf("https://example.com/android-chrome-192x192.png"),
    );
    expect(candidates.indexOf("https://example.com/android-chrome-192x192.png")).toBeLessThan(
      candidates.indexOf("https://example.com/android-chrome-512x512.png"),
    );
    expect(candidates.indexOf("https://example.com/android-chrome-512x512.png")).toBeLessThan(
      candidates.indexOf("https://example.com/favicon-32x32.png"),
    );
    expect(candidates.indexOf("https://example.com/favicon-32x32.png")).toBeLessThan(
      candidates.indexOf("https://example.com/favicon.ico"),
    );
  });

  it("tries first-party icon paths before third-party favicon services when they are enabled", () => {
    const candidates = buildAutoSiteIconCandidates("https://example.com/path", { useThirdPartyIconServices: true });

    expect(candidates).toContain("https://example.com/favicon.svg");
    expect(candidates).toContain("https://example.com/apple-touch-icon.png");
    expect(candidates).toContain("https://example.com/favicon-32x32.png");
    expect(candidates).toContain("https://example.com/favicon.ico");
    expect(candidates).toContain("https://www.google.com/s2/favicons?domain_url=https%3A%2F%2Fexample.com&sz=128");
    expect(candidates).toContain("https://favicon.im/example.com?larger=true&throw-error-on-404=true");
    expect(candidates.indexOf("https://example.com/favicon.svg")).toBeLessThan(
      candidates.indexOf("https://www.google.com/s2/favicons?domain_url=https%3A%2F%2Fexample.com&sz=128"),
    );
    expect(candidates.indexOf("https://example.com/favicon.ico")).toBeLessThan(
      candidates.indexOf("https://favicon.im/example.com?larger=true&throw-error-on-404=true"),
    );
    expect(candidates).toContain("https://icons.duckduckgo.com/ip3/example.com.ico");
  });

  it("uses Chrome's favicon endpoint before remote favicon services", () => {
    stubChromeFaviconRuntime();

    const candidates = buildAutoSiteIconCandidates("https://example.com/path", { useThirdPartyIconServices: true });
    const chromeFavicon =
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fexample.com%2Fpath&size=128";
    const chromeRootFavicon =
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fexample.com&size=128";
    const chromeWwwFavicon =
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fwww.example.com&size=128";

    expect(candidates).toContain(chromeFavicon);
    expect(candidates).toContain(chromeRootFavicon);
    expect(candidates).toContain(chromeWwwFavicon);
    expect(candidates.indexOf(chromeFavicon)).toBeLessThan(
      candidates.indexOf("https://cdn.simpleicons.org/example"),
    );
    expect(candidates.indexOf(chromeFavicon)).toBeLessThan(
      candidates.indexOf("https://favicon.im/example.com?larger=true&throw-error-on-404=true"),
    );
  });

  it("requests Chrome favicons at the device-pixel size so retina icons stay sharp", () => {
    stubChromeFaviconRuntime();

    const defaultCandidates = buildAutoSiteIconCandidates("https://example.com");
    expect(defaultCandidates.find((candidate) => candidate.includes("/_favicon/"))).toContain("size=128");

    const retinaCandidates = buildAutoSiteIconCandidates("https://example.com", { chromeFaviconSize: 72 });
    expect(retinaCandidates.find((candidate) => candidate.includes("/_favicon/"))).toContain("size=96");

    const clampedLarge = buildAutoSiteIconCandidates("https://example.com", { chromeFaviconSize: 9999 });
    expect(clampedLarge.find((candidate) => candidate.includes("/_favicon/"))).toContain("size=256");

    const clampedSmall = buildAutoSiteIconCandidates("https://example.com", { chromeFaviconSize: 1 });
    expect(clampedSmall.find((candidate) => candidate.includes("/_favicon/"))).toContain("size=32");
  });

  it("builds Chrome favicon candidates from a stable page url without query or hash", () => {
    stubChromeFaviconRuntime();

    const candidates = buildAutoSiteIconCandidates("https://web.telegram.org/k/#/im?foo=bar");
    const chromeFavicons = candidates.filter((candidate) => candidate.startsWith("chrome-extension://test-extension/_favicon/"));

    expect(chromeFavicons[0]).toBe(
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fweb.telegram.org%2Fk%2F&size=128",
    );
    expect(chromeFavicons).toContain(
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fweb.telegram.org&size=128",
    );
    expect(chromeFavicons).toContain(
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Ftelegram.org&size=128",
    );
    expect(chromeFavicons).toContain(
      "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fwww.telegram.org&size=128",
    );
  });

  it("includes apex-domain fallback candidates for subdomains", () => {
    const candidates = buildAutoSiteIconCandidates("https://docs.github.com/en", { useThirdPartyIconServices: true });

    expect(candidates).toContain("https://docs.github.com/favicon.svg");
    expect(candidates).toContain("https://docs.github.com/favicon.ico");
    expect(candidates).toContain("https://github.com/favicon.svg");
    expect(candidates).toContain("https://github.com/favicon.ico");
    expect(candidates).toContain("https://www.google.com/s2/favicons?domain=docs.github.com&sz=128");
    expect(candidates).toContain("https://www.google.com/s2/favicons?domain=github.com&sz=128");
  });

  it("keeps curated catalog icons ahead of guessed site paths", () => {
    registerCuratedSiteIconCandidates([
      {
        url: "https://github.com",
        iconUrl: "https://xintab-site-catalog.pages.dev/v1/icons/github.svg",
      },
    ]);

    expect(buildAutoSiteIconCandidates("https://github.com")[0]).toBe(
      "https://xintab-site-catalog.pages.dev/v1/icons/github.svg",
    );
    expect(buildAutoSiteIconCandidates("https://github.com")).toContain("https://github.com/favicon.svg");
  });

  it("does not send private hosts to third-party icon services", () => {
    const candidates = buildAutoSiteIconCandidates("http://192.168.1.1/admin", {
      useThirdPartyIconServices: true,
    });

    expect(candidates).not.toContain("http://192.168.1.1/favicon.ico");
    expect(candidates.some((candidate) => candidate.startsWith("http://192.168.1.1/"))).toBe(false);
    expect(candidates.some((candidate) => candidate.includes("favicon.im"))).toBe(false);
    expect(candidates.some((candidate) => candidate.includes("google.com/s2"))).toBe(false);
    expect(candidates.some((candidate) => candidate.includes("duckduckgo.com"))).toBe(false);
  });

  it("does not send private IPv6 hosts to third-party icon services", () => {
    for (const url of ["http://[::1]/admin", "http://[fd00::1]/", "http://[::ffff:192.168.1.1]/"]) {
      const candidates = buildAutoSiteIconCandidates(url, {
        useThirdPartyIconServices: true,
      });

      expect(candidates.some((candidate) => candidate.includes("google.com/s2"))).toBe(false);
      expect(candidates.some((candidate) => candidate.includes("favicon.im"))).toBe(false);
      expect(candidates.some((candidate) => candidate.includes("simpleicons.org"))).toBe(false);
    }
  });

  it("normalizes malformed site icon settings back to privacy-safe defaults", () => {
    expect(
      normalizeSiteIconSettings({ useThirdPartyIconServices: "true" as unknown as boolean }),
    ).toEqual({ useThirdPartyIconServices: true });
  });

  it("does not mark generic fallback services as cacheable successes", () => {
    expect(isCacheableAutoSiteIconSrc("https://favicon.im/github.com?larger=true&throw-error-on-404=true")).toBe(true);
    expect(isCacheableAutoSiteIconSrc("https://github.com/favicon.ico")).toBe(true);
    expect(isCacheableAutoSiteIconSrc("https://www.google.com/s2/favicons?domain=github.com&sz=128")).toBe(false);
    expect(isCacheableAutoSiteIconSrc("https://icons.duckduckgo.com/ip3/github.com.ico")).toBe(false);
    expect(isCacheableAutoSiteIconSrc("https://cdn.simpleicons.org/github")).toBe(false);
    expect(
      isCacheableAutoSiteIconSrc(
        "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fgithub.com%2F&size=128",
      ),
    ).toBe(false);
  });

  it("orders icon sources by quality priority", () => {
    expect(getAutoSiteIconSourcePriority("https://github.com/favicon.svg")).toBeLessThan(
      getAutoSiteIconSourcePriority("https://github.com/apple-touch-icon.png"),
    );
    expect(getAutoSiteIconSourcePriority("https://github.com/apple-touch-icon.png")).toBeLessThan(
      getAutoSiteIconSourcePriority("https://github.com/android-chrome-192x192.png"),
    );
    expect(getAutoSiteIconSourcePriority("https://github.com/android-chrome-192x192.png")).toBeLessThan(
      getAutoSiteIconSourcePriority("https://github.com/favicon-32x32.png"),
    );
    expect(getAutoSiteIconSourcePriority("https://github.com/favicon-32x32.png")).toBeLessThan(
      getAutoSiteIconSourcePriority(
        "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fgithub.com%2F&size=128",
      ),
    );
    expect(
      getAutoSiteIconSourcePriority(
        "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fgithub.com%2F&size=128",
      ),
    ).toBeLessThan(getAutoSiteIconSourcePriority("https://github.com/favicon.ico"));
    expect(getAutoSiteIconSourcePriority("https://github.com/favicon.ico")).toBeLessThan(
      getAutoSiteIconSourcePriority("https://www.google.com/s2/favicons?domain=github.com&sz=128"),
    );
    expect(getAutoSiteIconSourcePriority("https://www.google.com/s2/favicons?domain=github.com&sz=128")).toBeLessThan(
      getAutoSiteIconSourcePriority("https://icons.duckduckgo.com/ip3/github.com.ico"),
    );
    expect(getAutoSiteIconSourcePriority("https://icons.duckduckgo.com/ip3/github.com.ico")).toBeLessThan(
      getAutoSiteIconSourcePriority("https://favicon.im/github.com?larger=true&throw-error-on-404=true"),
    );
    expect(getAutoSiteIconSourcePriority("https://favicon.im/github.com?larger=true&throw-error-on-404=true")).toBeLessThan(
      getAutoSiteIconSourcePriority("https://cdn.simpleicons.org/github"),
    );
  });

  it("flags vector and touch icon sources as high resolution", () => {
    expect(isHighResolutionAutoSiteIconSrc("https://github.com/favicon.svg")).toBe(true);
    expect(isHighResolutionAutoSiteIconSrc("https://github.com/apple-touch-icon.png")).toBe(true);
    expect(isHighResolutionAutoSiteIconSrc("https://github.com/android-chrome-192x192.png")).toBe(true);
    expect(isHighResolutionAutoSiteIconSrc("https://github.com/favicon-32x32.png")).toBe(true);
    expect(isHighResolutionAutoSiteIconSrc("https://github.com/favicon.ico")).toBe(false);
    expect(isHighResolutionAutoSiteIconSrc("https://cdn.simpleicons.org/github")).toBe(false);
  });

  it("limits first-party candidates to the current host and registrable domain, best quality first", () => {
    expect(buildAutoSiteIconCandidates("https://docs.github.com/en")).toEqual([
      "https://docs.github.com/favicon.svg",
      "https://github.com/favicon.svg",
      "https://docs.github.com/apple-touch-icon.png",
      "https://github.com/apple-touch-icon.png",
      "https://docs.github.com/android-chrome-192x192.png",
      "https://github.com/android-chrome-192x192.png",
      "https://docs.github.com/android-chrome-512x512.png",
      "https://github.com/android-chrome-512x512.png",
      "https://docs.github.com/favicon-32x32.png",
      "https://github.com/favicon-32x32.png",
      "https://docs.github.com/favicon.ico",
      "https://github.com/favicon.ico",
    ]);
  });

  it("does not generate insecure HTTP first-party image candidates", () => {
    const candidates = buildAutoSiteIconCandidates("http://example.com/path");

    expect(candidates.some((candidate) => candidate.startsWith("http://"))).toBe(false);
    expect(candidates.filter((candidate) => candidate.includes("example.com/")).every(
      (candidate) => candidate.startsWith("https://"),
    )).toBe(true);
  });

  it("treats tiny auto-loaded icons as low quality when better candidates remain", () => {
    expect(isUsableAutoSiteIconImage(15, 15)).toBe(false);
    expect(isUsableAutoSiteIconImage(16, 16)).toBe(true);
    expect(isUsableAutoSiteIconImage(32, 32)).toBe(true);
  });

  it("rejects Google S2 default fallback icons from user-selectable candidates", () => {
    const googleCandidate = "https://www.google.com/s2/favicons?domain=missing.example&sz=128";

    expect(isSelectableResolvedAutoSiteIconImage(googleCandidate, 16, 16)).toBe(false);
    expect(isSelectableResolvedAutoSiteIconImage(googleCandidate, 64, 64)).toBe(true);
    expect(isSelectableResolvedAutoSiteIconImage("https://github.com/favicon.ico", 16, 16)).toBe(true);
  });

  describe("selectAutoSiteIconUpgradeCandidates", () => {
    const candidates = [
      "https://github.com/favicon.svg",
      "https://github.com/apple-touch-icon.png",
      "https://github.com/android-chrome-192x192.png",
      "https://github.com/favicon.ico",
      "https://www.google.com/s2/favicons?domain=github.com&sz=128",
    ];

    it("only returns sources strictly better than the icon already on screen", () => {
      expect(
        selectAutoSiteIconUpgradeCandidates(candidates, {
          currentSrc: "https://github.com/favicon.ico",
          limit: 5,
        }),
      ).toEqual([
        "https://github.com/favicon.svg",
        "https://github.com/apple-touch-icon.png",
        "https://github.com/android-chrome-192x192.png",
      ]);
    });

    it("never probes Chrome's own endpoint again", () => {
      const chromeSrc =
        "chrome-extension://test-extension/_favicon/?pageUrl=https%3A%2F%2Fgithub.com%2F&size=128";

      expect(
        selectAutoSiteIconUpgradeCandidates([chromeSrc, "https://github.com/favicon.svg"], {
          currentSrc: chromeSrc,
          limit: 5,
        }),
      ).toEqual(["https://github.com/favicon.svg"]);
    });

    it("honours the probe limit and the excluded list", () => {
      expect(
        selectAutoSiteIconUpgradeCandidates(candidates, {
          limit: 2,
          exclude: ["https://github.com/favicon.svg"],
        }),
      ).toEqual([
        "https://github.com/apple-touch-icon.png",
        "https://github.com/android-chrome-192x192.png",
      ]);
    });

    it("returns nothing when no source can beat the current one", () => {
      expect(
        selectAutoSiteIconUpgradeCandidates(candidates, {
          currentSrc: "https://github.com/favicon.svg",
        }),
      ).toEqual([]);
    });
  });

  it("uses normalized hostname as the cache key", () => {
    expect(getAutoSiteIconCacheKey("https://www.github.com/openai")).toBe("github.com");
    expect(getAutoSiteIconCacheKey("not a url")).toBe("not a url");
  });

  it("persists successful icon sources in the local cache", () => {
    expect(getCachedAutoSiteIconSrc("github.com")).toBeUndefined();

    setCachedAutoSiteIconSrc("github.com", "https://www.google.com/s2/favicons?domain=github.com&sz=64");

    expect(getCachedAutoSiteIconSrc("github.com")).toBe(
      "https://www.google.com/s2/favicons?domain=github.com&sz=64",
    );
  });

  it("allows refreshing cached source when a better source is found", () => {
    setCachedAutoSiteIconSrc("github.com", "https://icons.duckduckgo.com/ip3/github.com.ico");
    setCachedAutoSiteIconSrc("github.com", "https://github.com/favicon.ico");

    expect(getCachedAutoSiteIconSrc("github.com")).toBe(
      "https://github.com/favicon.ico",
    );
  });

  it("remembers that the upgrade probe already ran for a host", () => {
    expect(isAutoSiteIconUpgradeProbed("github.com")).toBe(false);

    markAutoSiteIconUpgradeProbed("github.com");

    expect(isAutoSiteIconUpgradeProbed("github.com")).toBe(true);
    expect(getCachedAutoSiteIconSrc("github.com")).toBeUndefined();
  });

  it("keeps the resolved source when the probe marker is written", () => {
    setCachedAutoSiteIconSrc("github.com", "https://github.com/favicon.svg");
    markAutoSiteIconUpgradeProbed("github.com");

    expect(getCachedAutoSiteIconSrc("github.com")).toBe("https://github.com/favicon.svg");
    expect(isAutoSiteIconUpgradeProbed("github.com")).toBe(true);
  });

  it("treats a cached source as already probed", () => {
    setCachedAutoSiteIconSrc("github.com", "https://github.com/favicon.svg");

    expect(isAutoSiteIconUpgradeProbed("github.com")).toBe(true);
  });

  it("persists both the source and the probe marker in one entry", () => {
    setCachedAutoSiteIconSrc("persisted.example", "https://persisted.example/favicon.svg");

    const raw = JSON.parse(localStorage.getItem("xintab:auto-site-icon-cache:v4") ?? "{}");
    expect(raw["persisted.example"]).toEqual({
      src: "https://persisted.example/favicon.svg",
      probed: true,
    });
  });
});

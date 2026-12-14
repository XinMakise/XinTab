import { describe, expect, it } from "vitest";

import {
  getComparableSiteUrl,
  getSiteIconTextLayout,
  getSuggestedSiteIconText,
  getSuggestedSiteTitle,
  isCustomSiteTitle,
  isSameSiteUrl,
  normalizeSiteLinkIcon,
  normalizeSiteUrl,
} from "@/entities/link";

describe("siteLinks", () => {
  it("normalizes bare domains into https urls", () => {
    expect(normalizeSiteUrl("github.com")).toBe("https://github.com");
    expect(normalizeSiteUrl(" https://openai.com ")).toBe("https://openai.com");
    expect(normalizeSiteUrl("")).toBe("");
  });

  it("validates and canonicalizes urls before they are stored", () => {
    expect(normalizeSiteUrl("HTTPS://Example.com/Path")).toBe("https://example.com/Path");
    expect(normalizeSiteUrl("localhost:3000")).toBe("https://localhost:3000");
    expect(normalizeSiteUrl("example.com:8443/app")).toBe("https://example.com:8443/app");
    expect(normalizeSiteUrl("javascript:alert(1)")).toBe("");
    expect(normalizeSiteUrl("ftp://example.com")).toBe("");
    expect(normalizeSiteUrl("not a valid url")).toBe("");
  });

  it("keeps local file bookmarks instead of rejecting them", () => {
    expect(normalizeSiteUrl("file:///C:/Users/Xin/notes.html")).toBe(
      "file:///C:/Users/Xin/notes.html",
    );
    expect(normalizeSiteUrl("D:\\图库\\动漫图\\index.html")).toBe(
      "file:///D:/%E5%9B%BE%E5%BA%93/%E5%8A%A8%E6%BC%AB%E5%9B%BE/index.html",
    );
  });

  it("compares local file urls by path", () => {
    expect(isSameSiteUrl("file:///C:/a.html", "file:///C:/A.html")).toBe(true);
    expect(isSameSiteUrl("file:///C:/a.html", "file:///C:/b.html")).toBe(false);
    expect(getComparableSiteUrl("file:///C:/a.html")).toBe("file:///c:/a.html");
  });

  it("uses the file name as the title for local pages", () => {
    expect(getSuggestedSiteTitle("file:///D:/docs/my-page.html")).toBe("my-page");
  });

  it("builds comparable keys without scheme, www, or trailing slashes", () => {
    expect(getComparableSiteUrl("https://www.Example.com/")).toBe("https://example.com/");
    expect(getComparableSiteUrl("http://example.com/path/")).toBe("https://example.com/path");
    expect(getComparableSiteUrl("not a valid url")).toBe("");
  });

  it("compares equivalent site urls while preserving page-level differences", () => {
    expect(isSameSiteUrl("https://github.com", "https://www.github.com/")).toBe(true);
    expect(isSameSiteUrl("http://github.com", "https://github.com/")).toBe(true);
    expect(isSameSiteUrl("https://github.com/issues", "https://github.com/pulls")).toBe(false);
    expect(isSameSiteUrl("https://example.com/#/a", "https://example.com/#/b")).toBe(false);
    expect(isSameSiteUrl("", "")).toBe(false);
  });

  it("detects whether a title differs from the suggested site title", () => {
    expect(isCustomSiteTitle("github", "https://github.com")).toBe(false);
    expect(isCustomSiteTitle("GitHub Docs", "https://github.com")).toBe(true);
    expect(isCustomSiteTitle("", "https://github.com")).toBe(false);
  });

  it("builds readable fallback text for icon badges", () => {
    expect(getSuggestedSiteIconText("GitHub")).toBe("G");
    expect(getSuggestedSiteIconText("Notion Docs")).toBe("ND");
    expect(getSuggestedSiteIconText("收藏夹")).toBe("收藏");
  });

  it("uses compact typography for wide glyph icon text", () => {
    const chinese = getSiteIconTextLayout("收藏");
    const english = getSiteIconTextLayout("ND");

    expect(chinese.fontScale).toBeLessThan(english.fontScale);
    expect(chinese.letterSpacing).toBe("-0.08em");
    expect(chinese.fontWeight).toBe(700);
  });

  it("normalizes preset and text icon configs", () => {
    expect(
      normalizeSiteLinkIcon({ type: "preset", name: "globe", color: "0f766e" }),
    ).toEqual({
      type: "preset",
      name: "globe",
      color: "#0F766E",
    });

    expect(
      normalizeSiteLinkIcon({ type: "text", text: "gh", color: "#2563eb" }),
    ).toEqual({
      type: "text",
      text: "GH",
      color: "#2563EB",
    });

    expect(normalizeSiteLinkIcon({ type: "text", text: "   " })).toBeUndefined();
  });

  it("keeps http(s) remote icons and rejects other schemes", () => {
    expect(
      normalizeSiteLinkIcon({ type: "image", url: "https://cdn.example.com/icon.png" }),
    ).toEqual({ type: "image", url: "https://cdn.example.com/icon.png" });

    // img-src 已放行 http，站点只给 http 图标时不该被丢掉。
    expect(
      normalizeSiteLinkIcon({ type: "image", url: "http://cdn.example.com/icon.png" }),
    ).toEqual({ type: "image", url: "http://cdn.example.com/icon.png" });

    expect(
      normalizeSiteLinkIcon({ type: "image", url: "ftp://cdn.example.com/icon.png" }),
    ).toBeUndefined();
    expect(
      normalizeSiteLinkIcon({ type: "image", url: "javascript:alert(1)" }),
    ).toBeUndefined();
  });
});


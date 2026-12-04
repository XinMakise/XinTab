import { describe, expect, it } from "vitest";

import {
  buildSearchUrl,
  isValidSearchEngineUrlTemplate,
  normalizeSearchSettings,
} from "@/features/search/lib/searchEngines";

describe("searchEngines", () => {
  it("accepts only HTTP(S) templates containing the query placeholder", () => {
    expect(isValidSearchEngineUrlTemplate("https://example.com/?q={query}")).toBe(true);
    expect(isValidSearchEngineUrlTemplate("javascript:{query}")).toBe(false);
    expect(isValidSearchEngineUrlTemplate("https://example.com/search")).toBe(false);
  });

  it("filters malformed, duplicate, and preset-colliding custom engines", () => {
    const normalized = normalizeSearchSettings({
      activeEngineId: "custom",
      customEngines: [
        { id: "bing", name: "Override", urlTemplate: "https://override.test/?q={query}" },
        { id: "custom", name: "Custom", urlTemplate: "https://example.com/?q={query}" },
        { id: "custom", name: "Duplicate", urlTemplate: "https://duplicate.test/?q={query}" },
        { id: "unsafe", name: "Unsafe", urlTemplate: "data:text/html,{query}" },
      ],
      showSearchBar: false,
    });

    expect(normalized.activeEngineId).toBe("custom");
    expect(normalized.customEngines).toEqual([
      {
        id: "custom",
        name: "Custom",
        urlTemplate: "https://example.com/?q={query}",
        isPreset: false,
      },
    ]);
    expect(normalized.showSearchBar).toBe(false);
  });

  it("replaces every placeholder and falls back from unsafe templates", () => {
    expect(buildSearchUrl({
      id: "multi",
      name: "Multi",
      urlTemplate: "https://example.com/{query}?q={query}",
    }, "react hooks")).toBe("https://example.com/react%20hooks?q=react%20hooks");

    expect(buildSearchUrl({
      id: "unsafe",
      name: "Unsafe",
      urlTemplate: "javascript:{query}",
    }, "react")).toBe("https://www.bing.com/search?q=react");
  });
});

import { describe, expect, it } from "vitest";

import { searchSiteCandidates } from "@/features/site-candidates";
import type { SiteCandidateCatalog } from "@/features/site-candidates";

const catalog: SiteCandidateCatalog = {
  schemaVersion: 1,
  catalogVersion: "test",
  updatedAt: "2026-05-25T00:00:00+08:00",
  locale: "zh-CN",
  categories: [
    { id: "ai", name: "AI 工具", priority: 10 },
    { id: "dev", name: "开发编程", priority: 20 },
  ],
  sites: [
    {
      id: "chatgpt",
      title: "ChatGPT",
      url: "https://chatgpt.com",
      categoryIds: ["ai"],
      tags: ["AI", "写作"],
      aliases: ["OpenAI"],
      priority: 10,
      reviewedAt: "2026-05-25",
    },
    {
      id: "deepseek",
      title: "DeepSeek",
      url: "https://chat.deepseek.com",
      categoryIds: ["ai"],
      tags: ["中文"],
      aliases: ["深度求索"],
      priority: 20,
      reviewedAt: "2026-05-25",
    },
    {
      id: "github",
      title: "GitHub",
      url: "https://github.com",
      categoryIds: ["dev"],
      tags: ["代码"],
      priority: 30,
      reviewedAt: "2026-05-25",
    },
  ],
};

describe("searchSiteCandidates", () => {
  it("matches by title, domain, tag, and alias", () => {
    expect(searchSiteCandidates({ catalog, query: "openai" }).map((item) => item.id)).toEqual([
      "chatgpt",
    ]);
    expect(searchSiteCandidates({ catalog, query: "deepseek" }).map((item) => item.id)).toEqual([
      "deepseek",
    ]);
    expect(searchSiteCandidates({ catalog, query: "代码" }).map((item) => item.id)).toEqual([
      "github",
    ]);
  });

  it("filters by catalog category", () => {
    expect(searchSiteCandidates({ catalog, query: "", categoryId: "ai" }).map((item) => item.id))
      .toEqual(["chatgpt", "deepseek"]);

    expect(searchSiteCandidates({ catalog, query: "", categoryId: "dev" }).map((item) => item.id))
      .toEqual(["github"]);
  });
});

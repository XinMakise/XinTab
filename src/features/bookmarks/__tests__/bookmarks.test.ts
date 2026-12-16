import { afterEach, describe, expect, it } from "vitest";

import { getBookmarkOverview } from "@/features/bookmarks/lib/bookmarks";
import type { ChromeBookmarkNode } from "@/shared/browser/chrome";

function installChromeTree(tree: ChromeBookmarkNode[]) {
  Object.defineProperty(globalThis, "chrome", {
    value: {
      bookmarks: {
        getTree: (callback: (nodes: ChromeBookmarkNode[]) => void) => callback(tree),
      },
    },
    configurable: true,
    writable: true,
  });
}

function folder(id: string, title: string, children: ChromeBookmarkNode[] = []): ChromeBookmarkNode {
  return { id, title, children };
}

function bookmark(id: string, title: string, url: string): ChromeBookmarkNode {
  return { id, title, url };
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "chrome");
});

describe("getBookmarkOverview", () => {
  it("跳过空的顶层系统文件夹（书签栏 / 其他书签）", async () => {
    // Chrome 的书签树始终包含这两个文件夹，新 profile 里它们完全是空的。
    installChromeTree([
      folder("0", "", [folder("1", "书签栏"), folder("2", "其他书签")]),
    ]);

    const { categories } = await getBookmarkOverview({ includeEmpty: true });

    expect(categories).toEqual([]);
  });

  it("顶层文件夹有内容时正常成为分类，空的另一个仍被跳过", async () => {
    installChromeTree([
      folder("0", "", [
        folder("1", "书签栏", [bookmark("10", "GitHub", "https://github.com")]),
        folder("2", "其他书签"),
      ]),
    ]);

    const { categories } = await getBookmarkOverview({ includeEmpty: true });

    expect(categories.map((category) => category.name)).toEqual(["书签栏"]);
    expect(categories[0]?.links).toHaveLength(1);
  });

  it("用户新建的空子文件夹仍然保留（刷新后不消失）", async () => {
    installChromeTree([
      folder("0", "", [
        folder("1", "书签栏", [folder("100", "工作")]),
        folder("2", "其他书签"),
      ]),
    ]);

    const { categories } = await getBookmarkOverview({ includeEmpty: true });
    const names = categories.map((category) => category.name);

    expect(names).toHaveLength(2);
    expect(names).toContain("书签栏");
    expect(names).toContain("工作");
  });

  it("includeEmpty=false 时过滤掉空分类", async () => {
    installChromeTree([
      folder("0", "", [
        folder("1", "书签栏", [
          bookmark("10", "GitHub", "https://github.com"),
          folder("100", "工作"),
        ]),
      ]),
    ]);

    const { categories } = await getBookmarkOverview();

    expect(categories.map((category) => category.name)).toEqual(["书签栏"]);
  });
});

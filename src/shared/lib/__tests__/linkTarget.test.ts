import { describe, expect, it } from "vitest";

import {
  getLinkDisplayUrl,
  getLinkTargetKind,
  getLocalFilePathDisplay,
  isLocalFileUrl,
  requiresExtensionNavigation,
  toLocalFileUrl,
} from "@/shared/lib/linkTarget";

describe("linkTarget", () => {
  it("converts windows, unc and posix paths into file urls", () => {
    expect(toLocalFileUrl("C:\\Users\\Xin\\a b.html")).toBe("file:///C:/Users/Xin/a%20b.html");
    expect(toLocalFileUrl("D:/图库/动漫图/index.html")).toBe(
      "file:///D:/%E5%9B%BE%E5%BA%93/%E5%8A%A8%E6%BC%AB%E5%9B%BE/index.html",
    );
    expect(toLocalFileUrl("\\\\server\\share\\a.html")).toBe("file://server/share/a.html");
    expect(toLocalFileUrl("\\\\?\\C:\\Users\\a.html")).toBe("file:///C:/Users/a.html");
    expect(toLocalFileUrl("/Users/xin/a.html")).toBe("file:///Users/xin/a.html");
    expect(toLocalFileUrl("file:///C:/a.html")).toBe("file:///C:/a.html");
  });

  it("does not mistake normal urls for local paths", () => {
    expect(toLocalFileUrl("https://example.com/a.html")).toBeNull();
    expect(toLocalFileUrl("example.com/a.html")).toBeNull();
    // 站内路径没有扩展名，不能当成文件
    expect(toLocalFileUrl("/search")).toBeNull();
    expect(toLocalFileUrl("localhost:3000")).toBeNull();
  });

  it("classifies targets that chrome refuses to open from an anchor", () => {
    expect(getLinkTargetKind("https://example.com")).toBe("web");
    expect(getLinkTargetKind("mailto:a@b.com")).toBe("web");
    expect(getLinkTargetKind("file:///C:/a.html")).toBe("local");
    expect(getLinkTargetKind("C:\\Users\\Xin\\a.html")).toBe("local");
    expect(getLinkTargetKind("chrome://extensions")).toBe("privileged");
    expect(getLinkTargetKind("view-source:https://example.com")).toBe("privileged");

    expect(isLocalFileUrl("D:\\a.html")).toBe(true);
    expect(requiresExtensionNavigation("file:///C:/a.html")).toBe(true);
    expect(requiresExtensionNavigation("chrome://settings")).toBe(true);
    expect(requiresExtensionNavigation("https://example.com")).toBe(false);
  });

  it("shows readable local paths instead of encoded file urls", () => {
    expect(getLocalFilePathDisplay("file:///D:/%E5%9B%BE%E5%BA%93/%E5%8A%A8%E6%BC%AB%E5%9B%BE/x.html")).toBe(
      "D:/图库/动漫图/x.html",
    );
    expect(getLinkDisplayUrl("file:///C:/Users/Xin/a%20b.html")).toBe("C:/Users/Xin/a b.html");
    expect(getLinkDisplayUrl("https://www.example.com/path")).toBe("example.com/path");
    expect(getLocalFilePathDisplay("https://example.com")).toBeNull();
  });
});

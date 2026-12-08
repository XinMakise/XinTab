import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LinkCardContent } from "@/shared/ui/links/LinkCardContent";
import {
  LINK_CARD_ICON_ONLY_SIZE,
  shouldUseIconOnlyLinkCard,
} from "@/shared/ui/links/linkCardLayout";


describe("link card layout", () => {
  it("switches to icon-only mode before text becomes too narrow", () => {
    expect(shouldUseIconOnlyLinkCard(80)).toBe(true);
    expect(shouldUseIconOnlyLinkCard(81)).toBe(false);
    expect(shouldUseIconOnlyLinkCard(96, 96)).toBe(true);
    expect(shouldUseIconOnlyLinkCard(97, 96)).toBe(false);
  });

  it("uses a fixed square size for icon-only cards", () => {
    expect(LINK_CARD_ICON_ONLY_SIZE).toBe(65.333);
  });

  it("reports no icon-only layout before the card is measured", () => {
    expect(shouldUseIconOnlyLinkCard(0)).toBe(false);
  });
});

describe("LinkCardContent", () => {
  it("opens site links in the current tab by default", async () => {
    render(
      <LinkCardContent
        link={{
          id: "github",
          title: "GitHub",
          url: "https://github.com",
        }}
      />,
    );

    const link = screen.getByRole("link", { name: /GitHub/i });
    expect(link).not.toHaveAttribute("target");
    expect(link).toHaveAttribute("href", "https://github.com");

    // 冲刷 SiteIcon 首次挂载时异步加载图标设置的 Promise,避免状态更新落在 act 之外
    await act(async () => {});
  });

  it("strips the scheme and www prefix from the displayed domain", async () => {
    render(
      <LinkCardContent
        link={{ id: "gh", title: "GitHub", url: "https://www.github.com" }}
      />,
    );

    expect(screen.getByText("github.com")).toBeInTheDocument();

    await act(async () => {});
  });

  it("omits the action buttons when no handlers are provided", async () => {
    render(
      <LinkCardContent
        link={{ id: "gh", title: "GitHub", url: "https://github.com" }}
      />,
    );

    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    await act(async () => {});
  });
});

describe("LinkCardContent local files", () => {
  afterEach(() => {
    delete (globalThis as { chrome?: unknown }).chrome;
  });

  it("shows the decoded local path instead of the raw file url", async () => {
    render(
      <LinkCardContent
        link={{
          id: "notes",
          title: "我的笔记",
          url: "file:///D:/%E5%9B%BE%E5%BA%93/a.html",
        }}
      />,
    );

    expect(screen.getByText("D:/图库/a.html")).toBeInTheDocument();

    await act(async () => {});
  });

  it("opens local files through the tabs api because anchors are blocked", async () => {
    const create = vi.fn(
      (_props: { url: string; active?: boolean }, callback?: (tab: unknown) => void) => {
        callback?.({});
      },
    );
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { id: "test-extension" },
      tabs: { create },
      extension: {
        isAllowedFileSchemeAccess: (callback?: (isAllowed: boolean) => void) => {
          callback?.(true);
          return Promise.resolve(true);
        },
      },
    };

    render(
      <LinkCardContent
        link={{ id: "notes", title: "我的笔记", url: "file:///D:/a.html" }}
      />,
    );

    fireEvent.click(screen.getByRole("link", { name: /我的笔记/i }));

    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]?.[0]).toMatchObject({ url: "file:///D:/a.html" });
  });
});

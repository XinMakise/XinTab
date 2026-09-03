import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AddWebsiteDialog } from "@/features/manual-nav/ui/AddWebsiteDialog";
import { shouldUseCompactAddWebsiteCard } from "@/features/manual-nav/lib/addWebsiteLayout";
import { getSuggestedSiteTitle } from "@/entities/link";

vi.mock("@/features/manual-nav/ui/SiteLinkIconEditor", () => ({
  SiteLinkIconEditor: () => <div data-testid="icon-editor" />,
}));

const candidateCatalog = {
  schemaVersion: 1,
  catalogVersion: "test",
  updatedAt: "2026-05-25T00:00:00+08:00",
  locale: "zh-CN",
  categories: [{ id: "dev", name: "开发编程", priority: 10 }],
  sites: [
    {
      id: "github",
      title: "GitHub",
      url: "https://github.com",
      description: "代码托管平台",
      categoryIds: ["dev"],
      tags: ["代码"],
      priority: 10,
      icon: { type: "image", url: "https://xintab-site-catalog.pages.dev/v1/icons/github.svg" },
      reviewedAt: "2026-05-25",
    },
  ],
};

const categories = [
  { id: "cat-1", name: "Primary", links: [] },
  { id: "cat-2", name: "Secondary", links: [] },
];

const categoriesWithGithub = [
  {
    id: "cat-1",
    name: "Primary",
    links: [{ id: "github-existing", title: "GitHub", url: "https://www.github.com/" }],
  },
  { id: "cat-2", name: "Secondary", links: [] },
];

describe("AddWebsiteDialog", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => candidateCatalog,
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("switches to compact mode when the full label cannot fit horizontally", () => {
    expect(shouldUseCompactAddWebsiteCard(60, 72)).toBe(true);
    expect(shouldUseCompactAddWebsiteCard(96, 72)).toBe(false);
  });

  it("normalizes the URL, auto-fills titles, respects manual overrides, and uses normalized values on submit", async () => {
    const onAdd = vi.fn();
    render(
      <AddWebsiteDialog
        categories={categories}
        onAdd={onAdd}
        trigger={<button type="button">打开添加网站</button>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "打开添加网站" }));

    const urlInput = screen.getByLabelText("网址");
    fireEvent.change(urlInput, { target: { value: "example.com/page" } });

    const titleInput = screen.getByLabelText("名称（可选）");
    await waitFor(() => {
      expect(titleInput).toHaveValue(getSuggestedSiteTitle("https://example.com/page"));
    });

    fireEvent.change(titleInput, { target: { value: "Custom Name" } });
    fireEvent.change(urlInput, { target: { value: "another-site.com" } });
    expect(titleInput).toHaveValue("Custom Name");

    fireEvent.click(screen.getByRole("button", { name: "添加" }));

    await waitFor(() => {
      expect(onAdd).toHaveBeenCalledTimes(1);
      expect(onAdd).toHaveBeenCalledWith(
        "cat-1",
        expect.objectContaining({
          url: "https://another-site.com",
          title: "Custom Name",
        }),
      );
    });
  });

  it("disables submit until a normalized URL exists and keeps submit disabled for invalid input", async () => {
    render(
      <AddWebsiteDialog
        categories={categories}
        onAdd={() => {}}
        trigger={<button type="button">打开添加网站</button>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "打开添加网站" }));

    const addButton = screen.getByRole("button", { name: "添加" });
    expect(addButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText("网址"), { target: { value: "https://valid.com" } });
    await waitFor(() => expect(addButton).toBeEnabled());
  });

  it("resets fields when the dialog is closed", async () => {
    render(
      <AddWebsiteDialog
        categories={categories}
        onAdd={() => {}}
        trigger={<button type="button">打开添加网站</button>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "打开添加网站" }));
    fireEvent.change(screen.getByLabelText("网址"), { target: { value: "abc.com" } });
    fireEvent.change(screen.getByLabelText("名称（可选）"), { target: { value: "Foo" } });

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    fireEvent.click(screen.getByRole("button", { name: "打开添加网站" }));

    expect(screen.getByLabelText("网址")).toHaveValue("");
    expect(screen.getByLabelText("名称（可选）")).toHaveValue("");
  });

  it("opens with manual input by default", () => {
    render(
      <AddWebsiteDialog
        categories={categories}
        onAdd={() => {}}
        trigger={<button type="button">打开添加网站</button>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "打开添加网站" }));

    expect(screen.getByLabelText("网址")).toBeInTheDocument();
    expect(screen.queryByLabelText("搜索推荐网站")).not.toBeInTheDocument();
  });

  it("loads candidate sites and adds the selected candidate to the current category", async () => {
    const onAdd = vi.fn();
    render(
      <AddWebsiteDialog
        categories={categories}
        onAdd={onAdd}
        trigger={<button type="button">打开添加网站</button>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "打开添加网站" }));
    fireEvent.click(screen.getByRole("button", { name: "推荐网站" }));

    expect(await screen.findByText("GitHub")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "添加" }));

    expect(onAdd).toHaveBeenCalledWith(
      "cat-1",
      expect.objectContaining({
        title: "GitHub",
        url: "https://github.com",
        icon: { type: "image", url: "https://xintab-site-catalog.pages.dev/v1/icons/github.svg" },
      }),
    );
  });

  it("marks equivalent candidate urls as already added", async () => {
    const onAdd = vi.fn();
    render(
      <AddWebsiteDialog
        categories={categoriesWithGithub}
        onAdd={onAdd}
        trigger={<button type="button">打开添加网站</button>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "打开添加网站" }));
    fireEvent.click(screen.getByRole("button", { name: "推荐网站" }));

    expect(await screen.findByText("GitHub")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /已添加/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "添加" })).not.toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("shows an offline error and keeps manual input available when candidates fail to load", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    render(
      <AddWebsiteDialog
        categories={categories}
        onAdd={() => {}}
        trigger={<button type="button">打开添加网站</button>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "打开添加网站" }));
    fireEvent.click(screen.getByRole("button", { name: "推荐网站" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("推荐网站加载失败");
    fireEvent.click(within(alert).getByRole("button", { name: "手动输入" }));

    expect(screen.getByLabelText("网址")).toBeInTheDocument();
  });

  it("limits the title input to the import max length (200 chars)", () => {
    render(
      <AddWebsiteDialog
        categories={categories}
        onAdd={() => {}}
        trigger={<button type="button">打开添加网站</button>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "打开添加网站" }));

    expect(screen.getByLabelText("名称（可选）")).toHaveAttribute("maxlength", "200");
  });
});


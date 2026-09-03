import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EditLinkDialog } from "@/features/manual-nav/ui/EditLinkDialog";
import { getSuggestedSiteTitle } from "@/entities/link";
import { applySiteIconSettings, defaultSiteIconSettings } from "@/entities/link";
import type { SiteLink } from "@/shared/types/link";

const baseLink: SiteLink = {
  id: "link-1",
  title: "original",
  url: "https://original.com",
};

function stubImageLoading(results: Record<string, { ok?: boolean; width?: number; height?: number }>) {
  class MockImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 0;
    naturalHeight = 0;
    decoding = "auto";
    referrerPolicy = "";
    decode = vi.fn().mockResolvedValue(undefined);

    set src(value: string) {
      const result = results[value] ?? { ok: false };
      window.setTimeout(() => {
        if (result.ok === false) {
          this.onerror?.();
          return;
        }

        this.naturalWidth = result.width ?? 64;
        this.naturalHeight = result.height ?? 64;
        this.onload?.();
      }, 0);
    }
  }

  vi.stubGlobal("Image", MockImage);
}

function ControlledEditLinkDialog({
  link = baseLink,
  onSave,
}: {
  link?: SiteLink;
  onSave: (link: SiteLink) => void;
}) {
  const [open, setOpen] = useState(true);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        重新打开
      </button>
      <EditLinkDialog link={link} open={open} onOpenChange={setOpen} onSave={onSave} />
    </>
  );
}

describe("EditLinkDialog", () => {
  beforeEach(() => {
    window.localStorage.clear();
    applySiteIconSettings(defaultSiteIconSettings());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("normalizes url changes, auto-fills title when not manually edited, and keeps manual overrides", async () => {
    const onSave = vi.fn();
    render(<ControlledEditLinkDialog onSave={onSave} />);

    const urlInput = screen.getByLabelText("网址");
    const titleInput = screen.getByLabelText("名称");

    fireEvent.change(urlInput, { target: { value: "example.com/page" } });
    await waitFor(() => {
      expect(titleInput).toHaveValue(getSuggestedSiteTitle("https://example.com/page"));
    });

    fireEvent.change(titleInput, { target: { value: "Hand Tuned" } });
    fireEvent.change(urlInput, { target: { value: "another-site.com" } });
    expect(titleInput).toHaveValue("Hand Tuned");

    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        ...baseLink,
        title: "Hand Tuned",
        url: "https://another-site.com",
        icon: undefined,
      });
    });
  });

  it("disables save when the url is cleared", () => {
    render(<ControlledEditLinkDialog onSave={() => {}} />);

    const saveButton = screen.getByRole("button", { name: "保存" });
    expect(saveButton).toBeEnabled();

    fireEvent.change(screen.getByLabelText("网址"), { target: { value: "" } });

    expect(saveButton).toBeDisabled();
  });

  it("limits the title input to the import max length (200 chars)", () => {
    render(<ControlledEditLinkDialog onSave={() => {}} />);

    expect(screen.getByLabelText("名称")).toHaveAttribute("maxlength", "200");
  });

  it("restores the original values after close and reopen", async () => {
    render(<ControlledEditLinkDialog onSave={() => {}} />);

    fireEvent.change(screen.getByLabelText("网址"), { target: { value: "changed.com" } });
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "Changed" } });

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    fireEvent.click(screen.getByRole("button", { name: "重新打开" }));

    await waitFor(() => {
      expect(screen.getByLabelText("网址")).toHaveValue(baseLink.url);
      expect(screen.getByLabelText("名称")).toHaveValue(baseLink.title);
    });
  });

  it("saves a selected auto icon candidate as a fixed image icon", async () => {
    applySiteIconSettings({ useThirdPartyIconServices: true });
    stubImageLoading({
      "https://github.com/apple-touch-icon.png": { width: 180, height: 180 },
      "https://github.com/favicon.ico": { ok: false },
      "https://www.google.com/s2/favicons?domain_url=https%3A%2F%2Fgithub.com&sz=128": { width: 16, height: 16 },
      "https://www.google.com/s2/favicons?domain=github.com&sz=128": { width: 16, height: 16 },
      "https://favicon.im/github.com?larger=true&throw-error-on-404=true": { width: 64, height: 64 },
      "https://cdn.simpleicons.org/github": { width: 64, height: 64 },
    });
    const onSave = vi.fn();
    render(
      <ControlledEditLinkDialog
        link={{ ...baseLink, title: "GitHub", url: "https://github.com" }}
        onSave={onSave}
      />,
    );

    await waitFor(() => {
      expect(screen.queryByText("正在获取可用图标...")).not.toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "选择Google图标" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "选择网站图标" })).toHaveLength(1);

    const faviconCandidates = await screen.findAllByRole("button", { name: "选择网站图标" });
    fireEvent.click(faviconCandidates[0]);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          icon: {
            type: "image",
            url: "https://github.com/apple-touch-icon.png",
          },
        }),
      );
    });
  });
});



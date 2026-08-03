import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LinkCard } from "@/shared/ui/links/LinkCard";
import {
  LINK_CARD_ICON_ONLY_SIZE,
  shouldUseIconOnlyLinkCard,
} from "@/shared/ui/links/linkCardLayout";


describe("LinkCard", () => {
  it("switches to icon-only mode before text becomes too narrow", () => {
    expect(shouldUseIconOnlyLinkCard(80)).toBe(true);
    expect(shouldUseIconOnlyLinkCard(81)).toBe(false);
    expect(shouldUseIconOnlyLinkCard(96, 96)).toBe(true);
    expect(shouldUseIconOnlyLinkCard(97, 96)).toBe(false);
  });

  it("uses a fixed square size for icon-only cards", () => {
    expect(LINK_CARD_ICON_ONLY_SIZE).toBe(65.333);
  });


  it("opens site links in the current tab by default", () => {
    render(
      <LinkCard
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
  });
});

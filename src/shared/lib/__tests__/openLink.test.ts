import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleLinkClick } from "@/shared/lib/openLink";

type FakeClickEvent = {
  prevented: boolean;
  defaultPrevented: boolean;
  preventDefault: () => void;
};

function createClickEvent(): FakeClickEvent {
  const event: FakeClickEvent = {
    prevented: false,
    defaultPrevented: false,
    preventDefault: () => {
      event.prevented = true;
      event.defaultPrevented = true;
    },
  };
  return event;
}

let openSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
});

afterEach(() => {
  vi.useRealTimers();
  openSpy.mockRestore();
  delete (globalThis as { chrome?: unknown }).chrome;
});

describe("handleLinkClick", () => {
  it("leaves ordinary web links to the browser", () => {
    const event = createClickEvent();

    expect(handleLinkClick(event, "https://example.com")).toBe(false);
    expect(event.prevented).toBe(false);
  });

  it("intercepts local files, which chrome blocks on anchors", () => {
    const event = createClickEvent();

    expect(handleLinkClick(event, "file:///C:/Users/Xin/notes.html")).toBe(true);
    expect(event.prevented).toBe(true);
  });

  it("intercepts privileged protocols such as chrome://", () => {
    const event = createClickEvent();

    expect(handleLinkClick(event, "chrome://extensions")).toBe(true);
    expect(event.prevented).toBe(true);
  });

  it("defers when a parent already handled the click", () => {
    const event = createClickEvent();
    event.preventDefault();

    expect(handleLinkClick(event, "file:///C:/a.html")).toBe(false);
  });
});

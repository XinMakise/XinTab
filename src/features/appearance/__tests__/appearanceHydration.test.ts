import { beforeEach, describe, expect, it, vi } from "vitest";

const storageGetMock = vi.fn();
const storageSetMock = vi.fn();
const getBackgroundImageDataUrlMock = vi.fn();

vi.mock("@/shared/browser/storage", () => ({
  storage: {
    get: (...args: Parameters<typeof storageGetMock>) => storageGetMock(...args),
    set: (...args: Parameters<typeof storageSetMock>) => storageSetMock(...args),
    remove: vi.fn(),
  },
}));

vi.mock("@/features/appearance/lib/backgroundImageStore", () => ({
  APPEARANCE_BG_KEY: "appearance_bg",
  getBackgroundImageDataUrl: (...args: Parameters<typeof getBackgroundImageDataUrlMock>) =>
    getBackgroundImageDataUrlMock(...args),
  setBackgroundImageDataUrl: vi.fn(),
  removeBackgroundImage: vi.fn(),
}));

import { defaultAppearance, persistAppearance } from "@/features/appearance";

describe("appearance hydration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageGetMock.mockRejectedValue(new Error("read failed"));
    getBackgroundImageDataUrlMock.mockResolvedValue(null);
  });

  it("does not overwrite stored appearance when hydration fails", async () => {
    await expect(
      persistAppearance(defaultAppearance(), { backgroundImageDataUrl: null }),
    ).rejects.toThrow("read failed");

    expect(storageSetMock).not.toHaveBeenCalled();
  });
});

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LayoutSettingsPanel } from "@/features/settings/ui/LayoutSettingsPanel";
import { Accordion } from "@/shared/ui/primitives/accordion";

const { toastMock, persistAppearanceMock, storageGetMock, storageSetMock } = vi.hoisted(() => ({
  toastMock: vi.fn(),
  persistAppearanceMock: vi.fn(),
  storageGetMock: vi.fn(),
  storageSetMock: vi.fn(),
}));

vi.mock("@/shared/ui/primitives/use-toast", () => ({
  toast: toastMock,
}));

vi.mock("@/features/appearance", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/appearance")>();
  return {
    ...actual,
    persistAppearance: persistAppearanceMock,
  };
});

vi.mock("@/shared/browser/storage", () => ({
  storage: {
    get: storageGetMock,
    set: storageSetMock,
  },
}));

function renderLayoutSettingsPanel() {
  return render(
    <Accordion type="single" collapsible defaultValue="layout">
      <LayoutSettingsPanel
        layout="all"
        onLayoutChange={vi.fn()}
        maxVisibleRows={3}
        onMaxVisibleRowsChange={vi.fn()}
        columnsPerRow={5}
        onColumnsPerRowChange={vi.fn()}
      />
    </Accordion>,
  );
}

describe("LayoutSettingsPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageGetMock.mockResolvedValue(null);
    storageSetMock.mockResolvedValue(undefined);
    persistAppearanceMock.mockResolvedValue(undefined);
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("shows a destructive toast when saving appearance settings fails", async () => {
    persistAppearanceMock.mockRejectedValueOnce(new Error("存储配额不足"));
    renderLayoutSettingsPanel();

    // 第一个 combobox 是“布局方式”，第二个是“卡片密度”。
    const densityTrigger = screen.getAllByRole("combobox")[1];
    if (!densityTrigger) throw new Error("卡片密度 Select 未渲染");
    expect(within(densityTrigger).getByText("标准")).toBeInTheDocument();

    fireEvent.keyDown(densityTrigger, { key: "ArrowDown" });
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "紧凑" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("option", { name: "紧凑" }));

    await waitFor(() => {
      expect(toastMock).toHaveBeenCalledWith({
        title: "外观设置保存失败",
        description: "存储配额不足",
        variant: "destructive",
      });
    });
  });
});

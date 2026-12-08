import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FloatingSettingsTrigger } from "@/features/settings/ui/FloatingSettingsTrigger";
import { SettingsSheet } from "@/features/settings/ui/SettingsSheet";
import type {
  BookmarksSettingsSheetModel,
  ManualSettingsSheetModel,
} from "@/features/settings";
import { SEARCH_SETTINGS_KEY, defaultSearchSettings } from "@/features/search";
import { applySiteIconSettings, SITE_ICON_SETTINGS_KEY } from "@/entities/link";

const { storageGetMock, storageSetMock } = vi.hoisted(() => ({
  storageGetMock: vi.fn(),
  storageSetMock: vi.fn(),
}));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.mock("@/features/appearance/ui/AppearancePanel", () => ({
  AppearancePanel: () => <div>外观面板占位</div>,
}));

vi.mock("@/features/backup/ui/DataManagePanel", () => ({
  DataManagePanel: () => <div>数据与备份占位</div>,
}));

vi.mock("@/features/settings/ui/LayoutSettingsPanel", () => ({
  LayoutSettingsPanel: ({
    layout,
    onLayoutChange,
    onColumnsPerRowChange,
  }: {
    layout?: "top" | "left" | "all";
    onLayoutChange?: (layout: "top" | "left" | "all") => void;
    onColumnsPerRowChange?: (columns: number) => void;
  }) => (
    <div>
      <div>{`layout-${layout ?? "none"}`}</div>
      <button type="button" onClick={() => onLayoutChange?.("all")}>
        切换为全部分类纵向
      </button>
      <button type="button" onClick={() => onColumnsPerRowChange?.(4)}>
        每行卡片数改为 4
      </button>
    </div>
  ),
}));

vi.mock("@/shared/ui/primitives/use-toast", () => ({
  toast: vi.fn(),
}));

vi.mock("@/shared/browser/storage", () => ({
  storage: {
    get: storageGetMock,
    set: storageSetMock,
  },
}));

const categories = [{ id: "cat-1", name: "常用", links: [] }];

function createManualModel(
  overrides: Partial<ManualSettingsSheetModel> = {},
): ManualSettingsSheetModel {
  const manualOverrides = overrides as Partial<ManualSettingsSheetModel>;
  const base: ManualSettingsSheetModel = {
    kind: "manual",
    categoryManagement: {
      categories,
      onCreateCategory: vi.fn(),
      onDeleteCategory: vi.fn(),
      onAddLink: vi.fn(),
      onRemoveLink: vi.fn(),
      onUpdateLinkTitle: vi.fn(),
      onMoveLink: vi.fn(),
    },
    layout: {
      categoryLayout: "top",
      onCategoryLayoutChange: vi.fn(),
      maxVisibleRows: 3,
      onMaxVisibleRowsChange: vi.fn(),
      columnsPerRow: 5,
      onColumnsPerRowChange: vi.fn(),
    },
    recentVisits: {
      showRecentVisits: true,
      onShowRecentVisitsChange: vi.fn(),
      recentVisitsRows: 2,
      onRecentVisitsRowsChange: vi.fn(),
      recentVisitsCardSize: 100,
      onRecentVisitsCardSizeChange: vi.fn(),
    },
    appearance: {},
    dataManagement: {
      state: { categories },
      onImport: vi.fn(),
    },
  };

  return {
    ...base,
    ...manualOverrides,
    categoryManagement: {
      ...base.categoryManagement,
      ...manualOverrides.categoryManagement,
    },
    layout: {
      ...base.layout,
      ...manualOverrides.layout,
    },
    recentVisits: {
      ...base.recentVisits,
      ...manualOverrides.recentVisits,
    },
    appearance: {},
    dataManagement: {
      ...base.dataManagement,
      ...manualOverrides.dataManagement,
    },
  };
}

function createBookmarksModel(
  overrides: Partial<BookmarksSettingsSheetModel> = {},
): BookmarksSettingsSheetModel {
  const bookmarksOverrides = overrides as Partial<BookmarksSettingsSheetModel>;
  const base: BookmarksSettingsSheetModel = {
    kind: "bookmarks",
    categoryManagement: {
      categories,
      onCreateCategory: vi.fn(),
      onDeleteCategory: vi.fn(),
    },
    layout: {
      bookmarksLayout: "top",
      onBookmarksLayoutChange: vi.fn(),
      maxVisibleRows: 3,
      onMaxVisibleRowsChange: vi.fn(),
      columnsPerRow: 5,
      onColumnsPerRowChange: vi.fn(),
    },
    appearance: {},
  };

  return {
    ...base,
    ...bookmarksOverrides,
    categoryManagement: {
      ...base.categoryManagement,
      ...bookmarksOverrides.categoryManagement,
    },
    layout: {
      ...base.layout,
      ...bookmarksOverrides.layout,
    },
    appearance: {},
  };
}

async function openSheet(triggerName = "打开设置") {
  fireEvent.click(screen.getByRole("button", { name: triggerName }));
  await waitFor(() => {
    expect(screen.getByText("设置")).toBeInTheDocument();
  });
}

function switchSection(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

describe("SettingsSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    applySiteIconSettings({ useThirdPartyIconServices: false });
    storageGetMock.mockResolvedValue(null);
    storageSetMock.mockResolvedValue(undefined);
    globalThis.ResizeObserver = ResizeObserverMock as typeof ResizeObserver;
    HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
    HTMLElement.prototype.setPointerCapture = vi.fn();
    HTMLElement.prototype.releasePointerCapture = vi.fn();
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("lists every preference section on the homepage and defaults to appearance", async () => {
    render(
      <SettingsSheet
        model={createManualModel()}
        trigger={<button type="button">打开设置</button>}
      />,
    );

    await openSheet();

    for (const name of ["外观", "布局", "搜索", "最近访问", "站点图标", "数据与备份"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expect(await screen.findByText("外观面板占位")).toBeInTheDocument();
  });

  it("hides homepage-only sections on the bookmarks page", async () => {
    render(
      <SettingsSheet
        model={createBookmarksModel()}
        trigger={<button type="button">打开收藏设置</button>}
      />,
    );

    await openSheet("打开收藏设置");

    expect(screen.getByRole("button", { name: "外观" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "布局" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "搜索" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "最近访问" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "数据与备份" })).not.toBeInTheDocument();
  });

  it("forwards layout changes through LayoutSettingsPanel", async () => {
    const onCategoryLayoutChange = vi.fn();
    const onColumnsPerRowChange = vi.fn();

    render(
      <SettingsSheet
        model={createManualModel({
          layout: {
            categoryLayout: "top",
            onCategoryLayoutChange,
            columnsPerRow: 5,
            onColumnsPerRowChange,
          },
        })}
        trigger={<button type="button">打开设置</button>}
      />,
    );

    await openSheet();
    switchSection("布局");

    expect(await screen.findByText("layout-top")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "切换为全部分类纵向" }));
    expect(onCategoryLayoutChange).toHaveBeenCalledWith("all");

    fireEvent.click(screen.getByRole("button", { name: "每行卡片数改为 4" }));
    expect(onColumnsPerRowChange).toHaveBeenCalledWith(4);
  });

  it("forwards bookmarks layout changes through LayoutSettingsPanel", async () => {
    const onBookmarksLayoutChange = vi.fn();

    render(
      <SettingsSheet
        model={createBookmarksModel({
          layout: {
            bookmarksLayout: "top",
            onBookmarksLayoutChange,
          },
        })}
        trigger={<button type="button">打开收藏设置</button>}
      />,
    );

    await openSheet("打开收藏设置");
    switchSection("布局");

    fireEvent.click(await screen.findByRole("button", { name: "切换为全部分类纵向" }));

    expect(onBookmarksLayoutChange).toHaveBeenCalledWith("all");
  });

  it("persists search-bar visibility changes", async () => {
    render(
      <SettingsSheet
        model={createManualModel()}
        trigger={<button type="button">打开设置</button>}
      />,
    );

    await openSheet();
    switchSection("搜索");

    const switches = await screen.findAllByRole("switch");
    fireEvent.click(switches[0]);

    await waitFor(() => {
      expect(storageSetMock).toHaveBeenCalledWith(SEARCH_SETTINGS_KEY, {
        ...defaultSearchSettings(),
        showSearchBar: false,
      });
    });
  });

  it("persists search-suggestions visibility changes", async () => {
    render(
      <SettingsSheet
        model={createManualModel()}
        trigger={<button type="button">打开设置</button>}
      />,
    );

    await openSheet();
    switchSection("搜索");

    const switches = await screen.findAllByRole("switch");
    fireEvent.click(switches[1]);

    await waitFor(() => {
      expect(storageSetMock).toHaveBeenCalledWith(SEARCH_SETTINGS_KEY, {
        ...defaultSearchSettings(),
        showSearchSuggestions: false,
      });
    });
  });

  it("forwards the recent-visits toggle", async () => {
    const onShowRecentVisitsChange = vi.fn();

    render(
      <SettingsSheet
        model={createManualModel({
          recentVisits: {
            showRecentVisits: false,
            onShowRecentVisitsChange,
          },
        })}
        trigger={<button type="button">打开设置</button>}
      />,
    );

    await openSheet();
    switchSection("最近访问");

    expect(await screen.findByText("显示最近访问")).toBeInTheDocument();

    const switches = screen.getAllByRole("switch");
    fireEvent.click(switches[0]);

    expect(onShowRecentVisitsChange).toHaveBeenCalledWith(true);
  });

  it("persists third-party site icon service changes", async () => {
    render(
      <SettingsSheet
        model={createManualModel()}
        trigger={<button type="button">打开设置</button>}
      />,
    );

    await openSheet();
    switchSection("站点图标");

    expect(await screen.findByText("使用第三方图标服务")).toBeInTheDocument();

    const switches = await screen.findAllByRole("switch");
    fireEvent.click(switches[0]);

    await waitFor(() => {
      expect(storageSetMock).toHaveBeenCalledWith(SITE_ICON_SETTINGS_KEY, {
        useThirdPartyIconServices: true,
      });
    });
  });

  it("opens the sheet when using FloatingSettingsTrigger", async () => {
    render(
      <SettingsSheet
        model={createManualModel()}
        trigger={<FloatingSettingsTrigger />}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "设置" }));

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
  });
});

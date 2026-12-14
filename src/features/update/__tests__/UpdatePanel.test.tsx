import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const useUpdateCheckMock = vi.fn();

vi.mock("@/features/update/model/useUpdateCheck", () => ({
  useUpdateCheck: () => useUpdateCheckMock(),
  loadCachedUpdateState: vi.fn(async () => {}),
}));

import { UpdatePanel } from "@/features/update/ui/UpdatePanel";

const ZIP_URL =
  "https://github.com/XinMakise/XinTab/releases/download/v0.4.1.2/XinTab-v0.4.1.2.zip";

function installChrome(value: unknown) {
  Object.defineProperty(globalThis, "chrome", {
    value,
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "chrome");
  vi.restoreAllMocks();
});

const baseState = {
  status: "ready" as const,
  currentVersion: "0.4.1",
  latestVersion: "0.4.1",
  releaseUrl: "https://github.com/XinMakise/XinTab/releases/tag/v0.4.1",
  downloadUrl: null,
  publishedAt: "2026-12-08T08:16:15Z",
  checkedAt: Date.parse("2026-12-08T08:20:00Z"),
  error: null,
  errorKind: null,
  cooldownUntil: null,
  hasUpdate: false,
  checkNow: vi.fn(),
};

const updateAvailableState = {
  ...baseState,
  currentVersion: "0.4.1.1",
  latestVersion: "0.4.1.2",
  downloadUrl: ZIP_URL,
  hasUpdate: true,
};

describe("UpdatePanel", () => {
  it("says the build is up to date when the check succeeded", () => {
    useUpdateCheckMock.mockReturnValue(baseState);

    render(<UpdatePanel />);

    expect(screen.getByText("当前已是最新版本")).toBeInTheDocument();
    expect(screen.queryByText(/检查更新失败/)).not.toBeInTheDocument();
  });

  it("never claims the build is up to date while the check failed", () => {
    useUpdateCheckMock.mockReturnValue({
      ...baseState,
      status: "error",
      error: "GitHub 接口返回了 403：未登录调用每小时最多 60 次，配额已用完，约 12 分钟后重试即可。",
      errorKind: "rate-limited",
      cooldownUntil: Date.now() + 12 * 60_000,
    });

    render(<UpdatePanel />);

    expect(screen.getByText("检查更新失败：GitHub 接口被限流")).toBeInTheDocument();
    expect(screen.queryByText("当前已是最新版本")).not.toBeInTheDocument();
    // 失败时只能把上次成功的结果作为参考信息展示。
    expect(screen.getByText(/上次成功检查/)).toHaveTextContent("v0.4.1");
  });

  it("disables the manual check while cooling down", () => {
    useUpdateCheckMock.mockReturnValue({
      ...baseState,
      status: "error",
      error: "GitHub 接口返回了 403",
      errorKind: "rate-limited",
      cooldownUntil: Date.now() + 90_000,
    });

    render(<UpdatePanel />);

    const button = screen.getByRole("button", { name: /分钟后可重试/ });
    expect(button).toBeDisabled();
  });

  it("does not pretend there was a check when none ever succeeded", () => {
    useUpdateCheckMock.mockReturnValue({
      ...baseState,
      status: "idle",
      latestVersion: null,
      checkedAt: null,
    });

    render(<UpdatePanel />);

    expect(screen.getByText("还没有检查过版本信息")).toBeInTheDocument();
    expect(screen.queryByText("当前已是最新版本")).not.toBeInTheDocument();
  });

  it("reloads the extension from the panel instead of sending users to chrome://extensions", () => {
    const reload = vi.fn();
    installChrome({ runtime: { reload } });
    useUpdateCheckMock.mockReturnValue(updateAvailableState);

    render(<UpdatePanel />);
    fireEvent.click(screen.getByRole("button", { name: /重新加载扩展/ }));

    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/不能直接重载/)).not.toBeInTheDocument();
  });

  it("explains that the page cannot reload the extension when the api is missing", () => {
    installChrome({});
    useUpdateCheckMock.mockReturnValue(updateAvailableState);

    render(<UpdatePanel />);

    expect(screen.getByText(/请到 chrome:\/\/extensions 点「重新加载」/)).toBeInTheDocument();
  });

  it("downloads the release zip directly when the downloads api is available", async () => {
    const download = vi.fn().mockResolvedValue(99);
    installChrome({ downloads: { download }, runtime: { reload: vi.fn() } });
    useUpdateCheckMock.mockReturnValue(updateAvailableState);

    render(<UpdatePanel />);
    fireEvent.click(screen.getByRole("button", { name: /下载更新/ }));

    await waitFor(() => {
      expect(download).toHaveBeenCalledWith(
        expect.objectContaining({ url: ZIP_URL, filename: "XinTab-v0.4.1.2.zip" }),
        expect.any(Function),
      );
    });
    expect(await screen.findByText(/已保存到下载目录/)).toHaveTextContent("XinTab-v0.4.1.2.zip");
  });

  it("falls back to opening the release page when downloads are unavailable", () => {
    installChrome({});
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    useUpdateCheckMock.mockReturnValue(updateAvailableState);

    render(<UpdatePanel />);
    fireEvent.click(screen.getByRole("button", { name: /下载更新/ }));

    expect(open).toHaveBeenCalledWith(ZIP_URL, "_blank", "noopener,noreferrer");
  });
});

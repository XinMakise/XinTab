import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const useUpdateCheckMock = vi.fn();

vi.mock("@/features/update/model/useUpdateCheck", () => ({
  useUpdateCheck: () => useUpdateCheckMock(),
}));

import { UpdatePanel } from "@/features/update/ui/UpdatePanel";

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
});

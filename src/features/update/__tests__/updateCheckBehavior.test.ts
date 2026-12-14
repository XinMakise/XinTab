import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 更新检查的退避行为。
 *
 * 背景：GitHub 未认证 API 只有 60 次/小时/IP。此前的退避只写在模块内存里，
 * 而新标签页是全新的 JS 上下文，每开一个标签页就丢一次退避，于是限流之后
 * 每个标签页还要再打一次 API，把配额反复打满——用户看到的就是"怎么又开始限流"。
 *
 * 这里的用例专门盯住"重新加载模块（= 新标签页）后退避是否仍然生效"。
 */
const h = vi.hoisted(() => ({
  calls: 0,
  mode: "rate-limited" as "rate-limited" | "network" | "ok",
  cooldown: null as null | {
    cooldownUntil: number;
    kind: string | null;
    error: string;
    lastAttemptAt: number;
  },
}));

vi.mock("@/features/update/lib/updateCooldown", () => ({
  readUpdateCooldown: async () => h.cooldown,
  writeUpdateCooldown: async (value: typeof h.cooldown) => {
    h.cooldown = value;
  },
  clearUpdateCooldown: async () => {
    h.cooldown = null;
  },
}));

vi.mock("@/features/update/lib/updateCache", () => ({
  readUpdateCache: async () => null,
  writeUpdateCache: async () => {},
}));

vi.mock("@/features/update/lib/githubReleases", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/update/lib/githubReleases")>();
  return {
    ...actual,
    fetchLatestRelease: async () => {
      h.calls += 1;
      if (h.mode === "rate-limited") {
        throw new actual.UpdateCheckError("GitHub 接口返回了 403：配额已用完。", {
          kind: "rate-limited",
          retryAt: Date.now() + 43 * 60_000,
        });
      }
      if (h.mode === "network") {
        throw new actual.UpdateCheckError("无法连接 GitHub，请检查网络后重试。", {
          kind: "network",
        });
      }
      return {
        tag_name: "v0.9.9",
        html_url: "https://github.com/XinMakise/XinTab/releases/tag/v0.9.9",
        name: null,
        body: null,
        published_at: null,
        draft: false,
        prerelease: false,
        assets: [],
      };
    },
  };
});

beforeEach(() => {
  h.calls = 0;
  h.mode = "rate-limited";
  h.cooldown = null;
  vi.resetModules();
});

describe("checkForUpdate 退避", () => {
  it("限流后新标签页不再请求 GitHub，而是沿用已落盘的退避", async () => {
    const first = await import("@/features/update/model/useUpdateCheck");
    await first.checkForUpdate();

    expect(h.calls).toBe(1);
    expect(first.getUpdateState().status).toBe("error");
    const reportedCooldown = first.getUpdateState().cooldownUntil;
    expect(reportedCooldown).toBeGreaterThan(Date.now());

    // 模拟"新标签页"：模块内存状态被清空，只剩持久化退避。
    vi.resetModules();
    const second = await import("@/features/update/model/useUpdateCheck");
    await second.checkForUpdate();

    expect(h.calls).toBe(1);
    const state = second.getUpdateState();
    expect(state.status).toBe("error");
    expect(state.errorKind).toBe("rate-limited");
    expect(state.cooldownUntil).toBe(reportedCooldown);
  });

  it("手动检查成功后仍保持冷却，连点不会把配额打满", async () => {
    h.mode = "ok";
    const mod = await import("@/features/update/model/useUpdateCheck");
    await mod.checkForUpdate({ force: true });

    const state = mod.getUpdateState();
    expect(state.status).toBe("ready");
    expect(state.latestVersion).toBe("0.9.9");
    expect(state.cooldownUntil).toBeGreaterThan(Date.now());
  });

  it("网络类失败也短暂退避，避免缓存过期后每个标签页都重试", async () => {
    h.mode = "network";
    const mod = await import("@/features/update/model/useUpdateCheck");
    await mod.checkForUpdate();

    const state = mod.getUpdateState();
    expect(state.errorKind).toBe("network");
    expect(state.cooldownUntil).toBeGreaterThan(Date.now() + 4 * 60_000);
  });
});

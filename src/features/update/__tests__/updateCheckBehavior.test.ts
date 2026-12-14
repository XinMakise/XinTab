import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 更新检查的触发时机与退避行为。
 *
 * 规则只有一条：**只有用户点击「立即检查更新」才发起网络请求**。
 * 打开新标签页、打开设置面板都只读本地缓存，不消耗 GitHub 配额
 * （未认证 API 只有 60 次/小时/IP）。
 */
const h = vi.hoisted(() => ({
  calls: 0,
  mode: "rate-limited" as "rate-limited" | "network" | "ok",
  cache: null as null | {
    checkedAt: number;
    latestVersion: string | null;
    releaseUrl: string | null;
    downloadUrl: string | null;
    publishedAt: string | null;
    notes: string | null;
  },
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
  readUpdateCache: async () => h.cache,
  writeUpdateCache: async (value: NonNullable<typeof h.cache>) => {
    h.cache = value;
  },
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
  h.cache = null;
  h.cooldown = null;
  vi.resetModules();
});

describe("触发时机", () => {
  it("打开新标签页与面板都不会发起请求", async () => {
    const mod = await import("@/features/update/model/useUpdateCheck");

    // 启动流程即使误调一次非手动检查，也只能读缓存。
    await mod.checkForUpdate();
    await mod.loadCachedUpdateState();

    expect(h.calls).toBe(0);
    expect(mod.getUpdateState().status).toBe("idle");
  });

  it("面板只读缓存，不请求也能显示上次成功的结果", async () => {
    h.cache = {
      checkedAt: Date.now(),
      latestVersion: "0.9.9",
      releaseUrl: "https://github.com/XinMakise/XinTab/releases/tag/v0.9.9",
      downloadUrl: null,
      publishedAt: null,
      notes: null,
    };

    const mod = await import("@/features/update/model/useUpdateCheck");
    await mod.loadCachedUpdateState();

    const state = mod.getUpdateState();
    expect(h.calls).toBe(0);
    expect(state.status).toBe("ready");
    expect(state.latestVersion).toBe("0.9.9");
  });
});

describe("手动检查", () => {
  it("点击后只请求一次，成功后保留短暂冷却防止误双击", async () => {
    h.mode = "ok";
    const mod = await import("@/features/update/model/useUpdateCheck");
    await mod.checkForUpdate({ force: true });

    const state = mod.getUpdateState();
    expect(h.calls).toBe(1);
    expect(state.status).toBe("ready");
    expect(state.latestVersion).toBe("0.9.9");
    expect(state.cooldownUntil).toBeGreaterThan(Date.now());
  });

  it("被限流后，新标签页再点也不会请求，直到退避结束", async () => {
    const first = await import("@/features/update/model/useUpdateCheck");
    await first.checkForUpdate({ force: true });

    expect(h.calls).toBe(1);
    expect(first.getUpdateState().status).toBe("error");
    const reportedCooldown = first.getUpdateState().cooldownUntil;
    expect(reportedCooldown).toBeGreaterThan(Date.now());

    // 模拟"新标签页"：模块内存状态清空，只剩持久化退避。
    vi.resetModules();
    const second = await import("@/features/update/model/useUpdateCheck");
    await second.checkForUpdate({ force: true });

    expect(h.calls).toBe(1);
    const state = second.getUpdateState();
    expect(state.status).toBe("error");
    expect(state.errorKind).toBe("rate-limited");
    expect(state.cooldownUntil).toBe(reportedCooldown);
  });

  it("退避期间打开面板会显示上次失败，而不是宣称已是最新", async () => {
    h.cache = {
      checkedAt: Date.now() - 60_000,
      latestVersion: "0.4.0",
      releaseUrl: "https://github.com/XinMakise/XinTab/releases/tag/v0.4.0",
      downloadUrl: null,
      publishedAt: null,
      notes: null,
    };
    h.mode = "rate-limited";

    const mod = await import("@/features/update/model/useUpdateCheck");
    await mod.checkForUpdate({ force: true });
    vi.resetModules();

    const reopened = await import("@/features/update/model/useUpdateCheck");
    await reopened.loadCachedUpdateState();

    const state = reopened.getUpdateState();
    expect(h.calls).toBe(1);
    expect(state.status).toBe("error");
    expect(state.errorKind).toBe("rate-limited");
    expect(state.latestVersion).toBe("0.4.0");
  });

  it("网络类失败也短暂退避，避免失败后立刻狂点", async () => {
    h.mode = "network";
    const mod = await import("@/features/update/model/useUpdateCheck");
    await mod.checkForUpdate({ force: true });

    const state = mod.getUpdateState();
    expect(state.errorKind).toBe("network");
    expect(state.cooldownUntil).toBeGreaterThan(Date.now() + 30_000);
  });
});

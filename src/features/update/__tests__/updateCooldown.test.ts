import { afterEach, describe, expect, it } from "vitest";

import {
  clearUpdateCooldown,
  readUpdateCooldown,
  writeUpdateCooldown,
} from "@/features/update/lib/updateCooldown";

afterEach(async () => {
  await clearUpdateCooldown();
});

describe("updateCooldown", () => {
  it("写进去的退避能原样读回来（跨标签页/跨重启的前提）", async () => {
    const record = {
      cooldownUntil: 1_700_000_000_000,
      kind: "rate-limited" as const,
      error: "GitHub 接口返回了 403：配额已用完。",
      lastAttemptAt: 1_699_999_000_000,
    };

    await writeUpdateCooldown(record);

    await expect(readUpdateCooldown()).resolves.toEqual(record);
  });

  it("没有记录时返回 null，不抛错", async () => {
    await expect(readUpdateCooldown()).resolves.toBeNull();
  });

  it("清掉之后读不到，下一次失败重新计时", async () => {
    await writeUpdateCooldown({
      cooldownUntil: Date.now() + 60_000,
      kind: "network",
      error: "无法连接 GitHub。",
      lastAttemptAt: Date.now(),
    });

    await clearUpdateCooldown();

    await expect(readUpdateCooldown()).resolves.toBeNull();
  });

  it("存储里是坏数据时当没有记录，而不是让更新检查崩掉", async () => {
    localStorage.setItem("xintab:update-check:cooldown:v1", "{ not json");

    await expect(readUpdateCooldown()).resolves.toBeNull();
  });
});

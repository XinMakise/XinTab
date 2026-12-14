import { callChromeApi, getChrome } from "@/shared/browser/chrome";

import type { UpdateCheckErrorKind } from "./githubReleases";

/**
 * 更新检查的失败退避记录。
 *
 * 与 `updateCache`（只存成功结果）分开，因为这两件事的生命周期完全不同：
 * 缓存决定"多久查一次"，退避决定"失败后多久才能再查"。
 *
 * 关键点：**必须落盘**。此前的退避只写在模块内存里，而新标签页是全新的 JS
 * 上下文，每次打开都会把退避丢掉，于是限流之后每个标签页还要再打一次 API，
 * 把 60 次/小时反复打满，形成"一直显示被限流"的自我维持循环。
 */
const UPDATE_COOLDOWN_KEY = "xintab:update-check:cooldown:v1";

export type UpdateCooldown = {
  /** 早于这个时刻不再发起请求；0 表示无冷却（仅用作"最近尝试过"的时间戳）。 */
  cooldownUntil: number;
  /** 触发冷却的失败类型，界面据此保留"被限流"这类文案。 */
  kind: UpdateCheckErrorKind | null;
  /** 触发冷却时的错误文案，让新标签页也能显示同样的原因。 */
  error: string;
  /** 最近一次**发起请求**的时间：短时间内批量打开的标签页只放行第一次。 */
  lastAttemptAt: number;
};

function isUpdateCooldown(value: unknown): value is UpdateCooldown {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.cooldownUntil === "number" && typeof record.lastAttemptAt === "number";
}

/** 读不到或格式不对一律当"没有记录"，绝不能因为存储异常让更新检查停摆。 */
export async function readUpdateCooldown(): Promise<UpdateCooldown | null> {
  const area = getChrome()?.storage?.local;

  if (area?.get) {
    try {
      const items = await callChromeApi<Record<string, unknown>>(
        (done) => area.get([UPDATE_COOLDOWN_KEY], (result) => done(result)),
        "读取更新退避记录失败",
      );
      const record = items?.[UPDATE_COOLDOWN_KEY];
      return isUpdateCooldown(record) ? record : null;
    } catch {
      return null;
    }
  }

  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(UPDATE_COOLDOWN_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isUpdateCooldown(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * 写入退避记录。
 *
 * 写失败只意味着"跨标签页去重失效"，本地内存里的 `cooldownUntil` 仍然有效，
 * 所以内部吞掉异常——不能因为存储问题把一次正常的检查判成失败。
 */
export async function writeUpdateCooldown(value: UpdateCooldown): Promise<void> {
  const area = getChrome()?.storage?.local;

  if (area?.set) {
    try {
      await callChromeApi<undefined>(
        (done) => area.set({ [UPDATE_COOLDOWN_KEY]: value }, () => done(undefined)),
        "写入更新退避记录失败",
      );
    } catch {
      // 降级为仅内存退避。
    }
    return;
  }

  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(UPDATE_COOLDOWN_KEY, JSON.stringify(value));
  } catch {
    // 同上，降级。
  }
}

/** 检查成功后清掉退避，让下次失败从干净状态重新计时。 */
export async function clearUpdateCooldown(): Promise<void> {
  const area = getChrome()?.storage?.local;

  if (area?.remove) {
    try {
      await callChromeApi<undefined>(
        (done) => area.remove?.([UPDATE_COOLDOWN_KEY], () => done(undefined)),
        "清除更新退避记录失败",
      );
    } catch {
      // 清不掉也无妨，写一次无冷却的记录即可覆盖。
    }
    return;
  }

  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(UPDATE_COOLDOWN_KEY);
  } catch {
    // 忽略。
  }
}

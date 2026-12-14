import { z } from "zod";

/**
 * XinTab 仓库的最新 Release。
 *
 * GitHub 未认证 API 限流 60 次/小时/IP，所以调用方必须自己做缓存
 * （见 `useUpdateCheck`），不要每次打开新标签页都请求。
 */
export const GITHUB_RELEASES_API_URL =
  "https://api.github.com/repos/XinMakise/XinTab/releases/latest";

const DEFAULT_TIMEOUT_MS = 8000;

const releaseAssetSchema = z.object({
  name: z.string(),
  browser_download_url: z.string().url(),
});

const releaseSchema = z.object({
  tag_name: z.string().min(1),
  html_url: z.string().url(),
  name: z.string().nullish(),
  body: z.string().nullish(),
  published_at: z.string().nullish(),
  draft: z.boolean().default(false),
  prerelease: z.boolean().default(false),
  assets: z.array(releaseAssetSchema).default([]),
});

export type GithubRelease = z.infer<typeof releaseSchema>;

export class UpdateCheckError extends Error {
  /**
   * GitHub 匿名 API 被限流（每 IP 每小时 60 次）。
   *
   * 调用方必须据此退避：不退避的话，每次打开新标签页都会重试，
   * 反而让限流一直不恢复。
   */
  readonly rateLimited: boolean;

  constructor(message: string, options?: { rateLimited?: boolean }) {
    super(message);
    this.name = "UpdateCheckError";
    this.rateLimited = options?.rateLimited ?? false;
  }
}

/**
 * 403/429 既可能是限流，也可能是仓库不可访问。
 * 优先看 `x-ratelimit-remaining`，再退回响应体里的 message。
 */
async function isRateLimitResponse(response: Response): Promise<boolean> {
  // 有些调用方（测试、代理）传进来的响应没有 headers，按"未限流"处理即可。
  if (response.headers?.get?.("x-ratelimit-remaining") === "0") return true;

  try {
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null) return false;
    const message = (body as { message?: unknown }).message;
    return typeof message === "string" && /rate limit/i.test(message);
  } catch {
    return false;
  }
}

/** 去掉 tag 常见的 `v` 前缀并去掉首尾空白。 */
export function normalizeVersion(value: string): string {
  return value.trim().replace(/^v/i, "");
}

function parseVersionParts(value: string): number[] {
  return normalizeVersion(value)
    .split(".")
    .map((part) => {
      const parsed = Number.parseInt(part, 10);
      return Number.isFinite(parsed) ? parsed : 0;
    });
}

/**
 * 语义化版本比较（只比数字段，忽略预发布后缀）。
 *
 * `0.4.1` > `0.4.0`、`0.10.0` > `0.9.0`、`1.0` 与 `1.0.0` 视为相同。
 */
export function isNewerVersion(latest: string, current: string): boolean {
  const latestParts = parseVersionParts(latest);
  const currentParts = parseVersionParts(current);
  const length = Math.max(latestParts.length, currentParts.length);

  for (let index = 0; index < length; index++) {
    const latestPart = latestParts[index] ?? 0;
    const currentPart = currentParts[index] ?? 0;
    if (latestPart !== currentPart) return latestPart > currentPart;
  }

  return false;
}

/** 找出 Release 里可直接下载的 XinTab 压缩包；没有资产时返回 null，调用方回退到 Release 页面。 */
export function findReleaseZipUrl(release: GithubRelease): string | null {
  const asset = release.assets.find(
    (item) => /\.zip$/i.test(item.name) && /xintab/i.test(item.name),
  );
  return asset?.browser_download_url ?? null;
}

export async function fetchLatestRelease({
  apiUrl = GITHUB_RELEASES_API_URL,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
}: {
  apiUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
} = {}): Promise<GithubRelease> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(apiUrl, {
      method: "GET",
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    });

    // 仓库还没发过 Release 时 GitHub 返回 404，这不是异常状态，只是没有更新可查。
    if (response.status === 404) {
      throw new UpdateCheckError("仓库还没有发布任何 Release。");
    }
    if (response.status === 403 || response.status === 429) {
      const rateLimited = await isRateLimitResponse(response);
      throw new UpdateCheckError(
        rateLimited
          ? "GitHub 接口访问频率超限，请稍后再试（匿名接口每 IP 每小时 60 次）。"
          : `GitHub 返回了异常状态（${response.status}）。`,
        { rateLimited },
      );
    }
    if (!response.ok) {
      throw new UpdateCheckError(`GitHub 返回了异常状态（${response.status}）。`);
    }

    const parsed = releaseSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw new UpdateCheckError("GitHub 返回的数据格式无法识别。");
    }

    return parsed.data;
  } catch (error) {
    if (error instanceof UpdateCheckError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new UpdateCheckError("检查更新超时，请稍后重试。");
    }
    throw new UpdateCheckError("无法连接 GitHub，请检查网络后重试。");
  } finally {
    clearTimeout(timeoutId);
  }
}

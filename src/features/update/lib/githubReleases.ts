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

/**
 * 失败原因分类。
 *
 * 界面要据此区分「查不到更新」和「压根没查成功」——两者文案完全相反，
 * 混在一起就会出现「403 报错」和「已是最新版本」同时出现的情况。
 */
export type UpdateCheckErrorKind =
  | "rate-limited"
  | "no-release"
  | "http"
  | "shape"
  | "timeout"
  | "network";

export class UpdateCheckError extends Error {
  readonly kind: UpdateCheckErrorKind;

  /** 限流时 GitHub 给出的恢复时间（毫秒时间戳），未知则为 null。 */
  readonly retryAt: number | null;

  constructor(
    message: string,
    { kind = "http", retryAt = null }: { kind?: UpdateCheckErrorKind; retryAt?: number | null } = {},
  ) {
    super(message);
    this.name = "UpdateCheckError";
    this.kind = kind;
    this.retryAt = retryAt;
  }
}

/** 测试里的 Response 桩没有 headers，读不到就当没有。 */
function readHeader(response: Response, name: string): string | null {
  const value = (response as { headers?: Headers }).headers?.get?.(name);
  return value ?? null;
}

/**
 * 解析限流恢复时间：`retry-after` 是相对秒数，`x-ratelimit-reset` 是 UTC 秒。
 * 两者都缺时返回 null，调用方给不出具体等待时间就不硬编一个。
 */
function parseRetryAt(response: Response, now: number): number | null {
  const retryAfter = Number.parseInt(readHeader(response, "retry-after") ?? "", 10);
  if (Number.isFinite(retryAfter) && retryAfter > 0) return now + retryAfter * 1000;

  const reset = Number.parseInt(readHeader(response, "x-ratelimit-reset") ?? "", 10);
  if (Number.isFinite(reset) && reset > 0) return reset * 1000;

  return null;
}

/**
 * 403/429 基本都是未认证限流（60 次/小时/IP），也可能是代理/网关直接拒绝。
 * 带上大概的恢复时间，用户才知道「等一会儿」到底要等多久，而不是反复去点。
 */
function describeRejection(response: Response, status: number, now: number): UpdateCheckError {
  const retryAt = parseRetryAt(response, now);
  const remaining = Number.parseInt(readHeader(response, "x-ratelimit-remaining") ?? "", 10);

  // 403 几乎都是限流（GitHub 对超额请求返回 403 而不是 429），按限流处理更贴近事实。
  if (status === 403 || status === 429 || remaining === 0 || retryAt) {
    const waitMinutes = retryAt ? Math.max(1, Math.ceil((retryAt - now) / 60_000)) : null;
    return new UpdateCheckError(
      waitMinutes
        ? `GitHub 接口返回了 ${status}：未登录调用每小时最多 60 次，配额已用完，约 ${waitMinutes} 分钟后重试即可。`
        : `GitHub 接口返回了 ${status}：未登录调用每小时最多 60 次，配额可能已用完，请过一会儿再试。`,
      { kind: "rate-limited", retryAt },
    );
  }

  return new UpdateCheckError(
    `GitHub 接口返回了 ${status}，可能是调用过于频繁或网络被代理拦截，请稍后重试。`,
    { kind: "http", retryAt },
  );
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
      throw new UpdateCheckError("仓库还没有发布任何 Release。", { kind: "no-release" });
    }
    if (response.status === 403 || response.status === 429) {
      throw describeRejection(response, response.status, Date.now());
    }
    if (!response.ok) {
      throw new UpdateCheckError(`GitHub 返回了异常状态（${response.status}）。`);
    }

    const parsed = releaseSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw new UpdateCheckError("GitHub 返回的数据格式无法识别。", { kind: "shape" });
    }

    return parsed.data;
  } catch (error) {
    if (error instanceof UpdateCheckError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new UpdateCheckError("检查更新超时，请稍后重试。", { kind: "timeout" });
    }
    throw new UpdateCheckError("无法连接 GitHub，请检查网络后重试。", { kind: "network" });
  } finally {
    clearTimeout(timeoutId);
  }
}

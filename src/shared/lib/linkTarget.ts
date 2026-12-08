/**
 * 链接目标的归类与本地路径转换。
 *
 * 两类链接不能用 `<a href>` 直接跳转：
 * - `file:`：Chrome 禁止页面（含扩展页）通过锚点导航到本地文件，点了没反应；
 * - `chrome:` / `chrome-extension:` 等特权协议：同样只允许通过扩展 API 打开。
 *
 * 这里只做纯判断与字符串处理，真正的打开动作在 `shared/browser/linkNavigation`。
 */

export type LinkTargetKind = "web" | "local" | "privileged";

/** 只能通过扩展 API 打开的特权协议；锚点导航会被 Chrome 静默拦截。 */
const PRIVILEGED_SCHEMES = new Set([
  "about:",
  "chrome:",
  "chrome-extension:",
  "chrome-native:",
  "chrome-search:",
  "chrome-untrusted:",
  "devtools:",
  "view-source:",
]);

const WINDOWS_DRIVE_PATH = /^[a-zA-Z]:[\\/]/;
const WINDOWS_EXTENDED_PATH = /^\\\\\?\\/;
const UNC_PATH = /^\\\\[^\\]/;
/** POSIX 绝对路径要带扩展名才认，避免把 `/search` 这类站内路径当成文件。 */
const POSIX_ABSOLUTE_FILE_PATH = /^\/[^\s]*\/[^\s/]*\.[a-z0-9]{1,5}$/i;

function encodeFileHref(href: string): string | null {
  try {
    const url = new URL(href);
    return url.protocol === "file:" ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * 把用户输入的本地路径转成标准 `file://` URL。
 *
 * 支持 `file:///...`、`C:\dir\a.html`、`C:/dir/a.html`、`\\server\share\a.html`
 * 和带扩展名的 POSIX 绝对路径；其余输入返回 null，交给上层按网址处理。
 */
export function toLocalFileUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  if (/^file:/i.test(value)) {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "file:" ? parsed.href : null;
    } catch {
      return null;
    }
  }

  const path = value.replace(WINDOWS_EXTENDED_PATH, "");

  // 盘符 / POSIX 路径要写成 `file:///...`（三段斜杠），
  // UNC 则要写成 `file://host/...` 才能保留主机名。
  if (WINDOWS_DRIVE_PATH.test(path)) {
    return encodeFileHref(`file:///${path.replace(/\\/g, "/")}`);
  }

  if (UNC_PATH.test(path)) {
    const normalized = path.replace(/\\/g, "/").replace(/^\/+/, "");
    return encodeFileHref(`file://${normalized}`);
  }

  if (POSIX_ABSOLUTE_FILE_PATH.test(path)) {
    return encodeFileHref(`file://${path}`);
  }

  return null;
}

/** 解析出目标类型；无法解析的字符串按普通网址处理。 */
export function getLinkTargetKind(raw: string): LinkTargetKind {
  const value = raw.trim();
  if (!value) return "web";

  if (/^file:/i.test(value)) return "local";
  // 裸路径（`C:\a.html`）也算本地文件，即使还没转成 file:// URL。
  if (toLocalFileUrl(value)) return "local";

  try {
    const parsed = new URL(value);
    return PRIVILEGED_SCHEMES.has(parsed.protocol) ? "privileged" : "web";
  } catch {
    return "web";
  }
}

export function isLocalFileUrl(raw: string): boolean {
  return getLinkTargetKind(raw) === "local";
}

export function isPrivilegedUrl(raw: string): boolean {
  return getLinkTargetKind(raw) === "privileged";
}

/** 这类链接必须先 preventDefault，再用扩展 API 打开。 */
export function requiresExtensionNavigation(raw: string): boolean {
  const kind = getLinkTargetKind(raw);
  return kind === "local" || kind === "privileged";
}

function safeDecodePath(pathname: string): string {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

/**
 * 本地文件的展示路径：去掉 `file://` 前缀与盘符前的斜杠，还原中文与空格。
 * 非本地链接返回 null。
 */
export function getLocalFilePathDisplay(raw: string): string | null {
  const fileUrl = toLocalFileUrl(raw);
  if (!fileUrl) return null;

  try {
    const parsed = new URL(fileUrl);
    const decoded = safeDecodePath(parsed.pathname);
    const path = /^\/[a-zA-Z]:/.test(decoded) ? decoded.slice(1) : decoded;
    return parsed.host ? `//${parsed.host}${path}` : path;
  } catch {
    return null;
  }
}

/** 卡片副标题里展示的地址：本地文件显示路径，网址去掉协议与 www。 */
export function getLinkDisplayUrl(raw: string): string {
  const localPath = getLocalFilePathDisplay(raw);
  if (localPath) return localPath;
  return raw.replace(/^https?:\/\/(www\.)?/i, "");
}

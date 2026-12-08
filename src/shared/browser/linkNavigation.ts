import { getChrome, hasChromeTabsCreate } from "./chrome";
import { getLinkTargetKind, toLocalFileUrl } from "@/shared/lib/linkTarget";

export type LinkNavigationResult =
  | { status: "opened" }
  | { status: "file-access-required" }
  | { status: "failed"; message: string };

const TAB_CREATE_TIMEOUT_MS = 8000;
const FILE_ACCESS_QUERY_TIMEOUT_MS = 1500;

function toError(error: unknown, fallback: string): Error {
  return error instanceof Error ? error : new Error(fallback);
}

/**
 * 用扩展 API 打开标签页。
 *
 * MV3 的 `tabs.create` 省略 callback 时返回 Promise、带 callback 时返回 undefined，
 * 两种形态都要兼容；`runtime.lastError` 必须读走并转成异常，否则会一直悬着。
 */
function createTab(url: string): Promise<void> {
  const chrome = getChrome();
  const create = chrome?.tabs?.create;
  if (typeof create !== "function") {
    return Promise.reject(new Error("当前环境不支持用标签页打开链接"));
  }

  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };

    const timer = setTimeout(
      () => finish(new Error("打开标签页超时")),
      TAB_CREATE_TIMEOUT_MS,
    );

    try {
      const maybePromise = create.call(chrome?.tabs, { url, active: true }, () => {
        const lastError = getChrome()?.runtime?.lastError;
        finish(lastError ? new Error(lastError.message ?? "打开标签页失败") : undefined);
      });

      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(
          () => finish(),
          (error: unknown) => finish(toError(error, "打开标签页失败")),
        );
      }
    } catch (error) {
      finish(toError(error, "打开标签页失败"));
    }
  });
}

/**
 * 查询扩展是否被允许访问 file://。
 * 返回 null 表示当前环境查不到（非扩展页面 / 老版本 Chrome），调用方应直接尝试。
 */
export function queryFileSchemeAccess(): Promise<boolean | null> {
  const chrome = getChrome();
  const extension = chrome?.extension;
  const check = extension?.isAllowedFileSchemeAccess;
  if (!extension || typeof check !== "function") return Promise.resolve(null);

  return new Promise<boolean | null>((resolve) => {
    let settled = false;
    const finish = (value: boolean | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };

    // 这个回调在两种实现下都应该很快返回；超时按「未知」处理，避免卡住点击。
    const timer = setTimeout(() => finish(null), FILE_ACCESS_QUERY_TIMEOUT_MS);

    try {
      const maybePromise = check.call(extension, (isAllowed: boolean) => finish(!!isAllowed));
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(
          (isAllowed: boolean) => finish(!!isAllowed),
          () => finish(null),
        );
      }
    } catch {
      finish(null);
    }
  });
}

function openInWindow(url: string): void {
  if (typeof window === "undefined") return;
  window.open(url, "_blank", "noopener,noreferrer");
}

/** 打开本扩展在 chrome://extensions 里的详情页，方便用户打开「允许访问文件网址」。 */
export async function openExtensionDetailsPage(): Promise<boolean> {
  if (!hasChromeTabsCreate()) return false;
  const id = getChrome()?.runtime?.id;
  const url = id ? `chrome://extensions/?id=${id}` : "chrome://extensions/";
  try {
    await createTab(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * 打开一个链接，自动选择可行方式。
 *
 * 普通网址仍走 `window.open`；本地文件与 chrome:// 这类特权协议改走 `tabs.create`，
 * 因为锚点导航会被 Chrome 以「Not allowed to load local resource」静默拦截。
 */
export async function navigateToUrl(raw: string): Promise<LinkNavigationResult> {
  const url = raw.trim();
  if (!url) return { status: "failed", message: "链接为空" };

  const kind = getLinkTargetKind(url);

  if (kind === "web") {
    openInWindow(url);
    return { status: "opened" };
  }

  if (!hasChromeTabsCreate()) {
    // 没有扩展 API 时只能退回 window.open；本地文件大概率仍会被浏览器拦下，
    // 但至少普通特权链接还有一线希望，交给用户自己判断。
    openInWindow(url);
    return { status: "failed", message: "当前环境不支持用标签页打开这类链接" };
  }

  const target = kind === "local" ? (toLocalFileUrl(url) ?? url) : url;

  if (kind === "local") {
    const allowed = await queryFileSchemeAccess();
    // Chrome 118 起打开本地文件需要用户在扩展详情页显式开启文件访问权限，
    // 没开时导航会被拦下且没有任何提示，所以先判断再决定是否引导用户。
    if (allowed === false) return { status: "file-access-required" };
  }

  try {
    await createTab(target);
    return { status: "opened" };
  } catch (error) {
    return { status: "failed", message: toError(error, "打开链接失败").message };
  }
}

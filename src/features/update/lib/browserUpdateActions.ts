import {
  getChrome,
  hasChromeDownloads,
  hasChromeRuntimeReload,
} from "@/shared/browser/chrome";

/**
 * 更新流程里需要「扩展才能做」的两个动作：直接下载到磁盘、重载扩展本身。
 *
 * 未打包扩展由目录路径决定 ID，Chrome 不会自动更新它，所以覆盖文件这一步
 * 必须由用户完成；这里只负责把「下载」和「重新加载」从手动变一键，省掉
 * 下载页签和 chrome://extensions 两个来回。
 */

/** manifest 里声明了 "downloads" 权限才可用。 */
export function canDownloadRelease(): boolean {
  return hasChromeDownloads();
}

/** 只有在扩展页面里才有 chrome.runtime.reload。 */
export function canReloadExtension(): boolean {
  return hasChromeRuntimeReload();
}

/** 从 Release 资产地址里取文件名，用作下载落盘时的建议名。 */
export function releaseZipName(url: string): string | null {
  try {
    const name = new URL(url).pathname.split("/").filter(Boolean).pop();
    return name && /\.zip$/i.test(name) ? decodeURIComponent(name) : null;
  } catch {
    return null;
  }
}

/**
 * 直接下载到默认下载目录，不打开页签。
 *
 * MV3 的 downloads.download 省略 callback 时返回 Promise，带上 callback 时返回
 * undefined —— 两种形态都兼容，避免旧版 Chrome 上永远等不到结果。
 */
export async function downloadRelease(url: string): Promise<number> {
  const downloads = getChrome()?.downloads;
  if (typeof downloads?.download !== "function") {
    throw new Error("当前环境不支持直接下载，请在浏览器中打开下载链接。");
  }

  const options = {
    url,
    ...(releaseZipName(url) ? { filename: releaseZipName(url) as string } : {}),
    conflictAction: "uniquify" as const,
  };

  return new Promise<number>((resolve, reject) => {
    let settled = false;
    const finish = (id?: number) => {
      if (settled) return;
      settled = true;

      const lastError = getChrome()?.runtime?.lastError;
      if (lastError) {
        reject(new Error(lastError.message ?? "下载失败"));
        return;
      }
      if (typeof id !== "number") {
        reject(new Error("下载失败：没有拿到下载任务编号。"));
        return;
      }
      resolve(id);
    };

    try {
      const maybePromise = downloads.download(options, finish);
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(finish).catch((error: unknown) => {
          if (settled) return;
          settled = true;
          reject(error instanceof Error ? error : new Error("下载失败"));
        });
      }
    } catch (error) {
      if (settled) return;
      settled = true;
      reject(error instanceof Error ? error : new Error("下载失败"));
    }
  });
}

/** 在系统文件管理器里定位刚下载的压缩包；环境不支持就静默跳过。 */
export function revealDownload(id: number): boolean {
  const downloads = getChrome()?.downloads;
  if (typeof downloads?.show !== "function") return false;
  try {
    downloads.show(id);
    return true;
  } catch {
    return false;
  }
}

/**
 * 重新加载扩展。调用后当前页面会被扩展一起重新加载，所以这里之后不要再
 * 更新 UI 状态 —— 页面已经不存在了。
 */
export function reloadExtension(): void {
  const runtime = getChrome()?.runtime;
  if (typeof runtime?.reload !== "function") {
    throw new Error("当前环境不支持重新加载扩展，请到 chrome://extensions 手动点击。");
  }
  runtime.reload();
}

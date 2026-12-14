// Minimal runtime guards for Chrome extension APIs.

/** Chrome 书签节点类型 */
export type ChromeBookmarkNode = {
  id: string;
  title?: string;
  url?: string;
  parentId?: string;
  index?: number;
  dateAdded?: number;
  dateLastUsed?: number;
  children?: ChromeBookmarkNode[];
};

export type ChromeHistoryItem = {
  id?: string;
  url?: string;
  title?: string;
  lastVisitTime?: number;
  visitCount?: number;
  typedCount?: number;
};

export type ChromeLike = {
  bookmarks?: {
    getTree: (cb: (nodes: ChromeBookmarkNode[]) => void) => void;
    search?: (
      query: string,
      cb: (results: ChromeBookmarkNode[]) => void
    ) => void;
    remove?: (id: string, cb: () => void) => void;
    removeTree?: (id: string, cb: () => void) => void;
    create?: (
      bookmark: { parentId: string; index?: number; title: string; url?: string },
      cb: (result: ChromeBookmarkNode) => void
    ) => void;
    update?: (
      id: string,
      changes: { title?: string; url?: string },
      cb: (result: ChromeBookmarkNode) => void
    ) => void;
    move?: (
      id: string,
      destination: { parentId?: string; index?: number },
      cb: (result: ChromeBookmarkNode) => void
    ) => void;
  };
  storage?: {
    local?: {
      get: (keys: string[] | string, cb: (items: Record<string, unknown>) => void) => void;
      set: (items: Record<string, unknown>, cb: () => void) => void;
      remove?: (keys: string[], cb: () => void) => void;
    };
    sync?: {
      get: (keys: string[] | string, cb: (items: Record<string, unknown>) => void) => void;
      set: (items: Record<string, unknown>, cb: () => void) => void;
      remove?: (keys: string[], cb: () => void) => void;
    };
  };
  history?: {
    search: (
      query: {
        text: string;
        startTime?: number;
        endTime?: number;
        maxResults: number;
      },
      cb: (items: ChromeHistoryItem[]) => void
    ) => void;
  };
  runtime?: {
    lastError?: { message?: string };
    /** 重新加载扩展本身；只在扩展页面里存在。 */
    reload?: () => void;
    getURL?: (path: string) => string;
    /** 当前扩展的 ID；用于打开它自己的详情页。 */
    id?: string;
  };
  tabs?: {
    /**
     * 打开标签页。与锚点不同，这个 API 不受「页面不能导航到 file:// / chrome://」
     * 的限制，是打开本地文件与特权协议的唯一途径。需要 `tabs` 权限吗？创建标签页不需要。
     */
    create: (
      props: { url: string; active?: boolean },
      callback?: (tab: unknown) => void,
    ) => void | Promise<unknown>;
  };
  extension?: {
    /**
     * 是否允许扩展访问 file:// URL。Chrome 118 起打开本地文件必须先由用户
     * 在扩展详情页打开「允许访问文件网址」，否则导航会被拦下。
     */
    isAllowedFileSchemeAccess?: (
      callback?: (isAllowed: boolean) => void,
    ) => void | Promise<boolean>;
  };
  downloads?: {
    /**
     * MV3 里省略 callback 会返回 Promise，带上 callback 则返回 undefined。
     * 两种形态都要兼容，否则在旧版 Chrome 或测试桩里会卡死。
     */
    download: (
      options: { url: string; filename?: string; conflictAction?: "uniquify" | "overwrite" | "prompt" },
      callback?: (id?: number) => void,
    ) => void | Promise<number>;
    /** 在系统文件管理器里定位已下载的文件。 */
    show?: (id: number) => void;
  };
};

type ChromeCallback<T> = (value: T) => void;

/** 将 Chrome callback API 统一转换为 Promise，并处理 runtime.lastError。 */
export function callChromeApi<T>(
  invoke: (callback: ChromeCallback<T>) => void,
  errorMessage = "Chrome API 调用失败",
  timeoutMs = 10_000,
): Promise<T> {
  const chrome = getChrome();

  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`${errorMessage}：响应超时`));
    }, timeoutMs);

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      callback();
    };

    try {
      invoke((value) => {
        finish(() => {
          const lastError = chrome?.runtime?.lastError;
          if (lastError) {
            reject(new Error(lastError.message ?? errorMessage));
            return;
          }
          resolve(value);
        });
      });
    } catch (error) {
      finish(() => reject(error instanceof Error ? error : new Error(errorMessage)));
    }
  });
}

export function getChrome(): ChromeLike | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = (globalThis as any)?.chrome as ChromeLike | undefined;
  return c;
}

export function hasChromeBookmarks(): boolean {
  const c = getChrome();
  return !!c?.bookmarks?.getTree;
}

export function hasChromeStorageSync(): boolean {
  const c = getChrome();
  return !!c?.storage?.sync?.get && !!c?.storage?.sync?.set;
}

export function hasChromeStorageLocal(): boolean {
  const c = getChrome();
  return !!c?.storage?.local?.get && !!c?.storage?.local?.set;
}

export function hasChromeHistory(): boolean {
  const c = getChrome();
  return !!c?.history?.search;
}

/** downloads API 需要在 manifest 里声明 "downloads" 权限才会出现。 */
export function hasChromeDownloads(): boolean {
  const c = getChrome();
  return typeof c?.downloads?.download === "function";
}

/** `chrome.runtime.reload` 只在扩展页面可用，普通网页里是 undefined。 */
export function hasChromeRuntimeReload(): boolean {
  const c = getChrome();
  return typeof c?.runtime?.reload === "function";
}

/** `chrome.tabs.create` 用来绕过「页面不能导航到 file:// / chrome://」的限制。 */
export function hasChromeTabsCreate(): boolean {
  const c = getChrome();
  return typeof c?.tabs?.create === "function";
}

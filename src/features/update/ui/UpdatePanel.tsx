import { CircleAlert, CircleCheck, Download, FolderOpen, RefreshCw, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { cn } from "@/shared/lib/cn";

import {
  canDownloadRelease,
  canReloadExtension,
  downloadRelease,
  releaseZipName,
  reloadExtension,
  revealDownload,
} from "../lib/browserUpdateActions";
import { loadCachedUpdateState, useUpdateCheck } from "../model/useUpdateCheck";

function formatPublishedAt(value: string | null): string | null {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** 冷却剩余时间的文案：一分钟内精确到秒，更久就按分钟说。 */
function formatCooldown(msLeft: number): string {
  const seconds = Math.max(1, Math.ceil(msLeft / 1000));
  if (seconds < 60) return `${seconds} 秒后可重试`;
  return `${Math.ceil(seconds / 60)} 分钟后可重试`;
}

/** 冷却期间每秒刷新一次，倒计时才不会停在原地。 */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  return now;
}

/**
 * 「关于与更新」分组。
 *
 * 更新方式是下载压缩包、覆盖到当前扩展目录、再重载扩展。
 * 只要覆盖到**同一个目录**，扩展 ID 就不变（未打包扩展的 ID 由目录绝对路径算出），
 * chrome.storage 里的配置会原样保留，不需要导出再导入。
 *
 * 装了 "downloads" 权限后下载可以直接落盘、重载可以直接调 chrome.runtime.reload，
 * 用户只剩下「解压并覆盖目录」这一件机器做不了的事。
 */
export function UpdatePanel({ onOpenBackup }: { onOpenBackup?: () => void }) {
  const {
    status,
    currentVersion,
    latestVersion,
    releaseUrl,
    downloadUrl,
    publishedAt,
    checkedAt,
    error,
    errorKind,
    cooldownUntil,
    hasUpdate,
    checkNow,
  } = useUpdateCheck();

  // 打开面板只读本地缓存，不发请求：为了看一眼版本号就消耗 GitHub 配额不值当。
  useEffect(() => {
    void loadCachedUpdateState();
  }, []);

  const [downloadState, setDownloadState] = useState<"idle" | "downloading" | "done">("idle");
  const [downloadId, setDownloadId] = useState<number | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [reloadError, setReloadError] = useState<string | null>(null);

  const now = useNow(cooldownUntil !== null && cooldownUntil > Date.now());
  const cooldownLeft = cooldownUntil !== null ? Math.max(0, cooldownUntil - now) : 0;
  const isCoolingDown = cooldownLeft > 0;
  const isChecking = status === "checking";

  const isFailed = status === "error";
  const failureTitle =
    errorKind === "rate-limited" ? "检查更新失败：GitHub 接口被限流" : "检查更新失败";

  const publishedLabel = formatPublishedAt(publishedAt);
  const checkedLabel = checkedAt
    ? new Date(checkedAt).toLocaleString("zh-CN", {
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  const canDownloadDirectly = canDownloadRelease();
  const canReload = canReloadExtension();
  const zipName = downloadUrl ? releaseZipName(downloadUrl) : null;

  const handleDownload = async () => {
    const target = downloadUrl ?? releaseUrl;
    if (!target) return;

    // 没有 downloads 权限（或不在扩展里）就退回打开页签，至少不丢功能。
    if (!downloadUrl || !canDownloadDirectly) {
      window.open(target, "_blank", "noopener,noreferrer");
      return;
    }

    setDownloadState("downloading");
    setDownloadError(null);
    try {
      const id = await downloadRelease(downloadUrl);
      setDownloadId(id);
      setDownloadState("done");
    } catch (cause) {
      setDownloadState("idle");
      setDownloadError(cause instanceof Error ? cause.message : "下载失败，请手动打开发布页面。");
    }
  };

  const handleReveal = () => {
    if (downloadId === null) return;
    revealDownload(downloadId);
  };

  const handleReload = () => {
    setReloadError(null);
    try {
      reloadExtension();
    } catch (cause) {
      setReloadError(
        cause instanceof Error ? cause.message : "重新加载失败，请到 chrome://extensions 手动点击。",
      );
    }
  };

  return (
    <section className="space-y-3 rounded-md border bg-muted/20 p-3">
      <div className="space-y-1">
        <div className="text-sm font-medium">关于与更新</div>
        <p className="text-xs text-muted-foreground">
          XinTab 从 GitHub Releases 获取新版本。当前版本 v{currentVersion}。
        </p>
      </div>

      {hasUpdate ? (
        <div className="space-y-3 rounded-md border border-primary/40 bg-primary/10 p-3">
          <div className="flex items-start gap-2">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div className="space-y-0.5">
              <div className="text-sm font-medium">
                有新版本 v{latestVersion}
                {publishedLabel ? `（${publishedLabel}）` : ""}
              </div>
              <p className="text-xs text-muted-foreground">
                {downloadUrl
                  ? "下载后解压覆盖到当前扩展目录即可，配置会自动保留。"
                  : "该版本没有附带压缩包，请到发布页面下载。"}
              </p>
            </div>
          </div>

          <Button
            className="w-full"
            onClick={() => void handleDownload()}
            disabled={downloadState === "downloading"}
          >
            <Download className="mr-2 h-4 w-4" />
            {downloadState === "downloading"
              ? "正在下载…"
              : downloadUrl
                ? "下载更新"
                : "打开发布页面"}
          </Button>

          {downloadState === "done" ? (
            <div className="space-y-2 rounded-md border bg-background/60 p-2">
              <p className="text-xs text-muted-foreground">
                已保存到下载目录{zipName ? `：${zipName}` : ""}
              </p>
              {downloadId !== null ? (
                <Button variant="ghost" size="sm" className="w-full" onClick={handleReveal}>
                  <FolderOpen className="mr-2 h-4 w-4" />
                  在文件夹中显示
                </Button>
              ) : null}
            </div>
          ) : null}

          {downloadError ? (
            <p className="text-xs text-destructive" role="alert">
              {downloadError}
            </p>
          ) : null}

          <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
            <li>下载后解压压缩包</li>
            <li>
              覆盖到<strong className="font-medium text-foreground">当前扩展所在的同一个目录</strong>
              ——换目录会让扩展 ID 变化，配置就无法保留了
            </li>
            <li>回到这里点下面的「重新加载扩展」，不用再打开 chrome://extensions</li>
          </ol>

          <Button variant="outline" className="w-full" onClick={handleReload}>
            <RotateCw className="mr-2 h-4 w-4" />
            重新加载扩展
          </Button>

          {reloadError ? (
            <p className="text-xs text-destructive" role="alert">
              {reloadError}
            </p>
          ) : !canReload ? (
            <p className="text-xs text-muted-foreground">
              当前环境不能直接重载，请到 chrome://extensions 点「重新加载」。
            </p>
          ) : null}

          {onOpenBackup ? (
            <Button variant="outline" className="w-full" onClick={onOpenBackup}>
              更新前先导出一份备份
            </Button>
          ) : null}
        </div>
      ) : isFailed ? (
        <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-3">
          <div className="flex items-start gap-2">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-destructive">{failureTitle}</div>
              <p className="text-xs text-muted-foreground" role="alert">
                {error}
              </p>
            </div>
          </div>
          {latestVersion ? (
            <p className="text-xs text-muted-foreground">
              上次成功检查（{checkedLabel ?? "时间未知"}）：最新版本 v{latestVersion}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              还没有成功获取过版本信息，稍后再试一次。
            </p>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-md border bg-background/60 p-3">
          <CircleCheck className="h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="space-y-0.5">
            <div className="text-sm">
              {status === "checking"
                ? "正在检查…"
                : latestVersion
                  ? "当前已是最新版本"
                  : "还没有检查过版本信息"}
            </div>
            {checkedLabel ? (
              <p className="text-xs text-muted-foreground">上次检查：{checkedLabel}</p>
            ) : null}
          </div>
        </div>
      )}

      {hasUpdate && error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <Button
        variant="outline"
        className="w-full"
        onClick={checkNow}
        disabled={isChecking || isCoolingDown}
      >
        <RefreshCw className={cn("mr-2 h-4 w-4", isChecking && "animate-spin")} />
        {isChecking ? "检查中…" : isCoolingDown ? formatCooldown(cooldownLeft) : "立即检查更新"}
      </Button>
    </section>
  );
}

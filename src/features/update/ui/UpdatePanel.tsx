import { CircleAlert, CircleCheck, Download, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { cn } from "@/shared/lib/cn";

import { useUpdateCheck } from "../model/useUpdateCheck";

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
 * 更新方式是下载压缩包、覆盖到当前扩展目录、在 chrome://extensions 点重新加载。
 * 只要覆盖到**同一个目录**，扩展 ID 就不变（未打包扩展的 ID 由目录绝对路径算出），
 * chrome.storage 里的配置会原样保留，不需要导出再导入。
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

  const handleDownload = () => {
    const target = downloadUrl ?? releaseUrl;
    if (!target) return;
    window.open(target, "_blank", "noopener,noreferrer");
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
                  ? "下载后覆盖到当前扩展目录即可，配置会自动保留。"
                  : "该版本没有附带压缩包，请到发布页面下载。"}
              </p>
            </div>
          </div>

          <Button className="w-full" onClick={handleDownload}>
            <Download className="mr-2 h-4 w-4" />
            {downloadUrl ? "下载更新" : "打开发布页面"}
          </Button>

          <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
            <li>解压下载的压缩包</li>
            <li>
              覆盖到<strong className="font-medium text-foreground">当前扩展所在的同一个目录</strong>
              ——换目录会让扩展 ID 变化，配置就无法保留了
            </li>
            <li>打开 chrome://extensions，找到 XinTab 点「重新加载」</li>
          </ol>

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

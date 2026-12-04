import { cn } from "@/shared/lib/cn";

/**
 * 内容区为空时的占位提示。
 *
 * 过去这里复用了 `LinkGrid`，但该组件硬编码 `sm:grid-cols-2 lg:grid-cols-3`，
 * 与全站可配置的 `columnsPerRow` 栅格体系冲突，而且调用方只会传入空数组。
 * 空态不需要栅格，独立成一个轻量组件即可。
 */
export function EmptyState({
  hint,
  className,
}: {
  hint: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-[7rem] items-center justify-center rounded-lg border border-dashed",
        "bg-card/40 px-4 py-8 text-center text-sm text-muted-foreground",
        className,
      )}
    >
      {hint}
    </div>
  );
}

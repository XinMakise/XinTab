import { Skeleton } from "@/shared/ui/primitives/skeleton";
import { cn } from "@/shared/lib/cn";

/**
 * 骨架屏预设。
 *
 * 此前各处的加载态都是纯文本（"加载中…"），内容出现时界面会从一行文字突然跳成
 * 整屏卡片。骨架屏用与真实内容同构的占位块填满空间，切换时只做淡入，
 * 布局不跳动。
 *
 * 尺寸对齐真实卡片：`SortableLinkCard` 的 `p-3` + `SiteIcon` 的 `h-9 w-9`。
 */
export function LinkCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-3 text-card-foreground shadow-sm",
        className,
      )}
      aria-hidden="true"
    >
      <div className="flex items-start gap-3">
        <Skeleton className="h-9 w-9 shrink-0 rounded-md" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-4 w-3/5" />
          <Skeleton className="h-3 w-4/5" />
        </div>
      </div>
    </div>
  );
}

/**
 * 链接卡片栅格骨架。列宽跟随 `--app-link-card-min-width`，
 * 与真实栅格的最小列宽保持一致，避免窄窗口下占位与内容列数差太多。
 */
export function LinkGridSkeleton({
  count = 10,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      className={cn("grid gap-3", className)}
      style={{
        gridTemplateColumns:
          "repeat(auto-fill, minmax(min(100%, var(--app-link-card-min-width, 80px) * 2), 1fr))",
      }}
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, index) => (
        <LinkCardSkeleton key={index} />
      ))}
    </div>
  );
}

/** 分类区块骨架：标题 + 卡片栅格，用于整页加载态。 */
export function CategorySectionSkeleton({
  cardCount = 5,
  className,
}: {
  cardCount?: number;
  className?: string;
}) {
  return (
    <div className={cn("space-y-3", className)} aria-hidden="true">
      <div className="flex items-center gap-2">
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-4 w-6 rounded-full" />
      </div>
      <div className="rounded-lg border bg-card p-4 shadow-sm">
        <LinkGridSkeleton count={cardCount} />
      </div>
    </div>
  );
}

/** 整页骨架：搜索栏 + 分类区块，用于路由级 Suspense fallback。 */
export function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto mb-8 w-full max-w-2xl">
        <Skeleton className="h-[58px] w-full rounded-xl" />
      </div>
      <div className="space-y-6">
        <CategorySectionSkeleton cardCount={10} />
        <CategorySectionSkeleton cardCount={5} />
      </div>
    </div>
  );
}

/** 单行列表项骨架：图标 + 标题，用于书签列表、推荐网站列表等。 */
export function ListRowSkeleton({
  count = 5,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-2 px-2 py-2">
          <Skeleton className="h-4 w-4 shrink-0 rounded-sm" />
          <Skeleton className="h-4 w-2/5" />
        </div>
      ))}
    </div>
  );
}

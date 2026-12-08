import * as React from "react";
import { Pencil, Trash2 } from "lucide-react";

import { Button } from "@/shared/ui/primitives/button";
import { SiteIcon } from "@/shared/ui/links/SiteIcon";
import type { SiteLink } from "@/shared/types/link";
import { cn } from "@/shared/lib/cn";
import { getLinkDisplayUrl } from "@/shared/lib/linkTarget";
import { handleLinkClick } from "@/shared/lib/openLink";

/**
 * 链接卡片的内部内容：图标 + 标题 + 域名，以及 hover 时浮现的编辑/删除按钮。
 *
 * 抽成独立组件后，可拖拽（SortableLinkCard）与静态场景共用同一份呈现，
 * 交互反馈只在这里维护一处。父容器需提供 `group` 类名以启用 hover 态。
 */
export const LinkCardContent = React.memo(function LinkCardContent({
  link,
  onRemove,
  onEdit,
  isDragging = false,
  iconOnly = false,
}: {
  link: SiteLink;
  onRemove?: (id: string) => void;
  onEdit?: (link: SiteLink) => void;
  isDragging?: boolean;
  iconOnly?: boolean;
}) {
  return (
    <>
      <a
        href={link.url}
        rel="noreferrer"
        aria-label={link.title}
        className={cn(
          "flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          iconOnly ? "h-full w-full items-center justify-center" : "items-start gap-3",
        )}
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        style={{
          userSelect: "none",
          pointerEvents: isDragging ? "none" : "auto",
        }}
        onClick={(e) => {
          if (isDragging) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          // file:// 与 chrome:// 不能用锚点导航（Chrome 会静默拦截），改由扩展 API 打开。
          handleLinkClick(e, link.url);
        }}
      >
        <SiteIcon
          url={link.url}
          title={link.title}
          icon={link.icon}
          className="transition-transform duration-base ease-out group-hover:scale-105"
        />
        {iconOnly ? null : (
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium leading-5">{link.title}</div>
            <div className="mt-0.5 truncate text-xs leading-4 text-muted-foreground">
              {getLinkDisplayUrl(link.url)}
            </div>
          </div>
        )}
      </a>

      {onEdit || onRemove ? (
        <div
          className={cn(
            "absolute right-1 top-1 flex gap-0.5",
            "opacity-0 transition-opacity duration-fast",
            "group-hover:opacity-100 focus-within:opacity-100",
          )}
          style={{ display: isDragging ? "none" : undefined }}
        >
          {onEdit ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`编辑 ${link.title}`}
              className="h-7 w-7 bg-background/70 backdrop-blur-sm"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onEdit(link);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          ) : null}
          {onRemove ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`删除 ${link.title}`}
              className="h-7 w-7 bg-background/70 backdrop-blur-sm hover:text-destructive"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onRemove(link.id);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
});

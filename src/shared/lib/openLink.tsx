import { ToastAction } from "@/shared/ui/primitives/toast";
import { toast } from "@/shared/ui/primitives/use-toast";
import { navigateToUrl, openExtensionDetailsPage } from "@/shared/browser/linkNavigation";
import { requiresExtensionNavigation } from "@/shared/lib/linkTarget";

type ClickLike = {
  preventDefault: () => void;
  defaultPrevented?: boolean;
};

/**
 * 打开任意链接，并在打不开时给出可执行的提示。
 *
 * 普通网址走新标签页；本地 `file://` 与 `chrome://` 这类协议由扩展 API 打开，
 * 因为直接用锚点导航会被 Chrome 静默拦截，表现为「点了没反应」。
 */
export function openLink(raw: string): void {
  void (async () => {
    const result = await navigateToUrl(raw);
    if (result.status === "opened") return;

    if (result.status === "file-access-required") {
      toast({
        title: "需要先允许访问本地文件",
        description:
          "Chrome 要求扩展打开「允许访问文件网址」才能打开本地页面。进入扩展详情页开启该开关后，再点一次卡片即可。",
        action: (
          <ToastAction
            altText="打开扩展详情页"
            onClick={() => {
              void openExtensionDetailsPage();
            }}
          >
            去开启
          </ToastAction>
        ),
      });
      return;
    }

    toast({
      title: "无法打开链接",
      description: result.message,
      variant: "destructive",
    });
  })();
}

/**
 * 锚点点击的统一处理：只有本地文件/特权协议需要接管，其余保持浏览器默认行为
 * （中键、右键、Ctrl+点击等语义不变）。返回 true 表示已接管这次点击。
 */
export function handleLinkClick(event: ClickLike, url: string): boolean {
  if (event.defaultPrevented) return false;
  if (!requiresExtensionNavigation(url)) return false;

  event.preventDefault();
  openLink(url);
  return true;
}

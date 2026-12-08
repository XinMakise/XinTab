import { useEffect, useState } from "react";

import { useViewportMetrics } from "@/shared/lib/hooks/useViewportMetrics";

import { estimateRecentVisitsContentWidth } from "../lib/recentVisits";

/**
 * AppShell 的内容列。最近访问区块与它同宽（`mb-8 space-y-3`，无水平外边距）。
 */
const CONTENT_COLUMN_SELECTOR = "main";

function measureContentWidth(): number | null {
  if (typeof document === "undefined" || typeof window === "undefined") return null;

  const node = document.querySelector(CONTENT_COLUMN_SELECTOR);
  if (!(node instanceof HTMLElement)) return null;

  const style = window.getComputedStyle(node);
  const padding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
  const width = node.clientWidth - (Number.isFinite(padding) ? padding : 0);

  return width > 0 ? width : null;
}

/**
 * 最近访问栅格的可用宽度。
 *
 * 此前三处（历史拉取数量、设置面板预览、区块渲染）各算各的：前两处按视口估算，
 * 渲染处按 DOM 实测。估算把 `max-w-6xl` 当成 content-box、且用含滚动条的
 * `window.innerWidth` 判定断点，导致设置里显示的"当前显示 N 张"和实际排布对不上，
 * 历史也可能少拉而出现空位。
 *
 * 现在统一量同一棵 DOM 树，三处拿到的是同一个数。
 */
export function useRecentVisitsContentWidth(): number {
  const { width: viewportWidth, version } = useViewportMetrics();
  const [measured, setMeasured] = useState<number | null>(() => measureContentWidth());

  useEffect(() => {
    const node = document.querySelector(CONTENT_COLUMN_SELECTOR);
    const update = () => setMeasured(measureContentWidth());

    update();
    if (!node || typeof ResizeObserver === "undefined") return;

    // padding 随断点变化时 clientWidth 不变，所以还要靠 viewport version 触发；
    // 侧栏宽度变化这类不改变视口的布局调整则由 ResizeObserver 兜住。
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [version]);

  return measured ?? estimateRecentVisitsContentWidth(viewportWidth);
}

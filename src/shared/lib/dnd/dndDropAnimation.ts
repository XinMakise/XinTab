import type { DropAnimation } from "@dnd-kit/core";

/**
 * 拖拽放下时的落位动画。
 *
 * 此前三个 DragOverlay 都传 `dropAnimation={null}`，卡片是"瞬移"到新位置的，
 * 这是全站最明显的廉价感来源。启用后 dnd-kit 会在 drop 之后重新测量被拖拽
 * 元素的新位置，把 overlay 平滑送过去。
 *
 * 曲线与时长取自 src/index.css 的动效令牌，保证与卡片 hover、列表入场同源。
 * 这里不能直接引用 CSS 变量（dnd-kit 用 Web Animations API 播放），
 * 因此保持数值同步，改动令牌时需一并更新。
 */
export const DROP_ANIMATION: DropAnimation = {
  duration: 260,
  easing: "cubic-bezier(0.16, 1, 0.3, 1)",
};

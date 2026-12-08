/**
 * 落点指示器：外部链接拖入分类时用来「占一个空位」。
 *
 * 它是网格里真实的 item，会挤动后续卡片，所以只用于跨分类 / 最近访问拖入。
 * 同分类内拖拽时被拖卡片自身已是虚线占位，再插一个指示器会让整个网格重排一帧，
 * 表现为拖拽中画面闪一下（判定逻辑见 resolveDropIndicatorIndex）。
 */
export function DropIndicator() {
  return (
    <div
      data-testid="drop-indicator"
      className="rounded-lg border-2 border-dashed border-primary/40 bg-primary/5"
      style={{ minHeight: "4rem" }}
      aria-hidden
    />
  );
}

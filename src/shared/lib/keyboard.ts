type KeyboardEventLike = {
  keyCode?: number;
  isComposing?: boolean;
  nativeEvent?: {
    isComposing?: boolean;
    keyCode?: number;
  };
};

/**
 * True while an IME is composing. Enter/Arrow keys during composition belong
 * to the IME candidate window and must not submit the form or move a list.
 */
export function isImeComposing(event: KeyboardEventLike): boolean {
  const native = event.nativeEvent ?? event;
  return native.isComposing === true || native.keyCode === 229 || event.keyCode === 229;
}

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useWheelCategorySwitch } from "@/shared/lib/standard-page/useWheelCategorySwitch";

const items = [{ id: "cat-a" }, { id: "cat-b" }];

describe("useWheelCategorySwitch", () => {
  const container = document.createElement("div");

  afterEach(() => {
    container.remove();
    document.body.innerHTML = "";
  });

  it("lets small wheel deltas scroll and switches only after the threshold", () => {
    document.body.appendChild(container);
    const onChange = vi.fn();
    const containerRef = { current: container };

    renderHook(() =>
      useWheelCategorySwitch({
        containerRef,
        items,
        activeId: "cat-a",
        onChange,
        wheelStep: 100,
        minDelta: 5,
      }),
    );

    const smallWheel = new WheelEvent("wheel", {
      deltaY: 20,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      container.dispatchEvent(smallWheel);
    });
    expect(smallWheel.defaultPrevented).toBe(false);
    expect(onChange).not.toHaveBeenCalled();

    const thresholdWheel = new WheelEvent("wheel", {
      deltaY: 80,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      container.dispatchEvent(thresholdWheel);
    });
    expect(thresholdWheel.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith("cat-b");
  });
});

import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useStandardPageCategoryNavigation } from "@/shared/lib/standard-page/useStandardPageCategoryNavigation";

const items = [{ id: "cat-a" }, { id: "cat-b" }];

function WheelHarness({ onChange }: { onChange: (id: string) => void }) {
  const { categoryBarRef, categoryNavRef } = useStandardPageCategoryNavigation({
    items,
    activeId: "cat-a",
    onChange,
    wheelEnabled: true,
  });

  return (
    <div ref={categoryBarRef} data-testid="page-container">
      <div ref={categoryNavRef} data-testid="category-bar">分类栏</div>
      <div data-testid="link-content">链接卡片</div>
    </div>
  );
}

describe("useStandardPageCategoryNavigation wheel scope", () => {
  it("switches categories when wheeling over the link card content", () => {
    const onChange = vi.fn();
    render(<WheelHarness onChange={onChange} />);

    const content = screen.getByTestId("link-content");
    const wheel = new WheelEvent("wheel", {
      deltaY: 120,
      bubbles: true,
      cancelable: true,
    });

    act(() => {
      content.dispatchEvent(wheel);
    });

    expect(wheel.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith("cat-b");
  });
});

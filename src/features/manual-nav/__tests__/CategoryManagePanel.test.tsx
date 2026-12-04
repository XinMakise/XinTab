import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Accordion } from "@/shared/ui/primitives/accordion";
import { CategoryManagePanel } from "@/features/manual-nav/ui/CategoryManagePanel";

function renderPanel() {
  return render(
    <Accordion type="single" collapsible defaultValue="categories">
      <CategoryManagePanel
        categories={[]}
        onCreateCategory={vi.fn()}
        onDeleteCategory={vi.fn()}
      />
    </Accordion>,
  );
}

describe("CategoryManagePanel", () => {
  it("limits the new category name input to the import max length (100 chars)", () => {
    renderPanel();

    expect(screen.getByLabelText("新建分类")).toHaveAttribute("maxlength", "100");
  });
});

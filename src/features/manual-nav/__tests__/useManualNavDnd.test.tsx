import { useMemo, useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useManualNavDnd } from "@/features/manual-nav/model/useManualNavDnd";
import { toast } from "@/shared/ui/primitives/use-toast";
import type { ManualNavState } from "@/shared/types/manual-nav";

vi.mock("@/shared/ui/primitives/use-toast", () => ({
  toast: vi.fn(),
}));

const mockedToast = vi.mocked(toast);

const initialState: ManualNavState = {
  categories: [
    {
      id: "cat-a",
      name: "Cat A",
      links: [
        { id: "link-1", title: "Link 1", url: "https://one.example" },
        { id: "link-2", title: "Link 2", url: "https://two.example" },
      ],
    },
    {
      id: "cat-b",
      name: "Cat B",
      links: [{ id: "link-3", title: "Link 3", url: "https://three.example" }],
    },
  ],
};

const makeHook = (stateOverride?: ManualNavState, activeId?: string) => {
  const { result } = renderHook(() => {
    const [state, setState] = useState(stateOverride ?? initialState);
    const [activeCategoryId] = useState(activeId ?? (stateOverride ?? initialState).categories[0].id);
    const categoryById = useMemo(() => {
      const map = new Map<string, typeof state.categories[0]>();
      for (const category of state.categories) {
        map.set(category.id, category);
      }
      return map;
    }, [state]);

    const hook = useManualNavDnd({
      state,
      setState,
      categoryById,
    });

    return { hook, state, setState, activeCategoryId };
  });
  return result;
};

describe("useManualNavDnd", () => {
  it("reorders categories when dragging category button", () => {
    const result = makeHook();
    act(() => {
      result.current.hook.onDragStart({
        active: { id: "cat-a", data: { current: { type: "category-button" } } },
      } as never);
      result.current.hook.onDragEnd({
        active: { id: "cat-a", data: { current: { type: "category-button" } } },
        over: { id: "cat-b", data: { current: { type: "category-button" } } },
      } as never);
    });
    expect(result.current.state.categories.map((c) => c.id)).toEqual(["cat-b", "cat-a"]);
  });

  it("reorders links within the same category", () => {
    const result = makeHook();
    act(() => {
      result.current.hook.onDragEnd({
        active: { id: "link:link-1", data: { current: { type: "nav-link" } } },
        over: { id: "link:link-2", data: { current: { type: "nav-link" } } },
      } as never);
    });
    expect(result.current.state.categories[0].links.map((l) => l.id)).toEqual([
      "link-2",
      "link-1",
    ]);
  });

  it("moves link across categories without switching active category", () => {
    const result = makeHook();
    act(() => {
      result.current.hook.onDragEnd({
        active: { id: "link:link-1", data: { current: { type: "nav-link" } } },
        over: { id: "link:link-3", data: { current: { type: "nav-link" } } },
      } as never);
    });
    expect(result.current.state.categories[1].links.some((link) => link.id === "link-1")).toBe(
      true,
    );
    expect(result.current.activeCategoryId).toBe("cat-a");
  });

  it("blocks moving a link into a category that already has an equivalent URL", () => {
    const stateWithDuplicate: ManualNavState = {
      categories: [
        initialState.categories[0],
        {
          id: "cat-b",
          name: "Cat B",
          links: [{ id: "link-3", title: "One", url: "https://www.one.example/" }],
        },
      ],
    };
    const result = makeHook(stateWithDuplicate);

    act(() => {
      result.current.hook.onDragEnd({
        active: { id: "link:link-1", data: { current: { type: "nav-link" } } },
        over: { id: "link:link-3", data: { current: { type: "nav-link" } } },
      } as never);
    });

    expect(result.current.state.categories[0].links.some((link) => link.id === "link-1")).toBe(true);
    expect(result.current.state.categories[1].links.map((link) => link.id)).toEqual(["link-3"]);
    expect(mockedToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "已存在" }),
    );
  });

  it("switches dragOverZone when dragging over category button", () => {
    const result = makeHook();
    act(() => {
      result.current.hook.onDragOver({
        active: { id: "link:link-1", data: { current: { type: "nav-link" } } },
        over: { data: { current: { type: "category-button" } }, id: "cat-b" },
      } as never);
    });
    expect(result.current.hook.dragOverZone).toBe("category-bar");
  });

  it("clears drag state on cancel", () => {
    const result = makeHook();
    act(() => {
      result.current.hook.onDragStart({
        active: { id: "link:link-1", data: { current: { type: "nav-link" } } },
      } as never);
      result.current.hook.onDragCancel();
    });
    expect(result.current.hook.activeDragLink).toBeNull();
    expect(result.current.hook.activeDragCategory).toBeNull();
    expect(result.current.hook.dragSourceCategoryId).toBeNull();
  });
});


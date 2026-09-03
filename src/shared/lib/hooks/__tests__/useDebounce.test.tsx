import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useDebouncedCallback } from "@/shared/lib/hooks/useDebounce";

afterEach(() => {
  vi.useRealTimers();
});

describe("useDebouncedCallback", () => {
  it("flushes the latest pending call when the component unmounts", () => {
    vi.useFakeTimers();
    const callback = vi.fn();
    const { result, unmount } = renderHook(() => useDebouncedCallback(callback, 300));

    act(() => {
      result.current("first");
      result.current("latest");
    });
    unmount();

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith("latest");
  });

  it("does not call the callback again after the timer has fired", () => {
    vi.useFakeTimers();
    const callback = vi.fn();
    const { result, unmount } = renderHook(() => useDebouncedCallback(callback, 300));

    act(() => {
      result.current("saved");
      vi.advanceTimersByTime(300);
    });
    unmount();

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith("saved");
  });
});

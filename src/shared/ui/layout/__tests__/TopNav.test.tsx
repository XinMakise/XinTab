import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

import { TopNav } from "../TopNav";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="path">{location.pathname}</div>;
}

function renderNav(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TopNav />
      <LocationProbe />
    </MemoryRouter>,
  );
}

function getNav() {
  return screen.getByRole("navigation", { name: "主导航" });
}

describe("TopNav 滚轮切换", () => {
  it("在胶囊上下滚一次切到相邻页签", () => {
    renderNav("/");
    expect(screen.getByTestId("path")).toHaveTextContent("/");

    fireEvent.wheel(getNav(), { deltaY: 120 });

    expect(screen.getByTestId("path")).toHaveTextContent("/bookmarks");
  });

  it("向上滚回到上一页", () => {
    renderNav("/bookmarks");

    fireEvent.wheel(getNav(), { deltaY: -120 });

    expect(screen.getByTestId("path")).toHaveTextContent("/");
  });

  it("轻微滚动不触发切换", () => {
    renderNav("/");

    fireEvent.wheel(getNav(), { deltaY: 8 });

    expect(screen.getByTestId("path")).toHaveTextContent("/");
  });

  it("第一页继续向上滚时保持不动", () => {
    renderNav("/");

    fireEvent.wheel(getNav(), { deltaY: -120 });

    expect(screen.getByTestId("path")).toHaveTextContent("/");
  });

  it("一次长滚动只切换一页", () => {
    renderNav("/");

    fireEvent.wheel(getNav(), { deltaY: 400 });
    fireEvent.wheel(getNav(), { deltaY: 400 });

    expect(screen.getByTestId("path")).toHaveTextContent("/bookmarks");
  });
});

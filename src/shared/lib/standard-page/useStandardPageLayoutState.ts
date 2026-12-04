import { useStandardPageCategoryNavigation } from "./useStandardPageCategoryNavigation";

type StandardPageLayoutItem = {
  id: string;
};

type UseStandardPageLayoutStateOptions<T extends StandardPageLayoutItem> = {
  items: T[];
  activeId?: string;
  onChange: (id: string) => void;
  layout: "top" | "left" | "all";
  scrollOnChange?: boolean;
};

/**
 * 分类导航的布局状态：当前分类、分类栏 refs 与滚轮切换。
 *
 * 栅格列数由 `useResponsiveGridStyle` 在各内容面板内按容器宽度实测，
 * 因此这里不再统一计算 `gridStyle`，也不再接收 `columnsPerRow`。
 */
export function useStandardPageLayoutState<T extends StandardPageLayoutItem>({
  items,
  activeId,
  onChange,
  layout,
  scrollOnChange = false,
}: UseStandardPageLayoutStateOptions<T>) {
  return useStandardPageCategoryNavigation({
    items,
    activeId,
    onChange,
    wheelEnabled: layout !== "all",
    scrollOnChange,
  });
}

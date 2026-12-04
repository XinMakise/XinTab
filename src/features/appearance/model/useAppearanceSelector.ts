import { useSyncExternalStore } from "react";

import {
  getCurrentAppearance,
  subscribeAppearance,
  type AppearanceSettings,
} from "../lib/appearance";

/**
 * 订阅外观配置的单值选择器。
 *
 * 直接在渲染期调用 `getCurrentAppearance()` 不会订阅更新：外观面板改动
 * `categoryContainerEnabled` 之类的开关后，读取方不会重渲染，界面会停留在
 * 旧值。这里用 `useSyncExternalStore` 订阅，并只在该字段真正变化时重渲染。
 *
 * `selector` 必须是纯函数；返回原始值时由 React 做 `Object.is` 比较。
 */
export function useAppearanceSelector<T>(selector: (settings: AppearanceSettings) => T): T {
  return useSyncExternalStore(
    subscribeAppearance,
    () => selector(getCurrentAppearance()),
    () => selector(getCurrentAppearance()),
  );
}

/** 分类容器开关的响应式版本，供首页与收藏页的内容容器共用。 */
export function useCategoryContainerEnabled(): boolean {
  return useAppearanceSelector((settings) => settings.categoryContainerEnabled);
}

/**
 * 链接卡片布局常量与阈值。
 *
 * 判定公式现在只在 `shared/lib/appScale` 保留一份（栅格层按容器实测列宽调用），
 * 这里仅做再导出，保留既有导入路径。
 */
export {
  BASE_LINK_CARD_ICON_ONLY_SIZE as LINK_CARD_ICON_ONLY_SIZE,
  BASE_LINK_CARD_MIN_WIDTH as LINK_CARD_ICON_ONLY_THRESHOLD,
  shouldUseIconOnlyLinkCard,
} from "@/shared/lib/appScale";

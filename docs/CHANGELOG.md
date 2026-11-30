# Changelog

All notable changes to this project will be documented in this file.

Format: `[version] - YYYY-MM-DD` / type: `Added` `Changed` `Fixed` `Removed`

---

## [Unreleased]

### Changed
- 站点图标改为按清晰度排序解析：优先使用网站自带的矢量图标与高分屏图标（`favicon.svg`、`apple-touch-icon`、`android-chrome-192/512`），再回退到 `favicon.ico` 与第三方图标服务
- Chrome 缓存图标按图标的实际显示像素（含高分屏倍率）请求，不再固定 32px，高分屏下不再模糊
- 图标探测改为按质量顺序错峰并发，单个来源超时不再阻塞后续来源；同时探测数量有并发上限
- 图标解析结果与“已确认没有更好的来源”状态一并缓存，重复打开新标签页不再重复探测

### Fixed
- 网站从未访问过时不再被 Chrome 默认地球图标长期占位，站点自有高清图标会在后台替换它
- 图标渲染失败后自动降级到下一个来源，而不是停留在失败状态

---

## [0.3.0] - 2026-04-22

### Added
- Quick Edit 双栏拖拽对话框
- 书签拖拽排序与跨分类移动
- 最近访问拖入导航分类

### Fixed
- Quick Edit 搜索态下跨分类移动行为漂移问题

---

## [0.2.0] - 2026-03-18

### Added
- 书签页编辑、排序、删除链路
- 导入/导出（覆盖 + 合并两种模式）
- 自定义网站图标（preset / text / auto 三种模式）
- 外观系统（主题、透明度、背景图、字体）

---

## [0.1.0] - 2026-03-01

### Added
- 手动导航分类与链接管理
- Chrome 书签页展示
- 搜索栏与自定义搜索引擎
- 双运行模式（Chrome 扩展 / 独立 Web 应用）

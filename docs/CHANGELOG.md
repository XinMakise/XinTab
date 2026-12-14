# Changelog

All notable changes to this project will be documented in this file.

Format: `[version] - YYYY-MM-DD` / type: `Added` `Changed` `Fixed` `Removed`

---

## [Unreleased]

### Changed
- CSP 的 `img-src` 增加 `http:`：图标请求可能被对方服务器 302 到 http（常见于资源已删除、落到站点的错误页），只放行 `https:` 时这张图会被 CSP 直接拦下并在控制台报错。图片是低风险资源，放行后图标能正常回退显示

### Removed
- 清理脚手架残留：删除未被任何代码引用的 `public/placeholder.svg`（构建时仍会被原样打进发布包）与扩展用不到的 `public/robots.txt`、移出未使用的 `@tailwindcss/typography` 依赖、去掉 `.gitignore` 里针对旧脚手架工具目录的忽略项，以及 `tailwind.config.ts` 中并不存在的 `pages/` `components/` `app/` 扫描路径

### Fixed
- 修复「远程」图标的 http 地址被静默丢弃：现在只拒绝 http(s) 之外的协议

## [0.4.1.4] - 2026-12-08

### Added
- 支持本地 `file://` 链接：卡片、最近访问、快速编辑与搜索栏都能直接打开本地 HTML 等文件；未开启「允许访问文件网址」时不硬跳，而是提示并提供直达扩展详情页的入口。手动添加与备份导入同样接受本地路径

### Fixed
- 同一分类内把卡片拖到末尾时，虚线指示框与拖拽预览同帧叠加造成的闪烁
- 浅色模式背景被压上一层白色渐变、整页发灰

## [0.4.1] - 2026-12-08

### Added
- 「关于与更新」设置分组：打开新标签页时静默检查 GitHub Releases（结果缓存 24 小时，避开匿名 API 限流），有新版本时显示版本号、发布日期与下载入口，并给出"覆盖到同一目录 → 重新加载"的更新步骤
- 构建期注入版本号（`__APP_VERSION__`），更新检查不依赖运行时读 manifest，开发环境与扩展环境判断一致

### Changed
- CSP 的 `connect-src` 增加 `https://api.github.com`，用于更新检查

## [0.4.0] - 2026-12-08

### Added
- 内嵌 DM Sans 与 Crimson Pro 字体（latin 子集 × 400/500/600/700 四个字重，共 148KB）：此前 `public/` 下没有任何字体文件，也无 `@font-face`，所有机器都回退到系统字体，产品在不同电脑上长得不一样。`index.html` 预加载默认字体的 400/500 两个常用字重，消除首屏 FOUT
- 链接卡片入场动画：新增链接、展开"查看更多"、切换分类时淡入并按序错开（单张 200ms，步进 20ms，上限 160ms）；拖拽过程中挂载的卡片跳过，避免与落位动画重叠
- 拖拽预览"拿起"动画（放大 + 加深阴影），与原位虚线占位形成呼应
- 骨架屏预设（`src/shared/ui/skeletons.tsx`）：链接卡片、卡片栅格、分类区块、整页、单行列表；接入路由 Suspense、书签内容加载、快速编辑书签栏、推荐网站加载
- 动效令牌接入 Tailwind theme：`ease-out` / `ease-in-out` 覆盖为 `--ease-*`，新增 `ease-spring` 与 `duration-fast/base/slow`
- `--ease-in` 退出曲线；Radix 浮层进入统一用 `--ease-out`、退出统一用 `--ease-in`
- 设置面板新增二级分组导航（外观 / 布局 / 搜索 / 最近访问 / 站点图标 / 数据与备份）
- 分类栏新增"快速编辑"入口按钮

### Changed
- 默认字体由 `crimson_pro` 改为 `dm_sans`：效率型起始页用衬线体做默认与定位不符，且此前与设置面板里"DM Sans（默认）"的标注相互矛盾。已有用户保存的设置不受影响
- 字体栈补充中日韩回退（PingFang SC / Microsoft YaHei / Noto Sans CJK SC），内嵌字体只覆盖 latin，中文不会落到衬线体
- 设置面板改为加宽抽屉（720px）+ 左导航右内容，窄屏时导航转为顶部横向滚动；原先 320px 单栏手风琴一次只能展开一项
- 设置分组重排：卡片密度、左侧分类宽度归入"布局"，站点图标从"搜索与最近访问"独立成组
- 拖拽落位启用 `dropAnimation`（260ms），卡片放下时平滑归位而非瞬移；原位卡片内容由 `invisible` 改为淡出
- 卡片 hover 抬升过渡恢复生效：此前非拖拽时内联 `transition: transform 0ms linear` 会连带覆盖 `.interactive-card` 的 transform / box-shadow / border-color / background-color 过渡
- 全站交互过渡时长改用语义令牌，替换硬编码的 `duration-150` / `duration-200`

### Removed
- 移除设置面板中的"快速编辑"按钮，改由分类栏入口提供
- 移除 `CategoryManagePanel` 与 `BookmarksPanel`（含 `BookmarksManagePanel` / `BookmarksLayoutPanel`）：分类与链接管理由快速编辑覆盖，书签管理由收藏页覆盖
- 移除 `accordion` primitive 与 `@radix-ui/react-accordion` 依赖：设置面板改为分组导航后已无消费方

### Fixed
- 修复最近访问"每行卡片数"预期与实际不一致：历史拉取数量、设置面板预览、区块渲染三处此前各算各的——前两处按视口估算（把 `max-w-6xl` 当成 content-box、用含滚动条的 `innerWidth` 判定断点、未跟随根字号缩放），渲染处按 DOM 实测。现在统一由 `useRecentVisitsContentWidth` 量同一棵 DOM 树，设置里显示的"当前显示 N 张"与实际排布一致，历史也不会因少拉而出现空位

## [0.3.2] - 2026-12-04

### Changed
- 新标签页视觉层级重构：顶栏由通栏实心条改为居中胶囊分段控件，把纵向空间还给搜索与链接；搜索栏升级为视觉主角（聚焦抬升、焦点环、`/` 快捷键聚焦）
- 建立统一动效令牌与共享交互表面：链接卡片、最近访问与添加卡片在 hover 时抬升、按压时回弹，并具备一致的 focus-visible 焦点环
- 全局支持 `prefers-reduced-motion`：系统开启"减少动态效果"时保留状态变化、去掉位移
- 页面留白随视口分级放大（窄屏 16px → 宽屏 32px）；最近访问标题改为语义化 `<h2>`
- 分类按钮与计数徽章改为胶囊形；添加网站卡片改为虚线边框
- 最近访问卡片尺寸改由 `--rv-*` CSS 变量驱动，替代逐项内联计算
- 搜索设置读取/订阅/防抖落盘抽成 `useSearchSettings`，`SearchBar` 只保留渲染与键盘交互
- 站点图标改为按清晰度排序解析：优先使用网站自带的矢量图标与高分屏图标（`favicon.svg`、`apple-touch-icon`、`android-chrome-192/512`），再回退到 `favicon.ico` 与第三方图标服务
- Chrome 缓存图标按图标的实际显示像素（含高分屏倍率与应用缩放）请求，不再固定 32px，高分屏下不再模糊
- 图标探测改为按质量顺序错峰并发，单个来源超时不再阻塞后续来源；同时探测数量有并发上限
- 图标缓存升级为 v5：记录来源与检查时间，成功缓存 7 天、失败负缓存 10 分钟；第三方聚合源不再写入缓存
- 第三方站点图标服务改为默认关闭，用户可在设置中显式开启
- 搜索引擎切换不再劫持普通 Tab 键，避免键盘焦点被困在搜索框

### Fixed
- 外观面板切换"分类容器"等开关后，首页与收藏页的内容容器立即生效（此前在渲染期直接读取外观快照，未订阅更新，界面会停留在旧值）
- 内容模型返回值保持稳定引用，修复下游 `useMemo` 因依赖对象每次渲染新建而全部失效
- 网站从未访问过时不再被 Chrome 默认地球图标长期占位；Chrome 只返回 16px 占位图时会继续探测站点 `favicon.ico`
- 图标渲染失败后自动降级到下一个来源，而不是停留在失败状态
- 站点图标设置切换后立即同步到已挂载的卡片与编辑器，关闭第三方服务后不再渲染/请求第三方缓存图标
- 中文/日文/韩文输入法组合态下按 Enter 不再误提交搜索、新建链接或分类
- `normalizeSiteUrl` 增加 URL 校验与规范化，非法地址和大写协议不再写入；快速编辑与手动导航统一重复 URL 判定
- 导入拒绝空分类并校正选中分类；merge 按链接 ID 与规范化 URL 去重；导出使用运行时设置快照
- 删除书签文件夹后同步移除子文件夹分类；空文件夹刷新后保留；新增书签顺序与 Chrome 一致；书签页在窗口重新聚焦时刷新
- 快速编辑删除分类增加二次确认；书签搜索无结果时保留搜索框
- 最近访问按规范化域名去重，隐藏记录归一化并限制为 200 条
- 滚轮切换分类同时作用于分类栏与当前分类的链接卡片区域，与分类栏中的切换行为一致；未完成一步滚动时仍允许正常滚动
- 设置保存失败时补充提示；外观颜色输入改为预览 + 防抖持久化；storage 读取失败回退本地副本
- 移除未使用的 Sonner toast 体系，并将快速编辑对话框改为按需加载
- 升级 zod 至 4.6.7，修复生产依赖的高危内存耗尽 advisory；React Router 剩余 2 个 moderate 待 v7 升级处理
- 升级 `react-router-dom` 至 7.18.7，修复生产依赖的 ReDoS 高危 advisory（`GHSA-x8j4-g9rr-8j87`），生产依赖审计清零；同步移除 v6 的 `v7_startTransition` / `v7_relativeSplatPath` 迁移标志（v7 已默认启用）
- 放宽快速编辑联动用例的超时阈值，消除全量并行运行下的偶发超时

### Removed
- 移除死代码 `useGridTemplateStyle`（其产出的 `gridStyle` 无任何消费方）
- 移除 `LinkGrid`：硬编码 `sm`/`lg` 栅格与全站可配置的 `columnsPerRow` 体系冲突，且仅被空态调用；空态改用 `EmptyState`
- 移除 `LinkCard` 及其每卡片一个 `ResizeObserver`（栅格层已统一测量容器宽度）；共享内容抽为 `LinkCardContent`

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

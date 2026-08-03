# XinTab 隐私说明

XinTab 是一个 Chrome 新标签页扩展。扩展不会收集、出售或主动上传你的个人数据。

## 本地数据

XinTab 会在浏览器本地或 Chrome 同步存储中保存以下设置：

- 手动导航分类和链接
- 搜索栏、最近访问、外观和布局设置
- 书签页展示设置
- 站点图标缓存

这些数据用于恢复你的新标签页配置。

## Chrome 权限

XinTab 使用以下 Chrome 权限：

- `bookmarks`：读取和管理 Chrome 书签，用于书签页展示与编辑。
- `history`：读取最近访问记录，用于搜索建议和最近访问模块。
- `storage`：保存扩展配置。
- `favicon`：优先从 Chrome 本地图标接口读取站点图标。

## 网络请求

XinTab 默认会连接站点候选目录服务，并尝试从你保存的网站自身地址读取公开图标文件：

- `https://xintab-site-catalog.pages.dev`

目录服务用于获取推荐网站和推荐图标；网站自身图标请求通常访问 `/favicon.ico`、`/apple-touch-icon.png` 等公开路径，因此对应网站可能收到图标请求。

“第三方图标服务”默认关闭。开启后，XinTab 可能向 Google Favicons、Simple Icons、favicon.im 请求站点图标。这些服务可能接收到对应站点域名。

## 导入与导出

导入和导出的备份文件由你手动选择和保存。XinTab 不会自动上传备份文件。

## 联系

如需反馈隐私问题，请通过项目仓库提交 Issue。

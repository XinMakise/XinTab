/**
 * 内置默认背景：随扩展一起打包的静态资源，不占 IndexedDB。
 *
 * 走 `public/` 而不是在首次运行时把图片转成 data URL 存进 IndexedDB：
 * 这是一张固定图片，没必要把几 MB 的 base64 复制一份到存储里，
 * 那样既拖慢首屏，也会把备份体积撑大。
 */
export const BUILTIN_BACKGROUND_URL = "/backgrounds/default.webp";

/**
 * 用户主动「移除背景」时写进 `backgroundImageKey` 的哨兵值。
 *
 * `null` 表示「没选过 → 用内置默认背景」，`"none"` 才是真的不要背景图。
 * 两者混用的话，用户移除背景后默认图又会自己冒出来。
 */
export const BACKGROUND_NONE_KEY = "none";

/** 该 key 是否需要从 IndexedDB 里取用户上传的图片。 */
export function isStoredBackgroundKey(key: string | null | undefined): key is string {
  return typeof key === "string" && key.length > 0 && key !== BACKGROUND_NONE_KEY;
}

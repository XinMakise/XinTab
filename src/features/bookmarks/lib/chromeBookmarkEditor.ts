import { callChromeApi, getChrome, hasChromeBookmarks } from "@/shared/browser/chrome";

/**
 * Remove a bookmark from Chrome bookmarks
 */
export async function removeBookmark(bookmarkId: string): Promise<void> {
  if (!hasChromeBookmarks()) {
    throw new Error("Chrome bookmarks API is not available");
  }

  const remove = getChrome()?.bookmarks?.remove;
  if (!remove) throw new Error("Chrome bookmarks remove API is not available");
  await callChromeApi<undefined>((done) => remove(bookmarkId, () => done(undefined)), "删除书签失败");
}

/**
 * Create a new bookmark in a folder
 */
export async function createBookmark(
  parentId: string,
  title: string,
  url: string,
  index?: number,
): Promise<{ id: string }> {
  if (!hasChromeBookmarks()) {
    throw new Error("Chrome bookmarks API is not available");
  }

  const create = getChrome()?.bookmarks?.create;
  if (!create) throw new Error("Chrome bookmarks create API is not available");
  return callChromeApi<{ id: string }>(
    (done) => create({ parentId, index, title, url }, (result) => done(result as { id: string })),
    "创建书签失败",
  );
}

/**
 * Create a new bookmark folder
 */
export async function createBookmarkFolder(
  parentId: string,
  title: string,
): Promise<{ id: string }> {
  if (!hasChromeBookmarks()) {
    throw new Error("Chrome bookmarks API is not available");
  }

  const create = getChrome()?.bookmarks?.create;
  if (!create) throw new Error("Chrome bookmarks create API is not available");
  return callChromeApi<{ id: string }>(
    (done) => create({ parentId, title }, (result) => done(result as { id: string })),
    "创建书签文件夹失败",
  );
}

/**
 * Update a bookmark or folder
 */
export async function updateBookmark(
  bookmarkId: string,
  changes: { title?: string; url?: string },
): Promise<void> {
  if (!hasChromeBookmarks()) {
    throw new Error("Chrome bookmarks API is not available");
  }

  const update = getChrome()?.bookmarks?.update;
  if (!update) throw new Error("Chrome bookmarks update API is not available");
  await callChromeApi<unknown>((done) => update(bookmarkId, changes, (result) => done(result)), "更新书签失败");
}

/**
 * Move a bookmark to another folder (or reorder in the same folder)
 */
export async function moveBookmark(
  bookmarkId: string,
  destination: { parentId?: string; index?: number },
): Promise<void> {
  if (!hasChromeBookmarks()) {
    throw new Error("Chrome bookmarks API is not available");
  }

  const move = getChrome()?.bookmarks?.move;
  if (!move) throw new Error("Chrome bookmarks move API is not available");
  await callChromeApi<unknown>((done) => move(bookmarkId, destination, (result) => done(result)), "移动书签失败");
}

/**
 * Remove a bookmark folder (will fail if not empty)
 */
export async function removeBookmarkFolder(folderId: string): Promise<void> {
  if (!hasChromeBookmarks()) {
    throw new Error("Chrome bookmarks API is not available");
  }

  const removeTree = getChrome()?.bookmarks?.removeTree;
  if (!removeTree) throw new Error("Chrome bookmarks removeTree API is not available");
  await callChromeApi<undefined>(
    (done) => removeTree(folderId, () => done(undefined)),
    "删除书签文件夹失败",
  );
}

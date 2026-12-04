import { useCallback, useMemo } from "react";
import type { Dispatch, SetStateAction } from "react";

import { extractSiteName, isSameSiteUrl } from "@/entities/link";
import { MAX_CATEGORY_NAME_LENGTH, MAX_LINK_TITLE_LENGTH } from "@/shared/lib/limits";
import { toast } from "@/shared/ui/primitives/use-toast";
import type { Category } from "@/shared/types/category";
import type { ManualNavState } from "@/shared/types/manual-nav";
import type { RecentVisitItem } from "@/shared/types/recent-visit";
import type { SiteLink } from "@/shared/types/link";

type UseManualNavCategoriesOptions = {
  state: ManualNavState;
  setState: Dispatch<SetStateAction<ManualNavState>>;
  setActiveCategoryId: Dispatch<SetStateAction<string>>;
};

export function useManualNavCategories({
  state,
  setState,
  setActiveCategoryId,
}: UseManualNavCategoriesOptions) {
  const categoryById = useMemo(() => {
    const next = new Map<string, Category>();
    for (const category of state.categories) {
      next.set(category.id, category);
    }
    return next;
  }, [state.categories]);

  const createCategory = useCallback((name: string) => {
    const nextName = Array.from(name.trim()).slice(0, MAX_CATEGORY_NAME_LENGTH).join("");
    if (!nextName) return;

    const id = `cat_${crypto.randomUUID()}`;
    setState((prev) => ({
      ...prev,
      categories: [...prev.categories, { id, name: nextName, links: [] }],
    }));
    setActiveCategoryId(id);
  }, [setActiveCategoryId, setState]);

  const deleteCategory = useCallback((id: string) => {
    const remaining = state.categories.filter((category) => category.id !== id);
    setState((prev) => ({ ...prev, categories: remaining }));
    setActiveCategoryId((prevId) => {
      if (prevId !== id) return prevId;
      return remaining[0]?.id ?? prevId;
    });
  }, [setActiveCategoryId, setState, state.categories]);

  const renameCategory = useCallback((id: string, newName: string) => {
    const nextName = Array.from(newName.trim()).slice(0, MAX_CATEGORY_NAME_LENGTH).join("");
    if (!nextName) return;

    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((category) =>
        category.id === id ? { ...category, name: nextName } : category,
      ),
    }));
  }, [setState]);

  const onAddLink = useCallback((categoryId: string, link: SiteLink): boolean => {
    const category = state.categories.find((item) => item.id === categoryId);
    if (!category) return false;

    if (category.links.some((item) => isSameSiteUrl(item.url, link.url))) {
      toast({
        title: "已存在",
        description: "该分类里已有相同 URL。",
      });
      return false;
    }

    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((item) =>
        item.id === categoryId ? { ...item, links: [...item.links, link] } : item,
      ),
    }));
    return true;
  }, [setState, state.categories]);

  const onRemoveLink = useCallback((categoryId: string, linkId: string) => {
    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((category) =>
        category.id === categoryId
          ? { ...category, links: category.links.filter((link) => link.id !== linkId) }
          : category,
      ),
    }));
  }, [setState]);

  const onUpdateLink = useCallback((categoryId: string, updatedLink: SiteLink): boolean => {
    const category = state.categories.find((item) => item.id === categoryId);
    if (!category) return false;

    if (
      category.links.some(
        (link) => link.id !== updatedLink.id && isSameSiteUrl(link.url, updatedLink.url),
      )
    ) {
      toast({
        title: "已存在",
        description: "该分类里已有相同 URL。",
      });
      return false;
    }

    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((item) =>
        item.id === categoryId
          ? {
              ...item,
              links: item.links.map((link) =>
                link.id === updatedLink.id ? updatedLink : link,
              ),
            }
          : item,
      ),
    }));
    return true;
  }, [setState, state.categories]);

  const onUpdateLinkTitle = useCallback((linkId: string, categoryId: string, newTitle: string) => {
    const nextTitle = Array.from(newTitle.trim()).slice(0, MAX_LINK_TITLE_LENGTH).join("");
    if (!nextTitle) return;

    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((category) =>
        category.id === categoryId
          ? {
              ...category,
              links: category.links.map((link) =>
                link.id === linkId ? { ...link, title: nextTitle } : link,
              ),
            }
          : category,
      ),
    }));
  }, [setState]);

  const addRecentVisitToCategory = useCallback((
    categoryId: string,
    visit: RecentVisitItem,
    insertIndex?: number,
  ) => {
    const category = state.categories.find((item) => item.id === categoryId);
    if (!category) return;

    if (category.links.some((link) => isSameSiteUrl(link.url, visit.url))) {
      toast({
        title: "已存在",
        description: `「${category.name}」中已有相同 URL。`,
      });
      return;
    }

    const newLink = {
      id: crypto.randomUUID(),
      title: (visit.title.trim() || extractSiteName(visit.url)).slice(0, MAX_LINK_TITLE_LENGTH),
      url: visit.url,
    };

    const clampedIndex =
      typeof insertIndex === "number"
        ? Math.max(0, Math.min(insertIndex, category.links.length))
        : category.links.length;

    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((item) => {
        if (item.id !== categoryId) return item;
        const nextLinks = [...item.links];
        nextLinks.splice(clampedIndex, 0, newLink);
        return { ...item, links: nextLinks };
      }),
    }));

    setActiveCategoryId(categoryId);
    toast({
      title: "已添加",
      description: `已加入「${category.name}」`,
    });
  }, [setActiveCategoryId, setState, state.categories]);

  const handleDeleteCategoryFromSettings = useCallback((id: string) => {
    if (state.categories.length <= 1) {
      toast({ title: "至少保留一个分类" });
      return;
    }
    deleteCategory(id);
  }, [deleteCategory, state.categories.length]);

  return {
    categoryById,
    createCategory,
    deleteCategory,
    renameCategory,
    onAddLink,
    onRemoveLink,
    onUpdateLink,
    onUpdateLinkTitle,
    addRecentVisitToCategory,
    handleDeleteCategoryFromSettings,
  };
}

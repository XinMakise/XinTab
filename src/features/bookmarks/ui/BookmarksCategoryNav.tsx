import { Plus, Settings } from "lucide-react";
import {
  SortableContext,
  horizontalListSortingStrategy,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";

import { SortableCategoryButton } from "@/shared/ui/standard-page/SortableCategoryButton";
import { Button } from "@/shared/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/primitives/dialog";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";
import { cn } from "@/shared/lib/cn";
import { isImeComposing } from "@/shared/lib/keyboard";
import { MAX_CATEGORY_NAME_LENGTH } from "@/shared/lib/limits";
import type { Category } from "@/shared/types/category";

export type BookmarksCategoryNavProps = {
  categories: Category[];
  layout: "top" | "left" | "all";
  activeCategoryId?: string;
  dragSourceCategoryId?: string;
  editingCategoryId: string | null;
  addCategoryDialogOpen: boolean;
  newCategoryName: string;
  onSelectCategory: (categoryId: string) => void;
  onStartEditCategory: (categoryId: string) => void;
  onRenameCategory: (categoryId: string, newName: string) => void;
  onAddCategoryDialogOpenChange: (open: boolean) => void;
  onNewCategoryNameChange: (value: string) => void;
  onSubmitNewCategory: () => void;
  onOpenSettings?: () => void;
};

export function BookmarksCategoryNav({
  categories,
  layout,
  activeCategoryId,
  dragSourceCategoryId,
  editingCategoryId,
  addCategoryDialogOpen,
  newCategoryName,
  onSelectCategory,
  onStartEditCategory,
  onRenameCategory,
  onAddCategoryDialogOpenChange,
  onNewCategoryNameChange,
  onSubmitNewCategory,
  onOpenSettings,
}: BookmarksCategoryNavProps) {
  // 没有分类时也要渲染：否则全新用户（Chrome 里还没有任何书签）连「+ 添加分类」
  // 的入口都没有，只能跑去书签管理器建文件夹。
  const strategy =
    layout === "left"
      ? verticalListSortingStrategy
      : horizontalListSortingStrategy;

  return (
    <SortableContext
      items={categories.map((category) => category.id)}
      strategy={strategy}
    >
      <div
        className={
          layout === "left"
            ? "shrink-0 space-y-2 overflow-y-auto scrollbar-transparent"
            : "flex flex-wrap items-center gap-2"
        }
      >
        {categories.map((category) => (
          <div key={category.id} data-category-id={category.id}>
            <SortableCategoryButton
              id={category.id}
              name={category.name}
              count={category.links.length}
              isActive={activeCategoryId === category.id}
              isDragSource={category.id === dragSourceCategoryId}
              onClick={() => onSelectCategory(category.id)}
              layout={layout}
              droppable={true}
              isEditing={editingCategoryId === category.id}
              onStartEdit={() => onStartEditCategory(category.id)}
              onRename={(newName) => onRenameCategory(category.id, newName)}
            />
          </div>
        ))}

        <div
          className={
            layout === "left"
              ? "w-full space-y-2 p-1"
              : "flex shrink-0 flex-col items-start gap-2"
          }
        >
          <Dialog open={addCategoryDialogOpen} onOpenChange={onAddCategoryDialogOpenChange}>
            <DialogTrigger asChild>
              <Button
                variant="secondary"
                size="default"
                className={cn("app-card-material app-category-action", layout === "left" && "w-full justify-center")}
                aria-label="添加分类"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>添加分类</DialogTitle>
                <DialogDescription>在书签栏下创建新的文件夹</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="bm-category-name">分类名称</Label>
                  <Input
                    id="bm-category-name"
                    placeholder="例如：开发 / 学习"
                    maxLength={MAX_CATEGORY_NAME_LENGTH}
                    value={newCategoryName}
                    onChange={(event) => onNewCategoryNameChange(event.target.value)}
                    onKeyDown={(event) => {
                      if (isImeComposing(event)) return;
                      if (event.key === "Enter") onSubmitNewCategory();
                    }}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="secondary" onClick={() => onAddCategoryDialogOpenChange(false)}>
                  取消
                </Button>
                <Button onClick={onSubmitNewCategory} disabled={!newCategoryName.trim()}>
                  添加
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {onOpenSettings ? (
            <Button
              type="button"
              variant="secondary"
              size="default"
              className={cn(
                "app-card-material app-category-action",
                layout === "left" ? "w-full justify-center xl:hidden" : "xl:hidden",
              )}
              aria-label="设置"
              onClick={onOpenSettings}
            >
              <Settings className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </div>
    </SortableContext>
  );
}

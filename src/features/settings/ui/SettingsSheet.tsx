import { lazy, Suspense, useState } from "react";
import { PenLine } from "lucide-react";

import { Accordion } from "@/shared/ui/primitives/accordion";
import { Button } from "@/shared/ui/primitives/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/ui/primitives/sheet";

import type { SettingsSheetModel } from "../model/types";
import { LayoutSettingsPanel } from "./LayoutSettingsPanel";
import { SearchSettingsPanel } from "./SearchSettingsPanel";

const AppearancePanel = lazy(() =>
  import("@/features/appearance/ui/AppearancePanel").then(({ AppearancePanel: panel }) => ({
    default: panel,
  })),
);
const CategoryManagePanel = lazy(() =>
  import("@/features/manual-nav/ui/CategoryManagePanel").then(({ CategoryManagePanel: panel }) => ({
    default: panel,
  })),
);
const BookmarksManagePanel = lazy(() =>
  import("@/features/bookmarks/ui/BookmarksPanel").then(({ BookmarksManagePanel: panel }) => ({
    default: panel,
  })),
);
const DataManagePanel = lazy(() =>
  import("@/features/backup/ui/DataManagePanel").then(({ DataManagePanel: panel }) => ({
    default: panel,
  })),
);
const QuickEditDialog = lazy(() =>
  import("@/features/quick-edit/ui/QuickEditDialog").then(({ QuickEditDialog: dialog }) => ({
    default: dialog,
  })),
);

export function SettingsSheet({
  model,
  trigger,
  open,
  onOpenChange,
}: {
  model: SettingsSheetModel;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [accordionValue, setAccordionValue] = useState<string>("layout");
  const [quickEditOpen, setQuickEditOpen] = useState(false);
  const manualModel = model.kind === "manual" ? model : null;
  const bookmarksModel = model.kind === "bookmarks" ? model : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {trigger ? <SheetTrigger asChild>{trigger}</SheetTrigger> : null}
      <SheetContent side="left" className="w-[320px] overflow-y-auto scrollbar-transparent">
        <SheetHeader>
          <SheetTitle>设置</SheetTitle>
          <SheetDescription className="sr-only">
            应用设置和配置选项
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6">
          {manualModel
            && manualModel.categoryManagement.onAddLink
            && manualModel.categoryManagement.onRemoveLink ? (
            <>
              <Button
                variant="outline"
                className="w-full mb-4"
                onClick={() => setQuickEditOpen(true)}
              >
                <PenLine className="h-4 w-4 mr-2" />
                快速编辑
              </Button>
              {quickEditOpen ? (
                <Suspense fallback={null}>
                  <QuickEditDialog
                    open={quickEditOpen}
                    onOpenChange={setQuickEditOpen}
                    categories={manualModel.categoryManagement.categories}
                    onAddLink={manualModel.categoryManagement.onAddLink}
                    onRemoveLink={manualModel.categoryManagement.onRemoveLink}
                    onUpdateLinkTitle={manualModel.categoryManagement.onUpdateLinkTitle}
                    onMoveLink={manualModel.categoryManagement.onMoveLink}
                    onCreateCategory={manualModel.categoryManagement.onCreateCategory}
                    onDeleteCategory={manualModel.categoryManagement.onDeleteCategory}
                  />
                </Suspense>
              ) : null}
            </>
          ) : null}

          <Accordion
            type="single"
            collapsible
            value={accordionValue}
            onValueChange={(value) => setAccordionValue(value || "")}
            className="space-y-4"
          >
            {manualModel ? (
              <LayoutSettingsPanel
                layout={manualModel.layout.categoryLayout}
                onLayoutChange={manualModel.layout.onCategoryLayoutChange}
                maxVisibleRows={manualModel.layout.maxVisibleRows}
                onMaxVisibleRowsChange={manualModel.layout.onMaxVisibleRowsChange}
                columnsPerRow={manualModel.layout.columnsPerRow}
                onColumnsPerRowChange={manualModel.layout.onColumnsPerRowChange}
              />
            ) : null}

            {bookmarksModel ? (
              <LayoutSettingsPanel
                layout={bookmarksModel.layout.bookmarksLayout}
                onLayoutChange={bookmarksModel.layout.onBookmarksLayoutChange}
                maxVisibleRows={bookmarksModel.layout.maxVisibleRows}
                onMaxVisibleRowsChange={bookmarksModel.layout.onMaxVisibleRowsChange}
                columnsPerRow={bookmarksModel.layout.columnsPerRow}
                onColumnsPerRowChange={bookmarksModel.layout.onColumnsPerRowChange}
              />
            ) : null}

            {manualModel ? (
              <SearchSettingsPanel
                showRecentVisits={manualModel.recentVisits.showRecentVisits}
                onShowRecentVisitsChange={manualModel.recentVisits.onShowRecentVisitsChange}
                recentVisitsRows={manualModel.recentVisits.recentVisitsRows}
                onRecentVisitsRowsChange={manualModel.recentVisits.onRecentVisitsRowsChange}
                recentVisitsCardSize={manualModel.recentVisits.recentVisitsCardSize}
                onRecentVisitsCardSizeChange={manualModel.recentVisits.onRecentVisitsCardSizeChange}
              />
            ) : null}

            <Suspense fallback={null}>
              <AppearancePanel />
            </Suspense>

            {manualModel ? (
              <Suspense fallback={null}>
                <CategoryManagePanel
                  categories={manualModel.categoryManagement.categories}
                  onCreateCategory={manualModel.categoryManagement.onCreateCategory}
                  onDeleteCategory={manualModel.categoryManagement.onDeleteCategory}
                  onAddLink={manualModel.categoryManagement.onAddLink}
                  onRemoveLink={manualModel.categoryManagement.onRemoveLink}
                  onMoveLink={manualModel.categoryManagement.onMoveLink}
                />
              </Suspense>
            ) : null}

            {bookmarksModel ? (
              <Suspense fallback={null}>
                <BookmarksManagePanel />
              </Suspense>
            ) : null}

            {manualModel ? (
              <Suspense fallback={null}>
                <DataManagePanel
                  state={manualModel.dataManagement.state}
                  onImport={manualModel.dataManagement.onImport}
                />
              </Suspense>
            ) : null}
          </Accordion>
        </div>
      </SheetContent>
    </Sheet>
  );
}

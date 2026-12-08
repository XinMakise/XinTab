import { Suspense, lazy, useState } from "react";

import { SearchBar } from "@/features/search";
import { AppShell } from "@/shared/ui/layout/AppShell";
import { ManualNavSettingsSheet } from "@/features/settings/ui/ManualNavSettingsSheet";

import { useManualNavPage } from "./useManualNavPage";
import { ManualNavPageDialogs } from "../ui/ManualNavPageDialogs";
import { ManualNavWorkspace } from "../ui/ManualNavWorkspace";

const QuickEditDialog = lazy(() =>
  import("@/features/quick-edit/ui/QuickEditDialog").then(({ QuickEditDialog: dialog }) => ({
    default: dialog,
  })),
);

export function ManualNavPage() {
  const { workspaceProps, settingsSheetProps, dialogsProps } = useManualNavPage();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickEditOpen, setQuickEditOpen] = useState(false);

  // 快速编辑从设置面板移到了分类栏入口：它是最高频的内容整理动作，
  // 不该和"改偏好"混在一起。
  const model = settingsSheetProps.model;
  const categoryManagement = model.kind === "manual" ? model.categoryManagement : null;
  const quickEditHandlers =
    categoryManagement?.onAddLink && categoryManagement?.onRemoveLink
      ? categoryManagement
      : null;

  return (
    <AppShell title="" hideHeader>
      <SearchBar />
      <ManualNavWorkspace
        {...workspaceProps}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenQuickEdit={quickEditHandlers ? () => setQuickEditOpen(true) : undefined}
      />
      <ManualNavSettingsSheet
        {...settingsSheetProps}
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
      />
      {quickEditOpen && quickEditHandlers ? (
        <Suspense fallback={null}>
          <QuickEditDialog
            open={quickEditOpen}
            onOpenChange={setQuickEditOpen}
            categories={quickEditHandlers.categories}
            onAddLink={quickEditHandlers.onAddLink!}
            onRemoveLink={quickEditHandlers.onRemoveLink!}
            onUpdateLinkTitle={quickEditHandlers.onUpdateLinkTitle}
            onMoveLink={quickEditHandlers.onMoveLink}
            onCreateCategory={quickEditHandlers.onCreateCategory}
            onDeleteCategory={quickEditHandlers.onDeleteCategory}
          />
        </Suspense>
      ) : null}
      <ManualNavPageDialogs {...dialogsProps} />
    </AppShell>
  );
}

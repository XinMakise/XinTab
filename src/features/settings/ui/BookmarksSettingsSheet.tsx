import { FloatingSettingsTrigger } from "./FloatingSettingsTrigger";
import { SettingsSheet } from "./SettingsSheet";

import type { BookmarksSettingsSheetModel } from "../model/types";

export type BookmarksSettingsSheetProps = {
  model: BookmarksSettingsSheetModel;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function BookmarksSettingsSheet(props: BookmarksSettingsSheetProps) {
  const triggerClassName = props.model.layout.bookmarksLayout === "all" ? undefined : "max-xl:hidden";

  return <SettingsSheet {...props} trigger={<FloatingSettingsTrigger className={triggerClassName} />} />;
}

import { FloatingSettingsTrigger } from "./FloatingSettingsTrigger";
import { SettingsSheet } from "./SettingsSheet";

import type { ManualSettingsSheetModel } from "../model/types";

export type ManualNavSettingsSheetProps = {
  model: ManualSettingsSheetModel;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function ManualNavSettingsSheet(props: ManualNavSettingsSheetProps) {
  const triggerClassName = props.model.layout.categoryLayout === "all" ? undefined : "max-xl:hidden";

  return <SettingsSheet {...props} trigger={<FloatingSettingsTrigger className={triggerClassName} />} />;
}

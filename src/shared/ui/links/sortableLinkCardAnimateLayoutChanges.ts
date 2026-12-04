import {
  defaultAnimateLayoutChanges,
  type AnimateLayoutChanges,
} from "@dnd-kit/sortable";

export const standardPageCardAnimateLayoutChanges: AnimateLayoutChanges = (args) => {
  return defaultAnimateLayoutChanges(args);
};

import type { TFunction } from "i18next";

/** Toast text after shrinking a free bed; a zero part is left out. */
export function resizeToastText(t: TFunction, clipped: number, removed: number): string {
  if (clipped > 0 && removed > 0) return t("planner.bedResizeClipped", { clipped, removed });
  if (clipped > 0) return t("planner.blocksClipped", { count: clipped });
  return t("planner.blocksRemoved", { count: removed });
}

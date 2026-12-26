import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "@/store";
import { useToast } from "@/components/ui/Toast";
import { useFormat } from "@/hooks/useFormat";
import { DEFAULT_FREE_GRID_CM, GRID_LIMITS } from "@/lib/plantCounts";

/**
 * Mounted once in the app shell: says when a free bed's limits refused or
 * flagged a write (gardenSlice.freeBedNotice), whichever page it came from.
 */
export function useFreeBedNotice() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { formatArea } = useFormat();
  useEffect(() => useStore.subscribe((state, prev) => {
    const notice = state.freeBedNotice;
    if (!notice || notice === prev.freeBedNotice) return;
    toast(
      notice.reason === "tooLarge"
        ? t("planner.free.tooLarge", { area: formatArea(GRID_LIMITS.freeBedCells * (DEFAULT_FREE_GRID_CM / 100) ** 2) })
        : t(`planner.free.${notice.reason}`),
      "warning",
    );
  }), [t, toast, formatArea]);
}

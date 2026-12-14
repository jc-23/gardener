import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useStore } from "@/store";
import { useSeasonGardens } from "@/hooks/useSeasonGardens";
import { archiveOf, clearInSeason } from "@/lib/currentSeason";
import { findPlanting } from "@/lib/plantingRef";
import { usePlantName } from "@/hooks/usePlantName";
import type { HarvestReadyItem } from "@/hooks/useHarvestReady";
import { clearRefusal, withCleared } from "@/lib/clearPlantings";
import { cellsUndo } from "@/lib/cellsUndo";
import { todayISO } from "@/lib/format";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { useToast } from "@/components/ui/Toast";

/**
 * "Bereits abgeräumt": sets the clearing date of the plantings a harvest-ready row counts (same bed and crop, in
 * their window). Today by default; not in the future, after planting and not after a follow-up crop on that ground.
 */
export function ClearedDialog({ item, onClose }: { item: HarvestReadyItem | null; onClose: () => void }) {
  return item ? <ClearedForm key={item.key} item={item} onClose={onClose} /> : null;
}

function ClearedForm({ item, onClose }: { item: HarvestReadyItem; onClose: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const getPlantName = usePlantName();
  const { garden, archives, updateBed } = useStore(useShallow((s) => ({ garden: s.gardens.find((g) => g.id === item.gardenId), archives: s.seasonArchives, updateBed: s.updateBed })));
  const live = garden?.beds.find((b) => b.id === item.bedId);
  // The row comes from the current season: with that one archived already the bed is the archive's, not the plan's.
  const bed = useSeasonGardens().find((g) => g.id === item.gardenId)?.beds.find((b) => b.id === item.bedId);
  const archived = bed !== live;
  const inArchive = archived && garden ? archiveOf(archives, garden, Number(todayISO().slice(0, 4)))?.beds.find((b) => b.id === item.bedId)?.cells : undefined;
  const leavesPlan = item.plantings.some((r) => {
    const c = bed && findPlanting(bed, r);
    return c && [inArchive, live?.cells].every((cells) => cells?.some((p) => p.plantId === c.plantId && p.plantedDate === c.plantedDate));
  });
  const [date, setDate] = useState(todayISO);
  const today = todayISO();
  const name = getPlantName(item.plantId);

  const refusal = bed ? clearRefusal(bed, item.plantings, date, today) : "invalid";
  const error = refusal === "future" ? t("dashboard.clearedFuture")
    : refusal === "order" ? t("dashboard.clearedOrder")
    : refusal === "invalid" && date ? t("dashboard.clearedInvalid") : undefined;

  const save = () => {
    if (!bed || refusal) return;
    const stale = () => toast(t("planner.bedResizeUndoStale"), "warning");
    let undo: (() => void) | null;
    if (archived) {
      undo = clearInSeason(item.gardenId, item.bedId, Number(today.slice(0, 4)), item.plantings, date, stale);
      if (!undo) return;
    } else {
      const before = bed.cells;
      updateBed(item.gardenId, item.bedId, { cells: withCleared(bed, item.plantings, date) });
      undo = cellsUndo(item.gardenId, item.bedId, before, stale);
    }
    toast(t("dashboard.clearedDone", { name }), "success", { action: { label: t("common.undo"), onClick: undo } });
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("dashboard.clearedTitle")}
      description={t("dashboard.clearedDescription", { name, bed: item.bedName })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={save} disabled={Boolean(refusal)}>{t("common.save")}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <DatePicker
          label={t("dashboard.clearedDate")}
          value={date}
          // No min/max here: the field would refuse such a date silently and keep the old one (Save stays on);
          // the dialog's own check names the reason and blocks Save.
          error={error}
          onChange={(e) => setDate(e.target.value)}
        />
        {leavesPlan && <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">{t("dashboard.clearedLeavesPlan", { name, year: garden?.season })}</p>}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

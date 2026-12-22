import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { getFrostProtectionWeeks, type Bed, type CellPlanting } from "@/types/garden";
import { usePlantMap } from "@/hooks/usePlants";
import { usePlantName } from "@/hooks/usePlantName";
import { useFormat } from "@/hooks/useFormat";
import { useToday } from "@/hooks/useToday";
import { useStore } from "@/store";
import { DEFAULT_STATION_CM, cellSizeOf, isFreeBed } from "@/lib/blocks";
import { toDate } from "@/lib/format";
import { isClump } from "@/lib/multisow";
import { isGroup } from "@/lib/plantGroup";
import { plantedHarvestWindow } from "@/lib/season";
import { IconButton } from "@/components/ui/IconButton";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { blockCountText, blockSizeText } from "./BlockInspector";
import { groupLabel } from "./groupText";

interface Props { bed: Bed; planting: CellPlanting; onClose: () => void }

/** What was recorded for a planting of a past season. Missing data is left out, never filled with defaults. */
export function SeasonPlanting({ bed, planting: c, onClose }: Props) {
  const { t } = useTranslation();
  const { formatDate, formatDateRange, formatNumber } = useFormat();
  const plant = usePlantMap().get(c.plantId);
  const getPlantName = usePlantName();
  const day = useToday();
  const lastFrostDate = useStore((s) => s.lastFrostDate);
  const gridCellSizeCm = useStore((s) => s.gridCellSizeCm);
  const free = isFreeBed(bed);
  const group = isGroup(c);
  const cellCm = cellSizeOf(bed, gridCellSizeCm);
  const name = group ? groupLabel(t, c, getPlantName) : [getPlantName(c.plantId), c.variety].filter(Boolean).join(" · ");

  // As in the planner: clearing ends the harvest; cleared before it starts, there was none. A group's crops differ.
  const full = plant && !group && c.plantedDate
    ? plantedHarvestWindow(plant, [c.plantedDate], { lastFrostDate, now: day, protectionWeeks: getFrostProtectionWeeks(bed) })
    : null;
  const cleared = c.clearedDate ? toDate(c.clearedDate) : null;
  const harvest = full && cleared ? (cleared <= full.start ? null : { start: full.start, end: cleared < full.end ? cleared : full.end }) : full;

  const spacing = group ? null
    : isClump(c)
      ? free
        ? t("planner.clumpFacts", { n: formatNumber(c.perStation ?? 1), w: formatNumber(c.stationSpacingCm ?? DEFAULT_STATION_CM), h: formatNumber(c.stationRowSpacingCm ?? DEFAULT_STATION_CM) })
        : t("planner.clumpFactsGrid", { n: formatNumber(c.perStation ?? 1) })
      : c.stationSpacingCm ? `${formatNumber(c.stationSpacingCm)} cm` : null; // else it would be today's value of the plant

  const rows: Array<[string, ReactNode]> = [
    ...(free && plant ? [[t("season.amount"), blockCountText(t, c, plant, bed, cellCm, getPlantName)] as [string, ReactNode]] : []),
    free ? [t("season.size"), blockSizeText(t, c, cellCm, formatNumber)] : [t("season.position"), t("planner.cellPosition", { row: c.cellY + 1, col: c.cellX + 1 })],
    ...(spacing ? [[t("season.spacing"), spacing] as [string, ReactNode]] : []),
    [t("planner.plantedDate"), c.plantedDate ? formatDate(c.plantedDate, "date") : t("season.noPlantedDate")],
    ...(c.clearedDate ? [[t("season.cleared"), formatDate(c.clearedDate, "date")] as [string, ReactNode]] : []),
    ...(harvest ? [[t("season.harvestWindow"), formatDateRange(harvest.start, harvest.end)] as [string, ReactNode]] : []),
  ];

  return (
    <section aria-label={t("planner.inspectorLabel", { name })} className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: plant ? `${plant.color}22` : undefined }}>
          <PlantIconDisplay plantId={c.plantId} emoji={plant?.icon ?? ""} size={28} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold break-words text-gray-900 dark:text-gray-100">{name}</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">{bed.name}</p>
        </div>
        <IconButton icon={X} label={t("planner.closeInspector")} onClick={onClose} className="-mt-1 -mr-1" />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-gray-500 dark:text-gray-400">{label}</dt>
            <dd className="font-medium text-gray-900 tabular-nums dark:text-gray-100">{value}</dd>
          </div>
        ))}
      </dl>
      {c.notes && (
        <div className="text-sm">
          <h3 className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">{t("season.notes")}</h3>
          <p className="break-words whitespace-pre-wrap text-gray-900 dark:text-gray-100">{c.notes}</p>
        </div>
      )}
    </section>
  );
}

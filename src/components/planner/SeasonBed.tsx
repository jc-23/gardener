import { useMemo, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { DndContext } from "@dnd-kit/core";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import type { Bed } from "@/types/garden";
import { usePlantMap } from "@/hooks/usePlants";
import { usePlantName } from "@/hooks/usePlantName";
import { useFormat } from "@/hooks/useFormat";
import { useSpanOf } from "@/hooks/useSpanOf";
import { useToday } from "@/hooks/useToday";
import { useStore } from "@/store";
import { bedPlantTotal, cellSizeOf, isFreeBed, plantingAt } from "@/lib/blocks";
import { findPlanting, plantingKey, refOfKey } from "@/lib/plantingRef";
import { analyzeNeighbours, getCellConflicts } from "@/lib/placementValidation";
import { bedSections, defaultSection, overlapDays, sectionLayers, showSequence } from "@/lib/sequence";
import { bedHarvests } from "@/lib/seasonArchive";
import { IconButton } from "@/components/ui/IconButton";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { BedCropList } from "./BedCropList";
import { EditableBedGrid, heightBoundBedWidth } from "./BedGrid";
import { SeasonPlanting } from "./SeasonPlanting";
import { SequenceBar } from "./SequenceBar";

/** The grid expects a drag context; without sensors nothing can be dragged. */
const NO_SENSORS: [] = [];

interface Props {
  /** The bed as it was archived (its size then, its plantings). */
  bed: Bed;
  season: string;
  gardenId: string;
  older: string | null;
  newer: string | null;
  onSeason: (season: string) => void;
  onBack: () => void;
}

/** A bed of a past season: grid, year bars, harvests and the chosen planting's data. To look at only. */
export function SeasonBed({ bed, season, gardenId, older, newer, onSeason, onBack }: Props) {
  const { t } = useTranslation();
  const { formatNumber, formatWeight } = useFormat();
  const plantMap = usePlantMap();
  const getPlantName = usePlantName();
  const day = useToday();
  const year = Number(season);
  const gridCellSizeCm = useStore((s) => s.gridCellSizeCm);
  const harvests = useStore((s) => s.harvests);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  // Another year or bed starts without a choice. Not a `key`: remounting would take the focus off ‹ and ›.
  const shownBed = `${season}|${bed.id}`;
  const [prevShown, setPrevShown] = useState(shownBed);
  if (prevShown !== shownBed) {
    setPrevShown(shownBed);
    setSelectedKey(null);
    setPick(null);
  }

  const spanOf = useSpanOf(bed, plantMap);
  const sections = useMemo(() => (showSequence(bed) ? bedSections(bed, spanOf, year) : null), [bed, spanOf, year]);
  // The last section of the year (December) is usually empty: start where most happens, the first one with plantings.
  const first = sections ? sections.findIndex((s) => !s.empty) : -1;
  const index = sections ? pick ?? (first >= 0 ? first : defaultSection(sections, day, year)) : -1;
  const section = sections?.[index];
  const layers = useMemo(() => (section ? sectionLayers(bed, section, year, spanOf) : undefined), [bed, section, year, spanOf]);
  const conflicts = useMemo(
    () => getCellConflicts((layers
      // With a crop sequence only plantings that stand at the same time are neighbours.
      ? analyzeNeighbours({ ...bed, cells: layers.map((l) => l.planting) }, plantMap, (a, b) => overlapDays(spanOf(a), spanOf(b)) > 0)
      : analyzeNeighbours(bed, plantMap)).conflicts),
    [bed, layers, plantMap, spanOf],
  );
  const harvested = useMemo(() => bedHarvests(harvests, gardenId, bed.id, season), [harvests, gardenId, bed.id, season]);

  const ref = selectedKey ? refOfKey(selectedKey) : null;
  const selected = ref ? findPlanting(bed, ref) : undefined;
  const onActivate = (x: number, y: number) => {
    const shown = layers && new Set(layers.filter((l) => l.role === "fill").map((l) => l.planting));
    const c = plantingAt(bed, x, y, shown && ((p) => shown.has(p)));
    setSelectedKey(c ? plantingKey(bed, c) : null);
  };
  const onSelectSection = (i: number) => { setPick(i); setSelectedKey(null); };

  const cellCm = cellSizeOf(bed, gridCellSizeCm);
  const size = `${formatNumber((bed.width * cellCm) / 100)} × ${formatNumber((bed.height * cellCm) / 100)} m`;
  const details = selected && <SeasonPlanting bed={bed} planting={selected} onClose={() => setSelectedKey(null)} />;

  return (
    <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_320px]">
      <div className="rounded-xl border border-gray-200 bg-white shadow-xs dark:border-white/10 dark:bg-gray-900">
        <div className="flex items-center gap-x-2 border-b border-gray-100 px-3 py-3 sm:gap-x-3 sm:px-4 dark:border-white/5">
          <IconButton icon={ArrowLeft} label={t("planner.allBeds")} onClick={onBack} className="-ml-1" />
          <div className="w-0 min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold text-gray-900 dark:text-gray-100">{bed.name}</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {[size, t("season.plants", { count: bedPlantTotal(bed, plantMap, gridCellSizeCm) })].map((p) => p.replace(/ /g, " ")).join(" · ")}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <IconButton icon={ChevronLeft} label={older ? t("season.older", { year: older }) : t("season.pick")} disabled={!older} onClick={() => older && onSeason(older)} />
            <span className="text-sm font-semibold text-gray-900 tabular-nums dark:text-gray-100">{season}</span>
            <IconButton icon={ChevronRight} label={newer ? t("season.newer", { year: newer }) : t("season.pick")} disabled={!newer} onClick={() => newer && onSeason(newer)} />
          </div>
        </div>
        {bed.cells.length === 0 && <p className="px-4 pt-4 text-sm text-gray-500 dark:text-gray-400">{t("season.emptyBed")}</p>}
        <div className="@container">
          <div
            className="@2xl:grid @2xl:grid-cols-[minmax(0,min(var(--bed-col),60%))_minmax(16rem,1fr)] @2xl:items-start"
            style={{ "--bed-col": `${heightBoundBedWidth(bed.width, bed.height, isFreeBed(bed)) + 32}px` } as CSSProperties}
          >
            <div className="px-3 py-4 sm:px-4">
              {sections && <SequenceBar sections={sections} selected={index} onSelect={onSelectSection} getPlantName={getPlantName} year={year} />}
              <DndContext sensors={NO_SENSORS}>
              <EditableBedGrid bed={bed} plantMap={plantMap} getPlantName={getPlantName} mode="inspect" conflicts={conflicts} selectedKey={selectedKey}
                zoom={1} onActivate={onActivate} layers={layers} onSelectKey={setSelectedKey} />
              </DndContext>
            </div>
            <div className="@2xl:self-stretch @2xl:border-l @2xl:border-gray-100 @2xl:dark:border-white/5 @2xl:[&>*:first-child]:border-t-0">
              {harvested.length > 0 && (
                <section aria-labelledby={`harvest-${bed.id}`} className="border-t border-gray-100 px-3 py-4 sm:px-4 dark:border-white/5">
                  <h3 id={`harvest-${bed.id}`} className="mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100">{t("season.harvest", { year: season })}</h3>
                  <ul className="space-y-1.5 text-sm">
                    {harvested.map((h) => (
                      <li key={h.plantId} className="flex items-center gap-3">
                        <PlantIconDisplay plantId={h.plantId} emoji={plantMap.get(h.plantId)?.icon ?? ""} size={20} />
                        <span className="min-w-0 flex-1 truncate text-gray-900 dark:text-gray-100">{getPlantName(h.plantId)}</span>
                        <span className="font-medium text-gray-900 tabular-nums dark:text-gray-100">
                          {[h.weightGrams ? formatWeight(h.weightGrams) : null, h.count ? t("harvest.pieces", { count: h.count }) : null].filter(Boolean).join(" · ") || "–"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <BedCropList bed={bed} plantMap={plantMap} getPlantName={getPlantName} year={year} past section={section}
                onSelectCell={(x, y) => { const c = findPlanting(bed, { x, y }); setSelectedKey(c ? plantingKey(bed, c) : null); }}
                onSelectMonth={sections ? (m) => onSelectSection(Math.max(0, sections.findIndex((s) => s.from <= m && m <= s.to))) : undefined} />
            </div>
          </div>
        </div>
      </div>

      <aside className="sticky top-4 hidden max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 shadow-xs md:block dark:border-white/10 dark:bg-gray-900">
        {details || <p className="text-sm text-gray-500 dark:text-gray-400">{t("season.tapHint")}</p>}
      </aside>
      {/* Phones: the same data in a sheet above the bottom nav; the spacer lets the last rows scroll above it. */}
      {details && (
        <>
          <div aria-hidden="true" className="h-[45dvh] md:hidden" />
          <div data-season-sheet className="fixed inset-x-0 bottom-0 z-30 max-h-[60dvh] overflow-y-auto rounded-t-2xl border-t border-gray-200 bg-white px-4 pt-4 pb-[calc(4.5rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.25)] sm:pb-4 md:hidden dark:border-white/10 dark:bg-gray-900">
            {details}
          </div>
        </>
      )}
    </div>
  );
}

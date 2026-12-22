import { groupName } from "./groupText";
import { isGroup } from "@/lib/plantGroup";
import { memo, useMemo } from "react";
import { cropIdsOf } from "@/lib/plantGroup";
import { useTranslation } from "react-i18next";
import { Copy, Pencil, Trash2, Wand2, TriangleAlert, ShieldCheck, Maximize2 } from "lucide-react";
import type { Bed, CellPlanting } from "@/types/garden";
import { getFrostProtectionWeeks } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { bedPlantTotal, cellSizeOf, isFreeBed } from "@/lib/blocks";
import { analyzeNeighbours, getCellConflicts } from "@/lib/placementValidation";
import { miniMaxWidth } from "@/lib/overviewWide";
import { useElementWidth } from "@/hooks/useElementWidth";
import { useFormat } from "@/hooks/useFormat";
import { Badge } from "@/components/ui/Badge";
import { Menu } from "@/components/ui/Menu";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { PLOT_BACKDROP } from "@/components/ui/plot";
import { EnvironmentChip } from "./environment";
import { MiniBedGrid, type MiniChain } from "./BedGrid";
import { useStore } from "@/store";
import { useToday } from "@/hooks/useToday";
import { bedInSeason, hasSuccession, overlapDays, seasonSpanOf } from "@/lib/sequence";
import { chainTitle, dedupeChain } from "@/lib/seasonChainText";
import { usePlantName } from "@/hooks/usePlantName";

interface Props {
  bed: Bed;
  plantMap: Map<string, Plant>;
  gridCellSizeCm: number;
  /** Season year: the card shows this year's plan (crop sequences: main crop fills, the others as badges). */
  year?: number;
  /** The card spans two columns: its miniature may use that width. */
  wide?: boolean;
  onOpen: (bedId: string) => void;
  /** Without the actions (a past season) the card has no menu. */
  onEdit?: (bedId: string) => void;
  onAutoFill?: (bedId: string) => void;
  onDuplicate?: (bedId: string) => void;
  onDelete?: (bedId: string) => void;
}

/** One bed in the overview: miniature grid, key facts, actions menu. The whole card opens the editor. */
export const BedOverviewCard = memo(function BedOverviewCard({ bed, plantMap, gridCellSizeCm, year, wide = false, onOpen, onEdit, onAutoFill, onDuplicate, onDelete }: Props) {
  const { t } = useTranslation();
  const { formatNumber } = useFormat();
  const envType = bed.environmentType ?? "outdoor_bed";
  const frostWeeks = getFrostProtectionWeeks(bed);
  const [areaRef, areaWidth] = useElementWidth<HTMLDivElement>();

  const lastFrostDate = useStore((s) => s.lastFrostDate);
  const today = useToday();
  // The whole season: a bed with a crop sequence shows its main crops, the others as badges; every other bed as it is.
  const view = useMemo(
    () => bedInSeason(bed, seasonSpanOf(bed, plantMap, lastFrostDate, today), year ?? today.getFullYear(), lastFrostDate),
    [bed, plantMap, lastFrostDate, today, year],
  );
  const getPlantName = usePlantName();
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  const chains = useMemo<MiniChain[]>(() => {
    const spanOf = seasonSpanOf(bed, plantMap, lastFrostDate, today);
    const day = new Intl.DateTimeFormat(lang, { day: "2-digit", month: "2-digit" });
    const name = (c: CellPlanting) => (isGroup(c) ? groupName(t, c) : [getPlantName(c.plantId), c.variety].filter(Boolean).join(" "));
    return view.chains.map((raw) => {
      const ch = dedupeChain(raw);
      return { ...ch, title: chainTitle(ch, spanOf, name, (d) => day.format(d), (date) => t("planner.sequence.from", { date })) };
    });
  }, [view.chains, bed, plantMap, lastFrostDate, today, lang, getPlantName, t]);
  const { conflicts, conflictMap, species } = useMemo(() => {
    // With a crop sequence only plantings that stand at the same time are neighbours.
    const spanOf = seasonSpanOf(bed, plantMap, lastFrostDate, today);
    const { conflicts } = analyzeNeighbours(bed, plantMap, hasSuccession(bed) ? (a, b) => overlapDays(spanOf(a), spanOf(b)) > 0 : undefined);
    const counts = new Map<string, number>();
    for (const c of bed.cells) for (const id of cropIdsOf(c)) counts.set(id, (counts.get(id) ?? 0) + 1);
    const species = [...counts].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    return { conflicts, conflictMap: getCellConflicts(conflicts), species };
  }, [bed, plantMap, lastFrostDate, today]);

  const size = `${formatNumber((bed.width * cellSizeOf(bed, gridCellSizeCm)) / 100)} × ${formatNumber((bed.height * cellSizeOf(bed, gridCellSizeCm)) / 100)} m`;
  // Six icons, or five plus "+n" so the row never grows past six slots.
  const shown = species.length > 6 ? species.slice(0, 5) : species;

  return (
    <article className="relative flex w-full flex-col rounded-xl border border-gray-200 bg-white p-4 shadow-xs transition-colors hover:border-garden-400 dark:border-white/10 dark:bg-gray-900 dark:hover:border-garden-500/50">
      <div className="flex items-start gap-3">
        <EnvironmentChip type={envType} />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">
            <button
              type="button"
              onClick={() => onOpen(bed.id)}
              className="truncate text-left after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-focus"
            >
              {bed.name}
            </button>
          </h2>
          <p className="truncate text-xs text-gray-500 dark:text-gray-400">
            {[size, t(`planner.environmentTypes.${envType}`), t("season.plants", { count: bedPlantTotal(bed, plantMap, gridCellSizeCm) })].join(" · ")}
          </p>
        </div>
        {onEdit && onAutoFill && onDuplicate && onDelete && <div className="relative z-10 -mt-1 -mr-1">
          <Menu
            label={t("planner.bedActions", { name: bed.name })}
            items={[
              { label: t("planner.openBed"), icon: Maximize2, onSelect: () => onOpen(bed.id) },
              { label: t("planner.editBed"), icon: Pencil, onSelect: () => onEdit(bed.id) },
              // Auto-fill sets one plant per cell: not for free beds (blocks).
              ...(isFreeBed(bed) ? [] : [{ label: t("planner.autoFill"), icon: Wand2, onSelect: () => onAutoFill(bed.id) }]),
              { label: t("common.duplicate"), icon: Copy, onSelect: () => onDuplicate(bed.id) },
              "separator",
              { label: t("planner.deleteBed"), icon: Trash2, danger: true, onSelect: () => onDelete(bed.id) },
            ]}
          />
        </div>}
      </div>

      {/* A picture only: clicks pass through to the card's open button (its cells are positioned and would
          otherwise sit above the button's full-card hit area). contain-inline-size: the miniature is sized from
          this box's width, so it must not widen the box (and the card, and the grid column) itself. */}
      <div ref={areaRef} className={`pointer-events-none mt-3 flex [contain:inline-size] flex-1 items-center justify-center overflow-hidden rounded-lg p-3 ${PLOT_BACKDROP}`}>
        <MiniBedGrid
          bed={view.bed}
          chains={chains}
          plantMap={plantMap}
          conflicts={conflictMap}
          maxWidth={areaWidth || miniMaxWidth(wide)}
          maxHeight={areaWidth ? Math.max(220, areaWidth) : undefined}
        />
      </div>

      <div className="mt-3 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1.5">
        {shown.length > 0 ? (
          <span className="flex items-center -space-x-1" aria-hidden="true">
            {shown.map((id) => {
              const p = plantMap.get(id);
              return p ? (
                <span key={id} className="flex size-6 items-center justify-center rounded-full bg-white ring-2 ring-white dark:bg-gray-800 dark:ring-gray-900">
                  <PlantIconDisplay plantId={id} emoji={p.icon} size={16} />
                </span>
              ) : null;
            })}
            {/* "7 Arten" next to 6 icons must not look like a miscount. */}
            {species.length > shown.length && (
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-gray-100 px-1 text-overline font-semibold text-gray-600 tabular-nums ring-2 ring-white dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-900">
                +{species.length - shown.length}
              </span>
            )}
          </span>
        ) : (
          <span className="text-xs text-gray-500 dark:text-gray-400">{t("planner.bedEmpty")}</span>
        )}
        {species.length > 0 && <span className="text-xs text-gray-500 dark:text-gray-400">{t("planner.speciesCount", { count: species.length })}</span>}
        {/* Phones: a wrapped badge row stays left-aligned; beside the counts from sm. */}
        <span className="flex flex-wrap gap-1.5 sm:ml-auto">
          {frostWeeks > 0 && <Badge tone="info" icon={ShieldCheck}>{t("planner.frostProtectionBadge", { count: frostWeeks })}</Badge>}
          {conflicts.length > 0 && <Badge tone="warning" icon={TriangleAlert}>{t("bedStats.conflictPairs", { count: conflicts.length })}</Badge>}
        </span>
      </div>
    </article>
  );
});


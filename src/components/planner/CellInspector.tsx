import { memo, useId, useState } from "react";
import { groupName } from "./groupText";
import { GroupInspector } from "./GroupInspector";
import { isGroup } from "@/lib/plantGroup";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Apple, ArrowLeft, ArrowRight, Bug, ChevronDown, ChevronUp, Copy, Move, RotateCcw, NotebookPen, Plus, Trash2, X, TriangleAlert } from "lucide-react";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import type { OpenAddState } from "@/hooks/useOpenAddOnNavigate";
import { useStore } from "@/store";
import { usePlantName } from "@/hooks/usePlantName";
import { isMac } from "@/lib/platform";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { IconButton } from "@/components/ui/IconButton";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { DatePicker } from "@/components/ui/DatePicker";
import { Textarea } from "@/components/ui/Textarea";
import { PlantInfoPanel } from "./PlantInfoPanel";
import { usePointerFine } from "./usePointerFine";
import { varietyPlaceholder } from "@/data/varietyExamples";
import { useFormat } from "@/hooks/useFormat";
import { cellSizeOf, isFreeBed, tooTight, type PlantingKind, type Rect } from "@/lib/blocks";
import { BlockInspector, blockCountText, blockSizeText, type SizeHint } from "./BlockInspector";
import { ClumpField } from "./ClumpField";

interface Props {
  gardenId: string;
  bed: Bed;
  cell: CellPlanting;
  plant: Plant;
  frostProtectionWeeks: number;
  conflictPartners: string[];
  /** Crop rotation: the family stood here within its break (text ready to show), advanced features only. */
  pauseNote?: string | null;
  /** Advanced: the standing year of a planting that stays for years; `expired` = its standing time ran out (⚠). */
  standingLine?: { text: string; expired: boolean } | null;
  onClose: () => void;
  onPlantMore: (plant: Plant) => void;
  onRemove: (cell: CellPlanting) => void;
  /** Starts move mode for this cell: the next tap on a free cell moves the planting there. */
  onMove: () => void;
  /** Copies this planting and starts pasting copies (Ctrl+C / Ctrl+V on the keyboard). */
  onCopy?: () => void;
  onUpdate: (updates: Partial<CellPlanting>) => void;
  /** Free beds: length, rotation, kind and spacing of the planting (all with undo). */
  onResizeBlock?: (rect: Rect) => void;
  onRotate?: () => void;
  onKind?: (kind: PlantingKind) => void;
  onSpacing?: (updates: Partial<CellPlanting>) => void;
  /** Cell size of grid beds; free beds bring their own. */
  gridCellSizeCm?: number;
  /** In the mobile sheet the sheet header already names the plant. */
  hideHeader?: boolean;
  /** Mobile peek: only the actions, plus a button that expands the sheet. */
  compact?: boolean;
  onExpand?: () => void;
  /** Crop sequences (advanced features, or a planting with a clearing date): see InspectorSequence. */
  sequence?: InspectorSequence;
}

/** What the inspector shows and guards for a planting that may be part of a crop sequence. */
export interface InspectorSequence {
  /** The clearing date may be changed (advanced features); otherwise it is only shown. */
  editable: boolean;
  /** ISO date the planting ends by its culture time (shown while no clearing date is set). */
  computedEnd: string | null;
  /** ISO date its raising starts (sowing indoors before the planting date). */
  raisingStart: string | null;
  /** Other plantings on its ground standing at the same time, with the days they share. */
  overlaps: Array<{ plantId: string; days: number }>;
  /** Plantings on its ground that come later / came earlier. */
  followers: number;
  predecessors: number;
  /** Latest planting date of a predecessor / earliest of a follower: the planting date stays between them. */
  after: string | null;
  before: string | null;
  /** Another planting on the same corner already has this planting date. */
  dateTaken: (iso: string) => boolean;
  /** "Danach …": choose a plant for the same ground after this one; undefined = not possible (no dates). */
  onAfter?: () => void;
  /** "Davor …": the same for a crop up to this one's planting date; undefined = no planting date. */
  onBefore?: () => void;
}

/**
 * Inspect mode: what is planted in the selected cell, its notes, and the
 * things you do with a planting — log a harvest, report a problem, write a
 * journal note (deep links into those pages, pre-filled), plant more of it,
 * move it to another cell.
 */
export const CellInspector = memo(function CellInspector({
  gardenId, bed, cell, plant, frostProtectionWeeks, conflictPartners, pauseNote = null, standingLine = null, onClose, onPlantMore, onRemove, onMove, onCopy, onUpdate, onResizeBlock, onRotate, onKind, onSpacing, gridCellSizeCm = 30, hideHeader = false, compact = false, onExpand, sequence,
}: Props) {
  const { t } = useTranslation();
  const { formatNumber, formatDate } = useFormat();
  // Why a date change was refused.
  // Shown only while the same planting is inspected (the inspector is not remounted per planting: a resize that
  // moves the corner keeps it, and its size hint, in place).
  const [refused, setRefused] = useState<{ text: string; of: CellPlanting } | null>(null);
  const clearedHelpId = useId();
  const refusal = refused && refused.of === cell ? refused.text : null;
  const setRefusal = (text: string | null) => setRefused(text ? { text, of: cell } : null);
  // The block inspector's size hint lives here: a resize that moves the corner remounts that inspector.
  const [sizeHint, setSizeHint] = useState<SizeHint | null>(null);
  const free = isFreeBed(bed);
  const cellCm = cellSizeOf(bed, gridCellSizeCm);
  const tight = free ? tooTight(cell, plant, cellCm) : null;
  const navigate = useNavigate();
  const getPlantName = usePlantName();
  const group = isGroup(cell);
  const name = group ? groupName(t, cell) : getPlantName(plant.id);
  // Mouse users see the shortcut on hover; assistive tech learns it from aria-keyshortcuts.
  const pointerFine = usePointerFine();
  const mac = isMac();
  const moveTitle = pointerFine ? t("planner.moveCellShortcut") : undefined;
  const copyButton = onCopy ? (
    <Button variant="ghost" size="sm" onClick={onCopy} aria-keyshortcuts={mac ? "Meta+C" : "Control+C"} title={pointerFine ? t(mac ? "planner.copyCellShortcutMac" : "planner.copyCellShortcut") : undefined}>
      <Copy size={16} aria-hidden="true" />
      {t("planner.copyCell")}
    </Button>
  ) : null;

  // Deep links that open the target page's add dialog pre-filled (?plant=…&bed=…).
  const go = (to: string) => {
    const q = new URLSearchParams(to === "/journal" ? { add: "1" } : {});
    q.set("plant", plant.id);
    q.set("bed", bed.id);
    navigate(`${to}?${q.toString()}`, { state: { openAdd: true, prefill: { plantId: plant.id, bedId: bed.id, gardenId } } satisfies OpenAddState });
  };

  // A date typed without a year is in the season planned, not in today's year.
  const seasonYear = useStore((s) => Number(s.gardens.find((g) => g.id === gardenId)?.season) || undefined);

  return (
    <section aria-label={t("planner.inspectorLabel", { name })} className={compact ? "space-y-3" : "space-y-4"}>
      {!hideHeader && <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: plant.color + "22" }}>
          <PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={28} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-gray-900 dark:text-gray-100">
            {name}
            {cell.variety && !group && <span className="font-normal text-gray-500 dark:text-gray-400"> · {cell.variety}</span>}
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {bed.name} · {free
              ? `${blockSizeText(t, cell, cellCm, formatNumber)} · ${blockCountText(t, cell, plant, bed, cellCm, getPlantName)}`
              : t("planner.cellPosition", { row: cell.cellY + 1, col: cell.cellX + 1 })}
          </p>
        </div>
        <IconButton icon={X} label={t("planner.closeInspector")} onClick={onClose} className="-mt-1 -mr-1" />
      </div>}

      {/* Too tight still counts normally; the warning sits right under the header (the mobile peek shows only actions). */}
      {tight && !compact && (
        <p className="flex items-center gap-1.5 text-sm font-medium text-warning tabular-nums">
          <TriangleAlert size={16} aria-hidden="true" className="shrink-0" />
          <span>{t("planner.tooTightNeeds", { w: formatNumber(tight.w * cellCm), h: formatNumber(tight.h * cellCm) })}</span>
        </p>
      )}

      {standingLine && (standingLine.expired ? (
        <p role="note" data-testid="standing-year" className="flex gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning dark:bg-warning/15">
          <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{standingLine.text}</span>
        </p>
      ) : (
        <p data-testid="standing-year" className="text-sm text-gray-600 dark:text-gray-400">{standingLine.text}</p>
      ))}

      {pauseNote && (
        <p role="note" className="flex gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning dark:bg-warning/15">
          <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{pauseNote}</span>
        </p>
      )}

      {conflictPartners.length > 0 && (
        <div role="note" className="flex gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning dark:bg-warning/15">
          <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">{t("planner.conflictWith", { plants: conflictPartners.map(getPlantName).join(", ") })}</p>
            {!compact && <p className="mt-0.5 text-gray-700 dark:text-gray-300">{t("planner.conflictWhy")}</p>}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onPlantMore(plant)}
          className="flex min-h-12 items-center gap-2 rounded-lg bg-garden-600 px-3 py-2 text-left text-sm font-medium text-white transition-colors hover:bg-garden-700"
        >
          <Plus size={18} aria-hidden="true" className="shrink-0" />
          {t("planner.plantMore")}
        </button>
        {[
          { icon: Apple, label: t("planner.actions.harvest"), to: "/harvest" },
          { icon: Bug, label: t("planner.actions.problem"), to: "/pests" },
          { icon: NotebookPen, label: t("planner.actions.note"), to: "/journal" },
        ].map(({ icon: Icon, label, to }) => (
          <button
            key={to}
            type="button"
            onClick={() => go(to)}
            className="flex min-h-12 items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-left text-sm font-medium text-gray-800 transition-colors hover:border-garden-400 hover:bg-garden-50 dark:border-white/10 dark:text-gray-200 dark:hover:border-garden-500/50 dark:hover:bg-garden-500/10"
          >
            <Icon size={18} aria-hidden="true" className="shrink-0 text-garden-700 dark:text-garden-300" />
            {label}
          </button>
        ))}
      </div>

      {compact ? (
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onMove} aria-keyshortcuts="M" title={moveTitle}>
            <Move size={16} aria-hidden="true" />
            {t("planner.moveCell")}
          </Button>
          {copyButton}
          <button
            type="button"
            onClick={onExpand}
            className="flex min-h-11 flex-1 items-center justify-end gap-1 rounded-lg px-1 text-sm font-medium text-garden-700 dark:text-garden-300"
          >
            {t("planner.sheetMore")}
            <ChevronUp size={18} aria-hidden="true" />
          </button>
        </div>
      ) : <>
      {free && group && onResizeBlock && onRotate && (
        <GroupInspector
          bed={bed}
          cell={cell}
          plant={plant}
          cellCm={cellCm}
          onResize={onResizeBlock}
          onRotate={onRotate}
          // The corn member is the group's plant (older app versions, badges, print show it).
          onGroup={(g) => onUpdate({ group: g, plantId: g.members.find((m) => m.role === "corn")?.plantId ?? cell.plantId })}
          shownHint={sizeHint}
          onSizeHint={setSizeHint}
        />
      )}
      {free && !group && onResizeBlock && onRotate && onKind && onSpacing && (
        <BlockInspector
          // A new block (a moved corner or another plant) starts without the last block's hint and with the clump gear closed.
          key={`${cell.cellX}-${cell.cellY}-${cell.plantId}`}
          bed={bed}
          cell={cell}
          plant={plant}
          gridCellSizeCm={gridCellSizeCm}
          onResize={onResizeBlock}
          onRotate={onRotate}
          onKind={onKind}
          onSpacing={onSpacing}
          shownHint={sizeHint}
          onSizeHint={setSizeHint}
        />
      )}
      {/* Grid bed: a cell is one station; offered for a plant sown in clumps (or a cell that already is one). */}
      {!free && <ClumpField key={`${cell.cellX}-${cell.cellY}-${cell.plantId}`} cell={cell} plant={plant} free={false} onChange={onUpdate} />}
      <div className="space-y-3">
        {/* A group names its varieties per crop (above). */}
        {!group && <Input
          label={t("planner.variety")}
          value={cell.variety ?? ""}
          onChange={(e) => onUpdate({ variety: e.target.value || undefined })}
          placeholder={varietyPlaceholder(t, cell.plantId)}
        />}
        <DatePicker
          label={t("planner.plantedDate")}
          value={cell.plantedDate ?? ""}
          defaultYear={seasonYear}
          onChange={(e) => {
            const value = e.target.value;
            if (!value && sequence && sequence.predecessors + sequence.followers > 0) return setRefusal(t("planner.sequence.plantedNeeded"));
            if (value && sequence?.dateTaken(value)) return setRefusal(t("planner.sequence.dateTaken"));
            // Keep the order: after the predecessors, before the followers and before its own clearing date.
            if (value && sequence && ((sequence.after && value <= sequence.after) || (sequence.before && value >= sequence.before) || (cell.clearedDate && value >= cell.clearedDate))) {
              return setRefusal(t("planner.sequence.dateOrder"));
            }
            setRefusal(null);
            onUpdate({ plantedDate: value || undefined });
          }}
        />
        {/* Raising is counted back from the planting date: right under it (the clearing date is optional). */}
        {sequence?.editable && sequence.raisingStart && (
          <p data-raising data-date={sequence.raisingStart} className="-mt-1 text-sm text-gray-700 dark:text-gray-300">
            {t("planner.sequence.raisingFrom", { date: formatDate(sequence.raisingStart) })}
          </p>
        )}
        {sequence && (sequence.editable || cell.clearedDate) && (
          <div>
          <div className="flex items-end gap-1">
            <DatePicker
              wrapperClassName="min-w-0 flex-1"
              label={t("planner.sequence.cleared")}
              optional
              value={cell.clearedDate ?? ""}
              defaultYear={Math.max(seasonYear ?? 0, Number(cell.plantedDate?.slice(0, 4)) || 0) || undefined}
              after={cell.plantedDate}
              disabled={!sequence.editable}
              // The help sits under the whole row (field and ↺), so the button lines up with the field.
              aria-describedby={clearedHelpId}
              onChange={(e) => {
                const value = e.target.value;
                if (!value && sequence.followers > 0) return setRefusal(t("planner.sequence.removeFollowerFirst"));
                if (value && cell.plantedDate && value <= cell.plantedDate) return setRefusal(t("planner.sequence.dateOrder"));
                setRefusal(null);
                onUpdate({ clearedDate: value || undefined });
              }}
            />
            {sequence.editable && cell.clearedDate && (
              <IconButton
                icon={RotateCcw}
                label={t("planner.sequence.resetCleared")}
                onClick={() => {
                  if (sequence.followers > 0) return setRefusal(t("planner.sequence.removeFollowerFirst"));
                  setRefusal(null);
                  onUpdate({ clearedDate: undefined });
                }}
              />
            )}
          </div>
          <p id={clearedHelpId} className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {!cell.clearedDate && sequence.computedEnd
              ? <span data-computed-end data-date={sequence.computedEnd}>{t("planner.sequence.clearedHelpComputed", { date: formatDate(sequence.computedEnd) })}</span>
              : t("planner.sequence.clearedHelp")}
          </p>
          </div>
        )}
        {refusal && (
          <p role="status" className="flex items-center gap-1.5 text-sm text-warning">
            <TriangleAlert size={16} aria-hidden="true" className="shrink-0" />
            {refusal}
          </p>
        )}
        {sequence?.editable && sequence.overlaps.map((o) => (
          <p key={o.plantId} data-overlap data-days={o.days} className="text-sm text-gray-700 dark:text-gray-300">
            {t("planner.sequence.overlap", { count: o.days, plant: getPlantName(o.plantId) })}
          </p>
        ))}
        <Textarea label={t("harvest.notes")} optional placeholder={t("common.notesPlaceholder")} rows={cell.notes ? 5 : 2} className="field-sizing-content min-h-[calc(2lh+1.5rem)] max-h-[calc(8lh+1.5rem)]" value={cell.notes ?? ""} onChange={(e) => onUpdate({ notes: e.target.value || undefined })} />
      </div>

      <details className="group rounded-lg border border-gray-200 dark:border-white/10">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-medium text-gray-800 dark:text-gray-200">
          {t("planner.plantFacts")}
          <ChevronDown size={16} aria-hidden="true" className="text-gray-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-gray-200 p-3 dark:border-white/10">
          <PlantInfoPanel plant={plant} frostProtectionWeeks={frostProtectionWeeks} plantedDate={cell.plantedDate} planting={cell} free={free} />
        </div>
      </details>

      <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-3 dark:border-white/5">
        <Button variant="ghost" size="sm" onClick={onMove} aria-keyshortcuts="M" title={moveTitle}>
          <Move size={16} aria-hidden="true" />
          {t("planner.moveCell")}
        </Button>
        {copyButton}
        {sequence?.editable && (
          <Button variant="ghost" size="sm" onClick={sequence.onBefore} disabled={!sequence.onBefore}
            title={sequence.onBefore ? undefined : t("planner.sequence.beforeNeedsDate")}>
            <ArrowLeft size={16} aria-hidden="true" />
            {t("planner.sequence.before")}
          </Button>
        )}
        {sequence?.editable && (
          <Button variant="ghost" size="sm" onClick={sequence.onAfter} disabled={!sequence.onAfter}
            title={sequence.onAfter ? undefined : t("planner.sequence.afterNeedsDate")}>
            <ArrowRight size={16} aria-hidden="true" />
            {t("planner.sequence.after")}
          </Button>
        )}
                <Button variant="danger-ghost" size="sm" onClick={() => onRemove(cell)} aria-keyshortcuts="Delete" title={pointerFine ? t("planner.removePlantShortcut") : undefined}>
          <Trash2 size={16} aria-hidden="true" />
          {t("planner.removePlant")}
        </Button>
      </div>
      </>}
    </section>
  );
});

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { FREE_CELL_CM, cellSizeOf, kindOf, refitSpacing, rectOf, rowCutToBed, rowLengthCells } from "@/lib/blocks";
import { formOf, newDraft, turnDraft, type PlaceForm } from "@/lib/placeDraft";
import { BlockInspector, type SizeHint } from "./BlockInspector";

/** "Reihe · Quer · 100 cm" / "Einzeln · 40 × 70 cm": what the next tap sets (closed phone sheet). */
export function draftText(t: TFunction, bed: Bed, draft: CellPlanting, formatNumber: (n: number) => string): string {
  const cm = cellSizeOf(bed, FREE_CELL_CM);
  const shown = rowCutToBed(bed, draft);
  const { w, h } = rectOf(shown);
  return kindOf(draft) === "row"
    ? [t("planner.kindRow"), t(draft.rowDir === "width" ? "planner.dirWidth" : "planner.dirLength"), t("planner.lengthCm", { cm: formatNumber(rowLengthCells(shown) * cm) })].join(" · ")
    : [t("planner.kindSingle"), t("planner.sizeCm", { w: formatNumber(w * cm), h: formatNumber(h * cm) })].join(" · ");
}

interface Props {
  bed: Bed;
  plant: Plant;
  name: string;
  draft: CellPlanting;
  /** The shape kept from plant to plant (a single still knows the last row length). */
  form: PlaceForm;
  onChange: (draft: CellPlanting) => void;
  /** The phone sheet's header already names the plant. */
  hideTitle?: boolean;
}

/**
 * Free beds, while placing: the shape of the next planting, edited like a planting in an empty bed of the same
 * size. The preview and every tap follow it (the planner places the draft as it places a copy).
 */
export function PlaceSettings({ bed, plant, name, draft, form, onChange, hideTitle = false }: Props) {
  const { t } = useTranslation();
  const [hint, setHint] = useState<SizeHint | null>(null);
  const empty = useMemo<Bed>(() => ({ ...bed, cells: [], paths: [] }), [bed]);
  // A row turned across a narrow bed is shown as long as it can get there; the draft keeps its length.
  const cell = rowCutToBed(bed, draft);
  /** A change made to the cut row: the draft keeps its full length unless the length itself was changed. */
  const keepLength = (next: CellPlanting): CellPlanting => {
    if (kindOf(draft) !== "row" || rowLengthCells(next) !== rowLengthCells(cell)) return next;
    return draft.rowDir === "width" ? { ...next, spanX: draft.spanX } : { ...next, spanY: draft.spanY };
  };
  return (
    <section data-place-settings aria-label={t("planner.placeSettings")} className="mb-4 border-b border-gray-200 pb-4 dark:border-white/10">
      {!hideTitle && <h2 className="mb-3 truncate text-base font-semibold text-gray-900 dark:text-gray-100">{t("planner.placing", { plant: name })}</h2>}
      <BlockInspector
        key={plant.id}
        bed={empty}
        cell={cell}
        plant={plant}
        onResize={(r) => onChange(keepLength({ ...draft, cellX: r.x, cellY: r.y, spanX: r.w, spanY: r.h }))}
        onRotate={() => onChange(turnDraft(draft))}
        onKind={(kind) => { if (kind !== "group") onChange(newDraft(bed, plant, { ...formOf(bed, draft, form), kind }, draft)); }}
        onSpacing={(updates) => onChange(keepLength(refitSpacing(empty, cell, updates, plant)))}
        shownHint={hint}
        onSizeHint={setHint}
      />
    </section>
  );
}

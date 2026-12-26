import { memo, useId, useMemo, type CSSProperties } from "react";
import type { Bed } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { hasPlantSvg, plantSymbolMarkup } from "@/components/ui/PlantIcon";
import { outlinePath, plantingShapes, tintOf, type CellRect, type PlantingShape } from "@/lib/freeBeds";
import { cn } from "@/lib/cn";

/** How a planting looks besides its crop: plans dashed and faded, history faded (as in BedGrid). */
export type ShapeLook = "planned" | "overdue" | "cleared";

export interface ShapeText {
  /** Written on the planting when it fits. */
  name: string;
  /** Written instead when `name` does not fit (the crop without its variety). */
  short?: string;
  /** Accessible name and tooltip. */
  label: string;
  look?: ShapeLook;
}

interface Props {
  bed: Bed;
  /** The bed's cell size (lib/plantCounts.ts bedCellCm). */
  cellCm: number;
  /** Screen px per cm. */
  scale: number;
  plantMap: Map<string, Plant>;
  /** Shapes drawn on top of the bed's own: plans that are due soon. */
  extra?: PlantingShape[];
  /** Texts per planting; without it the drawing is a picture only (hidden from screen readers). */
  textOf?: (shape: PlantingShape) => ShapeText;
  /** Name of the bed for the group of plantings; needed with `textOf`. */
  label?: string;
  /** Light grid lines, once a cell is at least 8 px. */
  grid?: boolean;
  /** Only paths and plantings: the caller draws ground and frame. */
  bare?: boolean;
  className?: string;
}

const MIN_GRID_PX = 8;
const FONT_PX = 11;
/** Rough width of a character at font size 1: only decides whether a name fits. */
const CHAR = 0.56;
const NON_SCALING = { vectorEffect: "non-scaling-stroke" } as const;

/** Icon and name inside the planting's main rectangle, in cm: below each other, side by side, or the icon alone. */
export function placeLabel(main: CellRect, cellCm: number, scale: number, name: string): { icon: { x: number; y: number; size: number }; text: { x: number; y: number; anchor: "middle" | "start" } | null } {
  const [x, y, w, h] = [main.x * cellCm, main.y * cellCm, main.w * cellCm, main.h * cellCm];
  const font = FONT_PX / scale;
  const pad = 3 / scale;
  const textW = [...name].length * CHAR * font;
  const size = Math.min(w * 0.78, h * 0.78, 32 / scale);
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (name && textW + 2 * pad <= w && size + font + 3 * pad <= h) {
    const top = cy - (size + pad + font) / 2;
    return { icon: { x: cx - size / 2, y: top, size }, text: { x: cx, y: top + size + pad + font / 2, anchor: "middle" } };
  }
  if (name && size + textW + 3 * pad <= w && font <= h) {
    const left = cx - (size + pad + textW) / 2;
    return { icon: { x: left, y: cy - size / 2, size }, text: { x: left + size + pad, y: cy, anchor: "start" } };
  }
  return { icon: { x: cx - size / 2, y: cy - size / 2, size }, text: null };
}

/** The SVG icon a plant is drawn with (its own, or a custom plant's catalogue icon); null = the emoji it stores. */
function iconId(plantId: string, plant: Plant | undefined): string | null {
  if (hasPlantSvg(plantId)) return plantId;
  return plant && hasPlantSvg(plant.icon) ? plant.icon : null;
}

/**
 * A free bed to scale: one group per planting (its ground, icon and name),
 * paths and an optional grid (design plant-counts §7.3). Used by the editor,
 * the overview card and the print view; it never edits anything.
 */
export const FreeBedDrawing = memo(function FreeBedDrawing({ bed, cellCm, scale, plantMap, extra, textOf, label, grid = false, bare = false, className }: Props) {
  const prefix = `fb${useId().replace(/[^a-zA-Z0-9_-]/g, "")}-`;
  const shapes = useMemo(() => [...plantingShapes(bed.cells), ...(extra ?? [])], [bed.cells, extra]);
  const symbols = useMemo(() => {
    const ids = new Set(shapes.map((s) => iconId(s.plantId, plantMap.get(s.plantId))).filter((id): id is string => id !== null));
    return [...ids].map((id) => plantSymbolMarkup(id, prefix + id)).join("");
  }, [shapes, plantMap, prefix]);
  const width = bed.width * cellCm;
  const height = bed.height * cellCm;
  const pathArea = (bed.paths ?? []).map((k) => {
    const [x, y] = k.split("-").map(Number);
    return `M${x * cellCm} ${y * cellCm}h${cellCm}v${cellCm}h${-cellCm}Z`;
  }).join("");

  return (
    <svg
      data-free-bed
      viewBox={`0 0 ${width} ${height}`}
      width={Math.round(width * scale)}
      height={Math.round(height * scale)}
      role={textOf ? "group" : undefined}
      aria-label={textOf ? label : undefined}
      aria-hidden={textOf ? undefined : true}
      className={cn("block h-auto shrink-0", !bare && "rounded-md", className)}
    >
      <defs dangerouslySetInnerHTML={{ __html: symbols }} />
      {!bare && <rect width={width} height={height} className="fill-white/70 dark:fill-white/[0.03] print:fill-white" />}
      {grid && cellCm * scale >= MIN_GRID_PX && (
        <path
          aria-hidden="true"
          data-free-bed-grid
          d={Array.from({ length: bed.width - 1 }, (_, i) => `M${(i + 1) * cellCm} 0v${height}`).join("") + Array.from({ length: bed.height - 1 }, (_, i) => `M0 ${(i + 1) * cellCm}h${width}`).join("")}
          fill="none"
          strokeWidth={1}
          {...NON_SCALING}
          className="stroke-gray-200 dark:stroke-white/[0.06]"
        />
      )}
      {pathArea && <path d={pathArea} aria-hidden="true" className="fill-gray-300/70 dark:fill-earth-700/40 print:fill-gray-300" />}
      {shapes.map((s) => {
        const plant = plantMap.get(s.plantId);
        const text = textOf?.(s);
        const full = placeLabel(s.main, cellCm, scale, text?.name ?? "");
        const at = full.text || !text?.short ? full : placeLabel(s.main, cellCm, scale, text.short);
        const symbol = iconId(s.plantId, plant);
        const planned = text?.look === "planned" || text?.look === "overdue";
        return (
          <g
            key={s.id}
            data-planting={s.id}
            data-status={text?.look}
            role={text ? "img" : undefined}
            aria-label={text?.label}
            style={{ "--tint": tintOf(s.plantId, plant) } as CSSProperties}
          >
            {text && <title>{text.label}</title>}
            {s.rects.map((r) => (
              <rect key={`${r.x}-${r.y}`} x={r.x * cellCm} y={r.y * cellCm} width={r.w * cellCm} height={r.h * cellCm} className={planned ? "fill-(--tint)/8 dark:fill-(--tint)/12" : "fill-(--tint)/20 dark:fill-(--tint)/30 print:fill-white"} />
            ))}
            <path
              d={outlinePath(s.rects, cellCm, Math.min(cellCm / 4, 1.5 / scale))}
              fill="none"
              strokeWidth={planned ? 2 : 1}
              strokeDasharray={planned ? "5 3" : undefined}
              {...NON_SCALING}
              className={text?.look === "overdue" ? "stroke-warning" : planned ? "stroke-garden-600 dark:stroke-garden-300" : "stroke-gray-500/70 dark:stroke-white/40 print:stroke-black"}
            />
            <g opacity={planned ? 0.55 : text?.look === "cleared" ? 0.4 : undefined}>
              {symbol ? (
                <use href={`#${prefix}${symbol}`} x={at.icon.x} y={at.icon.y} width={at.icon.size} height={at.icon.size} />
              ) : plant ? (
                <text x={at.icon.x + at.icon.size / 2} y={at.icon.y + at.icon.size / 2} fontSize={at.icon.size * 0.8} textAnchor="middle" dominantBaseline="central">{plant.icon}</text>
              ) : null}
            </g>
            {at.text && text && (
              <text
                x={at.text.x}
                y={at.text.y}
                fontSize={FONT_PX / scale}
                textAnchor={at.text.anchor}
                dominantBaseline="central"
                className="fill-gray-900 font-medium dark:fill-gray-100 print:fill-black"
              >
                {full.text ? text.name : text.short}
              </text>
            )}
          </g>
        );
      })}
      {!bare && <rect width={width} height={height} rx={6 / scale} fill="none" strokeWidth={2} {...NON_SCALING} className="stroke-earth-400/70 dark:stroke-earth-500/60 print:stroke-black" />}
    </svg>
  );
});

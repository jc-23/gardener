import { memo, useMemo } from "react";
import type { Bed } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { familyColors, familyOf } from "@/data/plantFamilies";
import { hasPlantSvg } from "@/components/ui/PlantIcon";
import { cellRects, outlinePath, plantingShapes, tintOf } from "@/lib/freeBeds";
import { cellDetail, useRenderProbe } from "./renderProbe";

interface Props {
  bed: Bed;
  /** The bed's own cell size (lib/plantCounts.ts bedCellCm). */
  cellCm: number;
  detail: "icon" | "dot" | "soil";
  plantMap: Map<string, Plant>;
  /** Prefix of the plant <symbol> ids in this renderer's <defs>. */
  symbolPrefix: string;
}

/** The SVG icon id a plant is drawn with: its own, or a custom plant's catalogue icon; null = family dot. */
export function plantSymbolId(plantId: string, plant: Plant | undefined): string | null {
  if (hasPlantSvg(plantId)) return plantId;
  if (plant && hasPlantSvg(plant.icon)) return plant.icon;
  return null;
}

/**
 * A bed's crops and paths in its local frame (cells × cellCm), memoised per
 * bed on its cells, paths and the level of detail (§6.4): plant icons as
 * `<use>` of one shared symbol per plant, family-colour dots when cells are
 * small, nothing below 5 px per cell (the bed is then plain soil).
 */
export const SiteBedContents = memo(function SiteBedContents({ bed, cellCm, detail, plantMap, symbolPrefix }: Props) {
  useRenderProbe("bedContents", bed.id);
  if (detail === "soil") return null;
  const paths = bed.paths ?? [];
  return (
    <g aria-hidden="true">
      {paths.map((key) => {
        const [cx, cy] = key.split("-").map(Number);
        return <rect key={key} x={cx * cellCm} y={cy * cellCm} width={cellCm} height={cellCm} className="fill-gray-100/80 dark:fill-white/10" />;
      })}
      {bed.cells.map((c) => {
        const plant = plantMap.get(c.plantId);
        const x = c.cellX * cellCm;
        const y = c.cellY * cellCm;
        const symbol = detail === "icon" ? plantSymbolId(c.plantId, plant) : null;
        return symbol ? (
          <use key={`${c.cellX}-${c.cellY}`} href={`#${symbolPrefix}${symbol}`} x={x + cellCm * 0.11} y={y + cellCm * 0.11} width={cellCm * 0.78} height={cellCm * 0.78} />
        ) : (
          <circle
            key={`${c.cellX}-${c.cellY}`}
            cx={x + cellCm / 2}
            cy={y + cellCm / 2}
            r={cellCm * 0.3}
            fill={familyColors[familyOf(c.plantId, plant)]}
            className="dark:opacity-90"
          />
        );
      })}
    </g>
  );
}, (a, b) => a.bed.cells === b.bed.cells && a.bed.paths === b.bed.paths && a.bed.id === b.bed.id && a.cellCm === b.cellCm
  && a.detail === b.detail && a.plantMap === b.plantMap && a.symbolPrefix === b.symbolPrefix);

/**
 * A free bed's contents: one tinted ground per planting with one icon on it,
 * by the size of the planting on screen instead of its 10 cm cells (design
 * plant-counts §7.3). `scale` is the bucketed zoom, px per cm.
 */
export const SiteFreeBedContents = memo(function SiteFreeBedContents({ bed, cellCm, scale, plantMap, symbolPrefix }: Omit<Props, "detail"> & { scale: number }) {
  useRenderProbe("bedContents", bed.id);
  const shapes = useMemo(() => plantingShapes(bed.cells), [bed.cells]);
  const paths = useMemo(() => cellRects((bed.paths ?? []).map((k) => { const [x, y] = k.split("-").map(Number); return { x, y }; })), [bed.paths]);
  return (
    <g aria-hidden="true">
      {paths.map((r) => (
        <rect key={`${r.x}-${r.y}`} x={r.x * cellCm} y={r.y * cellCm} width={r.w * cellCm} height={r.h * cellCm} className="fill-gray-100/80 dark:fill-white/10" />
      ))}
      {shapes.map((s) => {
        const side = Math.min(s.main.w, s.main.h) * cellCm;
        const detail = cellDetail(side * scale);
        if (detail === "soil") return null;
        const plant = plantMap.get(s.plantId);
        const symbol = detail === "icon" ? plantSymbolId(s.plantId, plant) : null;
        const size = Math.min(side * 0.78, 40 / scale);
        return (
          <g key={s.id} data-planting={s.id}>
            {s.rects.map((r) => (
              <rect key={`${r.x}-${r.y}`} x={r.x * cellCm} y={r.y * cellCm} width={r.w * cellCm} height={r.h * cellCm} fill={tintOf(s.plantId, plant)} fillOpacity={0.35} />
            ))}
            {/* Neighbouring plantings of one family share a colour: a thin edge keeps them apart. */}
            <path d={outlinePath(s.rects, cellCm)} fill="none" strokeWidth={0.75} vectorEffect="non-scaling-stroke" className="stroke-earth-700/40 dark:stroke-white/25" />
            {symbol && (
              <use href={`#${symbolPrefix}${symbol}`} x={(s.main.x + s.main.w / 2) * cellCm - size / 2} y={(s.main.y + s.main.h / 2) * cellCm - size / 2} width={size} height={size} />
            )}
          </g>
        );
      })}
    </g>
  );
}, (a, b) => a.bed.cells === b.bed.cells && a.bed.paths === b.bed.paths && a.bed.id === b.bed.id && a.cellCm === b.cellCm
  && a.scale === b.scale && a.plantMap === b.plantMap && a.symbolPrefix === b.symbolPrefix);

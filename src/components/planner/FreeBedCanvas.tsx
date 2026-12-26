import { memo, useMemo, useState } from "react";
import type { Bed } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { useTranslation } from "react-i18next";
import { cropLabel } from "@/hooks/usePlantName";
import { useElementWidth } from "@/components/ui/charts/scale";
import { useGroundText } from "@/hooks/useGroundText";
import { plantingShapes, type PlantingShape } from "@/lib/freeBeds";
import { plantsInPlanting } from "@/lib/plantCounts";
import type { CellTimeInfo } from "./BedGrid";
import { FreeBedDrawing, type ShapeText } from "./FreeBedDrawing";

interface Props {
  bed: Bed;
  cellCm: number;
  gridCellSizeCm: number;
  plantMap: Map<string, Plant>;
  getPlantName: (id: string) => string;
  zoom: number;
  timeInfo?: Map<string, CellTimeInfo>;
}

/** Usable bed height in the editor, as BedGrid's (read once: an address bar must not resize the bed under the finger). */
function editorMaxHeight(): number {
  return typeof window === "undefined" ? 600 : Math.max(260, window.innerHeight - (window.innerWidth >= 768 ? 300 : 320));
}

/** Width of the drawing when its height is the limit, for the editor's side-by-side column. */
export function freeBedWidth(bed: Pick<Bed, "width" | "height">): number {
  return Math.ceil((editorMaxHeight() * bed.width) / bed.height);
}

/**
 * A free bed in the editor: the whole bed to scale, one named shape per
 * planting. View only; the editor for free beds follows (design plant-counts §13, PR 3b).
 */
export const FreeBedCanvas = memo(function FreeBedCanvas({ bed, cellCm, gridCellSizeCm, plantMap, getPlantName, zoom, timeInfo }: Props) {
  const { t } = useTranslation();
  const ground = useGroundText();
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [maxHeight] = useState(editorMaxHeight);
  const fit = Math.min((width || 320) / (bed.width * cellCm), maxHeight / (bed.height * cellCm));

  // Now view: plans due soon on free ground, as the ghosts of a classic bed.
  const ghosts = useMemo(() => plantingShapes((bed.plantings ?? [])
    .filter((p) => p.status === "planned")
    .flatMap((p) => p.cells
      .filter((k) => timeInfo?.get(k)?.ghostPlantId === p.plantId && !bed.cells.some((c) => `${c.cellX}-${c.cellY}` === k))
      .map((k) => { const [cellX, cellY] = k.split("-").map(Number); return { cellX, cellY, plantId: p.plantId, variety: p.variety, plantingId: p.id }; }))), [bed.plantings, bed.cells, timeInfo]);

  const textOf = useMemo(() => {
    const byId = new Map((bed.plantings ?? []).map((p) => [p.id, p]));
    return (s: PlantingShape): ShapeText => {
      const name = cropLabel(getPlantName(s.plantId), s.variety);
      const p = byId.get(s.id);
      const info = timeInfo?.get(`${s.main.x}-${s.main.y}`);
      const keys = s.rects.flatMap((r) => Array.from({ length: r.w * r.h }, (_, i) => `${r.x + (i % r.w)}-${r.y + Math.floor(i / r.w)}`));
      const count = p ? plantsInPlanting(p, plantMap.get(s.plantId), bed, gridCellSizeCm) : null;
      return {
        name,
        short: getPlantName(s.plantId),
        label: [name, ground.planting(bed, keys), count === null ? null : t("season.plants", { count }), info?.statusText, info?.issueText, info?.alsoText].filter(Boolean).join(", "),
        look: info?.status === "growing" ? undefined : info?.status,
      };
    };
  }, [bed, plantMap, gridCellSizeCm, getPlantName, timeInfo, ground, t]);

  return (
    <div ref={ref} data-bed-grid className="flex scroll-mt-32 overflow-x-auto overscroll-x-contain pb-1" style={{ touchAction: "pan-x pan-y pinch-zoom" }}>
      <FreeBedDrawing bed={bed} cellCm={cellCm} scale={fit * zoom} plantMap={plantMap} extra={ghosts} textOf={textOf} label={bed.name} grid className="mx-auto" />
    </div>
  );
});

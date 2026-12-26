import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Bed, CellKey } from "@/types/garden";
import { useFormat } from "@/hooks/useFormat";
import { cellRects, isFreeBed } from "@/lib/freeBeds";

type GridBed = Pick<Bed, "layout" | "cellSizeCm"> | undefined;

/**
 * How much ground a planting holds: "6 cells", or its size in a free bed,
 * where "240 cells" of 10 cm tells nobody anything.
 */
export function useGroundText() {
  const { t } = useTranslation();
  const { formatArea, formatDimensions } = useFormat();
  return useMemo(() => {
    /** A number of cells: an area in free beds (at least 0.1 m², so a small crop never reads "0 m²"). */
    const cells = (bed: GridBed, count: number): string =>
      bed && isFreeBed(bed) ? formatArea(Math.max(0.1, count * (bed.cellSizeCm! / 100) ** 2)) : t("season.cells", { count });
    /** The cells of one planting: width × length while it is a rectangle. */
    const planting = (bed: GridBed, keys: readonly CellKey[]): string => {
      if (!bed || !isFreeBed(bed)) return cells(bed, keys.length);
      const rects = cellRects(keys.map((k) => { const [x, y] = k.split("-").map(Number); return { x, y }; }));
      return rects.length === 1 ? formatDimensions(rects[0].w * bed.cellSizeCm!, rects[0].h * bed.cellSizeCm!) : cells(bed, keys.length);
    };
    return { cells, planting };
  }, [t, formatArea, formatDimensions]);
}

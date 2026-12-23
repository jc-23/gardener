import type { SortDir } from "@/lib/tableSort";
import type { Viability } from "@/lib/seedViability";
import type { SeedItem, SeedUnit } from "@/types/seed";

/** Columns of the seed table that sort. */
export type SeedSortKey = "plant" | "variety" | "quantity" | "source" | "year" | "viability" | "cost";

export interface SeedRow {
  seed: SeedItem;
  viability: Viability;
}

const UNIT_ORDER: Record<SeedUnit, number> = { packets: 0, grams: 1, seeds: 2 };

/** Missing values sort after present ones (before them once the direction is reversed). */
function present<T>(a: T | undefined, b: T | undefined, compare: (x: T, y: T) => number): number {
  if (a === undefined) return b === undefined ? 0 : 1;
  if (b === undefined) return -1;
  return compare(a, b);
}
const text = (s: string | undefined) => (s?.trim() ? s.trim() : undefined);
const byNumber = (x: number, y: number) => x - y;
const byText = (x: string, y: string) => x.localeCompare(y);

/**
 * The rows sorted by `key` (a new array). Names compare in the app language; ties fall back to
 * plant name, then variety, ascending, so the order never jumps between columns.
 */
export function sortSeeds(
  rows: SeedRow[],
  key: SeedSortKey,
  dir: SortDir,
  nameOf: (plantId: string) => string,
  sourceOf: (seed: SeedItem) => string,
): SeedRow[] {
  const byPlant = (a: SeedItem, b: SeedItem) =>
    nameOf(a.plantId).localeCompare(nameOf(b.plantId)) || (a.variety ?? "").localeCompare(b.variety ?? "");
  const byKey = ({ seed: a, viability: va }: SeedRow, { seed: b, viability: vb }: SeedRow): number => {
    switch (key) {
      case "plant": return byPlant(a, b);
      case "variety": return present(text(a.variety), text(b.variety), byText);
      case "quantity": return UNIT_ORDER[a.unit] - UNIT_ORDER[b.unit] || a.quantity - b.quantity;
      case "source": return sourceOf(a).localeCompare(sourceOf(b));
      case "year": return a.yearAcquired - b.yearAcquired;
      case "viability": {
        // Planting stock has no seed viability: it goes after every seed.
        const left = (v: Viability) => (v.status === "notApplicable" ? undefined : v.yearsLeft);
        return present(left(va), left(vb), byNumber);
      }
      case "cost": return present(a.cost || undefined, b.cost || undefined, byNumber);
    }
  };
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => sign * byKey(a, b) || byPlant(a.seed, b.seed));
}

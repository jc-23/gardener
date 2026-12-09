import { describe, it, expect } from "vitest";
import { successorDates, withEndsFixed } from "@/lib/sequencePlace";
import type { Span } from "@/lib/sequence";
import type { Bed, CellPlanting } from "@/types/garden";

const d = (iso: string) => new Date(`${iso}T00:00:00`);
/** Potatoes end on 8 August by their culture time (no clearing date set). */
const spanOf = (c: CellPlanting): Span => ({
  start: c.plantedDate ? d(c.plantedDate) : null,
  end: c.clearedDate ? d(c.clearedDate) : c.plantId === "potato" ? d("2026-08-08") : null,
});
const potato: CellPlanting = { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", kind: "single", spanX: 4, spanY: 4 };
const bed = (cells: CellPlanting[]): Bed => ({ id: "f", name: "F", x: 0, y: 0, width: 12, height: 12, cells, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed" });
const AUTUMN = { start: d("2026-09-01"), end: d("2027-01-01") };

describe("successorDates", () => {
  it("on the ground of the potatoes: planted when they end, their end gets fixed", () => {
    const got = successorDates(bed([potato]), { x: 1, y: 1, w: 3, h: 3 }, AUTUMN, spanOf);
    expect(got.plantedDate).toBe("2026-08-08");
    expect(got.fixEnds).toEqual([{ planting: potato, clearedDate: "2026-08-08" }]);
  });

  it("on empty ground: the first day of the section", () => {
    const got = successorDates(bed([potato]), { x: 6, y: 6, w: 3, h: 3 }, AUTUMN, spanOf);
    expect(got).toEqual({ plantedDate: "2026-09-01", fixEnds: [] });
  });

  it("a predecessor with a clearing date needs no fix", () => {
    const cleared = { ...potato, clearedDate: "2026-07-20" };
    expect(successorDates(bed([cleared]), { x: 0, y: 0, w: 2, h: 2 }, AUTUMN, spanOf)).toEqual({ plantedDate: "2026-07-20", fixEnds: [] });
  });
});

describe("withEndsFixed", () => {
  it("plantings that ended before the section get their computed end as clearing date", () => {
    const fixed = withEndsFixed(bed([potato, { cellX: 6, cellY: 6, plantId: "tomato" }]), AUTUMN, spanOf);
    expect(fixed.cells[0].clearedDate).toBe("2026-08-08");
    // No planting date: stands all year, never a predecessor.
    expect(fixed.cells[1].clearedDate).toBeUndefined();
  });
});

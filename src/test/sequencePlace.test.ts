import { describe, it, expect } from "vitest";
import { gridPlacement, successorDates, withoutEnded } from "@/lib/sequencePlace";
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

describe("withoutEnded", () => {
  it("drops the plantings that ended by the end of the section; undated ones stay", () => {
    const left = withoutEnded(bed([potato, { cellX: 6, cellY: 6, plantId: "tomato" }]), AUTUMN, spanOf);
    expect(left.cells.map((c) => c.plantId)).toEqual(["tomato"]);
  });
});

describe("gridPlacement", () => {
  const at = (plantId: string, planted?: string, cleared?: string): CellPlanting => ({ cellX: 0, cellY: 0, plantId, plantedDate: planted, clearedDate: cleared });
  const gridSpan = (c: CellPlanting): Span => ({ start: c.plantedDate ? d(c.plantedDate) : null, end: c.clearedDate ? d(c.clearedDate) : c.plantedDate ? d("2026-08-08") : null });
  it("replaces what is shown, keeps a later crop and ends before it", () => {
    const shown = at("radish", "2026-04-01");
    const later = at("kale", "2026-09-15");
    const got = gridPlacement([shown, later], at("lettuce", "2026-08-10"), (c) => c === shown, gridSpan)!;
    expect(got.replaced).toEqual([shown]);
    expect(got.cells).toEqual([later, at("lettuce", "2026-08-10", "2026-09-15")]);
  });
  it("an earlier hidden crop gets its computed end; one standing on refuses", () => {
    const early = at("potato", "2026-04-10");
    expect(gridPlacement([early], at("lettuce", "2026-08-10"), () => false, gridSpan)!.cells[0].clearedDate).toBe("2026-08-08");
    expect(gridPlacement([early], at("lettuce", "2026-08-01"), () => false, gridSpan)).toBeNull();
  });
  it("without sections everything on the cell is replaced, as before", () => {
    const got = gridPlacement([at("radish")], at("lettuce", "2026-05-01"), () => true, gridSpan)!;
    expect(got.cells).toEqual([at("lettuce", "2026-05-01")]);
  });
});

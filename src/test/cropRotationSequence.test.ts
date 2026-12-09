import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { classifyBed } from "@/lib/cropRotation";
import { occupiedCellCount } from "@/lib/blocks";
import { bedAtToday, bedCellsAt, freeCellsAt, seasonSpanOf, type Span } from "@/lib/sequence";

const catalog = (plantsData as unknown as { plants?: Plant[] }).plants ?? (plantsData as unknown as Plant[]);
const plantMap = new Map(catalog.map((p) => [p.id, p]));
const d = (iso: string) => new Date(`${iso}T00:00:00`);
const at = (x: number, y: number, plantId: string, plantedDate?: string, clearedDate?: string): CellPlanting =>
  ({ cellX: x, cellY: y, plantId, ...(plantedDate && { plantedDate }), ...(clearedDate && { clearedDate }) });
const grid = (cells: CellPlanting[]): Bed => ({ id: "b4", name: "Beet 4", x: 0, y: 0, width: 2, height: 2, cells, environmentType: "outdoor_bed" });
const spanOf = (c: CellPlanting): Span => ({ start: c.plantedDate ? d(c.plantedDate) : null, end: c.clearedDate ? d(c.clearedDate) : null });

/** Beet 4: potatoes until 20 July, then kale to the next February, same ground. */
const beet4 = () => grid([
  at(0, 0, "potato", "2026-04-10", "2026-07-20"), at(0, 0, "kale", "2026-07-20", "2027-02-15"),
  at(1, 0, "potato", "2026-04-10", "2026-07-20"), at(1, 0, "kale", "2026-07-20", "2027-02-15"),
]);

describe("classifyBed with standing time", () => {
  it("weights by days in the year: kale (165 days) beats potatoes (101 days) on equal area", () => {
    expect(classifyBed(beet4(), plantMap, 30, spanOf, 2026).families[0][0]).toBe("brassicaceae");
    // Same bed, cells counted the old way: a tie goes to the first family.
    expect(classifyBed(beet4(), plantMap, 30).families[0][0]).toBe("solanaceae");
  });

  it("undated plantings weigh a whole year", () => {
    const bed = grid([at(0, 0, "potato"), at(1, 0, "kale", "2026-07-20", "2027-02-15")]);
    expect(classifyBed(bed, plantMap, 30, spanOf, 2026).families[0][0]).toBe("solanaceae");
  });
});

describe("occupancy follows the visible plantings", () => {
  it("occupiedCellCount counts only what `visible` lets through", () => {
    const bed = beet4();
    expect(occupiedCellCount(bed)).toBe(4);
    expect(occupiedCellCount(bed, (c) => c.plantId === "potato")).toBe(2);
  });

  it("bedCellsAt: plantings standing on a day, all of them without a sequence", () => {
    const bed = beet4();
    expect(bedCellsAt(bed, spanOf, d("2026-08-01")).map((c) => c.plantId)).toEqual(["kale", "kale"]);
    expect(bedCellsAt(bed, spanOf, d("2026-05-01")).map((c) => c.plantId)).toEqual(["potato", "potato"]);
    const plain = grid([at(0, 0, "potato", "2026-04-10"), at(1, 0, "kale")]);
    expect(bedCellsAt(plain, spanOf, d("2026-01-01"))).toBe(plain.cells);
  });

  it("a bed full of potatoes until 20 July is not full on 1 August", () => {
    const cells: CellPlanting[] = [];
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) cells.push(at(x, y, "potato", "2026-04-10", "2026-07-20"));
    const bed = grid(cells);
    expect(freeCellsAt(bed, spanOf, d("2026-07-01"))).toBe(0);
    expect(freeCellsAt(bed, spanOf, d("2026-08-01"))).toBe(0); // no sequence: as before
    const withKale = grid([...cells, at(0, 0, "kale", "2026-07-20")]);
    expect(freeCellsAt(withKale, spanOf, d("2026-08-01"))).toBe(3);
  });
});

describe("overview and print show the section of today", () => {
  it("bedAtToday keeps what stands in the section of today", () => {
    const view = bedAtToday(beet4(), spanOf, 2026, d("2026-12-09"));
    expect(view.cells.map((c) => c.plantId)).toEqual(["kale", "kale"]);
    const may = bedAtToday(beet4(), spanOf, 2026, d("2026-05-10"));
    expect(may.cells.map((c) => c.plantId)).toEqual(["potato", "potato"]);
  });

  it("a bed without a sequence stays as it is", () => {
    const plain = grid([at(0, 0, "potato", "2026-04-10")]);
    expect(bedAtToday(plain, spanOf, 2026, d("2026-12-09"))).toBe(plain);
  });

  it("seasonSpanOf builds spans from the clearing date or the computed end", () => {
    const s = seasonSpanOf(beet4(), plantMap, "2026-05-18", d("2026-12-09"));
    expect(s(beet4().cells[0]).end).toEqual(d("2026-07-20"));
  });
});

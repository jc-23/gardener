import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { classifyBed } from "@/lib/cropRotation";
import { occupiedCellCount } from "@/lib/blocks";
import { bedCellsAt, bedInSeason, bedSections, seasonChains, seasonWindow, sectionAtMonth, freeCellsAt, seasonSpanOf, type Span } from "@/lib/sequence";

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

  it("with the last frost, only the garden season counts: the early potato beats the lamb's lettuce after it", () => {
    const bed = grid([
      at(0, 0, "potato", "2026-04-24", "2026-07-15"), at(0, 0, "lambs_lettuce", "2026-09-04", "2027-03-31"),
      at(1, 0, "potato", "2026-04-24", "2026-07-15"), at(1, 0, "lambs_lettuce", "2026-09-04", "2027-03-31"),
    ]);
    // In the calendar year the lamb's lettuce stands longer (119 against 82 days) ...
    expect(classifyBed(bed, plantMap, 30, spanOf, 2026).feeders[0][0]).toBe("light");
    // ... in the garden season 18.05.–15.10. the potato does (58 against 41 days).
    expect(classifyBed(bed, plantMap, 30, spanOf, 2026, "2026-05-18").feeders[0][0]).toBe("heavy");
  });

  it("nothing in the garden season: the calendar year counts", () => {
    const bed = grid([at(0, 0, "lambs_lettuce", "2026-10-16", "2027-03-01"), at(0, 0, "garlic", "2026-03-01", "2026-05-01")]);
    expect(classifyBed(bed, plantMap, 30, spanOf, 2026, "2026-05-18").families[0][0]).toBe("caprifoliaceae");
  });

  it("an autumn crop on ground of its own keeps its calendar-year weight beside a summer crop", () => {
    // Tomato on the left cell in the season; garlic from 16.10. on the right cell only, nothing else there.
    const bed = grid([at(0, 0, "tomato", "2026-05-18", "2026-10-15"), at(0, 0, "lettuce", "2026-03-01", "2026-05-01"), at(1, 0, "garlic", "2026-10-16", "2027-07-15")]);
    const families = new Map(classifyBed(bed, plantMap, 30, spanOf, 2026, "2026-05-18").families);
    expect(families.get("amaryllidaceae")).toBeGreaterThan(0);
  });

  it("undated plantings weigh a whole year", () => {
    const bed = grid([at(0, 0, "potato"), at(1, 0, "kale", "2026-07-20", "2027-02-15")]);
    expect(classifyBed(bed, plantMap, 30, spanOf, 2026).families[0][0]).toBe("solanaceae");
  });
});

describe("occupancy follows the visible plantings", () => {
  it("occupiedCellCount counts only what `visible` lets through, each cell once", () => {
    const bed = beet4();
    // potatoes and kale share the same 2 cells
    expect(occupiedCellCount(bed)).toBe(2);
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

const FROST = "2026-05-18";

describe("main crop by garden season (last to first frost)", () => {
  it("the season runs from the last frost to the estimated first frost of the year", () => {
    const w = seasonWindow(2027, "2026-05-18");
    expect([w.start.getFullYear(), w.start.getMonth(), w.start.getDate()]).toEqual([2027, 4, 18]);
    expect([w.end.getFullYear(), w.end.getMonth(), w.end.getDate()]).toEqual([2027, 9, 15]);
  });

  it("Beet 1: the early potato fills, the lamb's lettuce after it is a badge (58 against 41 season days)", () => {
    const b = grid([at(0, 0, "potato", "2026-04-24", "2026-07-15"), at(0, 0, "lambs_lettuce", "2026-09-04", "2027-03-31")]);
    const { bed, badges } = bedInSeason(b, spanOf, 2026, FROST);
    expect(bed.cells.map((c) => c.plantId)).toEqual(["potato"]);
    expect(badges.map((c) => c.plantId)).toEqual(["lambs_lettuce"]);
  });

  it("spinach until mid-May has no season days: the tomato after it fills", () => {
    const b = grid([at(0, 0, "spinach", "2026-03-01", "2026-05-10"), at(0, 0, "tomato", "2026-05-18", "2026-10-15")]);
    expect(bedInSeason(b, spanOf, 2026, FROST).bed.cells.map((c) => c.plantId)).toEqual(["tomato"]);
  });

  it("nothing in the season: the crop with more days in the year fills", () => {
    const b = grid([at(0, 0, "lambs_lettuce", "2026-10-16", "2026-12-01"), at(0, 0, "garlic", "2026-12-01", "2027-07-15")]);
    expect(bedInSeason(b, spanOf, 2026, FROST).bed.cells.map((c) => c.plantId)).toEqual(["lambs_lettuce"]);
  });
});

describe("seasonChains: the main crop with its crops before and after", () => {
  const potA = { ...at(0, 0, "potato", "2026-04-24", "2026-07-15"), spanX: 4, spanY: 2 };
  const potB = { ...at(0, 2, "potato", "2026-04-24", "2026-07-15"), spanX: 4, spanY: 2 };
  const lettuce = (y: number, h = 1) => ({ ...at(0, y, "lambs_lettuce", "2026-09-04", "2027-03-31"), spanX: 4, spanY: h });

  it("each potato row gets the lamb's lettuce rows on its ground, in time order", () => {
    const l0 = lettuce(0), l1 = lettuce(1), l2 = lettuce(2), l3 = lettuce(3);
    const garlic = { ...at(0, 0, "garlic", "2026-10-11", "2027-07-15"), spanX: 4, spanY: 1 };
    const chains = seasonChains(grid([potA, potB, l0, l1, l2, l3, garlic]), spanOf, 2026, FROST);
    expect(chains.map((c) => c.main)).toEqual([potA, potB]);
    expect(chains[0]).toMatchObject({ before: [], after: [l0, l1, garlic] });
    expect(chains[1]).toMatchObject({ before: [], after: [l2, l3] });
  });

  it("a crop over two main crops shows at both", () => {
    const across = lettuce(1, 2);
    const chains = seasonChains(grid([potA, potB, across]), spanOf, 2026, FROST);
    expect(chains.map((c) => c.after)).toEqual([[across], [across]]);
  });

  it("a crop before the main crop goes before it", () => {
    const spinach = at(0, 0, "spinach", "2026-03-01", "2026-05-10");
    const tomato = at(0, 0, "tomato", "2026-05-18", "2026-10-15");
    const salad = at(0, 0, "lambs_lettuce", "2026-10-15", "2027-03-01");
    expect(seasonChains(grid([spinach, tomato, salad]), spanOf, 2026, FROST)).toEqual([{ main: tomato, before: [spinach], after: [salad] }]);
  });

  it("a crop that only overlaps another crop of the chain is not lost", () => {
    // Potato on the top row; lettuce over the potato and the row below; garlic only on the row below.
    const potato = { ...at(0, 0, "potato", "2026-04-24", "2026-10-01"), spanX: 4, spanY: 1 };
    const lettuce1 = { ...at(0, 0, "lambs_lettuce", "2026-10-01", "2026-11-01"), spanX: 4, spanY: 2 };
    const garlic = { ...at(0, 1, "garlic", "2026-11-01", "2027-07-15"), spanX: 4, spanY: 1 };
    const { chains, badges } = bedInSeason(grid([potato, lettuce1, garlic]), spanOf, 2026, FROST);
    expect(badges).toContain(garlic);
    expect(chains.flatMap((c) => [...c.before, ...c.after])).toContain(garlic);
  });

  it("bedInSeason hands the chains over; a bed without a sequence has none", () => {
    const spinach = at(0, 0, "spinach", "2026-03-01", "2026-05-10");
    const tomato = at(0, 0, "tomato", "2026-05-18", "2026-10-15");
    expect(bedInSeason(grid([spinach, tomato]), spanOf, 2026, FROST).chains).toEqual([{ main: tomato, before: [spinach], after: [] }]);
    expect(bedInSeason(grid([tomato]), spanOf, 2026, FROST).chains).toEqual([]);
  });
});

describe("overview and print show the whole season", () => {
  it("the crop standing longest in the year fills, the other is a badge", () => {
    // beet4: potato 10.04.–20.07. (101 days), kale 20.07.–15.02. (165 days in 2026)
    const { bed, badges } = bedInSeason(beet4(), spanOf, 2026, FROST);
    expect(bed.cells.map((c) => c.plantId)).toEqual(["kale", "kale"]);
    expect(badges.map((c) => c.plantId)).toEqual(["potato", "potato"]);
  });

  it("Beet 2: zucchini fills, the following lamb's lettuce is a badge", () => {
    const b = grid([
      { ...at(0, 0, "zucchini", "2026-05-21", "2026-10-15"), spanX: 2, spanY: 2 },
      { ...at(0, 1, "lambs_lettuce", "2026-10-15", "2027-01-31"), spanX: 2 },
    ]);
    const { bed, badges } = bedInSeason(b, spanOf, 2026, FROST);
    expect(bed.cells.map((c) => c.plantId)).toEqual(["zucchini"]);
    expect(badges.map((c) => c.plantId)).toEqual(["lambs_lettuce"]);
  });

  it("three crops on one ground: the main crop fills, before and after are badges", () => {
    const b = grid([at(0, 0, "lettuce", "2026-03-20", "2026-05-20"), at(0, 0, "tomato", "2026-05-20", "2026-10-01"), at(0, 0, "lambs_lettuce", "2026-10-01", "2026-12-15")]);
    const { bed, badges } = bedInSeason(b, spanOf, 2026, FROST);
    expect(bed.cells.map((c) => c.plantId)).toEqual(["tomato"]);
    expect(badges.map((c) => c.plantId)).toEqual(["lettuce", "lambs_lettuce"]);
  });

  it("an undated planting stands all year and fills", () => {
    const b = grid([at(0, 0, "potato", "2026-04-10", "2026-07-20"), at(0, 0, "kale", "2026-07-20", "2027-02-15"), at(1, 0, "chard")]);
    expect(bedInSeason(b, spanOf, 2026, FROST).bed.cells.map((c) => c.plantId)).toEqual(["kale", "chard"]);
  });

  it("an undated planting on the ground of a sequence fills, the dated crops are badges", () => {
    const b = grid([at(0, 0, "potato", "2026-04-10", "2026-07-20"), at(0, 0, "kale", "2026-07-20", "2027-02-15"), at(0, 0, "chard")]);
    const { bed, badges } = bedInSeason(b, spanOf, 2026, FROST);
    expect(bed.cells.map((c) => c.plantId)).toEqual(["chard"]);
    expect(badges.map((c) => c.plantId)).toEqual(["potato", "kale"]);
  });

  it("a planting standing in another year only stays shown as fill", () => {
    const b = grid([...beet4().cells, at(1, 1, "onion", "2025-03-20", "2025-08-01")]);
    const { bed, badges } = bedInSeason(b, spanOf, 2026, FROST);
    expect(bed.cells.map((c) => c.plantId)).toContain("onion");
    expect(badges.map((c) => c.plantId)).not.toContain("onion");
  });

  it("a tie in days goes to the earlier crop", () => {
    // 01.03.–01.04. and 01.04.–02.05.: 31 days each
    const b = grid([at(0, 0, "radish", "2026-03-01", "2026-04-01"), at(0, 0, "spinach", "2026-04-01", "2026-05-02")]);
    expect(bedInSeason(b, spanOf, 2026, FROST).bed.cells.map((c) => c.plantId)).toEqual(["radish"]);
  });

  it("a bed without a sequence stays the same object, without badges", () => {
    const plain = grid([at(0, 0, "potato", "2026-04-10")]);
    const r = bedInSeason(plain, spanOf, 2026, FROST);
    expect(r.bed).toBe(plain);
    expect(r.badges).toEqual([]);
  });

  it("seasonSpanOf builds spans from the clearing date or the computed end", () => {
    const s = seasonSpanOf(beet4(), plantMap, "2026-05-18", d("2026-12-09"));
    expect(s(beet4().cells[0]).end).toEqual(d("2026-07-20"));
  });
});

describe("the chosen section follows its month", () => {
  const secs = (fromTo: Array<[number, number]>) => fromTo.map(([from, to]) => ({ kind: "quiet" as const, from, to, plantIds: [], empty: false }));

  it("finds the section holding the month", () => {
    const s = secs([[0, 5], [6, 6], [7, 11]]);
    expect(sectionAtMonth(s, 0)).toBe(0);
    expect(sectionAtMonth(s, 6)).toBe(1);
    expect(sectionAtMonth(s, 9)).toBe(2);
  });

  it("no section with the month: -1", () => {
    expect(sectionAtMonth(secs([[0, 5]]), 8)).toBe(-1);
  });

  it("after a date change moves the change, the same month stays chosen", () => {
    const bed = beet4();
    const before = bedSections(bed, spanOf, 2026);
    const month = before[sectionAtMonth(before, 9)].from;
    // potatoes cleared a month earlier: the change moves from July to June, sections shift
    const moved = grid(bed.cells.map((c) => (c.plantId === "potato" ? { ...c, clearedDate: "2026-06-20" } : { ...c, plantedDate: "2026-06-20" })));
    const after = bedSections(moved, spanOf, 2026);
    const i = sectionAtMonth(after, month);
    expect(after[i].from <= 9 && 9 <= after[i].to).toBe(true);
  });
});

describe("occupancy counts each cell once", () => {
  it("two partly overlapping rects: their union", () => {
    const b = grid([{ ...at(0, 0, "potato"), spanX: 2, spanY: 1 }, { ...at(1, 0, "kale"), spanX: 1, spanY: 2 }]);
    expect(occupiedCellCount(b)).toBe(3);
  });
});

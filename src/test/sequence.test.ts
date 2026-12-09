import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import {
  bedSections, computedEnd, defaultSection, hasSuccession, layersIn, overlapDays, raisingStart, raisingWeeks,
  sectionWindow, standing, type Span,
} from "@/lib/sequence";

const catalog = (plantsData as unknown as { plants?: Plant[] }).plants ?? (plantsData as unknown as Plant[]);
const plant = (id: string) => catalog.find((p) => p.id === id)!;
const d = (iso: string) => new Date(`${iso}T00:00:00`);
const season = { lastFrostDate: "2026-05-18", now: d("2026-06-01"), protectionWeeks: 0 };

const grid = (cells: CellPlanting[]): Bed => ({ id: "b4", name: "Beet 4", x: 0, y: 0, width: 4, height: 6, cells, environmentType: "outdoor_bed" });
/** Spans straight from the dates; open end when there is no clearing date. */
const spanOf = (c: CellPlanting): Span => ({
  start: c.plantedDate ? d(c.plantedDate) : null,
  end: c.clearedDate ? d(c.clearedDate) : null,
});
const at = (x: number, y: number, plantId: string, plantedDate?: string, clearedDate?: string): CellPlanting =>
  ({ cellX: x, cellY: y, plantId, ...(plantedDate && { plantedDate }), ...(clearedDate && { clearedDate }) });

/** Beet 4: potatoes in the whole bed until 20 July, then palm kale (left) and kale (right). */
function beet4(potatoUntil = "2026-07-20", kaleFrom = "2026-07-20"): Bed {
  const cells: CellPlanting[] = [];
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
    cells.push(at(x, y, "potato", "2026-04-10", potatoUntil));
    cells.push(at(x, y, x === 0 ? "custom-palmkohl" : "kale", kaleFrom, "2027-02-15"));
  }
  return grid(cells);
}

const shape = (bed: Bed) => bedSections(bed, spanOf, 2026).map((s) => [s.kind, s.from, s.to, s.empty, s.plantIds]);

describe("bedSections", () => {
  it("Beet 4: potatoes (months before planting included), change in July, kale until December", () => {
    expect(shape(beet4())).toEqual([
      ["quiet", 0, 5, false, ["potato"]],
      ["change", 6, 6, false, ["custom-palmkohl", "kale", "potato"]],
      ["quiet", 7, 11, false, ["custom-palmkohl", "kale"]],
    ]);
  });

  it("plantings that only fill up the bed or leave it are no change", () => {
    const bed = grid([
      at(0, 0, "onion", "2026-03-01", "2026-07-15"),
      at(1, 0, "zucchini", "2026-05-20", "2026-10-15"),
      at(1, 0, "lamb_lettuce", "2026-10-15"),
      at(2, 0, "tomato", "2026-05-20", "2026-09-10"),
    ]);
    expect(shape(bed)).toEqual([
      ["quiet", 0, 8, false, ["onion", "tomato", "zucchini"]],
      ["change", 9, 9, false, ["lamb_lettuce", "zucchini"]],
      ["quiet", 10, 11, false, ["lamb_lettuce"]],
    ]);
  });

  it("three crops: a follower on the first of a month makes that month the change", () => {
    const bed = grid([
      at(0, 0, "spinach", "2026-03-01", "2026-05-01"),
      at(0, 0, "tomato", "2026-05-01", "2026-09-15"),
      at(0, 0, "lamb_lettuce", "2026-09-15"),
    ]);
    expect(shape(bed).map(([kind, from, to]) => [kind, from, to])).toEqual([
      ["quiet", 0, 3], ["change", 4, 4], ["quiet", 5, 7], ["change", 8, 8], ["quiet", 9, 11],
    ]);
  });

  it("a gap between clearing and follower: the change is the follower's month", () => {
    const bed = grid([at(0, 0, "onion", "2026-03-01", "2026-07-15"), at(0, 0, "lamb_lettuce", "2026-09-10")]);
    expect(shape(bed)).toEqual([
      ["quiet", 0, 7, false, ["onion"]],
      ["change", 8, 8, false, ["lamb_lettuce"]],
      ["quiet", 9, 11, false, ["lamb_lettuce"]],
    ]);
  });

  it("an overlap: one change step until the earlier crop is cleared", () => {
    const bed = grid([at(0, 0, "potato", "2026-04-10", "2026-08-10"), at(0, 0, "kale", "2026-07-22")]);
    expect(shape(bed).map(([kind, from, to]) => [kind, from, to])).toEqual([
      ["quiet", 0, 5], ["change", 6, 7], ["quiet", 8, 11],
    ]);
  });

  it("parts planted at different times give two change steps", () => {
    const bed = grid([
      at(0, 0, "potato", "2026-04-10", "2026-07-20"), at(1, 0, "potato", "2026-04-10", "2026-07-20"),
      at(0, 0, "custom-palmkohl", "2026-07-20"), at(1, 0, "kale", "2026-08-10"),
    ]);
    const kinds = bedSections(bed, spanOf, 2026).map((s) => [s.kind, s.from, s.to]);
    expect(kinds).toContainEqual(["change", 6, 6]);
    expect(kinds).toContainEqual(["change", 7, 7]);
  });

  it("a crop from the year before, alone on its ground, is no change", () => {
    expect(shape(grid([at(0, 0, "garlic", "2025-09-01", "2026-03-31")]))).toEqual([
      ["quiet", 0, 11, false, ["garlic"]],
    ]);
  });

  it("sectionWindow is half open: first of the first month to first of the month after the last", () => {
    const [potatoes] = bedSections(beet4(), spanOf, 2026);
    expect(sectionWindow(potatoes, 2026)).toEqual({ start: d("2026-01-01"), end: d("2026-07-01") });
  });

  it("defaultSection: the section of today, else the first one with plantings", () => {
    const sections = bedSections(beet4(), spanOf, 2026);
    expect(defaultSection(sections, d("2026-07-05"), 2026)).toBe(1);
    expect(defaultSection(sections, d("2027-01-10"), 2026)).toBe(0);
  });
});

describe("layersIn", () => {
  const julyOf = (bed: Bed) => layersIn(bed, { start: d("2026-07-01"), end: d("2026-08-01") }, spanOf, true);

  it("July: the potatoes fill and leave, kale is a badge that comes", () => {
    const layers = julyOf(beet4());
    const potato = layers.filter((l) => l.planting.plantId === "potato");
    const kale = layers.filter((l) => l.planting.plantId === "kale");
    expect(potato.every((l) => l.role === "fill" && l.leaving)).toBe(true);
    expect(kale.every((l) => l.role === "badge" && !l.leaving)).toBe(true);
    // One date tag per crop, at its top-left cell.
    expect(potato.filter((l) => l.tag === "until").map((l) => [l.planting.cellX, l.planting.cellY])).toEqual([[0, 0]]);
    expect(kale.filter((l) => l.tag === "from").map((l) => [l.planting.cellX, l.planting.cellY])).toEqual([[1, 0]]);
  });

  it("potatoes cleared on 6 July: kale fills, the potato is a leaving badge", () => {
    const layers = julyOf(beet4("2026-07-06", "2026-07-06"));
    expect(layers.filter((l) => l.planting.plantId === "kale").every((l) => l.role === "fill")).toBe(true);
    expect(layers.filter((l) => l.planting.plantId === "potato").every((l) => l.role === "badge" && l.leaving)).toBe(true);
  });

  it("in a change step only the crops that hand over are hatched and tagged", () => {
    const bed = beet4();
    bed.cells.push(at(3, 5, "onion", "2026-03-01", "2026-07-15"), at(2, 5, "radish", "2026-07-05"));
    const others = julyOf(bed).filter((l) => ["onion", "radish"].includes(l.planting.plantId));
    expect(others.map((l) => [l.leaving, l.tag])).toEqual([[false, null], [false, null]]);
  });

  it("in a quiet section nothing is hatched, even if a follower comes later", () => {
    const bed = grid([at(0, 0, "onion", "2026-03-01", "2026-07-15"), at(0, 0, "lamb_lettuce", "2026-09-10")]);
    const layers = layersIn(bed, { start: d("2026-01-01"), end: d("2026-09-01") }, spanOf, false);
    expect(layers.map((l) => [l.planting.plantId, l.leaving])).toEqual([["onion", false]]);
  });

  it("in a quiet section there are no tags", () => {
    const layers = layersIn(beet4(), { start: d("2026-08-01"), end: d("2027-01-01") }, spanOf, false);
    expect(layers.map((l) => l.planting.plantId).sort()).toEqual(["custom-palmkohl", "custom-palmkohl", "kale", "kale"]);
    expect(layers.every((l) => l.tag === null && l.role === "fill")).toBe(true);
  });

  it("three crops on one cell: the fill counts one more", () => {
    const bed = grid([
      at(0, 0, "potato", "2026-04-10", "2026-07-10"), at(0, 0, "radish", "2026-07-10", "2026-07-25"), at(0, 0, "kale", "2026-07-25"),
    ]);
    const fill = julyOf(bed).find((l) => l.role === "fill")!;
    expect(fill.more).toBe(1);
  });
});

describe("standing time and raising", () => {
  it("without a planting date a planting stands all year", () => {
    expect(standing(at(0, 0, "potato"), plant("potato"), season)).toEqual({ start: null, end: null });
  });

  it("a clearing date wins over the computed end", () => {
    const c = at(0, 0, "potato", "2026-04-10", "2026-07-20");
    expect(standing(c, plant("potato"), season)).toEqual({ start: d("2026-04-10"), end: d("2026-07-20") });
    expect(computedEnd(c, plant("potato"), season)).toEqual(d("2026-08-08"));
  });

  it("kale is raised for four weeks: sown 22 June for 20 July", () => {
    expect(raisingWeeks(plant("kale"))).toBe(4);
    expect(raisingStart(at(0, 0, "kale", "2026-07-20"), plant("kale"))).toEqual(d("2026-06-22"));
    expect(raisingStart(at(0, 0, "potato", "2026-04-10"), plant("potato"))).toBeNull();
  });

  it("overlapDays counts the days both stand", () => {
    expect(overlapDays({ start: d("2026-04-10"), end: d("2026-07-20") }, { start: d("2026-07-01"), end: null })).toBe(19);
    expect(overlapDays({ start: d("2026-04-10"), end: d("2026-07-20") }, { start: d("2026-07-20"), end: null })).toBe(0);
  });

  it("hasSuccession: two plantings on the same ground that follow each other", () => {
    expect(hasSuccession(beet4())).toBe(true);
    expect(hasSuccession(grid([at(0, 0, "potato", "2026-04-10"), at(1, 0, "kale", "2026-07-20")]))).toBe(false);
  });
});

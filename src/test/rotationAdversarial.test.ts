import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, SeasonArchive } from "@/types/garden";
import { adviseThisYear, archiveOf } from "@/lib/rotationYear";
import { bedPauseHits, pauseHitAt, plantingRectCm } from "@/lib/familyPause";

const catalog = (plantsData as Plant[]).map((p) => [p.id, p] as const);
const baseMap = new Map(catalog);
const withPlants = (...extra: Array<Partial<Plant> & { id: string }>) => {
  const m = new Map(baseMap);
  for (const e of extra) m.set(e.id, { ...(baseMap.get(e.id) ?? { harvestDaysMax: 90 }), ...e } as Plant);
  return m;
};
const NOW = new Date(2027, 0, 10);
const FROST = "2026-05-18";
const garden = { id: "g", season: "2027" };

const free = (cells: CellPlanting[], width = 12, height = 30, id = "beet-7", cellSizeCm = 10): Bed =>
  ({ id, name: id, x: 0, y: 0, width, height, layout: "free", cellSizeCm, cells, environmentType: "outdoor_bed" });
const grid = (cells: CellPlanting[], width = 4, height = 8, id = "beet-7"): Bed =>
  ({ id, name: id, x: 0, y: 0, width, height, cells, environmentType: "outdoor_bed" });
const block = (plantId: string, x: number, y: number, w: number, h: number, kind: "single" | "row" = "single") =>
  ({ plantId, cellX: x, cellY: y, spanX: w, spanY: h, kind }) as CellPlanting;
const cell = (plantId: string, x: number, y: number) => ({ plantId, cellX: x, cellY: y }) as CellPlanting;
const archive = (season: string, beds: Bed[], archivedAt = `${Number(season) + 1}-01-02T10:00:00Z`, gardenId = "g"): SeasonArchive =>
  ({ season, gardenId, gardenName: "Garten", beds, archivedAt });
const cm = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const hit = (bed: Bed, rect: ReturnType<typeof cm>, plantId: string, archives: SeasonArchive[], map = baseMap, g = garden, gridCm = 30) =>
  pauseHitAt(bed, rect, plantId, g, archives, map, gridCm);
const advise = (bed: Bed, archives: SeasonArchive[], g = garden, map = baseMap, gridCm = 30) =>
  adviseThisYear(bed, g, archives, map, gridCm, FROST, NOW);

const KALE_TOP = (season: string) => archive(season, [free([block("kale", 0, 0, 12, 10)])]);

describe("pause window Y + N", () => {
  it("brassicas N=4: archive of season-3 hits (until = Y+4), season-4 does not", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [KALE_TOP("2024")])).toMatchObject({ year: 2024, until: 2028 });
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [KALE_TOP("2023")])).toBeNull();
  });
  it("nightshade N=2: only season-1 hits", () => {
    const potato = (s: string) => archive(s, [free([block("potato", 0, 0, 12, 10)])]);
    expect(hit(free([]), cm(0, 0, 120, 100), "tomato", [potato("2026")])).toMatchObject({ year: 2026, until: 2028 });
    expect(hit(free([]), cm(0, 0, 120, 100), "tomato", [potato("2025")])).toBeNull();
  });
  it("pea N=4 uses its own pause: hit at season-3", () => {
    const beanOld = archive("2024", [free([block("bean", 0, 0, 12, 10)])]);
    expect(hit(free([]), cm(0, 0, 120, 100), "pea", [beanOld])).toMatchObject({ year: 2024, until: 2028 });
    expect(hit(free([]), cm(0, 0, 120, 100), "bean", [beanOld])).toBeNull(); // bean: N=2
  });
  it("the season's own archive and later archives never count", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [KALE_TOP("2027"), KALE_TOP("2028")])).toBeNull();
  });
  it("corn / lamb's lettuce (no pause) never hit, even after themselves", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "corn", [archive("2026", [free([block("corn", 0, 0, 12, 10)])])])).toBeNull();
    expect(hit(free([]), cm(0, 0, 120, 100), "lambs_lettuce", [archive("2026", [free([block("lambs_lettuce", 0, 0, 12, 10)])])])).toBeNull();
  });
  it("a new companion flower (pause 0) after the same flower does not warn", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "marigold", [archive("2026", [free([block("marigold", 0, 0, 12, 10)])])])).toBeNull();
  });
  it("an archived sunflower (counts, asteraceae) blocks lettuce", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "lettuce", [archive("2026", [free([block("sunflower", 0, 0, 12, 10)])])])).toMatchObject({ family: "asteraceae" });
  });
  it("the newest hit year wins when several years hit", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [KALE_TOP("2024"), KALE_TOP("2025")])?.year).toBe(2025);
  });
  it("a missing middle archive is skipped, older ones still count", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [KALE_TOP("2024"), archive("2025", [free([])])])?.year).toBe(2024);
  });
});

describe("pause: season strings and gardens", () => {
  it("season with surrounding blanks works", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [KALE_TOP("2026")], baseMap, { id: "g", season: " 2027 " })).not.toBeNull();
  });
  it("non-integer / empty / garbage seasons check nothing", () => {
    for (const season of ["2027.5", "", "  ", "abc", "Infinity"]) {
      expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [KALE_TOP("2026")], baseMap, { id: "g", season })).toBeNull();
    }
  });
  it("archives of another garden are ignored", () => {
    const other = archive("2026", [free([block("kale", 0, 0, 12, 10)])], "2027-01-02T10:00:00Z", "other");
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [other])).toBeNull();
  });
  it("another garden's newer archive does not shadow ours", () => {
    const other = archive("2026", [free([])], "2030-01-01T00:00:00Z", "other");
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [KALE_TOP("2026"), other])).not.toBeNull();
  });
  it("empty archive list", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [])).toBeNull();
  });
  it("bed found by id only: another bed id in the archive does not count", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [archive("2026", [free([block("kale", 0, 0, 12, 10)], 12, 30, "beet-8")])])).toBeNull();
  });
  it("newest archive of a year decides, also when it lacks the bed", () => {
    const older = archive("2026", [free([block("kale", 0, 0, 12, 10)])], "2026-12-11T20:00:00Z");
    const newer = archive("2026", [free([], 12, 30, "beet-9")], "2026-12-12T08:00:00Z");
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [older, newer])).toBeNull();
  });
});

describe("archiveOf", () => {
  it("newest archivedAt wins also with different timestamp formats (millis vs none)", () => {
    const a = archive("2026", [], "2026-12-11T20:00:00Z");
    const b = archive("2026", [], "2026-12-11T20:00:00.500Z");
    expect(archiveOf([a, b], "g", 2026)).toBe(b);
    expect(archiveOf([b, a], "g", 2026)).toBe(b);
  });
  it("newest archivedAt wins across UTC offsets", () => {
    const a = archive("2026", [], "2026-12-11T20:00:00Z"); // 20:00 UTC
    const b = archive("2026", [], "2026-12-11T20:30:00+02:00"); // 18:30 UTC, older
    expect(archiveOf([a, b], "g", 2026)).toBe(a);
  });
  it("empty list / other year / other garden", () => {
    expect(archiveOf([], "g", 2026)).toBeUndefined();
    expect(archiveOf([archive("2025", [])], "g", 2026)).toBeUndefined();
  });
});

describe("pause: geometry", () => {
  // Geometry of the area rule: nightshades (brassicas and peas hold the whole bed, see familyPause.test).
  it("grid bed with 25 cm cells (gridCellSizeCm 25) compares in cm", () => {
    const arch = archive("2026", [grid([cell("potato", 1, 0)])]); // 25..50 x 0..25
    expect(hit(free([]), cm(25, 0, 25, 25), "tomato", [arch], baseMap, garden, 25)).not.toBeNull();
    expect(hit(free([]), cm(0, 0, 25, 25), "tomato", [arch], baseMap, garden, 25)).toBeNull();
    // with 30 cm the same cell is 30..60, so 60..85 is clear but not with 25 cm... (50..75)
    expect(hit(free([]), cm(60, 0, 25, 25), "tomato", [arch], baseMap, garden, 30)).toBeNull();
    expect(hit(free([]), cm(50, 0, 25, 25), "tomato", [arch], baseMap, garden, 25)).toBeNull();
  });
  it("today's grid bed with 25 cm cells clips to its own size", () => {
    const today = grid([], 4, 8);
    const arch = archive("2026", [free([block("kale", 10, 0, 6, 10)], 16)]); // 100..160 cm; today's bed is 100 cm wide
    expect(hit(today, cm(90, 0, 40, 100), "cabbage", [arch], baseMap, garden, 25)).toBeNull();
  });
  it("planting rect partly outside the bed: share is measured against the whole planting", () => {
    // new 0..200 x 0..100 on a 120-wide bed; potato covers 0..120 x 0..100 (inside) = 60 % -> hit
    expect(hit(free([]), cm(0, 0, 200, 100), "tomato", [archive("2026", [free([block("potato", 0, 0, 12, 10)])])])).not.toBeNull();
    // potato only 0..12 x 0..100 (1200 cm2) of 20000 cm2 = 6 % -> no hit
    const thin = archive("2026", [free([block("potato", 0, 0, 1, 10)])]);
    expect(hit(free([]), cm(0, 0, 200, 100), "tomato", [thin])).toBeNull();
  });
  it("planting completely outside the bed: no hit, no throw", () => {
    expect(hit(free([]), cm(500, 500, 50, 50), "cabbage", [KALE_TOP("2026")])).toBeNull();
    expect(hit(free([]), cm(-100, -100, 50, 50), "cabbage", [KALE_TOP("2026")])).toBeNull();
  });
  it("zero-size rect does not warn", () => {
    expect(hit(free([]), cm(0, 0, 0, 0), "cabbage", [KALE_TOP("2026")])).toBeNull();
  });
  it("planting partly negative-offset overlaps only inside the bed", () => {
    // new -60..60 x 0..100 ; kale at 0..60 -> 50 % -> hit
    expect(hit(free([]), cm(-60, 0, 120, 100), "cabbage", [KALE_TOP("2026")])).not.toBeNull();
  });
  it("touching edges do not warn", () => {
    expect(hit(free([]), cm(0, 100, 120, 100), "tomato", [archive("2026", [free([block("potato", 0, 0, 12, 10)])])])).toBeNull();
  });
  it("rows (kind row) count like blocks, on both sides", () => {
    const arch = archive("2026", [free([block("potato", 0, 0, 2, 30, "row")])]); // 0..20 x 0..300
    expect(hit(free([]), cm(0, 0, 20, 300), "tomato", [arch])).not.toBeNull();
    expect(hit(free([]), cm(20, 0, 20, 300), "tomato", [arch])).toBeNull();
    const today = free([block("tomato", 0, 0, 2, 30, "row")]);
    expect(bedPauseHits(today, garden, [arch], baseMap, 30).size).toBe(1);
  });
  it("default span (missing spanX/spanY) is one cell", () => {
    const arch = archive("2026", [free([cell("kale", 3, 3)])]); // 30..40 x 30..40
    expect(hit(free([]), cm(30, 30, 10, 10), "cabbage", [arch])).not.toBeNull();
  });
  it("free archive 10 cm cells vs today's grid bed 30 cm cells", () => {
    const today = grid([], 4, 8);
    const arch = archive("2026", [free([block("potato", 0, 0, 3, 3)])]); // 0..30 x 0..30
    expect(hit(today, plantingRectCm(cell("tomato", 0, 0), today, 30), "tomato", [arch])).not.toBeNull();
    expect(hit(today, plantingRectCm(cell("tomato", 1, 0), today, 30), "tomato", [arch])).toBeNull();
  });
  it("multiple families on one spot: only the matching family hits", () => {
    const arch = archive("2026", [free([block("potato", 0, 0, 12, 10), block("kale", 0, 0, 12, 10)])]);
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [arch])).toMatchObject({ family: "brassicaceae", plantIds: ["kale"] });
    expect(hit(free([]), cm(0, 0, 120, 100), "tomato", [arch])).toMatchObject({ family: "solanaceae", plantIds: ["potato"] });
    expect(hit(free([]), cm(0, 0, 120, 100), "carrot", [arch])).toBeNull();
  });
  it("two same-family plantings on separate parts add up to the share (5 % + 5 % = 10 %)", () => {
    const arch = archive("2026", [free([block("kale", 0, 0, 6, 1), block("broccoli", 6, 0, 6, 1)])]);
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [arch])).not.toBeNull();
  });
  it("hit lists every plant of that year on the spot", () => {
    const arch = archive("2026", [free([block("kale", 0, 0, 6, 10), block("broccoli", 6, 0, 6, 10)])]);
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [arch])?.plantIds.sort()).toEqual(["broccoli", "kale"]);
  });
});

describe("pause: plant data overrides and perennials", () => {
  it("custom plant with family brassicaceae gets N=4 and matches archived kale", () => {
    const map = withPlants({ id: "custom-x", family: "brassicaceae" });
    expect(hit(free([]), cm(0, 0, 120, 100), "custom-x", [KALE_TOP("2024")], map)).toMatchObject({ until: 2028 });
  });
  it("catalog plant edited to another family: archived side uses today's data", () => {
    const map = withPlants({ id: "kale", family: "solanaceae" });
    expect(hit(free([]), cm(0, 0, 120, 100), "tomato", [KALE_TOP("2026")], map)).toMatchObject({ family: "solanaceae", plantIds: ["kale"] });
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [KALE_TOP("2026")], map)).toBeNull();
  });
  it("custom family 'poaceae' has no pause", () => {
    const map = withPlants({ id: "custom-grain", family: "poaceae" });
    expect(hit(free([]), cm(0, 0, 120, 100), "custom-grain", [archive("2026", [free([block("custom-grain", 0, 0, 12, 10)])])], map)).toBeNull();
  });
  it("a perennial new planting never warns", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "rhubarb", [archive("2026", [free([block("rhubarb", 0, 0, 12, 10)])])])).toBeNull();
    const map = withPlants({ id: "custom-shrub", family: "solanaceae", harvestDaysMax: 400 });
    expect(hit(free([]), cm(0, 0, 120, 100), "custom-shrub", [archive("2026", [free([block("potato", 0, 0, 12, 10)])])], map)).toBeNull();
  });
  it("a custom perennial (harvestDaysMax >= 365) in the archive does not block", () => {
    const map = withPlants({ id: "custom-shrub", family: "solanaceae", harvestDaysMax: 400 });
    expect(hit(free([]), cm(0, 0, 120, 100), "tomato", [archive("2026", [free([block("custom-shrub", 0, 0, 12, 10)])])], map)).toBeNull();
  });
  it("a deleted archived plant (not in the plant map) of unknown family does not block unrelated families", () => {
    expect(hit(free([]), cm(0, 0, 120, 100), "cabbage", [archive("2026", [free([block("custom-gone", 0, 0, 12, 10)])])])).toBeNull();
  });
});

describe("bedPauseHits", () => {
  it("returns hits keyed by the very planting objects", () => {
    const a = block("tomato", 0, 0, 12, 10);
    const b = block("tomato", 0, 20, 12, 10);
    const hits = bedPauseHits(free([a, b]), garden, [archive("2026", [free([block("potato", 0, 0, 12, 10)])])], baseMap, 30);
    expect([...hits.keys()]).toEqual([a]);
  });
  it("a planting with no pause (corn) is never in the map", () => {
    const c = block("corn", 0, 0, 12, 10);
    expect(bedPauseHits(free([c]), garden, [archive("2026", [free([block("corn", 0, 0, 12, 10)])])], baseMap, 30).size).toBe(0);
  });
  it("a fully outside planting is not in the map", () => {
    const out = block("cabbage", 20, 40, 2, 2);
    expect(bedPauseHits(free([out]), garden, [KALE_TOP("2026")], baseMap, 30).size).toBe(0);
  });
});

describe("adviseThisYear", () => {
  const potatoes = (n = 5) => archive("2026", [grid(Array.from({ length: n }, (_, i) => cell("potato", i % 4, Math.floor(i / 4))))]);

  it("season strings: blanks ok, decimals and garbage fall back without previous year", () => {
    expect(advise(grid([]), [potatoes()], { id: "g", season: " 2027 " }).state).toBe("advice");
    for (const season of ["2027.5", "abc", "  "]) {
      const a = advise(grid([]), [potatoes()], { id: "g", season });
      expect(a.state).toBe("noArchive");
      expect(a.recommended).toBeNull();
    }
  });
  it("archives of another garden are ignored", () => {
    const other = archive("2026", [grid([cell("potato", 0, 0)])], "2027-01-02T10:00:00Z", "other");
    expect(advise(grid([]), [other]).state).toBe("noArchive");
  });
  it("empty archive list", () => {
    expect(advise(grid([]), []).state).toBe("noArchive");
  });
  it("archive of last year without cells for the bed: free choice, not a crash", () => {
    expect(advise(grid([]), [archive("2026", [grid([])])]).state).toBe("free");
  });
  it("heavy -> medium -> light -> improver -> heavy", () => {
    const rec = (id: string) => advise(grid([]), [archive("2026", [grid([cell(id, 0, 0)])])]).recommended;
    expect(rec("potato")).toBe("medium");
    expect(rec("carrot")).toBe("light");
    expect(rec("radish")).toBe("improver"); // radish is a light feeder per the values table
    expect(rec("bean")).toBe("heavy");
  });
  it("own feeder overrides the family (cabbage = light in plant data)", () => {
    const map = withPlants({ id: "cabbage", feeder: "light" });
    const a = advise(grid([]), [archive("2026", [grid([cell("cabbage", 0, 0)])])], garden, map);
    expect(a.previous[0][0]).toBe("light");
    expect(a.recommended).toBe("improver");
  });
  it("custom plant with feeder none does not count; with feeder heavy it does", () => {
    const map = withPlants({ id: "custom-a", family: "solanaceae", feeder: "none" }, { id: "custom-b", family: "other", feeder: "heavy" });
    expect(advise(grid([]), [archive("2026", [grid([cell("custom-a", 0, 0)])])], garden, map).state).toBe("free");
    expect(advise(grid([]), [archive("2026", [grid([cell("custom-b", 0, 0)])])], garden, map).recommended).toBe("medium");
  });
  it("family without group and no feeder (lamiaceae custom) counts nowhere", () => {
    const map = withPlants({ id: "custom-mint", family: "lamiaceae", harvestDaysMax: 90 });
    expect(advise(grid([cell("custom-mint", 0, 0)]), [archive("2026", [grid([cell("custom-mint", 0, 0)])])], garden, map).state).toBe("free");
  });
  it("planned perennials do not count as planned", () => {
    const a = advise(grid([cell("rhubarb", 0, 0)]), [potatoes()]);
    expect(a.planned).toBeNull();
    expect(a.matches).toBeNull();
  });
  it("exactly 50 % perennial last year is a permanent bed (>= 50 %)", () => {
    const a = advise(grid([]), [archive("2026", [grid([cell("rhubarb", 0, 0), cell("potato", 1, 0)])])]);
    expect(a.state).toBe("perennial");
    expect(a.recommended).toBeNull();
  });
  it("just under 50 % perennial: advice", () => {
    const a = advise(grid([]), [archive("2026", [grid([cell("rhubarb", 0, 0), cell("potato", 1, 0), cell("potato", 2, 0)])])]);
    expect(a.state).toBe("advice");
  });
  it("perennial share is judged on last year only, not on today's perennials", () => {
    const a = advise(grid([cell("rhubarb", 0, 0), cell("rhubarb", 1, 0)]), [potatoes()]);
    expect(a.state).toBe("advice");
  });
  it("only perennials last year: permanent", () => {
    expect(advise(grid([]), [archive("2026", [grid([cell("rhubarb", 0, 0)])])]).state).toBe("perennial");
  });
  it("free bed: weight by area, not by count (one big light block beats two small heavy ones)", () => {
    const prev = archive("2026", [free([block("onion", 0, 0, 10, 10), block("potato", 0, 20, 1, 1), block("potato", 2, 20, 1, 1)])]);
    const a = advise(free([]), [prev]);
    expect(a.previous[0][0]).toBe("medium"); // onion = medium per the values table
  });
  it("free archive with 25 cm cells: area uses the bed's own cell size", () => {
    const prev = archive("2026", [free([block("carrot", 0, 0, 2, 2), block("potato", 3, 0, 1, 1), block("potato", 5, 0, 1, 1), block("potato", 7, 0, 1, 1)], 12, 30, "beet-7", 25)]);
    // carrot 4 cells, potatoes 3 cells -> carrot (medium) wins; recommended light
    const a = advise(free([], 12, 30, "beet-7", 25), [prev], garden, baseMap, 25);
    expect(a.recommended).toBe("light");
  });
  it("grid archive: gridCellSizeCm does not change the count weights", () => {
    const prev = archive("2026", [grid([cell("carrot", 0, 0), cell("carrot", 1, 0), cell("potato", 2, 0)])]);
    expect(advise(grid([]), [prev], garden, baseMap, 25).recommended).toBe("light");
  });
  it("planned = heaviest demand today; matches true when equal to the recommendation", () => {
    const a = advise(grid([cell("carrot", 0, 0), cell("carrot", 1, 0), cell("cabbage", 2, 0)]), [potatoes()]);
    expect(a.recommended).toBe("medium");
    expect(a.planned).toBe("medium");
    expect(a.matches).toBe(true);
  });
  it("planned only by plants without a feeder: planned null, matches null", () => {
    const a = advise(grid([cell("marigold", 0, 0)]), [potatoes()]);
    expect(a.planned).toBeNull();
    expect(a.matches).toBeNull();
  });
  it("container and windowsill beds never advise; without an archive they stay in the old display", () => {
    for (const env of ["container", "windowsill"] as const) {
      expect(advise({ ...grid([]), environmentType: env }, []).state).toBe("noArchive");
      expect(advise({ ...grid([]), environmentType: env }, [potatoes()]).state).toBe("container");
    }
  });
  it("greenhouse beds rotate like outdoor beds", () => {
    expect(advise({ ...grid([]), environmentType: "greenhouse" }, [potatoes()]).state).toBe("advice");
  });
  it("newest archive of last year wins in the advice", () => {
    const older = archive("2026", [grid([cell("potato", 0, 0)])], "2026-12-11T20:00:00Z");
    const newer = archive("2026", [grid([cell("carrot", 0, 0)])], "2026-12-12T08:00:00Z");
    expect(advise(grid([]), [older, newer]).recommended).toBe("light");
  });
  it("only the archive of last year is used, not older ones", () => {
    expect(advise(grid([]), [archive("2025", [grid([cell("potato", 0, 0)])])]).state).toBe("noArchive");
    const a = advise(grid([]), [archive("2025", [grid([cell("potato", 0, 0)])]), archive("2026", [grid([cell("carrot", 0, 0)])])]);
    expect(a.recommended).toBe("light");
  });
  it("previous families sorted by weight and exclude nothing but are reported (perennials included in families)", () => {
    const a = advise(grid([]), [archive("2026", [grid([cell("potato", 0, 0), cell("tomato", 1, 0), cell("carrot", 2, 0)])])]);
    expect(a.previousFamilies[0][0]).toBe("solanaceae");
  });
  it("previous feeders exclude perennials and companion flowers", () => {
    const a = advise(grid([]), [archive("2026", [grid([cell("potato", 0, 0), cell("rhubarb", 1, 0), cell("marigold", 2, 0)])])]);
    expect(a.previous.map((p) => p[0])).toEqual(["heavy"]);
  });
  it("a bed archived with no feeders but not only perennials: free", () => {
    expect(advise(grid([]), [archive("2026", [grid([cell("marigold", 0, 0), cell("marigold", 1, 0)])])]).state).toBe("free");
  });
  it("the sequence in the archive: two crops on the same ground, long stander wins", () => {
    const spinach = { ...block("spinach", 0, 0, 4, 4), plantedDate: "2026-03-01", clearedDate: "2026-05-15" };
    const tomato = { ...block("tomato", 0, 0, 4, 4), plantedDate: "2026-05-20", clearedDate: "2026-10-15" };
    expect(advise(free([]), [archive("2026", [free([spinach, tomato], 10, 10)])]).previous[0][0]).toBe("heavy");
  });
});

describe("catalogue values from fruchtfolge-werte.md", () => {
  const rec = (id: string) => advise(grid([]), [archive("2026", [grid([cell(id, 0, 0)])])]).previous[0]?.[0] ?? null;
  const table: Record<string, string | null> = {
    corn: "heavy", cabbage: "heavy", broccoli: "heavy", kale: "heavy", leek: "heavy", celery: "heavy", sunflower: "heavy",
    kohlrabi: "medium", carrot: "medium", beetroot: "medium", chard: "medium", spinach: "medium", lettuce: "medium", onion: "medium", garlic: "medium", basil: "medium",
    radish: "light", arugula: "light", garden_cress: "light", parsley: "light", dill: "light", lambs_lettuce: "light",
    bean: "improver", pea: "improver",
    marigold: null, calendula: null, cornflower: null, chamomile: null, borage: null, california_poppy: null,
  };
  for (const [id, want] of Object.entries(table)) {
    it(`${id} -> ${want}`, () => {
      if (!baseMap.has(id)) return;
      expect(rec(id)).toBe(want);
    });
  }
});

describe("plantingRectCm", () => {
  it("free 10 cm, grid default, grid with custom size", () => {
    expect(plantingRectCm(block("x", 1, 2, 3, 4), free([]), 30)).toEqual({ x: 10, y: 20, w: 30, h: 40 });
    expect(plantingRectCm(cell("x", 1, 2), grid([]), 25)).toEqual({ x: 25, y: 50, w: 25, h: 25 });
  });
});

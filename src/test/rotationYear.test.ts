import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, SeasonArchive } from "@/types/garden";
import { adviseThisYear, archiveOf } from "@/lib/rotationYear";
import { classifyBed } from "@/lib/cropRotation";

const plantMap = new Map((plantsData as Plant[]).map((p) => [p.id, p]));
const NOW = new Date(2027, 0, 10);
const FROST = "2026-05-18";

function gridBed(cells: Array<[string, number]>, id = "beet-7"): Bed {
  const out: CellPlanting[] = [];
  let x = 0;
  for (const [plantId, n] of cells) for (let i = 0; i < n; i++) out.push({ cellX: x++, cellY: 0, plantId } as CellPlanting);
  return { id, name: "Beet 7", x: 0, y: 0, width: 30, height: 1, cells: out, environmentType: "outdoor_bed" };
}
function archive(season: string, beds: Bed[], archivedAt = `${Number(season) + 1}-01-02T10:00:00Z`): SeasonArchive {
  return { season, gardenId: "g", gardenName: "Garten", beds, archivedAt };
}
const garden = { id: "g", season: "2027" };
const advise = (bed: Bed, archives: SeasonArchive[], g = garden) => adviseThisYear(bed, g, archives, plantMap, 30, FROST, NOW);

describe("archiveOf", () => {
  it("picks the newest archive of the year when there are two (restored backups)", () => {
    const older = archive("2026", [gridBed([["onion", 3]])], "2026-12-11T20:00:00Z");
    const newer = archive("2026", [gridBed([["potato", 3]])], "2026-12-12T08:00:00Z");
    expect(archiveOf([newer, older], "g", 2026)).toBe(newer);
    expect(archiveOf([older, newer], "g", 2026)).toBe(newer);
    expect(archiveOf([older], "other", 2026)).toBeUndefined();
  });
});

describe("adviseThisYear", () => {
  it("potatoes last year: medium feeders this year, nothing planned yet", () => {
    const a = advise(gridBed([]), [archive("2026", [gridBed([["potato", 5]])])]);
    expect(a.state).toBe("advice");
    expect(a.year).toBe(2027);
    expect(a.previousYear).toBe(2026);
    expect(a.previous[0][0]).toBe("heavy");
    expect(a.recommended).toBe("medium");
    expect(a.planned).toBeNull();
    expect(a.matches).toBeNull();
  });

  it("cabbage planned after potatoes does not match", () => {
    const a = advise(gridBed([["cabbage", 4]]), [archive("2026", [gridBed([["potato", 5]])])]);
    expect(a.planned).toBe("heavy");
    expect(a.matches).toBe(false);
  });

  it("carrots planned after potatoes match", () => {
    expect(advise(gridBed([["carrot", 4]]), [archive("2026", [gridBed([["potato", 5]])])]).matches).toBe(true);
  });

  it("a lower demand than last year fits, the same or a higher one does not", () => {
    const fits = (before: string, now: string) => advise(gridBed([[now, 4]]), [archive("2026", [gridBed([[before, 5]])])]).matches;
    // heavy potato, medium carrot, light radish, improver pea
    const all = ["potato", "carrot", "radish", "pea"];
    expect(all.map((now) => fits("potato", now))).toEqual([false, true, true, true]);
    expect(all.map((now) => fits("carrot", now))).toEqual([false, false, true, true]);
    expect(all.map((now) => fits("radish", now))).toEqual([false, false, false, true]);
    // The soil is rested: anything goes, also what improves it again.
    expect(all.map((now) => fits("pea", now))).toEqual([true, true, true, true]);
  });

  it("what still stands from last season is not this year's crop, what was planted in autumn for it is", () => {
    const planned = (cells: CellPlanting[]) => advise({ ...gridBed([]), cells }, [archive("2026", [gridBed([["potato", 5]])])]).planned;
    const at = (plantId: string, cellX: number, plantedDate?: string) => ({ cellX, cellY: 0, plantId, plantedDate }) as CellPlanting;
    expect(planned([at("kale", 0, "2026-05-30")])).toBeNull();
    expect(planned([at("kale", 0, "2026-05-30"), at("kale", 1, "2026-05-30"), at("carrot", 2)])).toBe("medium");
    expect(planned([at("garlic", 0, "2026-10-15")])).toBe("medium");
    expect(planned([at("kale", 0, "2027-05-30")])).toBe("heavy");
  });

  it("only marigolds last year: free choice", () => {
    expect(advise(gridBed([]), [archive("2026", [gridBed([["marigold", 3]])])]).state).toBe("free");
  });

  it("an empty bed is not a permanent bed", () => {
    expect(classifyBed(gridBed([]), plantMap, 30).fixed).toBeNull();
  });

  it("rhubarb with more potatoes: advice from the potatoes", () => {
    const a = advise(gridBed([["rhubarb", 8]]), [archive("2026", [gridBed([["rhubarb", 8], ["potato", 10]])])]);
    expect(a.state).toBe("advice");
    expect(a.recommended).toBe("medium");
  });

  it("mostly rhubarb: permanent bed", () => {
    expect(advise(gridBed([["rhubarb", 8]]), [archive("2026", [gridBed([["rhubarb", 8], ["potato", 2]])])]).state).toBe("perennial");
  });

  it("no archive of last year", () => {
    expect(advise(gridBed([["potato", 2]]), [archive("2025", [gridBed([["potato", 5]])])]).state).toBe("noArchive");
  });

  it("bed missing in last year's archive", () => {
    expect(advise(gridBed([], "beet-9"), [archive("2026", [gridBed([["potato", 5]])])]).state).toBe("notInArchive");
  });

  it("an empty or broken season gives no previous year and no NaN", () => {
    for (const season of ["", "abc"]) {
      const a = advise(gridBed([]), [archive("2026", [gridBed([["potato", 5]])])], { id: "g", season });
      expect(a.state).toBe("noArchive");
      expect(Number.isNaN(a.year)).toBe(false);
      expect(Number.isNaN(a.previousYear)).toBe(false);
    }
  });

  it("pots do not rotate", () => {
    const pot = { ...gridBed([]), environmentType: "container" as const };
    expect(advise(pot, [archive("2026", [gridBed([["potato", 5]])])]).state).toBe("container");
  });

  it("a crop sequence in the archive weighs by standing time in the archived year", () => {
    const free = (cells: CellPlanting[]): Bed => ({ id: "beet-7", name: "Beet 7", x: 0, y: 0, width: 10, height: 10, layout: "free", cellSizeCm: 10, cells, environmentType: "outdoor_bed" });
    const spinach = { cellX: 0, cellY: 0, spanX: 4, spanY: 4, kind: "single", plantId: "spinach", plantedDate: "2026-03-01", clearedDate: "2026-05-15" } as CellPlanting;
    const tomato = { cellX: 0, cellY: 0, spanX: 4, spanY: 4, kind: "single", plantId: "tomato", plantedDate: "2026-05-20", clearedDate: "2026-10-15" } as CellPlanting;
    const a = advise(free([]), [archive("2026", [free([spinach, tomato])])]);
    expect(a.previous[0][0]).toBe("heavy");
    expect(a.recommended).toBe("medium");
  });
});

describe("review fixes", () => {
  const free = (cells: CellPlanting[]): Bed => ({ id: "beet-7", name: "Beet 7", x: 0, y: 0, width: 12, height: 12, layout: "free", cellSizeCm: 10, cells, environmentType: "outdoor_bed" });

  it("standing time of last year's sequence counts in last year's garden season, also when planning in spring", () => {
    // Lettuce 01.03.–30.06.2026 (43 days in the season 18.05.–15.10.), then tomato from 01.07. until the frost (106 days):
    // the tomato is the main crop.
    const lettuce = { cellX: 0, cellY: 0, spanX: 4, spanY: 4, kind: "single", plantId: "lettuce", plantedDate: "2026-03-01", clearedDate: "2026-06-30" } as CellPlanting;
    const tomato = { cellX: 0, cellY: 0, spanX: 4, spanY: 4, kind: "single", plantId: "tomato", plantedDate: "2026-07-01" } as CellPlanting;
    const a = adviseThisYear(free([]), garden, [archive("2026", [free([lettuce, tomato])])], plantMap, 30, FROST, new Date(2027, 2, 1));
    expect(a.previous[0][0]).toBe("heavy");
  });

  it("garlic planted in autumn is this year's crop only: no warning against itself", () => {
    const at = (plantId: string, y: number, over: Partial<CellPlanting>) => ({ cellX: 0, cellY: y, spanX: 12, spanY: 6, kind: "single", plantId, ...over }) as CellPlanting;
    const garlic = at("garlic", 0, { plantedDate: "2026-10-10" });
    const alone = advise(free([garlic]), [archive("2026", [free([garlic])])]);
    expect(alone.previous).toEqual([]);
    expect(alone.matches).toBeNull();
    // After potatoes: judged against the potatoes, also with its date corrected since.
    const potato = at("potato", 0, { plantedDate: "2026-04-10", clearedDate: "2026-08-20" });
    const a = advise(free([{ ...garlic, plantedDate: "2026-10-20" }]), [archive("2026", [free([potato, garlic])])]);
    expect(a.previous.map(([f]) => f)).toEqual(["heavy"]);
    expect(a.matches).toBe(true);
    // Lettuce of the autumn that is gone was last year's crop.
    const lettuce = at("lettuce", 0, { plantedDate: "2026-09-05" });
    expect(advise(free([]), [archive("2026", [free([lettuce])])]).previous).toHaveLength(1);
  });

  it("a pot bed without any archive stays in the old display", () => {
    const pot = { ...gridBed([]), environmentType: "container" } as Bed;
    expect(advise(pot, []).state).toBe("noArchive");
    expect(advise(pot, [archive("2026", [gridBed([["potato", 2]])])]).state).toBe("container");
  });

  it("a garden without a season does not throw", () => {
    expect(advise(gridBed([]), [], { id: "g" } as unknown as typeof garden).state).toBe("noArchive");
  });
});

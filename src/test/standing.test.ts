import { describe, expect, it } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { firstHarvestYearOf, fixedInBed, standingExpired, standingOf, standingYear, staysOverWinter } from "@/lib/standing";

const catalog = new Map((plantsData as Plant[]).map((p) => [p.id, p]));
const cat = (id: string) => catalog.get(id)!;
const custom = (over: Partial<Plant>): Plant => ({ ...cat("tomato"), id: "custom-x", ...over });

describe("standing time", () => {
  it("reads the catalogue values", () => {
    expect([standingOf(cat("rhubarb")), firstHarvestYearOf(cat("rhubarb"))]).toEqual(["permanent", 2]);
    expect([standingOf(cat("asparagus")), firstHarvestYearOf(cat("asparagus"))]).toEqual(["permanent", 3]);
    expect([standingOf(cat("strawberry")), firstHarvestYearOf(cat("strawberry"))]).toEqual([3, 2]);
    expect([standingOf(cat("palm_kale")), firstHarvestYearOf(cat("palm_kale"))]).toEqual([2, 1]);
    expect(standingOf(cat("kale"))).toBe(1);
    expect(standingOf(cat("tomato"))).toBe(1);
    expect(standingOf(cat("thyme"))).toBe(4);
    expect(standingOf(cat("nettle"))).toBe("permanent");
  });

  it("a catalogue adjustment without the field follows the catalogue (store maps hold raw custom plants)", () => {
    const { standingYears: _s, firstHarvestYear: _f, ...bare } = cat("rhubarb");
    expect(standingOf({ ...bare, harvestDaysMax: 90 })).toBe("permanent");
    expect(firstHarvestYearOf(bare as Plant)).toBe(2);
  });

  it("own plants without the field: 365 days or more is a permanent crop, else annual", () => {
    expect(standingOf(custom({ harvestDaysMax: 400 }))).toBe("permanent");
    expect(standingOf(custom({ harvestDaysMax: 400, standingYears: 1 }))).toBe(1);
    expect(standingOf(custom({ harvestDaysMax: 90 }))).toBe(1);
    expect(standingOf(undefined)).toBe(1);
  });

  it("invalid values count as missing", () => {
    for (const bad of [0, 25, 2.5, "x"] as unknown as number[]) expect(standingOf(custom({ standingYears: bad }))).toBe(1);
    expect(firstHarvestYearOf(custom({ firstHarvestYear: 9 }))).toBe(1);
  });

  it("two thresholds: over winter from 2 years, fixed in the bed from 3", () => {
    expect([staysOverWinter(cat("palm_kale")), fixedInBed(cat("palm_kale"))]).toEqual([true, false]);
    expect([staysOverWinter(cat("strawberry")), fixedInBed(cat("strawberry"))]).toEqual([true, true]);
    expect([staysOverWinter(cat("rhubarb")), fixedInBed(cat("rhubarb"))]).toEqual([true, true]);
    expect([staysOverWinter(cat("kale")), fixedInBed(cat("kale"))]).toEqual([false, false]);
  });

  it("counts standing years and flags an expired standing time", () => {
    expect(standingYear("2025-06-01", 2027)).toBe(3);
    expect(standingYear("2025-06-01", 2025)).toBe(1);
    expect(standingYear(undefined, 2027)).toBeNull();
    expect(standingExpired("2025-06-01", cat("strawberry"), 2027)).toBe(false);
    expect(standingExpired("2025-06-01", cat("strawberry"), 2028)).toBe(true);
    expect(standingExpired("2015-10-01", cat("rhubarb"), 2028)).toBe(false);
    expect(standingExpired(undefined, cat("strawberry"), 2040)).toBe(false);
    expect(standingExpired("2020-05-01", cat("tomato"), 2027)).toBe(false);
  });
});

describe("standing time: harvest and how long a planting stands", async () => {
  const { getHarvestReady, plantedHarvestWindow } = await import("@/lib/season");
  const { standing } = await import("@/lib/sequence");
  const season = { lastFrostDate: "2026-05-18", now: new Date(2026, 5, 15), protectionWeeks: 0 };
  const plantMap = new Map(catalog);
  const garden = (cells: { plantId: string; plantedDate: string }[]) => [{
    id: "g", name: "G", season: "2026", createdAt: "", updatedAt: "",
    beds: [{ id: "b", name: "B", x: 0, y: 0, width: 4, height: 1, environmentType: "outdoor_bed" as const, cells: cells.map((c, i) => ({ ...c, cellX: i, cellY: 0 })) }],
  }];

  it("no harvest window from the planting date before the first harvest year", () => {
    expect(plantedHarvestWindow(cat("strawberry"), ["2026-04-01"], season)).toBeNull();
    expect(plantedHarvestWindow({ ...cat("rhubarb"), harvestDaysMin: 60, harvestDaysMax: 90 }, ["2026-04-01"], season)).toBeNull();
    expect(plantedHarvestWindow(cat("palm_kale"), ["2026-05-30"], season)).not.toBeNull();
  });

  it("'ready to harvest' leaves out a strawberry in its planting year, lists palm kale", () => {
    expect(getHarvestReady(garden([{ plantId: "strawberry", plantedDate: "2026-04-01" }]), plantMap, new Date(2026, 5, 15), "2026-05-18")).toEqual([]);
    const kale = getHarvestReady(garden([{ plantId: "palm_kale", plantedDate: "2026-05-30" }]), plantMap, new Date(2026, 8, 1), "2026-05-18");
    expect(kale.map((h) => h.plantId)).toEqual(["palm_kale"]);
  });

  it("from its first harvest year on, a strawberry is ready in the season window of the year", () => {
    const g = garden([{ plantId: "strawberry", plantedDate: "2025-04-01" }]);
    expect(getHarvestReady(g, plantMap, new Date(2026, 6, 15), "2026-05-18").map((h) => h.plantId)).toEqual(["strawberry"]);
    expect(getHarvestReady(g, plantMap, new Date(2026, 2, 15), "2026-05-18")).toEqual([]);
  });

  it("stands until the end of its last standing year; permanent crops have no end; a clearing date wins", () => {
    const at = (plantId: string, plantedDate: string, clearedDate?: string) =>
      standing({ cellX: 0, cellY: 0, plantId, plantedDate, clearedDate }, cat(plantId), season).end;
    expect(at("strawberry", "2025-06-01")).toEqual(new Date(2027, 11, 31));
    expect(at("palm_kale", "2026-05-30")).toEqual(new Date(2027, 11, 31));
    expect(at("rhubarb", "2025-10-03")).toBeNull();
    expect(at("strawberry", "2025-06-01", "2026-08-01")).toEqual(new Date(2026, 7, 1));
  });
});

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

import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { CellPlanting } from "@/types/garden";
import {
  MAX_PER_STATION,
  MULTISOW_FALLBACK,
  clumpAdjusted,
  clumpOffered,
  clumpUpdates,
  isClump,
  multisowPreset,
  sowsInStations,
} from "@/lib/multisow";

const plants = plantsData as Plant[];

describe("multisow preset", () => {
  it("without values: 2 per station, 30 × 30 cm", () => {
    expect(MULTISOW_FALLBACK).toEqual({ perStation: 2, inRowCm: 30, betweenRowsCm: 30 });
    expect(multisowPreset({})).toEqual({ perStation: 2, inRowCm: 30, betweenRowsCm: 30 });
  });

  it("takes the plant's values (catalogue pea 2, 15 × 75 cm)", () => {
    const pea = plants.find((p) => p.id === "pea")!;
    expect(multisowPreset(pea)).toEqual({ perStation: 2, inRowCm: 15, betweenRowsCm: 75 });
  });

  it("keeps plants per station between 2 and 20", () => {
    expect(MAX_PER_STATION).toBe(20);
    expect(multisowPreset({ multisowPerStation: 1 }).perStation).toBe(2);
    expect(multisowPreset({ multisowPerStation: 50 }).perStation).toBe(20);
  });

  it("the switch is off unless set", () => {
    expect(sowsInStations({})).toBe(false);
    expect(sowsInStations({ multisow: false })).toBe(false);
    expect(sowsInStations({ multisow: true })).toBe(true);
  });
});

describe("clump helpers", () => {
  const bed = { multisow: true, multisowPerStation: 5, multisowInRowCm: 30, multisowBetweenRowsCm: 30 };

  it("isClump: more than one plant per station", () => {
    expect(isClump({})).toBe(false);
    expect(isClump({ perStation: 1 })).toBe(false);
    expect(isClump({ perStation: 2 })).toBe(true);
  });

  it("clumpOffered: switch on, or the planting is already a clump", () => {
    expect(clumpOffered({ multisow: true }, {})).toBe(true);
    expect(clumpOffered({ multisow: false }, { perStation: 5 })).toBe(true);
    expect(clumpOffered({ multisow: false }, {})).toBe(false);
    expect(clumpOffered({}, { perStation: 1 })).toBe(false);
  });

  it("clumpUpdates: free bed sets or clears all three values", () => {
    expect(clumpUpdates(bed, true, true)).toEqual({ perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 });
    const off = clumpUpdates(bed, false, true);
    expect(off).toEqual({ perStation: undefined, stationSpacingCm: undefined, stationRowSpacingCm: undefined });
    expect(Object.keys(off).sort()).toEqual(["perStation", "stationRowSpacingCm", "stationSpacingCm"]);
  });

  it("clumpUpdates: grid bed only touches perStation", () => {
    expect(clumpUpdates(bed, true, false)).toEqual({ perStation: 5 });
    const off = clumpUpdates(bed, false, false);
    expect(off).toEqual({ perStation: undefined });
    expect(Object.keys(off)).toEqual(["perStation"]);
  });

  it("clumpAdjusted: differs from the plant's preset", () => {
    const same: CellPlanting = { plantId: "x", cellX: 0, cellY: 0, perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 };
    expect(clumpAdjusted(same, bed, true)).toBe(false);
    expect(clumpAdjusted({ ...same, stationSpacingCm: 25 }, bed, true)).toBe(true);
    expect(clumpAdjusted({ ...same, stationSpacingCm: 25 }, bed, false)).toBe(false);
    expect(clumpAdjusted({ ...same, perStation: 4 }, bed, true)).toBe(true);
    expect(clumpAdjusted({ ...same, perStation: 4 }, bed, false)).toBe(true);
  });

  it("clumpAdjusted: missing spacings count as the shown default 30", () => {
    const old: CellPlanting = { plantId: "x", cellX: 0, cellY: 0, perStation: 5 };
    expect(clumpAdjusted(old, bed, true)).toBe(false);
    expect(clumpAdjusted(old, { ...bed, multisowInRowCm: 25 }, true)).toBe(true);
    const row: CellPlanting = { ...old, stationSpacingCm: 30, stationRowSpacingCm: 25 };
    expect(clumpAdjusted(row, bed, true)).toBe(true);
    expect(clumpAdjusted(row, bed, false)).toBe(false);
  });
});

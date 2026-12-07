import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { MAX_PER_STATION, MULTISOW_FALLBACK, multisowPreset, sowsInStations } from "@/lib/multisow";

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

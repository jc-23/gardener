import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed } from "@/types/garden";
import { newPlanting, plantCount, plantingBase, previewPlace } from "@/lib/blocks";

const catalogue = plantsData as unknown as Plant[];
const onion = catalogue.find((p) => p.id === "onion")!;
const onionStations: Plant = { ...onion, multisow: true };

const free: Bed = {
  id: "b", name: "b", x: 0, y: 0, width: 12, height: 20, cells: [], layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed",
};
const grid: Bed = { id: "g", name: "g", x: 0, y: 0, width: 4, height: 4, cells: [], environmentType: "outdoor_bed" };

describe("placing a plant sown in stations", () => {
  it("plantingBase: the station preset with the switch on, nothing with it off", () => {
    expect(plantingBase(onionStations)).toEqual({ perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 });
    expect(plantingBase(onion)).toEqual({});
  });

  it("free bed, switch on: a single station of 5, 30 × 30 cm; the preview is the same planting", () => {
    const base = { cellX: 0, cellY: 0, plantId: "onion" };
    const made = newPlanting(free, { x: 5, y: 5 }, base, onionStations);
    expect(made).toMatchObject({ kind: "single", perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30, spanX: 3, spanY: 3 });
    expect(previewPlace(free, { x: 5, y: 5 }, base, onionStations)).toEqual({ planting: made, fits: true, tight: false });
  });

  it("free bed, switch off: a single plant 10 × 30 cm without stations", () => {
    const made = newPlanting(free, { x: 5, y: 5 }, { cellX: 0, cellY: 0, plantId: "onion" }, onion);
    expect(made).toMatchObject({ kind: "single", spanX: 1, spanY: 3 });
    expect(made).not.toHaveProperty("perStation");
  });

  it("a planting that already says how many per station keeps it", () => {
    const made = newPlanting(free, { x: 5, y: 5 }, { cellX: 0, cellY: 0, plantId: "onion", perStation: 3 }, onionStations);
    expect(made?.perStation).toBe(3);
  });

  it("a grid cell counts the plants of its station", () => {
    expect(plantCount({ cellX: 0, cellY: 0, plantId: "bean", perStation: 5 }, onion, grid, 30)).toBe(5);
    expect(plantCount({ cellX: 0, cellY: 0, plantId: "bean" }, onion, grid, 30)).toBe(1);
  });
});

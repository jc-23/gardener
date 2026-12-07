import { describe, it, expect } from "vitest";
import { bedForecastKg, bedPlantAreas, getForecastYield } from "@/lib/metrics";
import { classifyBed } from "@/lib/cropRotation";
import { bedPlantTotal, occupiedCellCount } from "@/lib/blocks";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, Garden } from "@/types/garden";

const plantMap = new Map((plantsData as unknown as Plant[]).map((p) => [p.id, p]));
const plants = [...plantMap.values()];

// Grid bed, 30 cm cells: tomato 50 x 70 cm = 0.35 m² per cell.
const gridBed: Bed = {
  id: "grid", name: "Grid", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed",
  cells: [0, 1, 2].map((x) => ({ cellX: x, cellY: 0, plantId: "tomato" })),
};
// Same cells in a bed too small for them: scaled down to the usable 0.36 m².
const denseGridBed: Bed = { ...gridBed, id: "dense", width: 2, height: 2, cells: [0, 1, 2].map((i) => ({ cellX: i % 2, cellY: Math.floor(i / 2), plantId: "tomato" })) };

// Free bed 250 x 120 cm in 10 cm cells: onion row 30 x 100 lengthways (10 plants), cabbage single 60 x 60.
const freeBed: Bed = {
  id: "free", name: "Free", x: 0, y: 0, width: 25, height: 12, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
  cells: [
    { cellX: 0, cellY: 0, plantId: "onion", kind: "row", spanX: 3, spanY: 10, rowDir: "length" },
    { cellX: 5, cellY: 0, plantId: "cabbage", kind: "single", spanX: 6, spanY: 6, rowDir: "length" },
  ],
};

const garden = (beds: Bed[]): Garden => ({ id: "g", name: "G", season: "2026", createdAt: "", updatedAt: "", beds });

describe("bedPlantAreas", () => {
  it("keeps the grid result unchanged (regression anchor)", () => {
    const a = bedPlantAreas(gridBed, plantMap, 30);
    expect(a).toHaveLength(3);
    for (const r of a) expect(r.areaM2).toBeCloseTo(0.35, 10);
    const d = bedPlantAreas(denseGridBed, plantMap, 30);
    for (const r of d) expect(r.areaM2).toBeCloseTo(0.12, 10);
  });

  it("gives free-bed blocks their own area, unscaled", () => {
    const a = bedPlantAreas(freeBed, plantMap, 30);
    expect(a.map((r) => r.plantId)).toEqual(["onion", "cabbage"]);
    expect(a[0].areaM2).toBeCloseTo(0.3, 10);
    expect(a[1].areaM2).toBeCloseTo(0.36, 10);
  });

  it("credits only the part of a block inside the bed", () => {
    const tiny: Bed = { ...freeBed, width: 1, height: 1 };
    expect(bedPlantAreas(tiny, plantMap, 30)[0].areaM2).toBeCloseTo(0.01, 10);
  });

  it("an overhanging potato row yields 1,08 m², the part inside the bed", () => {
    // Potato 35 x 70 cm: a N-S row 60 cm wide, 200 cm long from -20 cm; the bed is 180 cm long.
    const bed: Bed = { ...freeBed, width: 12, height: 18, cells: [{ cellX: 3, cellY: -2, plantId: "potato", kind: "row", rowDir: "length", spanX: 6, spanY: 20 }] };
    expect(bedPlantAreas(bed, plantMap, 30)[0].areaM2).toBeCloseTo(1.08, 10);
    expect(bedForecastKg(bed, plantMap, 30)).toBeCloseTo(1.08 * plantMap.get("potato")!.expectedYieldKgPerM2!, 6);
  });

  it("counts a block without stations as 0 plants and 0 m²", () => {
    const small: Bed = { ...freeBed, cells: [{ cellX: 0, cellY: 0, plantId: "cabbage", kind: "row", spanX: 2, spanY: 2, rowDir: "length" }] };
    expect(bedPlantAreas(small, plantMap, 30)[0].areaM2).toBe(0);
    expect(bedPlantTotal(small, plantMap, 30)).toBe(0);
    expect(bedForecastKg(small, plantMap, 30)).toBe(0);
  });

  it("gives an unknown plant in a free bed 0 m² and 0 plants", () => {
    const unknown: Bed = { ...freeBed, cells: [{ cellX: 0, cellY: 0, plantId: "nope", kind: "row", spanX: 3, spanY: 3, rowDir: "length" }] };
    expect(bedPlantAreas(unknown, plantMap, 30)[0].areaM2).toBe(0);
    expect(bedPlantTotal(unknown, plantMap, 30)).toBe(0);
  });
});

describe("bedPlantTotal / occupiedCellCount", () => {
  it("sums plants of the blocks in a free bed", () => {
    expect(bedPlantTotal(freeBed, plantMap, 30)).toBe(11);
  });
  it("counts one plant per cell in a grid bed", () => {
    expect(bedPlantTotal(gridBed, plantMap, 30)).toBe(3);
  });
  it("counts a grid cell's station with its plants per station (like the bed list)", () => {
    const stations: Bed = { ...gridBed, cells: [...gridBed.cells.slice(0, 2), { ...gridBed.cells[2], perStation: 5 }] };
    expect(bedPlantTotal(stations, plantMap, 30)).toBe(7);
  });
  it("sums the span areas", () => {
    expect(occupiedCellCount(freeBed)).toBe(66);
    expect(occupiedCellCount(gridBed)).toBe(3);
  });
});

describe("forecast", () => {
  it("is block area x kg/m² plus the unchanged grid share", () => {
    const f = getForecastYield([garden([gridBed, freeBed])], plants, 30);
    expect(f.byPlant.tomato).toBeCloseTo(1.05 * 8 * 1000, 6);
    expect(f.byPlant.onion).toBeCloseTo(0.3 * 5 * 1000, 6);
    expect(f.byPlant.cabbage).toBeCloseTo(0.36 * 5 * 1000, 6);
    expect(bedForecastKg(freeBed, plantMap, 30)).toBeCloseTo(0.3 * 5 + 0.36 * 5, 10);
  });
});

describe("crop rotation weights", () => {
  it("weighs a planting by the part inside the bed", () => {
    // Potato row from -100 cm: 200 cm long, only 100 cm of it in the bed (0,4 m²); carrots 0,54 m².
    const bed: Bed = { ...freeBed, width: 12, height: 18, cells: [
      { cellX: 0, cellY: -10, plantId: "potato", kind: "row", rowDir: "length", spanX: 4, spanY: 20 },
      { cellX: 6, cellY: 0, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 18 },
    ] };
    const { families } = classifyBed(bed, plantMap, 30);
    expect(families[0][0]).toBe("apiaceae");
    expect(families[0][1]).toBeCloseTo(0.54, 10);
    expect(families[1][1]).toBeCloseTo(0.4, 10);
  });
});

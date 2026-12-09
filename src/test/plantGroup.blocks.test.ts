import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";
import {
  bedPlantTotal, blockSizeLimits, canRotate, clampBlockResize, newPlanting, pastedPlanting, plantCount, previewPlace,
  rectOf, rotatePlanting, stationCount, tooTight, movedPlanting,
} from "@/lib/blocks";
import { newMilpaGroup } from "@/lib/plantGroup";

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));
const corn = plantMap.get("corn")!;

const freeBed = (width: number, height: number, cells: CellPlanting[] = []): Bed => ({
  id: "f", name: "Frei", x: 0, y: 0, width, height, layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed", cells, paths: [],
});
const given = (): CellPlanting => ({ cellX: 0, cellY: 0, plantId: "corn", kind: "group", group: newMilpaGroup() });
const milpa = (over: Partial<CellPlanting> = {}): CellPlanting => ({
  ...given(), rowDir: "length", spanX: 12, spanY: 15, ...over,
});
const carrotRow = (x: number, y: number, w: number, h: number): CellPlanting => ({
  cellX: x, cellY: y, plantId: "carrot", kind: "row", rowDir: "length", spanX: w, spanY: h,
});

describe("plant group in a free bed", () => {
  it("is placed across the whole bed and 150 cm along from the tap", () => {
    const c = newPlanting(freeBed(12, 50), { x: 5, y: 10 }, given(), corn);
    expect(c && rectOf(c)).toEqual({ x: 0, y: 10, w: 12, h: 15 });
    expect(c?.kind).toBe("group");
    expect(c?.group?.members).toHaveLength(3);
    expect(c?.perStation).toBeUndefined();
  });

  it("is never placed in a bed narrower than two corn rows (RF 1)", () => {
    const bed = freeBed(10, 50);
    expect(newPlanting(bed, { x: 5, y: 10 }, given(), corn)).toBeNull();
    const p = previewPlace(bed, { x: 5, y: 10 }, given(), corn);
    expect(p.fits).toBe(false);
    expect(p.tight).toBe(false);
  });

  it("does not shrink across to dodge another planting", () => {
    expect(newPlanting(freeBed(12, 50, [carrotRow(0, 0, 2, 50)]), { x: 6, y: 10 }, given(), corn)).toBeNull();
  });

  it("fills the free width across at the tap", () => {
    const bed = freeBed(20, 50, [carrotRow(0, 0, 3, 50)]);
    const c = newPlanting(bed, { x: 10, y: 10 }, given(), corn);
    expect(c && rectOf(c)).toEqual({ x: 3, y: 10, w: 17, h: 15 });
  });

  it("is shortened along down to one squash, never below", () => {
    const bed = freeBed(12, 50, [carrotRow(0, 25, 12, 3)]);
    expect(newPlanting(bed, { x: 5, y: 12 }, given(), corn)).toBeNull();
    const c = newPlanting(bed, { x: 5, y: 10 }, given(), corn);
    expect(c && rectOf(c)).toEqual({ x: 0, y: 10, w: 12, h: 15 });
  });

  it("is never too tight", () => {
    expect(tooTight(milpa(), corn, 10)).toBeNull();
    expect(previewPlace(freeBed(12, 50), { x: 5, y: 10 }, given(), corn).tight).toBe(false);
  });

  it("may be resized from its minimum without an upper bound", () => {
    expect(blockSizeLimits(milpa(), corn, 10)).toEqual({ minW: 12, maxW: Infinity, minH: 15, maxH: Infinity });
    expect(blockSizeLimits(milpa({ rowDir: "width", spanX: 15, spanY: 12 }), corn, 10)).toEqual({ minW: 15, maxW: Infinity, minH: 12, maxH: Infinity });
    const c = milpa({ cellY: 5 });
    const bed = freeBed(12, 50, [c]);
    expect(clampBlockResize(bed, c, { x: 0, y: 5, w: 12, h: 10 }, corn)).toEqual({ x: 0, y: 5, w: 12, h: 15 });
    expect(clampBlockResize(bed, c, { x: 0, y: 5, w: 12, h: 30 }, corn)).toEqual({ x: 0, y: 5, w: 12, h: 30 });
  });

  it("turns as a whole", () => {
    const c = milpa({ cellX: 5, cellY: 5 });
    expect(canRotate(c, corn, 10)).toBe(true);
    const turned = rotatePlanting(freeBed(50, 50, [c]), c, corn);
    expect(turned && rectOf(turned)).toEqual({ x: 5, y: 5, w: 15, h: 12 });
    expect(turned?.rowDir).toBe("width");
  });

  it("is not pasted or moved into a bed too narrow for it (RF 1)", () => {
    const template = milpa({ spanY: 30 });
    expect(pastedPlanting(freeBed(10, 50), { x: 5, y: 5 }, template, corn)).toBeNull();
    const src = milpa();
    expect(movedPlanting(freeBed(12, 50, [src, carrotRow(0, 20, 12, 30)]), src, { x: 5, y: 25 }, corn).fits).toBe(false);
  });

  it("counts its corn as stations and all members as plants", () => {
    const c = milpa({ spanY: 50 });
    expect(stationCount(c, corn, 10)).toBe(24);
    const bed = freeBed(12, 50, [c]);
    expect(plantCount(c, corn, bed, 10)).toBe(99);
    expect(bedPlantTotal(bed, plantMap, 10)).toBe(99);
  });
});

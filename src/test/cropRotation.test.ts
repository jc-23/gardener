import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";
import { classifyBed } from "@/lib/cropRotation";

const plantMap = new Map((plantsData as Plant[]).map((p) => [p.id, p]));

function gridBed(cells: Array<[string, number]>): Bed {
  const out: CellPlanting[] = [];
  let x = 0;
  for (const [plantId, n] of cells) for (let i = 0; i < n; i++) out.push({ cellX: x++, cellY: 0, plantId } as CellPlanting);
  return { id: "b", name: "B", x: 0, y: 0, width: 30, height: 1, cells: out, environmentType: "outdoor_bed" };
}

describe("classifyBed by nutrient demand", () => {
  it("kale makes a bed heavy, medium follows", () => {
    const r = classifyBed(gridBed([["kale", 4], ["onion", 2]]), plantMap, 30);
    expect(r.feeders[0][0]).toBe("heavy");
    expect(r.current).toBe(0);
    expect(r.next).toBe(1);
  });

  it("leek counts as heavy, not light as its family would say", () => {
    const r = classifyBed(gridBed([["leek", 3]]), plantMap, 30);
    expect(r.feeders[0][0]).toBe("heavy");
  });

  it("rhubarb and marigold only: a permanent bed", () => {
    expect(classifyBed(gridBed([["rhubarb", 4], ["marigold", 1]]), plantMap, 30).fixed).toBe("perennial");
  });

  it("only companion flowers: no feeder, no advice", () => {
    const r = classifyBed(gridBed([["marigold", 3]]), plantMap, 30);
    expect(r.feeders).toEqual([]);
    expect(r.current).toBe(-1);
    expect(r.next).toBe(-1);
  });

  it("rhubarb does not count among the feeders", () => {
    const r = classifyBed(gridBed([["rhubarb", 8], ["potato", 10]]), plantMap, 30);
    expect(r.fixed).toBeNull();
    expect(r.feeders).toEqual([["heavy", 10]]);
  });
});

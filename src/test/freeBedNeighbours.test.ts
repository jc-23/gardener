import { describe, it, expect } from "vitest";
import { analyzeNeighbours, calculateBedScore, getCellConflicts, getPlacementHints, validatePlacement } from "@/lib/placementValidation";
import { classifyBed } from "@/lib/cropRotation";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";

const plantMap = new Map((plantsData as unknown as Plant[]).map((p) => [p.id, p]));
plantMap.set("rhubarb", { ...(plantMap.get("tomato") as Plant), id: "rhubarb", harvestDaysMax: 400, companions: [], antagonists: [] });

const block = (plantId: string, cellX: number, cellY: number, spanX: number, spanY: number): CellPlanting => ({
  cellX, cellY, plantId, spanX, spanY, rowDir: "length",
});
const freeBed = (cells: CellPlanting[], width = 25, height = 12): Bed => ({
  id: "f", name: "F", x: 0, y: 0, width, height, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells,
});

describe("analyzeNeighbours (free bed)", () => {
  it("flags antagonist blocks 20 cm apart", () => {
    const { conflicts } = analyzeNeighbours(freeBed([block("tomato", 0, 0, 3, 3), block("potato", 5, 0, 3, 3)]), plantMap);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].a).toEqual({ x: 0, y: 0, plantId: "tomato" });
    expect(conflicts[0].b).toEqual({ x: 5, y: 0, plantId: "potato" });
    expect(getCellConflicts(conflicts).get("0-0")?.partners).toEqual(["potato"]);
  });
  it("ignores antagonist blocks 40 cm apart", () => {
    const { conflicts } = analyzeNeighbours(freeBed([block("tomato", 0, 0, 3, 3), block("potato", 7, 0, 3, 3)]), plantMap);
    expect(conflicts).toHaveLength(0);
  });
  it("flags diagonal blocks 30 cm apart", () => {
    const { conflicts } = analyzeNeighbours(freeBed([block("tomato", 0, 0, 3, 3), block("potato", 6, 6, 3, 3)]), plantMap);
    expect(conflicts).toHaveLength(1);
  });
  it("counts companion pairs once", () => {
    const r = analyzeNeighbours(freeBed([block("tomato", 0, 0, 3, 3), block("basil", 4, 0, 3, 3)]), plantMap);
    expect(r.companionPairs).toBe(1);
    expect(r.conflicts).toHaveLength(0);
  });
});

describe("analyzeNeighbours with overhang (negative coordinates)", () => {
  // Potato row N-S 7 cells wide from x -1 (line at 25 cm), tomato single 5 × 7.
  const potatoRow: CellPlanting = { cellX: -1, cellY: 0, plantId: "potato", kind: "row", rowDir: "length", spanX: 7, spanY: 10 };
  it("flags an antagonist 20 cm from an overhanging row", () => {
    const tomato: CellPlanting = { cellX: 8, cellY: 0, plantId: "tomato", kind: "single", rowDir: "length", spanX: 5, spanY: 7 };
    expect(analyzeNeighbours(freeBed([potatoRow, tomato]), plantMap).conflicts).toHaveLength(1);
  });
  it("ignores it 40 cm away", () => {
    const tomato: CellPlanting = { cellX: 10, cellY: 0, plantId: "tomato", kind: "single", rowDir: "length", spanX: 5, spanY: 7 };
    expect(analyzeNeighbours(freeBed([potatoRow, tomato]), plantMap).conflicts).toHaveLength(0);
  });
});

describe("getPlacementHints (free bed): the planting newPlanting would make at the cell", () => {
  const bed = freeBed([block("basil", 0, 0, 3, 3)]);
  it("rates a free cell next to a good partner as good", () => {
    expect(getPlacementHints("tomato", bed, plantMap).get("5-0")).toBe("good");
  });
  it("rates a free cell next to an antagonist as bad", () => {
    // Rosemary single 6 × 6 at tap (6, 0): x 3–8, touching the basil.
    expect(getPlacementHints("rosemary", bed, plantMap).get("6-0")).toBe("bad");
  });
  it("judges the single centred on the cell, not a rect starting there", () => {
    // Tomato single 5 × 7 at tap (7, 1): x 5–9, 20 cm from the basil (a rect from x 7 would be 40 cm away).
    expect(getPlacementHints("tomato", bed, plantMap).get("7-1")).toBe("good");
    expect(getPlacementHints("tomato", bed, plantMap).has("9-1")).toBe(false);
  });
  it("gives no hint where newPlanting finds no room (over the basil)", () => {
    // Tap (3, 0): x 1–5 overlaps the basil.
    expect(getPlacementHints("tomato", bed, plantMap).has("3-0")).toBe(false);
    expect(getPlacementHints("tomato", bed, plantMap).has("20-0")).toBe(false);
  });
  it("a row starts at the cell along its direction, centred across", () => {
    // Onion row 3 wide, 1 m N-S, at tap (4, 0): x 3–5, y 0–9, next to the strawberry (companion) at x 0–2.
    const b = freeBed([block("strawberry", 0, 0, 3, 3)]);
    expect(getPlacementHints("onion", b, plantMap).get("4-0")).toBe("good");
  });
  it("moving: the source planting centred on the tapped cell (anchorMoveTarget)", () => {
    const moving: CellPlanting = { cellX: 15, cellY: 0, plantId: "tomato", kind: "single", rowDir: "length", spanX: 5, spanY: 7 };
    // Tap (7, 3): rect x 5–9, y 0–6, 20 cm from the basil.
    expect(getPlacementHints("tomato", bed, plantMap, moving).get("7-3")).toBe("good");
    // Tap (2, 3): over the basil, no hint.
    expect(getPlacementHints("tomato", bed, plantMap, moving).has("2-3")).toBe(false);
  });
});

describe("validatePlacement / calculateBedScore (free bed)", () => {
  it("uses the rect gap of the planting newPlanting would make", () => {
    const bed = freeBed([block("potato", 8, 0, 3, 3), block("basil", 8, 6, 3, 3)]);
    // Tomato single 5 × 7 tapped at (4, 3): x 2–6, y 0–6 – potato 10 cm (direct), basil 10 cm.
    const r = validatePlacement("tomato", 4, 3, bed, plantMap, 30);
    expect(r.antagonistCount).toBe(1);
    expect(r.companionCount).toBe(1);
    expect(r.issues.some((i) => i.messageKey === "validation.antagonistDirect")).toBe(true);
  });
  it("a given candidate rect (moving) is used as is, also with negative corners", () => {
    const bed = freeBed([block("potato", 7, 0, 3, 3)]);
    const r = validatePlacement("tomato", -2, 0, bed, plantMap, 30, { x: -2, y: 0, w: 5, h: 7 });
    expect(r.issues.map((i) => i.messageKey)).toEqual(["validation.antagonistNear"]);
  });
  it("scores neighbouring blocks, not far-apart ones", () => {
    const near = calculateBedScore(freeBed([block("tomato", 0, 0, 3, 3), block("basil", 4, 0, 3, 3)]), plantMap);
    expect(near.companionPairs).toBe(1);
    const far = calculateBedScore(freeBed([block("tomato", 0, 0, 3, 3), block("basil", 10, 0, 3, 3)]), plantMap);
    expect(far.companionPairs).toBe(0);
  });
});

describe("classifyBed", () => {
  it("weights families by block area in free beds", () => {
    const bed = freeBed([block("potato", 0, 0, 6, 20), block("radish", 8, 0, 2, 2), block("radish", 8, 4, 2, 2)], 12, 50);
    const r = classifyBed(bed, plantMap, 30);
    expect(r.families[0][0]).toBe("solanaceae");
    expect(r.current).toBeGreaterThanOrEqual(0);
  });
  it("only counts a free bed as perennial when perennial area is at least half", () => {
    const bed = freeBed([block("rhubarb", 0, 0, 12, 15), block("lettuce", 0, 20, 10, 20)], 12, 50);
    expect(classifyBed(bed, plantMap, 30).fixed).toBeNull();
    const bed2 = freeBed([block("rhubarb", 0, 0, 12, 15), block("lettuce", 0, 20, 5, 20)], 12, 50);
    expect(classifyBed(bed2, plantMap, 30).fixed).toBe("perennial");
  });
  it("keeps grid beds counting cells", () => {
    const grid: Bed = { id: "g", name: "G", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed", cells: [
      { cellX: 0, cellY: 0, plantId: "tomato" }, { cellX: 1, cellY: 0, plantId: "tomato" }, { cellX: 2, cellY: 0, plantId: "potato" },
    ] };
    const r = classifyBed(grid, plantMap, 30);
    expect(r.families).toEqual([["solanaceae", 3]]);
    expect(r.fixed).toBeNull();
  });
});

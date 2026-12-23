import { describe, expect, it } from "vitest";
import { bedPlantAreas } from "@/lib/metrics";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { CellPlanting } from "@/types/garden";

const plantMap = new Map((plantsData as Plant[]).map((p) => [p.id, p]));
/** 2 × 2 cells of 30 cm: 0.36 m². Lettuce and radish fill one cell each. */
const areas = (cells: CellPlanting[]) => {
  const out: Record<string, number> = {};
  for (const r of bedPlantAreas({ width: 2, height: 2, cells }, plantMap, 30)) out[r.plantId] = (out[r.plantId] ?? 0) + r.areaM2;
  return out;
};
const fill = (plantId: string, over: Partial<CellPlanting>, from = 0, to = 4): CellPlanting[] =>
  Array.from({ length: to - from }, (_, i) => ({ cellX: (from + i) % 2, cellY: Math.floor((from + i) / 2), plantId, ...over }));

const spring = { plantedDate: "2026-03-15", clearedDate: "2026-05-20" };

describe("credited area of a grid bed with crops one after another", () => {
  it("each crop of a sequence counts the whole bed", () => {
    const a = areas([...fill("radish", spring), ...fill("lettuce", { plantedDate: "2026-05-25" })]);
    expect(a.radish).toBeCloseTo(0.36);
    expect(a.lettuce).toBeCloseTo(0.36);
  });

  it("a few days of overlap on the same ground still are a sequence", () => {
    const a = areas([...fill("radish", spring), ...fill("lettuce", { plantedDate: "2026-05-15" })]);
    expect(a.radish).toBeCloseTo(0.36);
    expect(a.lettuce).toBeCloseTo(0.36);
  });

  it("without dates, or not cleared, they share the bed as before", () => {
    for (const cells of [[...fill("radish", {}), ...fill("lettuce", {})], [...fill("radish", { plantedDate: "2026-03-15" }), ...fill("lettuce", { plantedDate: "2026-05-25" })]]) {
      const a = areas(cells);
      expect(a.radish).toBeCloseTo(0.18);
      expect(a.lettuce).toBeCloseTo(0.18);
    }
  });

  it("neighbours that stand together still share the bed", () => {
    // Two tomatoes of 0.35 m² want 0.7 m² of 0.36 m², though one is cleared before the other ends.
    const a = areas([...fill("tomato", { plantedDate: "2026-05-15", clearedDate: "2026-09-01" }, 0, 1), ...fill("pepper", { plantedDate: "2026-06-01" }, 1, 2)]);
    expect(a.tomato + a.pepper).toBeCloseTo(0.36);
  });

  it("a crop that stands all year beside a sequence keeps its share", () => {
    const a = areas([...fill("leek", { plantedDate: "2026-03-01" }, 0, 2), ...fill("radish", spring, 2, 4), ...fill("lettuce", { plantedDate: "2026-05-25" }, 2, 4)]);
    expect(a.leek).toBeCloseTo(0.18);
    expect(a.radish).toBeCloseTo(0.18);
    expect(a.lettuce).toBeCloseTo(0.18);
  });
});

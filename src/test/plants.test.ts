import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { endsAtFrost } from "@/lib/season";

const plants = plantsData as Plant[];

describe("Plant database", () => {
  it("should have at least 30 plants", () => {
    expect(plants.length).toBeGreaterThanOrEqual(30);
  });

  it("every plant should have a unique id", () => {
    const ids = plants.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every plant should have valid category", () => {
    const valid = ["vegetable", "fruit", "berry", "herb", "flower"];
    for (const p of plants) {
      expect(valid).toContain(p.category);
    }
  });

  it("every plant should have valid sun requirement", () => {
    const valid = ["full", "partial", "shade"];
    for (const p of plants) {
      expect(valid).toContain(p.sunRequirement);
    }
  });

  it("every plant should have valid water need", () => {
    const valid = ["low", "medium", "high"];
    for (const p of plants) {
      expect(valid).toContain(p.waterNeed);
    }
  });

  it("companion and antagonist references should be valid plant ids", () => {
    const ids = new Set(plants.map((p) => p.id));
    for (const p of plants) {
      for (const c of p.companions) {
        expect(ids.has(c), `${p.id} companion "${c}" not found`).toBe(true);
      }
      for (const a of p.antagonists) {
        expect(ids.has(a), `${p.id} antagonist "${a}" not found`).toBe(true);
      }
    }
  });

  it("harvest days should be positive and max >= min", () => {
    for (const p of plants) {
      expect(p.harvestDaysMin).toBeGreaterThan(0);
      expect(p.harvestDaysMax).toBeGreaterThanOrEqual(p.harvestDaysMin);
    }
  });

  it("spacing should be positive", () => {
    for (const p of plants) {
      expect(p.spacingCm).toBeGreaterThan(0);
      expect(p.rowSpacingCm).toBeGreaterThan(0);
    }
  });
});

describe("catalogue multisow presets (Dowding, pole bean)", () => {
  const expected: Record<string, [number, number, number]> = {
    basil: [2, 25, 25], beetroot: [4, 30, 30], chard: [2, 25, 25], dill: [2, 22, 22], parsley: [2, 22, 22],
    fennel: [2, 30, 30], leek: [3, 30, 30], onion: [5, 30, 30], pea: [2, 15, 75], radish: [4, 15, 15],
    arugula: [2, 22, 22], spinach: [3, 22, 22], turnip: [3, 30, 30], bean: [5, 30, 30],
    kale: [3, 30, 30],
  };

  it("exactly these 15 plants carry presets, with these values", () => {
    const withPreset = plants.filter((p) => p.multisowPerStation !== undefined);
    expect(withPreset.map((p) => p.id).sort()).toEqual(Object.keys(expected).sort());
    for (const p of withPreset) {
      expect([p.multisowPerStation, p.multisowInRowCm, p.multisowBetweenRowsCm]).toEqual(expected[p.id]);
    }
  });

  it("the switch is off for every catalogue plant", () => {
    expect(plants.filter((p) => p.multisow === true)).toEqual([]);
  });
});

describe("harvest ends at the first frost (frost hardiness at harvest)", () => {
  const TENDER = ["tomato", "pepper", "eggplant", "cucumber", "zucchini", "pumpkin", "squash", "basil", "bean", "corn", "sunflower", "celery", "endive"];

  it("every catalogue plant says whether its harvest ends at the first frost", () => {
    const catalogue = plantsData as Plant[];
    for (const p of catalogue) expect(typeof p.harvestEndsAtFrost, p.id).toBe("boolean");
    expect(catalogue.filter((p) => p.harvestEndsAtFrost).map((p) => p.id).sort()).toEqual([...TENDER].sort());
  });

  it("endsAtFrost: missing counts as yes", () => {
    expect(endsAtFrost({})).toBe(true);
    expect(endsAtFrost({ harvestEndsAtFrost: true })).toBe(true);
    expect(endsAtFrost({ harvestEndsAtFrost: false })).toBe(false);
  });
});

describe("sowing and planting depth", () => {
  const byId = new Map(plants.map((p) => [p.id, p]));

  it("has the approved catalogue values", () => {
    expect(byId.get("onion")).toMatchObject({ sowDepthCm: 1, plantDepthCm: 2 });
    expect(byId.get("lettuce")?.sowDepthCm).toBe(0);
    expect(byId.get("potato")?.sowDepthCm).toBeUndefined();
    expect(byId.get("potato")?.plantDepthCm).toBe(10);
    expect(byId.get("asparagus")?.plantDepthCm).toBe(20);
  });

  it("depths are steps of 0.5 cm up to 50", () => {
    for (const p of plants) {
      for (const d of [p.sowDepthCm, p.plantDepthCm]) {
        if (d === undefined || d === null) continue;
        expect(d * 2).toBe(Math.round(d * 2));
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(50);
      }
    }
  });
});

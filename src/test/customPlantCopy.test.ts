import { describe, it, expect } from "vitest";
import { copyBase } from "@/lib/customPlant";
import { familyOf } from "@/data/plantFamilies";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";

const zucchini = (plantsData as Plant[]).find((p) => p.id === "zucchini")!;

describe("copyBase", () => {
  it("takes over a catalogue plant with its picture and family, without id and name", () => {
    const copy = copyBase(zucchini);
    expect(copy.icon).toBe("zucchini");
    expect(copy.family).toBe(familyOf("zucchini"));
    expect(copy.companions).toEqual(zucchini.companions);
    expect(copy.antagonists).toEqual(zucchini.antagonists);
    expect(copy.expectedYieldKgPerM2).toBe(6);
    expect(copy.seedSaving).toEqual(zucchini.seedSaving);
    expect(copy.spacingCm).toBe(80);
    expect("id" in copy).toBe(false);
    expect("displayName" in copy).toBe(false);
  });

  it("keeps the emoji and the family of a custom plant", () => {
    const own: Plant = {
      id: "custom-x", displayName: "X", family: "brassicaceae", category: "vegetable", icon: "🥬",
      sowIndoorsWeeks: null, sowOutdoorsWeeks: 0, transplantWeeks: null, harvestDaysMin: 60, harvestDaysMax: 90,
      spacingCm: 30, rowSpacingCm: 40, sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [], color: "#6b7280",
    };
    const copy = copyBase(own);
    expect(copy.icon).toBe("🥬");
    expect(copy.family).toBe("brassicaceae");
  });
});

import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import { familyColors, familyNameKeys, plantFamilyMap, type PlantFamily } from "@/data/plantFamilies";
import type { Plant } from "@/types/plant";

const plants = plantsData as Plant[];

describe("Plant families", () => {
  it("every plant in catalog should have a family mapping", () => {
    for (const p of plants) {
      expect(
        plantFamilyMap[p.id],
        `Plant "${p.id}" is missing from plantFamilyMap`
      ).toBeTruthy();
    }
  });
});

describe("families of the new catalogue plants", () => {
  const added = {
    malvaceae: { de: "Malvengewächse", en: "Mallow family" },
    boraginaceae: { de: "Raublattgewächse", en: "Borage family" },
    urticaceae: { de: "Brennnesselgewächse", en: "Nettle family" },
    papaveraceae: { de: "Mohngewächse", en: "Poppy family" },
    polygonaceae: { de: "Knöterichgewächse", en: "Knotweed family" },
  } as const;

  it("has the five new families with colour and names", () => {
    for (const [family, names] of Object.entries(added) as [PlantFamily, { de: string; en: string }][]) {
      expect(familyColors[family], family).toMatch(/^#[0-9a-f]{6}$/);
      expect(familyNameKeys[family]).toEqual(names);
    }
  });

  it("every family has its own colour", () => {
    const colours = Object.values(familyColors);
    expect(new Set(colours).size).toBe(colours.length);
  });
});

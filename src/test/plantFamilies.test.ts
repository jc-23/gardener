import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import { familyColors, familyNameKeys, plantFamilyMap, type PlantFamily } from "@/data/plantFamilies";
import type { Plant } from "@/types/plant";
import { readFileSync } from "node:fs";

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

describe("family names in every language", () => {
  it("planner.families has a name for every family in de, en, fr and es", () => {
    for (const lang of ["de", "en", "fr", "es"]) {
      const t = JSON.parse(readFileSync(`public/locales/${lang}/translation.json`, "utf8"));
      const missing = (Object.keys(familyNameKeys) as string[]).filter((f) => !t.planner?.families?.[f]);
      expect(missing, lang).toEqual([]);
    }
  });
});

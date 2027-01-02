import { describe, expect, it } from "vitest";
import plantsData from "@/data/plants.json";
import { catalogPlant, plantMapOf, resolvePlant } from "@/lib/plantCatalog";
import { editCatalogPlant, rowSpacingOverride, type CatalogEdits } from "@/lib/catalogEdit";
import { isFrostSensitive } from "@/lib/season";
import type { Plant } from "@/types/plant";

const catalog = plantsData as Plant[];
const P = (id: string) => catalogPlant(id)!;
const editsOf = (p: Plant): CatalogEdits => ({
  displayName: p.displayName,
  sowIndoorsWeeks: p.sowIndoorsWeeks, sowOutdoorsWeeks: p.sowOutdoorsWeeks, transplantWeeks: p.transplantWeeks,
  harvestDaysMin: p.harvestDaysMin, harvestDaysMax: p.harvestDaysMax,
  spacingCm: p.spacingCm, rowSpacingCm: p.rowSpacingCm, sunRequirement: p.sunRequirement, waterNeed: p.waterNeed,
});

describe("editCatalogPlant", () => {
  it("stores nothing for an unchanged plant", () => {
    for (const p of catalog) expect(editCatalogPlant(p, editsOf(p)), p.id).toBeNull();
  });

  it("keeps the id and everything the form does not show", () => {
    const edited = editCatalogPlant(P("zucchini"), { ...editsOf(P("zucchini")), spacingCm: 120 });
    expect(edited).toEqual({ ...P("zucchini"), spacingCm: 120 });
  });

  it("returns to the catalog once every value is the catalog's again, also for another name", () => {
    const named = editCatalogPlant(P("corn"), { ...editsOf(P("corn")), displayName: "Popcorn" })!;
    expect(named.displayName).toBe("Popcorn");
    expect(editCatalogPlant(named, editsOf(P("corn")))).toBeNull();
  });

  it("stores nothing when only values outside the dialog differ (an older override)", () => {
    const imported = { ...P("corn"), expectedYieldKgPerM2: 9 };
    expect(editCatalogPlant(imported, editsOf(imported))).toBeNull();
  });

  it("stores nothing for a spacing retyped as shown in imperial, and keeps its exact value", () => {
    const shown = 11.8 * 2.54; // 30 cm shows as 11.8 in; typed back it is 29.972 cm
    expect(editCatalogPlant(P("corn"), { ...editsOf(P("corn")), spacingCm: shown }, "imperial")).toBeNull();
    const named = editCatalogPlant(P("corn"), { ...editsOf(P("corn")), spacingCm: shown, displayName: "Popcorn" }, "imperial")!;
    expect(named.spacingCm).toBe(P("corn").spacingCm);
    // In metric the same number is a change (the field shows 30.0 against 30).
    expect(editCatalogPlant(P("corn"), { ...editsOf(P("corn")), spacingCm: 29.5 })?.spacingCm).toBe(29.5);
  });
});

describe("resolvePlant", () => {
  it("takes only the dialog's values from an override; the rest follows the catalog", () => {
    const stale: Plant = { ...P("lettuce"), spacingCm: 20, companions: ["old"], squareSpacingCm: undefined, expectedYieldKgPerM2: 99 };
    const used = resolvePlant(stale);
    expect(used.spacingCm).toBe(20);
    expect(used.companions).toEqual(P("lettuce").companions);
    expect(used.squareSpacingCm).toBe(P("lettuce").squareSpacingCm);
    expect(used.expectedYieldKgPerM2).toBe(P("lettuce").expectedYieldKgPerM2);
    expect(plantMapOf([stale]).get("lettuce")).toBe(used);
  });

  it("leaves a custom plant as it is", () => {
    const own: Plant = { ...P("fennel"), id: "custom-x", companions: ["a"] };
    expect(resolvePlant(own)).toBe(own);
  });
});

describe("rowSpacingOverride", () => {
  it("is empty for the default and for old plants without one", () => {
    expect(rowSpacingOverride({ spacingCm: 30, rowSpacingCm: 40 })).toBeNull();
    expect(rowSpacingOverride({ spacingCm: 30, rowSpacingCm: 0 })).toBeNull();
    expect(rowSpacingOverride({ spacingCm: 30, rowSpacingCm: 75 })).toBe(75);
  });
});

describe("frost tenderness of an edited catalog plant", () => {
  it("does not follow an edited planting date", () => {
    expect(isFrostSensitive({ ...P("tomato"), transplantWeeks: 0 })).toBe(true);
    expect(isFrostSensitive({ ...P("leek"), transplantWeeks: 2 })).toBe(false);
  });

  it("still follows the planting date of a custom plant", () => {
    expect(isFrostSensitive({ ...P("tomato"), id: "custom-a", transplantWeeks: 0 })).toBe(false);
    expect(isFrostSensitive({ ...P("leek"), id: "custom-b", transplantWeeks: 2 })).toBe(true);
  });
});

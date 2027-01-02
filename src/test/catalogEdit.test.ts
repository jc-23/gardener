import { describe, expect, it } from "vitest";
import plantsData from "@/data/plants.json";
import { catalogPlant } from "@/lib/plantCatalog";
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

  it("keeps an override whose other values differ (an import)", () => {
    const imported = { ...P("corn"), expectedYieldKgPerM2: 9 };
    expect(editCatalogPlant(imported, editsOf(imported))).toEqual(imported);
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

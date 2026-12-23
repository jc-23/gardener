import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Garden } from "@/types/garden";
import { migrateCatalogIds, type CatalogMigratable } from "@/lib/catalogMigration";

const catalog = plantsData as Plant[];
const marigold = catalog.find((p) => p.id === "marigold")!;

/** Tobi's own Tagetes as it was entered by hand: no yield, no neighbours, a placeholder icon. */
const tagetes: Plant = {
  id: "custom-tagetes", displayName: "Tagetes", category: "flower", icon: "sunflower", color: "#6b7280",
  sowIndoorsWeeks: -8, sowOutdoorsWeeks: null, transplantWeeks: 0, harvestDaysMin: 60, harvestDaysMax: 120,
  spacingCm: 20, rowSpacingCm: 20, sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [],
};
const zapallito: Plant = { ...tagetes, id: "custom-zapallito-1", displayName: "Zapallito", category: "vegetable", companions: ["custom-tagetes", "corn"] };

const garden = (plantId: string, variety?: string): Garden => ({
  id: "g", name: "Garten", season: "2026",
  beds: [{ id: "b", name: "Beet 1", x: 0, y: 0, width: 4, height: 4, cells: [{ cellX: 0, cellY: 0, plantId, ...(variety ? { variety } : {}) }] }],
} as unknown as Garden);

const state = (extra: Partial<CatalogMigratable> = {}): CatalogMigratable => ({
  gardens: [garden("custom-tagetes", "Nemagold")],
  customPlants: [tagetes, zapallito],
  seeds: [{ id: "s", plantId: "custom-tagetes", quantity: 1, unit: "packets" }] as CatalogMigratable["seeds"],
  harvests: [{ id: "h", plantId: "custom-tagetes" }] as CatalogMigratable["harvests"],
  tasks: [{ id: "t", plantId: "custom-tagetes" }] as CatalogMigratable["tasks"],
  journalEntries: [{ id: "j", plantId: "custom-tagetes" }] as CatalogMigratable["journalEntries"],
  pantryItems: [{ id: "p", plantId: "custom-tagetes" }] as CatalogMigratable["pantryItems"],
  pests: [{ id: "x", plantId: "custom-tagetes" }] as CatalogMigratable["pests"],
  seasonArchives: [{ season: "2025", gardenId: "g", gardenName: "Garten", beds: garden("custom-tagetes").beds, archivedAt: "2025-11-01" }],
  ...extra,
});

describe("migrateCatalogIds", () => {
  it("rewrites every place that names the old id, keeping the variety", () => {
    const out = migrateCatalogIds(state(), catalog);
    expect(out.gardens![0].beds[0].cells[0]).toMatchObject({ plantId: "marigold", variety: "Nemagold" });
    expect(out.seasonArchives![0].beds[0].cells[0].plantId).toBe("marigold");
    for (const key of ["seeds", "harvests", "tasks", "journalEntries", "pantryItems", "pests"] as const) {
      expect((out[key] as Array<{ plantId?: string }>)[0].plantId, key).toBe("marigold");
    }
  });

  it("rewrites plant group members", () => {
    const g = garden("custom-tagetes");
    (g.beds[0].cells[0] as unknown as Record<string, unknown>).group = { kind: "milpa", members: [{ role: "corn", plantId: "custom-tagetes" }] };
    const out = migrateCatalogIds(state({ gardens: [g] }), catalog);
    const group = (out.gardens![0].beds[0].cells[0] as unknown as { group: { members: Array<{ plantId: string }> } }).group;
    expect(group.members[0].plantId).toBe("marigold");
  });

  it("turns the own plant into an override: Tobi's values stay, missing ones come from the catalogue", () => {
    const out = migrateCatalogIds(state(), catalog);
    const ids = out.customPlants!.map((p) => p.id);
    expect(ids).not.toContain("custom-tagetes");
    const override = out.customPlants!.find((p) => p.id === "marigold")!;
    expect(override.displayName).toBeUndefined();
    expect(override).toMatchObject({ spacingCm: 20, rowSpacingCm: 20, harvestDaysMin: 60, icon: marigold.icon, color: marigold.color });
    expect(override.companions).toEqual(marigold.companions);
    expect(override.family).toBe("asteraceae");
  });

  it("other own plants' neighbour lists follow the new id", () => {
    const out = migrateCatalogIds(state(), catalog);
    expect(out.customPlants!.find((p) => p.id === "custom-zapallito-1")!.companions).toEqual(["marigold", "corn"]);
  });

  it("an own plant equal to the catalogue leaves no override", () => {
    const same: Plant = { ...marigold, id: "custom-tagetes", displayName: "Tagetes" };
    const out = migrateCatalogIds(state({ customPlants: [same] }), catalog);
    expect(out.customPlants).toEqual([]);
  });

  it("family \"other\" (chosen while the right one was missing) becomes the catalogue's", () => {
    const rhubarb: Plant = { ...tagetes, id: "custom-rhabarber", displayName: "Rhabarber", category: "vegetable", family: "other", icon: "🌱" };
    const out = migrateCatalogIds(state({ customPlants: [rhubarb] }), catalog);
    expect(out.customPlants![0]).toMatchObject({ id: "rhubarb", family: "polygonaceae", icon: "rhubarb" });
  });

  it("form defaults written without a choice (seed, ends at frost, not continuous) do not override the catalogue", () => {
    const rhubarb: Plant = { ...tagetes, id: "custom-rhabarber", displayName: "Rhabarber", category: "vegetable",
      propagation: "seed", harvestEndsAtFrost: true, harvestContinuous: false };
    const out = migrateCatalogIds(state({ customPlants: [rhubarb] }), catalog);
    const override = out.customPlants![0];
    expect(override.id).toBe("rhubarb");
    expect(override.propagation).toBeUndefined();
    expect(override.harvestEndsAtFrost).toBe(false);
    expect(override.harvestContinuous).toBeUndefined();
  });

  it("a real choice in those fields stays", () => {
    const melon: Plant = { ...tagetes, id: "custom-zuckermelone", displayName: "Zuckermelone", category: "fruit", harvestContinuous: true };
    const out = migrateCatalogIds(state({ customPlants: [melon] }), catalog);
    expect(out.customPlants![0]).toMatchObject({ id: "melon", harvestContinuous: true });
  });

  it("an override named Pflücksalat does not make the old own Pflücksalat ambiguous", () => {
    const leaf = (id: string): Plant => ({ ...tagetes, id, displayName: "Pflücksalat", category: "vegetable" });
    const out = migrateCatalogIds({ customPlants: [leaf("leaf_lettuce"), leaf("custom-pflücksalat-9")], gardens: [garden("custom-pflücksalat-9")] }, catalog);
    expect(out.gardens![0].beds[0].cells[0].plantId).toBe("leaf_lettuce");
  });

  it("a missing family is taken from the catalogue", () => {
    const palm: Plant = { ...tagetes, id: "custom-palmkohl", displayName: "Palmkohl", category: "vegetable" };
    const out = migrateCatalogIds(state({ customPlants: [palm] }), catalog);
    expect(out.customPlants![0]).toMatchObject({ id: "palm_kale", family: "brassicaceae" });
  });

  it("an existing override with the new id wins; the old own plant goes", () => {
    const existing: Plant = { ...marigold, spacingCm: 33 };
    const out = migrateCatalogIds(state({ customPlants: [existing, tagetes] }), catalog);
    expect(out.customPlants).toEqual([existing]);
    expect(out.gardens![0].beds[0].cells[0].plantId).toBe("marigold");
  });

  it("melon plantings and seeds without a variety become Zuckermelone", () => {
    const melon: Plant = { ...tagetes, id: "custom-zuckermelone", displayName: "Zuckermelone", category: "fruit" };
    const out = migrateCatalogIds({
      gardens: [garden("custom-zuckermelone"), garden("custom-zuckermelone", "Charentais")],
      seeds: [{ id: "s", plantId: "custom-zuckermelone", quantity: 1, unit: "packets" }] as CatalogMigratable["seeds"],
      customPlants: [melon],
    }, catalog);
    expect(out.gardens![0].beds[0].cells[0]).toMatchObject({ plantId: "melon", variety: "Zuckermelone" });
    expect(out.gardens![1].beds[0].cells[0]).toMatchObject({ plantId: "melon", variety: "Charentais" });
    expect(out.seeds![0]).toMatchObject({ plantId: "melon", variety: "Zuckermelone" });
  });

  it("Pflücksalat is found by its name, only when exactly one plant has it", () => {
    const leaf = (id: string, name: string): Plant => ({ ...tagetes, id, displayName: name, category: "vegetable" });
    const one = migrateCatalogIds({ customPlants: [leaf("custom-pflücksalat-17", " pflücksalat ")], gardens: [garden("custom-pflücksalat-17")] }, catalog);
    expect(one.gardens![0].beds[0].cells[0].plantId).toBe("leaf_lettuce");
    const two = { customPlants: [leaf("custom-a", "Pflücksalat"), leaf("custom-b", "Pflücksalat")], gardens: [garden("custom-a")] };
    expect(migrateCatalogIds(two, catalog)).toBe(two);
  });

  it("an own Pflücksalat made after the move stays an own plant", () => {
    const leaf = (id: string): Plant => ({ ...tagetes, id, displayName: "Pflücksalat", category: "vegetable" });
    const made = "custom-pflücksalat-1798000000000", renamed = "custom-mein-salat-1798000000001";
    for (const id of [made, renamed]) {
      const own = { customPlants: [leaf(id)], gardens: [garden(id)] };
      expect(migrateCatalogIds(own, catalog)).toBe(own);
    }
    const gone = { customPlants: [], gardens: [garden(made)] };
    expect(migrateCatalogIds(gone, catalog)).toBe(gone);
    // Next to it the old one still moves.
    const old = "custom-pflücksalat-1796994430874";
    const out = migrateCatalogIds({ customPlants: [leaf(old), leaf(made)], gardens: [garden(old), garden(made)] }, catalog);
    expect(out.gardens!.map((g) => g.beds[0].cells[0].plantId)).toEqual(["leaf_lettuce", made]);
    expect(out.customPlants!.map((p) => p.id)).toEqual(["leaf_lettuce", made]);
  });

  it("old ids are rewritten even when the own plant is gone (e.g. plantings from a sync)", () => {
    const out = migrateCatalogIds({ gardens: [garden("custom-tagetes"), garden("custom-pflücksalat-1796994430874")], customPlants: [] }, catalog);
    expect(out.gardens!.map((g) => g.beds[0].cells[0].plantId)).toEqual(["marigold", "leaf_lettuce"]);
  });

  it("is idempotent and returns the same object when there is nothing to do", () => {
    const once = migrateCatalogIds(state(), catalog);
    expect(migrateCatalogIds(once, catalog)).toBe(once);
    const clean: CatalogMigratable = { gardens: [garden("tomato")], customPlants: [{ ...zapallito, companions: ["corn"] }] };
    expect(migrateCatalogIds(clean, catalog)).toBe(clean);
  });
});

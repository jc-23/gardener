/**
 * A crop's spacing changes (custom plant edit, catalog override saved or reset, undo):
 * cleared plantings keep the plant numbers they showed (design plant-counts §3.6).
 */
import { describe, it, expect } from "vitest";
import { create } from "zustand";
import { createSettingsSlice, type SettingsSlice } from "@/store/settingsSlice";
import { createGardenSlice, type GardenSlice } from "@/store/gardenSlice";
import { createCustomPlantsSlice, type CustomPlantsSlice } from "@/store/customPlantsSlice";
import { catalogPlant, plantMapOf } from "@/lib/plantCatalog";
import { freezeForSpacing, plantsInPlanting } from "@/lib/plantCounts";
import type { Bed, Planting, SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";

type Store = SettingsSlice & GardenSlice & CustomPlantsSlice & { seasonArchives: SeasonArchive[] };

const P = (id: string) => catalogPlant(id)!;
const planting = (over: Partial<Planting> & { id: string; cells: string[] }): Planting => ({
  plantId: "carrot", status: "cleared", plantedDate: "2025-04-01", clearedDate: "2025-08-01", updatedAt: "2025-08-01T00:00:00.000Z", ...over,
});

function setup(plantings: { squares?: Planting[]; free?: Planting[]; classic?: Planting[] }) {
  const store = create<Store>()((...a) => ({
    ...createSettingsSlice(...a), ...createGardenSlice(...a), ...createCustomPlantsSlice(...a), seasonArchives: [],
  }));
  const s = store.getState();
  const gid = s.addGarden("G");
  const sq = s.addBed(gid, { name: "S", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed", layout: "squares", cellSizeCm: 30 })!;
  const fr = s.addBed(gid, { name: "F", x: 0, y: 0, width: 30, height: 10, environmentType: "outdoor_bed", layout: "free", cellSizeCm: 10 })!;
  const cl = s.addBed(gid, { name: "C", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed" })!;
  s.setBedPlantings(gid, sq, plantings.squares ?? []);
  s.setBedPlantings(gid, fr, plantings.free ?? []);
  s.setBedPlantings(gid, cl, plantings.classic ?? []);
  if (!sq || !fr || !cl) throw new Error("bed not added");
  const beds = () => store.getState().gardens[0].beds;
  /** Plants of every planting, as the app counts them with the current plant list. */
  const numbers = () => {
    const map = plantMapOf(store.getState().customPlants);
    return beds().flatMap((b) => [...b.plantings, ...(b.intercrops ?? [])].map((p) => plantsInPlanting(p, map.get(p.plantId), b, 30)));
  };
  return { store, beds, numbers };
}

const carrotHistory = () => setup({
  squares: [planting({ id: "sq", cells: ["0-0", "1-0"] })],
  free: [planting({ id: "fr", cells: Array.from({ length: 20 }, (_, i) => `${i}-0`) })],
  classic: [planting({ id: "cl", cells: ["0-0"] })],
});

describe("a spacing change keeps cleared plant numbers", () => {
  it("editing a catalog plant's spacing freezes square and free history, classic stays as it is", () => {
    const { store, beds, numbers } = carrotHistory();
    const before = numbers();
    store.getState().addCustomPlant({ ...P("carrot"), spacingCm: 15 });
    expect(numbers()).toEqual(before);
    const [sq, fr, cl] = beds();
    expect(sq.plantings[0].count).toMatchObject({ cells: 1, plantId: "carrot" });
    expect(fr.plantings[0].count).toMatchObject({ cells: 20, plantId: "carrot" });
    expect(cl.plantings[0].count).toBeUndefined();
  });

  it("resetting to the catalog and undoing the reset keep them too", () => {
    const { store, numbers } = carrotHistory();
    const before = numbers();
    const edited: Plant = { ...P("carrot"), spacingCm: 15, rowSpacingCm: 20 };
    store.getState().addCustomPlant(edited);
    store.getState().deleteCustomPlant("carrot");
    expect(numbers()).toEqual(before);
    store.getState().addCustomPlant(edited);
    expect(numbers()).toEqual(before);
  });

  it("a custom plant's edit freezes its history as well", () => {
    const own: Plant = { ...P("carrot"), id: "custom-c", spacingCm: 10, rowSpacingCm: 20 };
    const { store, numbers } = setup({ free: [planting({ id: "fr", plantId: "custom-c", cells: ["0-0", "1-0", "2-0", "3-0"] })] });
    store.getState().addCustomPlant(own);
    const before = numbers();
    store.getState().updateCustomPlant("custom-c", { rowSpacingCm: 40 });
    expect(numbers()).toEqual(before);
  });

  it("growing plantings, skipped plans, own counts and other crops are left alone", () => {
    const growing = planting({ id: "g", cells: ["2-0"], status: "growing", clearedDate: undefined });
    const skipped = planting({ id: "k", cells: ["3-0"], plantedDate: undefined, plannedDate: "2025-04-01" });
    const counted = planting({ id: "n", cells: ["0-1"], count: { plants: 7, cells: 1, plantId: "carrot" } });
    const beet = planting({ id: "b", plantId: "beet", cells: ["1-1"] });
    const { store, beds } = setup({ squares: [growing, skipped, counted, beet] });
    store.getState().addCustomPlant({ ...P("carrot"), spacingCm: 15 });
    const after = beds()[0].plantings;
    expect(after.find((p) => p.id === "g")).toEqual(growing);
    expect(after.find((p) => p.id === "k")).toEqual(skipped);
    expect(after.find((p) => p.id === "n")).toEqual(counted);
    expect(after.find((p) => p.id === "b")).toEqual(beet);
  });

  it("changing anything but the spacing writes nothing to the beds", () => {
    const { store } = carrotHistory();
    const gardens = store.getState().gardens;
    store.getState().addCustomPlant({ ...P("carrot"), waterNeed: "high" });
    expect(store.getState().gardens).toBe(gardens);
  });

  it("freezes intercrops and season archives too", () => {
    const { store } = carrotHistory();
    const archived: Bed = {
      id: "a", name: "A", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed", layout: "squares", cellSizeCm: 30, cells: [],
      plantings: [], intercrops: [planting({ id: "ic", cells: ["0-0"] })],
    };
    store.setState({ seasonArchives: [{ season: "2025", gardenId: "g", gardenName: "G", beds: [archived], archivedAt: "2025-12-01T00:00:00.000Z" }] });
    store.getState().addCustomPlant({ ...P("carrot"), spacingCm: 15 });
    expect(store.getState().seasonArchives[0].beds[0].intercrops![0].count).toMatchObject({ cells: 1, plantId: "carrot" });
  });
});

describe("freezeForSpacing", () => {
  it("writes the history density of a square planting", () => {
    const p = planting({ id: "l", plantId: "lettuce", cells: ["0-0"] });
    // History reads lettuce by its plain spacing (25 cm → 1 per 30 cm square), not squareSpacingCm.
    expect(freezeForSpacing(p, P("lettuce"), { layout: "squares", cellSizeCm: 30 }, 30).count).toEqual({ plants: 1, cells: 1, plantId: "lettuce" });
  });
});

describe("merges that bring an adjusted plant keep this device's history", () => {
  type Ctx = { numbers: () => number[] };
  const realStore = async (): Promise<Ctx> => {
    const { useStore } = await import("@/store");
    useStore.setState({ customPlants: [], gardens: [], seasonArchives: [], gridCellSizeCm: 30 });
    const s = useStore.getState();
    const gid = s.addGarden("G");
    const bid = s.addBed(gid, { name: "S", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed", layout: "squares", cellSizeCm: 30 })!;
    useStore.getState().setBedPlantings(gid, bid, [planting({ id: "sq", cells: ["0-0", "1-0"] })]);
    const numbers = () => {
      const st = useStore.getState();
      const map = plantMapOf(st.customPlants);
      return st.gardens.flatMap((g) => g.beds.flatMap((b) => b.plantings.map((p) => plantsInPlanting(p, map.get(p.plantId), b, 30))));
    };
    return { numbers };
  };
  const remoteOverride: Plant = { ...P("carrot"), spacingCm: 15 };

  it("a sync merge (applySnapshot)", async () => {
    const { applySnapshot } = await import("@/hooks/useBackendSync");
    const { numbers } = await realStore();
    const before = numbers();
    applySnapshot({ customPlants: [remoteOverride], gardens: [], seasonArchives: [] }, "merge");
    const { useStore } = await import("@/store");
    expect(useStore.getState().customPlants).toHaveLength(1);
    expect(numbers()).toEqual(before);
  });

  it("a sync merge with a base: the other device's history is not frozen with this device's plants", async () => {
    const { applySnapshot } = await import("@/hooks/useBackendSync");
    const { useStore } = await import("@/store");
    useStore.setState({ customPlants: [], gardens: [], seasonArchives: [], gridCellSizeCm: 30 });
    const s = useStore.getState();
    const gid = s.addGarden("G");
    s.addBed(gid, { name: "S", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed", layout: "squares", cellSizeCm: 30 });
    const mine = useStore.getState().gardens;
    const base = { customPlants: [], gardens: mine, seasonArchives: [] };
    // The other device adjusted carrot and cleared a carrot planting under the new spacing.
    const theirs = mine.map((g) => ({
      ...g, updatedAt: "2027-02-01T00:00:00.000Z",
      beds: g.beds.map((b) => ({ ...b, plantings: [planting({ id: "r1", cells: ["0-0", "1-0"], updatedAt: "2027-02-01T00:00:00.000Z" })] })),
    }));
    const bed = theirs[0].beds[0];
    const onTheirSide = plantsInPlanting(bed.plantings[0], plantMapOf([remoteOverride]).get("carrot"), bed, 30);
    applySnapshot({ customPlants: [remoteOverride], gardens: theirs, seasonArchives: [], caps: ["intercrops"] }, "merge", base);
    const st = useStore.getState();
    const merged = st.gardens[0].beds[0];
    expect(merged.plantings.map((p) => p.id)).toEqual(["r1"]);
    expect(merged.plantings[0].count).toBeUndefined();
    expect(plantsInPlanting(merged.plantings[0], plantMapOf(st.customPlants).get("carrot"), merged, 30)).toBe(onTheirSide);
  });

  it("a sync merge with a base: history frozen here counts as changed here and stays", async () => {
    const { applySnapshot } = await import("@/hooks/useBackendSync");
    const { numbers } = await realStore();
    const { useStore } = await import("@/store");
    const before = numbers();
    const mine = useStore.getState().gardens;
    applySnapshot({ customPlants: [remoteOverride], gardens: mine, seasonArchives: [], caps: ["intercrops"] }, "merge", { customPlants: [], gardens: mine, seasonArchives: [] });
    expect(useStore.getState().gardens[0].beds[0].plantings[0].count).toMatchObject({ plantId: "carrot" });
    expect(numbers()).toEqual(before);
  });

  it("a merge import (importAllData)", async () => {
    const { importAllData } = await import("@/lib/dataImport");
    const { buildExportData } = await import("@/lib/dataExport");
    const { numbers } = await realStore();
    const before = numbers();
    const file = buildExportData();
    const result = await importAllData({ ...file, data: { ...file.data, gardens: [], seasonArchives: [], customPlants: [remoteOverride] } }, "merge");
    expect(result.success).toBe(true);
    const { useStore } = await import("@/store");
    expect(useStore.getState().customPlants).toHaveLength(1);
    expect(numbers()).toEqual(before);
  });
});

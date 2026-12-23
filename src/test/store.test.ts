import { describe, it, expect, beforeEach, vi } from "vitest";
import { create } from "zustand";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { createSettingsSlice, type SettingsSlice } from "@/store/settingsSlice";
import { createGardenSlice, type GardenSlice } from "@/store/gardenSlice";
import { createTaskSlice, type TaskSlice } from "@/store/taskSlice";

type TestStore = SettingsSlice & GardenSlice & TaskSlice;

function createTestStore() {
  return create<TestStore>()((...a) => ({
    ...createSettingsSlice(...a),
    ...createGardenSlice(...a),
    ...createTaskSlice(...a),
  }));
}

describe("Zustand store", () => {
  let store: ReturnType<typeof createTestStore>;

  beforeEach(() => {
    store = createTestStore();
  });

  describe("Garden operations", () => {
    it("should add a garden", () => {
      const id = store.getState().addGarden("Test Garden");
      expect(id).toBeTruthy();
      expect(store.getState().gardens).toHaveLength(1);
      expect(store.getState().gardens[0].name).toBe("Test Garden");
      expect(store.getState().activeGardenId).toBe(id);
    });

    it("should delete a garden", () => {
      const id = store.getState().addGarden("Test");
      store.getState().deleteGarden(id);
      expect(store.getState().gardens).toHaveLength(0);
      expect(store.getState().activeGardenId).toBeNull();
    });

    it("should add a bed to a garden", () => {
      const gardenId = store.getState().addGarden("Test");
      store.getState().addBed(gardenId, {
        name: "Bed 1",
        x: 0,
        y: 0,
        width: 4,
        height: 3,
        environmentType: "outdoor_bed" as const,
      });
      const garden = store.getState().gardens[0];
      expect(garden.beds).toHaveLength(1);
      expect(garden.beds[0].name).toBe("Bed 1");
      expect(garden.beds[0].width).toBe(4);
      expect(garden.beds[0].cells).toHaveLength(0);
    });

    it("should set and remove cells in a bed", () => {
      const gardenId = store.getState().addGarden("Test");
      store.getState().addBed(gardenId, { name: "B", x: 0, y: 0, width: 3, height: 3, environmentType: "outdoor_bed" as const });
      const bedId = store.getState().gardens[0].beds[0].id;

      store.getState().setCell(gardenId, bedId, { cellX: 0, cellY: 0, plantId: "tomato" });
      store.getState().setCell(gardenId, bedId, { cellX: 1, cellY: 0, plantId: "basil" });

      let bed = store.getState().gardens[0].beds[0];
      expect(bed.cells).toHaveLength(2);

      store.getState().removeCell(gardenId, bedId, 0, 0);
      bed = store.getState().gardens[0].beds[0];
      expect(bed.cells).toHaveLength(1);
      expect(bed.cells[0].plantId).toBe("basil");
    });

    it("should overwrite a cell when placing in same position", () => {
      const gardenId = store.getState().addGarden("Test");
      store.getState().addBed(gardenId, { name: "B", x: 0, y: 0, width: 3, height: 3, environmentType: "outdoor_bed" as const });
      const bedId = store.getState().gardens[0].beds[0].id;

      store.getState().setCell(gardenId, bedId, { cellX: 0, cellY: 0, plantId: "tomato" });
      store.getState().setCell(gardenId, bedId, { cellX: 0, cellY: 0, plantId: "basil" });

      const bed = store.getState().gardens[0].beds[0];
      expect(bed.cells).toHaveLength(1);
      expect(bed.cells[0].plantId).toBe("basil");
    });
  });

  describe("Task operations", () => {
    it("should add and complete a task", () => {
      store.getState().addTask({
        gardenId: "g1",
        type: "custom",
        title: "Water tomatoes",
        dueDate: "2026-05-01",
      });
      expect(store.getState().tasks).toHaveLength(1);
      expect(store.getState().tasks[0].completedDate).toBeUndefined();

      const taskId = store.getState().tasks[0].id;
      store.getState().completeTask(taskId);
      expect(store.getState().tasks[0].completedDate).toBeTruthy();
    });

    it("should delete a task", () => {
      store.getState().addTask({
        gardenId: "g1",
        type: "harvest",
        title: "Harvest carrots",
        dueDate: "2026-08-15",
      });
      const taskId = store.getState().tasks[0].id;
      store.getState().deleteTask(taskId);
      expect(store.getState().tasks).toHaveLength(0);
    });
  });

  describe("Settings", () => {
    it("should update locale", () => {
      store.getState().setLocale("en");
      expect(store.getState().locale).toBe("en");
      store.getState().setLocale("de");
      expect(store.getState().locale).toBe("de");
    });

    it("should update location", () => {
      store.getState().setLocation(48.1351, 11.582, "Munich");
      expect(store.getState().locationLat).toBe(48.1351);
      expect(store.getState().locationLon).toBe(11.582);
      expect(store.getState().locationName).toBe("Munich");
    });

    it("keeps the region of a searched place and clears it for a new place without one", () => {
      store.getState().setLocation(48.1351, 11.582, "München", "Bayern, Deutschland");
      expect(store.getState().locationRegion).toBe("Bayern, Deutschland");
      store.getState().setLocation(48.2, 11.6, "Garten");
      expect(store.getState().locationRegion).toBe("");
    });
  });
});

describe("archiveSeason with plantings that stand into the next year", () => {
  it("archives everything, keeps plantings whose clearing date lies after the season", async () => {
    const { useStore } = await import("@/store");
    const bed = {
      id: "b4", name: "Beet 4", x: 0, y: 0, width: 2, height: 2, environmentType: "outdoor_bed" as const,
      cells: [
        { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" },
        { cellX: 0, cellY: 0, plantId: "kale", plantedDate: "2026-07-20", clearedDate: "2027-02-15" },
        { cellX: 1, cellY: 0, plantId: "carrot" },
        // Garlic set in October: its culture time ends in summer 2027.
        { cellX: 1, cellY: 1, plantId: "garlic", plantedDate: "2026-10-15" },
        // Potatoes without a clearing date: their computed end lies in 2026.
        { cellX: 0, cellY: 1, plantId: "potato", plantedDate: "2026-04-10" },
      ],
    };
    useStore.setState({
      seasonArchives: [],
      gardens: [{ id: "g1", name: "G", season: "2026", beds: [bed], createdAt: "", updatedAt: "" }],
    });
    useStore.getState().archiveSeason("g1");
    const s = useStore.getState();
    expect(s.seasonArchives[0].beds[0].cells.map((c) => c.plantId)).toEqual(["potato", "kale", "carrot", "garlic", "potato"]);
    expect(s.gardens[0].season).toBe("2027");
    expect(s.gardens[0].beds[0].cells.map((c) => c.plantId)).toEqual(["kale", "garlic"]);
  });

  it("archived only in January: tomatoes and courgettes of the old year go, whose frost was last autumn", async () => {
    const { useStore } = await import("@/store");
    const bed = {
      id: "b1", name: "Beet 1", x: 0, y: 0, width: 3, height: 1, environmentType: "outdoor_bed" as const,
      cells: [
        { cellX: 0, cellY: 0, plantId: "tomato", plantedDate: "2026-05-20" },
        { cellX: 1, cellY: 0, plantId: "zucchini", plantedDate: "2026-05-20" },
        { cellX: 2, cellY: 0, plantId: "garlic", plantedDate: "2026-10-15" },
      ],
    };
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 0, 10) });
    try {
      useStore.setState({ seasonArchives: [], gardens: [{ id: "g1", name: "G", season: "2026", beds: [bed], createdAt: "", updatedAt: "" }] });
      useStore.getState().archiveSeason("g1");
      expect(useStore.getState().gardens[0].beds[0].cells.map((c) => c.plantId)).toEqual(["garlic"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps perennials (strawberry), dated or not, unless cleared within the season", async () => {
    const { useStore } = await import("@/store");
    const bed = {
      id: "b5", name: "Beet 5", x: 0, y: 0, width: 3, height: 1, environmentType: "outdoor_bed" as const,
      cells: [
        // Planted 2025: its harvest window of 2026 ends in summer, but the plants stay for years.
        { cellX: 0, cellY: 0, plantId: "strawberry", plantedDate: "2025-06-01" },
        { cellX: 1, cellY: 0, plantId: "strawberry" },
        { cellX: 2, cellY: 0, plantId: "strawberry", plantedDate: "2024-06-01", clearedDate: "2026-09-01" },
      ],
    };
    useStore.setState({
      seasonArchives: [],
      gardens: [{ id: "g1", name: "G", season: "2026", beds: [bed], createdAt: "", updatedAt: "" }],
    });
    useStore.getState().archiveSeason("g1");
    expect(useStore.getState().gardens[0].beds[0].cells.map((c) => c.cellX)).toEqual([0, 1]);
  });

  it("keeps palm kale (two years) and a rhubarb adjustment without the field; kale goes", async () => {
    const { useStore } = await import("@/store");
    const bed = {
      id: "b4", name: "Beet 4", x: 0, y: 0, width: 3, height: 1, environmentType: "outdoor_bed" as const,
      cells: [
        { cellX: 0, cellY: 0, plantId: "palm_kale", plantedDate: "2026-05-30" },
        { cellX: 1, cellY: 0, plantId: "rhubarb", plantedDate: "2025-10-03" },
        { cellX: 2, cellY: 0, plantId: "kale", plantedDate: "2026-06-01" },
      ],
    };
    // A rhubarb: an adjustment stored before the field existed, with 60–90 days.
    const rhubarb = { ...(plantsData as Plant[]).find((p) => p.id === "rhubarb")!, harvestDaysMin: 60, harvestDaysMax: 90 };
    delete (rhubarb as Partial<Plant>).standingYears;
    useStore.setState({
      seasonArchives: [], customPlants: [rhubarb],
      gardens: [{ id: "g1", name: "G", season: "2026", beds: [bed], createdAt: "", updatedAt: "" }],
    });
    useStore.getState().archiveSeason("g1");
    expect(useStore.getState().gardens[0].beds[0].cells.map((c) => c.plantId)).toEqual(["palm_kale", "rhubarb"]);
    useStore.setState({ customPlants: [] });
  });
});

import { describe, it, expect } from "vitest";
import { useStore } from "@/store";
import { buildExportData } from "@/lib/dataExport";
import { importAllData } from "@/lib/dataImport";
import { applySnapshot } from "@/hooks/useBackendSync";
import { normalizeFreeBedEdges } from "@/lib/blocks";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

/** Backup, sync and the free-bed clean-up keep both crops of a sequence with their dates. */
const potato: CellPlanting = { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20", kind: "single", spanX: 4, spanY: 4 };
const kale: CellPlanting = { ...potato, plantId: "kale", plantedDate: "2026-07-20", clearedDate: "2027-02-15" };
const bed: Bed = { id: "b4", name: "Beet 4", x: 0, y: 0, width: 10, height: 10, layout: "free", cellSizeCm: 10, cells: [potato, kale], environmentType: "outdoor_bed" };
const garden: Garden = { id: "g1", name: "G", season: "2026", beds: [bed], createdAt: "", updatedAt: "" };
const cellsNow = () => useStore.getState().gardens[0].beds[0].cells;

describe("a crop sequence survives", () => {
  it("a backup and its restore (overwrite)", () => {
    useStore.setState({ gardens: [garden], activeGardenId: "g1" });
    const file = buildExportData();
    useStore.setState({ gardens: [] });
    importAllData(file, "overwrite");
    expect(cellsNow()).toEqual([potato, kale]);
  });

  it("a sync snapshot (adopt and merge)", () => {
    useStore.setState({ gardens: [] });
    applySnapshot({ gardens: [garden] }, "adopt");
    expect(cellsNow()).toEqual([potato, kale]);
    applySnapshot({ gardens: [{ ...garden, updatedAt: "x" }] }, "merge");
    expect(cellsNow()).toEqual([potato, kale]);
  });

  it("the free-bed clean-up (no overhang) does not move or cut the second crop", () => {
    expect(normalizeFreeBedEdges([garden])[0].beds[0].cells).toEqual([potato, kale]);
  });
});

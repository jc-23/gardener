import type { StateCreator } from "zustand";
import type { Garden, Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { moveRefusal } from "@/lib/moveCell";
import { findPlanting, type CellPos } from "@/lib/plantingRef";
import {
  clampRowResize, clashes, clipBed, fitsPlanting, isFreeBed, kindOf, movedPlanting, newPlanting, pastedPlanting, plantingAt, refitSpacing, rectOf, rotatePlanting, switchKind,
  type PlantingKind, type Rect,
} from "@/lib/blocks";

export interface GardenSlice {
  gardens: Garden[];
  activeGardenId: string | null;
  addGarden: (name: string) => string;
  deleteGarden: (id: string) => void;
  setActiveGarden: (id: string | null) => void;
  addBed: (gardenId: string, bed: Omit<Bed, "id" | "cells">) => void;
  updateBed: (gardenId: string, bedId: string, updates: Partial<Bed>) => void;
  /** Replaces a bed wholesale (same id), unlike updateBed which merges. For exact undo. */
  replaceBed: (gardenId: string, bed: Bed) => void;
  deleteBed: (gardenId: string, bedId: string) => void;
  /**
   * Puts `cell` at its position. Without `replaces` it replaces the plantings there that clash with it in time
   * (all, unless it follows them in a crop sequence); with `replaces` exactly those.
   */
  setCell: (gardenId: string, bedId: string, cell: CellPlanting, replaces?: CellPlanting[]) => void;
  /** `planted` picks a later planting of a crop sequence at that corner (see lib/plantingRef). */
  updateCell: (gardenId: string, bedId: string, cellX: number, cellY: number, updates: Partial<CellPlanting>, planted?: string) => void;
  removeCell: (gardenId: string, bedId: string, cellX: number, cellY: number, planted?: string) => void;
  /** Moves a planting within its bed to a free cell, keeping all fields. Returns false (and changes nothing) when refused. */
  moveCell: (gardenId: string, bedId: string, from: CellPos, to: CellPos, plant?: Plant) => boolean;
  togglePath: (gardenId: string, bedId: string, cellX: number, cellY: number) => void;
  /** Free beds: places a single plant or row; `cell.cellX/cellY` is the tapped cell. False, no change, if it does not fit. */
  placeBlock: (gardenId: string, bedId: string, cell: CellPlanting, plant: Plant, turn?: boolean) => boolean;
  /** Free beds: places a copy of `template` at the tapped cell (all but the position kept). The copy, or null, no change, if it does not fit. */
  pasteBlock: (gardenId: string, bedId: string, tap: CellPos, template: CellPlanting, plant: Plant, turn?: boolean) => CellPlanting | null;
  /** Free beds: moves the planting at `from` to the tapped cell, turned on request, too tight within the limit. The moved planting, or null, no change. */
  moveBlock: (gardenId: string, bedId: string, from: CellPos, tap: CellPos, plant: Plant, turn: boolean) => CellPlanting | null;
  /**
   * Free beds: puts `next` in place of the planting at `at` (undo of moveBlock), only while that is
   * still `expected` and `next` fits there without it. False, no change, otherwise (a late toast undo).
   */
  replaceBlock: (gardenId: string, bedId: string, at: CellPos, next: CellPlanting, expected: CellPlanting) => boolean;
  /** Free beds, rows only: new ends along the row (the width across must stay). False, no change, if it does not fit or is below the minimum. */
  resizeBlock: (gardenId: string, bedId: string, at: CellPos, rect: Rect, plant: Plant) => boolean;
  /** Free beds: turns the planting at `at` by 90 degrees. False, no change, if it does not fit. */
  rotateBlock: (gardenId: string, bedId: string, at: CellPos, plant: Plant) => boolean;
  /** Free beds: switches the planting at `at` between single and row. False, no change, if it does not fit. */
  setBlockKind: (gardenId: string, bedId: string, at: CellPos, kind: PlantingKind, plant: Plant) => boolean;
  /** Free beds: applies spacing-relevant updates (also a plant change; `plant` = the new plant) and refits the rect where it fits. */
  updateBlockSpacing: (gardenId: string, bedId: string, at: CellPos, updates: Partial<CellPlanting>, plant: Plant) => void;
  /** Free beds: sets or clears path cells in a rect; never paths over blocks. */
  setPathRect: (gardenId: string, bedId: string, rect: Rect, on: boolean) => void;
  /** Free beds: resizes the bed, clipping blocks. `before` is the old bed for undo via restoreBed. Null for a missing or grid bed. */
  resizeFreeBed: (
    gardenId: string,
    bedId: string,
    width: number,
    height: number,
    plantMap: Map<string, Plant>,
  ) => { clipped: number; removed: CellPlanting[]; before: Bed } | null;
  duplicateGarden: (gardenId: string) => string;
  duplicateBed: (gardenId: string, bedId: string) => void;
  /** Undo for deleteBed: puts the bed (same id) back at its old position. */
  restoreBed: (gardenId: string, bed: Bed, index: number) => void;
  /** Undo for deleteGarden: puts the garden (same id) back and selects it. */
  restoreGarden: (garden: Garden, index: number) => void;
}

const findBed = (gardens: Garden[], gardenId: string, bedId: string) =>
  gardens.find((g) => g.id === gardenId)?.beds.find((b) => b.id === bedId);

function updateBedOf(
  set: (fn: (state: GardenSlice) => Partial<GardenSlice>) => void,
  gardenId: string,
  bedId: string,
  fn: (bed: Bed) => Bed,
) {
  set((state) => ({
    gardens: state.gardens.map((g) =>
      g.id === gardenId
        ? { ...g, beds: g.beds.map((b) => (b.id === bedId ? fn(b) : b)), updatedAt: new Date().toISOString() }
        : g,
    ),
  }));
}

let nextId = Date.now();
const genId = () => String(nextId++);

export const createGardenSlice: StateCreator<GardenSlice> = (set, get) => ({
  gardens: [],
  activeGardenId: null,

  addGarden: (name) => {
    const id = genId();
    set((state) => ({
      gardens: [
        ...state.gardens,
        { id, name, beds: [], season: String(new Date().getFullYear()), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      ],
      activeGardenId: id,
    }));
    return id;
  },

  deleteGarden: (id) =>
    set((state) => ({
      gardens: state.gardens.filter((g) => g.id !== id),
      activeGardenId: state.activeGardenId === id ? null : state.activeGardenId,
    })),

  setActiveGarden: (id) => set({ activeGardenId: id }),

  addBed: (gardenId, bed) =>
    set((state) => ({
      gardens: state.gardens.map((g) =>
        g.id === gardenId
          ? { ...g, beds: [...g.beds, { ...bed, id: genId(), cells: [] }], updatedAt: new Date().toISOString() }
          : g
      ),
    })),

  replaceBed: (gardenId, bed) => updateBedOf(set, gardenId, bed.id, () => bed),

  updateBed: (gardenId, bedId, updates) =>
    set((state) => ({
      gardens: state.gardens.map((g) =>
        g.id === gardenId
          ? { ...g, beds: g.beds.map((b) => (b.id === bedId ? { ...b, ...updates } : b)), updatedAt: new Date().toISOString() }
          : g
      ),
    })),

  deleteBed: (gardenId, bedId) =>
    set((state) => ({
      gardens: state.gardens.map((g) =>
        g.id === gardenId
          ? { ...g, beds: g.beds.filter((b) => b.id !== bedId), updatedAt: new Date().toISOString() }
          : g
      ),
    })),

  setCell: (gardenId, bedId, cell, replaces) =>
    set((state) => ({
      gardens: state.gardens.map((g) =>
        g.id === gardenId
          ? {
              ...g,
              beds: g.beds.map((b) =>
                b.id === bedId
                  ? {
                      ...b,
                      cells: [
                        ...b.cells.filter((c) => (replaces
                          ? !replaces.includes(c)
                          : !(c.cellX === cell.cellX && c.cellY === cell.cellY && clashes(c, cell)))),
                        cell,
                      ],
                    }
                  : b
              ),
              updatedAt: new Date().toISOString(),
            }
          : g
      ),
    })),

  updateCell: (gardenId, bedId, cellX, cellY, updates, planted) =>
    set((state) => ({
      gardens: state.gardens.map((g) =>
        g.id === gardenId
          ? {
              ...g,
              beds: g.beds.map((b) =>
                b.id === bedId
                  ? ((target) => ({ ...b, cells: b.cells.map((c) => (c === target ? { ...c, ...updates } : c)) }))(findPlanting(b, { x: cellX, y: cellY, planted }))
                  : b
              ),
              updatedAt: new Date().toISOString(),
            }
          : g
      ),
    })),

  removeCell: (gardenId, bedId, cellX, cellY, planted) =>
    set((state) => ({
      gardens: state.gardens.map((g) =>
        g.id === gardenId
          ? {
              ...g,
              beds: g.beds.map((b) =>
                b.id === bedId
                  ? ((target) => ({ ...b, cells: b.cells.filter((c) => c !== target) }))(findPlanting(b, { x: cellX, y: cellY, planted }))
                  : b
              ),
              updatedAt: new Date().toISOString(),
            }
          : g
      ),
    })),

  moveCell: (gardenId, bedId, from, to, plant) => {
    const bed = get().gardens.find((g) => g.id === gardenId)?.beds.find((b) => b.id === bedId);
    if (!bed || moveRefusal(bed, from, to, plant)) return false;
    set((state) => ({
      gardens: state.gardens.map((g) =>
        g.id === gardenId
          ? {
              ...g,
              beds: g.beds.map((b) =>
                b.id === bedId
                  ? ((src) => ({ ...b, cells: b.cells.map((c) => (c === src ? { ...c, cellX: to.x, cellY: to.y } : c)) }))(findPlanting(b, from))
                  : b
              ),
              updatedAt: new Date().toISOString(),
            }
          : g
      ),
    }));
    return true;
  },

  placeBlock: (gardenId, bedId, cell, plant, turn = false) => {
    const bed = findBed(get().gardens, gardenId, bedId);
    if (!bed || !isFreeBed(bed)) return false;
    const block = newPlanting(bed, { x: cell.cellX, y: cell.cellY }, cell, plant, turn);
    if (!block) return false;
    updateBedOf(set, gardenId, bedId, (b) => ({ ...b, cells: [...b.cells, block] }));
    return true;
  },

  pasteBlock: (gardenId, bedId, tap, template, plant, turn = false) => {
    const bed = findBed(get().gardens, gardenId, bedId);
    if (!bed || !isFreeBed(bed)) return null;
    const block = pastedPlanting(bed, tap, template, plant, turn);
    if (!block) return null;
    updateBedOf(set, gardenId, bedId, (b) => ({ ...b, cells: [...b.cells, block] }));
    return block;
  },

  moveBlock: (gardenId, bedId, from, tap, plant, turn) => {
    const bed = findBed(get().gardens, gardenId, bedId);
    const src = (bed && findPlanting(bed, from));
    if (!bed || !src || !isFreeBed(bed)) return null;
    const got = movedPlanting(bed, src, tap, plant, turn);
    if (!got.fits) return null;
    updateBedOf(set, gardenId, bedId, (b) => ({ ...b, cells: b.cells.map((c) => (c === src ? got.planting : c)) }));
    return got.planting;
  },

  replaceBlock: (gardenId, bedId, at, next, expected) => {
    const bed = findBed(get().gardens, gardenId, bedId);
    const current = (bed && findPlanting(bed, at));
    if (!bed || !current || JSON.stringify(current) !== JSON.stringify(expected)) return false;
    if (!fitsPlanting(bed, next, undefined, current)) return false;
    updateBedOf(set, gardenId, bedId, (b) => ({ ...b, cells: b.cells.map((c) => (c === current ? next : c)) }));
    return true;
  },

  resizeBlock: (gardenId, bedId, at, rect, plant) => {
    const bed = findBed(get().gardens, gardenId, bedId);
    const block = (bed && findPlanting(bed, at));
    if (!bed || !block || !isFreeBed(bed) || kindOf(block) !== "row") return false;
    const own = rectOf(block);
    const length = (block.rowDir ?? "length") === "length";
    // Only the ends along the row may move.
    if (length ? rect.x !== own.x || rect.w !== own.w : rect.y !== own.y || rect.h !== own.h) return false;
    const got = clampRowResize(bed, block, rect, plant);
    if (got.x !== rect.x || got.y !== rect.y || got.w !== rect.w || got.h !== rect.h) return false;
    const next: CellPlanting = { ...block, cellX: rect.x, cellY: rect.y, spanX: rect.w, spanY: rect.h };
    if (!fitsPlanting(bed, next, plant, block)) return false;
    updateBedOf(set, gardenId, bedId, (b) => ({ ...b, cells: b.cells.map((c) => (c === block ? next : c)) }));
    return true;
  },

  rotateBlock: (gardenId, bedId, at, plant) => {
    const bed = findBed(get().gardens, gardenId, bedId);
    const block = (bed && findPlanting(bed, at));
    if (!bed || !block || !isFreeBed(bed)) return false;
    const next = rotatePlanting(bed, block, plant);
    if (!next) return false;
    updateBedOf(set, gardenId, bedId, (b) => ({ ...b, cells: b.cells.map((c) => (c === block ? next : c)) }));
    return true;
  },

  setBlockKind: (gardenId, bedId, at, kind, plant) => {
    const bed = findBed(get().gardens, gardenId, bedId);
    const block = (bed && findPlanting(bed, at));
    if (!bed || !block || !isFreeBed(bed)) return false;
    const next = switchKind(bed, block, plant, kind);
    if (!next) return false;
    updateBedOf(set, gardenId, bedId, (b) => ({ ...b, cells: b.cells.map((c) => (c === block ? next : c)) }));
    return true;
  },

  updateBlockSpacing: (gardenId, bedId, at, updates, plant) => {
    const bed = findBed(get().gardens, gardenId, bedId);
    const block = (bed && findPlanting(bed, at));
    if (!bed || !block || !isFreeBed(bed)) return;
    const next = refitSpacing(bed, block, updates, plant);
    updateBedOf(set, gardenId, bedId, (b) => ({ ...b, cells: b.cells.map((c) => (c === block ? next : c)) }));
  },

  setPathRect: (gardenId, bedId, rect, on) =>
    updateBedOf(set, gardenId, bedId, (b) => {
      if (!isFreeBed(b)) return b;
      const paths = new Set(b.paths ?? []);
      for (let y = Math.max(0, rect.y); y < Math.min(b.height, rect.y + rect.h); y++) {
        for (let x = Math.max(0, rect.x); x < Math.min(b.width, rect.x + rect.w); x++) {
          if (on) {
            if (!plantingAt(b, x, y)) paths.add(`${x}-${y}`);
          } else {
            paths.delete(`${x}-${y}`);
          }
        }
      }
      return { ...b, paths: Array.from(paths) };
    }),

  resizeFreeBed: (gardenId, bedId, width, height, plantMap) => {
    const before = findBed(get().gardens, gardenId, bedId);
    if (!before || !isFreeBed(before)) return null;
    const { bed, clipped, removed } = clipBed(before, width, height, plantMap);
    updateBedOf(set, gardenId, bedId, () => bed);
    return { clipped, removed, before };
  },

  togglePath: (gardenId, bedId, cellX, cellY) =>
    set((state) => ({
      gardens: state.gardens.map((g) =>
        g.id === gardenId
          ? {
              ...g,
              beds: g.beds.map((b) => {
                if (b.id !== bedId) return b;
                const key = `${cellX}-${cellY}`;
                const paths = new Set(b.paths ?? []);
                if (paths.has(key)) {
                  paths.delete(key);
                } else {
                  paths.add(key);
                }
                // Remove any plant on this cell when adding a path
                const cells = paths.has(key)
                  ? b.cells.filter((c) => !(c.cellX === cellX && c.cellY === cellY))
                  : b.cells;
                return { ...b, paths: Array.from(paths), cells };
              }),
              updatedAt: new Date().toISOString(),
            }
          : g
      ),
    })),

  duplicateGarden: (gardenId) => {
    const id = genId();
    set((state) => {
      const source = state.gardens.find((g) => g.id === gardenId);
      if (!source) return state;
      const clone: Garden = {
        ...JSON.parse(JSON.stringify(source)),
        id,
        name: `${source.name} (copy)`,
        beds: source.beds.map((b) => ({ ...JSON.parse(JSON.stringify(b)), id: genId() })),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      return { gardens: [...state.gardens, clone], activeGardenId: id };
    });
    return id;
  },

  duplicateBed: (gardenId, bedId) =>
    set((state) => ({
      gardens: state.gardens.map((g) => {
        if (g.id !== gardenId) return g;
        const source = g.beds.find((b) => b.id === bedId);
        if (!source) return g;
        const clone: Bed = {
          ...JSON.parse(JSON.stringify(source)),
          id: genId(),
          name: `${source.name} (copy)`,
          y: g.beds.length,
        };
        return { ...g, beds: [...g.beds, clone], updatedAt: new Date().toISOString() };
      }),
    })),

  restoreBed: (gardenId, bed, index) =>
    set((state) => ({
      gardens: state.gardens.map((g) => {
        if (g.id !== gardenId || g.beds.some((b) => b.id === bed.id)) return g;
        const beds = [...g.beds];
        beds.splice(Math.min(index, beds.length), 0, bed);
        return { ...g, beds, updatedAt: new Date().toISOString() };
      }),
    })),

  restoreGarden: (garden, index) =>
    set((state) => {
      if (state.gardens.some((g) => g.id === garden.id)) return state;
      const gardens = [...state.gardens];
      gardens.splice(Math.min(index, gardens.length), 0, garden);
      return { gardens, activeGardenId: garden.id };
    }),
});

import { describe, it, expect } from "vitest";
import type { CellPlanting, Garden } from "@/types/garden";
import { cellsUndo, revertCells } from "@/lib/cellsUndo";
import { useStore } from "@/store";

const at = (x: number, plantId: string, extra: Partial<CellPlanting> = {}): CellPlanting => ({ cellX: x, cellY: 0, plantId, ...extra });

describe("revertCells: undo only what the action changed", () => {
  it("keeps the date and note entered since on a planting whose size the action changed", () => {
    const row = at(0, "carrot", { kind: "row", spanX: 2, spanY: 10 });
    const wide = { ...row, spanX: 4 };
    const edited = { ...wide, plantedDate: "2026-04-01", notes: "gut" };
    expect(revertCells([edited], [row], [wide])).toEqual([{ ...row, plantedDate: "2026-04-01", notes: "gut" }]);
  });

  it("a value emptied since stays empty", () => {
    const row = at(0, "carrot", { kind: "row", spanX: 2, spanY: 10, notes: "alt" });
    const wide = { ...row, spanX: 4 };
    const { notes: _notes, ...edited } = wide;
    const [got] = revertCells([edited], [row], [wide])!;
    expect(got).toMatchObject({ spanX: 2 });
    expect(got).not.toHaveProperty("notes");
  });

  it("entries on a new planting do not go to the one it replaced", () => {
    const lettuce = at(0, "lettuce", { plantedDate: "2026-03-20" });
    const next = at(0, "lettuce");
    expect(revertCells([{ ...next, notes: "neu" }], [lettuce], [next])).toEqual([lettuce]);
  });

  it("the ground of a removed planting is taken by now: null", () => {
    const kale = at(0, "kale");
    expect(revertCells([onion, kale], before, [onion])).toBeNull();
  });

  it("the ground of a removed planting is taken at another time of the year: back in its place", () => {
    const early = { ...potato, clearedDate: "2026-07-20" };
    const kale = at(0, "kale", { plantedDate: "2026-07-20" });
    expect(revertCells([onion, kale], [early, onion], [onion])).toEqual([onion, kale, early]);
  });

  const potato = at(0, "potato", { plantedDate: "2026-04-10" });
  const onion = at(1, "onion");
  const before = [potato, onion];

  it("takes a placed planting back out", () => {
    const kale = at(2, "kale");
    expect(revertCells([...before, kale], before, [...before, kale])).toEqual(before);
  });

  it("brings a removed planting back", () => {
    const kale = at(2, "kale");
    expect(revertCells([onion, kale], before, [onion])).toEqual([onion, kale, potato]);
  });

  it("untouched since: exactly the cells before, in their order", () => {
    const kale = at(2, "kale");
    expect(revertCells([onion, kale], before, [onion, kale])).toBe(before);
  });

  it("a change made since to another planting stays", () => {
    const kale = at(2, "kale");
    const after = [...before, kale];
    const synced = { ...onion, notes: "vom Handy" };
    expect(revertCells([potato, synced, kale], before, after)).toEqual([potato, synced]);
  });

  it("the placed planting got a note or date since (inspector): still taken out", () => {
    const kale = at(2, "kale", { plantedDate: "2026-07-20" });
    const after = [...before, kale];
    const edited = { ...kale, notes: "3 je Horst", plantedDate: "2026-07-22" };
    expect(revertCells([...before, edited], before, after)).toEqual(before);
  });

  it("the placed planting was moved or replaced since: null, nothing overwritten", () => {
    const kale = at(2, "kale");
    const after = [...before, kale];
    expect(revertCells([...before, { ...kale, cellX: 3 }], before, after)).toBeNull();
    expect(revertCells([...before, { ...kale, plantId: "chard" }], before, after)).toBeNull();
  });

  it("key order inside nested values does not count as a change", () => {
    const group = at(2, "corn", { group: { a: 1, b: 2 } } as unknown as Partial<CellPlanting>);
    const after = [...before, group];
    const reordered = { ...group, group: { b: 2, a: 1 } } as unknown as CellPlanting;
    expect(revertCells([...before, reordered], before, after)).toBe(before);
  });

  it("key order does not matter (a planting written back by the sync)", () => {
    const changed = { ...potato, clearedDate: "2026-07-20" };
    const after = [changed, onion];
    const reordered = { clearedDate: "2026-07-20", plantedDate: "2026-04-10", plantId: "potato", cellY: 0, cellX: 0 } as CellPlanting;
    expect(revertCells([reordered, onion], before, after)).toBe(before);
  });

  it("nothing changed: the current cells as they are", () => {
    expect(revertCells(before, before, before)).toEqual(before);
  });
});

describe("cellsUndo: one undo step against the store", () => {
  const potato = at(0, "potato", { plantedDate: "2026-04-10" });
  const onion = at(1, "onion");
  const setBed = (cells: CellPlanting[]) => useStore.setState({
    gardens: [{ id: "g1", name: "G", season: "2026", beds: [{ id: "b1", name: "B", x: 0, y: 0, width: 4, height: 1, environmentType: "outdoor_bed", cells }] } as unknown as Garden],
    activeGardenId: "g1",
  });
  const cellsNow = () => useStore.getState().gardens[0].beds[0].cells;

  it("keeps a change the sync brought in meanwhile", () => {
    setBed([potato, onion]);
    const before = cellsNow();
    const kale = at(2, "kale");
    useStore.getState().updateBed("g1", "b1", { cells: [...before, kale] });
    const undo = cellsUndo("g1", "b1", before, () => { throw new Error("stale"); });
    const synced = { ...onion, notes: "vom Handy" };
    useStore.getState().updateBed("g1", "b1", { cells: [potato, synced, kale] });
    undo();
    expect(cellsNow()).toEqual([potato, synced]);
  });

  it("the action's planting changed meanwhile: nothing overwritten, onStale", () => {
    setBed([potato, onion]);
    const before = cellsNow();
    const kale = at(2, "kale");
    useStore.getState().updateBed("g1", "b1", { cells: [...before, kale] });
    let stale = false;
    const undo = cellsUndo("g1", "b1", before, () => { stale = true; });
    const changed = [potato, onion, { ...kale, cellX: 3 }];
    useStore.getState().updateBed("g1", "b1", { cells: changed });
    undo();
    expect(stale).toBe(true);
    expect(cellsNow()).toEqual(changed);
  });
});

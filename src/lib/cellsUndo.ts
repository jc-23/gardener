import type { Bed, CellPlanting } from "@/types/garden";
import { useStore } from "@/store";
import { overlapsInTime, rectInBed, rectOf, rectsOverlap } from "@/lib/blocks";

/** JSON with sorted keys at every depth, without undefined values. */
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => [k, stable(o[k])]);
  }
  return v;
}

/** Content of a planting, independent of key order (the sync may write a planting back with other key order). */
function contentKey(c: CellPlanting): string {
  return JSON.stringify(stable(c));
}

/** Where and what a planting is: its ground and plant. Notes, dates and the like may change without it being another. */
function placeKey(c: CellPlanting): string {
  return JSON.stringify([c.cellX, c.cellY, c.spanX ?? 1, c.spanY ?? 1, c.plantId, c.kind ?? null]);
}

/** What is entered about a planting, apart from its clearing date (a following crop sets that one too). */
function entriesKey(c: CellPlanting): string {
  return JSON.stringify([c.plantId, c.variety ?? "", c.notes ?? "", c.plantedDate ?? ""]);
}

/** `old` with the fields that were changed since the action (`now` against `after`). */
function withEntriesSince(old: CellPlanting, after: CellPlanting, now: CellPlanting): CellPlanting {
  const next = { ...old } as Record<string, unknown>;
  const a = after as unknown as Record<string, unknown>, n = now as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(n)])) {
    if (JSON.stringify(stable(a[k])) === JSON.stringify(stable(n[k]))) continue;
    if (n[k] === undefined) delete next[k];
    else next[k] = n[k];
  }
  return next as unknown as CellPlanting;
}

/**
 * Undo an action on a bed's plantings without touching what changed elsewhere since: take out what the action
 * added (`after` minus `before`) and bring back what it removed (`before` minus `after`). When one of the added
 * plantings is no longer in `current`, or other plantings stand on the ground of a removed one by now, the bed
 * changed under the action: null, nothing is overwritten. A planting the action only changed (size, place, spacing)
 * keeps what was entered since (date, note, variety).
 */
export function revertCells(current: CellPlanting[], before: CellPlanting[], after: CellPlanting[]): CellPlanting[] | null {
  // Nothing changed since the action: the cells before, in their order.
  if (current.length === after.length && current.every((c, i) => c === after[i] || contentKey(c) === contentKey(after[i]))) return before;
  const count = (cells: CellPlanting[]) => {
    const m = new Map<string, number>();
    for (const c of cells) m.set(contentKey(c), (m.get(contentKey(c)) ?? 0) + 1);
    return m;
  };
  const beforeCount = count(before), afterCount = count(after);
  // What the action added: in `after` more often than in `before`.
  const added: { c: CellPlanting; index: number }[] = [];
  const extra = new Map<string, number>();
  for (const [k, n] of afterCount) if (n > (beforeCount.get(k) ?? 0)) extra.set(k, n - (beforeCount.get(k) ?? 0));
  after.forEach((c, index) => {
    const k = contentKey(c), n = extra.get(k) ?? 0;
    if (n > 0) { extra.set(k, n - 1); added.push({ c, index }); }
  });
  // Take each out of `current`: unchanged first, else the same ground and plant (edited since, e.g. a note or date).
  const left = new Set(current.map((_, i) => i));
  const taken = new Map<number, CellPlanting>();
  for (const pass of [contentKey, placeKey]) {
    for (let a = added.length - 1; a >= 0; a--) {
      const want = pass(added[a].c);
      const i = [...left].find((j) => pass(current[j]) === want);
      if (i === undefined) continue;
      left.delete(i);
      taken.set(added[a].index, current[i]);
      added.splice(a, 1);
    }
  }
  // Moved or replaced since: the bed changed under the action.
  if (added.length > 0) return null;
  const kept = current.filter((_, i) => left.has(i));
  // What the action removed: in `before` more often than in `after`.
  const restored: CellPlanting[] = [];
  const stays = new Map(afterCount);
  before.forEach((c, i) => {
    const k = contentKey(c), n = stays.get(k) ?? 0;
    if (n > 0) { stays.set(k, n - 1); return; }
    // An action that changes a planting keeps its place in the list.
    const now = taken.get(i);
    restored.push(now && entriesKey(c) === entriesKey(after[i]) ? withEntriesSince(c, after[i], now) : c);
  });
  // Another planting came onto the ground since (those there before the action may stay: a wanted overlap).
  const known = new Set(before.map(placeKey));
  const blocked = (c: CellPlanting) => kept.some((o) => !known.has(placeKey(o)) && rectsOverlap(rectOf(o), rectOf(c)) && overlapsInTime(o, c));
  if (restored.some(blocked)) return null;
  return [...kept, ...restored];
}

function bedOf(gid: string, bedId: string): Bed | undefined {
  return useStore.getState().gardens.find((g) => g.id === gid)?.beds.find((b) => b.id === bedId);
}

/** An undo offered twice (toast and Ctrl+Z) that runs once; false when it already has. */
export function undoOnce(run: () => void): () => void | false {
  let done = false;
  return () => {
    if (done) return false;
    done = true;
    run();
  };
}

/** The paths with only the action's own change taken back; none comes back under a planting. */
function revertPaths(bed: Bed, before: string[], after: string[]): string[] {
  const kept = (bed.paths ?? []).filter((k) => before.includes(k) || !after.includes(k));
  const back = before.filter((k) => !after.includes(k) && !kept.includes(k) && !coversPath(bed.cells, k));
  return [...kept, ...back];
}

function coversPath(cells: CellPlanting[], key: string): boolean {
  const [x, y] = key.split("-").map(Number);
  return cells.some((c) => rectsOverlap(rectOf(c), { x, y, w: 1, h: 1 }));
}

/**
 * Undo for a change of a bed's plantings, built right after the change: takes back only what the change did. A
 * planting changed since (e.g. by the sync) is never overwritten; `onStale` says so instead. With `pathsBefore`
 * the change of the bed's paths is taken back as well.
 */
export function cellsUndo(gid: string, bedId: string, before: CellPlanting[], onStale: () => void, pathsBefore?: string[]): () => void | false {
  const then = bedOf(gid, bedId);
  const after = then?.cells ?? before;
  const pathsAfter = then?.paths ?? [];
  return undoOnce(() => {
    const bed = bedOf(gid, bedId);
    if (!bed) return;
    const cells = revertCells(bed.cells, before, after);
    const paths = pathsBefore ? revertPaths(bed, pathsBefore, pathsAfter) : bed.paths;
    // Meanwhile a path was laid there or the bed made smaller: no place to come back to.
    const newPaths = (paths ?? []).filter((k) => !pathsAfter.includes(k) && !pathsBefore?.includes(k));
    const back = cells?.filter((c) => !bed.cells.includes(c));
    if (!cells || back?.some((c) => !rectInBed(bed, rectOf(c)) || newPaths.some((k) => coversPath([c], k)))) return onStale();
    useStore.getState().updateBed(gid, bedId, { cells, ...(pathsBefore && { paths }) });
  });
}

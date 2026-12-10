import type { CellPlanting } from "@/types/garden";
import { useStore } from "@/store";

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

/**
 * Undo an action on a bed's plantings without touching what changed elsewhere since: take out what the action
 * added (`after` minus `before`) and bring back what it removed (`before` minus `after`). When one of the added
 * plantings is no longer in `current` unchanged, the bed changed under the action: null, nothing is overwritten.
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
  const added: CellPlanting[] = [];
  const extra = new Map<string, number>();
  for (const [k, n] of afterCount) if (n > (beforeCount.get(k) ?? 0)) extra.set(k, n - (beforeCount.get(k) ?? 0));
  for (const c of after) {
    const k = contentKey(c), n = extra.get(k) ?? 0;
    if (n > 0) { extra.set(k, n - 1); added.push(c); }
  }
  // Take each out of `current`: unchanged first, else the same ground and plant (edited since, e.g. a note or date).
  const left = new Set(current.map((_, i) => i));
  for (const pass of [contentKey, placeKey]) {
    for (let a = added.length - 1; a >= 0; a--) {
      const want = pass(added[a]);
      const i = [...left].find((j) => pass(current[j]) === want);
      if (i === undefined) continue;
      left.delete(i);
      added.splice(a, 1);
    }
  }
  // Moved or replaced since: the bed changed under the action.
  if (added.length > 0) return null;
  const kept = current.filter((_, i) => left.has(i));
  // What the action removed: in `before` more often than in `after`.
  const restored: CellPlanting[] = [];
  const stays = new Map(afterCount);
  for (const c of before) {
    const k = contentKey(c), n = stays.get(k) ?? 0;
    if (n > 0) stays.set(k, n - 1);
    else restored.push(c);
  }
  return [...kept, ...restored];
}

function cellsNow(gid: string, bedId: string): CellPlanting[] | undefined {
  return useStore.getState().gardens.find((g) => g.id === gid)?.beds.find((b) => b.id === bedId)?.cells;
}

/**
 * Undo for a change of a bed's plantings, built right after the change: takes back only what the change did. A
 * planting changed since (e.g. by the sync) is never overwritten; `onStale` says so instead.
 */
export function cellsUndo(gid: string, bedId: string, before: CellPlanting[], onStale: () => void): () => void {
  const after = cellsNow(gid, bedId) ?? before;
  return () => {
    const now = cellsNow(gid, bedId);
    if (!now) return;
    const cells = revertCells(now, before, after);
    if (cells) useStore.getState().updateBed(gid, bedId, { cells });
    else onStale();
  };
}

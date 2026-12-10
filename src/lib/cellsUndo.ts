import type { CellPlanting } from "@/types/garden";
import { useStore } from "@/store";

/** Content of a planting, independent of key order (the sync may write a planting back with other key order). */
function contentKey(c: CellPlanting): string {
  const record = c as unknown as Record<string, unknown>;
  return JSON.stringify(Object.keys(record).sort().filter((k) => record[k] !== undefined).map((k) => [k, record[k]]));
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
  const toTakeOut = new Map<string, number>();
  for (const [k, n] of afterCount) if (n > (beforeCount.get(k) ?? 0)) toTakeOut.set(k, n - (beforeCount.get(k) ?? 0));
  const kept: CellPlanting[] = [];
  for (const c of current) {
    const k = contentKey(c), n = toTakeOut.get(k) ?? 0;
    if (n > 0) toTakeOut.set(k, n - 1);
    else kept.push(c);
  }
  if ([...toTakeOut.values()].some((n) => n > 0)) return null;
  // What the action removed: in `before` more often than in `after`.
  const restored: CellPlanting[] = [];
  const left = new Map(afterCount);
  for (const c of before) {
    const k = contentKey(c), n = left.get(k) ?? 0;
    if (n > 0) left.set(k, n - 1);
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

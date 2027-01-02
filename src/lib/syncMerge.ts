/**
 * Three-way step before the sync merge (#195): compares both sides with the
 * state they last agreed on, so that only what a device really changed counts
 * as its change. Pure; hooks/useBackendSync.ts applies the result.
 */

/** Deep equality of JSON values: key order does not matter, an undefined field counts as absent. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameJson(v, b[i]));
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => sameJson(x[k], y[k]));
}

/**
 * Both lists with every one-sided change already settled, entry by entry:
 *  - unchanged here: the remote version on both sides, or gone if the remote deleted it;
 *  - unchanged there: the local version on both sides, or gone if it was deleted here;
 *  - new on one side, changed on both, or changed on one and deleted on the other:
 *    left as they are, for the two-way merge that follows (an edit outlives a deletion).
 * When in doubt an entry counts as changed, which is what the merge did without a base.
 */
export function settleOneSided<T>(base: readonly T[], local: readonly T[], remote: readonly T[], keyOf: (item: T) => string): { local: T[]; remote: T[] } {
  const was = new Map(base.map((item) => [keyOf(item), item]));
  const here = new Map(local.map((item) => [keyOf(item), item]));
  const there = new Map(remote.map((item) => [keyOf(item), item]));
  const unchanged = (item: T) => {
    const before = was.get(keyOf(item));
    return before !== undefined && sameJson(item, before);
  };
  return {
    local: local.flatMap((item) => {
      if (!unchanged(item)) return [item];
      const theirs = there.get(keyOf(item));
      return theirs === undefined ? [] : [theirs];
    }),
    remote: remote.flatMap((item) => {
      const mine = here.get(keyOf(item));
      // Unchanged here as well: nothing to settle, the remote version stands.
      if (!unchanged(item) || (mine !== undefined && unchanged(mine))) return [item];
      return mine === undefined ? [] : [mine];
    }),
  };
}

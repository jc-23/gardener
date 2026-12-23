/**
 * Good and unfavourable neighbours of a plant as the detail view shows them:
 * a pair counts when either plant names it (symmetric, as the companion page).
 */
import type { Plant } from "@/types/plant";

export interface PartnerEntry {
  id: string;
  /** Named in this plant's own list (editable here). */
  own: boolean;
  /** Plants that name the pair from their side (locked here). */
  from: string[];
}

export type PartnerSide = "good" | "bad";

/** Both sides, without the plant itself and unknown ids; a pair in both counts as good (as before). */
export function partnerEntries(plant: Plant, all: Plant[]): Record<PartnerSide, PartnerEntry[]> {
  const known = new Set(all.map((p) => p.id));
  const side = (ownList: string[], listOf: (p: Plant) => string[]): Map<string, PartnerEntry> => {
    const map = new Map<string, PartnerEntry>();
    const entry = (id: string) => map.get(id) ?? map.set(id, { id, own: false, from: [] }).get(id)!;
    for (const id of ownList) if (known.has(id) && id !== plant.id) entry(id).own = true;
    for (const p of all) if (p.id !== plant.id && listOf(p).includes(plant.id)) entry(p.id).from.push(p.id);
    return map;
  };
  const good = side(plant.companions, (p) => p.companions);
  const bad = side(plant.antagonists, (p) => p.antagonists);
  for (const id of good.keys()) bad.delete(id);
  return { good: [...good.values()], bad: [...bad.values()] };
}

/** The neighbours a copy of `plant` stores: also those only the other plant names, which does not know the copy's id. */
export function copiedPartners(plant: Plant, all: Plant[]): Pick<Plant, "companions" | "antagonists"> {
  const { good, bad } = partnerEntries(plant, all);
  return { companions: good.map((e) => e.id), antagonists: bad.map((e) => e.id) };
}

/** Whether `id` may not go on `side`: it is on the other side already, in the own draft list or from the other plant. */
export function blockedFor(side: PartnerSide, id: string, entries: Record<PartnerSide, PartnerEntry[]>, ownGood: string[], ownBad: string[]): boolean {
  const other: PartnerSide = side === "good" ? "bad" : "good";
  const ownOther = side === "good" ? ownBad : ownGood;
  return ownOther.includes(id) || entries[other].some((e) => e.id === id && e.from.length > 0);
}

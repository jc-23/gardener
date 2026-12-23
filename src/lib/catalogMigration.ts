/**
 * Tobi's own plants that became catalogue plants: every stored reference to the
 * old custom id moves to the catalogue id, and the own plant becomes an
 * override of the catalogue plant (only when it differs). Idempotent, so it may
 * run on every load path (store migration, sync pull, backup import).
 */
import type { AppStore } from "@/store";
import type { Bed } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { familyOf } from "@/data/plantFamilies";
import { changedFields } from "@/lib/plantEdit";
import plantsData from "@/data/plants.json";

const CATALOG = plantsData as Plant[];

/** Own plants with a fixed id → catalogue id. Pflücksalat has a generated id and is found by name. */
export const CATALOG_MOVES: Readonly<Record<string, string>> = {
  "custom-rhabarber": "rhubarb",
  "custom-zuckermelone": "melon",
  "custom-tagetes": "marigold",
  "custom-ringelblume": "calendula",
  "custom-palmkohl": "palm_kale",
};

/** The old own sugar melon becomes the variety of the general melon. */
const VARIETY_ON_MOVE: Readonly<Record<string, string>> = { "custom-zuckermelone": "Zuckermelone" };

const LEAF_LETTUCE_NAME = "pflücksalat";
const LEAF_LETTUCE_ID = "leaf_lettuce";
/** The catalogue got its Pflücksalat on 11 December 2026: an own one made later is meant as its own plant. */
const LEAF_LETTUCE_SINCE = Date.UTC(2026, 11, 11, 23);
/** Generated ids end in the time they were made. */
const madeBeforeMove = (id: string) => { const made = /-(\d{13})$/.exec(id); return !made || Number(made[1]) < LEAF_LETTUCE_SINCE; };
/** Own plants that are the old Pflücksalat, by name. */
const oldLeafLettuces = (customPlants: Plant[] | undefined) =>
  (customPlants ?? []).filter((p) => p.id.startsWith("custom-") && p.displayName?.trim().toLowerCase() === LEAF_LETTUCE_NAME && madeBeforeMove(p.id));

export type CatalogMigratable = Partial<Pick<AppStore,
  "gardens" | "tasks" | "harvests" | "journalEntries" | "seeds" | "pantryItems" | "pests" | "customPlants" | "seasonArchives">>;

/** Old id → new id, including the one own plant named Pflücksalat (by name, or by its id pattern once it is gone). */
function movesFor(customPlants: Plant[] | undefined): Map<string, string> {
  const moves = new Map(Object.entries(CATALOG_MOVES));
  const leaf = oldLeafLettuces(customPlants);
  if (leaf.length === 1) moves.set(leaf[0].id, LEAF_LETTUCE_ID);
  return moves;
}

/** The catalogue id for an old own-plant id, without knowing the own plants (share links). */
export function movedCatalogId(id: string): string | undefined {
  return movedId(id, new Map(Object.entries(CATALOG_MOVES)), false);
}

/** Ids of plantings from a sync whose own plant is gone: `custom-pflücksalat-<n>`. */
function movedId(id: string, moves: Map<string, string>, leafAmbiguous: boolean): string | undefined {
  const to = moves.get(id);
  if (to) return to;
  if (!leafAmbiguous && /^custom-pflücksalat-\d+$/.test(id) && madeBeforeMove(id)) return LEAF_LETTUCE_ID;
  return undefined;
}

/**
 * Values the own-plant form writes on every save, even untouched: an own plant without the field reads
 * like this. They say nothing about Tobi's choice, so the catalogue value counts.
 */
const FORM_DEFAULTS: Partial<Record<keyof Plant, unknown>> = { propagation: "seed", harvestEndsAtFrost: true, harvestContinuous: false };

/** Tobi's values over the catalogue plant: what he left empty comes from the catalogue. */
function asOverride(own: Plant, base: Plant): Plant | undefined {
  const mine: Partial<Plant> = {};
  for (const [key, value] of Object.entries(own) as [keyof Plant, unknown][]) {
    // The catalogue's new symbol and colour replace the stand-ins (emoji) of the own plant.
    if (key === "id" || key === "displayName" || key === "icon" || key === "color" || value === undefined) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    if (key in FORM_DEFAULTS && FORM_DEFAULTS[key] === value) continue;
    (mine as Record<string, unknown>)[key] = value;
  }
  const catalogue: Plant = { ...base, family: base.family ?? familyOf(base.id) };
  // "Sonstige" was only chosen because the family is required and the right one did not exist yet.
  const family = mine.family && mine.family !== "other" ? mine.family : catalogue.family;
  const merged: Plant = { ...catalogue, ...mine, family, id: base.id };
  return Object.keys(changedFields(catalogue, merged)).length ? merged : undefined;
}

/**
 * Rewrites old custom ids to catalogue ids everywhere the state names a plant.
 * Returns `state` itself when there was nothing to do.
 */
export function migrateCatalogIds<T extends CatalogMigratable>(state: T, catalog: Plant[] = CATALOG): T {
  const moves = movesFor(state.customPlants);
  const leafAmbiguous = oldLeafLettuces(state.customPlants).length > 1;
  let changed = false;
  const to = (id: string | undefined) => (id === undefined ? undefined : movedId(id, moves, leafAmbiguous));

  /** `withVariety`: plantings and seeds carry a variety; the moved melon gets "Zuckermelone" there. */
  const withPlant = <X extends { plantId?: string; variety?: string }>(items: X[] | undefined, withVariety = false): X[] | undefined => {
    if (!items) return items;
    let any = false;
    const out = items.map((item) => {
      const next = to(item.plantId);
      if (!next) return item;
      any = true;
      const variety = withVariety ? item.variety ?? VARIETY_ON_MOVE[item.plantId!] : undefined;
      return { ...item, plantId: next, ...(variety ? { variety } : {}) };
    });
    if (!any) return items;
    changed = true;
    return out;
  };

  const beds = (list: Bed[]): Bed[] => {
    let any = false;
    const out = list.map((bed) => {
      let cellsChanged = false;
      const cells = bed.cells.map((cell) => {
        let next = cell;
        const moved = withPlant([cell], true);
        if (moved && moved[0] !== cell) { next = moved[0]; cellsChanged = true; }
        // Plant groups (fork): members name plants too.
        const group = (next as { group?: { members?: Array<{ plantId: string; variety?: string }> } }).group;
        const members = withPlant(group?.members, true);
        if (group && members && members !== group.members) {
          next = { ...next, group: { ...group, members } } as typeof cell;
          cellsChanged = true;
        }
        return next;
      });
      if (!cellsChanged) return bed;
      any = true;
      return { ...bed, cells };
    });
    if (any) changed = true;
    return any ? out : list;
  };

  const next: T = { ...state };
  if (state.gardens) next.gardens = state.gardens.map((g) => { const b = beds(g.beds); return b === g.beds ? g : { ...g, beds: b }; });
  if (state.seasonArchives) next.seasonArchives = state.seasonArchives.map((a) => { const b = beds(a.beds); return b === a.beds ? a : { ...a, beds: b }; });
  if (state.tasks) next.tasks = withPlant(state.tasks)!;
  if (state.harvests) next.harvests = withPlant(state.harvests)!;
  if (state.journalEntries) next.journalEntries = withPlant(state.journalEntries)!;
  if (state.seeds) next.seeds = withPlant(state.seeds, true)!;
  if (state.pantryItems) next.pantryItems = withPlant(state.pantryItems)!;
  if (state.pests) next.pests = withPlant(state.pests)!;

  if (state.customPlants) {
    const byId = new Map(catalog.map((p) => [p.id, p]));
    const remap = (ids: string[] | undefined) => {
      if (!ids?.some((id) => to(id))) return ids;
      return [...new Set(ids.map((id) => to(id) ?? id))];
    };
    const existing = new Set(state.customPlants.map((p) => p.id));
    const plants: Plant[] = [];
    let any = false;
    for (const p of state.customPlants) {
      const newId = moves.get(p.id);
      const companions = remap(p.companions);
      const antagonists = remap(p.antagonists);
      let plant = companions === p.companions && antagonists === p.antagonists ? p : { ...p, companions: companions!, antagonists: antagonists! };
      if (plant !== p) any = true;
      if (!newId) { plants.push(plant); continue; }
      any = true;
      const base = byId.get(newId);
      if (!base || existing.has(newId)) continue; // an override already exists: it wins
      const override = asOverride(plant, base);
      if (override) { plant = override; plants.push(plant); existing.add(newId); }
    }
    if (any) { next.customPlants = plants; changed = true; }
  }

  return changed ? next : state;
}

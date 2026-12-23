import { useStore } from "@/store";
import { buildExportData, type GardenerExport } from "@/lib/dataExport";
import { normalizeFreeBedEdges } from "@/lib/blocks";
import { migrateCatalogIds, type CatalogMigratable } from "@/lib/catalogMigration";
import type { Garden } from "@/types/garden";

/**
 * What a device sends to the backend, and how it tells whether anything has
 * changed since both sides last agreed. The hook does the talking
 * (hooks/useBackendSync.ts); the decisions live here.
 */

export type Snapshot = Record<string, unknown>;

/** The last state this device and a server agreed on. Persisted, so it survives a reload. */
export interface SyncBase {
  url: string;
  savedAt: string;
  /** fingerprint() of this device's payload at that moment. */
  fingerprint: string;
}

const COLLECTION_KEYS = [
  "gardens", "tasks", "harvests", "journalEntries", "expenses", "seeds",
  "soilTests", "amendments", "pests", "waterEntries", "animals",
  "animalProducts", "feedEntries", "healthEvents", "pantryItems",
  "customPlants", "seasonArchives",
] as const;

const SETTINGS_KEYS = [
  "locale", "lastFrostDate", "gridCellSizeCm", "locationLat", "locationLon",
  "locationName", "locationRegion", "theme", "alerts", "advancedFeatures",
] as const;

export function buildPayload(): Snapshot {
  const state = useStore.getState() as unknown as Snapshot;
  const payload: Snapshot = {};
  for (const key of COLLECTION_KEYS) payload[key] = state[key];
  payload.settings = Object.fromEntries(SETTINGS_KEYS.map((k) => [k, state[k]]));
  return payload;
}

/** JSON with sorted object keys and without undefined, so equal content gives equal text. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** Short hash of the content (cyrb53 plus length). Not cryptographic: it only answers "still the same?". */
export function fingerprint(value: unknown): string {
  const text = canonical(value);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${text.length}-${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

/** The synced part of what the server returned, without savedAt and the like. */
export function syncedPart(data: Snapshot): Snapshot {
  const part: Snapshot = {};
  for (const key of COLLECTION_KEYS) part[key] = data[key];
  part.settings = data.settings;
  return part;
}

/** Whether the device holds any records at all. Settings alone do not count: every new device has them. */
export function hasOwnData(payload: Snapshot): boolean {
  return COLLECTION_KEYS.some((key) => Array.isArray(payload[key]) && payload[key].length > 0);
}

export type PullDecision =
  /** Same content on both sides: only note the agreement. */
  | "agree"
  | "idle"
  | "push"
  | "adopt"
  /** Both sides changed, or two states that never met: only the user can tell. */
  | "conflict";

export function decidePull(input: {
  serverSavedAt: string | null;
  serverFingerprint: string;
  base: Omit<SyncBase, "url"> | null;
  localFingerprint: string;
  hasData: boolean;
}): PullDecision {
  const { serverSavedAt, serverFingerprint, base, localFingerprint, hasData } = input;
  if (!serverSavedAt) return hasData ? "push" : "idle";
  if (serverFingerprint === localFingerprint) return "agree";
  if (!base) return hasData ? "conflict" : "adopt";
  const changedHere = localFingerprint !== base.fingerprint;
  if (serverSavedAt === base.savedAt) return changedHere ? "push" : "idle";
  return changedHere ? "conflict" : "adopt";
}

/** Replaces this device's state with the server's, deletions included. */
export function adoptSnapshot(data: Snapshot): void {
  const state = useStore.getState() as unknown as Snapshot;
  const updates: Snapshot = {};
  for (const key of COLLECTION_KEYS) {
    if (Array.isArray(data[key])) updates[key] = data[key];
  }
  const settings = data.settings;
  if (settings && typeof settings === "object") {
    for (const key of SETTINGS_KEYS) {
      const value = (settings as Snapshot)[key];
      if (value !== undefined && value !== null) updates[key] = value;
    }
  }

  // Free-bed plantings from before the edge rule come into the bed (same array when nothing changes).
  if (Array.isArray(updates.gardens)) updates.gardens = normalizeFreeBedEdges(updates.gardens as Garden[]);

  // Old own-plant ids (another device, an old snapshot) move to the catalogue ids. The own plants
  // already here count too: a pull with plantings only still finds Pflücksalat by its name.
  const ids = ["gardens", "tasks", "harvests", "journalEntries", "seeds", "pantryItems", "pests", "customPlants", "seasonArchives"] as const;
  const before = Object.fromEntries(ids.map((k) => [k, k in updates ? updates[k] : state[k]])) as CatalogMigratable;
  const after = migrateCatalogIds(before);
  if (after !== before) for (const k of ids) if (after[k] !== before[k]) updates[k] = after[k];

  useStore.setState(updates);
}

/** A server state as a backup file, so either side of a conflict can be kept. */
export function snapshotAsExport(data: Snapshot): GardenerExport {
  const own = buildExportData();
  const collections = Object.fromEntries(COLLECTION_KEYS.map((key) => [key, Array.isArray(data[key]) ? data[key] : []]));
  return {
    ...own,
    data: { ...own.data, ...collections, settings: { ...own.data.settings, ...(data.settings as object | undefined) } },
  };
}

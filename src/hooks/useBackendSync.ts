import { useEffect, useRef, useState, useCallback } from "react";
import { useStore } from "@/store";
import { isCurrency, isUnitSystem } from "@/lib/units";
import { isPlanTaskMode } from "@/store/settingsSlice";
import { dedupeIds, mergeGardenStates, mergePlantings, normalizeGardens } from "@/lib/plantings";
import { bedIntercrops, withIntercrops } from "@/lib/layers";
import { plantMapOf } from "@/lib/plantCatalog";
import { freezeForPlantChange } from "@/lib/spacingFreeze";
import type { Plant } from "@/types/plant";
import { dedupeRunEntries } from "@/lib/waterEntries";
import { hashString } from "@/lib/hash";
import { sameJson, settleOneSided } from "@/lib/syncMerge";
import { scheduleMediaAfterPull, scheduleMediaAfterPush } from "@/lib/mediaSync";
import { backendFetch, HEALTH_PATH, isBackendAuthBlocked, useBackendAuthState, type BackendAuthState } from "@/lib/backendFetch";
import { subscribeSyncToken, tokenFor, useSyncToken } from "@/lib/syncToken";
import type { Garden, SeasonArchive } from "@/types/garden";
import type { Task } from "@/types/task";

/**
 * Sync semantics
 *
 * The backend keeps one snapshot of the whole state and counts its saves, so
 * this is a single-user sync where a push must build on the current snapshot:
 *
 *  - On connect the device pulls first. If it has no unsynced local changes it
 *    adopts the server snapshot wholesale, which is what makes deletions and
 *    edits from another device arrive at all.
 *  - If both sides changed since the last agreement, nothing is thrown away:
 *    the collections are merged by id (local wins on conflict) and the caller
 *    is told the merge was partial. Gardens on both sides merge per planting
 *    (lib/plantings.ts mergeGarden: beds unioned, local bed fields, the newer
 *    planting wins). Season archives have no id and merge by gardenId + season.
 *  - Settings in that merge take the server's value.
 *  - While the app stays open, that merge has a base: the state this device last
 *    saw on the server (lib/syncMerge.ts). What was not changed here comes from
 *    the server, deletions included, and what only this device changed stays, a
 *    setting too. What both changed follows the two-way rules above (collections:
 *    the local copy; gardens: per planting, the newer one; settings: the
 *    server's value), exactly as without a base.
 *    The base lives in memory only and counts only for the connection and the
 *    `lastSyncedHash` it was recorded with; without it (the first pull after a
 *    reload) the merge is two-way, and a deletion can come back.
 *  - Remote gardens and archives are normalised (lib/plantings.ts) in both
 *    modes: a snapshot from an older client carries cells without plantings.
 *  - After a successful pull or push both sides agree on `savedAt`, which is
 *    stored as `lastSyncedAt`, with a fingerprint of that state in
 *    `lastSyncedHash`. Both are persisted: a reload must not make an unchanged
 *    device count as changed, or it would merge and push its old state (#195).
 *    When the server has not moved on but the fingerprint differs, the changes
 *    made here that never went out are pushed right after the pull.
 *  - Intercrops (docs/design/intercropping.md §5.2): every snapshot says which
 *    bed fields its writer knows (`caps`). A snapshot without "intercrops" in
 *    `caps` comes from an older build, whose merge drops remote intercrops; it is
 *    never authoritative for them, so adopting it unions them with the local
 *    ones, and the union is pushed back.
 *
 * Deletions propagate because the server treats each pushed snapshot as
 * authoritative and drops rows the snapshot no longer contains.
 *
 * Every push names the server state it builds on (`base`: revision and savedAt
 * of the last pull or push). When another device has saved since, the server
 * answers 409 and stores nothing; this device pulls, merges and pushes again, at
 * most MAX_PUSH_ATTEMPTS times. A backend that sends no revision gets no base
 * and stores every push. Only one push runs at a time: an edit made meanwhile
 * goes out right after it, with the base it returned.
 *
 * Every request goes through lib/backendFetch.ts, which adds the sync token
 * entered for this backend URL (Settings → Sync, lib/syncToken.ts). A 401
 * pauses pulls and pushes (and the media sync) for that URL and token; `auth`
 * says why. A new token is a new connection: health is checked and the pull
 * runs again at once.
 *
 * A connection counts as pulled only once its pull has succeeded; until then
 * nothing is pushed. An edit made while the pull is under way is pushed after
 * it (merged into what arrived), never before it: the server drops rows a
 * push does not contain, so a push ahead of the pull would delete them.
 * A failed pull is tried again with the next health check (30 s).
 *
 * Site images travel separately (lib/mediaSync.ts, property-map.md §15.3):
 * after every successful pull the images this device lacks are fetched, and
 * after every pull and push the ones the server lacks are uploaded, in the
 * background and without touching the sync outcome.
 */

const currentGardens = () => useStore.getState().gardens;
const connectionKeyOf = (url: string, token: string) => `${url}\n${token}`;

const COLLECTION_KEYS = [
  "gardens", "tasks", "harvests", "journalEntries", "expenses", "seeds",
  "soilTests", "amendments", "pests", "waterEntries", "animals",
  "animalProducts", "feedEntries", "healthEvents", "pantryItems",
  "customPlants", "seasonArchives",
] as const;

const SETTINGS_KEYS = [
  "locale", "lastFrostDate", "gridCellSizeCm", "locationLat", "locationLon",
  "locationName", "locationRegion", "theme", "alerts", "unitSystem", "currency", "planTaskMode",
  // siteHintDismissed is not here: a dismissed hint belongs to the device (property-map.md §11 item 4).
  "showSiteImageOnDashboard",
] as const;

export type SyncOutcome =
  | { kind: "idle" }
  | { kind: "adopted" }
  | { kind: "pushed" }
  | { kind: "merged"; reason: "both-changed" }
  /** too-large: the server refused the snapshot with 413 (backend BODY_LIMITS.sync). */
  | { kind: "failed"; reason?: "too-large" };

/** How often one push is sent while the server keeps answering 409; then it counts as failed until the next edit. */
const MAX_PUSH_ATTEMPTS = 3;

/** How long a sync request (pull or push) may take before it counts as failed. */
export const SYNC_REQUEST_TIMEOUT_MS = 30_000;

/**
 * A signal that aborts with `signal` or after `ms`, whichever comes first, and
 * `done` to stop the clock once the answer has been read. A request that never
 * settles (a half-open connection after a network switch) must not hold the
 * push queue until a reload. Built on setTimeout rather than AbortSignal.any,
 * which older WebViews lack. Exported for tests.
 */
export function limitedSignal(signal: AbortSignal | undefined, ms: number): { signal: AbortSignal; done: () => void } {
  const limit = new AbortController();
  const follow = () => limit.abort(signal?.reason);
  const timer = setTimeout(() => limit.abort(new DOMException("The sync request timed out", "TimeoutError")), ms);
  if (signal?.aborted) follow();
  else signal?.addEventListener("abort", follow, { once: true });
  return {
    signal: limit.signal,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", follow);
    },
  };
}

/** The server state a connection last pulled or pushed: what its next push builds on. */
interface ServerState {
  connection: string;
  revision: number | null;
  savedAt: string | null;
  /** Its content, the base of the next merge, and the `lastSyncedHash` it belongs to. */
  content: Record<string, unknown> | null;
  hash: string | null;
}

/** `revision` is null for a backend from before revisions: it gets no base. */
function serverStateOf(connection: string, answer: { revision?: unknown; savedAt?: unknown }, content: Record<string, unknown> | null, hash: string | null): ServerState {
  return {
    connection, content, hash,
    revision: typeof answer.revision === "number" ? answer.revision : null,
    savedAt: typeof answer.savedAt === "string" ? answer.savedAt : null,
  };
}

/** The outcome of a push the server answered with an error status (exported for tests). */
export function failedPush(status: number): SyncOutcome {
  return status === 413 ? { kind: "failed", reason: "too-large" } : { kind: "failed" };
}

/**
 * After a 413 only a smaller snapshot can succeed: resending one of the refused
 * size or larger with every edit would upload megabytes for nothing. A new
 * URL, a new token or a reconnect tries again whatever the size. Exported for tests.
 */
export function canRetryPush(bytes: number, refusedBytes: number | null): boolean {
  return refusedBytes === null || bytes < refusedBytes;
}

/**
 * What this build's snapshots declare they carry beyond the collections: a writer
 * without "intercrops" drops remote `Bed.intercrops` in its merges. Older builds
 * send no `caps` at all (their buildPayload lists only their own keys). Never
 * persisted, never exported.
 */
export const SYNC_CAPS = ["intercrops"] as const;

/** What a push sends (exported for tests). */
export function buildPayload() {
  const state = useStore.getState() as unknown as Record<string, unknown>;
  const payload: Record<string, unknown> = {};
  for (const key of COLLECTION_KEYS) payload[key] = state[key];
  payload.settings = Object.fromEntries(SETTINGS_KEYS.map((k) => [k, state[k]]));
  payload.caps = [...SYNC_CAPS];
  return payload;
}

/** An open plan task nobody touched: generated, so regenerated or refreshed at start. */
const untouchedPlanTask = (t: Task) => t.source === "plan" && !t.completedDate && !t.userEdited;

/**
 * Fingerprint of a payload as agreed with one backend, to tell after a reload
 * whether this device has unsynced changes. The URL is part of it, so another
 * backend's snapshot is merged, never adopted over data it has not seen.
 *
 * Open plan tasks nobody edited are generated at start (lib/planTasks.ts
 * syncPlanTasks), before or after the pull, with titles and dates of the day:
 *  - in "auto" mode every device creates them itself, so they are left out;
 *  - in the other modes none are created at start, but one the user accepted
 *    from the suggestions has the same shape and is a real change. It counts by
 *    id, so a refreshed title or date does not.
 * `body` is `JSON.stringify(payload)` when the caller already built it; it is
 * used as is when no task needs leaving out or reducing. Exported for tests.
 */
export function syncFingerprint(backendUrl: string, payload: Record<string, unknown>, body?: string): string {
  const tasks = payload.tasks as Task[];
  if (!tasks.some(untouchedPlanTask)) return hashString(`${backendUrl}\n${body ?? JSON.stringify(payload)}`);
  const auto = (payload.settings as { planTaskMode?: unknown } | undefined)?.planTaskMode === "auto";
  const counted = auto
    ? tasks.filter((t) => !untouchedPlanTask(t))
    : tasks.map((t) => (untouchedPlanTask(t) ? { id: t.id, gardenId: t.gardenId } : t));
  return hashString(`${backendUrl}\n${JSON.stringify({ ...payload, tasks: counted })}`);
}

/**
 * Whether the snapshot's writer knows intercrops. `caps` comes from the server
 * and is untrusted: anything but an array that includes "intercrops" counts as an
 * older writer, which only ever leads to the safe union (exported for tests).
 */
export function writerKnowsIntercrops(data: Record<string, unknown>): boolean {
  return Array.isArray(data.caps) && data.caps.includes("intercrops");
}

/**
 * Adopted gardens with the local intercrops unioned in, for a snapshot from an
 * older writer (design intercropping §5.2): every bed on both sides gets
 * withIntercrops(bed, mergePlantings(local, remote)) (fitted to the adopted bed,
 * capped, stray grownAs removed), then dedupeIds over the result. `restored`:
 * the union added or changed an intercrop. Everything else stays adopted.
 */
export function unionIntercrops(adopted: Garden[], local: Garden[]): { gardens: Garden[]; restored: boolean } {
  const localBeds = new Map<string, Garden["beds"][number]>();
  for (const g of local) for (const b of g.beds) if (bedIntercrops(b).length > 0) localBeds.set(`${g.id}\u0000${b.id}`, b);
  if (localBeds.size === 0) return { gardens: adopted, restored: false };
  let touched = false;
  const unioned = adopted.map((g) => {
    let changed = false;
    const beds = g.beds.map((b) => {
      const mine = localBeds.get(`${g.id}\u0000${b.id}`);
      if (!mine) return b;
      changed = true;
      return withIntercrops(b, mergePlantings(bedIntercrops(mine), bedIntercrops(b)));
    });
    if (!changed) return g;
    touched = true;
    return { ...g, beds };
  });
  if (!touched) return { gardens: adopted, restored: false };
  const gardens = dedupeIds(unioned);
  const before = new Map<string, string>();
  for (const g of adopted) for (const b of g.beds) before.set(`${g.id}\u0000${b.id}`, JSON.stringify(bedIntercrops(b)));
  const restored = gardens.some((g) => g.beds.some((b) => {
    const was = before.get(`${g.id}\u0000${b.id}`);
    return was !== undefined && was !== JSON.stringify(bedIntercrops(b));
  }));
  return { gardens, restored };
}

type Identified = { id: string };
const idOf = (item: Identified) => item.id;
const archiveKey = (a: SeasonArchive) => `${a.gardenId}\u0000${a.season}`;

function mergeById(local: Identified[], remote: Identified[]): Identified[] {
  const known = new Set(local.map((item) => item.id));
  return [...local, ...remote.filter((item) => !known.has(item.id))];
}

/**
 * Applies a pulled snapshot (exported for tests). `restored`: an adopt unioned
 * intercrops the snapshot's older writer had dropped, so this device must push
 * them back (the caller then does not treat the adopted state as already pushed).
 * `base`, for a merge: the state both sides last agreed on (lib/syncMerge.ts).
 */
export function applySnapshot(data: Record<string, unknown>, mode: "adopt" | "merge", base: Record<string, unknown> | null = null): { restored: boolean } {
  const state = useStore.getState() as unknown as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  for (const key of COLLECTION_KEYS) {
    if (key === "gardens" || key === "seasonArchives") continue;
    const remote = data[key];
    if (!Array.isArray(remote)) continue;
    const local = state[key];
    if (!Array.isArray(local)) continue;
    const sides = { local: local as Identified[], remote: remote as Identified[] };
    const before = base?.[key];
    const settled = Array.isArray(before) ? settleOneSided(before as Identified[], sides.local, sides.remote, idOf) : sides;
    const merged = mode === "adopt" ? remote : mergeById(settled.local, settled.remote);
    // Two devices that logged the same irrigation run: one entry (the older) after the merge.
    updates[key] = key === "waterEntries" ? dedupeRunEntries(merged as Identified[]) : merged;
  }

  // Gardens and archives together: archives are converted into the gardens' history.
  const remoteGardens = Array.isArray(data.gardens) ? data.gardens : undefined;
  const remoteArchives = Array.isArray(data.seasonArchives) ? data.seasonArchives : undefined;
  let restored = false;
  if (remoteGardens || remoteArchives) {
    const localGardens = state.gardens as Garden[];
    const localArchives = state.seasonArchives as SeasonArchive[];
    let normalized: { gardens: Garden[]; archives: SeasonArchive[] };
    if (mode === "adopt") {
      normalized = normalizeGardens(remoteGardens ?? localGardens, remoteArchives ?? localArchives);
      if (remoteGardens && !writerKnowsIntercrops(data)) {
        const union = unionIntercrops(normalized.gardens, localGardens);
        normalized = { ...normalized, gardens: union.gardens };
        restored = union.restored;
      }
    } else {
      // Plants that arrive with the merge (an adjusted catalog plant from the other device)
      // must not move this device's history: freeze it first, on this device's own
      // gardens and archives only. The other device froze its history when it changed
      // the plant. A garden the freeze changed gets a new updatedAt, so the settle
      // below counts it as changed here and leaves it to the two-way merge.
      let mine = freezeForPlantChange(
        (state.customPlants ?? []) as Plant[], (updates.customPlants ?? state.customPlants ?? []) as Plant[],
        localGardens, localArchives, state.gridCellSizeCm as number, new Date().toISOString(),
      );
      let theirs: { gardens: Garden[] | undefined; archives: SeasonArchive[] | undefined } = { gardens: remoteGardens, archives: remoteArchives };
      // Not for a snapshot from an older writer: a bed without intercrops there is no deletion.
      if (base && remoteGardens && remoteArchives && Array.isArray(base.gardens) && Array.isArray(base.seasonArchives) && writerKnowsIntercrops(data)) {
        const remote = normalizeGardens(remoteGardens as Garden[], remoteArchives as SeasonArchive[]);
        const gardens = settleOneSided(base.gardens as Garden[], mine.gardens, remote.gardens, idOf);
        const archives = settleOneSided(base.seasonArchives as SeasonArchive[], mine.archives, remote.archives, archiveKey);
        mine = { gardens: gardens.local, archives: archives.local };
        theirs = { gardens: gardens.remote, archives: archives.remote };
      }
      // Gardens on both sides merge per planting (mergeGarden); archives merge
      // by gardenId-season and are mapped into the merged gardens.
      // This device's cell size and plants, for the grid rule's size race (design plant-counts §6.3).
      normalized = mergeGardenStates(
        mine,
        theirs,
        Date.now(),
        state.gridCellSizeCm as number,
        plantMapOf((updates.customPlants ?? state.customPlants ?? []) as Plant[]),
      );
    }
    if (remoteGardens) updates.gardens = normalized.gardens;
    updates.seasonArchives = normalized.archives;
  }

  const settings = data.settings;
  if (settings && typeof settings === "object") {
    const before = base?.settings as Record<string, unknown> | undefined;
    for (const key of SETTINGS_KEYS) {
      const value = (settings as Record<string, unknown>)[key];
      if (value === undefined || value === null) continue;
      // Changed only here: stays. Changed on both sides: the server's value, as
      // without a base, so a reload in between does not change the outcome.
      if (before && key in before && !sameJson(state[key], before[key]) && sameJson(value, before[key])) continue;
      // A snapshot from another app version may carry a value this one does not know.
      if (key === "unitSystem" && !isUnitSystem(value)) continue;
      if (key === "currency" && !isCurrency(value)) continue;
      if (key === "planTaskMode" && !isPlanTaskMode(value)) continue;
      if (key === "showSiteImageOnDashboard" && typeof value !== "boolean") continue;
      updates[key] = value;
    }
  }

  // Undo snapshots taken before this point would overwrite what just arrived (hooks/useUndo.ts guardUndo).
  updates.syncEpoch = ((state.syncEpoch as number | undefined) ?? 0) + 1;
  useStore.setState(updates);
  return { restored };
}

export function useBackendSync() {
  const backendUrl = useStore((s) => s.backendUrl);
  const token = useSyncToken(backendUrl);
  const auth: BackendAuthState = useBackendAuthState(backendUrl);
  const authBlocked = auth === "required" || auth === "rejected";
  // Health per URL, so clearing or changing the URL needs no reset in the effect.
  const [health, setHealth] = useState<{ url: string; ok: boolean } | null>(null);
  const connected = !!backendUrl && health?.url === backendUrl && health.ok;
  const [syncing, setSyncing] = useState(false);
  const [outcome, setOutcome] = useState<SyncOutcome>({ kind: "idle" });
  const lastPushedRef = useRef<string | null>(null);
  const serverStateRef = useRef<ServerState | null>(null);
  /** A push (with its retries after a 409) is under way. */
  const pushingRef = useRef(false);
  /** UTF-8 size of the last snapshot the server refused with 413, until a push succeeds or the connection changes. */
  const refusedBytesRef = useRef<number | null>(null);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The URL and token of the connection whose pull has succeeded; pushes wait for it. */
  const pulledForRef = useRef<string | null>(null);
  /** The connection whose pull is under way. */
  const pullingForRef = useRef<string | null>(null);
  /** A push was asked for before the pull or the running push finished: it runs right after it. */
  const pushWantedRef = useRef(false);
  const pushNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!backendUrl) return;

    let cancelled = false;
    const checkHealth = async () => {
      try {
        const res = await backendFetch(backendUrl, HEALTH_PATH, { signal: AbortSignal.timeout(3000) });
        if (!cancelled) setHealth({ url: backendUrl, ok: res.ok });
      } catch {
        if (!cancelled) setHealth({ url: backendUrl, ok: false });
      }
    };

    checkHealth();
    const interval = setInterval(checkHealth, 30000);
    // A new token is checked at once, not with the next tick: a new health result also lets
    // the pull below run for the new connection.
    const unsubscribe = subscribeSyncToken(() => void checkHealth());
    return () => {
      cancelled = true;
      clearInterval(interval);
      unsubscribe();
    };
  }, [backendUrl]);

  /** `signal`: the connection a push runs for; the pull stops with it. */
  const pullFromBackend = useCallback(async (signal?: AbortSignal): Promise<SyncOutcome> => {
    if (!backendUrl || isBackendAuthBlocked(backendUrl)) return { kind: "idle" };
    const key = connectionKeyOf(backendUrl, tokenFor(backendUrl));
    const pulled = (result: SyncOutcome) => {
      setOutcome(result);
      pulledForRef.current = key;
      if (pushWantedRef.current) {
        pushWantedRef.current = false;
        pushNowRef.current?.();
      }
      return result;
    };
    setSyncing(true);
    const limit = limitedSignal(signal, SYNC_REQUEST_TIMEOUT_MS);
    try {
      const res = await backendFetch(backendUrl, "/api/sync", { signal: limit.signal });
      if (!res.ok) throw new Error(`sync responded ${res.status}`);
      const data = (await res.json()) as Record<string, unknown>;
      limit.done();

      const serverSavedAt = typeof data.savedAt === "string" ? data.savedAt : null;
      const { lastSyncedAt, lastSyncedHash, setLastSynced } = useStore.getState();
      // Media follow the snapshot once it has been applied (they read the gardens when they run).
      const syncMedia = () => void scheduleMediaAfterPull(backendUrl, serverSavedAt, currentGardens);

      const known = serverStateRef.current?.connection === key ? serverStateRef.current : null;
      // What is on the server now; each way out below says which content the next merge compares with.
      const arrived = (content: Record<string, unknown> | null, hash: string | null) => {
        serverStateRef.current = serverStateOf(key, data, content, hash);
      };
      // Two saves can share a millisecond: once this session knows the revision, it decides too.
      const sameRevision = known === null || known.revision === null || known.revision === data.revision;

      // Nothing on the server yet, or we already agree with what is there.
      if (!serverSavedAt || (serverSavedAt === lastSyncedAt && sameRevision)) {
        // Changes made here that never went out (closed before the push, or an
        // adopt that restored intercrops) go out now, not with the next edit.
        if (serverSavedAt && syncFingerprint(backendUrl, buildPayload()) !== lastSyncedHash) pushWantedRef.current = true;
        arrived(serverSavedAt ? data : null, lastSyncedHash);
        const result = pulled({ kind: "idle" });
        syncMedia();
        return result;
      }

      // The server moved on. Did we, too?
      const localChanged = lastSyncedAt !== null && syncFingerprint(backendUrl, buildPayload()) !== lastSyncedHash;

      if (localChanged) {
        // A base from before the hash was dropped or from another agreement must not decide anything.
        const base = known && known.hash !== null && known.hash === lastSyncedHash ? known.content : null;
        applySnapshot(data, "merge", base);
        arrived(data, lastSyncedHash);
        lastPushedRef.current = null; // the server has moved on: the merge goes out even if it equals our last push
        const result = pulled({ kind: "merged", reason: "both-changed" });
        syncMedia();
        return result;
      }

      const { restored } = applySnapshot(data, "adopt");
      const agreedPayload = buildPayload();
      const agreed = JSON.stringify(agreedPayload);
      // Intercrops an older writer dropped were restored: "" makes the next push go out,
      // so the server snapshot carries them (and caps) again (design intercropping §5.2).
      // The hash stays unknown until then, so a reload before that push merges.
      const hash = restored ? null : syncFingerprint(backendUrl, agreedPayload, agreed);
      setLastSynced(serverSavedAt, hash);
      arrived(restored ? null : agreedPayload, hash);
      lastPushedRef.current = restored ? "" : agreed;
      const result = pulled({ kind: "adopted" });
      syncMedia();
      return result;
    } catch {
      const result: SyncOutcome = { kind: "failed" };
      // Aborted with its connection: the next one reports for itself.
      if (!signal?.aborted) setOutcome(result);
      return result;
    } finally {
      limit.done();
      setSyncing(false);
    }
  }, [backendUrl]);

  // Pull once per connection (URL and token), before the first push, so a fresh
  // device picks up what is already on the server instead of overwriting it.
  // A 401 is not retried: the next attempt comes with the next token (or a retry
  // from Settings). Any other failure is retried with the next health result.
  const connectionKey = backendUrl ? connectionKeyOf(backendUrl, token) : null;
  useEffect(() => {
    if (!connectionKey || health?.url !== backendUrl || !health.ok || authBlocked) return;
    if (pulledForRef.current === connectionKey || pullingForRef.current === connectionKey) return;
    pullingForRef.current = connectionKey;
    void pullFromBackend().finally(() => {
      if (pullingForRef.current === connectionKey) pullingForRef.current = null;
    });
  }, [health, backendUrl, connectionKey, authBlocked, pullFromBackend]);

  // A new connection (URL or token) may accept what the last one refused.
  useEffect(() => {
    refusedBytesRef.current = null;
  }, [backendUrl, token]);

  useEffect(() => {
    if (!backendUrl) return;
    refusedBytesRef.current = null; // so may the same one after it was lost

    const connection = new AbortController();

    const push = async () => {
      if (isBackendAuthBlocked(backendUrl)) return; // paused until the token changes
      // Never before the pull, and never two at once: it runs once the pull or the running push is done.
      if (pulledForRef.current !== connectionKeyOf(backendUrl, tokenFor(backendUrl)) || pushingRef.current) {
        pushWantedRef.current = true;
        return;
      }
      pushingRef.current = true;
      try {
        let attempts = 0;
        do {
          pushWantedRef.current = false;
          if ((await send()) !== "conflict") {
            attempts = 0;
            continue;
          }
          if (++attempts >= MAX_PUSH_ATTEMPTS) {
            setOutcome({ kind: "failed" });
            break;
          }
          if (connection.signal.aborted || (await pullFromBackend(connection.signal)).kind === "failed") break;
          pushWantedRef.current = true; // what the merge made, on the new base
        } while (pushWantedRef.current && !connection.signal.aborted);
      } finally {
        pushingRef.current = false;
        // The connection changed meanwhile: what is still to send belongs to the next one.
        if (connection.signal.aborted && pushWantedRef.current) pushNowRef.current?.();
      }
    };

    /** Sends the current state once, unless the server has it already. */
    const send = async (): Promise<"done" | "conflict"> => {
      const key = connectionKeyOf(backendUrl, tokenFor(backendUrl));
      if (isBackendAuthBlocked(backendUrl)) return "done";
      const payload = buildPayload();
      const body = JSON.stringify(payload);
      if (body === lastPushedRef.current) return "done";
      const bytes = new TextEncoder().encode(body).length;
      if (!canRetryPush(bytes, refusedBytesRef.current)) return "done"; // still too large: the outcome stays "too-large"

      const known = serverStateRef.current?.connection === key ? serverStateRef.current : null;
      const base = known?.revision != null ? { revision: known.revision, savedAt: known.savedAt } : undefined;

      setSyncing(true);
      const limit = limitedSignal(connection.signal, SYNC_REQUEST_TIMEOUT_MS);
      try {
        const res = await backendFetch(backendUrl, "/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: base ? JSON.stringify({ ...payload, base }) : body,
          signal: limit.signal,
        });
        if (res.status === 409) return "conflict";
        if (!res.ok) {
          if (res.status === 413) refusedBytesRef.current = bytes;
          setOutcome(failedPush(res.status));
          return "done";
        }
        const result = (await res.json()) as { savedAt?: string; revision?: number };
        // The connection changed while this push was on its way (URL or token): its
        // answer says nothing about the new one, whose pull decides from here.
        if (connection.signal.aborted || pulledForRef.current !== key) return "done";
        const hash = result.savedAt ? syncFingerprint(backendUrl, payload, body) : null;
        serverStateRef.current = serverStateOf(key, result, payload, hash);
        refusedBytesRef.current = null;
        lastPushedRef.current = body;
        if (result.savedAt) useStore.getState().setLastSynced(result.savedAt, hash);
        setOutcome({ kind: "pushed" });
        void scheduleMediaAfterPush(backendUrl, result.savedAt ?? null, currentGardens);
      } catch {
        // Aborted with its connection: the next one reports for itself.
        if (!connection.signal.aborted) setOutcome({ kind: "failed" });
      } finally {
        limit.done();
        setSyncing(false);
      }
      return "done";
    };

    pushNowRef.current = () => void push();
    const unsubscribe = useStore.subscribe(() => {
      if (!connected) return;
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
      pushTimerRef.current = setTimeout(() => void push(), 2000);
    });

    return () => {
      connection.abort();
      unsubscribe();
      pushNowRef.current = null;
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    };
  }, [backendUrl, connected, pullFromBackend]);

  return { connected, syncing, outcome, auth, pullFromBackend };
}

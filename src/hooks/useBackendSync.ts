import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "@/store";
import {
  adoptSnapshot, buildPayload, decidePull, fingerprint, hasOwnData, syncedPart,
  type Snapshot, type SyncBase,
} from "@/lib/syncState";

/**
 * Sync semantics
 *
 * The backend keeps one snapshot of the whole state for a single user:
 *
 *  - The device remembers the state both sides last agreed on (`syncBase`,
 *    persisted). Without changes of its own it adopts a newer server state
 *    wholesale, which is what makes deletions from another device arrive.
 *  - Every save names the state it is based on. If the server has moved on, it
 *    refuses with 409 and the device fetches first.
 *  - If both sides changed, nothing is sent or replaced until the user has
 *    chosen one of the two states.
 *  - It fetches on connecting and whenever the app comes back to the
 *    foreground, and never saves before a fetch has succeeded.
 */

export interface SyncConflict {
  data: Snapshot;
  savedAt: string;
}

const PUSH_DELAY_MS = 2000;
const HEALTH_INTERVAL_MS = 30000;

function baseFor(url: string): SyncBase | null {
  const { syncBase, lastSyncedAt } = useStore.getState();
  if (syncBase) return syncBase.url === url ? syncBase : null;
  // From before the fingerprint existed: the time is known, the content is not.
  return lastSyncedAt ? { url, savedAt: lastSyncedAt, fingerprint: "" } : null;
}

export function useBackendSync() {
  const backendUrl = useStore((s) => s.backendUrl);
  // Per URL, so clearing or changing the URL needs no reset in the effect.
  const [health, setHealth] = useState<{ url: string; ok: boolean } | null>(null);
  const connected = !!backendUrl && health?.url === backendUrl && health.ok;
  const [syncing, setSyncing] = useState(false);
  const [found, setFound] = useState<{ url: string; conflict: SyncConflict } | null>(null);
  const [conflictOpen, setConflictOpen] = useState(false);
  const conflict = found && found.url === backendUrl ? found.conflict : null;

  /** The conflict as the queued work sees it, ahead of the next render. */
  const foundRef = useRef<typeof found>(null);
  /** The URL a fetch has succeeded for; nothing is sent before that. */
  const pulledForRef = useRef<string | null>(null);
  /** The last attempt failed: the next successful health check tries again. */
  const retryRef = useRef(false);
  /** Fetches and saves run one after the other. */
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const setConflict = useCallback((next: typeof found) => {
    if (next && foundRef.current?.url !== next.url) setConflictOpen(true);
    foundRef.current = next;
    setFound(next);
  }, []);

  const pull = useCallback(async (url: string): Promise<"push" | "done"> => {
    const res = await fetch(`${url}/api/sync`);
    if (!res.ok) throw new Error(`sync responded ${res.status}`);
    const data = (await res.json()) as Snapshot;
    if (useStore.getState().backendUrl !== url) return "done";

    const savedAt = typeof data.savedAt === "string" ? data.savedAt : null;
    const { setSyncBase } = useStore.getState();
    const payload = buildPayload();
    const local = fingerprint(payload);
    const decision = decidePull({
      serverSavedAt: savedAt,
      serverFingerprint: fingerprint(syncedPart(data)),
      base: baseFor(url),
      localFingerprint: local,
      hasData: hasOwnData(payload),
    });
    pulledForRef.current = url;

    if (decision === "conflict") {
      setConflict({ url, conflict: { data, savedAt: savedAt! } });
      return "done";
    }
    setConflict(null);
    if (decision === "agree") setSyncBase({ url, savedAt: savedAt!, fingerprint: local });
    if (decision === "adopt") {
      adoptSnapshot(data);
      setSyncBase({ url, savedAt: savedAt!, fingerprint: fingerprint(buildPayload()) });
    }
    return decision === "push" ? "push" : "done";
  }, [setConflict]);

  /** Saves this device's state, based on the server state named; fetches instead if the server has another. */
  const push = useCallback(async (url: string, baseSavedAt: string | null) => {
    const payload = buildPayload();
    const res = await fetch(`${url}/api/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, baseSavedAt }),
    });
    if (res.status === 409) {
      await pull(url);
      return;
    }
    if (!res.ok) throw new Error(`sync responded ${res.status}`);
    const { savedAt } = (await res.json()) as { savedAt?: string };
    if (savedAt && useStore.getState().backendUrl === url) {
      useStore.getState().setSyncBase({ url, savedAt, fingerprint: fingerprint(payload) });
    }
  }, [pull]);

  const enqueue = useCallback((url: string, work: () => Promise<void>) => {
    queueRef.current = queueRef.current.then(async () => {
      if (useStore.getState().backendUrl !== url) return;
      setSyncing(true);
      try {
        await work();
        retryRef.current = false;
      } catch {
        retryRef.current = true;
      } finally {
        setSyncing(false);
      }
    });
    return queueRef.current;
  }, []);

  /** Fetches if asked to or still due, then saves what this device has changed. */
  const sync = useCallback((url: string, fetchFirst: boolean) => enqueue(url, async () => {
    if (fetchFirst || pulledForRef.current !== url) {
      if ((await pull(url)) === "push") await push(url, baseFor(url)?.savedAt ?? null);
      return;
    }
    if (foundRef.current?.url === url) return; // waiting for the user's choice
    const base = baseFor(url);
    const payload = buildPayload();
    if (base ? fingerprint(payload) === base.fingerprint : !hasOwnData(payload)) return;
    await push(url, base?.savedAt ?? null);
  }), [enqueue, pull, push]);

  useEffect(() => {
    if (!backendUrl) return;

    let cancelled = false;
    const checkHealth = async () => {
      let ok = false;
      try {
        ok = (await fetch(`${backendUrl}/api/health`, { signal: AbortSignal.timeout(3000) })).ok;
      } catch {
        // not reachable
      }
      if (cancelled) return;
      setHealth({ url: backendUrl, ok });
      if (ok && retryRef.current) void sync(backendUrl, true);
    };

    void checkHealth();
    const interval = setInterval(() => void checkHealth(), HEALTH_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [backendUrl, sync]);

  // Fetch on connecting and whenever the app comes back to the foreground.
  useEffect(() => {
    if (!connected || !backendUrl) return;
    void sync(backendUrl, true);
    const onVisible = () => {
      if (document.visibilityState !== "hidden") void sync(backendUrl, true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [connected, backendUrl, sync]);

  // Save shortly after a change.
  useEffect(() => {
    if (!connected || !backendUrl) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = useStore.subscribe(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void sync(backendUrl, false), PUSH_DELAY_MS);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [connected, backendUrl, sync]);

  const takeServer = useCallback(() => {
    const current = foundRef.current;
    if (!current) return;
    adoptSnapshot(current.conflict.data);
    useStore.getState().setSyncBase({
      url: current.url, savedAt: current.conflict.savedAt, fingerprint: fingerprint(buildPayload()),
    });
    setConflict(null);
  }, [setConflict]);

  /** If the server has changed once more meanwhile, it refuses and the question comes back. */
  const keepDevice = useCallback(() => {
    const current = foundRef.current;
    if (!current) return;
    setConflict(null);
    void enqueue(current.url, () => push(current.url, current.conflict.savedAt));
  }, [enqueue, push, setConflict]);

  return { connected, syncing, conflict, conflictOpen, setConflictOpen, takeServer, keepDevice };
}

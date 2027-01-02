import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useStore } from "@/store";
import { SYNC_REQUEST_TIMEOUT_MS, useBackendSync } from "@/hooks/useBackendSync";

/**
 * Two devices open at once (#195, case 3): the server refuses a push that does
 * not build on its current snapshot; the device pulls, merges and pushes again.
 */

vi.mock("@/lib/mediaSync", () => ({
  scheduleMediaAfterPull: vi.fn(() => Promise.resolve(undefined)),
  scheduleMediaAfterPush: vi.fn(() => Promise.resolve(undefined)),
}));

type Data = Record<string, unknown>;
type Base = { revision: number; savedAt: string | null };
const harvest = (id: string, weightGrams: number) => ({ id, gardenId: "g", bedId: "b", plantId: "tomato", date: "2027-01-01", weightGrams });
const garden = { id: "g", name: "Garden", beds: [], createdAt: "2027-01-01T00:00:00.000Z", updatedAt: "2027-01-01T00:00:00.000Z" };

/** One snapshot with a revision, as in backend/src/routes/sync.ts. */
const server = {
  data: {} as Data, revision: 0, savedAt: null as string | null, revisions: true, clock: 0,
  /** Status of every POST, and the base it named. */
  posts: [] as number[], bases: [] as (Base | undefined)[],
  /** Every answered POST: which backend it went to and the savedAt it stored. */
  log: [] as { url: string; status: number; savedAt: string | null }[],
  /** Runs before a POST is answered (another device saving at that moment). */
  beforePost: null as (() => void | Promise<void>) | null,
  /** The GET answers 500. */
  failGet: false,
  /** The GET never answers (until its request is aborted). */
  hangGet: false,
  /** A POST keeps running when its request is aborted (the answer was already on its way). */
  ignoreAbort: false,
};
const save = (changes: Data) => {
  server.data = { ...server.data, ...changes };
  server.revision++;
  server.savedAt = new Date(Date.UTC(2027, 3, 1, 10, server.clock++)).toISOString();
};
const otherDeviceSaves = save;
const state = () => ({ savedAt: server.savedAt, ...(server.revisions ? { revision: server.revision } : {}) });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** Rejects once `signal` aborts, as fetch does. */
const abortOf = (signal?: AbortSignal | null) => {
  const aborted = new Promise<never>((_, reject) => {
    if (!signal) return;
    const fail = () => reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    if (signal.aborted) fail();
    else signal.addEventListener("abort", fail, { once: true });
  });
  aborted.catch(() => {});
  return aborted;
};

const harvestsOf = (d: Data) => (d.harvests as { id: string; weightGrams: number }[]).map((h) => `${h.id}:${h.weightGrams}`).sort();
const here = () => harvestsOf(useStore.getState() as unknown as Data);
const there = () => harvestsOf(server.data);

async function open() {
  const hook = renderHook(() => useBackendSync());
  await waitFor(() => expect(hook.result.current.outcome.kind).toBe("adopted"));
  return hook;
}

/** Changes the store and waits past the 2 s push debounce. */
async function edit(change: () => void) {
  vi.useFakeTimers();
  act(change);
  await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
  vi.useRealTimers();
}
const addHarvest = (id: string) => useStore.setState((s) => ({ harvests: [...s.harvests, harvest(id, 1)] }) as never);

beforeEach(() => {
  Object.assign(server, { data: {}, revision: 0, savedAt: null, revisions: true, clock: 0, posts: [], bases: [], log: [], beforePost: null, failGet: false, hangGet: false, ignoreAbort: false });
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    if (String(input).endsWith("/api/health")) return json({ status: "ok" });
    if (init.method !== "POST") {
      if (server.hangGet) await abortOf(init.signal);
      return server.failGet ? json({ error: "down" }, 500) : json({ ...server.data, ...state() });
    }
    const waiting = Promise.resolve(server.beforePost?.());
    await (server.ignoreAbort ? waiting : Promise.race([waiting, abortOf(init.signal)]));
    const { base, ...data } = JSON.parse(String(init.body)) as Data & { base?: Base };
    server.bases.push(base);
    const stale = server.revisions && base && (base.revision !== server.revision || base.savedAt !== server.savedAt);
    server.posts.push(stale ? 409 : 200);
    if (!stale) save(data);
    server.log.push({ url: new URL(String(input)).origin, status: stale ? 409 : 200, savedAt: stale ? null : server.savedAt });
    return stale ? json({ error: "stale", ...state() }, 409) : json(state());
  }));
  useStore.setState({ gardens: [], harvests: [], tasks: [], seasonArchives: [], lastSyncedAt: null, lastSyncedHash: null, backendUrl: "http://backend-a", planTaskMode: "off", locationName: "" } as never);
  save({ gardens: [garden], harvests: [harvest("h1", 100), harvest("h2", 100)], tasks: [], seasonArchives: [], settings: { locationName: "" }, caps: ["intercrops"] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  useStore.setState({ backendUrl: null } as never);
});

describe("useBackendSync: the merge after a 409 knows what this device changed", () => {
  const conflict = async (theirs: Data, mine: () => void, posts = [409, 200]) => {
    otherDeviceSaves(theirs);
    await edit(mine);
    await waitFor(() => expect(server.posts).toEqual(posts));
    await new Promise((r) => setTimeout(r, 50));
  };
  const setting = (d: Data) => (d.settings as Data).locationName;

  it("takes the other device's edit of an entry untouched here", async () => {
    await open();
    await conflict({ harvests: [harvest("h1", 999), harvest("h2", 100)] }, () => addHarvest("hB"));
    expect(there()).toEqual(["h1:999", "h2:100", "hB:1"]);
    expect(here()).toEqual(there());
  });

  it("deletions stay deleted, from either device", async () => {
    await open();
    await conflict({ harvests: [harvest("h2", 100), harvest("hA", 1)] }, () =>
      useStore.setState((s) => ({ harvests: s.harvests.filter((h) => h.id !== "h2") })));
    expect(there()).toEqual(["hA:1"]);
    expect(here()).toEqual(["hA:1"]);
  });

  it("an entry changed on both keeps this device's version", async () => {
    await open();
    await conflict({ harvests: [harvest("h1", 999), harvest("h2", 100)] }, () =>
      useStore.setState((s) => ({ harvests: s.harvests.map((h) => (h.id === "h1" ? { ...h, weightGrams: 555 } : h)) })));
    expect(there()).toEqual(["h1:555", "h2:100"]);
  });

  it("settings: changed here stays, untouched here comes from the server", async () => {
    await open();
    await conflict({ settings: { ...(server.data.settings as Data), unitSystem: "imperial" } }, () => useStore.setState({ locationName: "B" }));
    expect(setting(server.data)).toBe("B");
    expect((server.data.settings as Data).unitSystem).toBe("imperial");
    expect(useStore.getState().unitSystem).toBe("imperial");
    act(() => useStore.getState().setUnitSystem("metric"));
  });

  it("a setting changed on both takes the server's value, as without a base", async () => {
    await open();
    await conflict({ settings: { ...(server.data.settings as Data), locationName: "A" } }, () => useStore.setState({ locationName: "B" }));
    expect(useStore.getState().locationName).toBe("A");
    expect(setting(server.data)).toBe("A");
  });

  it("a garden deleted on the other device stays deleted, an edited one arrives", async () => {
    save({ gardens: [garden, { ...garden, id: "g2", name: "Second" }] });
    await open();
    await conflict({ gardens: [{ ...garden, name: "Renamed" }] }, () => addHarvest("hB"));
    expect((server.data.gardens as { name: string }[]).map((g) => g.name)).toEqual(["Renamed"]);
    expect(useStore.getState().gardens.map((g) => g.name)).toEqual(["Renamed"]);
  });

  it("a snapshot from an older app version deletes no garden", async () => {
    save({ gardens: [garden, { ...garden, id: "g2", name: "Second" }] });
    await open();
    await conflict({ gardens: [garden], caps: undefined }, () => addHarvest("hB"));
    expect((server.data.gardens as { name: string }[]).map((g) => g.name).sort()).toEqual(["Garden", "Second"]);
  });

  it("compares with the last push, not with the first pull", async () => {
    await open();
    await edit(() => addHarvest("hB"));
    await waitFor(() => expect(server.posts).toEqual([200]));
    await conflict({ harvests: [harvest("h1", 100)] }, () => useStore.setState({ locationName: "B" }), [200, 409, 200]);
    expect(there()).toEqual(["h1:100"]);
  });

  it("without a hash there is no base: nothing is taken as deleted", async () => {
    await open();
    act(() => useStore.setState({ lastSyncedHash: null }));
    await conflict({ harvests: [harvest("h2", 100)] }, () => addHarvest("hB"));
    expect(there()).toEqual(["h1:100", "h2:100", "hB:1"]);
  });
});

describe("useBackendSync: a push names the state it builds on", () => {
  it("goes on from push to push without a conflict", async () => {
    await open();
    await edit(() => addHarvest("h3"));
    await waitFor(() => expect(server.posts).toHaveLength(1));
    await edit(() => addHarvest("h4"));
    await waitFor(() => expect(server.posts).toEqual([200, 200]));
    expect(server.bases.map((b) => b?.revision)).toEqual([1, 2]);
  });

  it("a 409 pulls, merges and pushes again: both new entries stay", async () => {
    const { result } = await open();
    otherDeviceSaves({ harvests: [harvest("h1", 100), harvest("h2", 100), harvest("hA", 1)] });
    await edit(() => addHarvest("hB"));
    await waitFor(() => expect(server.posts).toEqual([409, 200]));
    await waitFor(() => expect(result.current.outcome.kind).toBe("pushed"));
    expect(there()).toEqual(["h1:100", "h2:100", "hA:1", "hB:1"]);
    expect(here()).toEqual(there());
    expect(useStore.getState().lastSyncedAt).toBe(server.savedAt);
  });

  it("pushes the merge even when it equals this device's last push", async () => {
    await open();
    otherDeviceSaves({ harvests: [harvest("h1", 999), harvest("h2", 100)] });
    await edit(() => useStore.setState({ locationName: "B" }));
    await waitFor(() => expect(server.posts).toEqual([409, 200]));
    expect(here()).toEqual(there());
    expect((server.data.settings as Data).locationName).toBe(useStore.getState().locationName);
  });

  it("gives up after three attempts, without noting an agreement; the next edit tries again", async () => {
    const { result } = await open();
    const agreed = useStore.getState().lastSyncedAt;
    server.beforePost = () => otherDeviceSaves({});
    await edit(() => addHarvest("hB"));
    await waitFor(() => expect(result.current.outcome.kind).toBe("failed"));
    await waitFor(() => expect(result.current.syncing).toBe(false));
    expect(server.posts).toEqual([409, 409, 409]);
    expect(useStore.getState().lastSyncedAt).toBe(agreed);
    server.beforePost = null;
    await edit(() => addHarvest("hC"));
    await waitFor(() => expect(server.posts.at(-1)).toBe(200));
    expect(there()).toEqual(["h1:100", "h2:100", "hB:1", "hC:1"]);
  });

  it("an edit during a running push goes out once, after it, on the new base", async () => {
    await open();
    let release = () => {};
    let running = 0, most = 0;
    server.beforePost = async () => {
      most = Math.max(most, ++running);
      if (server.posts.length === 0) await new Promise<void>((r) => { release = r; });
      running--;
    };
    await edit(() => addHarvest("h3"));
    await edit(() => addHarvest("h4"));
    await edit(() => addHarvest("h5"));
    expect(server.posts).toHaveLength(0);
    await act(async () => release());
    await waitFor(() => expect(server.posts).toEqual([200, 200]));
    await new Promise((r) => setTimeout(r, 50));
    expect(server.posts).toHaveLength(2);
    expect(most).toBe(1);
    expect(there()).toEqual(["h1:100", "h2:100", "h3:1", "h4:1", "h5:1"]);
  });

  it("a backend without revisions gets no base and takes every push", async () => {
    server.revisions = false;
    await open();
    otherDeviceSaves({});
    await edit(() => addHarvest("hB"));
    await waitFor(() => expect(server.posts).toEqual([200]));
    expect(server.bases).toEqual([undefined]);
  });

  it("two saves in one millisecond: the pull after the 409 still sees the other one", async () => {
    await open();
    const savedAt = server.savedAt;
    otherDeviceSaves({ harvests: [harvest("h1", 100), harvest("h2", 100), harvest("hA", 1)] });
    server.savedAt = savedAt;
    await edit(() => addHarvest("hB"));
    await waitFor(() => expect(server.posts).toEqual([409, 200]));
    expect(there()).toContain("hA:1");
  });
});

describe("useBackendSync: a push that does not come back", () => {
  it("times out, and the next edit goes out", async () => {
    const { result } = await open();
    let hang = true;
    server.beforePost = () => (hang ? new Promise<void>(() => {}) : undefined);
    vi.useFakeTimers();
    act(() => addHarvest("h3"));
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(result.current.syncing).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(SYNC_REQUEST_TIMEOUT_MS); });
    expect(result.current.outcome.kind).toBe("failed");
    expect(server.posts).toEqual([]);
    hang = false;
    act(() => addHarvest("h4"));
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    vi.useRealTimers();
    await waitFor(() => expect(server.posts).toEqual([200]));
    expect(there()).toEqual(["h1:100", "h2:100", "h3:1", "h4:1"]);
  });

  it("ends the retries when the pull after a 409 fails", async () => {
    const { result } = await open();
    server.beforePost = () => {
      otherDeviceSaves({});
      server.failGet = true;
    };
    await edit(() => addHarvest("hB"));
    await waitFor(() => expect(result.current.outcome.kind).toBe("failed"));
    await new Promise((r) => setTimeout(r, 50));
    expect(server.posts).toEqual([409]);
  });

  /** A push to backend A that waits until `release` (or its abort); an edit queued behind it; then the switch to B. */
  async function switchDuringPush() {
    await open();
    let release = () => {};
    server.beforePost = () => {
      server.beforePost = null;
      return new Promise<void>((r) => { release = r; });
    };
    await edit(() => addHarvest("h3"));
    await edit(() => addHarvest("h4"));
    expect(server.posts).toEqual([]);
    act(() => useStore.setState({ backendUrl: "http://backend-b" } as never));
    return { release: () => act(async () => release()) };
  }

  it("a pull after a 409 that ends with its connection reports nothing for it", async () => {
    const seen: string[] = [];
    renderHook(() => {
      const sync = useBackendSync();
      seen.push(sync.outcome.kind);
      return sync;
    });
    await waitFor(() => expect(seen).toContain("adopted"));
    server.beforePost = () => {
      server.beforePost = null;
      otherDeviceSaves({});
      server.hangGet = true;
    };
    await edit(() => addHarvest("hB"));
    await waitFor(() => expect(server.posts).toEqual([409]));
    const before = seen.length;
    act(() => useStore.setState({ backendUrl: "http://backend-b" } as never));
    server.hangGet = false;
    // B merges (another backend's fingerprint) and pushes with the debounce.
    await waitFor(() => expect(server.log.at(-1)).toMatchObject({ url: "http://backend-b", status: 200 }), { timeout: 4000 });
    await waitFor(() => expect(seen.at(-1)).toBe("pushed"));
    expect(seen.slice(before)).not.toContain("failed");
    expect(there()).toContain("hB:1");
  });

  it("a connection change during a push releases it: the new connection sends what is pending", async () => {
    await switchDuringPush();
    await waitFor(() => expect(server.log.at(-1)).toMatchObject({ url: "http://backend-b", status: 200 }));
    expect(server.log.map((l) => l.url)).toEqual(["http://backend-b"]);
    expect(there()).toEqual(["h1:100", "h2:100", "h3:1", "h4:1"]);
  });

  it("an answer that arrives for the old connection is not taken as an agreement", async () => {
    server.ignoreAbort = true;
    const agreed: (string | null)[] = [];
    const setLastSynced = useStore.getState().setLastSynced;
    useStore.setState({ setLastSynced: (at: string, hash: string | null) => { agreed.push(at); setLastSynced(at, hash); } } as never);
    try {
      const { release } = await switchDuringPush();
      // B has pulled and its push waits behind A's.
      await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([u, i]) => String(u) === "http://backend-b/api/sync" && !i?.method)).toBe(true));
      await new Promise((r) => setTimeout(r, 50));
      expect(server.log).toEqual([]);
      await release();
      await waitFor(() => expect(server.log.at(-1)).toMatchObject({ url: "http://backend-b", status: 200 }));
      const fromA = server.log.find((l) => l.url === "http://backend-a");
      expect(fromA?.status).toBe(200);
      expect(agreed).not.toContain(fromA?.savedAt);
      expect(useStore.getState().lastSyncedAt).toBe(server.savedAt);
    } finally {
      useStore.setState({ setLastSynced } as never);
    }
  });
});

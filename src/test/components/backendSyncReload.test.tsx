import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useStore } from "@/store";
import { buildPayload, syncFingerprint, useBackendSync } from "@/hooks/useBackendSync";
import { withPlantings } from "@/lib/plantings";
import { withIntercrops } from "@/lib/layers";
import type { Bed, Planting } from "@/types/garden";
import type { Task } from "@/types/task";

/**
 * A reload loses the hook's refs, not the persisted store: a device without
 * unsynced changes still adopts what another device saved in the meantime (#195).
 */

vi.mock("@/lib/mediaSync", () => ({
  scheduleMediaAfterPull: vi.fn(() => Promise.resolve(undefined)),
  scheduleMediaAfterPush: vi.fn(() => Promise.resolve(undefined)),
}));

const URL_A = "http://backend-a";
const URL_B = "http://backend-b";
const garden = { id: "g", name: "Garden", beds: [], createdAt: "2027-01-01T00:00:00.000Z", updatedAt: "2027-01-01T00:00:00.000Z" };
const harvest = (id: string, weightGrams: number) => ({ id, gardenId: "g", bedId: "b", plantId: "tomato", date: "2027-01-01", weightGrams });
const task = (id: string, more: Partial<Task> = {}): Task => ({ id, gardenId: "g", type: "custom", title: id, dueDate: "2027-02-01", ...more });
const planTask = (id: string, more: Partial<Task> = {}) => task(id, { source: "plan", generatedKey: id, ...more });

/** One snapshot per server, as in the backend; `saves` counts the pushes. */
const server = { data: {} as Record<string, unknown>, clock: 0, saves: 0, offline: false, holdPost: null as Promise<void> | null };
const save = (data: Record<string, unknown>) => {
  server.data = { ...server.data, ...data, savedAt: new Date(Date.UTC(2027, 3, 1, 10, server.clock++)).toISOString() };
};
/** What another device saves: the last snapshot with its changes. */
const otherDeviceSaves = save;

const harvests = () => useStore.getState().harvests.map((h) => `${h.id}:${h.weightGrams}`);

/**
 * A real reload: the store is read back from storage. What is in memory is
 * replaced by a different state first, so nothing survives that was not persisted.
 */
async function reload() {
  const persisted = localStorage.getItem("gardener-storage");
  expect(persisted).not.toBeNull();
  useStore.setState({ harvests: [], tasks: [], lastSyncedAt: null, lastSyncedHash: null } as never);
  localStorage.setItem("gardener-storage", persisted!);
  await useStore.persist.rehydrate();
}

/** Opens the app: a fresh hook on the persisted store, until its pull is done. */
async function open(outcome: string) {
  const hook = renderHook(() => useBackendSync());
  await waitFor(() => expect(hook.result.current.outcome.kind).toBe(outcome));
  return hook;
}

beforeEach(async () => {
  server.data = {};
  server.clock = 0;
  server.saves = 0;
  server.offline = false;
  server.holdPost = null;
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    if (server.offline) throw new TypeError("Failed to fetch");
    if (String(input).endsWith("/api/health")) return new Response('{"status":"ok"}');
    if (init.method === "POST") {
      if (server.holdPost) await server.holdPost;
      server.saves++;
      save(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ savedAt: server.data.savedAt }));
    }
    return new Response(JSON.stringify(server.data));
  }));
  useStore.setState({ gardens: [], harvests: [], tasks: [], seasonArchives: [], lastSyncedAt: null, lastSyncedHash: null, backendUrl: URL_A, planTaskMode: "auto", locationName: "" } as never);
  // In sync with the server, then closed.
  save({ gardens: [garden], harvests: [harvest("h1", 100), harvest("h2", 100)], tasks: [] });
  (await open("adopted")).unmount();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  useStore.setState({ backendUrl: null, lastSyncedAt: null, lastSyncedHash: null } as never);
});

describe("opening the app again", () => {
  it("adopts edits and deletions from another device when nothing changed here", async () => {
    otherDeviceSaves({ harvests: [harvest("h1", 999)] });
    await open("adopted");
    expect(harvests()).toEqual(["h1:999"]);
  });

  it("does so after a push of its own as well", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const hook = await open("idle");
    act(() => useStore.setState({ harvests: [harvest("h1", 250)] } as never));
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => expect(hook.result.current.outcome.kind).toBe("pushed"));
    expect(server.saves).toBe(1);
    hook.unmount();

    otherDeviceSaves({ harvests: [] });
    await open("adopted");
    expect(harvests()).toEqual([]);
  });

  it("merges when a change here was not pushed before closing", async () => {
    useStore.setState({ harvests: [...useStore.getState().harvests, harvest("h3", 300)] } as never);
    otherDeviceSaves({ harvests: [harvest("h1", 100), harvest("h2", 100), harvest("h4", 400)] });
    await open("merged");
    expect(harvests().sort()).toEqual(["h1:100", "h2:100", "h3:300", "h4:400"]);
  });

  it("does not take plan tasks generated at start for a change", async () => {
    useStore.setState({ tasks: [planTask("p1")] });
    otherDeviceSaves({ harvests: [] });
    await open("adopted");
    expect(harvests()).toEqual([]);
  });

  it.each([
    ["completed", planTask("p1", { completedDate: "2027-01-02" })],
    ["edited", planTask("p1", { userEdited: true })],
    ["the user's own", task("t1")],
  ])("takes a task for a change when it is %s", async (_label, changed) => {
    useStore.setState({ tasks: [changed] });
    otherDeviceSaves({ harvests: [] });
    await open("merged");
    expect(useStore.getState().tasks).toEqual([changed]);
  });

  it("merges with another backend instead of adopting its snapshot", async () => {
    useStore.setState({ backendUrl: URL_B } as never);
    otherDeviceSaves({ harvests: [harvest("other", 1)] });
    await open("merged");
    expect(harvests().sort()).toEqual(["h1:100", "h2:100", "other:1"]);
  });

  it("merges once after an update from a version that kept no hash", async () => {
    useStore.setState({ lastSyncedHash: null } as never);
    otherDeviceSaves({ harvests: [harvest("h1", 100)] });
    await open("merged");
    expect(harvests().sort()).toEqual(["h1:100", "h2:100"]);
  });

  it("adopts after a real reload from storage", async () => {
    await reload();
    expect(useStore.getState().lastSyncedHash).not.toBeNull();
    otherDeviceSaves({ harvests: [harvest("h1", 999)] });
    await open("adopted");
    expect(harvests()).toEqual(["h1:999"]);
  });

  it("after a reload, still adopts when its own push left plan tasks generated in auto mode", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const hook = await open("idle");
    act(() => useStore.setState({ harvests: [harvest("h1", 250)], tasks: [planTask("p1")] } as never));
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => expect(hook.result.current.outcome.kind).toBe("pushed"));
    hook.unmount();
    await reload();

    otherDeviceSaves({ harvests: [] });
    await open("adopted");
    expect(harvests()).toEqual([]);
  });

  describe("in suggest mode", () => {
    /** Switches to suggest mode on this device and agrees on it with the server. */
    async function agreeOnSuggest() {
      useStore.setState({ planTaskMode: "suggest" } as never);
      const hook = await open("pushed");
      expect(server.data.settings).toMatchObject({ planTaskMode: "suggest" });
      hook.unmount();
    }

    it("keeps a suggestion accepted here but not pushed yet", async () => {
      await agreeOnSuggest();
      // PlanTaskSuggestions' "add": a plan task with no completion and no edit.
      useStore.setState({ tasks: [planTask("p1")] });
      await reload();
      otherDeviceSaves({ harvests: [] });
      await open("merged");
      expect(useStore.getState().tasks.map((t) => t.id)).toEqual(["p1"]);
    });

    it("does not take a refreshed title or date of an accepted task for a change", async () => {
      useStore.setState({ planTaskMode: "suggest", tasks: [planTask("p1")] } as never);
      (await open("pushed")).unmount();
      useStore.setState({ tasks: [planTask("p1", { title: "Sow beans (updated)", dueDate: "2027-02-03" })] });
      otherDeviceSaves({ harvests: [] });
      await open("adopted");
      expect(harvests()).toEqual([]);
    });
  });

  it("merges when it started offline and was edited before the backend came back", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server.offline = true;
    const hook = renderHook(() => useBackendSync());
    act(() => useStore.setState({ harvests: [...useStore.getState().harvests, harvest("h3", 300)] } as never));
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(server.saves).toBe(0);

    otherDeviceSaves({ harvests: [harvest("h1", 100), harvest("h2", 100), harvest("h4", 400)] });
    server.offline = false;
    await act(() => vi.advanceTimersByTimeAsync(30_000)); // the next health check finds it
    await waitFor(() => expect(hook.result.current.outcome.kind).toBe("merged"));
    // The merge is pushed like any change, so the server ends with both sides' harvests.
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => expect(hook.result.current.outcome.kind).toBe("pushed"));
    expect(harvests().sort()).toEqual(["h1:100", "h2:100", "h3:300", "h4:400"]);
    expect((server.data.harvests as { id: string }[]).map((h) => h.id).sort()).toEqual(["h1", "h2", "h3", "h4"]);
  });

  it("merges after an adopt that restored intercrops, until they are pushed", async () => {
    const at = "2027-01-01T00:00:00.000Z";
    const p = (id: string, plantId: string): Planting => ({ id, plantId, cells: ["0-0"], status: "growing", plantedDate: "2027-01-01", updatedAt: at });
    const bed = (intercrops?: Planting[]): Bed => {
      const b = withPlantings({ id: "b", name: "b", x: 0, y: 0, width: 1, height: 1, environmentType: "outdoor_bed", cells: [], plantings: [] }, [p("corn", "corn")]);
      return intercrops ? withIntercrops(b, intercrops) : b;
    };
    // Agreed with the server: a bed with an intercrop.
    useStore.setState({ gardens: [{ ...garden, beds: [bed([p("bean", "bean")])] }] } as never);
    useStore.setState({ lastSyncedHash: syncFingerprint(URL_A, buildPayload()) } as never);
    // An older build (no caps) saves the bed without it.
    otherDeviceSaves({ gardens: [{ ...garden, beds: [bed()] }], caps: undefined });

    (await open("adopted")).unmount(); // closed before the restoring push
    expect(useStore.getState().gardens[0].beds[0].intercrops?.map((x) => x.id)).toEqual(["bean"]);
    expect(useStore.getState().lastSyncedHash).toBeNull();

    otherDeviceSaves({ harvests: [] });
    await open("merged");
    expect(useStore.getState().gardens[0].beds[0].intercrops?.map((x) => x.id)).toEqual(["bean"]);
  });

  it("merges when a settings change here was not pushed", async () => {
    useStore.setState({ locationName: "Ulm" } as never);
    otherDeviceSaves({ harvests: [] });
    await open("merged");
    expect(useStore.getState().locationName).toBe("Ulm");
  });

  it("merges when an edit was made while its push was on the way", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const hook = await open("idle");
    let release!: () => void;
    server.holdPost = new Promise((r) => { release = r; });
    act(() => useStore.setState({ harvests: [harvest("h1", 250)] } as never));
    await act(() => vi.advanceTimersByTimeAsync(2100)); // the push is on the way
    act(() => useStore.setState({ harvests: [harvest("h1", 250), harvest("h5", 500)] } as never));
    release();
    await waitFor(() => expect(hook.result.current.outcome.kind).toBe("pushed"));
    hook.unmount(); // closed before the second push
    expect((server.data.harvests as { id: string }[]).map((h) => h.id)).toEqual(["h1"]);

    otherDeviceSaves({ harvests: [harvest("h1", 250), harvest("h6", 600)] });
    await open("merged");
    expect(harvests().sort()).toEqual(["h1:250", "h5:500", "h6:600"]);
  });

  it("pushes changes that never went out when the server has not moved on", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    useStore.setState({ harvests: [harvest("h1", 777)] } as never);
    await open("pushed");
    expect(server.saves).toBe(1);
    expect(server.data.harvests).toEqual([harvest("h1", 777)]);
    // Past the 2 s debounce: the push made the state agreed, nothing more goes out.
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(server.saves).toBe(1);
  });

  it("sends nothing when neither side has moved on", async () => {
    await open("idle");
    await new Promise((r) => setTimeout(r, 50));
    expect(server.saves).toBe(0);
  });
});

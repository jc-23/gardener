import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useStore } from "@/store";
import { useBackendSync } from "@/hooks/useBackendSync";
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
const server = { data: {} as Record<string, unknown>, clock: 0, saves: 0 };
const save = (data: Record<string, unknown>) => {
  server.data = { ...server.data, ...data, savedAt: new Date(Date.UTC(2027, 3, 1, 10, server.clock++)).toISOString() };
};
/** What another device saves: the last snapshot with its changes. */
const otherDeviceSaves = save;

const harvests = () => useStore.getState().harvests.map((h) => `${h.id}:${h.weightGrams}`);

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
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    if (String(input).endsWith("/api/health")) return new Response('{"status":"ok"}');
    if (init.method === "POST") {
      server.saves++;
      save(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ savedAt: server.data.savedAt }));
    }
    return new Response(JSON.stringify(server.data));
  }));
  useStore.setState({ gardens: [], harvests: [], tasks: [], seasonArchives: [], lastSyncedAt: null, lastSyncedHash: null, backendUrl: URL_A } as never);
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
});

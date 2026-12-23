import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TopBar } from "@/components/layout/TopBar";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Garden, SeasonArchive } from "@/types/garden";

/** The backend's rules (backend/src/routes/sync.ts): one snapshot; a save based on another state is refused. */
const server = { snapshot: null as Record<string, unknown> | null, savedAt: null as string | null, tick: 0, online: true, posts: 0 };
const save = (snapshot: Record<string, unknown>) => {
  server.savedAt = new Date(Date.UTC(2026, 11, 1, 10, ++server.tick)).toISOString();
  server.snapshot = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
};
const respond = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as Response;
const fakeFetch = async (url: string | URL | Request, init?: RequestInit) => {
  if (!server.online) throw new TypeError("offline");
  if (String(url).endsWith("/api/health")) return respond(200, { status: "ok" });
  if (init?.method !== "POST") return respond(200, { ...(server.snapshot ?? { gardens: [], tasks: [] }), savedAt: server.savedAt });
  server.posts++;
  const { baseSavedAt, ...data } = JSON.parse(String(init.body)) as Record<string, unknown>;
  if (baseSavedAt !== undefined && server.savedAt !== null && baseSavedAt !== server.savedAt) return respond(409, { savedAt: server.savedAt });
  save(data);
  return respond(200, { synced: true, savedAt: server.savedAt });
};

const garden = (name: string): Garden => ({ id: "g1", name, beds: [], season: "2026", createdAt: "", updatedAt: "" });
const archive = (season: string): SeasonArchive => ({ season, gardenId: "g1", gardenName: "G", beds: [], archivedAt: "" });
const local = () => useStore.getState();
const rename = (name: string) => act(() => useStore.setState({ gardens: [garden(name)] }));
const remoteName = () => ((server.snapshot?.gardens ?? []) as Garden[])[0]?.name;
/** Another device saves: what is on the server, changed. */
const elsewhere = (change: Record<string, unknown>) => save({ ...server.snapshot, ...change });
const wait = async (ms = 3000) => { for (let i = 0; i < 6; i++) await act(async () => { await vi.advanceTimersByTimeAsync(ms / 6); }); };
const open = async () => {
  render(<MemoryRouter><ToastProvider><TopBar onMenuClick={() => {}} onSearchClick={() => {}} /></ToastProvider></MemoryRouter>);
  await wait();
};
const dialog = () => screen.queryByText("shell.sync.conflict.title");
const click = async (name: string) => { fireEvent.click(screen.getByRole("button", { name })); await wait(); };
const comeBack = async () => { document.dispatchEvent(new Event("visibilitychange")); await wait(); };

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date("2026-12-23T10:00:00Z") });
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); });
  Object.assign(server, { snapshot: null, savedAt: null, online: true, posts: 0 });
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  useStore.setState({ backendUrl: "http://server", gardens: [garden("alt")], harvests: [], seasonArchives: [archive("2025")], syncBase: null, lastSyncedAt: null });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); useStore.setState({ backendUrl: null, syncBase: null, lastSyncedAt: null }); });

/** This device and the server agree, then the app is closed. */
const agreed = async () => { await open(); expect(remoteName()).toBe("alt"); cleanup(); };

describe("opening the app after another device saved", () => {
  beforeEach(agreed);

  it("without own changes it takes the newer state, with deletions and archives", async () => {
    elsewhere({ gardens: [garden("neu")], seasonArchives: [archive("2024"), archive("2026")] });
    const posts = server.posts;
    await open();
    expect(local().gardens[0].name).toBe("neu");
    expect(local().seasonArchives.map((a) => a.season)).toEqual(["2024", "2026"]);
    expect(dialog()).toBeNull();
    expect(server.posts).toBe(posts);
  });

  it("an own change that was not sent any more: asks, and sends nothing until answered", async () => {
    rename("hier");
    elsewhere({ gardens: [garden("dort")] });
    await open();
    expect(dialog()).toBeInTheDocument();
    rename("hier 2");
    await wait();
    expect(remoteName()).toBe("dort");
    expect(local().gardens[0].name).toBe("hier 2");
  });

  it("an own change alone is sent on opening", async () => {
    rename("hier");
    await open();
    expect(remoteName()).toBe("hier");
    expect(dialog()).toBeNull();
  });
});

describe("the app stays open while another device saves", () => {
  beforeEach(open);

  it("coming back to it fetches the newer state", async () => {
    elsewhere({ gardens: [garden("neu")] });
    await comeBack();
    expect(local().gardens[0].name).toBe("neu");
  });

  it("the next change here does not overwrite it: asks", async () => {
    elsewhere({ gardens: [garden("dort")] });
    rename("hier");
    await wait();
    expect(remoteName()).toBe("dort");
    expect(dialog()).toBeInTheDocument();
  });
});

describe("the conflict dialog", () => {
  beforeEach(async () => {
    await agreed();
    rename("hier");
    elsewhere({ gardens: [garden("dort")], seasonArchives: [archive("2026")] });
    await open();
  });

  it("server's state: taken whole, later changes are sent again", async () => {
    await click("shell.sync.conflict.useServer");
    expect(local().gardens[0].name).toBe("dort");
    expect(local().seasonArchives.map((a) => a.season)).toEqual(["2026"]);
    expect(dialog()).toBeNull();
    rename("weiter");
    await wait();
    expect(remoteName()).toBe("weiter");
  });

  it("this device's state: replaces the server's", async () => {
    await click("shell.sync.conflict.useDevice");
    expect(remoteName()).toBe("hier");
    expect((server.snapshot!.seasonArchives as SeasonArchive[]).map((a) => a.season)).toEqual(["2025"]);
    expect(dialog()).toBeNull();
  });

  it("the server moved on again meanwhile: asks again instead of overwriting", async () => {
    elsewhere({ gardens: [garden("noch neuer")] });
    await click("shell.sync.conflict.useDevice");
    expect(remoteName()).toBe("noch neuer");
    expect(dialog()).toBeInTheDocument();
  });

  it("later: nothing is sent, the cloud button opens it again", async () => {
    await click("shell.sync.conflict.later");
    expect(dialog()?.closest("dialog")?.open ?? false).toBe(false);
    rename("hier 2");
    await wait();
    expect(remoteName()).toBe("dort");
    await click("shell.sync.paused");
    expect(dialog()?.closest("dialog")?.open).toBe(true);
  });

  it("offers either state as a backup file", async () => {
    const blobs: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (b: Blob) => { blobs.push(b); return "blob:x"; }, revokeObjectURL: () => {} }));
    const saved = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const [ofServer, ofDevice] = screen.getAllByRole("button", { name: /shell\.sync\.conflict\.backup/ });
    fireEvent.click(ofServer);
    fireEvent.click(ofDevice);
    const names = await Promise.all(blobs.map(async (b) => (JSON.parse(await b.text()) as { data: { gardens: Garden[] } }).data.gardens[0].name));
    expect(names).toEqual(["dort", "hier"]);
    saved.mockRestore();
  });
});

describe("first contact", () => {
  it("an empty device takes the server's state without asking", async () => {
    save({ gardens: [garden("dort")], tasks: [] });
    useStore.setState({ gardens: [], seasonArchives: [] });
    await open();
    expect(local().gardens[0].name).toBe("dort");
    expect(dialog()).toBeNull();
  });

  it("a device with its own data is asked", async () => {
    save({ gardens: [garden("dort")], tasks: [] });
    await open();
    expect(dialog()).toBeInTheDocument();
    expect(local().gardens[0].name).toBe("alt");
  });

  it("another server than last time is not taken for the known one", async () => {
    await agreed();
    save({ gardens: [garden("anderer Server")], tasks: [] });
    useStore.setState({ backendUrl: "http://other" });
    await open();
    expect(local().gardens[0].name).toBe("alt");
    expect(dialog()).toBeInTheDocument();
  });

  it("after the update (only the old time stamp known) with the same content: silent", async () => {
    await agreed();
    const posts = server.posts;
    useStore.setState({ syncBase: null, lastSyncedAt: server.savedAt });
    await open();
    expect(dialog()).toBeNull();
    expect(server.posts).toBe(posts);
    expect(local().syncBase?.savedAt).toBe(server.savedAt);
  });
});

describe("server not reachable", () => {
  it("a failed first fetch sends nothing; back online the change goes out", async () => {
    await agreed();
    let first = true;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (first && String(url).endsWith("/api/sync")) { first = false; return respond(500, {}); }
      return fakeFetch(url, init);
    }));
    const posts = server.posts;
    await open();
    expect(server.posts).toBe(posts);
    rename("hier");
    await wait();
    expect(remoteName()).toBe("hier");
  });

  it("changes made offline are sent once the server is back", async () => {
    await open();
    server.online = false;
    await wait(31000);
    rename("offline");
    await wait();
    server.online = true;
    await wait(31000);
    expect(remoteName()).toBe("offline");
  });
});

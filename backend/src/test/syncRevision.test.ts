import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getDb, openDb, SCHEMA_VERSION } from "../db.js";
import { fakeClock, startServer, type TestServer } from "./server.js";

/**
 * A push names the state it builds on (`base`); the server refuses it with 409
 * when another device has saved since (#195).
 */

let server: TestServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

type Base = { revision: number; savedAt: string | null };
type Snapshot = Base & { gardens: { id: string }[]; harvests?: unknown[] } & Record<string, unknown>;

const get = async () => (await (await fetch(`${server!.url}/api/sync`)).json()) as Snapshot;
const post = async (garden: string, base?: unknown) => {
  const res = await fetch(`${server!.url}/api/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gardens: [{ id: garden, name: garden }], tasks: [], ...(base === undefined ? {} : { base }) }),
  });
  return { status: res.status, body: (await res.json()) as Base & Record<string, unknown> };
};

test("every save raises the revision, also within one millisecond", async () => {
  server = await startServer({ now: fakeClock().now });
  assert.equal((await get()).revision, 0);
  const first = await post("a", { revision: 0, savedAt: null });
  assert.equal(first.status, 200);
  assert.equal(first.body.revision, 1);
  const second = await post("b", { revision: 1, savedAt: first.body.savedAt });
  assert.equal(second.body.revision, 2);
  assert.equal(second.body.savedAt, first.body.savedAt);
  assert.equal((await get()).revision, 2);
  // The same millisecond, so only the revision tells the two saves apart.
  assert.equal((await post("c", { revision: 1, savedAt: first.body.savedAt })).status, 409);
});

test("the same base is accepted once; the refused push writes nothing", async () => {
  server = await startServer();
  await post("start");
  const { revision, savedAt } = await get();
  const answers = await Promise.all([post("a", { revision, savedAt }), post("b", { revision, savedAt })]);
  assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409]);
  const winner = answers[0].status === 200 ? "a" : "b";
  const now = await get();
  assert.deepEqual(now.gardens.map((g) => g.id), [winner]);
  assert.equal(now.revision, revision + 1);
  const rows = getDb().prepare("SELECT id FROM gardens").all() as { id: string }[];
  assert.deepEqual(rows.map((r) => r.id), [winner]);
  const refused = answers.find((a) => a.status === 409)!;
  assert.equal(refused.body.revision, now.revision);
  assert.equal(refused.body.savedAt, now.savedAt);
});

test("a base from another history with the same revision is refused (restored database, older image)", async () => {
  server = await startServer();
  const { body } = await post("a");
  assert.equal((await post("b", { revision: body.revision, savedAt: "2020-01-01T00:00:00.000Z" })).status, 409);
  assert.equal((await post("b", { revision: body.revision, savedAt: null })).status, 409);
});

test("two fresh devices: the second first push is refused", async () => {
  server = await startServer();
  const empty = { revision: 0, savedAt: null };
  assert.equal((await post("a", empty)).status, 200);
  assert.equal((await post("b", empty)).status, 409);
});

test("without a base every push is stored, as older clients expect", async () => {
  server = await startServer();
  assert.equal((await post("a")).status, 200);
  const again = await post("b");
  assert.equal(again.status, 200);
  assert.equal(again.body.revision, 2);
});

test("the base is not stored with the snapshot; a malformed one is a 400", async () => {
  server = await startServer();
  await post("a", { revision: 0, savedAt: null });
  assert.equal("base" in (await get()), false);
  for (const bad of [null, 1, {}, { revision: "1", savedAt: null }, { revision: 1.5, savedAt: null }, { revision: 1 }]) {
    assert.equal((await post("b", bad)).status, 400, JSON.stringify(bad));
  }
});

test("an existing database keeps its snapshot and starts at revision 0", () => {
  const dir = mkdtempSync(join(tmpdir(), "gardener-rev-"));
  try {
    const path = join(dir, "g.db");
    const old = new Database(path);
    old.exec(`
      CREATE TABLE state_snapshot (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      INSERT INTO state_snapshot (id, data, updated_at) VALUES (1, '{"gardens":[]}', '2027-01-01T00:00:00.000Z');
    `);
    old.close();
    const db = openDb(path);
    assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
    assert.deepEqual(db.prepare("SELECT data, updated_at, revision FROM state_snapshot").get(), {
      data: '{"gardens":[]}', updated_at: "2027-01-01T00:00:00.000Z", revision: 0,
    });
    // An older image still writes its three columns.
    db.prepare("INSERT OR REPLACE INTO state_snapshot (id, data, updated_at) VALUES (1, '{}', 'x')").run();
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

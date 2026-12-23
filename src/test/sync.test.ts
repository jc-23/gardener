import { describe, it, expect, beforeEach } from "vitest";
import { useStore } from "@/store";
import { buildPayload, decidePull, fingerprint, hasOwnData } from "@/lib/syncState";

describe("fingerprint", () => {
  it("does not depend on the key order (the server writes some keys first)", () => {
    expect(fingerprint({ gardens: [{ id: "a", name: "G" }], tasks: [] })).toBe(fingerprint({ tasks: [], gardens: [{ name: "G", id: "a" }] }));
  });
  it("ignores missing values, not order in a list or a changed value", () => {
    expect(fingerprint({ a: 1, b: undefined })).toBe(fingerprint({ a: 1 }));
    expect(fingerprint({ a: [1, 2] })).not.toBe(fingerprint({ a: [2, 1] }));
    expect(fingerprint({ a: "1" })).not.toBe(fingerprint({ a: 1 }));
  });
});

describe("decidePull", () => {
  const base = { url: "u", savedAt: "T1", fingerprint: "mine" };
  const input = { serverSavedAt: "T1" as string | null, serverFingerprint: "srv", base: base as typeof base | null, localFingerprint: "mine", hasData: true };

  it("same content: nothing to do, whatever the times say", () => {
    expect(decidePull({ ...input, serverSavedAt: "T9", serverFingerprint: "mine", base: null })).toBe("agree");
  });
  it("server unchanged: idle without own changes, else push", () => {
    expect(decidePull(input)).toBe("idle");
    expect(decidePull({ ...input, localFingerprint: "edited" })).toBe("push");
  });
  it("server newer: adopt without own changes, else conflict", () => {
    expect(decidePull({ ...input, serverSavedAt: "T2" })).toBe("adopt");
    expect(decidePull({ ...input, serverSavedAt: "T2", localFingerprint: "edited" })).toBe("conflict");
  });
  it("never synced here: adopt when empty, else conflict", () => {
    expect(decidePull({ ...input, base: null, hasData: false })).toBe("adopt");
    expect(decidePull({ ...input, base: null })).toBe("conflict");
  });
  it("emptied since the last sync and the server moved on: a conflict, not a silent adopt", () => {
    expect(decidePull({ ...input, serverSavedAt: "T2", localFingerprint: "emptied", hasData: false })).toBe("conflict");
  });
  it("nothing on the server yet: push what is here", () => {
    expect(decidePull({ ...input, serverSavedAt: null, base: null })).toBe("push");
    expect(decidePull({ ...input, serverSavedAt: null, base: null, hasData: false })).toBe("idle");
  });
});

describe("payload", () => {
  beforeEach(() => useStore.setState({ gardens: [], harvests: [], tasks: [] }));
  it("counts as own data as soon as one record exists", () => {
    expect(hasOwnData(buildPayload())).toBe(false);
    useStore.setState({ harvests: [{ id: "h", gardenId: "g", bedId: "b", plantId: "tomato", date: "2026-08-01" }] });
    expect(hasOwnData(buildPayload())).toBe(true);
  });
});

import { describe, it, expect } from "vitest";
import { sameJson, settleOneSided } from "@/lib/syncMerge";

type Item = { id: string; v: number };
const item = (id: string, v: number): Item => ({ id, v });
const settle = (base: Item[], local: Item[], remote: Item[]) => settleOneSided(base, local, remote, (i) => i.id);
const A0 = item("a", 0), A1 = item("a", 1), A2 = item("a", 2);

describe("settleOneSided", () => {
  it.each<[string, Item[], Item[], Item[], Item[], Item[]]>([
    //                                   base  local remote   local'  remote'
    ["unchanged on both", [A0], [A0], [A0], [A0], [A0]],
    ["edited there", [A0], [A0], [A1], [A1], [A1]],
    ["deleted there", [A0], [A0], [], [], []],
    ["edited here", [A0], [A1], [A0], [A1], [A1]],
    ["deleted here", [A0], [], [A0], [], []],
    ["new here", [], [A1], [], [A1], []],
    ["new there", [], [], [A1], [], [A1]],
    ["edited on both", [A0], [A1], [A2], [A1], [A2]],
    ["edited here, deleted there", [A0], [A1], [], [A1], []],
    ["deleted here, edited there", [A0], [], [A1], [], [A1]],
    ["the same new id on both", [], [A1], [A2], [A1], [A2]],
  ])("%s", (_name, base, local, remote, wantLocal, wantRemote) => {
    expect(settle(base, local, remote)).toEqual({ local: wantLocal, remote: wantRemote });
  });

  it("keeps the order and settles each entry on its own", () => {
    const b = item("b", 0), c = item("c", 0);
    expect(settle([A0, b, c], [A0, item("b", 5), c], [c, A1, b])).toEqual({ local: [A1, item("b", 5), c], remote: [c, A1, item("b", 5)] });
  });
});

describe("sameJson", () => {
  it("ignores key order and undefined fields, not values or array order", () => {
    expect(sameJson({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1, d: undefined })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 1, b: null })).toBe(false);
    expect(sameJson([1, 2], [2, 1])).toBe(false);
    expect(sameJson({ 0: 1 }, [1])).toBe(false);
    expect(sameJson(null, {})).toBe(false);
  });
});

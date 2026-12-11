import { describe, it, expect } from "vitest";
import type { Bed, CellPlanting } from "@/types/garden";
import { clearRefusal, withCleared } from "@/lib/clearPlantings";

const kale = (x: number, extra: Partial<CellPlanting> = {}): CellPlanting =>
  ({ cellX: x, cellY: 0, plantId: "kale", plantedDate: "2026-05-30", ...extra });
const bed = (cells: CellPlanting[]): Pick<Bed, "cells"> => ({ cells });
const today = "2026-12-11";

describe("clearRefusal", () => {
  const b = bed([kale(0), kale(1)]);
  const refs = [{ x: 0, y: 0 }, { x: 1, y: 0 }];

  it("accepts today and a day after planting", () => {
    expect(clearRefusal(b, refs, today, today)).toBeNull();
    expect(clearRefusal(b, refs, "2026-05-31", today)).toBeNull();
  });

  it("refuses an empty or malformed date", () => {
    expect(clearRefusal(b, refs, "", today)).toBe("invalid");
    expect(clearRefusal(b, refs, "11.12.", today)).toBe("invalid");
  });

  it("refuses a date after today", () => {
    expect(clearRefusal(b, refs, "2026-12-12", today)).toBe("future");
  });

  it("refuses a date on or before a planting date", () => {
    expect(clearRefusal(b, refs, "2026-05-30", today)).toBe("order");
  });

  it("refuses a date after the planting date of a follow-up crop on the same ground", () => {
    const next: CellPlanting = { cellX: 0, cellY: 0, plantId: "spinach", plantedDate: "2026-10-01" };
    const withNext = bed([kale(0, { clearedDate: "2026-10-01" }), next]);
    expect(clearRefusal(withNext, [{ x: 0, y: 0 }], "2026-10-02", today)).toBe("order");
    expect(clearRefusal(withNext, [{ x: 0, y: 0 }], "2026-10-01", today)).toBeNull();
  });

  it("ignores a later planting on other ground", () => {
    const other = bed([kale(0), { cellX: 3, cellY: 0, plantId: "spinach", plantedDate: "2026-10-01" }]);
    expect(clearRefusal(other, [{ x: 0, y: 0 }], today, today)).toBeNull();
  });
});

describe("withCleared", () => {
  it("sets the date on the named plantings only", () => {
    const cells = [kale(0), kale(1), kale(2)];
    const out = withCleared(bed(cells), [{ x: 0, y: 0 }, { x: 2, y: 0 }], today);
    expect(out.map((c) => c.clearedDate)).toEqual([today, undefined, today]);
    expect(out[1]).toBe(cells[1]);
  });

  it("finds the later planting at a shared corner by its date", () => {
    const first = kale(0, { plantId: "spinach", plantedDate: "2026-03-01", clearedDate: "2026-05-30" });
    const out = withCleared(bed([first, kale(0)]), [{ x: 0, y: 0, planted: "2026-05-30" }], today);
    expect(out[0]).toBe(first);
    expect(out[1].clearedDate).toBe(today);
  });
});

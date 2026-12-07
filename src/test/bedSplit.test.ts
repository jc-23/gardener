import { describe, it, expect, beforeEach } from "vitest";
import { BED_SPLIT_KEY, clampBedSplit, readBedSplit, writeBedSplit } from "@/lib/bedSplit";
import { fillCellSize } from "@/components/planner/BedGrid";

beforeEach(() => localStorage.removeItem(BED_SPLIT_KEY));

describe("bed split share", () => {
  it("clamps to 20 % and leaves the figures 256 px", () => {
    expect(clampBedSplit(10, 1280)).toBe(20);
    expect(clampBedSplit(95, 1280)).toBe(80); // 100 - 256/1280*100
    expect(clampBedSplit(55, 1280)).toBe(55);
  });

  it("stores, reads and removes the share", () => {
    writeBedSplit(70);
    expect(readBedSplit()).toBe(70);
    writeBedSplit(null);
    expect(readBedSplit()).toBeNull();
  });

  it("ignores garbage in storage", () => {
    localStorage.setItem(BED_SPLIT_KEY, "abc");
    expect(readBedSplit()).toBeNull();
    localStorage.setItem(BED_SPLIT_KEY, "500");
    expect(readBedSplit()).toBe(100);
  });
});

describe("cell size when the bed fills its column", () => {
  it("free beds 12–80 px, grid beds 32–144 px", () => {
    expect(fillCellSize(612, 12, true)).toBe(50); // (612-12)/12
    expect(fillCellSize(2000, 12, true)).toBe(80);
    expect(fillCellSize(100, 12, true)).toBe(12);
    expect(fillCellSize(612, 4, false)).toBe(144);
    expect(fillCellSize(400, 4, false)).toBe(94); // (400-12-12)/4
    expect(fillCellSize(100, 4, false)).toBe(32);
  });
});

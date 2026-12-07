import { describe, it, expect, beforeEach } from "vitest";
import { BED_SPLIT_KEY, clampBedSplit, readBedSplit, splitIsWide, writeBedSplit } from "@/lib/bedSplit";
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

describe("side by side from 42rem, like the container query", () => {
  it("compares the exact width with 42 × the root font size", () => {
    expect(splitIsWide(671.5, 16)).toBe(false);
    expect(splitIsWide(672, 16)).toBe(true);
    expect(splitIsWide(700, 18)).toBe(false); // 42rem = 756 px
  });
});

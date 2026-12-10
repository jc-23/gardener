import { describe, it, expect } from "vitest";
import { MINI_WIDTH_PX, miniCellPx, miniMaxWidth, wideBeds } from "@/lib/overviewWide";

const bed = (id: string, width: number) => ({ id, width });

describe("wide beds in the overview", () => {
  it("a bed more than 1.5 times as wide as the narrowest takes two columns", () => {
    // Tobi's garden: 120 cm wide beds and one merged bed 280 cm wide (10 cm cells).
    const beds = [bed("1", 12), bed("2", 12), bed("3+4", 28), bed("5", 12)];
    expect([...wideBeds(beds)]).toEqual(["3+4"]);
  });

  it("exactly 1.5 times as wide stays in one column", () => {
    expect(wideBeds([bed("a", 4), bed("b", 6)]).size).toBe(0);
  });

  it("a single bed, or beds all alike, never span", () => {
    expect(wideBeds([bed("a", 30)]).size).toBe(0);
    expect(wideBeds([bed("a", 8), bed("b", 8)]).size).toBe(0);
    expect(wideBeds([]).size).toBe(0);
  });

  it("a wide card's miniature may use both columns and the gap between them", () => {
    expect(miniMaxWidth(false)).toBe(MINI_WIDTH_PX);
    expect(miniMaxWidth(true)).toBe(2 * MINI_WIDTH_PX + 16);
  });

  it("counts no gaps between free-bed cells", () => {
    // 120 x 500 cm free bed (10-cm cells) in a 300 px card: the height decides, without 98 px of gaps.
    expect(miniCellPx({ width: 12, height: 50 }, 300, 300, true)).toBe(Math.floor((300 - 8) / 50));
  });
});

describe("miniature cell size", () => {
  // Frame: p-1 (8 px) plus gap-0.5 (2 px) between cells.
  it("fits the width: 12 cells in 340 px", () => {
    expect(miniCellPx({ width: 12, height: 4 }, 340)).toBe(Math.floor((340 - 8 - 22) / 12));
  });

  it("fits the height when the bed is long", () => {
    // 4 x 16 in 340 x 340: height limits (340 - 8 - 30) / 16 = 18.
    expect(miniCellPx({ width: 4, height: 16 }, 340, 340)).toBe(18);
  });

  it("no height limit without a measurement", () => {
    expect(miniCellPx({ width: 12, height: 40 }, 340)).toBe(Math.floor((340 - 8 - 22) / 12));
  });

  it("clamps grid beds to 12-40 px", () => {
    expect(miniCellPx({ width: 4, height: 4 }, 1000)).toBe(40);
    expect(miniCellPx({ width: 30, height: 4 }, 200)).toBe(12);
  });

  it("clamps free beds to 3-40 px", () => {
    expect(miniCellPx({ width: 12, height: 80 }, 300, 220, true)).toBe(3);
    expect(miniCellPx({ width: 12, height: 12 }, 1000, 1000, true)).toBe(40);
    expect(miniCellPx({ width: 30, height: 30 }, 300, 300, true)).toBe(Math.floor((300 - 8) / 30));
  });

  it("counts no gaps between free-bed cells", () => {
    // 120 x 500 cm free bed (10-cm cells) in a 300 px card: the height decides, without 98 px of gaps.
    expect(miniCellPx({ width: 12, height: 50 }, 300, 300, true)).toBe(Math.floor((300 - 8) / 50));
  });
});

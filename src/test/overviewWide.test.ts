import { describe, it, expect } from "vitest";
import { MINI_WIDTH_PX, miniMaxWidth, wideBeds } from "@/lib/overviewWide";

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
});

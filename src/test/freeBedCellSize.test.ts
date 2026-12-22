import { describe, it, expect, afterEach } from "vitest";
import { freeCellSize, heightBoundBedWidth } from "@/components/planner/BedGrid";

const original = { w: window.innerWidth, h: window.innerHeight };
const setWindow = (w: number, h: number) => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: w });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: h });
};
afterEach(() => setWindow(original.w, original.h));

describe("free bed cell size", () => {
  it("a long bed in a low window gets 24 px cells and grows downwards", () => {
    expect(freeCellSize(1250, 700, 12, 48)).toBe(24);
  });
  it("a short bed still fits the height as before", () => {
    expect(freeCellSize(1250, 700, 12, 24)).toBe(28);
  });
  it("a narrow column limits it to its width", () => {
    expect(freeCellSize(252, 700, 12, 48)).toBe(20);
  });
  it("never below 12 px", () => {
    expect(freeCellSize(100, 700, 12, 48)).toBe(12);
  });
  it("never above 40 px", () => {
    expect(freeCellSize(2000, 2000, 12, 12)).toBe(40);
  });
  it("the side-by-side column follows the same rule", () => {
    setWindow(1920, 1000); // editor height 700
    expect(heightBoundBedWidth(12, 48, true)).toBe(12 * 24 + 12);
    expect(heightBoundBedWidth(12, 24, true)).toBe(12 * 28 + 12);
  });
});

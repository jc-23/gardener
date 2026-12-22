import { describe, it, expect } from "vitest";
import { dateFromWeeks, formatDayMonth, parseDayMonth, weeksFromDate } from "@/lib/sowDate";

const frost = "2026-05-18";

describe("parseDayMonth", () => {
  it("reads day and month with the usual separators", () => {
    expect(parseDayMonth("10.3.", 2026)).toEqual(new Date(2026, 2, 10));
    expect(parseDayMonth("10/03", 2026)).toEqual(new Date(2026, 2, 10));
    expect(parseDayMonth("1 4", 2026)).toEqual(new Date(2026, 3, 1));
    expect(parseDayMonth("01-04", 2026)).toEqual(new Date(2026, 3, 1));
  });
  it("rejects dates that do not exist and other text", () => {
    expect(parseDayMonth("29.02.", 2026)).toBeNull();
    expect(parseDayMonth("31.04.", 2026)).toBeNull();
    expect(parseDayMonth("abc", 2026)).toBeNull();
    expect(parseDayMonth("", 2026)).toBeNull();
    expect(parseDayMonth("10.03.2026", 2026)).toBeNull();
  });
});

describe("weeks from the last frost", () => {
  it("rounds to whole weeks, counting calendar days across the clock change", () => {
    expect(weeksFromDate(new Date(2026, 2, 10), frost)).toBe(-10); // 69 Tage → −9,86
    expect(weeksFromDate(new Date(2026, 2, 25), frost)).toBe(-8); // 54 Tage → −7,7
    expect(weeksFromDate(new Date(2026, 0, 1), frost)).toBe(-20); // 137 Tage → −19,57
  });
  it("caps far dates at 26 weeks", () => {
    expect(weeksFromDate(new Date(2026, 11, 31), frost)).toBe(26);
  });
  it("turns weeks back into a day and month", () => {
    expect(formatDayMonth(dateFromWeeks(-10, frost))).toBe("09.03.");
    expect(formatDayMonth(dateFromWeeks(0, frost))).toBe("18.05.");
  });
});

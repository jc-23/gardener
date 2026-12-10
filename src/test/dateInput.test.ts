import { describe, it, expect } from "vitest";
import { editText, isCompleteDateInput, parseDateInput } from "@/lib/dateInput";

describe("parseDateInput", () => {
  it.each([
    ["25.7.", "2026-07-25"],
    ["25.07.", "2026-07-25"],
    ["25.7", "2026-07-25"],
    ["25 7", "2026-07-25"],
    ["25/7", "2026-07-25"],
    ["25-7-26", "2026-07-25"],
    ["25.7.26", "2026-07-25"],
    ["25.07.2027", "2027-07-25"],
    ["1.1.2026", "2026-01-01"],
    ["2026-07-25", "2026-07-25"],
    ["  25.7.  ", "2026-07-25"],
    ["29.2.2028", "2028-02-29"],
    // A German phone keypad has a comma, no full stop.
    ["25,7,", "2026-07-25"],
    ["25,07,2026", "2026-07-25"],
  ])("%s → %s", (text, iso) => {
    expect(parseDateInput(text, 2026)).toBe(iso);
  });

  it("empty means no date", () => {
    expect(parseDateInput("", 2026)).toBe("");
    expect(parseDateInput("   ", 2026)).toBe("");
  });

  it.each(["31.2.", "0.5.", "32.1.", "25.13.", "29.2.2026", "abc", "25", "25.7.202", "2026-13-01", "1.2.3.4"])("%s is not a date", (text) => {
    expect(parseDateInput(text, 2026)).toBeNull();
  });

  it("without a year: the given year", () => {
    expect(parseDateInput("18.5.", 2027)).toBe("2027-05-18");
  });
});

describe("isCompleteDateInput", () => {
  it.each([
    ["2026-07-25", true],
    ["25.07.2026", true],
    ["25.7.2026", true],
    ["25,7,2026", true],
    ["25.07.20", false],
    ["25.07.202", false],
    ["25.7.", false],
  ])("%s → %s", (text, done) => {
    expect(isCompleteDateInput(text)).toBe(done);
  });
});

describe("editText", () => {
  it("numbers with the year, or day and month only", () => {
    expect(editText("2026-07-05", "date")).toBe("05.07.2026");
    expect(editText("2026-05-18", "dayMonth")).toBe("18.05.");
    expect(editText("", "date")).toBe("");
  });
});

import { describe, it, expect } from "vitest";
import { formatNumberInput, parseNumberInput } from "@/lib/numberInput";

describe("parseNumberInput", () => {
  it("reads a decimal comma or point within the range", () => {
    expect(parseNumberInput("2,5", 0.1, 50)).toBe(2.5);
    expect(parseNumberInput(" 3.25 ", 0, 100)).toBe(3.25);
    expect(parseNumberInput("50", 0.1, 50)).toBe(50);
  });
  it("empty is no value, anything else outside is invalid", () => {
    expect(parseNumberInput("", 0.1, 50)).toBeNull();
    expect(parseNumberInput("0", 0.1, 50)).toBe("invalid");
    expect(parseNumberInput("80", 0.1, 50)).toBe("invalid");
    expect(parseNumberInput("abc", 0.1, 50)).toBe("invalid");
    expect(parseNumberInput("1,2,3", 0, 100)).toBe("invalid");
  });
  it("formats with a decimal comma", () => {
    expect(formatNumberInput(2.5)).toBe("2,5");
    expect(formatNumberInput(undefined)).toBe("");
  });
});

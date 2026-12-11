import { describe, it, expect } from "vitest";
import { nextSort } from "@/lib/tableSort";

describe("nextSort", () => {
  it("reverses the direction on the same column", () => {
    expect(nextSort({ key: "name", dir: "asc" }, "name")).toEqual({ key: "name", dir: "desc" });
    expect(nextSort({ key: "name", dir: "desc" }, "name")).toEqual({ key: "name", dir: "asc" });
  });

  it("starts ascending on another column", () => {
    expect(nextSort<"name" | "year">({ key: "name", dir: "desc" }, "year")).toEqual({ key: "year", dir: "asc" });
  });
});

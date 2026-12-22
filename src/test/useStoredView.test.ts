import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useStoredView } from "@/hooks/useStoredView";

const KEY = "test-view";
const VALUES = ["list", "table"] as const;

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("useStoredView", () => {
  it("starts with the stored choice", () => {
    localStorage.setItem(KEY, "table");
    const { result } = renderHook(() => useStoredView(KEY, VALUES, "list"));
    expect(result.current[0]).toBe("table");
  });

  it("falls back on garbage or nothing", () => {
    localStorage.setItem(KEY, "grid");
    expect(renderHook(() => useStoredView(KEY, VALUES, "list")).result.current[0]).toBe("list");
    localStorage.removeItem(KEY);
    expect(renderHook(() => useStoredView(KEY, VALUES, "list")).result.current[0]).toBe("list");
  });

  it("remembers a new choice", () => {
    const { result } = renderHook(() => useStoredView(KEY, VALUES, "list"));
    act(() => result.current[1]("table"));
    expect(result.current[0]).toBe("table");
    expect(localStorage.getItem(KEY)).toBe("table");
  });

  it("still switches when storage refuses the write", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    const { result } = renderHook(() => useStoredView(KEY, VALUES, "list"));
    act(() => result.current[1]("table"));
    expect(result.current[0]).toBe("table");
  });
});

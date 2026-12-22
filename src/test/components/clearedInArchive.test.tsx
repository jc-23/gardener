import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HarvestReady } from "@/components/dashboard/HarvestReady";
import { useHarvestReady } from "@/hooks/useHarvestReady";
import { useToday } from "@/hooks/useToday";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting } from "@/types/garden";
import { seed, setupPlannerEnv } from "./sequenceHarness";

/** "Abgeräumt" in December, when the season is archived and the garden already holds next year's plan. */
const bed = (cells: CellPlanting[]): Bed => ({ id: "b4", name: "Beet 4", x: 0, y: 0, width: 12, height: 20, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells });
const at = (plantId: string, cellY: number, over: Partial<CellPlanting> = {}): CellPlanting => ({ cellX: 0, cellY, plantId, kind: "single", spanX: 6, spanY: 6, ...over });
const cabbage = at("cabbage", 0, { plantedDate: "2026-09-10" });
const next = at("cabbage", 8);
const plan = () => useStore.getState().gardens[0].beds[0].cells;
const old = () => useStore.getState().seasonArchives[0].beds[0].cells;

function Rows() { return <HarvestReady items={useHarvestReady(useToday())} />; }

function open(planCells: CellPlanting[]) {
  seed([bed(planCells)]);
  useStore.setState((s) => ({
    advancedFeatures: true, lastFrostDate: "2026-05-18",
    gardens: s.gardens.map((g) => ({ ...g, season: "2027" })),
    seasonArchives: [{ season: "2026", gardenId: s.gardens[0].id, gardenName: "Garten", beds: [bed([cabbage])], archivedAt: "2026-12-12T08:00:00.000Z" }],
  }));
  render(<MemoryRouter><ToastProvider><Rows /></ToastProvider></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: /dashboard\.cleared/ }));
  return within(screen.getByRole("dialog"));
}

beforeEach(() => { setupPlannerEnv(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 14, 12)); });
afterEach(() => { cleanup(); vi.useRealTimers(); useStore.setState({ seasonArchives: [] }); });

describe("clearing a planting of the archived season", () => {
  it("dates it in the archive, takes it out of the plan, says so before, and can be undone", () => {
    const dialog = open([cabbage, next]);
    expect(dialog.getByText("dashboard.clearedLeavesPlan")).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "common.save" }));
    expect(old()).toEqual([{ ...cabbage, clearedDate: "2026-12-14" }]);
    expect(plan()).toEqual([next]);
    act(() => fireEvent.click(screen.getByRole("button", { name: "common.undo" })));
    expect(old()).toEqual([cabbage]);
    expect(plan()).toEqual([cabbage, next]);
  });
  it("next season's crop stays and nothing is announced", () => {
    const dialog = open([next]);
    expect(dialog.queryByText("dashboard.clearedLeavesPlan")).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "common.save" }));
    expect(old()[0].clearedDate).toBe("2026-12-14");
    expect(plan()).toEqual([next]);
  });
});

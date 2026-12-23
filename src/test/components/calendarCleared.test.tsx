import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CalendarPage } from "@/components/calendar/CalendarPage";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting } from "@/types/garden";

const potato = (x: number, over: Partial<CellPlanting> = {}): CellPlanting => ({ cellX: x, cellY: 0, plantId: "potato", ...over });
function show(cells: CellPlanting[]) {
  const bed: Bed = { id: "b", name: "Beet", x: 0, y: 0, width: 4, height: 2, cells, environmentType: "outdoor_bed" };
  useStore.setState({ gardens: [{ id: "g1", name: "G", season: "2026", beds: [bed], createdAt: "", updatedAt: "" }], seasonArchives: [], customPlants: [], lastFrostDate: "2026-05-18" });
  render(<MemoryRouter><ToastProvider><CalendarPage /></ToastProvider></MemoryRouter>);
}
/** The rows of "Jetzt dran". */
const now = () => within(screen.getByRole("heading", { name: /^calendar\.nowDue/ }).closest("section, div")!);
/** The bars of the crop in the season chart, as text. */
const bars = () => screen.getByRole("img", { name: /potato/ }).getAttribute("aria-label")!;

// 10 April + 90…120 days: potatoes are ready from 9 July to about 8 August.
beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 6, 25, 10) }));
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("calendar and cleared crops", () => {
  it("a crop still in the bed is due", () => {
    show([potato(0, { plantedDate: "2026-04-10" })]);
    expect(now().getByText(/potato/)).toBeInTheDocument();
  });

  it("a cleared crop is not due any more, without three weeks' grace", () => {
    show([potato(0, { plantedDate: "2026-04-10", clearedDate: "2026-07-20" })]);
    expect(now().queryByText(/potato/)).toBeNull();
    expect(now().getByText("calendar.nothingNow")).toBeInTheDocument();
    expect(bars()).toMatch(/harvest: .*20\./);
  });

  it("cleared before the harvest: no harvest at all", () => {
    show([potato(0, { plantedDate: "2026-04-10", clearedDate: "2026-05-20" })]);
    expect(bars()).not.toContain("harvest");
  });

  it("one of two still stands: due", () => {
    show([potato(0, { plantedDate: "2026-04-10", clearedDate: "2026-07-20" }), potato(1, { plantedDate: "2026-04-12" })]);
    expect(now().getByText(/potato/)).toBeInTheDocument();
  });

  it("without a planting date: the usual season ends with the clearing too", () => {
    show([potato(0, { clearedDate: "2026-07-20" })]);
    expect(now().queryByText(/potato/)).toBeNull();
  });
});

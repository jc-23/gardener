import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useStore } from "@/store";
import { ToastProvider } from "@/components/ui/Toast";
import { HarvestReady } from "@/components/dashboard/HarvestReady";
import { useHarvestReady } from "@/hooks/useHarvestReady";
import { todayISO } from "@/lib/format";
import type { CellPlanting, Garden } from "@/types/garden";

// Carrot 60–80 days: the first two are late (in the three weeks' grace), the third is not ripe yet.
const NOW = new Date(2026, 11, 11, 12);
const cells: CellPlanting[] = [
  { cellX: 0, cellY: 0, plantId: "carrot", plantedDate: "2026-09-18" },
  { cellX: 1, cellY: 0, plantId: "carrot", plantedDate: "2026-09-20" },
  { cellX: 2, cellY: 0, plantId: "carrot", plantedDate: "2026-11-01" },
];
const garden = {
  id: "g", name: "G", season: "2026",
  beds: [{ id: "b", name: "Beet 3", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed", cells }],
} as unknown as Garden;

function Today() {
  return <HarvestReady items={useHarvestReady(NOW)} />;
}
const renderToday = () => render(<MemoryRouter><ToastProvider><Today /></ToastProvider></MemoryRouter>);
const bedCells = () => useStore.getState().gardens[0].beds[0].cells;
const dialog = () => screen.getByRole("dialog");
const dateField = () => within(dialog()).getByLabelText(/dashboard.clearedDate/) as HTMLInputElement;
const saveButton = () => within(dialog()).getByRole("button", { name: "common.save" });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  useStore.setState({ gardens: [garden], lastFrostDate: "2026-05-18", gridCellSizeCm: 30, advancedFeatures: true });
});

describe("Heute: bereits abgeräumt", () => {
  it("has no button without advanced features", () => {
    useStore.setState({ advancedFeatures: false });
    renderToday();
    expect(screen.queryByRole("button", { name: /dashboard.clearedFor/ })).toBeNull();
  });

  it("sets the chosen date on the counted plantings only, and undo takes it back", async () => {
    const user = userEvent.setup();
    renderToday();
    await user.click(screen.getByRole("button", { name: /dashboard.clearedFor/ }));
    await user.click(dateField());
    expect(dateField().value).toBe(todayISO().split("-").toReversed().join("."));

    fireEvent.change(dateField(), { target: { value: "2026-12-01" } });
    await user.click(saveButton());

    expect(bedCells().map((c) => c.clearedDate)).toEqual(["2026-12-01", "2026-12-01", undefined]);
    expect(screen.queryByRole("button", { name: /dashboard.clearedFor/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "common.undo" }));
    expect(bedCells().map((c) => c.clearedDate)).toEqual([undefined, undefined, undefined]);
  });

  it("refuses a date in the future or before planting", async () => {
    const user = userEvent.setup();
    renderToday();
    await user.click(screen.getByRole("button", { name: /dashboard.clearedFor/ }));

    fireEvent.change(dateField(), { target: { value: "2026-12-12" } });
    expect(saveButton()).toBeDisabled();
    expect(within(dialog()).getByText("dashboard.clearedFuture")).toBeInTheDocument();

    fireEvent.change(dateField(), { target: { value: "2026-09-19" } });
    expect(saveButton()).toBeDisabled();
    expect(within(dialog()).getByText("dashboard.clearedOrder")).toBeInTheDocument();

    await user.click(within(dialog()).getByRole("button", { name: "common.cancel" }));
    expect(bedCells()).toEqual(cells);
  });
});

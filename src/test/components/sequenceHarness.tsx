import { vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, Garden } from "@/types/garden";

/** Planner tests for crop sequences: today is 9 Dec 2026, last frost 18 May. */
export function seed(beds: Bed[], advancedFeatures = true) {
  const garden: Garden = { id: "g1", name: "Garten", beds, season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [], advancedFeatures, lastFrostDate: "2026-05-18" });
}
export const bedNow = (id: string) => useStore.getState().gardens[0].beds.find((b) => b.id === id)!;

export function setupPlannerEnv() {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T10:00:00") });
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); });
}

export function renderPlanner(bedId: string, placePlantId?: string) {
  const view = render(
    <MemoryRouter initialEntries={[{ pathname: "/", search: `?bed=${bedId}`, state: placePlantId ? { placePlantId } : null }]}>
      <ToastProvider><GardenPlanner /></ToastProvider>
    </MemoryRouter>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`button[data-x="${x}"][data-y="${y}"]:not([data-block])`)!;
  return { ...view, grid, cell };
}

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const garden = (cells: CellPlanting[] | undefined, over: Partial<Bed> = {}) => ({
  id: "old", name: "Aus Datei", season: "2026", createdAt: "", updatedAt: "",
  beds: [{ id: "b", name: "Beet", x: 0, y: 0, width: 12, height: 20, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells, ...over }],
}) as unknown as Garden;

async function importFile(gardens: unknown[]): Promise<Garden[]> {
  const { container } = render(<MemoryRouter><GardenPlanner /></MemoryRouter>);
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  await userEvent.upload(input, new File([JSON.stringify(gardens)], "gardens.json", { type: "application/json" }));
  await waitFor(() => expect(useStore.getState().gardens.some((g) => g.name === "Aus Datei")).toBe(true));
  return useStore.getState().gardens.filter((g) => g.name === "Aus Datei");
}

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
  useStore.setState({ gardens: [garden([])].map((g) => ({ ...g, id: "g1", name: "Garten" })), activeGardenId: "g1", customPlants: [] });
});

describe("importing a garden file", () => {
  it("moves plantings that stick out of a free bed inside", async () => {
    const [g] = await importFile([garden([{ cellX: 9, cellY: 2, plantId: "cabbage", kind: "single", spanX: 5, spanY: 6 }])]);
    expect(g.beds[0].cells).toEqual([expect.objectContaining({ cellX: 7, cellY: 2, spanX: 5, spanY: 6 })]);
  });

  it("moves old own-plant ids to the catalogue", async () => {
    const [g] = await importFile([garden([{ cellX: 0, cellY: 0, plantId: "custom-tagetes", kind: "single", spanX: 2, spanY: 2 }])]);
    expect(g.beds[0].cells[0].plantId).toBe("marigold");
  });

  it("takes a bed without plantings and skips entries that are no garden", async () => {
    const [g] = await importFile([{ name: "ohne Beete" }, garden(undefined)]);
    expect(g.beds[0].cells).toEqual([]);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden, SeasonArchive } from "@/types/garden";

const bed = (cells: CellPlanting[]): Bed => ({ id: "b1", name: "Beet 1", x: 0, y: 0, width: 4, height: 3, cells, environmentType: "outdoor_bed" });
const cabbage = { cellX: 0, cellY: 0, plantId: "cabbage" } as CellPlanting;

function seed(advanced: boolean, cells: CellPlanting[] = [cabbage]) {
  const garden: Garden = { id: "g1", name: "Garten", beds: [bed(cells)], season: "2027", createdAt: "", updatedAt: "" };
  const archive: SeasonArchive = {
    season: "2026", gardenId: "g1", gardenName: "Garten", archivedAt: "2027-01-02T10:00:00Z",
    beds: [bed([{ cellX: 0, cellY: 0, plantId: "kale" } as CellPlanting, { cellX: 3, cellY: 2, plantId: "kale" } as CellPlanting, { cellX: 1, cellY: 0, plantId: "potato" } as CellPlanting])],
  };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, seasonArchives: [archive], advancedFeatures: advanced, lastFrostDate: "2026-05-18" });
}

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); });
});

function renderPlanner() {
  const view = render(
    <MemoryRouter initialEntries={["/?bed=b1"]}>
      <GardenPlanner />
    </MemoryRouter>,
  );
  const cell = (x: number, y: number) => view.container.querySelector<HTMLElement>(`[data-bed-grid] [data-x="${x}"][data-y="${y}"]`)!;
  return { ...view, cell };
}

describe("crop rotation in the bed editor", () => {
  it("shows the bed's rotation line and the break in the inspector (advanced)", async () => {
    seed(true);
    const { cell } = renderPlanner();
    expect(screen.getByTestId("bed-rotation")).toHaveTextContent("planner.rotation.editorLine");
    await userEvent.click(cell(0, 0));
    expect(screen.getAllByText(/planner\.rotation\.pauseHint/).length).toBeGreaterThan(0);
  });

  it("moving cabbage onto last year's kale reports the break", async () => {
    seed(true, [{ cellX: 2, cellY: 1, plantId: "cabbage" } as CellPlanting]);
    const { cell } = renderPlanner();
    await userEvent.click(cell(2, 1));
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    await userEvent.click(cell(3, 2));
    expect(useStore.getState().gardens[0].beds[0].cells[0]).toMatchObject({ cellX: 3, cellY: 2 });
    expect(screen.getAllByText(/planner\.rotation\.pauseHint/).length).toBeGreaterThan(0);
  });

  it("without advanced features neither line nor break shows", async () => {
    seed(false);
    const { cell } = renderPlanner();
    expect(screen.queryByTestId("bed-rotation")).toBeNull();
    await userEvent.click(cell(0, 0));
    expect(screen.queryByText(/planner\.rotation\.pauseHint/)).toBeNull();
  });
});

describe("the break shows before placing (Tobi 12.12.2026)", () => {
  const free = (cells: CellPlanting[]): Bed => ({ id: "b1", name: "Beet 1", x: 0, y: 0, width: 12, height: 30, layout: "free", cellSizeCm: 10, cells, environmentType: "outdoor_bed" });
  const block = (plantId: string, x: number, y: number, w: number, h: number) => ({ plantId, cellX: x, cellY: y, spanX: w, spanY: h, kind: "single" }) as CellPlanting;
  function seedFree() {
    const garden: Garden = { id: "g1", name: "Garten", beds: [free([])], season: "2027", createdAt: "", updatedAt: "" };
    const archive: SeasonArchive = {
      season: "2026", gardenId: "g1", gardenName: "Garten", archivedAt: "2027-01-02T10:00:00Z",
      // potatoes on top, one small kale in the bottom corner
      beds: [free([block("potato", 0, 0, 12, 10), block("kale", 10, 28, 2, 2)])],
    };
    useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, seasonArchives: [archive], advancedFeatures: true, lastFrostDate: "2026-05-18" });
  }
  const pick = async (name: string) => {
    await userEvent.type(screen.getAllByLabelText("plants.search")[0], name);
    const list = screen.getAllByLabelText("palette.listLabel")[0];
    await userEvent.click((await within(list).findAllByRole("button", { name: new RegExp(name, "i") }))[0]);
  };

  it("a planting within its break carries ⚠ without being chosen (free and grid bed)", () => {
    seedFree();
    const kale = block("kale", 4, 12, 4, 4); // far from last year's kale corner
    useStore.setState((st) => ({ gardens: st.gardens.map((g) => ({ ...g, beds: [free([kale])] })) }));
    const { container, unmount } = renderPlanner();
    const card = container.querySelector<HTMLElement>('[data-block][data-x="4"][data-y="12"]')!;
    expect(card).toHaveAttribute("data-conflict", "true");
    expect(card.getAttribute("aria-label")).toMatch(/planner\.rotation\.pauseHint/);
    unmount();
    seed(true);
    const { cell } = renderPlanner();
    expect(cell(0, 0).getAttribute("aria-label")).toMatch(/planner\.rotation\.pauseHint/);
  });

  it("choosing a brassica warns at once: its break holds for the whole bed", async () => {
    seedFree();
    const { container } = renderPlanner();
    await pick("cabbage");
    expect(screen.getAllByText(/planner\.rotation\.pauseHint/).length).toBeGreaterThan(0);
    expect(container.querySelectorAll("[data-pause-mark]")).toHaveLength(0);
  });

  it("choosing a tomato hatches last year's potato ground, no warning yet", async () => {
    seedFree();
    const { container } = renderPlanner();
    await pick("tomato");
    expect(container.querySelectorAll("[data-pause-mark]")).toHaveLength(1);
    expect(screen.getByText("planner.legendPause")).toBeInTheDocument();
    expect(screen.queryByText(/planner\.rotation\.pauseHint/)).toBeNull();
  });

  it("off season the suggestions show the demand due this year (after potatoes: medium feeders)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 12));
    try {
      seedFree();
      renderPlanner();
      const list = screen.getAllByLabelText("palette.listLabel")[0];
      const reasons = within(list).getAllByText(/palette\.reason\.fitsBed/);
      expect(reasons.length).toBeGreaterThan(0);
      for (const r of reasons) expect(r).toHaveTextContent("palette.reason.due");
    } finally {
      vi.useRealTimers();
    }
  });

  it("the suggestions leave out plants on a break; the search still finds them", async () => {
    seedFree();
    renderPlanner();
    const list = screen.getAllByLabelText("palette.listLabel")[0];
    expect(within(list).getAllByRole("button").length).toBeGreaterThan(0);
    expect(within(list).queryAllByRole("button", { name: /kale|cabbage|broccoli|kohlrabi|radish|tomato|potato|pepper|eggplant/i })).toHaveLength(0);
    await userEvent.type(screen.getAllByLabelText("plants.search")[0], "kale");
    expect((await within(list).findAllByRole("button", { name: /kale/i })).length).toBeGreaterThan(0);
  });
});

describe("standing time in the editor (Tobi 12.12.2026)", () => {
  const strawberry = (plantedDate?: string) => ({ cellX: 1, cellY: 1, plantId: "strawberry", plantedDate }) as CellPlanting;

  it("a strawberry past its standing time carries ⚠ without being chosen; the inspector counts the years", async () => {
    seed(true, [strawberry("2024-06-01")]);
    const { cell } = renderPlanner();
    expect(cell(1, 1).getAttribute("aria-label")).toMatch(/planner\.standing\.expired/);
    await userEvent.click(cell(1, 1));
    expect(screen.getAllByText(/planner\.standing\.expired/).length).toBeGreaterThan(0);
  });

  it("within its standing time: no ⚠, the inspector shows the standing year", async () => {
    seed(true, [strawberry("2025-06-01")]);
    const { cell } = renderPlanner();
    expect(cell(1, 1).getAttribute("aria-label")).not.toMatch(/planner\.standing/);
    await userEvent.click(cell(1, 1));
    expect(screen.getAllByTestId("standing-year")[0]).toHaveTextContent("planner.standing.year");
  });

  it("without a planting date or without advanced features nothing shows", async () => {
    seed(true, [strawberry()]);
    const first = renderPlanner();
    expect(first.cell(1, 1).getAttribute("aria-label")).not.toMatch(/planner\.standing/);
    await userEvent.click(first.cell(1, 1));
    expect(screen.queryByTestId("standing-year")).toBeNull();
    first.unmount();
    seed(false, [strawberry("2024-06-01")]);
    const { cell } = renderPlanner();
    expect(cell(1, 1).getAttribute("aria-label")).not.toMatch(/planner\.standing/);
  });
});

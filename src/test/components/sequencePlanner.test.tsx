import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";
import { addDays } from "date-fns";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { toISODate } from "@/lib/format";

const plants = (plantsData as unknown as { plants?: Plant[] }).plants ?? (plantsData as unknown as Plant[]);
const potato = (x: number): CellPlanting => ({ cellX: x, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" });
// Kale stands over the winter: its computed end (75 days) is too early, so the clearing date is set.
const kale = (x: number): CellPlanting => ({ cellX: x, cellY: 0, plantId: "kale", plantedDate: "2026-07-20", clearedDate: "2027-02-15" });
const beet4 = (): Bed => ({ id: "b4", name: "Beet 4", x: 0, y: 0, width: 2, height: 2, cells: [potato(0), kale(0), potato(1), kale(1)], environmentType: "outdoor_bed" });

function seed(beds: Bed[], advancedFeatures = true) {
  const garden: Garden = { id: "g1", name: "Garten", beds, season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [], advancedFeatures, lastFrostDate: "2026-05-18" });
}
export const bedNow = (id: string) => useStore.getState().gardens[0].beds.find((b) => b.id === id)!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T10:00:00") });
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); });
  seed([beet4()]);
});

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

describe("planner with a crop sequence (Beet 4)", () => {
  it("opens on the section of today: kale from August, a tap selects the kale", async () => {
    const { cell } = renderPlanner("b4");
    expect(cell(0, 0)).toHaveAttribute("aria-label", expect.stringMatching(/kale/i));
    await userEvent.click(cell(0, 0));
    expect(cell(0, 0)).toHaveAttribute("aria-pressed", "true");
  });

  it("in July the badge selects the kale under the potatoes", async () => {
    const { cell, grid } = renderPlanner("b4");
    await userEvent.click(screen.getByRole("button", { name: /planner\.sequence\.change/ }));
    expect(cell(0, 0)).toHaveAttribute("data-leaving", "true");
    const badge = grid().querySelectorAll<HTMLElement>("[data-badge]")[0];
    await userEvent.click(badge);
    expect(badge).toHaveAttribute("aria-pressed", "true");
  });
});

describe("placing a following crop in a later section", () => {
  const potatoBlock: CellPlanting = { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", kind: "single", rowDir: "length", spanX: 6, spanY: 6 };
  // A bed shows its sections only with a crop sequence: radish, then lettuce on another part of it. Their
  // change in October starts a section without the potatoes.
  const radishBlock: CellPlanting = { cellX: 8, cellY: 8, plantId: "radish", plantedDate: "2026-04-01", clearedDate: "2026-10-01", kind: "single", spanX: 3, spanY: 3 };
  const lettuceBlock: CellPlanting = { ...radishBlock, plantId: "lettuce", plantedDate: "2026-10-01", clearedDate: "2026-11-15" };
  const freeBed = (): Bed => ({ id: "f", name: "Frei", x: 0, y: 1, width: 12, height: 12, layout: "free", cellSizeCm: 10, cells: [potatoBlock, radishBlock, lettuceBlock], paths: [], environmentType: "outdoor_bed" });
  const gridBed = (): Bed => ({ id: "r", name: "Raster", x: 0, y: 2, width: 2, height: 1, environmentType: "outdoor_bed",
    cells: [{ cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10" },
      { cellX: 1, cellY: 0, plantId: "radish", plantedDate: "2026-04-01", clearedDate: "2026-10-01" },
      { cellX: 1, cellY: 0, plantId: "lettuce", plantedDate: "2026-10-01", clearedDate: "2026-11-15" }] });
  const lastSection = () => within(screen.getByRole("group", { name: "planner.sequence.sections" })).getAllByRole("button").at(-1)!;

  it("free bed: kale on the potato ground after its end; undo restores both", async () => {
    seed([freeBed()]);
    const { grid } = renderPlanner("f", "kale");
    await userEvent.click(lastSection());
    const cell = () => grid().querySelector<HTMLElement>('[data-x="2"][data-y="2"]:not([data-block])')!;
    await userEvent.click(cell());
    await userEvent.click(cell());
    const cells = bedNow("f").cells;
    expect(cells.map((c) => [c.plantId, c.plantedDate, c.clearedDate])).toEqual([
      ["potato", "2026-04-10", "2026-08-08"],
      ["radish", "2026-04-01", "2026-10-01"],
      ["lettuce", "2026-10-01", "2026-11-15"],
      ["kale", "2026-08-08", undefined],
    ]);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(bedNow("f").cells).toEqual(freeBed().cells);
  });

  it("grid bed: kale on the potato cell after its end", async () => {
    seed([gridBed()]);
    const { cell } = renderPlanner("r", "kale");
    await userEvent.click(lastSection());
    await userEvent.click(cell(0, 0));
    expect(bedNow("r").cells.filter((c) => c.cellX === 0).map((c) => [c.plantId, c.plantedDate, c.clearedDate])).toEqual([
      ["potato", "2026-04-10", "2026-08-08"],
      ["kale", "2026-08-08", undefined],
    ]);
  });

  it("without advanced features there is no section bar and the potatoes stay alone", async () => {
    seed([{ ...gridBed(), cells: gridBed().cells.slice(0, 1) }], false);
    const { cell } = renderPlanner("r", "kale");
    expect(screen.queryByRole("group", { name: "planner.sequence.sections" })).toBeNull();
    await userEvent.click(cell(0, 0));
    expect(bedNow("r").cells).toHaveLength(1);
  });
});

describe("neighbours count only within the chosen section", () => {
  const bed = (): Bed => ({ id: "n", name: "N", x: 0, y: 0, width: 4, height: 1, environmentType: "outdoor_bed", cells: [
    { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" },
    { cellX: 1, cellY: 0, plantId: "tomato", plantedDate: "2026-08-01", clearedDate: "2026-10-15" },
    // A crop sequence further along, so the bed has sections.
    { cellX: 3, cellY: 0, plantId: "radish", plantedDate: "2026-04-01", clearedDate: "2026-05-01" },
    { cellX: 3, cellY: 0, plantId: "lettuce", plantedDate: "2026-05-01", clearedDate: "2026-06-15" },
  ] });

  it("tomato after the potatoes: no conflict in autumn, one in a bed without sections", async () => {
    seed([bed()]);
    const { cell, unmount } = renderPlanner("n");
    const bar = screen.getByRole("group", { name: "planner.sequence.sections" });
    await userEvent.click(within(bar).getAllByRole("button").at(-1)!);
    expect(cell(0, 0).getAttribute("aria-label")).toMatch(/potato/i);
    expect(cell(1, 0).getAttribute("aria-label")).toMatch(/tomato/i);
    expect(cell(1, 0).getAttribute("aria-label")).not.toMatch(/planner\.conflictWith/);
    unmount();
    // Without a crop sequence the bed has no sections: all plantings count, the potatoes are a bad neighbour.
    seed([{ ...bed(), cells: bed().cells.slice(0, 2) }]);
    const again = renderPlanner("n");
    expect(again.cell(1, 0).getAttribute("aria-label")).toMatch(/planner\.conflictWith/);
  });
});

describe("review fixes", () => {
  it("a grid tap in an early section keeps a later crop of the cell and ends before it", async () => {
    seed([{ id: "z", name: "Z", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed",
      cells: [{ cellX: 0, cellY: 0, plantId: "zucchini", plantedDate: "2026-07-01" },
        { cellX: 1, cellY: 0, plantId: "radish", plantedDate: "2026-04-01", clearedDate: "2026-05-01" },
        { cellX: 1, cellY: 0, plantId: "spinach", plantedDate: "2026-05-01", clearedDate: "2026-06-15" }] }]);
    const { cell } = renderPlanner("z", "lettuce");
    await userEvent.click(within(screen.getByRole("group", { name: "planner.sequence.sections" })).getAllByRole("button")[0]);
    await userEvent.click(cell(0, 0));
    const cells = bedNow("z").cells;
    expect(cells.find((c) => c.plantId === "zucchini")).toBeDefined();
    expect(cells.find((c) => c.plantId === "lettuce")).toMatchObject({ plantedDate: "2026-01-01", clearedDate: "2026-07-01" });
  });

  it("plantings outside the season year stay visible", async () => {
    seed([{ id: "o", name: "O", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed",
      cells: [{ cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10" }, { cellX: 1, cellY: 0, plantId: "garlic", plantedDate: "2025-03-01" }] }]);
    const { cell } = renderPlanner("o");
    expect(cell(1, 0)).toHaveAttribute("aria-label", expect.stringMatching(/garlic/i));
  });

  it("only plantings outside the year: placing works as before (no planting date)", async () => {
    seed([{ id: "p", name: "P", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed",
      cells: [{ cellX: 0, cellY: 0, plantId: "garlic", plantedDate: "2025-03-01" }] }]);
    const { cell } = renderPlanner("p", "lettuce");
    await userEvent.click(cell(1, 0));
    // deploy also has fix/no-planted-date-on-place: setting in a bed without a sequence enters no date.
    const lettuce = bedNow("p").cells.find((c) => c.plantId === "lettuce");
    expect(lettuce).toBeDefined();
    expect(lettuce?.plantedDate).toBeUndefined();
  });
});

describe("final review fixes", () => {
  const kaleTo = (x: number, planted: string): CellPlanting => ({ cellX: x, cellY: 0, plantId: "kale", plantedDate: planted, clearedDate: "2027-02-15" });

  it("grid, later section: a crop of the cell later on stays, the new one ends before it", async () => {
    // (2, 0) changes crops in September, which makes August a section of its own.
    seed([{ id: "l", name: "L", x: 0, y: 0, width: 3, height: 1, environmentType: "outdoor_bed",
      cells: [potato(0), kaleTo(0, "2026-07-20"), kaleTo(1, "2026-09-15"),
        { ...potato(2), clearedDate: "2026-09-15" }, kaleTo(2, "2026-09-15")] }]);
    const { cell } = renderPlanner("l", "lettuce");
    // Sections: Jan–Jun, Jul change, Aug, Sep change, Oct–Dec.
    const bar = screen.getByRole("group", { name: "planner.sequence.sections" });
    await userEvent.click(within(bar).getAllByRole("button")[2]);
    await userEvent.click(cell(1, 0));
    const at1 = bedNow("l").cells.filter((c) => c.cellX === 1);
    expect(at1.map((c) => [c.plantId, c.plantedDate, c.clearedDate])).toEqual([
      ["kale", "2026-09-15", "2027-02-15"],
      ["lettuce", "2026-08-01", "2026-09-15"],
    ]);
  });

  it("an earlier crop of the cell without clearing date gets its computed end; nothing is refused", async () => {
    seed([{ id: "e", name: "E", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed",
      cells: [potato(0), kaleTo(0, "2026-07-20"), { cellX: 1, cellY: 0, plantId: "potato", plantedDate: "2026-03-01" }] }], false);
    const { cell } = renderPlanner("e", "lettuce");
    await userEvent.click(cell(1, 0)); // December: the potatoes of (1, 0) are long gone
    const at1 = bedNow("e").cells.filter((c) => c.cellX === 1);
    expect(at1.map((c) => [c.plantId, c.clearedDate])).toEqual([["potato", "2026-06-29"], ["lettuce", undefined]]);
  });

  it("advanced features, a dated bed without a sequence: no section bar, the planting is shown", () => {
    seed([{ id: "s", name: "S", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed",
      cells: [{ cellX: 0, cellY: 0, plantId: "lettuce", plantedDate: "2026-04-01" }] }]);
    const { cell } = renderPlanner("s");
    expect(screen.queryByRole("group", { name: "planner.sequence.sections" })).toBeNull();
    expect(cell(0, 0)).toHaveAttribute("aria-label", expect.stringMatching(/lettuce/i));
  });
});

describe("„Davor …“: a crop before the selected one", () => {
  const zucchini: CellPlanting = { cellX: 0, cellY: 0, plantId: "zucchini", plantedDate: "2026-05-20" };
  const gridBed = (cells: CellPlanting[]): Bed => ({ id: "d", name: "D", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed", cells });
  const before = () => screen.getByRole("button", { name: "planner.sequence.before" });
  const pick = async (name: RegExp) => {
    const palette = within(document.querySelector("aside")!);
    await userEvent.type(palette.getByRole("searchbox"), "spinach");
    await userEvent.click((await palette.findAllByRole("button", { name }))[0]);
  };
  const dates = () => bedNow("d").cells.map((c) => [c.plantId, c.plantedDate, c.clearedDate]);

  it("grid: spinach cleared the day the zucchini is planted, from its culture time before; one undo", async () => {
    seed([gridBed([zucchini])]);
    const { cell } = renderPlanner("d");
    await userEvent.click(cell(0, 0));
    await userEvent.click(before());
    await pick(/spinach/i);
    const days = plants.find((p) => p.id === "spinach")!.harvestDaysMax;
    expect(dates()).toEqual([
      ["zucchini", "2026-05-20", undefined],
      ["spinach", toISODate(addDays(new Date("2026-05-20T00:00:00"), -days)), "2026-05-20"],
    ]);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(bedNow("d").cells).toEqual([zucchini]);
  });

  it("starts no earlier than the end of a crop already before", async () => {
    seed([gridBed([zucchini, { cellX: 0, cellY: 0, plantId: "radish", plantedDate: "2026-04-01", clearedDate: "2026-05-01" }])]);
    const { cell } = renderPlanner("d");
    await userEvent.click(within(screen.getByRole("group", { name: "planner.sequence.sections" })).getAllByRole("button").at(-1)!);
    await userEvent.click(cell(0, 0));
    await userEvent.click(before());
    await pick(/spinach/i);
    expect(dates().at(-1)).toEqual(["spinach", "2026-05-01", "2026-05-20"]);
  });

  it("no room: a crop runs right up to the selected one", async () => {
    seed([gridBed([zucchini, { cellX: 0, cellY: 0, plantId: "radish", plantedDate: "2026-04-01", clearedDate: "2026-05-20" }])]);
    const { cell } = renderPlanner("d");
    await userEvent.click(within(screen.getByRole("group", { name: "planner.sequence.sections" })).getAllByRole("button").at(-1)!);
    await userEvent.click(cell(0, 0));
    await userEvent.click(before());
    await pick(/spinach/i);
    expect(bedNow("d").cells).toHaveLength(2);
    expect(screen.getByText("planner.noRoomHere")).toBeInTheDocument();
  });

  it("free bed: on the ground of the selected planting", async () => {
    seed([{ id: "d", name: "D", x: 0, y: 0, width: 12, height: 12, layout: "free", cellSizeCm: 10, paths: [], environmentType: "outdoor_bed",
      cells: [{ ...zucchini, kind: "single", spanX: 12, spanY: 12 }] }]);
    const { grid } = renderPlanner("d");
    await userEvent.click(grid().querySelector<HTMLElement>("[data-block]")!);
    await userEvent.click(before());
    await pick(/spinach/i);
    expect(bedNow("d").cells.map((c) => [c.plantId, c.clearedDate])).toEqual([["zucchini", undefined], ["spinach", "2026-05-20"]]);
  });

  it("needs a planting date", async () => {
    seed([gridBed([{ cellX: 0, cellY: 0, plantId: "zucchini" }])]);
    const { cell } = renderPlanner("d");
    await userEvent.click(cell(0, 0));
    expect(before()).toBeDisabled();
  });
});

describe("planner for next year's season", () => {
  it("the crop list shows the season's year, also without a crop sequence", () => {
    const b: Bed = { id: "b7", name: "Beet 7", x: 0, y: 0, width: 2, height: 4, environmentType: "outdoor_bed", cells: [{ cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2027-04-20", clearedDate: "2027-09-20" }] };
    seed([b]);
    useStore.setState((s) => ({ gardens: s.gardens.map((g) => ({ ...g, season: "2027" })) }));
    const { container } = renderPlanner("b7");
    const list = container.querySelector("[aria-labelledby='crops-b7']")!;
    expect(list.querySelector("[data-stand]")).not.toBeNull();
    // Today (December 2026) is not in the year shown.
    expect(list.querySelector("[data-today]")).toBeNull();
  });
});

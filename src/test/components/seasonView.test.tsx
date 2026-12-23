import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { PlannerPage } from "@/components/planner/PlannerPage";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting, SeasonArchive } from "@/types/garden";
import { seed, setupPlannerEnv } from "./sequenceHarness";

const free = (id: string, cells: CellPlanting[], over: Partial<Bed> = {}): Bed =>
  ({ id, name: `Beet ${id}`, x: 0, y: 0, width: 13, height: 26, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells, ...over });
const zucchini: CellPlanting = { cellX: 0, cellY: 0, plantId: "zucchini", variety: "Costates", kind: "single", spanX: 10, spanY: 10, plantedDate: "2026-05-20", clearedDate: "2026-09-26", notes: "Sehr ertragreich" };
const leek: CellPlanting = { cellX: 0, cellY: 14, plantId: "leek", kind: "row", spanX: 13, spanY: 3, rowDir: "width", plantedDate: "2026-06-01" };
const archive = (season: string, beds: Bed[]): SeasonArchive => ({ season, gardenId: "g1", gardenName: "Garten", beds, archivedAt: `${season}-12-12T08:00:00.000Z` });

function Where() {
  return <output data-testid="where">{useLocation().search}</output>;
}
const show = (search = "") => render(
  <MemoryRouter initialEntries={[{ pathname: "/planner", search }]}>
    <ToastProvider><PlannerPage /></ToastProvider><Where />
  </MemoryRouter>,
);
const where = () => new URLSearchParams(screen.getByTestId("where").textContent ?? "");
const picker = () => screen.getByRole("combobox", { name: "season.pick" });
const tap = (c: HTMLElement, x: number, y: number) => fireEvent.click(c.querySelector(`[data-bed-grid] button[data-x="${x}"][data-y="${y}"]`)!);
const data = () => { const { gardens, seasonArchives, harvests } = useStore.getState(); return JSON.stringify({ gardens, seasonArchives, harvests }); };
/** The details of the chosen planting (side card; the phone sheet shows the same). */
const details = () => within(screen.getAllByRole("region", { name: /planner.inspectorLabel/ })[0]);

beforeEach(() => {
  setupPlannerEnv();
  seed([free("2", []), free("9", [])]);
  useStore.setState((s) => ({
    gardens: s.gardens.map((g) => ({ ...g, season: "2027" })),
    seasonArchives: [
      archive("2026", [free("2", [zucchini, leek]), free("3", [])]),
      archive("2025", [{ ...free("2", [{ cellX: 0, cellY: 0, plantId: "corn", notes: "Historie" }]), layout: undefined, cellSizeCm: undefined, width: 4, height: 8 }]),
    ],
    harvests: [
      { id: "h1", gardenId: "g1", bedId: "2", plantId: "zucchini", date: "2026-07-25", weightGrams: 3000 },
      { id: "h2", gardenId: "g1", bedId: "2", plantId: "zucchini", date: "2027-07-25", weightGrams: 9000 },
    ],
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); useStore.setState({ seasonArchives: [], harvests: [] }); });

describe("choosing a season", () => {
  it("lists the running and the past seasons, newest first, and opens one", async () => {
    show();
    expect(within(picker()).getAllByRole("option").map((o) => (o as HTMLOptionElement).value)).toEqual(["2027", "2026", "2025"]);
    await userEvent.selectOptions(picker(), "2026");
    expect(where().get("season")).toBe("2026");
    expect(screen.getByRole("note")).toHaveTextContent("season.viewing");
    expect(screen.getByRole("button", { name: "Beet 3" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Beet 9" })).toBeNull();
  });
  it("without archives there is nothing to choose", () => {
    useStore.setState({ seasonArchives: [] });
    show();
    expect(screen.queryByRole("combobox", { name: "season.pick" })).toBeNull();
  });
  it("an unknown year shows the running season", () => {
    show("?season=1999");
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByRole("button", { name: "Beet 9" })).toBeInTheDocument();
  });
  it("a row of the past seasons opens that season", async () => {
    show();
    await userEvent.click(screen.getAllByRole("button", { name: /season.current/ })[1]);
    expect(where().get("season")).toBe("2025");
  });
  it("in a bed the year changes and the bed stays; a year without it shows the overview", async () => {
    show("?season=2026&bed=2");
    await userEvent.click(screen.getByRole("button", { name: /season.older/ }));
    expect([where().get("season"), where().get("bed")]).toEqual(["2025", "2"]);
    await userEvent.selectOptions(picker(), "2027");
    expect([where().get("season"), where().get("bed")]).toEqual([null, "2"]);
  });
  it("leafing through the years keeps the keyboard focus and drops the chosen planting", async () => {
    useStore.setState((s) => ({ seasonArchives: [...s.seasonArchives, archive("2024", [free("2", [leek])])] }));
    const { container } = show("?season=2026&bed=2");
    tap(container, 0, 0);
    await userEvent.click(screen.getByRole("button", { name: /season.older/ }));
    expect(where().get("season")).toBe("2025");
    expect(screen.getByRole("button", { name: /season.older/ })).toHaveFocus();
    expect(screen.queryByRole("region", { name: /planner.inspectorLabel/ })).toBeNull();
  });
  it("a bed the season does not have falls back to its overview", async () => {
    show("?season=2026&bed=3");
    await userEvent.selectOptions(picker(), "2025");
    expect([where().get("season"), where().get("bed")]).toEqual(["2025", null]);
    expect(screen.getByRole("button", { name: "Beet 2" })).toBeInTheDocument();
  });
});

describe("looking at a past season", () => {
  it("a planting shows what was recorded", () => {
    const { container } = show("?season=2026&bed=2");
    tap(container, 0, 0);
    const d = details();
    expect(d.getByRole("heading", { level: 2 })).toHaveTextContent("Costates");
    for (const key of ["planner.plantedDate", "season.cleared", "season.harvestWindow", "season.size"]) expect(d.getByText(key)).toBeInTheDocument();
    expect(d.getByText(/20\. Mai|May 20|20 May/)).toBeInTheDocument();
    expect(d.getByText("Sehr ertragreich")).toBeInTheDocument();
  });
  it("nothing is made up where nothing was recorded", () => {
    const { container } = show("?season=2025&bed=2");
    tap(container, 0, 0);
    const d = details();
    expect(d.getByText("Historie")).toBeInTheDocument();
    expect(d.getByText("season.noPlantedDate")).toBeInTheDocument();
    expect(d.queryByText("season.cleared")).toBeNull();
    expect(d.queryByText("season.harvestWindow")).toBeNull();
    // The plant's spacing of today was never recorded for that planting.
    expect(d.queryByText("season.spacing")).toBeNull();
  });
  it("the harvests of that year only", () => {
    show("?season=2026&bed=2");
    const section = screen.getByRole("region", { name: /season.harvest/ });
    expect(section).toHaveTextContent(/3\s?kg/);
    expect(section).not.toHaveTextContent(/9\s?kg|12\s?kg/);
  });
  it("no harvests, no harvest block", () => {
    show("?season=2025&bed=2");
    expect(screen.queryByRole("region", { name: /season.harvest/ })).toBeNull();
  });
  it("both crops of a sequence on one corner can be looked at", () => {
    useStore.setState({ seasonArchives: [archive("2026", [free("2", [
      { cellX: 0, cellY: 0, plantId: "spinach", kind: "single", spanX: 4, spanY: 4, plantedDate: "2026-03-10", clearedDate: "2026-05-20" },
      { ...zucchini, spanX: 4, spanY: 4 },
    ])])] });
    const { container } = show("?season=2026&bed=2");
    const sections = within(screen.getByRole("group", { name: "planner.sequence.sections" })).getAllByRole("button");
    const seen = new Set<string>();
    for (const s of sections) {
      fireEvent.click(s);
      const b = container.querySelector(`[data-bed-grid] button[data-x="0"][data-y="0"]`);
      if (!b) continue;
      fireEvent.click(b);
      const h = screen.queryAllByRole("region", { name: /planner.inspectorLabel/ })[0];
      if (h) seen.add(within(h).getByRole("heading", { level: 2 }).textContent ?? "");
    }
    expect(seen.size).toBe(2);
  });
  it("the crop list opens the later crop of a corner, not the earlier one", async () => {
    useStore.setState({ seasonArchives: [archive("2026", [free("2", [
      { cellX: 0, cellY: 0, plantId: "spinach", kind: "single", spanX: 4, spanY: 4, plantedDate: "2026-03-10", clearedDate: "2026-05-20", notes: "Frühling" },
      { ...zucchini, spanX: 4, spanY: 4 },
    ])])] });
    show("?season=2026&bed=2");
    const list = screen.getByRole("region", { name: "planner.cropListTitle", hidden: true });
    await userEvent.click(within(list).getByRole("button", { name: /zucchini/, hidden: true }));
    expect(details().getByText("Sehr ertragreich")).toBeInTheDocument();
  });
  it("a plant that no longer exists does not break the view", () => {
    useStore.setState({ seasonArchives: [archive("2026", [free("2", [{ cellX: 0, cellY: 0, plantId: "custom-gone", kind: "single", spanX: 3, spanY: 3 }, leek])])] });
    const { container } = show("?season=2026&bed=2");
    tap(container, 0, 14);
    expect(details().getByRole("heading", { level: 2 })).toBeInTheDocument();
  });
});

describe("a past season is never changed", () => {
  it("no key, right click or drag touches the data", () => {
    const { container } = show("?season=2026&bed=2");
    const before = data();
    tap(container, 0, 0);
    for (const init of [{ key: "Delete" }, { key: "Backspace" }, { key: "m" }, { key: "r" }, { key: "c", ctrlKey: true }, { key: "v", ctrlKey: true }, { key: "z", ctrlKey: true }]) fireEvent.keyDown(document.body, init);
    tap(container, 0, 0);
    const block = container.querySelector(`[data-bed-grid] button[data-x="0"][data-y="0"]`)!;
    fireEvent.contextMenu(block);
    fireEvent.mouseDown(block, { button: 0, clientX: 5, clientY: 5 });
    fireEvent.mouseMove(document, { button: 0, clientX: 200, clientY: 300 });
    fireEvent.mouseUp(document, { button: 0, clientX: 200, clientY: 300 });
    expect(data()).toBe(before);
  });
  it("offers no way to edit: no palette, no bed menu", () => {
    show("?season=2026");
    expect(screen.queryByRole("button", { name: /planner.bedActions/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "planner.addBed" })).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import i18next, { type i18n as I18n } from "i18next";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ImportPage } from "@/components/planner/ImportPage";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const locale = (l: string) => JSON.parse(readFileSync(`public/locales/${l}/translation.json`, "utf8")) as Record<string, unknown>;

async function realI18n(lng = "de"): Promise<I18n> {
  const i18n = i18next.createInstance();
  await i18n.init({ lng, fallbackLng: false, resources: Object.fromEntries(["de", "en", "es", "fr"].map((l) => [l, { translation: locale(l) }])) });
  return i18n;
}

/** Onion row N-S, 3 × 10 cells (30 cm wide, 100 cm long): 10 plants. */
const onionBlock: CellPlanting = { cellX: 0, cellY: 0, plantId: "onion", kind: "row", spanX: 3, spanY: 10, rowDir: "length" };
const freeBed: Bed = {
  id: "b1", name: "Frei 1", x: 0, y: 0, width: 12, height: 25, layout: "free", cellSizeCm: 10,
  cells: [onionBlock], paths: [], environmentType: "outdoor_bed",
};

function seed(beds: Bed[]) {
  const garden: Garden = { id: "g1", name: "Garten", beds, season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [] });
}
const bedNow = () => useStore.getState().gardens[0].beds[0];

beforeEach(() => {
  // Touch (no fine pointer): taps only, no handles, no mouse drag.
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  seed([freeBed]);
});

function renderPlanner(i18n?: I18n) {
  const tree = (
    <ToastProvider>
      <MemoryRouter initialEntries={[{ pathname: "/", search: "?bed=b1" }]}><GardenPlanner /></MemoryRouter>
    </ToastProvider>
  );
  const view = render(i18n ? <I18nextProvider i18n={i18n}>{tree}</I18nextProvider> : tree);
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const block = () => grid().querySelector<HTMLElement>("[data-block]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]:not([data-block])`);
  return { ...view, grid, block, cell };
}

describe("finding 1: touch, a short move (target inside the block's own rect)", () => {
  // jsdom: the block's box is at 0, cells are 20 px. A tap at (5, 25) is the block's cell (0, 1).
  // Touch: the first tap shows the preview, the second one inside it moves.
  // The moved row is centred on the tap across its length: the 3-wide row's left edge is one cell west of it.
  it("moves a row by one cell south with two taps: start move, tap the target", async () => {
    const { block } = renderPlanner();
    await userEvent.click(block());
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    expect(block()).toHaveAttribute("data-moving", "true");
    fireEvent.click(block(), { clientX: 25, clientY: 25, detail: 1 });
    fireEvent.click(block(), { clientX: 25, clientY: 25, detail: 1 });
    expect(bedNow().cells[0]).toMatchObject({ cellX: 0, cellY: 1, spanX: 3, spanY: 10 });
  });

  it("moves it east by one cell the same way", async () => {
    const { block } = renderPlanner();
    await userEvent.click(block());
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    fireEvent.click(block(), { clientX: 45, clientY: 5, detail: 1 });
    fireEvent.click(block(), { clientX: 45, clientY: 5, detail: 1 });
    expect(bedNow().cells[0]).toMatchObject({ cellX: 1, cellY: 0 });
  });

  it("a tap on the cell that keeps the row where it is ends move mode without a change", async () => {
    const { block } = renderPlanner();
    await userEvent.click(block());
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    fireEvent.click(block(), { clientX: 25, clientY: 5, detail: 1 });
    fireEvent.click(block(), { clientX: 25, clientY: 5, detail: 1 });
    expect(bedNow().cells[0]).toEqual(onionBlock);
    expect(block()).not.toHaveAttribute("data-moving");
  });
});

describe("finding 5: move-mode hints use the moving planting's real length", () => {
  it("marks a target as unfavourable where only the real (long) row reaches the antagonist", async () => {
    // Cabbage row 6 × 12 cells; strawberry (antagonist) at x 3–5, y 22–24. Tapped at (3, 10) the row
    // spans y 10–21, one cell from the strawberry; a default 1 m row would end at row 19.
    const big: CellPlanting = { cellX: 6, cellY: 0, plantId: "cabbage", kind: "row", spanX: 6, spanY: 12, rowDir: "length" };
    seed([{ ...freeBed, cells: [big, { cellX: 3, cellY: 22, plantId: "strawberry", kind: "single", spanX: 3, spanY: 3 }] }]);
    const { block, cell } = renderPlanner();
    await userEvent.click(block());
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    expect(cell(3, 10)).toHaveAttribute("data-hint", "bad");
  });
});

describe("finding 8: the size of a free planting is written 'w × h cm', as in the inspector", () => {
  it("header and card title: '30 × 100 cm' (de), not 'lang × breit'", async () => {
    const i18n = await realI18n("de");
    const { block } = renderPlanner(i18n);
    await userEvent.click(block());
    expect(screen.getAllByText(/Frei 1 · 30 × 100 cm/).length).toBeGreaterThan(0);
    expect(block().getAttribute("aria-label")).toBe("Zwiebel, Reihe, 10 Pflanzen");
    expect(block().getAttribute("title")).toContain("Reihe · 30 × 100 cm · 10 Pflanzen");
  });

  it("an E-W row of 200 cm reads '200 × 30 cm', a single '40 × 100 cm'", async () => {
    const i18n = await realI18n("de");
    seed([{ ...freeBed, cells: [{ cellX: 0, cellY: 0, plantId: "garlic", kind: "row", rowDir: "width", spanX: 20, spanY: 3 }] }]);
    const wide = renderPlanner(i18n);
    await userEvent.click(wide.block());
    expect(screen.getAllByText(/Frei 1 · 200 × 30 cm/).length).toBeGreaterThan(0);
    wide.unmount();
    seed([{ ...freeBed, cells: [{ cellX: 0, cellY: 0, plantId: "cucumber", kind: "single", spanX: 4, spanY: 10 }] }]);
    const single = renderPlanner(i18n);
    await userEvent.click(single.block());
    expect(screen.getAllByText(/Frei 1 · 40 × 100 cm/).length).toBeGreaterThan(0);
  });

  it("the grid bed's header keeps 'Reihe/Feld' position text", async () => {
    const i18n = await realI18n("de");
    seed([{ id: "b1", name: "Frei 1", x: 0, y: 0, width: 4, height: 8, environmentType: "outdoor_bed", cells: [{ cellX: 1, cellY: 2, plantId: "tomato" }] }]);
    const { grid } = renderPlanner(i18n);
    await userEvent.click(grid().querySelector<HTMLElement>("[data-x='1'][data-y='2']")!);
    expect(screen.getAllByText(/Frei 1 · .*3.*2/).length).toBeGreaterThan(0);
  });
});

describe("finding 7: import preview shows a free bed's size in metres", () => {
  it("'1,2 × 2,5 m' for a free bed of 12 × 25 cells of 10 cm, cells for a grid bed", async () => {
    const i18n = await realI18n("de");
    const template = {
      v: 1, name: "Vorlage", beds: [
        { name: "Frei", w: 12, h: 25, env: "outdoor_bed", layout: "free", cellSizeCm: 10, cells: [] },
        { name: "Raster", w: 4, h: 8, env: "outdoor_bed", cells: [] },
      ],
    };
    const token = btoa(unescape(encodeURIComponent(JSON.stringify(template))));
    render(
      <I18nextProvider i18n={i18n}>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/import?t=${encodeURIComponent(token)}`]}>
            <Routes><Route path="/import" element={<ImportPage />} /></Routes>
          </MemoryRouter>
        </ToastProvider>
      </I18nextProvider>,
    );
    expect(screen.getByText("1,2 × 2,5 m")).toBeInTheDocument();
    expect(screen.queryByText("12 × 25 Felder")).not.toBeInTheDocument();
    expect(screen.getByText("4 × 8 Felder")).toBeInTheDocument();
  });
});

describe("finding 4: command palette counts plants of a free bed, not blocks", () => {
  it("'Zwiebel · 10 Pflanzen' for one onion block of 10 plants", async () => {
    Element.prototype.scrollIntoView ??= () => {};
    const i18n = await realI18n("de");
    render(
      <I18nextProvider i18n={i18n}>
        <ToastProvider>
          <MemoryRouter><CommandPalette open onClose={() => {}} /></MemoryRouter>
        </ToastProvider>
      </I18nextProvider>,
    );
    await userEvent.type(screen.getByRole("combobox"), "Zwiebel");
    // The query is highlighted inside the hint: compare the option's whole text.
    const bedOption = () => screen.getAllByRole("option").find((o) => o.textContent?.startsWith("Frei 1"));
    await waitFor(() => expect(bedOption()).toHaveTextContent("Frei 1Zwiebel · 10 Pflanzen"));
    expect(bedOption()).not.toHaveTextContent(/Feld/);
  });
});

describe("review fix 1: tap-move of a planting over the west or north edge", () => {
  it("moves a N-S row that starts at cellX −1 to the tapped cell", async () => {
    // Centre line across at 5 cm: inside the bed.
    const west: CellPlanting = { cellX: -1, cellY: 0, plantId: "onion", kind: "row", spanX: 3, spanY: 10, rowDir: "length" };
    seed([{ ...freeBed, cells: [west] }]);
    const { block, cell } = renderPlanner();
    await userEvent.click(block());
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    await userEvent.click(cell(6, 15)!);
    await userEvent.click(cell(6, 15)!);
    expect(bedNow().cells[0]).toMatchObject({ cellX: 5, cellY: 15, spanX: 3, spanY: 10 });
  });

  it("moves an E-W row that starts at cellY −1 to the tapped cell", async () => {
    const north: CellPlanting = { cellX: 0, cellY: -1, plantId: "onion", kind: "row", spanX: 10, spanY: 3, rowDir: "width" };
    seed([{ ...freeBed, cells: [north] }]);
    const { block, cell } = renderPlanner();
    await userEvent.click(block());
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    await userEvent.click(cell(1, 15)!);
    await userEvent.click(cell(1, 15)!);
    expect(bedNow().cells[0]).toMatchObject({ cellX: 1, cellY: 14, spanX: 10, spanY: 3 });
  });
});

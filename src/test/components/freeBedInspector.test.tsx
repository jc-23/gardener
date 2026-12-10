import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import i18next, { type i18n as I18n } from "i18next";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const plants = plantsData as unknown as Plant[];
const catalogOnion = plants.find((p) => p.id === "onion")!;
// Tobi's onion: 10 × 20 cm (the catalogue says 10 × 30), as an adjusted catalogue plant.
// Sown in stations (master-data switch), so the inspector offers the station fields.
const onion: Plant = { ...catalogOnion, rowSpacingCm: 20, multisow: true };

/** Onion block 30 cm wide (E-W) × 50 cm long (N-S), top-left corner of the bed. */
const onionBlock: CellPlanting = { cellX: 0, cellY: 0, plantId: "onion", spanX: 3, spanY: 5, rowDir: "length" };
/** An obstacle 2 m south of it. */
const lettuce: CellPlanting = { cellX: 0, cellY: 20, plantId: "lettuce", spanX: 3, spanY: 3, rowDir: "length" };

const freeBed: Bed = {
  id: "b1", name: "Frei 1", x: 0, y: 0, width: 12, height: 25, layout: "free", cellSizeCm: 10,
  cells: [onionBlock, lettuce], paths: [], environmentType: "outdoor_bed",
};

function seed(cells: CellPlanting[] = [onionBlock, lettuce], paths: string[] = []) {
  const garden: Garden = {
    id: "g1", name: "Garten", season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    beds: [{ ...freeBed, cells, paths }],
  };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [onion] });
}

// The count stands at the end of the inspector header: "Free · 30 × 100 cm · 5 Pflanzen".
const inspectorHeader = () => document.querySelector("section h2 + p")?.textContent ?? "";
const bedNow = () => useStore.getState().gardens[0].beds[0];
const onionNow = () => bedNow().cells.find((c) => c.plantId === "onion")!;

const locale = (l: string) => JSON.parse(readFileSync(`public/locales/${l}/translation.json`, "utf8")) as Record<string, unknown>;
let i18n: I18n;

let fine = false;
beforeEach(async () => {
  fine = false;
  window.matchMedia = ((query: string) => ({
    matches: fine && query === "(pointer: fine)", media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; });
  i18n = i18next.createInstance();
  await i18n.init({ lng: "de", fallbackLng: false, resources: { de: { translation: locale("de") } } });
  seed();
});

function renderPlanner() {
  const view = render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[{ pathname: "/", search: "?bed=b1" }]}>
        <GardenPlanner />
      </MemoryRouter>
    </I18nextProvider>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]:not([data-block])`);
  const block = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-block][data-x="${x}"][data-y="${y}"]`)!;
  return { ...view, grid, cell, block };
}

async function selectOnion() {
  const view = renderPlanner();
  await userEvent.click(view.block(0, 0));
  return view;
}

// The clump values sit behind the gear; the desktop inspector comes first.
const openClump = () => userEvent.click(screen.getAllByRole("button", { name: "Horst anpassen" })[0]);

async function setField(label: RegExp, value: string) {
  const input = screen.getByLabelText(label);
  await userEvent.clear(input);
  await userEvent.type(input, `${value}{Enter}`);
}

const radio = (name: string) => screen.getByRole("radio", { name });
const FIELD = /Länge \(cm\)/;

describe("inspector of a row: length in cm", () => {
  it("the mobile sheet header names size and plant count, too", async () => {
    await selectOnion();
    const sheetHeader = document.querySelector("[data-planner-sheet] button[aria-expanded] span.min-w-0 span:last-child");
    expect(sheetHeader?.textContent).toMatch(/cm · 5 Pflanzen$/);
  });

  it("shows kind, length, direction and the plant count instead of length and width fields", async () => {
    await selectOnion();
    expect(radio("Reihe")).toBeChecked();
    expect(radio("Einzeln")).not.toBeChecked();
    expect(screen.getByLabelText(FIELD)).toHaveValue(50);
    expect(screen.getByLabelText(FIELD)).toHaveAttribute("step", "10");
    expect(radio("Längs")).toBeChecked();
    expect(radio("Quer")).not.toBeChecked();
    expect(inspectorHeader()).toMatch(/ · 5 Pflanzen$/);
    expect(screen.queryByLabelText(/Breite in cm/)).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Reihen quer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Drehen" })).not.toBeInTheDocument();
  });

  it("Länge 100 moves the south end (spanY 10), with undo", async () => {
    await selectOnion();
    await setField(FIELD, "100");
    expect(onionNow()).toMatchObject({ cellX: 0, cellY: 0, spanX: 3, spanY: 10, rowDir: "length" });
    expect(screen.getByLabelText(FIELD)).toHaveValue(100);
    expect(inspectorHeader()).toMatch(/ · 10 Pflanzen$/);
    await userEvent.click(screen.getByRole("button", { name: /^Rückgängig/ }));
    expect(onionNow().spanY).toBe(5);
  });

  it("Länge 300 against an obstacle stops at the maximum, with a hint that goes with undo", async () => {
    await selectOnion();
    await setField(FIELD, "300");
    expect(onionNow().spanY).toBe(20);
    expect(screen.getByLabelText(FIELD)).toHaveValue(200);
    expect(screen.getByText("Mehr Platz ist hier nicht – auf 200 cm begrenzt.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Rückgängig/ }));
    expect(onionNow().spanY).toBe(5);
    expect(screen.queryByText(/auf 200 cm begrenzt/)).not.toBeInTheDocument();
  });

  it("a row in the other direction takes its length from the east end", async () => {
    seed([{ ...onionBlock, spanX: 5, spanY: 2, rowDir: "width" }, lettuce]);
    await selectOnion();
    expect(radio("Quer")).toBeChecked();
    expect(screen.getByLabelText(FIELD)).toHaveValue(50);
    await setField(FIELD, "80");
    expect(onionNow()).toMatchObject({ cellX: 0, spanX: 8, spanY: 2, rowDir: "width" });
  });

  it("a direction change calls rotate once; the current direction does nothing", async () => {
    seed([{ ...onionBlock, spanY: 10 }, lettuce]);
    await selectOnion();
    await userEvent.click(radio("Längs"));
    expect(onionNow()).toMatchObject({ rowDir: "length", spanX: 3, spanY: 10 });
    await userEvent.click(radio("Quer"));
    expect(onionNow()).toMatchObject({ rowDir: "width", spanX: 10, spanY: 3 });
    expect(radio("Quer")).toBeChecked();
    // One undo step: back to the first direction.
    await userEvent.click(screen.getByRole("button", { name: /^Rückgängig/ }));
    expect(onionNow()).toMatchObject({ rowDir: "length", spanX: 3, spanY: 10 });
  });
});

describe("inspector of a single plant and of the kind", () => {
  const single: CellPlanting = { cellX: 0, cellY: 0, plantId: "onion", spanX: 4, spanY: 10, rowDir: "length", kind: "single" };

  it("shows the size, 'Drehen' and one plant; no length or direction", async () => {
    seed([single, lettuce]);
    await selectOnion();
    expect(radio("Einzeln")).toBeChecked();
    expect(screen.getAllByText("40 × 100 cm").length).toBeGreaterThan(0);
    expect(inspectorHeader()).toMatch(/ · 1 Pflanze$/);
    expect(screen.getByRole("button", { name: "Drehen" })).toBeInTheDocument();
    expect(screen.queryByLabelText(FIELD)).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Quer" })).not.toBeInTheDocument();
  });

  it("a square single (lettuce 30 × 30) has no 'Drehen'", async () => {
    seed([{ cellX: 0, cellY: 0, plantId: "lettuce", spanX: 3, spanY: 3, rowDir: "length", kind: "single" }]);
    const { container } = renderPlanner();
    await userEvent.click(container.querySelector<HTMLElement>("[data-block]")!);
    expect(screen.getAllByText("30 × 30 cm").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Drehen" })).not.toBeInTheDocument();
  });

  it("Drehen swaps the sides, with undo", async () => {
    seed([single, lettuce]);
    await selectOnion();
    await userEvent.click(screen.getByRole("button", { name: "Drehen" }));
    expect(onionNow()).toMatchObject({ rowDir: "width", spanX: 10, spanY: 4 });
    expect(screen.getAllByText("100 × 40 cm").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: /^Rückgängig/ }));
    expect(onionNow()).toMatchObject({ rowDir: "length", spanX: 4, spanY: 10 });
  });

  it("with several plants per station: '1 Horst à 5 Pflanzen'", async () => {
    seed([{ ...single, perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30, spanX: 3, spanY: 3 }, lettuce]);
    await selectOnion();
    expect(inspectorHeader()).toMatch(/ · 1 Horst à 5 Pflanzen$/);
  });

  it("too small for its footprint: 'Zu eng – braucht 10 × 20 cm' and still '1 Pflanze'", async () => {
    seed([{ ...single, spanX: 1, spanY: 1 }, lettuce]);
    await selectOnion();
    expect(screen.getByText("Zu eng – braucht 10 × 20 cm")).toBeInTheDocument();
    expect(inspectorHeader()).toMatch(/ · 1 Pflanze$/);
  });

  it("the kind toggle calls kind: single → row and back, nothing for the current kind", async () => {
    seed([single, lettuce]);
    await selectOnion();
    await userEvent.click(radio("Einzeln"));
    expect(onionNow().kind).toBe("single");
    await userEvent.click(radio("Reihe"));
    expect(onionNow().kind).toBe("row");
    expect(screen.getByLabelText(FIELD)).toBeInTheDocument();
    await userEvent.click(radio("Einzeln"));
    expect(onionNow().kind).toBe("single");
  });
});

describe("inspector: multisowing", () => {
  it("Pflanzen je Horst 5 uses the plain station spacing 30 × 30 cm, no crop table: '4 Horste à 5 = 20 Pflanzen'", async () => {
    seed([{ ...onionBlock, spanY: 12 }, lettuce]);
    await selectOnion();
    expect(screen.queryByLabelText(/in der Reihe/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Empfehlung/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Als Horst setzen" }));
    expect(onionNow()).toMatchObject({ perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 });
    await openClump();
    expect(screen.getByLabelText(/in der Reihe/)).toHaveValue(30);
    expect(screen.getByLabelText(/zwischen den Reihen/)).toHaveValue(30);
    expect(inspectorHeader()).toMatch(/ · 4 Horste à 5 = 20 Pflanzen$/);
  });

  it("a station spacing already set is kept; back to 1 hides the spacing fields", async () => {
    seed([{ ...onionBlock, spanY: 10, perStation: 2, stationSpacingCm: 25, stationRowSpacingCm: 25 }, lettuce]);
    await selectOnion();
    await openClump();
    await setField(/Pflanzen je Horst/, "3");
    expect(onionNow()).toMatchObject({ perStation: 3, stationSpacingCm: 25, stationRowSpacingCm: 25 });
    await setField(/Pflanzen je Horst/, "1");
    expect(onionNow().perStation).toBe(1);
    expect(screen.queryByLabelText(/in der Reihe/)).not.toBeInTheDocument();
  });

  it("the mobile sheet header marks a too-tight planting and wraps instead of cutting the count", async () => {
    seed([{ ...onionBlock, spanX: 2, spanY: 10, perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 }]);
    await selectOnion();
    const line = document.querySelector("[data-planner-sheet] [data-sheet-meta]")!;
    expect(line.querySelector("svg")).not.toBeNull();
    expect(line).toHaveTextContent(/^Zu eng/);
    expect(line).toHaveTextContent(/3 Horste à 5 = 15 Pflanzen$/);
    expect(line).toHaveClass("line-clamp-2");
    expect(line).not.toHaveClass("truncate");
  });

  it("a row too narrow for its spacing says 'Zu eng – braucht …'", async () => {
    // Station 30 × 30 needs 30 cm across; the row is 20 cm wide.
    seed([{ ...onionBlock, spanX: 2, spanY: 10, perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 }]);
    await selectOnion();
    expect(screen.getByText("Zu eng – braucht 30 × 100 cm")).toBeInTheDocument();
    // Still counted normally: 100 cm ÷ 30 cm = 3 stations à 5.
    expect(inspectorHeader()).toMatch(/ · 3 Horste à 5 = 15 Pflanzen$/);
  });
});

describe("free-bed tiles: names and marks", () => {
  it("tiles are named by plant, kind and count; free cells by their place in cm", () => {
    seed([onionBlock], ["1-6"]);
    const { block, cell } = renderPlanner();
    expect(block(0, 0)).toHaveAttribute("aria-label", "Zwiebel, Reihe, 5 Pflanzen");
    expect(cell(5, 4)).toHaveAttribute("aria-label", "Leeres Feld, 50 cm von links, 40 cm von oben");
    expect(cell(1, 6)!.getAttribute("aria-label")).toBe("Weg, 10 cm von links, 60 cm von oben");
  });

  it("a tile below its footprint is marked 'Zu eng'", () => {
    seed([{ ...onionBlock, spanX: 1, spanY: 5 }]);
    const { block } = renderPlanner();
    const card = block(0, 0);
    expect(card).toHaveAttribute("data-too-tight", "true");
    expect(card.getAttribute("aria-label")).toContain("Zu eng");
  });
});

describe("desktop: rotate at the selected row", () => {
  it("a fine pointer gets a rotate button on the selected row; it turns the row", async () => {
    fine = true;
    seed([{ ...onionBlock, spanY: 10 }, lettuce]);
    await selectOnion();
    const buttons = screen.getAllByRole("button", { name: "Drehen" });
    await userEvent.click(buttons[buttons.length - 1]);
    expect(onionNow()).toMatchObject({ rowDir: "width" });
  });

  it("touch has no rotate handle on the tile (the inspector has the button)", async () => {
    await selectOnion();
    expect(screen.queryByRole("button", { name: "Größe ändern" })).not.toBeInTheDocument();
  });
});

describe("touch: path rectangle by two taps", () => {
  async function pathMode() {
    await userEvent.click(screen.getByRole("button", { name: "Aktionen für Frei 1" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Wege zeichnen" }));
  }

  it("first tap marks a corner, the second sets the rectangle; undo restores", async () => {
    const { cell, grid } = renderPlanner();
    await pathMode();
    await userEvent.click(cell(5, 0)!);
    expect(bedNow().paths).toEqual([]);
    expect(grid().querySelector("[data-path-corner]")).not.toBeNull();
    await userEvent.click(cell(6, 2)!);
    expect(bedNow().paths).toEqual(expect.arrayContaining(["5-0", "6-0", "5-1", "6-1", "5-2", "6-2"]));
    expect(bedNow().paths).toHaveLength(6);
    expect(grid().querySelector("[data-path-corner]")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Rückgängig/ }));
    expect(bedNow().paths).toEqual([]);
  });

  it("a rectangle starting on a path removes paths, never touches blocks", async () => {
    seed([onionBlock], ["3-0", "4-0", "3-1", "4-1", "9-9"]);
    const { cell } = renderPlanner();
    await pathMode();
    await userEvent.click(cell(3, 0)!);
    await userEvent.click(cell(4, 1)!);
    expect(bedNow().paths).toEqual(["9-9"]);
  });

  it("the same corner twice sets (or removes) that one cell", async () => {
    const { cell, grid } = renderPlanner();
    await pathMode();
    await userEvent.click(cell(5, 0)!);
    await userEvent.click(cell(5, 0)!);
    expect(bedNow().paths).toEqual(["5-0"]);
    expect(grid().querySelector("[data-path-corner]")).toBeNull();
    await userEvent.click(cell(5, 0)!);
    await userEvent.click(cell(5, 0)!);
    expect(bedNow().paths).toEqual([]);
  });

  it("taps on blocks are ignored; Escape or leaving the mode cancel", async () => {
    const { cell, block, grid } = renderPlanner();
    await pathMode();
    const corner = () => grid().querySelector("[data-path-corner]");
    await userEvent.click(cell(5, 0)!);
    await userEvent.click(block(0, 0));
    expect(corner()).not.toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(corner()).toBeNull();
    // Escape only drops the corner: still in path mode, the next tap marks a new one.
    await userEvent.click(cell(7, 7)!);
    expect(corner()).not.toBeNull();

    await userEvent.click(within(screen.getByText(/zweite Ecke/).parentElement!).getByRole("button", { name: "Fertig" }));
    expect(corner()).toBeNull();
    expect(bedNow().paths).toEqual([]);
  });
});

describe("row length up to the bed edge", () => {
  it("the field allows at most the length to the edge; more is cut there", async () => {
    // Onion row from 50 cm in a 250 cm bed, nothing south of it: 200 cm to the edge.
    seed([{ ...onionBlock, cellY: 5 }]);
    const view = renderPlanner();
    await userEvent.click(view.block(0, 5));
    expect(screen.getByLabelText(FIELD)).toHaveAttribute("max", "200");
    await setField(FIELD, "300");
    expect(onionNow()).toMatchObject({ cellY: 5, spanY: 20 });
  });
});

describe("inspector: size by hand (advanced features)", () => {
  // Cabbage 50 × 60 cm → 5 × 6 cells; by hand 40–50 × 50–60 cm.
  const kohl: CellPlanting = { cellX: 3, cellY: 5, plantId: "cabbage", kind: "single", rowDir: "length", spanX: 5, spanY: 6 };
  const kohlNow = () => bedNow().cells.find((c) => c.plantId === "cabbage")!;
  const WIDTH = /^Breite \(cm\)/;
  const LENGTH = /^Länge \(cm\)/;
  beforeEach(() => useStore.setState({ advancedFeatures: true }));
  const selectKohl = async () => {
    const view = renderPlanner();
    await userEvent.click(view.block(kohlNow().cellX, kohlNow().cellY));
    return view;
  };

  it("a single shows width and length with the least it may take", async () => {
    seed([kohl, lettuce]);
    await selectKohl();
    expect(screen.getByLabelText(WIDTH)).toHaveValue(50);
    expect(screen.getByLabelText(LENGTH)).toHaveValue(60);
    expect(screen.getByText("ab 40 cm")).toBeInTheDocument();
    expect(screen.getByText("ab 50 cm")).toBeInTheDocument();
  });

  it("Breite 40: too tight about the middle, with undo back to the exact rect", async () => {
    seed([kohl, lettuce]);
    const view = await selectKohl();
    await setField(WIDTH, "40");
    expect(kohlNow()).toMatchObject({ spanX: 4, spanY: 6, cellY: 5 });
    expect([3, 4]).toContain(kohlNow().cellX);
    expect(view.block(kohlNow().cellX, 5)).toHaveAttribute("data-too-tight", "true");
    await userEvent.click(screen.getByRole("button", { name: /^Rückgängig/ }));
    expect(kohlNow()).toEqual(kohl);
  });

  it("a value off the 10 cm grid is rounded; below the limit it is raised, with a hint", async () => {
    seed([kohl, lettuce]);
    await selectKohl();
    await setField(WIDTH, "44");
    expect(kohlNow().spanX).toBe(4);
    await setField(WIDTH, "20");
    expect(kohlNow().spanX).toBe(4);
    expect(screen.getByText("Kleiner geht nicht – mindestens 40 cm.")).toBeInTheDocument();
  });

  it("grows above what the plant needs; the field names only the lower bound", async () => {
    seed([{ ...kohl, spanY: 5 }, lettuce]);
    await selectKohl();
    expect(screen.getByText("ab 50 cm")).toBeInTheDocument();
    await setField(LENGTH, "90");
    expect(kohlNow().spanY).toBe(9);
    expect(screen.queryByText(/Mehr braucht die Pflanze nicht/)).not.toBeInTheDocument();
  });

  it("a value beyond the bed is capped at the bed, with a hint", async () => {
    seed([{ ...kohl, spanY: 5 }]);
    await selectKohl();
    await setField(LENGTH, "900");
    expect(kohlNow()).toMatchObject({ cellY: 0, spanY: 25 });
    expect(screen.getByText("Mehr Platz ist hier nicht – auf 250 cm begrenzt.")).toBeInTheDocument();
  });

  it("no room to grow anywhere around it: nothing changes, with a hint", async () => {
    const wall = (x: number, y: number, w: number, h: number): CellPlanting => ({ cellX: x, cellY: y, plantId: "bean", kind: "single", rowDir: "length", spanX: w, spanY: h });
    seed([{ ...kohl, spanY: 5 }, wall(0, 0, 12, 5), wall(0, 10, 12, 10), wall(0, 5, 3, 5), wall(8, 5, 4, 5)]);
    await selectKohl();
    await setField(LENGTH, "60");
    expect(kohlNow()).toMatchObject({ cellY: 5, spanY: 5 });
    expect(screen.getByText("Passt hier nicht – ringsum ist kein Platz.")).toBeInTheDocument();
  });

  it("a turned single keeps width east–west and length north–south", async () => {
    seed([{ ...kohl, rowDir: "width", spanX: 6, spanY: 5 }, lettuce]);
    await selectKohl();
    expect(screen.getByLabelText(WIDTH)).toHaveValue(60);
    expect(screen.getByText("ab 50 cm")).toBeInTheDocument();
    expect(screen.getByLabelText(LENGTH)).toHaveValue(50);
    expect(screen.getByText("ab 40 cm")).toBeInTheDocument();
  });

  it("a row gets a width field across it", async () => {
    await selectOnion();
    expect(screen.getByLabelText(WIDTH)).toHaveValue(30);
    expect(screen.getByLabelText(FIELD)).toHaveValue(50);
  });

  it("the hint stays when the field moves the top-left; undo keeps the inspector on the planting", async () => {
    // Zucchini 80 × 100 cm → 8 × 10 cells; Länge 50 is raised to 80 and moves the top-left down by one.
    const zucchini: CellPlanting = { cellX: 2, cellY: 3, plantId: "zucchini", kind: "single", rowDir: "length", spanX: 8, spanY: 10 };
    seed([zucchini]);
    const view = renderPlanner();
    await userEvent.click(view.block(2, 3));
    await setField(LENGTH, "50");
    const now = () => bedNow().cells[0];
    expect(now()).toMatchObject({ spanY: 8 });
    expect(now().cellY).not.toBe(3);
    expect(screen.getByText("Kleiner geht nicht – mindestens 80 cm.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Rückgängig/ }));
    expect(now()).toEqual(zucchini);
    expect(screen.getByLabelText(LENGTH)).toHaveValue(100);
  });

  it("Originalmaße: only when the size differs; back to what the plant needs, with undo", async () => {
    seed([kohl, lettuce]);
    const view = await selectKohl();
    expect(screen.queryByRole("button", { name: /Originalmaße/ })).not.toBeInTheDocument();
    view.unmount();
    seed([{ ...kohl, spanX: 7, spanY: 8 }, lettuce]);
    await selectKohl();
    await userEvent.click(screen.getByRole("button", { name: /Originalmaße/ }));
    expect(kohlNow()).toMatchObject({ cellX: 4, cellY: 6, spanX: 5, spanY: 6 });
    expect(screen.queryByRole("button", { name: /Originalmaße/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Rückgängig/ }));
    expect(kohlNow()).toMatchObject({ cellX: 3, cellY: 5, spanX: 7, spanY: 8 });
  });

  it("Originalmaße sits in the minimum-size line, not as a button of its own", async () => {
    seed([{ ...kohl, spanX: 7, spanY: 8 }, lettuce]);
    await selectKohl();
    const reset = screen.getByRole("button", { name: /Originalmaße/ });
    expect(reset.closest("p")).toHaveTextContent(/Mindestens .* · einsparbar/);
  });

  it("Originalmaße without room around it: nothing changes, with a hint", async () => {
    const wall = (x: number, y: number, w: number, h: number): CellPlanting => ({ cellX: x, cellY: y, plantId: "bean", kind: "single", rowDir: "length", spanX: w, spanY: h });
    seed([{ ...kohl, spanY: 5 }, wall(0, 0, 12, 5), wall(0, 10, 12, 10), wall(0, 5, 3, 5), wall(8, 5, 4, 5)]);
    await selectKohl();
    await userEvent.click(screen.getByRole("button", { name: /Originalmaße/ }));
    expect(kohlNow()).toMatchObject({ cellY: 5, spanY: 5 });
    expect(screen.getByText("Passt hier nicht – ringsum ist kein Platz.")).toBeInTheDocument();
  });

  it("Originalmaße on a row resets only the width across", async () => {
    seed([{ ...onionBlock, spanX: 5, spanY: 8 }]);
    await selectOnion();
    await userEvent.click(screen.getByRole("button", { name: /Originalmaße/ }));
    // The test's onion needs 20 cm across.
    expect(onionNow()).toMatchObject({ spanX: 2, spanY: 8 });
  });

  it("names the minimum size and what could be saved; at minimum size says so", async () => {
    seed([kohl, lettuce]);
    const view = await selectKohl();
    expect(screen.getByText("Mindestens 40 × 50 cm · einsparbar 0,1 m²")).toBeInTheDocument();
    view.unmount();
    seed([{ ...kohl, spanX: 4, spanY: 5 }, lettuce]);
    await selectKohl();
    // Smaller than the plant needs: the line also offers the way back.
    expect(screen.getByText(/^Auf Mindestgröße/)).toHaveTextContent("Auf Mindestgröße · Originalmaße");
  });

  it("without the setting: no width or length field", async () => {
    useStore.setState({ advancedFeatures: false });
    seed([kohl, lettuce]);
    await selectKohl();
    expect(screen.queryByText(/^Mindestens/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(WIDTH)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(LENGTH)).not.toBeInTheDocument();
  });
});

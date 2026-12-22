import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { GardenMap } from "@/components/dashboard/GardenMap";
import { MiniBedGrid } from "@/components/planner/BedGrid";
import { PrintBedLayout } from "@/components/planner/PrintBedLayout";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";
import { realI18n, renderFreeGrid } from "./freeBedGridHarness";
import { previewPlace } from "@/lib/blocks";

// Key-echo translations by default; the editor-grid tests switch to the real locales.
const i18nMode = vi.hoisted(() => ({ real: false }));
vi.mock("react-i18next", async (orig) => {
  const actual = await orig<typeof import("react-i18next")>();
  const fake = () => ({ t: (k: string, o?: object) => (o ? `${k} ${JSON.stringify(o)}` : k), i18n: { language: "de" } });
  return { ...actual, useTranslation: ((...args: Parameters<typeof actual.useTranslation>) => (i18nMode.real ? actual.useTranslation(...args) : fake())) as typeof actual.useTranslation };
});

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));

const freeBed: Bed = {
  id: "free", name: "Free", x: 0, y: 0, width: 25, height: 12, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
  cells: [
    { cellX: 0, cellY: 0, plantId: "onion", spanX: 3, spanY: 10, rowDir: "length" },
    { cellX: 5, cellY: 0, plantId: "cabbage", spanX: 6, spanY: 6, rowDir: "length" },
  ],
};
const gridBed: Bed = { id: "grid", name: "Grid", x: 0, y: 1, width: 4, height: 3, environmentType: "outdoor_bed", cells: [{ cellX: 1, cellY: 1, plantId: "tomato" }] };
const garden: Garden = { id: "g", name: "G", season: "2026", createdAt: "", updatedAt: "", beds: [freeBed, gridBed] };

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  useStore.setState({ gardens: [garden], activeGardenId: "g" });
});

describe("MiniBedGrid", () => {
  it("draws each block once over its span", () => {
    const { container } = render(<MiniBedGrid bed={freeBed} plantMap={plantMap} conflicts={new Map()} />);
    const blocks = container.querySelectorAll<HTMLElement>("[data-block]");
    expect(blocks).toHaveLength(2);
    expect(blocks[0].style.gridColumn).toBe("1 / span 3");
    expect(blocks[0].style.gridRow).toBe("1 / span 10");
    // free beds draw blocks only (no path cells here)
    expect(container.querySelector("[aria-hidden]")!.children).toHaveLength(2);
  });

  it("keeps a grid bed one element per cell", () => {
    const { container } = render(<MiniBedGrid bed={gridBed} plantMap={plantMap} conflicts={new Map()} />);
    expect(container.querySelectorAll("[data-block]")).toHaveLength(0);
    expect(container.querySelector("[aria-hidden]")!.children).toHaveLength(12);
  });

  const lettuce = (x: number, y: number): CellPlanting => ({ cellX: x, cellY: y, plantId: "lambs_lettuce", kind: "row", spanX: 10, spanY: 2, rowDir: "width" });
  const onion = freeBed.cells[0], cabbage = freeBed.cells[1];
  const crops = (el: Element) => [...el.querySelectorAll("[data-chain-crop]")].map((e) => e.getAttribute("data-chain-crop"));

  it("a free bed shows the chain on its main crop: before → main → after, with the title", () => {
    const chains = [{ main: cabbage, before: [{ ...cabbage, plantId: "spinach" }], after: [lettuce(5, 0)], title: "Spinat → Kohl → Feldsalat" }];
    const { container } = render(<MiniBedGrid bed={freeBed} plantMap={plantMap} conflicts={new Map()} chains={chains} />);
    const chain = container.querySelector<HTMLElement>("[data-season-chain]")!;
    expect(chain.closest("[data-block]")).toBe(container.querySelectorAll("[data-block]")[1]);
    expect(crops(chain)).toEqual(["spinach", "cabbage", "lambs_lettuce"]);
    expect(chain.textContent!.replace(/\s/g, "")).toBe("→→");
    expect(chain.title).toBe("Spinat → Kohl → Feldsalat");
    expect(container.querySelector("[data-season-badge]")).toBeNull();
  });

  it("without room for the icons: the main crop and → +N", () => {
    // 8 px cells: the cabbage (6 cells, 48 px) holds its icon and the "+N" chip, not three icons.
    const chains = [{ main: cabbage, before: [], after: [lettuce(5, 0), { ...lettuce(5, 0), plantId: "spinach" }], title: "x" }];
    const { container } = render(<MiniBedGrid bed={freeBed} plantMap={plantMap} conflicts={new Map()} maxWidth={208} chains={chains} />);
    const chain = container.querySelector<HTMLElement>("[data-season-chain]")!;
    expect(crops(chain)).toEqual(["cabbage"]);
    expect(chain.querySelector("[data-season-more]")!.textContent).toBe("→ +2");
  });

  it("without room for the chip either: only the main crop's icon, the tooltip names the rest", () => {
    // The onion is 3 cells (24 px) wide: a chip next to its icon would push the icon out of the tile.
    const chains = [{ main: onion, before: [], after: [lettuce(0, 0)], title: "Zwiebel → Feldsalat" }];
    const { container } = render(<MiniBedGrid bed={freeBed} plantMap={plantMap} conflicts={new Map()} maxWidth={208} chains={chains} />);
    const chain = container.querySelector<HTMLElement>("[data-season-chain]")!;
    expect(crops(chain)).toEqual(["onion"]);
    expect(chain.querySelector("[data-season-more]")).toBeNull();
    expect(chain.title).toBe("Zwiebel → Feldsalat");
  });

  it("a grid bed shows the chain in the main crop's cell", () => {
    const tomato = gridBed.cells[0];
    const chains = [{ main: tomato, before: [], after: [{ cellX: 1, cellY: 1, plantId: "lettuce" }], title: "Tomate → Salat" }];
    const { container } = render(<MiniBedGrid bed={gridBed} plantMap={plantMap} conflicts={new Map()} chains={chains} />);
    const cells = container.querySelector("[aria-hidden]")!.children;
    expect(cells).toHaveLength(12);
    expect(cells[5].querySelector("[data-season-chain]")).not.toBeNull();
    expect(container.querySelectorAll("[data-season-chain]")).toHaveLength(1);
  });

  it("without chains nothing is marked", () => {
    const { container } = render(<MiniBedGrid bed={freeBed} plantMap={plantMap} conflicts={new Map()} />);
    expect(container.querySelector("[data-season-chain]")).toBeNull();
  });
});

describe("GardenMap", () => {
  it("draws a block as one rectangle, not per cell", () => {
    const { container } = render(<MemoryRouter><GardenMap garden={garden} now={new Date("2026-06-01")} harvestReady={[]} frost={null} /></MemoryRouter>);
    const blocks = container.querySelectorAll<HTMLElement>("[data-block]");
    expect(blocks).toHaveLength(2);
    const [a, b] = Array.from(blocks).map((el) => ({ w: parseFloat(el.style.width), h: parseFloat(el.style.height) }));
    expect(a.h / a.w).toBeCloseTo(10 / 3, 1);
    expect(b.h / b.w).toBeCloseTo(1, 1);
  });

});

describe("PrintBedLayout", () => {
  const beet2: Bed = {
    id: "b2", name: "Beet 2", x: 0, y: 0, width: 10, height: 10, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
    cells: [
      { cellX: 0, cellY: 0, plantId: "zucchini", kind: "single", spanX: 10, spanY: 10, rowDir: "length", plantedDate: "2026-05-21", clearedDate: "2026-10-15" },
      { cellX: 0, cellY: 8, plantId: "lambs_lettuce", kind: "row", spanX: 10, spanY: 2, rowDir: "width", plantedDate: "2026-10-15", clearedDate: "2027-01-31" },
    ],
  };

  it("prints the main crop with its chain, and the chain as text under the legend", () => {
    const { container } = render(<PrintBedLayout garden={{ ...garden, beds: [beet2] }} plants={plants} gridCellSizeCm={30} getPlantName={(id) => id} />);
    expect(container.querySelectorAll("[data-block]")).toHaveLength(1);
    expect(container.querySelector("[data-season-badge]")).toBeNull();
    expect([...container.querySelectorAll("[data-season-chain] [data-chain-crop]")].map((e) => e.getAttribute("data-chain-crop"))).toEqual(["zucchini", "lambs_lettuce"]);
    expect(screen.getByText("zucchini 21.05.–15.10. → lambs_lettuce 15.10.–31.01.")).toBeTruthy();
  });

  it("the legend lists every crop of the year", () => {
    render(<PrintBedLayout garden={{ ...garden, beds: [beet2] }} plants={plants} gridCellSizeCm={30} getPlantName={(id) => id} />);
    expect(screen.getByText("zucchini")).toBeTruthy();
    expect(screen.getByText("lambs_lettuce")).toBeTruthy();
  });

  it("draws blocks as rectangles, a row with its plant count", () => {
    const { container } = render(<PrintBedLayout garden={garden} plants={plants} gridCellSizeCm={30} getPlantName={(id) => id} />);
    const blocks = container.querySelectorAll<HTMLElement>("[data-block]");
    expect(blocks).toHaveLength(2);
    // Onion 10 cm in a 100 cm row: 10 plants, drawn in the 48 px wide strip.
    expect(blocks[0].textContent).toContain('planner.blockPlants {"count":10}');
    // the 3 x 10 onion strip is 48 px wide at 16 px per 10 cm cell
    expect(parseFloat(blocks[0].style.width)).toBeCloseTo(48, 0);
  });

  it("a single shows no count", () => {
    const bed: Bed = { ...freeBed, cells: [{ cellX: 0, cellY: 0, plantId: "cucumber", kind: "single", spanX: 4, spanY: 10 }] };
    const { container } = render(<PrintBedLayout garden={{ ...garden, beds: [bed] }} plants={plants} gridCellSizeCm={30} getPlantName={(id) => id} />);
    expect(container.querySelector("[data-block]")!.textContent).not.toContain("planner.blockPlants");
  });

  it("uses the bed's own cell size for the dimensions", () => {
    const { container } = render(<PrintBedLayout garden={garden} plants={plants} gridCellSizeCm={30} getPlantName={(id) => id} />);
    expect(container.textContent).toMatch(/2[.,]5 × 1[.,]2 m/);
  });
});

describe("getHarvestReady", () => {
  it("counts the plants of a free block, not one per block", async () => {
    const { getHarvestReady } = await import("@/lib/season");
    const bed: Bed = { ...freeBed, cells: [{ cellX: 0, cellY: 0, plantId: "onion", spanX: 3, spanY: 10, rowDir: "length", plantedDate: "2026-05-01" }] };
    const items = getHarvestReady([{ ...garden, beds: [bed] }], plantMap, new Date(2026, 8, 1), "2026-04-30", 30);
    expect(items[0].cells).toBeGreaterThan(1);
  });
});

describe("free bed editor: singles and rows as tiles", () => {
  let i18n: Awaited<ReturnType<typeof realI18n>>;
  beforeEach(async () => {
    i18nMode.real = true;
    i18n = await realI18n("de");
  });
  afterEach(() => {
    i18nMode.real = false;
  });
  /** 120 × 180 cm. */
  const bed = (cells: CellPlanting[]): Bed => ({
    id: "fb", name: "Frei", x: 0, y: 0, width: 12, height: 18, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells,
  });
  const cucumber = (x: number): CellPlanting => ({ cellX: x, cellY: 0, plantId: "cucumber", kind: "single", rowDir: "length", spanX: 4, spanY: 10 });
  /** Garlic E-W from −10 to 130 cm: 9 cloves at 0, 15, … 120 cm. */
  const g9: CellPlanting = { cellX: -1, cellY: 5, plantId: "garlic", kind: "row", rowDir: "width", spanX: 14, spanY: 3 };
  /** Carrot (3 × 25 cm) N-S, 100 cm: 33 plants. */
  const carrots: CellPlanting = { cellX: 0, cellY: 0, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 10 };
  /** Potato N-S, 50 cm long, 70 cm wide. */
  const potatoes: CellPlanting = { cellX: 2, cellY: 3, plantId: "potato", kind: "row", rowDir: "length", spanX: 7, spanY: 5 };

  it("draws two cucumber singles as two single cards", () => {
    const { blocks } = renderFreeGrid(i18n, bed([cucumber(0), cucumber(5)]));
    expect(blocks()).toHaveLength(2);
    for (const b of blocks()) {
      expect(b).toHaveAttribute("data-kind", "single");
      expect(b).toHaveAttribute("aria-label", "Gurke, Einzeln");
      expect(b.querySelectorAll("[data-tile]")).toHaveLength(0);
    }
  });

  it("draws a dense carrot row as a strip at 100 % and as tiles when zoomed in", () => {
    const { blocks, unmount } = renderFreeGrid(i18n, bed([carrots]));
    const card = blocks()[0];
    expect(card.querySelector("[data-strip]")).not.toBeNull();
    expect(card.querySelectorAll("[data-tile]")).toHaveLength(0);
    expect(card.querySelector("[data-strip]")).toHaveTextContent("33 Pflanzen");
    unmount();
    // 3 cm at 60 px per 10 cm: 18 px per plant.
    const zoomed = renderFreeGrid(i18n, bed([carrots]), { zoom: 3 });
    expect(zoomed.blocks()[0].querySelector("[data-strip]")).toBeNull();
    expect(zoomed.blocks()[0].querySelectorAll("[data-tile]")).toHaveLength(33);
  });

  it("shows ×5 on every tile of a multisown row", () => {
    const onions: CellPlanting = { cellX: 0, cellY: 0, plantId: "onion", kind: "row", rowDir: "length", spanX: 3, spanY: 9, perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 };
    const { blocks } = renderFreeGrid(i18n, bed([onions]));
    const tiles = blocks()[0].querySelectorAll("[data-tile]");
    expect(tiles).toHaveLength(3);
    for (const tile of tiles) expect(tile).toHaveTextContent("×5");
  });

  it("marks a row narrower than its rule 'Zu eng'", () => {
    const { blocks } = renderFreeGrid(i18n, bed([{ ...potatoes, spanX: 5 }, { ...potatoes, cellY: 10 }]));
    expect(blocks()[0]).toHaveAttribute("data-too-tight", "true");
    expect(blocks()[0]).toHaveTextContent("Zu eng");
    expect(blocks()[1]).not.toHaveAttribute("data-too-tight");
  });

  describe("selected planting (mouse)", () => {
    const fine = (cells: CellPlanting[], selectedKey: string) =>
      renderFreeGrid(i18n, bed(cells), { finePointer: true, selectedKey, onResizeBlock: () => {}, onRotate: () => {} });

    it("a N-S row has exactly the two end handles and 'Drehen'", () => {
      const { container } = fine([potatoes], "2-3");
      const handles = Array.from(container.querySelectorAll("[data-handle]")).map((h) => h.getAttribute("data-handle"));
      expect(handles.sort()).toEqual(["n", "s"]);
      expect(screen.getByRole("button", { name: "Drehen" })).toBeInTheDocument();
    });

    it("an E-W row has the west and east handles", () => {
      const { container } = fine([g9], "-1-5");
      const handles = Array.from(container.querySelectorAll("[data-handle]")).map((h) => h.getAttribute("data-handle"));
      expect(handles.sort()).toEqual(["e", "w"]);
    });

    it("a single has no handles, but 'Drehen'", () => {
      const { container } = fine([cucumber(0)], "0-0");
      expect(container.querySelectorAll("[data-handle]")).toHaveLength(0);
      expect(screen.getByRole("button", { name: "Drehen" })).toBeInTheDocument();
    });

    it("a square single (lettuce 30 × 30) has no 'Drehen'", () => {
      const lettuce: CellPlanting = { cellX: 0, cellY: 0, plantId: "lettuce", kind: "single", rowDir: "length", spanX: 3, spanY: 3 };
      fine([lettuce], "0-0");
      expect(screen.queryByRole("button", { name: "Drehen" })).not.toBeInTheDocument();
    });
  });

  describe("placement preview", () => {
    // Beet 2: 120 × 240 cm, a zucchini (100 × 100) top right of the west edge.
    const zucchini = { spacingCm: 100, rowSpacingCm: 100 } as Plant;
    const z0: CellPlanting = { cellX: 1, cellY: 0, plantId: "zucchini", kind: "single", rowDir: "length", spanX: 10, spanY: 10 };
    const bed2: Bed = { ...bed([z0]), height: 24 };
    const preview = (tap: { x: number; y: number }) => previewPlace(bed2, tap, { cellX: 0, cellY: 0, plantId: "zucchini" }, zucchini);
    const shown = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-preview]");
    // jsdom: no layout, 20 px cells from (0, 0).
    const hover = (grid: HTMLElement, x: number, y: number) => fireEvent.mouseMove(grid, { clientX: x * 20 + 5, clientY: y * 20 + 5 });
    const gridOf = (c: HTMLElement) => c.querySelector<HTMLElement>("[role=group]")!;

    it("follows the mouse with the full footprint, red where it would overlap, green where it fits", () => {
      const { container } = renderFreeGrid(i18n, bed2, { mode: "place", finePointer: true, preview });
      expect(shown(container)).toBeNull();
      hover(gridOf(container), 1, 10);
      // Snapped into the bed: x 0…9, y 5…14.
      expect(shown(container)).toHaveAttribute("data-fits", "false");
      expect(shown(container)!.style.gridColumn).toBe("1 / span 10");
      expect(shown(container)!.style.gridRow).toBe("6 / span 10");
      expect(shown(container)).toHaveAttribute("aria-hidden", "true");
      hover(gridOf(container), 1, 15);
      expect(shown(container)).toHaveAttribute("data-fits", "true");
      expect(shown(container)!.style.gridRow).toBe("11 / span 10");
    });

    it("disappears when the mouse leaves the bed", () => {
      const { container } = renderFreeGrid(i18n, bed2, { mode: "place", finePointer: true, preview });
      hover(gridOf(container), 1, 15);
      fireEvent.mouseLeave(gridOf(container));
      expect(shown(container)).toBeNull();
    });

    it("a focused cell shows it (keyboard)", () => {
      const { container } = renderFreeGrid(i18n, bed2, { mode: "place", finePointer: true, preview });
      fireEvent.focus(container.querySelector<HTMLElement>('[data-x="5"][data-y="20"]')!);
      expect(shown(container)).toHaveAttribute("data-fits", "true");
      expect(shown(container)!.style.gridRow).toBe("15 / span 10");
    });

    it("none without a preview function (inspecting) and none for touch hover", () => {
      const a = renderFreeGrid(i18n, bed2, { mode: "inspect", finePointer: true });
      hover(gridOf(a.container), 1, 15);
      expect(shown(a.container)).toBeNull();
      a.unmount();
      const b = renderFreeGrid(i18n, bed2, { mode: "place", finePointer: false, preview });
      hover(gridOf(b.container), 1, 15);
      expect(shown(b.container)).toBeNull();
    });
  });
});

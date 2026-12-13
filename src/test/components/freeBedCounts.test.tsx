import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { GardenMap } from "@/components/dashboard/GardenMap";
import { BedCropList } from "@/components/planner/BedCropList";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";
import { realI18n, renderFreeGrid } from "./freeBedGridHarness";

// Show interpolation values, so counts are visible in the text.
// Key-echo translations by default; the editor-grid tests switch to the real locales.
const i18nMode = vi.hoisted(() => ({ real: false }));
vi.mock("react-i18next", async (orig) => {
  const actual = await orig<typeof import("react-i18next")>();
  const fake = () => ({ t: (k: string, o?: object) => (o ? `${k} ${JSON.stringify(o)}` : k), i18n: { language: "de" } });
  return { ...actual, useTranslation: ((...args: Parameters<typeof actual.useTranslation>) => (i18nMode.real ? actual.useTranslation(...args) : fake())) as typeof actual.useTranslation };
});

const freeBed: Bed = {
  id: "free", name: "Free", x: 0, y: 0, width: 25, height: 12, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
  cells: [
    { cellX: 0, cellY: 0, plantId: "onion", spanX: 3, spanY: 10, rowDir: "length" },
    { cellX: 5, cellY: 0, plantId: "cabbage", spanX: 6, spanY: 6, rowDir: "length" },
  ],
};
const garden: Garden = { id: "g", name: "G", season: "2026", createdAt: "", updatedAt: "", beds: [freeBed] };

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  useStore.setState({ gardens: [garden], activeGardenId: "g" });
});

describe("GardenMap plant count", () => {
  it("counts plants of a free bed (11), not blocks (2)", () => {
    render(<MemoryRouter><GardenMap garden={garden} now={new Date("2026-06-01")} harvestReady={[]} frost={null} /></MemoryRouter>);
    expect(screen.getByText(/dashboard\.mapSummary.*"plants":"11"/)).toBeInTheDocument();
    expect(document.querySelector('[title="Free · dashboard.mapPlants {\\"count\\":11}"]')).not.toBeNull();
  });
});

describe("BedCropList plant count", () => {
  const plantMap = new Map((plantsData as unknown as Plant[]).map((p) => [p.id, p]));
  const list = (bed: Bed) => render(<BedCropList bed={bed} plantMap={plantMap} getPlantName={(id) => id} onSelectCell={() => {}} />);

  it("counts the plants of a free bed's blocks (onion 10), not one per block", () => {
    list(freeBed);
    expect(screen.getByText(/planner\.cropListCount \{"count":10\}/)).toBeInTheDocument();
    expect(screen.getByText(/planner\.cropListCount \{"count":1\}/)).toBeInTheDocument();
  });

  it("keeps one plant per cell in a grid bed", () => {
    const grid: Bed = { id: "g", name: "G", x: 0, y: 0, width: 4, height: 3, environmentType: "outdoor_bed", cells: [
      { cellX: 0, cellY: 0, plantId: "onion" }, { cellX: 1, cellY: 0, plantId: "onion" },
    ] };
    list(grid);
    expect(screen.getByText(/planner\.cropListCount \{"count":2\}/)).toBeInTheDocument();
  });
});

describe("free bed editor: plant counts on the cards", () => {
  beforeEach(() => {
    i18nMode.real = true;
  });
  afterEach(() => {
    i18nMode.real = false;
  });
  const bed = (cells: CellPlanting[]): Bed => ({
    id: "fb", name: "Frei", x: 0, y: 0, width: 12, height: 18, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells,
  });
  const g9: CellPlanting = { cellX: -1, cellY: 5, plantId: "garlic", kind: "row", rowDir: "width", spanX: 14, spanY: 3 };
  const carrots: CellPlanting = { cellX: 0, cellY: 0, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 10 };

  it("names a row with its plant count: 'Knoblauch, Reihe, 9 Pflanzen' (en: 'Garlic, Row, 9 plants')", async () => {
    const de = renderFreeGrid(await realI18n("de"), bed([g9]));
    expect(de.blocks()[0]).toHaveAttribute("aria-label", "Knoblauch, Reihe, 9 Pflanzen");
    de.unmount();
    const en = renderFreeGrid(await realI18n("en"), bed([g9]));
    expect(en.blocks()[0]).toHaveAttribute("aria-label", "Garlic, Row, 9 plants");
  });

  it("counts stations × plants per station on a multisown row (3 × 5 = 15)", async () => {
    const onions: CellPlanting = { cellX: 0, cellY: 0, plantId: "onion", kind: "row", rowDir: "length", spanX: 3, spanY: 9, perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 };
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([onions]));
    expect(blocks()[0]).toHaveAttribute("aria-label", "Zwiebel, Reihe, 15 Pflanzen");
  });

  it("a dense row's strip shows the plant count, not 33 tiles", async () => {
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([carrots]));
    expect(blocks()[0].querySelector("[data-strip]")).toHaveTextContent("33 Pflanzen");
    expect(blocks()[0].querySelectorAll("[data-tile]")).toHaveLength(0);
    expect(blocks()[0]).toHaveAttribute("aria-label", "Karotte, Reihe, 33 Pflanzen");
  });

  it("a dense row's strip shows the variety before the count", async () => {
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([{ ...carrots, variety: "Nantaise" }]));
    expect(blocks()[0].querySelector("[data-strip]")).toHaveTextContent("Nantaise · 33 Pflanzen");
  });

  it("a narrow north–south strip writes upright, a wide one across", async () => {
    // 2 cells × 20 px = 40 px across.
    const narrow = renderFreeGrid(await realI18n("de"), bed([{ ...carrots, spanX: 2 }]));
    expect(narrow.blocks()[0].querySelector<HTMLElement>("[data-strip] > span:last-child")!.style.writingMode).toBe("vertical-rl");
    narrow.unmount();
    const wide = renderFreeGrid(await realI18n("de"), bed([carrots]));
    expect(wide.blocks()[0].querySelector<HTMLElement>("[data-strip] > span:last-child")!.style.writingMode).toBe("");
  });

  it("a strip without variety shows the plant name", async () => {
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([carrots]));
    expect(blocks()[0].querySelector("[data-strip]")).toHaveTextContent("Karotte · 33 Pflanzen");
  });

  // Clumps 30 cm apart: one tile per station (20 px cells in jsdom, so 60 px per tile).
  const onionRow: CellPlanting = {
    cellX: 0, cellY: 0, plantId: "onion", kind: "row", rowDir: "length", spanX: 3, spanY: 9,
    perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30, variety: "Stuttgarter Riesen",
  };
  const tag = (el: HTMLElement) => el.querySelector<HTMLElement>("[data-name-tag]");

  it("a tiled row has a name tag at its start", async () => {
    const wide = renderFreeGrid(await realI18n("de"), bed([onionRow]));
    expect(wide.blocks()[0].querySelectorAll("[data-tile]").length).toBeGreaterThan(0);
    expect(tag(wide.blocks()[0])).toHaveTextContent("Stuttgarter Riesen");
    expect(tag(wide.blocks()[0])!.style.writingMode).toBe("");
    wide.unmount();
    // 40 px wide, running north–south: the name runs upright along the row.
    const narrow = renderFreeGrid(await realI18n("de"), bed([{ ...onionRow, spanX: 2 }]));
    expect(tag(narrow.blocks()[0])!.style.writingMode).toBe("vertical-rl");
    narrow.unmount();
    // East–west: horizontal text, whatever the height.
    const across = renderFreeGrid(await realI18n("de"), bed([{ ...onionRow, rowDir: "width", spanX: 9, spanY: 2 }]));
    expect(tag(across.blocks()[0])!.style.writingMode).toBe("");
    across.unmount();
    // No variety: the plant name.
    const plain = renderFreeGrid(await realI18n("de"), bed([{ ...onionRow, variety: undefined }]));
    expect(tag(plain.blocks()[0])).toHaveTextContent("Zwiebel");
  });

  it("an east–west row keeps its tag in the top-left corner, clear of the first tile's centre", async () => {
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([{ ...onionRow, rowDir: "width", spanX: 9, spanY: 3 }]));
    const label = tag(blocks()[0])!;
    expect(label).toHaveClass("top-0.5", "left-0.5");
    expect(label).not.toHaveClass("top-1/2");
  });

  it("a row with room gives its tag air: off the edge, padded, regular size; a tight row keeps it compact", async () => {
    // Zoom 2: 40 px cells, tiles 120 × 120 px; above the centred icon (28 px + ×5) 40 px are free.
    const ns = renderFreeGrid(await realI18n("de"), bed([onionRow]), { zoom: 2 });
    // One line, like every other row tag in the bed.
    expect(tag(ns.blocks()[0])).toHaveClass("top-1", "inset-x-1", "px-1.5", "text-xs", "text-center", "truncate");
    // The first tile looks like the others: its icon stays centred.
    const tiles = ns.blocks()[0].querySelectorAll("[data-tile]");
    expect(tiles[0].className).toBe(tiles[1].className);
    ns.unmount();
    // Zoom 1: 60 × 60 px tiles, 10 px above the icon: the compact tag.
    const tight = renderFreeGrid(await realI18n("de"), bed([onionRow]));
    expect(tag(tight.blocks()[0])).toHaveClass("top-0.5", "inset-x-0.5", "text-[11px]", "truncate");
  });

  it("the tiles fill the row to both ends, the icons stay on their plants", async () => {
    // Zoom 2: 40 px cells. Potato 35 cm apart in 120 cm: 3 plants (105 cm), 7.5 cm (30 px) left at each end.
    const row: CellPlanting = { cellX: 0, cellY: 0, plantId: "potato", kind: "row", rowDir: "width", spanX: 12, spanY: 6 };
    const ew = renderFreeGrid(await realI18n("de"), bed([row]), { zoom: 2 });
    const box = (el: HTMLElement) => [el.style.left, el.style.width, el.style.paddingLeft, el.style.paddingRight];
    // The card's content starts 2 px inside its cells.
    expect([...ew.blocks()[0].querySelectorAll<HTMLElement>("[data-tile]")].map(box)).toEqual([
      ["-2px", "170px", "30px", "0px"],
      ["168px", "140px", "0px", "0px"],
      ["308px", "170px", "0px", "30px"],
    ]);
    ew.unmount();
    // North–south, a single plant: its tile takes the whole row.
    const ns = renderFreeGrid(await realI18n("de"), bed([{ ...row, rowDir: "length", spanX: 6, spanY: 5 }]), { zoom: 2 });
    const tile = ns.blocks()[0].querySelector<HTMLElement>("[data-tile]")!;
    expect([tile.style.top, tile.style.height, tile.style.paddingTop, tile.style.paddingBottom]).toEqual(["-2px", "200px", "30px", "30px"]);
    ns.unmount();
    // Too small for tiles: the strip fills the row as well (garlic 15 cm apart in 110 cm leaves 2.5 cm at each end).
    const strip = renderFreeGrid(await realI18n("de"), bed([{ ...row, plantId: "garlic", spanX: 11, spanY: 3 }]), { zoom: 0.5 });
    const s = strip.blocks()[0].querySelector<HTMLElement>("[data-strip]")!;
    expect([s.style.left, s.style.width]).toEqual(["-2px", "110px"]);
  });

  it("an east–west row's tag depends on the row's height, not on how narrow its tiles are", async () => {
    // Garlic 15 cm apart, 30 cm row at zoom 1.5 (30 px cells): tiles 45 × 90 px, 31 px above the icon: one airy line.
    const garlic: CellPlanting = { cellX: 0, cellY: 0, plantId: "garlic", kind: "row", rowDir: "width", spanX: 12, spanY: 3, variety: "Flavor" };
    const g = renderFreeGrid(await realI18n("de"), bed([garlic]), { zoom: 1.5 });
    expect(tag(g.blocks()[0])).toHaveClass("top-1", "left-1", "text-xs", "truncate");
    g.unmount();
    // Leek clumps ×4, 30 cm apart, same row: the same tag.
    const leek: CellPlanting = { ...garlic, plantId: "leek", perStation: 4, stationSpacingCm: 30, stationRowSpacingCm: 30, variety: "Herbstriesen 2" };
    const l = renderFreeGrid(await realI18n("de"), bed([leek]), { zoom: 1.5 });
    expect(tag(l.blocks()[0])).toHaveClass("top-1", "left-1", "text-xs", "truncate");
  });

  it("all row tags of a bed share one form: the airy one only if it fits above the icon in every row", async () => {
    const garlic: CellPlanting = { cellX: 0, cellY: 0, plantId: "garlic", kind: "row", rowDir: "width", spanX: 12, spanY: 3, variety: "Flavor" };
    const onion: CellPlanting = { ...onionRow, cellX: 0, cellY: 4, rowDir: "width", spanX: 12, spanY: 3 };
    const tags = (blocks: () => HTMLElement[]) => blocks().map((b) => tag(b)!);
    // Zoom 1.2: garlic alone would have room (26 px above its icon), the onion clumps ×5 not (16 px): both compact.
    const small = renderFreeGrid(await realI18n("de"), bed([garlic, onion]), { zoom: 1.2 });
    for (const t of tags(small.blocks)) expect(t).toHaveClass("top-0.5", "text-[11px]");
    small.unmount();
    // Alone, the garlic row would get the airy tag.
    const alone = renderFreeGrid(await realI18n("de"), bed([garlic]), { zoom: 1.2 });
    expect(tag(alone.blocks()[0])).toHaveClass("top-1", "text-xs");
    alone.unmount();
    // Zoom 1.5: room in both rows: both airy.
    const large = renderFreeGrid(await realI18n("de"), bed([garlic, onion]), { zoom: 1.5 });
    for (const t of tags(large.blocks)) expect(t).toHaveClass("top-1", "left-1", "text-xs");
  });

  it("a row whose tiles are too small for an icon does not hold the other tags back", async () => {
    // Zoom 3 (60 px cells): carrots every 3 cm are 18 px tiles without an icon; the tag hides nothing there.
    const carrot: CellPlanting = { cellX: 0, cellY: 4, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 10 };
    const garlic: CellPlanting = { cellX: 4, cellY: 0, plantId: "garlic", kind: "row", rowDir: "width", spanX: 8, spanY: 3 };
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([carrot, garlic]), { zoom: 3 });
    expect(blocks()[0].querySelectorAll("[data-tile]").length).toBeGreaterThan(0);
    for (const b of blocks()) expect(tag(b)).toHaveClass("top-1", "text-xs");
  });

  it("a too-tight row puts its warning at the row's end, away from the name tag", async () => {
    // Clumps 30 × 30 need 30 cm across; 20 cm is too tight.
    const tight = { ...onionRow, spanX: 2 };
    const ns = renderFreeGrid(await realI18n("de"), bed([tight]));
    // North–south: the end is the bottom; the upright tag stops short of the badge.
    expect(ns.blocks()[0].querySelector("[data-too-tight-badge]")).toHaveClass("bottom-0.5");
    expect(tag(ns.blocks()[0])).toHaveClass("max-h-[calc(100%-1.5rem)]");
    ns.unmount();
    const ew = renderFreeGrid(await realI18n("de"), bed([{ ...tight, rowDir: "width", spanX: 9, spanY: 2 }]));
    // East–west: the end is the right.
    expect(ew.blocks()[0].querySelector("[data-too-tight-badge]")).toHaveClass("right-0.5");
    expect(ew.blocks()[0].querySelector("[data-too-tight-badge]")).not.toHaveClass("left-0.5");
  });

  // Parsley 20 × 30 cm: a single of 2 × 3 cells (40 × 60 px in jsdom), too small for the text under the icon.
  const parsley: CellPlanting = { cellX: 0, cellY: 0, plantId: "parsley", kind: "single", rowDir: "length", spanX: 2, spanY: 3, variety: "Mooskrause" };

  it("a small single shows its variety right above the icon, both centred together", async () => {
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([parsley]));
    const label = tag(blocks()[0])!;
    expect(label).toHaveTextContent("Mooskrause");
    // In the flow (no pinned corner), directly before the icon; the card centres the pair.
    expect(label).not.toHaveClass("absolute");
    expect(label.nextElementSibling?.querySelector("svg, img, span")).not.toBeNull();
    expect(blocks()[0]).toHaveClass("justify-center");
  });

  it("the same single drawn large (bed pulled wider) looks like a large one: variety under the icon", async () => {
    // Zoom 2: 40 px cells, the 2 × 3 parsley is 80 × 120 px.
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([parsley]), { zoom: 2 });
    expect(tag(blocks()[0])).toBeNull();
    expect(blocks()[0]).toHaveTextContent("Mooskrause");
  });

  it("a narrow small single writes its tag upright above the icon; a tiny one gets none", async () => {
    // Radish 5 × 15 cm, not too tight: 1 × 3 cells, 20 px wide.
    const radish: CellPlanting = { ...parsley, plantId: "radish", spanX: 1 };
    const narrow = renderFreeGrid(await realI18n("de"), bed([radish]));
    expect(tag(narrow.blocks()[0])!.style.writingMode).toBe("vertical-rl");
    // It stops above the 14 px icon at the bottom.
    expect(tag(narrow.blocks()[0])!.style.maxHeight).toBe("calc(100% - 20px)");
    narrow.unmount();
    // 1 × 1 cell at zoom 0.6: 12 px.
    const tiny = renderFreeGrid(await realI18n("de"), bed([{ ...parsley, spanX: 1, spanY: 1 }]), { zoom: 0.6 });
    expect(tag(tiny.blocks()[0])).toBeNull();
    tiny.unmount();
    // 1 × 2 cells (20 × 40 px): above the icon only 20 px are left, too little for letters.
    const short = renderFreeGrid(await realI18n("de"), bed([{ ...radish, spanY: 2 }]));
    expect(tag(short.blocks()[0])).toBeNull();
  });

  it("a too-tight single keeps its content above the warning badge", async () => {
    // Potato 1 × 1 cell is far too tight; drawn large (zoom 4: 80 px) the name sits under the icon.
    const potato: CellPlanting = { cellX: 0, cellY: 0, plantId: "potato", kind: "single", rowDir: "length", spanX: 1, spanY: 1 };
    const large = renderFreeGrid(await realI18n("de"), bed([potato]), { zoom: 4 });
    expect(large.blocks()[0]).toHaveClass("pb-[18px]");
    large.unmount();
    // Narrow (1 × 4 cells, 20 × 80 px): the upright tag also stops above icon and badge.
    const narrow = renderFreeGrid(await realI18n("de"), bed([{ ...potato, spanY: 4 }]));
    expect(narrow.blocks()[0]).toHaveClass("pb-[18px]");
    expect(tag(narrow.blocks()[0])!.style.maxHeight).toBe("calc(100% - 38px)");
  });

  it("a large single keeps the variety under the icon, no tag", async () => {
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([{ ...parsley, spanX: 4, spanY: 4 }]));
    expect(tag(blocks()[0])).toBeNull();
    expect(blocks()[0]).toHaveTextContent("Mooskrause");
  });

  it("no tag when the row is too thin for text", async () => {
    // 1 cell at zoom 0.6: 12 px across.
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([{ ...onionRow, spanX: 1 }]), { zoom: 0.6 });
    expect(blocks()[0].querySelectorAll("[data-tile]").length).toBeGreaterThan(0);
    expect(tag(blocks()[0])).toBeNull();
  });
});

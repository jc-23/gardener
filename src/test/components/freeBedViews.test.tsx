import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import plants from "@/data/plants.json";
import type { Bed, Garden, Planting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { useStore } from "@/store";
import { withPlantings } from "@/lib/plantings";

/** Free beds in every view (design plant-counts §7.3): one shape per planting, to scale, view only. */

const toasts: Array<{ message: string; type: string }> = [];
vi.mock("@/components/ui/Toast", () => {
  const api = { toast: (message: string, type: string) => toasts.push({ message, type }), confirm: () => Promise.resolve(true) };
  return { useToast: () => api, useConfirmDelete: () => () => Promise.resolve(true) };
});

const { BedEditor } = await import("@/components/planner/BedEditor");
const { BedDialog } = await import("@/components/planner/PlannerDialogs");
const { PrintBedLayout } = await import("@/components/planner/PrintBedLayout");
const { placeLabel } = await import("@/components/planner/FreeBedDrawing");
const { SiteFreeBedContents } = await import("@/components/site/SiteBedContents");
const { packBeds } = await import("@/components/dashboard/GardenMap");
const { useFreeBedNotice } = await import("@/hooks/useFreeBedNotice");
const { useGroundText } = await import("@/hooks/useGroundText");

const en = JSON.parse(readFileSync("public/locales/en/translation.json", "utf8"));
const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: false, resources: { en: { translation: en } }, interpolation: { escapeValue: false } });

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
beforeEach(() => {
  toasts.length = 0;
  useStore.setState({ unitSystem: "metric" });
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
});

const plantMap = new Map((plants as Plant[]).map((p) => [p.id, p]));
const name = (id: string) => id;
const block = (x: number, y: number, w: number, h: number) => Array.from({ length: w * h }, (_, i) => `${x + (i % w)}-${y + Math.floor(i / w)}`);
const planting = (id: string, plantId: string, cells: string[], over: Partial<Planting> = {}): Planting => ({
  id, plantId, cells, status: "growing", plantedDate: "2026-04-10", plannedDate: "2026-04-10", updatedAt: "2026-04-10T10:00:00.000Z", ...over,
});
const free = (): Bed => withPlantings(
  { id: "b", name: "Bed 1", x: 0, y: 0, width: 12, height: 40, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells: [], plantings: [] },
  [planting("g", "garlic", block(0, 0, 12, 2), { variety: "Vallelado", count: { plants: 8, cells: 24, plantId: "garlic" } }), planting("t", "tomato", block(2, 5, 6, 5))],
);
const wrap = (ui: React.ReactNode) => render(<I18nextProvider i18n={i18n}><MemoryRouter>{ui}</MemoryRouter></I18nextProvider>);

function renderEditor(bed: Bed) {
  const props: Parameters<typeof BedEditor>[0] = {
    gardenId: "g1", bed, plantMap, gridCellSizeCm: 30, mode: "inspect", placingPlant: null,
    conflicts: [], conflictMap: new Map(), companionPairs: 0, selectedKey: null, zoom: 1, feedback: null,
    onZoom: vi.fn(), onActivate: vi.fn(), onBack: vi.fn(), onStopMode: vi.fn(), onSelectCell: vi.fn(), onEdit: vi.fn(),
    onAutoFill: vi.fn(), onPathMode: vi.fn(), onClear: vi.fn(), onDuplicate: vi.fn(), onDelete: vi.fn(),
  };
  return wrap(<BedEditor {...props} />);
}

describe("BedEditor", () => {
  it("names each planting with size and plant count and draws no cells", () => {
    const { container } = renderEditor(free());
    expect(container.querySelector("[data-x]")).toBeNull();
    const drawing = screen.getByRole("group", { name: "Bed 1" });
    const shapes = within(drawing).getAllByRole("img");
    expect(shapes).toHaveLength(2);
    expect(shapes[0].getAttribute("aria-label")).toMatch(/Vallelado.*1\.2 × 0\.2.*8 plants/);
    expect(screen.getByText(en.planner.free.viewOnly)).toBeInTheDocument();
  });

  it("offers no path mode and no auto-fill", () => {
    renderEditor(free());
    for (const b of screen.getAllByRole("button")) if (b.getAttribute("aria-haspopup")) fireEvent.click(b);
    expect(screen.queryByText(en.planner.autoFill)).toBeNull();
    expect(screen.getByText(en.planner.clearBed)).toBeInTheDocument();
  });
});

describe("other views", () => {
  it("print draws the bed to scale within the page", () => {
    const garden = { id: "g1", name: "G", beds: [free()], season: "2026", createdAt: "", updatedAt: "" } as unknown as Garden;
    const { container } = wrap(<PrintBedLayout garden={garden} plants={plants as Plant[]} gridCellSizeCm={30} getPlantName={name} />);
    const svg = container.querySelector("[data-free-bed]")!;
    expect(Number(svg.getAttribute("height"))).toBeLessThanOrEqual(800);
    expect(Number(svg.getAttribute("height")) / Number(svg.getAttribute("width"))).toBeCloseTo(40 / 12, 1);
    expect(svg.querySelectorAll("[data-planting]")).toHaveLength(2);
  });

  it("the map shows an icon by the size of the planting, not of its cells", () => {
    const at = (scale: number) => {
      const { container, unmount } = render(<svg><SiteFreeBedContents bed={free()} cellCm={10} scale={scale} plantMap={plantMap} symbolPrefix="p-" /></svg>);
      const out = [...container.querySelectorAll("[data-planting]")].map((g) => `${g.getAttribute("data-planting")}:${g.querySelectorAll("use").length}`);
      unmount();
      return out;
    };
    // Tomato block 50 cm, garlic row 20 cm on the short side.
    expect(at(1)).toEqual(["g:1", "t:1"]);
    expect(at(0.5)).toEqual(["g:0", "t:1"]);
    expect(at(0.2)).toEqual(["t:0"]);
    expect(at(0.05)).toEqual([]);
  });

  it("the packed plan draws beds of different cell sizes to one scale", () => {
    const classic: Bed = { ...free(), id: "c", width: 4, height: 4, layout: undefined, cellSizeCm: undefined, cells: [], plantings: [] };
    const { placed } = packBeds([free(), classic], 900, 250, 30);
    // 120 cm each: 12 cells of 10 cm and 4 cells of 30 cm.
    expect(placed[0].w).toBeCloseTo(placed[1].w, 6);
  });

  it("a name is written only where it fits", () => {
    expect(placeLabel({ x: 0, y: 0, w: 12, h: 10 }, 10, 2, "Garlic").text?.anchor).toBe("middle");
    expect(placeLabel({ x: 0, y: 0, w: 12, h: 2 }, 10, 2, "Garlic").text?.anchor).toBe("start");
    expect(placeLabel({ x: 0, y: 0, w: 2, h: 2 }, 10, 2, "Garlic").text).toBeNull();
  });
});

describe("texts", () => {
  it("ground is a size in free beds and a cell count elsewhere", () => {
    let ground: ReturnType<typeof useGroundText>;
    const Probe = () => { ground = useGroundText(); return null; };
    wrap(<Probe />);
    expect(ground!.planting(free(), block(0, 0, 12, 2))).toMatch(/1\.2 × 0\.2/);
    expect(ground!.planting(free(), ["0-0", "5-5"])).toMatch(/0\.1/);
    expect(ground!.planting({}, ["0-0", "1-0"])).toBe("2 cells");
  });

  it("the bed dialog says a free bed is too large before saving", () => {
    const dialog = (bed: Bed) => wrap(<BedDialog open bed={bed} gridCellSizeCm={10} onClose={vi.fn()} onSave={vi.fn()} onDelete={vi.fn()} />);
    const { unmount } = dialog(free());
    expect(screen.queryByRole("alert")).toBeNull();
    const length = screen.getAllByRole("textbox").find((el) => (el as HTMLInputElement).value === "4")!;
    fireEvent.change(length, { target: { value: "20" } });
    expect(screen.getByRole("alert").textContent).toMatch(/20.m²/);
    expect(screen.getByRole("button", { name: en.common.save })).toBeDisabled();
    unmount();
    // The size it already has (made by another build) stays allowed.
    dialog({ ...free(), width: 60, height: 60 });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a store notice becomes one toast, each time", () => {
    const Probe = () => { useFreeBedNotice(); return null; };
    wrap(<Probe />);
    act(() => useStore.setState({ freeBedNotice: { reason: "budget" } }));
    act(() => useStore.setState({ freeBedNotice: { reason: "budget" } }));
    act(() => useStore.setState({ freeBedNotice: { reason: "tooLarge" } }));
    act(() => useStore.setState({ season: undefined } as never));
    expect(toasts.map((t) => t.type)).toEqual(["warning", "warning", "warning"]);
    expect(toasts[0].message).toBe(en.planner.free.budget);
    expect(toasts[2].message).toMatch(/20.m²/);
  });
});

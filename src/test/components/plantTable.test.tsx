import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { PlantList } from "@/components/plants/PlantList";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Garden } from "@/types/garden";

const catalog = plantsData as unknown as Plant[];
const KEY = "gardener-plant-view";
const mine: Plant = {
  id: "custom-x", displayName: "Xenia", category: "vegetable", icon: "🌱",
  sowIndoorsWeeks: null, sowOutdoorsWeeks: 0, transplantWeeks: null,
  harvestDaysMin: 70, harvestDaysMax: 70, spacingCm: 1, rowSpacingCm: 2,
  sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [], color: "#6b7280",
};

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; });
  localStorage.removeItem(KEY);
  const garden: Garden = {
    id: "g1", name: "G", season: "2026", createdAt: "x", updatedAt: "x",
    beds: [{ id: "b", name: "B", x: 0, y: 0, width: 2, height: 2, cells: [{ cellX: 0, cellY: 0, plantId: "tomato" }], environmentType: "outdoor_bed" }],
  };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", customPlants: [] });
});

function renderList() {
  return render(<MemoryRouter><ToastProvider><PlantList /></ToastProvider></MemoryRouter>);
}
const table = () => screen.queryByRole("table");
const bodyRows = () => within(table()!).getAllByRole("row").slice(1);

describe("plant list: table view", () => {
  it("shows tiles by default and switches to the table", async () => {
    renderList();
    expect(table()).toBeNull();
    const view = screen.getByRole("radiogroup", { name: "plants.view.label" });
    await userEvent.click(within(view).getByRole("radio", { name: "plants.view.table" }));
    expect(bodyRows()).toHaveLength(catalog.length);
    expect(localStorage.getItem(KEY)).toBe("table");
  });

  it("remembers the table", () => {
    localStorage.setItem(KEY, "table");
    renderList();
    expect(table()).not.toBeNull();
  });

  it("garbage in storage falls back to tiles", () => {
    localStorage.setItem(KEY, "xyz");
    renderList();
    expect(table()).toBeNull();
  });

  it("sorting by a column header", async () => {
    useStore.setState({ customPlants: [mine] });
    localStorage.setItem(KEY, "table");
    renderList();
    const header = screen.getByRole("columnheader", { name: /plants.table.spacing/ });
    await userEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "ascending");
    expect(bodyRows()[0]).toHaveTextContent("Xenia");
    await userEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "descending");
    expect(bodyRows().at(-1)).toHaveTextContent("Xenia");
  });

  it("search and category filter apply", async () => {
    localStorage.setItem(KEY, "table");
    renderList();
    await userEvent.click(screen.getByRole("radio", { name: /plants.category.herb/ }));
    const herbs = catalog.filter((p) => p.category === "herb").length;
    expect(bodyRows()).toHaveLength(herbs);
    expect(bodyRows().every((r) => r.textContent?.includes("plants.category.herb"))).toBe(true);
  });

  it("a row opens the plant", async () => {
    localStorage.setItem(KEY, "table");
    renderList();
    await userEvent.click(within(bodyRows()[0]).getAllByRole("button")[0]);
    expect(table()).toBeNull();
    expect(screen.getByRole("button", { name: /plants.placeInPlanner/ })).toBeInTheDocument();
  });

  it("badges in the name cell and the harvest range", () => {
    useStore.setState({ customPlants: [mine] });
    localStorage.setItem(KEY, "table");
    renderList();
    const row = (text: string) => bodyRows().find((r) => r.textContent?.includes(text))!;
    expect(row("Xenia")).toHaveTextContent("plants.custom");
    expect(row("Xenia")).toHaveTextContent("plants.table.harvestDaysOne");
    expect(row("tomato")).toHaveTextContent("plants.inGarden");
    expect(row("tomato")).toHaveTextContent("plants.table.harvestDays");
  });

  it("the table scrolls in its own box, both ways, with a sticky header", () => {
    localStorage.setItem(KEY, "table");
    renderList();
    // Sideways when narrow instead of cutting, down while search and filters stay put.
    expect(table()!.parentElement).toHaveClass("overflow-auto", "flex-1", "min-h-0");
    expect(table()!.parentElement).not.toHaveClass("overflow-hidden");
    expect(table()!.querySelector("thead")).toHaveClass("sticky", "top-0");
  });
});

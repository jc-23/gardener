import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useStore } from "@/store";
import { SeedInventory } from "@/components/seeds/SeedInventory";
import type { SeedItem } from "@/types/seed";

const KEY = "gardener-seed-view";
const seeds: SeedItem[] = [
  { id: "s1", plantId: "tomato", variety: "Ochsenherz", quantity: 1, unit: "packets", yearAcquired: 2025, source: "shop", shopName: "Bingenheimer" },
  { id: "s2", plantId: "carrot", variety: "Nantaise", quantity: 2, unit: "packets", yearAcquired: 2024, source: "saved" },
  { id: "s3", plantId: "onion", variety: "Stuttgarter", quantity: 5, unit: "grams", yearAcquired: 2015, source: "shop" },
  { id: "s4", plantId: "parsnip", quantity: 1, unit: "packets", yearAcquired: 2015, source: "gifted" },
];

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  localStorage.removeItem(KEY);
  useStore.setState({ seeds, gardens: [] });
});

const renderPage = () => render(<MemoryRouter><SeedInventory /></MemoryRouter>);
const table = () => screen.queryByRole("table");
const bodyRows = () => within(table()!).getAllByRole("row").slice(1);
const years = () => bodyRows().map((r) => within(r).getAllByRole("cell")[4].textContent);

describe("seed inventory: table view", () => {
  it("shows the list by default and switches to the table", async () => {
    renderPage();
    expect(table()).toBeNull();
    const view = screen.getByRole("radiogroup", { name: "plants.view.label" });
    await userEvent.click(within(view).getByRole("radio", { name: "plants.view.table" }));
    expect(bodyRows()).toHaveLength(4);
    expect(localStorage.getItem(KEY)).toBe("table");
  });

  it("garbage in storage falls back to the list", () => {
    localStorage.setItem(KEY, "grid");
    renderPage();
    expect(table()).toBeNull();
  });

  it("sorting by the seed year, a second click reverses", async () => {
    localStorage.setItem(KEY, "table");
    renderPage();
    const header = within(table()!).getByRole("button", { name: "seeds.table.year" });
    await userEvent.click(header);
    expect(years()).toEqual(["2015", "2015", "2024", "2025"]);
    await userEvent.click(header);
    expect(years()).toEqual(["2025", "2024", "2015", "2015"]);
  });

  it("a row opens the edit dialog", async () => {
    localStorage.setItem(KEY, "table");
    renderPage();
    await userEvent.click(within(table()!).getByText("Nantaise"));
    expect(within(screen.getByRole("dialog")).getByText("seeds.edit")).toBeInTheDocument();
  });

  it("the menu opens without opening the row, and copies", async () => {
    localStorage.setItem(KEY, "table");
    renderPage();
    const row = bodyRows().find((r) => within(r).queryByText("Ochsenherz"))!;
    await userEvent.click(within(row).getByRole("button", { name: "common.moreActions" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("menuitem", { name: "common.copy" }));
    expect(within(screen.getByRole("dialog")).getByText("seeds.add")).toBeInTheDocument();
  });

  it("filter and search apply together in the table", async () => {
    localStorage.setItem(KEY, "table");
    renderPage();
    await userEvent.click(screen.getByRole("radio", { name: /seeds.testRecommended/ }));
    expect(bodyRows()).toHaveLength(2);
    await userEvent.type(screen.getByRole("searchbox", { name: "seeds.searchLabel" }), "stutt");
    await vi.waitFor(() => expect(bodyRows()).toHaveLength(1));
    expect(within(bodyRows()[0]).getByText("Stuttgarter")).toBeInTheDocument();
  });
});

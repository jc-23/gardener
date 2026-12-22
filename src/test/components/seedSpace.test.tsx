import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useStore } from "@/store";
import { SeedInventory } from "@/components/seeds/SeedInventory";
import type { SeedItem } from "@/types/seed";
import type { Garden } from "@/types/garden";

const seeds: SeedItem[] = [
  { id: "s1", plantId: "tomato", variety: "Ochsenherz", quantity: 1, unit: "packets", yearAcquired: 2025, source: "shop", cost: 3.5 },
  { id: "s2", plantId: "carrot", variety: "Nantaise", quantity: 1, unit: "packets", yearAcquired: 2025, source: "shop", cost: 2.9 },
  { id: "s3", plantId: "bean", variety: "Cobra", quantity: 1, unit: "packets", yearAcquired: 2025, source: "saved" },
];
const garden: Garden = {
  id: "g1", name: "G", season: "2026", createdAt: "x", updatedAt: "x",
  beds: [{ id: "b", name: "B", x: 0, y: 0, width: 2, height: 2, cells: [{ cellX: 0, cellY: 0, plantId: "lettuce" }], environmentType: "outdoor_bed" }],
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  localStorage.clear();
  useStore.setState({ seeds, gardens: [garden], activeGardenId: "g1" });
});

const renderPage = () => render(<MemoryRouter><SeedInventory /></MemoryRouter>);
const missingToggle = () => screen.getByRole("button", { name: /seeds.shoppingList/ });
const foot = () => within(screen.getByRole("table")).getAllByRole("rowgroup").find((g) => g.tagName === "TFOOT");

describe("seed page: room for the table", () => {
  it("'Für deine Beete fehlt' folds away and stays folded", async () => {
    const { unmount } = renderPage();
    expect(missingToggle()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "seeds.addFor" })).toBeInTheDocument();
    await userEvent.click(missingToggle());
    expect(missingToggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "seeds.addFor" })).toBeNull();
    unmount();
    renderPage();
    expect(missingToggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("key figures give way to the table on large screens only", () => {
    localStorage.setItem("gardener-seed-view", "table");
    renderPage();
    expect(screen.getByTestId("seed-figures")).toHaveClass("lg:hidden");
  });

  it("key figures stay in the list view", () => {
    renderPage();
    expect(screen.getByTestId("seed-figures")).not.toHaveClass("lg:hidden");
  });

  it("a sum row adds up the prices of the rows shown", async () => {
    localStorage.setItem("gardener-seed-view", "table");
    renderPage();
    expect(foot()).toHaveTextContent("seeds.table.total");
    expect(foot()).toHaveTextContent(/6[.,]40/);
    await userEvent.type(screen.getByRole("searchbox", { name: "seeds.searchLabel" }), "nantaise");
    await vi.waitFor(() => expect(foot()).toHaveTextContent(/2[.,]90/));
  });

  it("no sum row without any price", async () => {
    localStorage.setItem("gardener-seed-view", "table");
    renderPage();
    await userEvent.type(screen.getByRole("searchbox", { name: "seeds.searchLabel" }), "cobra");
    await vi.waitFor(() => expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2));
    expect(foot()).toBeUndefined();
  });
});

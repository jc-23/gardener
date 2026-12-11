import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useStore } from "@/store";
import { SeedInventory } from "@/components/seeds/SeedInventory";
import type { SeedItem } from "@/types/seed";

const seeds: SeedItem[] = [
  { id: "s1", plantId: "tomato", variety: "Ochsenherz", quantity: 1, unit: "packets", yearAcquired: 2025, source: "shop" },
  { id: "s2", plantId: "carrot", variety: "Nantaise", quantity: 1, unit: "packets", yearAcquired: 2025, source: "saved" },
];

beforeEach(() => {
  localStorage.clear();
  useStore.setState({ seeds, gardens: [] });
});

const renderPage = () => render(<MemoryRouter><SeedInventory /></MemoryRouter>);
const search = () => screen.getByRole("searchbox", { name: "seeds.searchLabel" });

describe("seed search", () => {
  it("filters the list after typing", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(search(), "nantaise");
    await vi.waitFor(() => expect(screen.queryByRole("button", { name: /Ochsenherz/ })).toBeNull());
    expect(screen.getByRole("button", { name: /Nantaise/ })).toBeInTheDocument();
  });

  it("no match shows 'nothing found' with a reset, not the empty stock", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(search(), "xyz");
    expect(await screen.findByText("seeds.noMatchTitle")).toBeInTheDocument();
    expect(screen.queryByText("seeds.emptyTitle")).toBeNull();
    await user.click(screen.getByRole("button", { name: "seeds.resetSearch" }));
    expect(await screen.findByRole("button", { name: /Ochsenherz/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Nantaise/ })).toBeInTheDocument();
    expect(search()).toHaveValue("");
  });

  it("the test filter lets go once nothing needs a test any more", async () => {
    const user = userEvent.setup();
    useStore.setState({ seeds: [...seeds, { id: "s3", plantId: "parsnip", quantity: 1, unit: "packets", yearAcquired: 2015, source: "gifted" }] });
    renderPage();
    await user.click(screen.getByRole("radio", { name: /seeds.testRecommended/ }));
    act(() => useStore.setState({ seeds }));
    expect(screen.queryByText("seeds.noMatchTitle")).toBeNull();
    expect(screen.getByRole("button", { name: /Ochsenherz/ })).toBeInTheDocument();
  });
});

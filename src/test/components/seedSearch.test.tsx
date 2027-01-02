import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useStore } from "@/store";
import { SeedInventory } from "@/components/seeds/SeedInventory";
import type { SeedItem } from "@/types/seed";

const YEAR = new Date().getFullYear();
const seed = (id: string, plantId: string, variety: string, yearAcquired: number, shopName: string): SeedItem =>
  ({ id, plantId, variety, yearAcquired, shopName, quantity: 1, unit: "packets", source: "shop" });
const seeds = [
  seed("s1", "tomato", "Ochsenherz", YEAR, "Bingenheimer"),
  seed("s2", "carrot", "Nantaise", YEAR - 15, "Bingenheimer"),
  seed("s3", "carrot", "Rodelika", YEAR, "Dreschflegel"),
];

const search = () => screen.getByRole("searchbox", { name: "seeds.searchLabel" });
const shown = () => seeds.map((s) => s.variety!).filter((v) => screen.queryByRole("button", { name: new RegExp(v) }));
const filterButton = (name: string) => screen.getByRole("radio", { name: new RegExp(name) });

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  useStore.setState({ seeds, gardens: [] });
});

const renderPage = () => render(<MemoryRouter><SeedInventory /></MemoryRouter>);

describe("search the seed inventory", () => {
  it("has no search field without seeds", () => {
    useStore.setState({ seeds: [] });
    renderPage();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("narrows the list; the filter counts what the search found and stays at 0", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(shown()).toHaveLength(3);
    await user.type(search(), "bingen");
    await waitFor(() => expect(shown()).toEqual(["Ochsenherz", "Nantaise"]));
    expect(filterButton("common.all")).toHaveTextContent("2");
    expect(filterButton("seeds.testRecommended")).toHaveTextContent("1");

    await user.click(filterButton("seeds.testRecommended"));
    expect(shown()).toEqual(["Nantaise"]);

    await user.clear(search());
    await user.type(search(), "rodelika");
    await waitFor(() => expect(screen.getByText("seeds.noMatchTitle")).toBeInTheDocument());
    expect(filterButton("seeds.testRecommended")).toHaveTextContent("0");
  });

  it("the empty result resets search and filter", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(filterButton("seeds.testRecommended"));
    await user.type(search(), "xyz");
    await user.click(await screen.findByRole("button", { name: "plants.resetSearch" }));
    expect(search()).toHaveValue("");
    expect(shown()).toHaveLength(3);
  });

  it.each([["Berner Rose", ""], ["Ochsenherz 2", "ochsen"]])("a copy saved as %s leaves the search at '%s'", async (variety, left) => {
    const user = userEvent.setup();
    renderPage();
    await user.type(search(), "ochsen");
    await waitFor(() => expect(shown()).toEqual(["Ochsenherz"]));
    await user.click(screen.getByRole("button", { name: "common.moreActions" }));
    await user.click(screen.getByRole("menuitem", { name: "common.copy" }));
    const dialog = screen.getByRole("dialog");
    const field = within(dialog).getByLabelText(/planner.variety/, { selector: "input" });
    await user.clear(field);
    await user.type(field, variety);
    await user.click(within(dialog).getByRole("button", { name: "common.save" }));
    expect(search()).toHaveValue(left);
    expect(screen.getByRole("button", { name: new RegExp(variety) })).toBeInTheDocument();
  });

  it("shows everything again when the last germination test is gone", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(filterButton("seeds.testRecommended"));
    expect(shown()).toEqual(["Nantaise"]);
    act(() => useStore.getState().deleteSeed("s2"));
    expect(shown()).toEqual(["Ochsenherz", "Rodelika"]);
  });

  it("a copy saved outside the filter clears it", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(filterButton("seeds.testRecommended"));
    expect(shown()).toEqual(["Nantaise"]);
    await user.click(screen.getByRole("button", { name: "common.moreActions" }));
    await user.click(screen.getByRole("menuitem", { name: "common.copy" }));
    const dialog = screen.getByRole("dialog");
    const year = within(dialog).getByLabelText(/seeds.year/, { selector: "input" });
    await user.clear(year);
    await user.type(year, String(YEAR));
    await user.click(within(dialog).getByRole("button", { name: "common.save" }));
    expect(filterButton("common.all")).toBeChecked();
    expect(screen.getAllByRole("button", { name: /Nantaise/ })).toHaveLength(2);
  });

  it("an edit that no longer fits the search clears it", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(search(), "ochsen");
    await waitFor(() => expect(shown()).toEqual(["Ochsenherz"]));
    await user.click(screen.getByRole("button", { name: /Ochsenherz/ }));
    const dialog = screen.getByRole("dialog");
    const field = within(dialog).getByLabelText(/planner.variety/, { selector: "input" });
    await user.clear(field);
    await user.type(field, "Berner Rose");
    await user.click(within(dialog).getByRole("button", { name: "common.save" }));
    expect(search()).toHaveValue("");
    expect(screen.getByRole("button", { name: /Berner Rose/ })).toBeInTheDocument();
  });

  it("does not bring the test filter back preselected once its last packet was gone", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(filterButton("seeds.testRecommended"));
    act(() => useStore.getState().deleteSeed("s2"));
    act(() => { useStore.getState().addSeed({ plantId: "carrot", variety: "Flakkee", yearAcquired: YEAR - 15, quantity: 1, unit: "packets", source: "shop" }); });
    expect(filterButton("common.all")).toBeChecked();
    expect(screen.getByRole("button", { name: /Flakkee/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ochsenherz/ })).toBeInTheDocument();
  });
});

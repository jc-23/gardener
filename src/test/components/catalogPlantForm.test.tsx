import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useStore } from "@/store";
import { PlantList } from "@/components/plants/PlantList";
import { ToastProvider } from "@/components/ui/Toast";
import { catalogPlant } from "@/lib/plantCatalog";
import type { Plant } from "@/types/plant";

const P = (id: string) => catalogPlant(id)!;
const ginger: Plant = { ...P("fennel"), id: "custom-ginger-1", displayName: "Ginger", spacingCm: 30, rowSpacingCm: 75 };

const dialog = () => screen.getByRole("dialog");
const field = (name: string) => within(dialog()).getByLabelText(new RegExp(`^${name.replaceAll(".", "\\.")}`), { selector: "input, select" }) as HTMLInputElement;
const save = () => within(dialog()).getByRole("button", { name: "common.save" });
const stored = () => useStore.getState().customPlants;

async function openEdit(id: string) {
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={[`/plants?plant=${id}`]}><ToastProvider><PlantList /></ToastProvider></MemoryRouter>);
  await user.click(screen.getByRole("button", { name: "common.edit" }));
  return user;
}
async function retype(user: ReturnType<typeof userEvent.setup>, name: string, text: string) {
  await user.clear(field(name));
  if (text) await user.type(field(name), text);
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  useStore.setState({ customPlants: [], gardens: [], harvests: [], seeds: [], locale: "en", unitSystem: "metric" });
});

describe("edit a catalog plant", () => {
  it.each(["metric", "imperial"] as const)("stores nothing when saved unchanged (%s)", async (unitSystem) => {
    useStore.setState({ unitSystem });
    const user = await openEdit("corn");
    await user.click(save());
    expect(stored()).toEqual([]);
  });

  it("keeps both ways of sowing and the translated name when only the spacing changes", async () => {
    const user = await openEdit("zucchini");
    await retype(user, "plants.form.spacing", "120");
    await user.click(save());
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toEqual({ ...P("zucchini"), spacingCm: 120 });
  });

  it("shows a plant that is only planted as such and can clear or set each date", async () => {
    const user = await openEdit("garlic");
    expect(field("plants.form.indoorsWhen").value).toBe("");
    expect(field("plants.details.sowOutdoors").value).toBe("");
    await user.selectOptions(field("plants.form.transplantWhen"), "");
    expect(save()).toBeDisabled();
    await user.selectOptions(field("plants.details.sowOutdoors"), "-3");
    await user.click(save());
    expect(stored()[0]).toMatchObject({ id: "garlic", sowIndoorsWeeks: null, sowOutdoorsWeeks: -3, transplantWeeks: null });
  });

  it("keeps an imported date outside the offered weeks", async () => {
    const imported = { ...P("garlic"), transplantWeeks: -30 };
    useStore.setState({ customPlants: [imported] });
    const user = await openEdit("garlic");
    expect(field("plants.form.transplantWhen").value).toBe("-30");
    await user.click(save());
    expect(stored()).toEqual([imported]);
  });

  it("stores nothing when the shown imperial spacing is retyped", async () => {
    useStore.setState({ unitSystem: "imperial" });
    const user = await openEdit("corn");
    const shown = field("plants.form.spacing").value;
    await retype(user, "plants.form.spacing", shown);
    await user.click(save());
    expect(stored()).toEqual([]);
  });

  it("keeps the harvest days of a plant that has a harvest window required", async () => {
    const user = await openEdit("corn");
    await retype(user, "plants.form.harvestMin", "");
    expect(save()).toBeDisabled();
    expect(within(dialog()).getByText(/common\.stillMissing/)).toBeInTheDocument();
  });

  it("explains that square beds use the square-foot spacing", async () => {
    await openEdit("lettuce");
    expect(within(dialog()).getByText("plants.form.squareSpacingHint")).toBeInTheDocument();
  });

  it("asks for a row spacing above zero", async () => {
    const user = await openEdit("corn");
    await retype(user, "plants.details.rowSpacing", "0");
    expect(within(dialog()).getByText("plants.form.rowSpacingError")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await retype(user, "plants.details.rowSpacing", "");
    expect(save()).toBeDisabled();
  });

  it("offers no harvest days for a bedding flower and no reset for an unedited plant", async () => {
    await openEdit("petunia");
    expect(within(dialog()).queryByLabelText(/harvestMin/)).toBeNull();
    expect(within(dialog()).queryByRole("button", { name: "plants.resetToCatalog" })).toBeNull();
  });

  it("resets to the catalog, and undo brings the edit back once", async () => {
    const mine = { ...P("corn"), displayName: "Popcorn", spacingCm: 25 };
    useStore.setState({ customPlants: [mine] });
    const user = await openEdit("corn");
    await user.click(within(dialog()).getByRole("button", { name: "plants.resetToCatalog" }));
    await user.click(await screen.findByRole("button", { name: "plants.resetAction" }));
    expect(stored()).toEqual([]);
    // Edited again before "Undo": still one entry for the id.
    useStore.getState().addCustomPlant({ ...P("corn"), spacingCm: 40 });
    await user.click(await screen.findByRole("button", { name: "common.undo" }));
    expect(stored()).toEqual([mine]);
  });
});

describe("plant detail", () => {
  it("marks an adjusted catalog plant, and only that", () => {
    useStore.setState({ customPlants: [{ ...P("corn"), spacingCm: 25 }] });
    const { unmount } = render(<MemoryRouter initialEntries={["/plants?plant=corn"]}><ToastProvider><PlantList /></ToastProvider></MemoryRouter>);
    expect(screen.getByText("plants.adjusted")).toBeInTheDocument();
    expect(screen.getByText("plants.adjustedHint")).toHaveClass("sr-only");
    unmount();
    render(<MemoryRouter initialEntries={["/plants?plant=beet"]}><ToastProvider><PlantList /></ToastProvider></MemoryRouter>);
    expect(screen.queryByText("plants.adjusted")).toBeNull();
  });
});

describe("plant list", () => {
  it("marks only the user's own plants as custom", () => {
    useStore.setState({ customPlants: [{ ...P("corn"), spacingCm: 25 }, ginger] });
    render(<MemoryRouter><ToastProvider><PlantList /></ToastProvider></MemoryRouter>);
    expect(screen.getAllByText("plants.custom")).toHaveLength(1);
  });
});

describe("row spacing of a custom plant", () => {
  it("keeps its own value and follows the plant spacing once cleared", async () => {
    useStore.setState({ customPlants: [ginger] });
    const user = await openEdit(ginger.id);
    expect(field("plants.details.rowSpacing").value).toBe("75");
    await retype(user, "plants.form.spacing", "20");
    await user.click(save());
    expect(stored()[0]).toMatchObject({ spacingCm: 20, rowSpacingCm: 75 });
    await user.click(screen.getByRole("button", { name: "common.edit" }));
    await retype(user, "plants.details.rowSpacing", "");
    await user.click(save());
    expect(stored()[0]).toMatchObject({ spacingCm: 20, rowSpacingCm: 30 });
  });
});

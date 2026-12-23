import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { PlantDetail } from "@/components/plants/PlantDetail";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import { usePlant } from "@/hooks/usePlants";
import type { Plant } from "@/types/plant";
import plantsData from "@/data/plants.json";

const catalogPlant = (id: string) => (plantsData as Plant[]).find((p) => p.id === id)!;

const own: Plant = {
  id: "custom-t", displayName: "Tagetes", category: "flower", icon: "🌱",
  sowIndoorsWeeks: -6, sowOutdoorsWeeks: null, transplantWeeks: 2,
  harvestDaysMin: 60, harvestDaysMax: 90, spacingCm: 25, rowSpacingCm: 35,
  sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [], color: "#6b7280",
};

/** Renders the detail view of the plant as the app sees it (override from the store). */
function Detail({ id }: { id: string }) {
  const plant = usePlant(id)!;
  return <PlantDetail plant={plant} onBack={() => {}} onSelectPlant={() => {}} />;
}
function renderDetail(id: string) {
  render(<MemoryRouter><ToastProvider><Detail id={id} /></ToastProvider></MemoryRouter>);
}
const editButton = (section: string) => screen.getByRole("button", { name: `plants.edit.editSection:${section}` });
const save = () => screen.getByRole("button", { name: "common.save" });
const stored = (id: string) => useStore.getState().customPlants.find((p) => p.id === id);

vi.mock("react-i18next", async (orig) => {
  const actual = await orig<typeof import("react-i18next")>();
  // Keys as text, plus the section of "editSection" so each ✎ has its own name.
  // A custom plant has no catalogue text: i18next would return the default value.
  const t = (key: string, opts?: { section?: string; name?: string; defaultValue?: string }) =>
    opts?.section ? `${key}:${opts.section}` : opts?.name ? `${key}:${opts.name}` : key.startsWith("plants.catalog.custom-") ? (opts?.defaultValue ?? key) : key;
  return { ...actual, useTranslation: () => ({ t, i18n: { language: "de", resolvedLanguage: "de" } }) };
});

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); });
  useStore.setState({ customPlants: [], gardens: [], harvests: [], seeds: [], advancedFeatures: true });
});

describe("PlantDetail editing: visibility", () => {
  it("no edit buttons without advanced features", () => {
    useStore.setState({ advancedFeatures: false, customPlants: [own] });
    renderDetail("custom-t");
    expect(screen.queryAllByRole("button", { name: /plants.edit.editSection/ })).toEqual([]);
    expect(screen.queryByText("plants.edit.addDescription")).toBeNull();
  });
});

describe("PlantDetail editing: description", () => {
  it("edits the garlic description", async () => {
    const user = userEvent.setup();
    renderDetail("garlic");
    await user.click(editButton("plants.edit.description"));
    const field = screen.getByLabelText("plants.edit.description");
    expect(field).toHaveValue("plants.catalog.garlic.description");
    await user.clear(field);
    await user.type(field, "Im März stecken");
    await user.click(save());
    expect(stored("garlic")?.description).toBe("Im März stecken");
    expect(screen.getByText("Im März stecken")).toBeInTheDocument();
  });

  it("catalogue values restores the catalogue text", async () => {
    const user = userEvent.setup();
    renderDetail("garlic");
    await user.click(editButton("plants.edit.description"));
    const field = screen.getByLabelText("plants.edit.description");
    await user.clear(field);
    await user.type(field, "x");
    await user.click(screen.getByRole("button", { name: "plants.edit.catalogValues" }));
    expect(field).toHaveValue("plants.catalog.garlic.description");
  });

  it("an own plant without description offers to add one, without catalogue values", async () => {
    const user = userEvent.setup();
    useStore.setState({ customPlants: [own] });
    renderDetail("custom-t");
    await user.click(screen.getByRole("button", { name: "plants.edit.addDescription" }));
    expect(screen.queryByRole("button", { name: "plants.edit.catalogValues" })).toBeNull();
    await user.type(screen.getByLabelText("plants.edit.description"), "Gegen Nematoden");
    await user.click(save());
    expect(stored("custom-t")?.description).toBe("Gegen Nematoden");
  });

  it("over 2000 characters blocks saving", async () => {
    const user = userEvent.setup();
    useStore.setState({ customPlants: [{ ...own, description: "a".repeat(2001) }] });
    renderDetail("custom-t");
    await user.click(editButton("plants.edit.description"));
    expect(screen.getByText("plants.edit.descriptionTooLong")).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });
});

describe("PlantDetail editing: neighbours", () => {
  // usePlantName falls back to the id when the key is not translated (as in these tests).
  const name = (id: string) => id;
  const openPartners = async (user: ReturnType<typeof userEvent.setup>) => {
    renderDetail("garlic");
    await user.click(editButton("plants.edit.partners"));
    return screen.getByRole("dialog");
  };

  it("shows a pair named only by the other plant as locked", async () => {
    const user = userEvent.setup();
    const dialog = await openPartners(user);
    expect(within(dialog).getByText(`plants.edit.fromOther:${name("asparagus")}`)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: `plants.edit.removePartner:${name("asparagus")}` })).toBeNull();
    expect(within(dialog).getByRole("button", { name: `plants.edit.removePartner:${name("tomato")}` })).toBeInTheDocument();
  });

  it("adds a bad neighbour by search and saves only own entries", async () => {
    const user = userEvent.setup();
    const dialog = await openPartners(user);
    await user.type(within(dialog).getByLabelText("plants.edit.addBad"), "lambs");
    await user.click(within(dialog).getByRole("button", { name: name("lambs_lettuce") }));
    await user.click(save());
    const saved = stored("garlic")!;
    expect(saved.antagonists).toContain("lambs_lettuce");
    expect(saved.antagonists).not.toContain("asparagus");
    expect(saved.companions).not.toContain("potato");
  });

  it("removes an own entry", async () => {
    const user = userEvent.setup();
    const dialog = await openPartners(user);
    await user.click(within(dialog).getByRole("button", { name: `plants.edit.removePartner:${name("tomato")}` }));
    await user.click(save());
    expect(stored("garlic")!.companions).not.toContain("tomato");
  });

  it("offers a plant from the other side only as blocked", async () => {
    const user = userEvent.setup();
    const dialog = await openPartners(user);
    await user.type(within(dialog).getByLabelText("plants.edit.addGood"), "asparagus");
    expect(within(dialog).getByRole("button", { name: new RegExp(name("asparagus")) })).toBeDisabled();
  });
});

describe("PlantDetail editing: yield and nutrition", () => {
  it("stores a yield with a decimal comma and leaves nutrition alone", async () => {
    const user = userEvent.setup();
    renderDetail("garlic");
    await user.click(editButton("plants.edit.yield"));
    const field = screen.getByLabelText(/plants.edit.yieldKg/);
    await user.clear(field);
    await user.type(field, "1,2");
    await user.click(save());
    const saved = stored("garlic")!;
    expect(saved.expectedYieldKgPerM2).toBe(1.2);
    expect(Object.keys(saved)).toContain("caloriesPer100g");
  });

  it("a catalogue yield of 0 (borage) does not block saving the other values", async () => {
    const user = userEvent.setup();
    renderDetail("borage");
    await user.click(editButton("plants.edit.yield"));
    expect(screen.getByLabelText(/plants.edit.yieldKg/)).toHaveValue("0");
    const kcal = screen.getByLabelText(/plants.edit.kcal/);
    await user.clear(kcal);
    await user.type(kcal, "25");
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(stored("borage")).toMatchObject({ expectedYieldKgPerM2: 0, caloriesPer100g: 25 });
  });

  it("an emptied field means no value", async () => {
    const user = userEvent.setup();
    renderDetail("garlic");
    await user.click(editButton("plants.edit.yield"));
    await user.clear(screen.getByLabelText(/plants.edit.kcal/));
    await user.click(save());
    expect(stored("garlic")!.caloriesPer100g).toBeUndefined();
  });

  it("an imported value out of range opens with an error and catalogue values help", async () => {
    const user = userEvent.setup();
    const garlicOverride = { ...catalogPlant("garlic"), expectedYieldKgPerM2: 80 };
    useStore.setState({ customPlants: [garlicOverride] });
    renderDetail("garlic");
    await user.click(editButton("plants.edit.yield"));
    expect(screen.getByLabelText(/plants.edit.yieldKg/)).toHaveValue("80");
    expect(save()).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "plants.edit.catalogValues" }));
    expect(save()).toBeEnabled();
  });
});

describe("PlantDetail editing: storage and seed saving", () => {
  it("ticks a preservation method", async () => {
    const user = userEvent.setup();
    renderDetail("garlic");
    await user.click(editButton("plants.edit.storage"));
    await user.click(screen.getByLabelText("preservation.methods.fermenting"));
    await user.click(save());
    expect(stored("garlic")!.preservationMethods).toContain("fermenting");
  });

  it("no seed saving keeps the viability shown before", async () => {
    const user = userEvent.setup();
    renderDetail("onion");
    await user.click(editButton("plants.edit.storage"));
    await user.selectOptions(screen.getByLabelText("plants.edit.seedDifficulty"), "");
    await user.click(save());
    const saved = stored("onion")!;
    expect(saved.seedSaving).toBeUndefined();
    expect(saved.seedViabilityYears).toBe(catalogPlant("onion").seedSaving!.seedViabilityYears);
  });

  it("keeps an own viability when seed saving goes", async () => {
    const user = userEvent.setup();
    useStore.setState({ customPlants: [{ ...catalogPlant("onion"), seedViabilityYears: 4 }] });
    renderDetail("onion");
    await user.click(editButton("plants.edit.storage"));
    await user.selectOptions(screen.getByLabelText("plants.edit.seedDifficulty"), "");
    await user.click(save());
    expect(stored("onion")!.seedViabilityYears).toBe(4);
  });

  it("isolation distance only with a difficulty, and within range", async () => {
    const user = userEvent.setup();
    renderDetail("onion");
    await user.click(editButton("plants.edit.storage"));
    const field = screen.getByLabelText(/plants.edit.isolationM/);
    await user.clear(field);
    await user.type(field, "1500");
    expect(save()).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("plants.edit.seedDifficulty"), "");
    expect(screen.queryByLabelText(/plants.edit.isolationM/)).toBeNull();
    expect(save()).toBeEnabled();
  });

  it("an own plant without storage info shows the card only in advanced mode", () => {
    useStore.setState({ customPlants: [own] });
    renderDetail("custom-t");
    expect(screen.getByText("plants.edit.noStorageInfo")).toBeInTheDocument();
  });
});

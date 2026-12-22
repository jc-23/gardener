import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { CustomPlantForm } from "@/components/plants/CustomPlantForm";
import { PlantList } from "@/components/plants/PlantList";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Plant } from "@/types/plant";
import plantsData from "@/data/plants.json";
import { familyOf } from "@/data/plantFamilies";

// A custom plant whose row spacing is not spacing + 10 (the rhubarb case).
const rhubarb: Plant = {
  id: "custom-r", displayName: "Rhabarber", category: "vegetable", icon: "🌱",
  sowIndoorsWeeks: null, sowOutdoorsWeeks: 0, transplantWeeks: null,
  harvestDaysMin: 60, harvestDaysMax: 90, spacingCm: 120, rowSpacingCm: 150,
  sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [], color: "#6b7280",
};

function renderForm(props: Partial<Parameters<typeof CustomPlantForm>[0]> = {}) {
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  render(
    <ToastProvider>
      <CustomPlantForm open onClose={onClose} onDeleted={onDeleted} {...props} />
    </ToastProvider>,
  );
  return { onClose, onDeleted };
}

const spacing = () => screen.getByLabelText("plants.form.spacingCm");
const rowSpacing = () => screen.getByLabelText("plants.form.rowSpacingCm");

// The Modal renders through <dialog>, which jsdom knows but does not implement.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  useStore.setState({ customPlants: [] });
});

describe("CustomPlantForm row spacing", () => {
  it("follows the plant spacing plus 10 cm by default", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(spacing(), "30");
    expect(rowSpacing()).toHaveValue("40");
  });

  it("keeps a row spacing set by hand until reset to the default", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(spacing(), "30");
    await user.clear(rowSpacing());
    await user.type(rowSpacing(), "60");
    await user.clear(spacing());
    await user.type(spacing(), "35");
    expect(rowSpacing()).toHaveValue("60");
    await user.click(screen.getByRole("button", { name: "plants.form.rowSpacingDefaultAria" }));
    expect(rowSpacing()).toHaveValue("45");
  });

  it("keeps a stored non-default row spacing when saving unchanged", async () => {
    const user = userEvent.setup();
    useStore.setState({ customPlants: [rhubarb] });
    renderForm({ plant: rhubarb });
    expect(rowSpacing()).toHaveValue("150");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    expect(useStore.getState().customPlants[0].rowSpacingCm).toBe(150);
  });
});

describe("CustomPlantForm harvest hint", () => {
  it("counts from sowing for direct sowing and from planting out when raised indoors", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("radio", { name: "plants.form.sowDirect" }));
    expect(screen.getByText("plants.form.daysAfterSowing")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "plants.form.sowIndoors" }));
    expect(screen.getByText("plants.form.daysAfterTransplant")).toBeInTheDocument();
    expect(screen.queryByText("plants.form.daysAfterSowing")).toBeNull();
  });
});

const catalog = plantsData as unknown as Plant[];
const corn = catalog.find((p) => p.id === "corn")!;
const kale = catalog.find((p) => p.id === "kale")!;

describe("CustomPlantForm for catalogue plants", () => {
  it("saves only the edited values as an override with the catalogue id", async () => {
    const user = userEvent.setup();
    renderForm({ plant: corn });
    // Test i18n returns keys, so the translated name falls back to the id.
    expect(screen.getByLabelText("plants.customName")).toHaveValue("corn");
    expect(rowSpacing()).toHaveValue("75");
    await user.clear(spacing());
    await user.type(spacing(), "20");
    expect(rowSpacing()).toHaveValue("75");
    await user.clear(rowSpacing());
    await user.type(rowSpacing(), "40");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    const saved = useStore.getState().customPlants;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ id: "corn", spacingCm: 20, rowSpacingCm: 40, family: "poaceae" });
    expect(saved[0].displayName).toBeUndefined();
    expect(saved[0].companions).toEqual(corn.companions);
    expect([saved[0].sowIndoorsWeeks, saved[0].sowOutdoorsWeeks, saved[0].transplantWeeks])
      .toEqual([corn.sowIndoorsWeeks, corn.sowOutdoorsWeeks, corn.transplantWeeks]);
  });

  it("keeps every catalogue value, including both sowing modes, when saved unchanged", async () => {
    const user = userEvent.setup();
    renderForm({ plant: kale });
    await user.click(screen.getByRole("button", { name: "common.save" }));
    expect(useStore.getState().customPlants).toEqual([{ ...kale, family: familyOf("kale") }]);
  });

  it("stores a changed name as displayName", async () => {
    const user = userEvent.setup();
    renderForm({ plant: corn });
    await user.clear(screen.getByLabelText("plants.customName"));
    await user.type(screen.getByLabelText("plants.customName"), "Popcornmais Cinema");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    expect(useStore.getState().customPlants[0].displayName).toBe("Popcornmais Cinema");
  });

  it("has no symbol choice, since catalogue plants always show their own picture", () => {
    renderForm({ plant: corn });
    expect(screen.queryByRole("radiogroup", { name: /plants.customIcon/ })).toBeNull();
  });

  it("keeps the symbol choice for custom plants", () => {
    renderForm({ plant: rhubarb });
    expect(screen.getByRole("radiogroup", { name: /plants.customIcon/ })).toBeInTheDocument();
  });

  it("offers neither delete nor reset for an unedited catalogue plant", () => {
    renderForm({ plant: corn });
    expect(screen.queryByRole("button", { name: "common.delete" })).toBeNull();
    expect(screen.queryByRole("button", { name: "plants.resetCatalog" })).toBeNull();
  });

  it("resets an edited catalogue plant without leaving the detail view", async () => {
    const user = userEvent.setup();
    const edited = { ...corn, spacingCm: 20, rowSpacingCm: 40 };
    useStore.setState({ customPlants: [edited] });
    const { onDeleted } = renderForm({ plant: edited });
    expect(screen.queryByRole("button", { name: "common.delete" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "plants.resetCatalog" }));
    const buttons = await screen.findAllByRole("button", { name: "plants.resetCatalog" });
    await user.click(buttons[buttons.length - 1]);
    await vi.waitFor(() => expect(useStore.getState().customPlants).toEqual([]));
    expect(onDeleted).not.toHaveBeenCalled();
  });
});

describe("PlantList with an edited catalogue plant", () => {
  it("shows it once and without the custom badge", async () => {
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    useStore.setState({ customPlants: [{ ...corn, spacingCm: 20, rowSpacingCm: 40 }, rhubarb] });
    render(<MemoryRouter><ToastProvider><PlantList /></ToastProvider></MemoryRouter>);
    const cornCards = await screen.findAllByRole("button", { name: /plants\.catalog\.corn\.name|^corn(?!flower)/ });
    expect(cornCards).toHaveLength(1);
    expect(cornCards[0]).not.toHaveTextContent("plants.custom");
    expect(screen.getByRole("button", { name: /Rhabarber/ })).toHaveTextContent("plants.custom");
  });

  it("undo after a reset does not duplicate an override saved in the meantime", async () => {
    const user = userEvent.setup();
    const edited = { ...corn, spacingCm: 20, rowSpacingCm: 40 };
    useStore.setState({ customPlants: [edited] });
    renderForm({ plant: edited });
    await user.click(screen.getByRole("button", { name: "plants.resetCatalog" }));
    const buttons = await screen.findAllByRole("button", { name: "plants.resetCatalog" });
    await user.click(buttons[buttons.length - 1]);
    await vi.waitFor(() => expect(useStore.getState().customPlants).toEqual([]));
    // Edited again before the toast is gone.
    useStore.setState({ customPlants: [{ ...corn, spacingCm: 25, displayName: "Zwischendurch" }] });
    await user.click(await screen.findByRole("button", { name: "common.undo" }));
    expect(useStore.getState().customPlants).toEqual([edited]);
  });
});

describe("CustomPlantForm editing an own plant's sowing", () => {
  const weeks = (p: Plant) => [p.sowIndoorsWeeks, p.sowOutdoorsWeeks, p.transplantWeeks];
  const save = async (plant: Plant) => {
    useStore.setState({ customPlants: [plant] });
    renderForm({ plant });
    await userEvent.type(screen.getByLabelText("plants.customName"), " neu");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    return useStore.getState().customPlants[0];
  };
  const own: Plant = { ...rhubarb, family: "other" };

  it("a changed name leaves the sowing dates alone, which the form shows only in part", async () => {
    const both = await save({ ...own, sowIndoorsWeeks: -4, sowOutdoorsWeeks: 1, transplantWeeks: 2 });
    expect(both.displayName).toBe("Rhabarber neu");
    expect(weeks(both)).toEqual([-4, 1, 2]);
  });

  it("a plant that is only planted gets no sowing", async () => {
    expect(weeks(await save({ ...own, sowOutdoorsWeeks: null, transplantWeeks: 3 }))).toEqual([null, null, 3]);
  });

  it("an old plant without any timing gets the one the form shows", async () => {
    const { sowIndoorsWeeks: _i, sowOutdoorsWeeks: _o, transplantWeeks: _t, ...old } = own;
    expect(weeks(await save(old as Plant))).toEqual([null, 0, null]);
  });
});

describe("CustomPlantForm copy", () => {
  const zucchini = (plantsData as Plant[]).find((p) => p.id === "zucchini")!;
  const name = () => screen.getByLabelText("plants.customName");

  it("opens as a new plant filled with the template's values", () => {
    renderForm({ template: zucchini });
    expect(screen.getByRole("heading", { name: "plants.copyPlant" })).toBeInTheDocument();
    expect(name()).not.toHaveValue("");
    expect(spacing()).toHaveValue("80");
    expect(rowSpacing()).toHaveValue("100");
    expect(screen.getByRole("button", { name: "common.save" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "common.delete" })).toBeNull();
    expect(screen.queryByRole("button", { name: "plants.resetCatalog" })).toBeNull();
  });

  it("shows the template's picture as the chosen symbol, named after the plant", () => {
    renderForm({ template: zucchini });
    expect(screen.getByRole("radio", { name: "zucchini" })).toHaveAttribute("aria-checked", "true");
  });

  it("saves a new plant with its own id and leaves the catalogue plant alone", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    renderForm({ template: zucchini, onCreated });
    await user.clear(name());
    await user.type(name(), "Zapallito");
    await user.clear(spacing());
    await user.type(spacing(), "60");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    const saved = useStore.getState().customPlants;
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toMatch(/^custom-zapallito-/);
    expect(saved[0]).toMatchObject({ displayName: "Zapallito", spacingCm: 60, icon: "zucchini", companions: expect.arrayContaining(zucchini.companions), family: familyOf("zucchini") });
    expect(saved.some((p) => p.id === "zucchini")).toBe(false);
    expect(onCreated).toHaveBeenCalledWith(saved[0].id);
  });

  it("takes over neighbours that only the other plant names", async () => {
    // The potato names garlic, garlic does not name the potato.
    renderForm({ template: (plantsData as Plant[]).find((p) => p.id === "garlic")! });
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    const [saved] = useStore.getState().customPlants;
    expect(saved.companions).toContain("potato");
    expect(saved.antagonists).toContain("asparagus");
  });

  it("selects the copy's name on the first focus only", async () => {
    renderForm({ template: zucchini });
    const name = screen.getByLabelText("plants.customName") as HTMLInputElement;
    name.blur();
    name.focus();
    expect(name.selectionStart).toBe(0);
    expect(name.selectionEnd).toBe(name.value.length);
    name.setSelectionRange(2, 2);
    name.blur();
    name.focus();
    expect(name.selectionStart).toBe(2);
    expect(name.selectionEnd).toBe(2);
  });

  it("keeps every sowing value of the template while the sowing is untouched", async () => {
    const user = userEvent.setup();
    renderForm({ template: zucchini });
    await user.click(screen.getByRole("button", { name: "common.save" }));
    expect(useStore.getState().customPlants[0]).toMatchObject({ sowIndoorsWeeks: -4, sowOutdoorsWeeks: 2, transplantWeeks: 2 });
  });

  it("invents no sowing for a template that is only planted", async () => {
    const user = userEvent.setup();
    const strawberry = (plantsData as Plant[]).find((p) => p.id === "strawberry")!;
    renderForm({ template: strawberry });
    await user.click(screen.getByRole("button", { name: "common.save" }));
    expect(useStore.getState().customPlants[0]).toMatchObject({
      sowIndoorsWeeks: strawberry.sowIndoorsWeeks, sowOutdoorsWeeks: strawberry.sowOutdoorsWeeks, transplantWeeks: strawberry.transplantWeeks,
    });
  });

  it("stores the name even when the proposed copy name is kept", async () => {
    const user = userEvent.setup();
    renderForm({ template: zucchini });
    await user.click(screen.getByRole("button", { name: "common.save" }));
    expect(useStore.getState().customPlants[0].displayName).toBe("plants.copyName");
  });

  it("creates nothing when cancelled", async () => {
    const user = userEvent.setup();
    renderForm({ template: zucchini });
    await user.click(screen.getByRole("button", { name: "common.cancel" }));
    expect(useStore.getState().customPlants).toEqual([]);
  });

  it("copies a custom plant under the same name and keeps the original", async () => {
    const user = userEvent.setup();
    useStore.setState({ customPlants: [rhubarb] });
    renderForm({ template: rhubarb });
    await user.clear(name());
    await user.type(name(), "Rhabarber");
    // The template has no family: the copy asks for one instead of silently taking "Sonstige".
    expect(screen.getByLabelText("plants.form.family")).toHaveValue("");
    expect(screen.getByRole("button", { name: "common.save" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("plants.form.family"), "other");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    const saved = useStore.getState().customPlants;
    expect(saved).toHaveLength(2);
    expect(saved[0]).toEqual(rhubarb);
    expect(saved[1].id).not.toBe(rhubarb.id);
    expect(saved[1]).toMatchObject({ displayName: "Rhabarber", rowSpacingCm: 150, family: "other" });
  });
});

describe("PlantList copy", () => {
  it("copies an edited catalogue plant with its edits and then shows the copy", async () => {
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    const user = userEvent.setup();
    const zucchini = (plantsData as Plant[]).find((p) => p.id === "zucchini")!;
    const edited = { ...zucchini, spacingCm: 70 };
    useStore.setState({ customPlants: [edited] });
    render(<MemoryRouter initialEntries={["/plants?plant=zucchini"]}><ToastProvider><PlantList /></ToastProvider></MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: "plants.copy" }));
    await user.clear(screen.getByLabelText("plants.customName"));
    await user.type(screen.getByLabelText("plants.customName"), "Zapallito");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    const saved = useStore.getState().customPlants;
    expect(saved).toHaveLength(2);
    expect(saved[0]).toEqual(edited);
    expect(saved[1]).toMatchObject({ displayName: "Zapallito", spacingCm: 70 });
    expect(await screen.findByRole("heading", { level: 1, name: "Zapallito" })).toBeInTheDocument();
  });
});

describe("CustomPlantForm depths and seed viability", () => {
  const onion = (plantsData as Plant[]).find((p) => p.id === "onion")!;
  const sowDepth = () => screen.getByLabelText(/plants.form.sowDepthCm/);
  const plantDepth = () => screen.getByLabelText(/plants.form.plantDepthCm/);
  const viability = () => screen.getByLabelText(/plants.form.viabilityYears/);
  const save = () => screen.getByRole("button", { name: "common.save" });

  it("stores typed values of a custom plant, with a decimal comma", async () => {
    const user = userEvent.setup();
    // Family is required: a rhubarb with one, so only the new fields decide.
    const withFamily: Plant = { ...rhubarb, family: "other" };
    useStore.setState({ customPlants: [withFamily] });
    renderForm({ plant: withFamily });
    await user.type(sowDepth(), "1,5");
    await user.type(plantDepth(), "5");
    await user.type(viability(), "4");
    await user.click(save());
    expect(useStore.getState().customPlants[0]).toMatchObject({ sowDepthCm: 1.5, plantDepthCm: 5, seedViabilityYears: 4 });
  });

  it("shows an error and blocks saving for invalid input", async () => {
    const user = userEvent.setup();
    renderForm({ plant: rhubarb });
    await user.type(sowDepth(), "abc");
    await user.type(viability(), "20");
    expect(screen.getByText("plants.form.depthError")).toBeInTheDocument();
    expect(screen.getByText("plants.form.viabilityError")).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("shows the catalogue values of a catalogue plant and stores nothing new when they stay", async () => {
    const user = userEvent.setup();
    // An edit saved before the depths existed; the form gets it with the catalogue depths filled in (usePlant).
    const { sowDepthCm: _s, plantDepthCm: _p, ...oldOverride } = { ...onion, spacingCm: 15 };
    useStore.setState({ customPlants: [oldOverride as Plant] });
    renderForm({ plant: { ...(oldOverride as Plant), sowDepthCm: 1, plantDepthCm: 2 } });
    expect(sowDepth()).toHaveValue("1");
    expect(plantDepth()).toHaveValue("2");
    expect(viability()).toHaveValue("");
    expect(viability()).toHaveAttribute("placeholder", String(onion.seedSaving?.seedViabilityYears ?? 3));
    await user.clear(spacing());
    await user.type(spacing(), "12");
    await user.click(save());
    const saved = useStore.getState().customPlants[0];
    expect(saved.spacingCm).toBe(12);
    // Unchanged: still taken from the catalogue when read, not copied into the edit.
    expect(saved.sowDepthCm).toBeUndefined();
    expect(saved.plantDepthCm).toBeUndefined();
    expect(saved.seedViabilityYears).toBeUndefined();
  });

  it("clearing an own viability stores null, so the catalogue value counts again", async () => {
    const user = userEvent.setup();
    const own = { ...onion, seedViabilityYears: 6 };
    useStore.setState({ customPlants: [own] });
    renderForm({ plant: own });
    expect(viability()).toHaveValue("6");
    await user.clear(viability());
    await user.click(save());
    expect(useStore.getState().customPlants[0].seedViabilityYears).toBeNull();
  });

  it("the viability placeholder is the value the plant itself carries (e.g. a copy of a catalogue plant)", () => {
    const copied: Plant = { ...rhubarb, seedSaving: { difficulty: "easy", seedViabilityYears: 6 } };
    renderForm({ plant: copied });
    expect(viability()).toHaveAttribute("placeholder", "6");
  });

  it("ignores an out-of-range imported viability instead of blocking save", async () => {
    const odd: Plant = { ...rhubarb, family: "other", seedViabilityYears: 20, sowDepthCm: 99 };
    useStore.setState({ customPlants: [odd] });
    renderForm({ plant: odd });
    expect(viability()).toHaveValue("");
    expect(sowDepth()).toHaveValue("");
    expect(save()).toBeEnabled();
  });

  it("keeps a cleared catalogue depth as null", async () => {
    const user = userEvent.setup();
    renderForm({ plant: onion });
    await user.clear(sowDepth());
    await user.click(save());
    expect(useStore.getState().customPlants[0].sowDepthCm).toBeNull();
  });

});

describe("CustomPlantForm propagation", () => {
  const catalogue = (id: string) => (plantsData as Plant[]).find((p) => p.id === id)!;
  const kind = () => screen.getByLabelText("plants.form.propagation");
  const viability = () => screen.queryByLabelText(/plants.form.viabilityYears/);
  const save = () => screen.getByRole("button", { name: "common.save" });

  it("a new custom plant starts as seed", () => {
    renderForm();
    expect(kind()).toHaveValue("seed");
  });

  it("stores the chosen kind of a custom plant and hides the viability field for planting stock", async () => {
    const user = userEvent.setup();
    const own: Plant = { ...rhubarb, family: "other" };
    useStore.setState({ customPlants: [own] });
    renderForm({ plant: own });
    expect(viability()).not.toBeNull();
    await user.selectOptions(kind(), "tubers");
    expect(viability()).toBeNull();
    await user.click(save());
    expect(useStore.getState().customPlants[0].propagation).toBe("tubers");
  });

  it("an invalid viability does not block saving once planting stock is chosen", async () => {
    const user = userEvent.setup();
    const own: Plant = { ...rhubarb, family: "other", seedViabilityYears: 4 };
    useStore.setState({ customPlants: [own] });
    renderForm({ plant: own });
    await user.clear(viability()!);
    await user.type(viability()!, "20");
    await user.selectOptions(kind(), "other");
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(useStore.getState().customPlants[0]).toMatchObject({ propagation: "other", seedViabilityYears: 4 });
  });

  it("a catalogue plant shows its built-in kind and stores nothing when unchanged", async () => {
    const user = userEvent.setup();
    renderForm({ plant: catalogue("potato") });
    expect(kind()).toHaveValue("tubers");
    await user.clear(spacing());
    await user.type(spacing(), "35");
    await user.click(save());
    const saved = useStore.getState().customPlants[0];
    expect(saved.spacingCm).toBe(35);
    expect(saved.propagation).toBeUndefined();
  });

  it("a catalogue plant switched to seed stores it", async () => {
    const user = userEvent.setup();
    renderForm({ plant: catalogue("garlic") });
    expect(kind()).toHaveValue("cloves");
    await user.selectOptions(kind(), "seed");
    await user.click(save());
    expect(useStore.getState().customPlants[0].propagation).toBe("seed");
  });

  it("an unknown stored kind starts as the built-in value", () => {
    const odd: Plant = { ...rhubarb, family: "other", propagation: "bulbs" as never };
    useStore.setState({ customPlants: [odd] });
    renderForm({ plant: odd });
    expect(kind()).toHaveValue("seed");
    expect(save()).toBeEnabled();
  });
});

describe("CustomPlantForm standing time (Standzeit)", () => {
  const byId = (id: string) => (plantsData as Plant[]).find((p) => p.id === id)!;
  const standing = () => screen.getByLabelText("plants.form.standing");
  const firstHarvest = () => screen.queryByLabelText("plants.form.firstHarvestYear");
  const save = () => screen.getByRole("button", { name: "common.save" });
  // The family is required.
  const own: Plant = { ...rhubarb, family: "other" };

  it("a custom plant becomes a permanent crop first harvested in its second standing year", async () => {
    const user = userEvent.setup();
    useStore.setState({ customPlants: [own] });
    renderForm({ plant: own });
    expect(standing()).toHaveValue("1");
    expect(firstHarvest()).toBeNull();
    await user.selectOptions(standing(), "permanent");
    await user.clear(firstHarvest()!);
    await user.type(firstHarvest()!, "2");
    await user.click(save());
    expect(useStore.getState().customPlants[0]).toMatchObject({ standingYears: "permanent", firstHarvestYear: 2 });
  });

  it("three years are stored as a number, with the first harvest year", async () => {
    const user = userEvent.setup();
    useStore.setState({ customPlants: [own] });
    renderForm({ plant: own });
    await user.selectOptions(standing(), "3");
    await user.click(save());
    expect(useStore.getState().customPlants[0]).toMatchObject({ standingYears: 3, firstHarvestYear: 1 });
  });

  it("shows the catalogue values and stores nothing when a catalogue plant is saved unchanged", async () => {
    const user = userEvent.setup();
    renderForm({ plant: byId("strawberry") });
    expect(standing()).toHaveValue("3");
    expect(firstHarvest()).toHaveValue("2");
    await user.click(save());
    expect(useStore.getState().customPlants).toEqual([{ ...byId("strawberry"), family: familyOf("strawberry") }]);
  });

  it("the first harvest never lies after the standing time", async () => {
    const user = userEvent.setup();
    useStore.setState({ customPlants: [own] });
    renderForm({ plant: own });
    await user.selectOptions(standing(), "2");
    await user.clear(firstHarvest()!);
    await user.type(firstHarvest()!, "5");
    await user.click(save());
    expect(useStore.getState().customPlants[0]).toMatchObject({ standingYears: 2, firstHarvestYear: 2 });
  });

  it("a changed standing time of a catalogue plant is stored", async () => {
    const user = userEvent.setup();
    renderForm({ plant: byId("palm_kale") });
    await user.selectOptions(standing(), "1");
    await user.click(save());
    expect(useStore.getState().customPlants[0]).toMatchObject({ id: "palm_kale", standingYears: 1 });
  });
});

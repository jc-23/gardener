import { describe, expect, it } from "vitest";
import { DEFAULT_SOWING, applyEdits, defaultRowSpacing, isCustomRowSpacing, sowingDraftOf, sowingFields, type PlantFormValues } from "@/lib/customPlant";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { familyOf } from "@/data/plantFamilies";

describe("custom plant sowing", () => {
  it("maps direct sowing to sowOutdoorsWeeks only", () => {
    expect(sowingFields({ ...DEFAULT_SOWING, mode: "direct", sowWeeks: -2 })).toEqual({ sowIndoorsWeeks: null, sowOutdoorsWeeks: -2, transplantWeeks: null });
  });

  it("maps indoor raising to sowIndoorsWeeks and transplantWeeks", () => {
    expect(sowingFields({ ...DEFAULT_SOWING, mode: "indoors", indoorsWeeks: -8, transplantWeeks: 1 })).toEqual({ sowIndoorsWeeks: -8, sowOutdoorsWeeks: null, transplantWeeks: 1 });
  });

  it("round-trips through the stored fields", () => {
    const s = { ...DEFAULT_SOWING, mode: "indoors" as const, indoorsWeeks: -4, transplantWeeks: 3 };
    expect(sowingDraftOf(sowingFields(s))).toEqual(s);
    expect(sowingDraftOf({ sowIndoorsWeeks: null, sowOutdoorsWeeks: 0, transplantWeeks: null }).mode).toBe("direct");
  });
});

describe("familyOf", () => {
  it("uses the plant's own family first, then the catalogue, then other", () => {
    expect(familyOf("tomato")).toBe("solanaceae");
    expect(familyOf("corn", { family: "solanaceae" })).toBe("solanaceae");
    expect(familyOf("corn")).toBe("poaceae");
    expect(familyOf("custom-ingwer-1", { family: "lamiaceae" })).toBe("lamiaceae");
    expect(familyOf("custom-x-1")).toBe("other");
  });
});

describe("sowingDraftOf with both sowing modes", () => {
  it("keeps the catalogue's direct-sowing week behind the indoor mode", () => {
    const kale = (plantsData as unknown as Plant[]).find((p) => p.id === "kale")!;
    expect(sowingDraftOf(kale)).toMatchObject({ mode: "indoors", indoorsWeeks: -6, transplantWeeks: -2, sowWeeks: -4 });
  });
});

describe("row spacing default", () => {
  it("is the plant spacing plus 10 cm", () => {
    expect(defaultRowSpacing(30)).toBe(40);
    expect(isCustomRowSpacing(30, 40)).toBe(false);
    expect(isCustomRowSpacing(30, 75)).toBe(true);
  });
});

describe("applyEdits", () => {
  const kale = (plantsData as unknown as Plant[]).find((p) => p.id === "kale")!;
  const initial: PlantFormValues = {
    name: "Grünkohl", category: kale.category, icon: kale.icon, sunRequirement: kale.sunRequirement, waterNeed: kale.waterNeed,
    spacingCm: kale.spacingCm, rowSpacingCm: kale.rowSpacingCm, harvestDaysMin: kale.harvestDaysMin, harvestDaysMax: kale.harvestDaysMax,
    family: "brassicaceae", sowIndoorsWeeks: kale.sowIndoorsWeeks, sowOutdoorsWeeks: kale.sowOutdoorsWeeks, transplantWeeks: kale.transplantWeeks,
  };

  it("changes nothing when nothing was edited", () => {
    expect(applyEdits(kale, initial, { ...initial })).toEqual(kale);
  });

  it("takes only the frost switch when only that was edited", () => {
    const out = applyEdits(kale, { ...initial, harvestEndsAtFrost: false }, { ...initial, harvestEndsAtFrost: true });
    expect(out).toEqual({ ...kale, harvestEndsAtFrost: true });
  });

  it("takes edited spacing and keeps untouched sowing and catalogue-only fields", () => {
    const out = applyEdits(kale, initial, { ...initial, spacingCm: 40, rowSpacingCm: 40 });
    expect(out).toMatchObject({ spacingCm: 40, rowSpacingCm: 40, sowIndoorsWeeks: -6, sowOutdoorsWeeks: -4, transplantWeeks: -2 });
    expect(out.companions).toEqual(kale.companions);
    expect(out.displayName).toBeUndefined();
  });

  it("replaces all three sowing fields when the sowing was edited", () => {
    const out = applyEdits(kale, initial, { ...initial, sowIndoorsWeeks: 1, sowOutdoorsWeeks: null, transplantWeeks: 5 });
    expect(out).toMatchObject({ sowIndoorsWeeks: 1, sowOutdoorsWeeks: null, transplantWeeks: 5 });
  });

  it("stores a changed name as displayName", () => {
    expect(applyEdits(kale, initial, { ...initial, name: "Grünkohl Lerchenzungen" }).displayName).toBe("Grünkohl Lerchenzungen");
  });
});

describe("applyEdits: multisowing", () => {
  const onion = (plantsData as unknown as Plant[]).find((p) => p.id === "onion")!;
  const initial: PlantFormValues = {
    name: "Zwiebel", category: onion.category, icon: onion.icon, sunRequirement: onion.sunRequirement, waterNeed: onion.waterNeed,
    spacingCm: onion.spacingCm, rowSpacingCm: onion.rowSpacingCm, harvestDaysMin: onion.harvestDaysMin, harvestDaysMax: onion.harvestDaysMax,
    family: "amaryllidaceae", sowIndoorsWeeks: onion.sowIndoorsWeeks, sowOutdoorsWeeks: onion.sowOutdoorsWeeks, transplantWeeks: onion.transplantWeeks,
    multisow: false, multisowPerStation: 5, multisowInRowCm: 30, multisowBetweenRowsCm: 30,
  };

  it("switching it on stores only the switch on top of the catalogue values", () => {
    expect(applyEdits(onion, initial, { ...initial, multisow: true })).toEqual({ ...onion, multisow: true });
  });

  it("a changed preset is stored", () => {
    expect(applyEdits(onion, initial, { ...initial, multisow: true, multisowPerStation: 6 })).toMatchObject({ multisow: true, multisowPerStation: 6, multisowInRowCm: 30 });
  });
});

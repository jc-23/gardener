import { describe, it, expect } from "vitest";
import { plantingMenu, type PlantingMenuInput } from "@/lib/plantingMenu";

const base: PlantingMenuInput = {
  free: false, group: false, kind: "single", advanced: false, canRotate: false, atNeedSize: true, after: "hidden",
};
const actions = (input: Partial<PlantingMenuInput>) =>
  plantingMenu({ ...base, ...input }).map((e) => (e === "separator" ? "|" : e.disabled ? `${e.action}!` : e.action));

describe("plantingMenu", () => {
  it("grid bed: move, copy, remove", () => {
    expect(actions({})).toEqual(["move", "copy", "|", "remove"]);
  });

  it("free bed single with everything", () => {
    expect(actions({ free: true, advanced: true, canRotate: true, atNeedSize: false, after: "on" }))
      .toEqual(["move", "copy", "after", "|", "rotate", "toRow", "resetSize", "|", "remove"]);
  });

  it("a row offers singles instead of a row", () => {
    expect(actions({ free: true, kind: "row" })).toEqual(["move", "copy", "|", "toSingle", "|", "remove"]);
  });

  it("original size only with advanced features and when it differs", () => {
    expect(actions({ free: true, advanced: false, atNeedSize: false })).not.toContain("resetSize");
    expect(actions({ free: true, advanced: true, atNeedSize: true })).not.toContain("resetSize");
  });

  it("no rotate when turning changes nothing", () => {
    expect(actions({ free: true, canRotate: false })).not.toContain("rotate");
  });

  it("a plant group: rotate only, never kind or size", () => {
    expect(actions({ free: true, group: true, advanced: true, canRotate: true, atNeedSize: false, after: "on" }))
      .toEqual(["move", "copy", "after", "|", "rotate", "|", "remove"]);
    expect(actions({ free: true, group: true })).toEqual(["move", "copy", "|", "remove"]);
  });

  it("after or before without a planting date is disabled", () => {
    expect(plantingMenu({ ...base, after: "noDate" })).toContainEqual({ action: "after", disabled: true });
    expect(plantingMenu({ ...base, before: "noDate" })).toContainEqual({ action: "before", disabled: true });
  });

  it("before comes ahead of after once it exists", () => {
    expect(actions({ before: "on", after: "on" })).toEqual(["move", "copy", "before", "after", "|", "remove"]);
    expect(actions({ before: "noDate" })).toContain("before!");
  });
});

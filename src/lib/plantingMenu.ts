/** What the right-click menu of a planting offers (see GardenPlanner). */
export type PlantingAction = "move" | "copy" | "before" | "after" | "rotate" | "toRow" | "toSingle" | "resetSize" | "remove";

export type SequenceOffer = "on" | "noDate" | "hidden";

export interface PlantingMenuInput {
  free: boolean;
  /** A plant group (Milpa): no single/row switch and no original size. */
  group: boolean;
  kind: "single" | "row";
  advanced: boolean;
  /** lib/blocks canRotate: turning changes something. */
  canRotate: boolean;
  /** lib/blocks atNeedSize: the planting already has the size it needs. */
  atNeedSize: boolean;
  /** "Danach …": on, shown but needing a planting date, or not offered. */
  after: SequenceOffer;
  /** A preceding crop; missing = not offered. */
  before?: SequenceOffer;
}

/** `disabled`: shown, but it needs a planting date (and for "after" an end) first. */
export type PlantingMenuEntry = { action: PlantingAction; disabled?: true } | "separator";

/**
 * The entries in order: move, copy, before, after | rotate, single/row, original size | remove.
 * Hidden what does not exist here, disabled (with a reason) what needs a planting date first.
 */
export function plantingMenu(input: PlantingMenuInput): PlantingMenuEntry[] {
  const seq = (action: "before" | "after", offer: SequenceOffer | undefined) =>
    offer === "on" ? [{ action }] : offer === "noDate" ? [{ action, disabled: true as const }] : [];
  const groups: Array<Array<{ action: PlantingAction; disabled?: true }>> = [
    [{ action: "move" }, { action: "copy" }, ...seq("before", input.before), ...seq("after", input.after)],
    input.free
      ? [
          ...(input.canRotate ? [{ action: "rotate" as const }] : []),
          ...(input.group ? [] : [{ action: input.kind === "single" ? "toRow" as const : "toSingle" as const }]),
          ...(!input.group && input.advanced && !input.atNeedSize ? [{ action: "resetSize" as const }] : []),
        ]
      : [],
    [{ action: "remove" }],
  ];
  return groups
    .filter((g) => g.length > 0)
    .flatMap((g, i): PlantingMenuEntry[] => (i === 0 ? g : ["separator", ...g]));
}

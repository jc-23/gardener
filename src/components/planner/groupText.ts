import type { TFunction } from "i18next";
import type { CellPlanting } from "@/types/garden";
import { memberCounts } from "@/lib/plantGroup";

/** The group's name in the app language ("Milpa-Beet", "Three Sisters"). */
export function groupName(t: TFunction, c: CellPlanting): string {
  return t(`planner.group.${c.group?.type ?? "milpa"}`);
}

/** "Milpa-Beet · Cinema / Stangenbohne / Kürbis": the group, then each crop by its variety, else its plant. */
export function groupLabel(t: TFunction, c: CellPlanting, getPlantName: (id: string) => string): string {
  const crops = (c.group?.members ?? []).map((m) => m.variety || getPlantName(m.plantId));
  return `${groupName(t, c)} · ${crops.join(" / ")}`;
}

/** "Mais 24 · Stangenbohne 72 · Kürbis 3": the plants of every member. */
export function groupCountsText(c: CellPlanting, cellCm: number, getPlantName: (id: string) => string, formatNumber: (n: number) => string = String): string {
  return memberCounts(c, cellCm).map(({ member, count }) => `${getPlantName(member.plantId)} ${formatNumber(count)}`).join(" · ");
}

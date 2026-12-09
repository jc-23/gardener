import type { CellPlanting, GroupMember, GroupRole, MilpaSettings, PlantGroup } from "@/types/garden";

/**
 * Plant groups: several crops on the same ground at the same time, laid out by a fixed schema.
 * A group is one planting (`kind: "group"`) in a free bed; evaluations count it as its members.
 * Only the milpa (three sisters: corn, climbing bean, squash) exists so far; further schemas go into
 * GROUP_TYPES with their own layout.
 */

export interface Pt {
  x: number;
  y: number;
}

/** Tobi's values (09.12.2026): corn 40 cm in the row, rows 60 cm apart, 3 beans per corn, squash every 150 cm. */
export const MILPA_DEFAULTS: MilpaSettings = { cornInRowCm: 40, cornRowsCm: 60, beansPerCorn: 3, squashCm: 150 };

/** Days after the group's planting date: beans once the corn is 40–50 cm tall, squash with the corn. */
export const DEFAULT_DELAY: Record<GroupRole, number> = { corn: 0, bean: 21, squash: 0 };

const GROUP_TYPES: ReadonlySet<string> = new Set(["milpa"]);

const EPS = 1e-6;

/** A known plant group: `kind: "group"` with a schema this app knows. */
export function isGroup(c: Pick<CellPlanting, "kind" | "group">): boolean {
  return c.kind === "group" && !!c.group && GROUP_TYPES.has(c.group.type);
}

export function milpaSettings(g: Pick<PlantGroup, "settings">): MilpaSettings {
  const out = { ...MILPA_DEFAULTS };
  for (const key of Object.keys(out) as (keyof MilpaSettings)[]) {
    const v = g.settings?.[key];
    // A distance must be positive (a zero step would place endlessly); beans per corn may be 0.
    if (typeof v === "number" && Number.isFinite(v) && (key === "beansPerCorn" ? v >= 0 : v > 0)) out[key] = v;
  }
  return out;
}

/** A new milpa group with the catalogue crops; offsets stay at the defaults. */
export function newMilpaGroup(): PlantGroup {
  return {
    type: "milpa",
    members: [
      { role: "corn", plantId: "corn" },
      { role: "bean", plantId: "bean" },
      { role: "squash", plantId: "pumpkin" },
    ],
  };
}

/** The least size of a group in cm: two corn rows across, one squash along. */
export function groupMinCm(g: Pick<PlantGroup, "settings">): { across: number; along: number } {
  const s = milpaSettings(g);
  return { across: 2 * s.cornRowsCm, along: s.squashCm };
}

/** Centres along an extent: as many steps as fit, the rest split on both ends (as the stations of a row). */
export function spread(extentCm: number, stepCm: number): number[] {
  const n = Math.max(0, Math.floor(extentCm / stepCm + EPS));
  const first = (extentCm - n * stepCm) / 2 + stepCm / 2;
  return Array.from({ length: n }, (_, k) => first + k * stepCm);
}

export interface MilpaLayout {
  /** Corn stations (the beans climb them) in bed cm. */
  corn: Pt[];
  /** Squash places in bed cm; `member` is the index into `group.members`. */
  squash: { at: Pt; member: number }[];
  cornRows: number;
}

/** Where the crops of a milpa group stand, in bed coordinates (cm). Rows run along `rowDir`. */
export function milpaLayout(c: CellPlanting, cellSizeCm: number): MilpaLayout {
  const s = milpaSettings(c.group ?? { settings: undefined });
  const x0 = c.cellX * cellSizeCm, y0 = c.cellY * cellSizeCm;
  const w = (c.spanX ?? 1) * cellSizeCm, h = (c.spanY ?? 1) * cellSizeCm;
  const length = (c.rowDir ?? "length") === "length";
  const [acrossCm, alongCm] = length ? [w, h] : [h, w];
  const at = (across: number, along: number): Pt => (length ? { x: x0 + across, y: y0 + along } : { x: x0 + along, y: y0 + across });
  const rows = spread(acrossCm, s.cornRowsCm);
  const corn: Pt[] = [];
  for (const r of rows) for (const a of spread(alongCm, s.cornInRowCm)) corn.push(at(r, a));
  const squashMembers = (c.group?.members ?? []).flatMap((m, i) => (m.role === "squash" ? [i] : []));
  const squash: MilpaLayout["squash"] = [];
  for (let k = 0; k + 1 < rows.length; k++) {
    const mid = (rows[k] + rows[k + 1]) / 2;
    for (const a of spread(alongCm, s.squashCm)) {
      squash.push({ at: at(mid, a), member: squashMembers.length ? squashMembers[squash.length % squashMembers.length] : -1 });
    }
  }
  return { corn, squash, cornRows: rows.length };
}

export interface MemberCount {
  member: GroupMember;
  /** Index into `group.members`. */
  index: number;
  count: number;
}

/** Plants of every member (in member order); several entries of one role share its plants in turn. */
export function memberCounts(c: CellPlanting, cellSizeCm: number): MemberCount[] {
  const g = c.group;
  if (!g) return [];
  const s = milpaSettings(g);
  const layout = milpaLayout(c, cellSizeCm);
  const total: Record<GroupRole, number> = {
    corn: layout.corn.length,
    bean: layout.corn.length * s.beansPerCorn,
    squash: layout.squash.length,
  };
  const byRole = (role: GroupRole) => g.members.flatMap((m, i) => (m.role === role ? [i] : []));
  return g.members.map((member, index) => {
    if (member.role === "squash") return { member, index, count: layout.squash.filter((p) => p.member === index).length };
    const same = byRole(member.role);
    const k = same.indexOf(index), n = total[member.role];
    return { member, index, count: Math.floor(n / same.length) + (k < n % same.length ? 1 : 0) };
  });
}

/**
 * One crop of a group as a planting of its own, for evaluations (lib/groupMembers): the group's rect, the
 * member's plant, count and credited area. Counting functions in lib/blocks read these numbers.
 */
export interface MemberPlanting extends CellPlanting {
  memberOf: CellPlanting;
  memberCount: number;
  memberAreaM2: number;
}

export function isMember(c: CellPlanting): c is MemberPlanting {
  return "memberCount" in c;
}

/** The crops of a planting: a group's members, else its own plant (for lists of what grows where). */
export function cropIdsOf(c: CellPlanting): string[] {
  return isGroup(c) ? [...new Set(c.group!.members.map((m) => m.plantId))] : [c.plantId];
}

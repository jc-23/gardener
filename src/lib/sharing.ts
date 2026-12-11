import type { Bed, CellPlanting, Garden, GroupMember, GroupRole, MilpaSettings, PlantGroup } from "@/types/garden";
import { MAX_DELAY_DAYS, MILPA_LIMITS } from "@/lib/plantGroup";
import { MAX_PER_STATION } from "@/lib/multisow";
import { normalizeFreeBedEdges } from "@/lib/blocks";
import { movedCatalogId } from "@/lib/catalogMigration";

/** Block fields of a free bed's cell; only the keys that are set are written. */
export interface SharedCellExtra {
  k?: "single" | "row" | "group";
  sx?: number;
  sy?: number;
  rd?: "length" | "width";
  ps?: number;
  ss?: number;
  sr?: number;
  /** Planting and clearing date, only in beds with a crop sequence (else the bed would clash on import). */
  pd?: string;
  cd?: string;
  /** A plant group: type, members as [role, plantId, variety?, delayDays?], changed schema values. */
  g?: SharedGroup;
}
export interface SharedGroup {
  t: "milpa";
  m: Array<[GroupRole, string, string?, number?]>;
  s?: Partial<MilpaSettings>;
}
export type SharedCell = [number, number, string] | [number, number, string, SharedCellExtra];

interface SharedGardenTemplate {
  v: 1;
  name: string;
  beds: Array<{
    name: string;
    w: number;
    h: number;
    env: string;
    cells: SharedCell[]; // [x, y, plantId] or [x, y, plantId, extra]
    layout?: "free";
    cellSizeCm?: number;
  }>;
}

const EXTRA_KEYS = [
  ["k", "kind"], ["sx", "spanX"], ["sy", "spanY"], ["rd", "rowDir"], ["ps", "perStation"], ["ss", "stationSpacingCm"], ["sr", "stationRowSpacingCm"],
] as const;

function cellToShared(c: CellPlanting, withDates: boolean): SharedCell {
  const extra: Record<string, unknown> = {};
  for (const [short, long] of EXTRA_KEYS) if (c[long] !== undefined) extra[short] = c[long];
  if (withDates && c.plantedDate) extra.pd = c.plantedDate;
  if (withDates && c.clearedDate) extra.cd = c.clearedDate;
  if (c.group) extra.g = groupToShared(c.group);
  return Object.keys(extra).length > 0 ? [c.cellX, c.cellY, c.plantId, extra as SharedCellExtra] : [c.cellX, c.cellY, c.plantId];
}

// Links come from outside: block fields are checked, never copied blindly.
const MAX_CELL_SIZE_CM = 100;
const MAX_STATION_SPACING_CM = 500;

function groupToShared(g: PlantGroup): SharedGroup {
  const m = g.members.map((x): SharedGroup["m"][number] => {
    if (x.delayDays !== undefined) return [x.role, x.plantId, x.variety, x.delayDays];
    return x.variety !== undefined ? [x.role, x.plantId, x.variety] : [x.role, x.plantId];
  });
  return { t: g.type, m, ...(g.settings && Object.keys(g.settings).length > 0 ? { s: g.settings } : {}) };
}

const ROLES: readonly GroupRole[] = ["corn", "bean", "squash"];
const MAX_TEXT = 100;
const SETTING_LIMITS = MILPA_LIMITS;

/** A plant group from a link, checked: a known type, every role present; else none (the planting stays plain). */
function sharedToGroup(raw: unknown): PlantGroup | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { t, m, s } = raw as Record<string, unknown>;
  if (t !== "milpa" || !Array.isArray(m)) return undefined;
  const members: GroupMember[] = [];
  for (const entry of m) {
    if (!Array.isArray(entry)) return undefined;
    const [role, plantId, variety, delay] = entry as unknown[];
    if (!ROLES.includes(role as GroupRole) || typeof plantId !== "string" || !plantId) return undefined;
    const member: GroupMember = { role: role as GroupRole, plantId: plantId.slice(0, MAX_TEXT) };
    if (typeof variety === "string" && variety) member.variety = variety.slice(0, MAX_TEXT);
    const days = clampInt(delay, 0, MAX_DELAY_DAYS);
    if (days !== undefined) member.delayDays = days;
    members.push(member);
  }
  if (!ROLES.every((r) => members.some((x) => x.role === r))) return undefined;
  const group: PlantGroup = { type: "milpa", members };
  if (s && typeof s === "object") {
    const settings: Partial<MilpaSettings> = {};
    for (const key of Object.keys(SETTING_LIMITS) as (keyof MilpaSettings)[]) {
      const v = clampInt((s as Record<string, unknown>)[key], ...SETTING_LIMITS[key]);
      if (v !== undefined) settings[key] = v;
    }
    if (Object.keys(settings).length > 0) group.settings = settings;
  }
  return group;
}

/** A whole number in [min, max], or undefined when the value is not a finite number. */
function clampInt(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.min(max, Math.max(min, Math.round(value)));
}

const isIsoDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);


function sharedToCell([x0, y0, plantId, extra]: SharedCell, bedW: number, bedH: number, free: boolean): CellPlanting {
  // Free beds: a planting may stick out (top-left up to a bed's size outside, span up to twice the bed); grid beds stay inside.
  const x = clampInt(x0, free ? -bedW : 0, bedW - 1) ?? 0;
  const y = clampInt(y0, free ? -bedH : 0, bedH - 1) ?? 0;
  const cell: CellPlanting = { cellX: x, cellY: y, plantId };
  if (!extra || typeof extra !== "object") return cell;
  const spanX = clampInt(extra.sx, 1, free ? 2 * bedW : Math.max(1, bedW - x));
  const spanY = clampInt(extra.sy, 1, free ? 2 * bedH : Math.max(1, bedH - y));
  const perStation = clampInt(extra.ps, 1, MAX_PER_STATION);
  const stationSpacingCm = clampInt(extra.ss, 1, MAX_STATION_SPACING_CM);
  const stationRowSpacingCm = clampInt(extra.sr, 1, MAX_STATION_SPACING_CM);
  if (extra.k === "single" || extra.k === "row") cell.kind = extra.k;
  if (spanX !== undefined) cell.spanX = spanX;
  if (spanY !== undefined) cell.spanY = spanY;
  if (extra.rd === "length" || extra.rd === "width") cell.rowDir = extra.rd;
  if (perStation !== undefined) cell.perStation = perStation;
  if (stationSpacingCm !== undefined) cell.stationSpacingCm = stationSpacingCm;
  if (stationRowSpacingCm !== undefined) cell.stationRowSpacingCm = stationRowSpacingCm;
  if (isIsoDate(extra.pd)) cell.plantedDate = extra.pd;
  if (isIsoDate(extra.cd)) cell.clearedDate = extra.cd;
  if (extra.k === "group") {
    const group = free ? sharedToGroup(extra.g) : undefined;
    if (group) {
      cell.kind = "group";
      cell.group = group;
    }
  }
  return cell;
}

/** Bed fields beyond the basics that a JSON import has to keep (none for grid beds); unknown or broken values are dropped. */
export function importedBedFields(bed: Pick<Bed, "layout" | "cellSizeCm">): Pick<Bed, "layout" | "cellSizeCm"> {
  const raw: unknown = bed.cellSizeCm;
  const cellSizeCm = typeof raw === "number" && raw > 0 ? clampInt(raw, 1, MAX_CELL_SIZE_CM) : undefined;
  return {
    ...(bed.layout === "free" || bed.layout === "grid" ? { layout: bed.layout } : {}),
    ...(cellSizeCm !== undefined ? { cellSizeCm } : {}),
  };
}

function gardenToTemplate(garden: Garden): SharedGardenTemplate {
  return {
    v: 1,
    name: garden.name,
    beds: garden.beds.map((b) => ({
      name: b.name,
      w: b.width,
      h: b.height,
      env: b.environmentType ?? "outdoor_bed",
      cells: b.cells.map((c) => cellToShared(c, b.cells.some((o) => o.clearedDate))),
      ...(b.layout === "free" ? { layout: "free" as const } : {}),
      ...(b.cellSizeCm !== undefined ? { cellSizeCm: b.cellSizeCm } : {}),
    })),
  };
}

export function encodeGardenToUrl(garden: Garden): string {
  const template = gardenToTemplate(garden);
  const json = JSON.stringify(template);
  const encoded = btoa(unescape(encodeURIComponent(json)));
  return encoded;
}

export function decodeGardenFromUrl(encoded: string): SharedGardenTemplate | null {
  try {
    const json = decodeURIComponent(escape(atob(encoded)));
    const template = JSON.parse(json) as SharedGardenTemplate;
    if (template.v !== 1 || !template.name || !Array.isArray(template.beds)) {
      return null;
    }
    return template;
  } catch {
    return null;
  }
}

export function generateShareUrl(garden: Garden): string {
  const encoded = encodeGardenToUrl(garden);
  const base = window.location.origin + window.location.pathname;
  return `${base}#/import?t=${encoded}`;
}

export function importTemplateToStore(
  template: SharedGardenTemplate,
  addGarden: (name: string) => string,
  addBed: (gardenId: string, bed: { name: string; x: number; y: number; width: number; height: number; environmentType: string; layout?: "grid" | "free"; cellSizeCm?: number }) => void,
  setCell: (gardenId: string, bedId: string, cell: CellPlanting) => void,
  getState: () => { gardens: Garden[] },
) {
  const gardenId = addGarden(`${template.name} (imported)`);
  for (let i = 0; i < template.beds.length; i++) {
    const bed = template.beds[i];
    addBed(gardenId, {
      name: bed.name,
      x: 0,
      y: i,
      width: bed.w,
      height: bed.h,
      environmentType: bed.env as Garden["beds"][0]["environmentType"],
      ...importedBedFields(bed),
    });
    const currentGarden = getState().gardens.find((g) => g.id === gardenId);
    const newBed = currentGarden?.beds[currentGarden.beds.length - 1];
    if (newBed) {
      // Old links may carry plantings over the edge of a free bed: they come into the bed.
      const cells = bed.cells.map((shared) => {
        const cell = sharedToCell(shared, bed.w, bed.h, bed.layout === "free");
        // Old links may name own plants that are catalogue plants now.
        const moved = movedCatalogId(cell.plantId);
        const group = cell.group && cell.group.members.some((m) => movedCatalogId(m.plantId))
          ? { ...cell.group, members: cell.group.members.map((m) => ({ ...m, plantId: movedCatalogId(m.plantId) ?? m.plantId })) }
          : cell.group;
        return moved || group !== cell.group ? { ...cell, plantId: moved ?? cell.plantId, ...(group ? { group } : {}) } : cell;
      });
      const [inBed] = normalizeFreeBedEdges([{ beds: [{ ...newBed, cells }] } as Garden]);
      for (const cell of inBed.beds[0].cells) setCell(gardenId, newBed.id, cell);
    }
  }
  return gardenId;
}

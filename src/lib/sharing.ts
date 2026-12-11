import type { Bed, CellPlanting, Garden } from "@/types/garden";
import { MAX_PER_STATION } from "@/lib/multisow";
import { normalizeFreeBedEdges } from "@/lib/blocks";
import { movedCatalogId } from "@/lib/catalogMigration";

/** Block fields of a free bed's cell; only the keys that are set are written. */
export interface SharedCellExtra {
  k?: "single" | "row";
  sx?: number;
  sy?: number;
  rd?: "length" | "width";
  ps?: number;
  ss?: number;
  sr?: number;
  /** Planting and clearing date, only in beds with a crop sequence (else the bed would clash on import). */
  pd?: string;
  cd?: string;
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
  return Object.keys(extra).length > 0 ? [c.cellX, c.cellY, c.plantId, extra as SharedCellExtra] : [c.cellX, c.cellY, c.plantId];
}

/** A whole number in [min, max], or undefined when the value is not a finite number. */
function clampInt(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.min(max, Math.max(min, Math.round(value)));
}

const isIsoDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

// Links come from outside: block fields are checked, never copied blindly.
const MAX_CELL_SIZE_CM = 100;
const MAX_STATION_SPACING_CM = 500;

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
        return moved ? { ...cell, plantId: moved } : cell;
      });
      const [inBed] = normalizeFreeBedEdges([{ beds: [{ ...newBed, cells }] } as Garden]);
      for (const cell of inBed.beds[0].cells) setCell(gardenId, newBed.id, cell);
    }
  }
  return gardenId;
}

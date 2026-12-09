export type EnvironmentType =
  | "outdoor_bed"
  | "raised_bed"
  | "greenhouse"
  | "cold_frame"
  | "polytunnel"
  | "container"
  | "windowsill"
  | "vertical";

export interface GreenhouseConfig {
  material: "glass" | "polycarbonate" | "plastic";
  heated: boolean;
  heatingType?: "electric" | "gas" | "passive_solar";
  ventilation: "manual" | "automatic";
  minTempC: number;
  maxTempC: number;
  frostProtectionWeeks: number;
}

export interface ContainerConfig {
  volumeLiters: number;
  material: "terracotta" | "plastic" | "fabric" | "wood" | "metal";
}

export interface RaisedBedConfig {
  heightCm: number;
  layers?: string[];
}

export interface ColdFrameConfig {
  frostProtectionWeeks: number;
}

export interface CellPlanting {
  cellX: number;
  cellY: number;
  plantId: string;
  variety?: string;
  plantedDate?: string;
  /** Clearing date (ISO): the ground is free again from this day. Lets a following crop take the same ground. */
  clearedDate?: string;
  notes?: string;
  /** Free beds only: block extent in cells (default 1). */
  spanX?: number;
  spanY?: number;
  /** Free beds only; missing = row. "group": a plant group (see `group`). */
  kind?: "single" | "row" | "group";
  /** Free beds only: a row runs along the length (N-S) or the width (E-W); a single's orientation. */
  rowDir?: "length" | "width";
  /** Plants per station (Multisaat), default 1. */
  perStation?: number;
  stationSpacingCm?: number;
  stationRowSpacingCm?: number;
  /** Free beds only, with `kind: "group"`: several crops on the same ground at the same time (lib/plantGroup). */
  group?: PlantGroup;
}

export type GroupRole = "corn" | "bean" | "squash";

/** One crop of a plant group. `delayDays`: planted this many days after the group (missing = the role's default). */
export interface GroupMember {
  role: GroupRole;
  plantId: string;
  variety?: string;
  delayDays?: number;
}

/** Spacing of a milpa (three sisters) group. */
export interface MilpaSettings {
  cornInRowCm: number;
  cornRowsCm: number;
  beansPerCorn: number;
  squashCm: number;
}

export interface PlantGroup {
  type: "milpa";
  members: GroupMember[];
  /** Only the values changed from the schema's defaults. */
  settings?: Partial<MilpaSettings>;
}

export interface Bed {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  cells: CellPlanting[];
  /** "grid" (default) or "free" (blocks on a fine grid). */
  layout?: "grid" | "free";
  /** Free beds only: cell edge in cm. */
  cellSizeCm?: number;
  paths?: string[]; // "x-y" keys for path cells
  environmentType: EnvironmentType;
  greenhouseConfig?: GreenhouseConfig;
  containerConfig?: ContainerConfig;
  raisedBedConfig?: RaisedBedConfig;
  coldFrameConfig?: ColdFrameConfig;
}

export interface Garden {
  id: string;
  name: string;
  beds: Bed[];
  season: string; // e.g. "2026"
  createdAt: string;
  updatedAt: string;
}

export interface SeasonArchive {
  season: string;
  gardenId: string;
  gardenName: string;
  beds: Bed[];
  archivedAt: string;
}

export const ENVIRONMENT_FROST_PROTECTION: Record<EnvironmentType, number> = {
  outdoor_bed: 0,
  raised_bed: 1,
  greenhouse: 0,  // uses config value
  cold_frame: 0,  // uses config value
  polytunnel: 3,
  container: 0,
  windowsill: 8,
  vertical: 0,
};

export function getFrostProtectionWeeks(bed: Bed): number {
  if (bed.environmentType === "greenhouse" && bed.greenhouseConfig) {
    return bed.greenhouseConfig.frostProtectionWeeks;
  }
  if (bed.environmentType === "cold_frame" && bed.coldFrameConfig) {
    return bed.coldFrameConfig.frostProtectionWeeks;
  }
  return ENVIRONMENT_FROST_PROTECTION[bed.environmentType];
}

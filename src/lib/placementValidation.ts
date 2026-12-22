import type { Plant } from "@/types/plant";
import { expandGroups, sameGroup } from "@/lib/groupMembers";
import { cropIdsOf, isMember } from "@/lib/plantGroup";
import type { Bed, CellPlanting, EnvironmentType } from "@/types/garden";
import {
  FREE_CELL_CM, NEIGHBOUR_GAP_CM, anchorTopLeft, cellSizeOf, NEW_PLANTING_KIND, fitsPlanting, plantingBase, footprint, isFreeBed, kindOf, newPlanting, rectGapCm,
  rectOf, type Rect,
} from "@/lib/blocks";
import { refOf, type CellPos } from "@/lib/plantingRef";

/**
 * Free beds: the rect a new planting of `plant` tapped at (x, y) would get
 * (`newPlanting`); null when it does not fit there.
 */
function newPlantingRect(bed: Bed, plant: Plant, x: number, y: number): Rect | null {
  const c = newPlanting(bed, { x, y }, { cellX: x, cellY: y, plantId: plant.id }, plant);
  return c ? rectOf(c) : null;
}

export type ValidationSeverity = "error" | "warning" | "info";

export interface PlacementIssue {
  severity: ValidationSeverity;
  type: "antagonist" | "spacing" | "environment" | "duplicate";
  messageKey: string;
  messageParams?: Record<string, string | number>;
}

export interface PlacementResult {
  issues: PlacementIssue[];
  companionCount: number;
  antagonistCount: number;
  isRecommended: boolean;
}

const ENV_SUN_MAP: Partial<Record<EnvironmentType, "full" | "partial" | "shade">> = {
  greenhouse: "full",
  windowsill: "partial",
};

export function validatePlacement(
  plantId: string,
  cellX: number,
  cellY: number,
  bed: Bed,
  plantMap: Map<string, Plant>,
  gridCellSizeCm: number,
  /**
   * Free beds: the candidate's rect (moving an existing planting: its rect at the target).
   * Default: the planting `newPlanting` would make at the tapped cell (cellX, cellY).
   */
  candidateRect?: Rect,
): PlacementResult {
  const plant = plantMap.get(plantId);
  if (!plant) return { issues: [], companionCount: 0, antagonistCount: 0, isRecommended: false };

  const issues: PlacementIssue[] = [];
  let companionCount = 0;
  let antagonistCount = 0;

  // Free beds: the candidate is the planting newPlanting would make at the tapped cell (or the
  // given rect); neighbours are plantings within NEIGHBOUR_GAP_CM (direct) or ~90 cm (near, as
  // the grid's three cells). The same-species spacing check has no meaning there: plantings carry
  // their own spacing.
  if (isFreeBed(bed)) {
    const size = cellSizeOf(bed, FREE_CELL_CM);
    const candidate: Rect = candidateRect ?? newPlantingRect(bed, plant, cellX, cellY) ?? fallbackRect(plant, size, cellX, cellY);
    for (const cell of expandGroups(bed, plantMap).cells) {
      const neighbor = plantMap.get(cell.plantId);
      if (!neighbor) continue;
      const gap = rectGapCm(candidate, rectOf(cell), size);
      if (gap > 90) continue;
      if (plant.antagonists.includes(cell.plantId) || neighbor.antagonists.includes(plantId)) {
        antagonistCount++;
        issues.push({
          severity: "warning",
          type: "antagonist",
          messageKey: gap <= NEIGHBOUR_GAP_CM ? "validation.antagonistDirect" : "validation.antagonistNear",
          messageParams: { plant: plantId, neighbor: cell.plantId },
        });
      }
      if (plant.companions.includes(cell.plantId) || neighbor.companions.includes(plantId)) companionCount++;
    }
  }

  // Check all existing cells in the bed
  for (const cell of isFreeBed(bed) ? [] : bed.cells) {
    const neighbor = plantMap.get(cell.plantId);
    if (!neighbor) continue;

    const distX = Math.abs(cell.cellX - cellX);
    const distY = Math.abs(cell.cellY - cellY);
    const distCm = Math.sqrt((distX * gridCellSizeCm) ** 2 + (distY * gridCellSizeCm) ** 2);

    // Antagonist check (within 3 cells ~90cm)
    if (distX <= 3 && distY <= 3) {
      if (plant.antagonists.includes(cell.plantId) || neighbor.antagonists.includes(plantId)) {
        antagonistCount++;
        // Bad neighbours are advice, not a ban: placing stays possible.
        if (distX <= 1 && distY <= 1) {
          issues.push({
            severity: "warning",
            type: "antagonist",
            messageKey: "validation.antagonistDirect",
            messageParams: { plant: plantId, neighbor: cell.plantId },
          });
        } else {
          issues.push({
            severity: "warning",
            type: "antagonist",
            messageKey: "validation.antagonistNear",
            messageParams: { plant: plantId, neighbor: cell.plantId },
          });
        }
      }
      if (plant.companions.includes(cell.plantId) || neighbor.companions.includes(plantId)) {
        companionCount++;
      }
    }

    // Spacing check for same species - only warn if MUCH too close
    // In a grid system, one cell apart is the expected minimum spacing.
    // Only warn if plants are in the exact same or directly adjacent cell
    // AND the plant needs significantly more space than the grid provides.
    if (cell.plantId === plantId && distCm > 0) {
      if (distCm < plant.spacingCm * 0.4) {
        issues.push({
          severity: "warning",
          type: "spacing",
          messageKey: "validation.tooClose",
          messageParams: { spacing: plant.spacingCm, actual: Math.round(distCm) },
        });
      }
    }
  }

  // Environment-plant match
  const envType = bed.environmentType ?? "outdoor_bed";
  const envSun = ENV_SUN_MAP[envType];
  if (envSun) {
    if (plant.sunRequirement === "shade" && envSun === "full") {
      issues.push({
        severity: "warning",
        type: "environment",
        messageKey: "validation.tooMuchSun",
      });
    }
  }

  // Container volume check
  if (envType === "container" && bed.containerConfig) {
    const plantVolume = (plant.spacingCm / 100) * (plant.rowSpacingCm / 100) * 0.3 * 1000; // rough liters
    if (plantVolume > bed.containerConfig.volumeLiters * 0.7) {
      issues.push({
        severity: "warning",
        type: "environment",
        messageKey: "validation.containerTooSmall",
      });
    }
  }

  const isRecommended = companionCount > 0 && antagonistCount === 0 && issues.filter((i) => i.severity === "error").length === 0;

  return { issues, companionCount, antagonistCount, isRecommended };
}

/** Where newPlanting would put the plant if it fitted (for neighbour hints when it does not). */
function fallbackRect(plant: Plant, cellSizeCm: number, x: number, y: number): Rect {
  const kind = NEW_PLANTING_KIND;
  const fp = footprint({ ...plantingBase(plant), kind, rowDir: "length" }, plant, cellSizeCm);
  const at = anchorTopLeft(fp, kind, "length", { x, y });
  return { ...at, ...fp };
}

export function getCompanionHighlights(
  plantId: string,
  bed: Bed,
  plantMap: Map<string, Plant>,
): Set<string> {
  const plant = plantMap.get(plantId);
  if (!plant) return new Set();

  const highlighted = new Set<string>();
  for (const cell of bed.cells) {
    if (cropIdsOf(cell).some((id) => plant.companions.includes(id))) {
      highlighted.add(`${cell.cellX}-${cell.cellY}`);
    }
  }
  return highlighted;
}

export function getAntagonistHighlights(
  plantId: string,
  bed: Bed,
  plantMap: Map<string, Plant>,
): Set<string> {
  const plant = plantMap.get(plantId);
  if (!plant) return new Set();

  const highlighted = new Set<string>();
  for (const cell of bed.cells) {
    if (cropIdsOf(cell).some((id) => plant.antagonists.includes(id))) {
      highlighted.add(`${cell.cellX}-${cell.cellY}`);
    }
  }
  return highlighted;
}

export function calculateBedScore(bed: Bed, plantMap: Map<string, Plant>): {
  companionPairs: number;
  antagonistPairs: number;
  score: number; // 0-100
} {
  let companionPairs = 0;
  let antagonistPairs = 0;
  const checked = new Set<string>();

  if (isFreeBed(bed)) {
    const size = cellSizeOf(bed, FREE_CELL_CM);
    const cells = expandGroups(bed, plantMap).cells;
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        if (sameGroup(cells[i], cells[j])) continue;
        if (rectGapCm(rectOf(cells[i]), rectOf(cells[j]), size) > NEIGHBOUR_GAP_CM) continue;
        const a = plantMap.get(cells[i].plantId);
        const b = plantMap.get(cells[j].plantId);
        if (isGoodPair(a, b)) companionPairs++;
        if (isBadPair(a, b)) antagonistPairs++;
      }
    }
    const total = companionPairs + antagonistPairs;
    return { companionPairs, antagonistPairs, score: total === 0 ? 50 : Math.round((companionPairs / total) * 100) };
  }

  for (const cell of bed.cells) {
    const plant = plantMap.get(cell.plantId);
    if (!plant) continue;

    for (const other of bed.cells) {
      if (cell === other) continue;
      const key = [cell.cellX, cell.cellY, other.cellX, other.cellY].sort().join(",");
      if (checked.has(key)) continue;
      checked.add(key);

      const distX = Math.abs(cell.cellX - other.cellX);
      const distY = Math.abs(cell.cellY - other.cellY);
      if (distX > 2 || distY > 2) continue;

      if (plant.companions.includes(other.plantId)) companionPairs++;
      if (plant.antagonists.includes(other.plantId)) antagonistPairs++;
    }
  }

  const total = companionPairs + antagonistPairs;
  if (total === 0) return { companionPairs, antagonistPairs, score: 50 };
  const score = Math.round((companionPairs / total) * 100);
  return { companionPairs, antagonistPairs, score };
}

// --- Direct-neighbour analysis (8-neighbourhood) ---------------------------

export type CellSide = "top" | "right" | "bottom" | "left";

export interface NeighbourCell extends CellPos {
  plantId: string;
}

/** Two directly adjacent plantings that are bad neighbours. */
export interface ConflictPair {
  a: NeighbourCell;
  b: NeighbourCell;
}

export interface CellConflict {
  /** Orthogonal sides that touch a conflicting neighbour (drawn as a red edge). */
  sides: CellSide[];
  /** Diagonal conflicts only (drawn as a corner mark). */
  diagonal: boolean;
  /** Plant ids of the conflicting neighbours. */
  partners: string[];
}

const isBadPair = (a: Plant | undefined, b: Plant | undefined) =>
  !!a && !!b && (a.antagonists.includes(b.id) || b.antagonists.includes(a.id));
const isGoodPair = (a: Plant | undefined, b: Plant | undefined) =>
  !!a && !!b && a.id !== b.id && (a.companions.includes(b.id) || b.companions.includes(a.id));

// Each unordered neighbour pair is visited exactly once.
const FORWARD: Array<[number, number]> = [[1, 0], [0, 1], [1, 1], [-1, 1]];

/**
 * Concrete neighbour pairs in a bed: conflicts (antagonists touching, incl.
 * diagonals) and the number of good companion pairs. Only direct neighbours
 * count — a tomato three cells away from a cucumber is not a conflict.
 * `together` (crop sequences): only pairs that stand in the bed at the same time.
 */
export function analyzeNeighbours(
  bed: Bed,
  plantMap: Map<string, Plant>,
  together: (a: Bed["cells"][number], b: Bed["cells"][number]) => boolean = () => true,
): { conflicts: ConflictPair[]; companionPairs: number } {
  if (isFreeBed(bed)) {
    const size = cellSizeOf(bed, FREE_CELL_CM);
    const conflicts: ConflictPair[] = [];
    let companionPairs = 0;
    const cellOf = (c: Bed["cells"][number]): NeighbourCell => ({ ...refOf(bed, isMember(c) ? c.memberOf : c), plantId: c.plantId });
    const cells = expandGroups(bed, plantMap).cells;
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        const ca = cells[i];
        const cb = cells[j];
        if (sameGroup(ca, cb)) continue;
        if (rectGapCm(rectOf(ca), rectOf(cb), size) > NEIGHBOUR_GAP_CM || !together(ca, cb)) continue;
        const pa = plantMap.get(ca.plantId);
        const pb = plantMap.get(cb.plantId);
        if (isBadPair(pa, pb)) conflicts.push({ a: cellOf(ca), b: cellOf(cb) });
        else if (isGoodPair(pa, pb)) companionPairs++;
      }
    }
    return { conflicts, companionPairs };
  }
  // A cell of a bed with a crop sequence holds several plantings.
  const byKey = new Map<string, Bed["cells"]>();
  for (const c of bed.cells) {
    const key = `${c.cellX}-${c.cellY}`;
    byKey.set(key, [...(byKey.get(key) ?? []), c]);
  }
  const conflicts: ConflictPair[] = [];
  let companionPairs = 0;
  const cellOf = (c: Bed["cells"][number]): NeighbourCell => ({ ...refOf(bed, c), plantId: c.plantId });
  for (const ca of bed.cells) {
    const pa = plantMap.get(ca.plantId);
    for (const [dx, dy] of FORWARD) {
      for (const cb of byKey.get(`${ca.cellX + dx}-${ca.cellY + dy}`) ?? []) {
        if (!together(ca, cb)) continue;
        const pb = plantMap.get(cb.plantId);
        if (isBadPair(pa, pb)) conflicts.push({ a: cellOf(ca), b: cellOf(cb) });
        else if (isGoodPair(pa, pb)) companionPairs++;
      }
    }
  }
  return { conflicts, companionPairs };
}

/** Per-cell view of the conflict pairs, keyed "x-y". */
export function getCellConflicts(pairs: ConflictPair[]): Map<string, CellConflict> {
  const map = new Map<string, CellConflict>();
  const entry = (c: NeighbourCell) => {
    const key = `${c.x}-${c.y}`;
    let e = map.get(key);
    if (!e) {
      e = { sides: [], diagonal: false, partners: [] };
      map.set(key, e);
    }
    return e;
  };
  const sideOf = (from: NeighbourCell, to: NeighbourCell): CellSide | null => {
    if (to.x === from.x + 1 && to.y === from.y) return "right";
    if (to.x === from.x - 1 && to.y === from.y) return "left";
    if (to.y === from.y + 1 && to.x === from.x) return "bottom";
    if (to.y === from.y - 1 && to.x === from.x) return "top";
    return null;
  };
  for (const { a, b } of pairs) {
    for (const [self, other] of [[a, b], [b, a]] as const) {
      const e = entry(self);
      const side = sideOf(self, other);
      if (side) {
        if (!e.sides.includes(side)) e.sides.push(side);
      } else {
        e.diagonal = true;
      }
      if (!e.partners.includes(other.plantId)) e.partners.push(other.plantId);
    }
  }
  return map;
}

/**
 * Where would `plantId` fit? For every free, non-path cell: "bad" when a
 * direct neighbour is an antagonist (placing there is refused), "good" when a
 * direct neighbour is a companion and none is an antagonist.
 */
export function getPlacementHints(
  plantId: string,
  bed: Bed,
  plantMap: Map<string, Plant>,
  /**
   * Free beds, moving: the planting being moved (`bed` without it). Each cell is then judged
   * with that planting centred on it (as a tap would move it); default: the planting
   * `newPlanting` would make at the cell.
   */
  moving?: CellPlanting,
  /**
   * Free beds: `candidateAt` gives the rect a tap at (x, y) would set (null: nothing fits there);
   * it wins over `moving` and the default. The planner passes its preview, so hints and placing agree.
   */
  opts?: { candidateAt?: (x: number, y: number) => Rect | null },
): Map<string, "good" | "bad"> {
  const plant = plantMap.get(plantId);
  const hints = new Map<string, "good" | "bad">();
  if (!plant) return hints;
  if (isFreeBed(bed)) {
    const size = cellSizeOf(bed, FREE_CELL_CM);
    const candidateAt = (x: number, y: number): Rect | null => {
      if (opts?.candidateAt) return opts.candidateAt(x, y);
      if (!moving) return newPlantingRect(bed, plant, x, y);
      const own = rectOf(moving);
      const at = anchorTopLeft(own, kindOf(moving), moving.rowDir ?? "length", { x, y });
      const placed: CellPlanting = { ...moving, cellX: at.x, cellY: at.y };
      return fitsPlanting(bed, placed, plant) ? rectOf(placed) : null;
    };
    const neighbours = expandGroups(bed, plantMap).cells;
    for (let y = 0; y < bed.height; y++) {
      for (let x = 0; x < bed.width; x++) {
        const rect = candidateAt(x, y);
        if (!rect) continue;
        let good = false;
        let bad = false;
        for (const c of neighbours) {
          if (rectGapCm(rect, rectOf(c), size) > NEIGHBOUR_GAP_CM) continue;
          const np = plantMap.get(c.plantId);
          if (isBadPair(plant, np)) { bad = true; break; }
          if (isGoodPair(plant, np)) good = true;
        }
        if (bad) hints.set(`${x}-${y}`, "bad");
        else if (good) hints.set(`${x}-${y}`, "good");
      }
    }
    return hints;
  }
  const occupied = new Map<string, string>();
  for (const c of bed.cells) occupied.set(`${c.cellX}-${c.cellY}`, c.plantId);
  const paths = new Set(bed.paths ?? []);
  for (let y = 0; y < bed.height; y++) {
    for (let x = 0; x < bed.width; x++) {
      const key = `${x}-${y}`;
      if (occupied.has(key) || paths.has(key)) continue;
      let good = false;
      let bad = false;
      for (let dy = -1; dy <= 1 && !bad; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const n = occupied.get(`${x + dx}-${y + dy}`);
          if (!n) continue;
          const np = plantMap.get(n);
          if (isBadPair(plant, np)) { bad = true; break; }
          if (isGoodPair(plant, np)) good = true;
        }
      }
      if (bad) hints.set(key, "bad");
      else if (good) hints.set(key, "good");
    }
  }
  return hints;
}

import type { Bed, CellPlanting } from "@/types/garden";
import { getFrostProtectionWeeks } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { expandGroups } from "@/lib/groupMembers";
import { isMember } from "@/lib/plantGroup";
import { refOf, type CellPos } from "@/lib/plantingRef";
import { plantCount } from "@/lib/blocks";
import { toDate } from "@/lib/format";
import { cutAtClearing, getPhaseWindows, plantedHarvestWindow, standingHarvestWindow, type HarvestWindow, type PhaseWindow } from "@/lib/season";
import { autumnPhaseWindows } from "@/lib/advisor";
import { raisingStart, standing } from "@/lib/sequence";

/**
 * Part of the year as shares 0–1 (1 Jan … 1 Jan of the next year), `from < to`, with its real dates (not cut at the
 * year's edges; `end` exclusive as everywhere). `open`: in the bed without an end.
 */
export interface Seg { from: number; to: number; start: Date; end: Date; open?: true }

export interface TimelineRow {
  key: string;
  plantId: string;
  variety?: string;
  plant: Plant;
  count: number;
  /** The first planting of the row: a click selects it. */
  pos: CellPos;
  /** At least one planting has a planting date; else every time is the crop's usual one. */
  dated: boolean;
  /** Harvest window for the text under the name: from the planting dates, else the season's; up to the clearing. */
  window: HarvestWindow | null;
  /** Each phase as separate parts (two sowings of one crop leave their gap), sorted, overlapping parts joined. */
  raising: Seg[];
  stand: Seg[];
  harvest: Seg[];
  /** A part runs on past 31 December. */
  runsOn: boolean;
}

interface Opts { gridCellSizeCm: number; lastFrostDate: string; today: Date; year: number }
type Span = { start: Date; end: Date; open?: true };

/**
 * What stands in the bed over the year, one row per plant and variety: raising (indoors, before planting), standing
 * in the bed, harvest. Dated plantings follow their dates (standing like the crop sequence, harvest from the planting
 * date); undated ones the season windows of the calendar. A plant group lists its crops (`expandGroups`).
 */
export function bedTimeline(bed: Bed, plantMap: Map<string, Plant>, { gridCellSizeCm, lastFrostDate, today, year }: Opts): TimelineRow[] {
  const protectionWeeks = getFrostProtectionWeeks(bed);
  const season = { lastFrostDate, now: today, protectionWeeks };
  const y0 = new Date(year, 0, 1).getTime(), y1 = new Date(year + 1, 0, 1).getTime();
  const stored = toDate(lastFrostDate) ?? new Date(year, 4, 15);
  const frost = new Date(year, stored.getMonth(), stored.getDate());

  // The season windows of a crop: spring, or the autumn ones while their harvest is still ahead (lamb's lettuce).
  const seasonal = new Map<string, PhaseWindow[]>();
  const windowsOf = (plant: Plant): PhaseWindow[] => {
    let w = seasonal.get(plant.id);
    if (!w) {
      const spring = getPhaseWindows(plant, frost, { frostProtectionWeeks: protectionWeeks });
      const autumn = autumnPhaseWindows(plant.id, year, protectionWeeks, bed.environmentType, plant);
      const sh = spring.find((x) => x.phase === "harvest"), ah = autumn.find((x) => x.phase === "harvest");
      w = ah && (!sh || sh.end < today) ? autumn : spring;
      seasonal.set(plant.id, w);
    }
    return w;
  };

  const seg = (s: Span | null): { seg: Seg; runsOn: boolean } | null => {
    if (!s) return null;
    const a = Math.max(s.start.getTime(), y0), b = Math.min(s.end.getTime(), y1);
    if (b <= a) return null;
    const seg: Seg = { from: (a - y0) / (y1 - y0), to: (b - y0) / (y1 - y0), start: s.start, end: s.end };
    if (s.open) seg.open = true;
    return { seg, runsOn: s.end.getTime() > y1 };
  };

  /** Raising, standing and harvest of one planting as dates. */
  const spansOf = (c: CellPlanting, plant: Plant): { raising: Span | null; stand: Span | null; harvest: Span | null } => {
    if (c.plantedDate) {
      // The frost that ends a continuous cropper is the one of its own year, not of today's.
      const own = { ...season, now: toDate(c.plantedDate) ?? today };
      const st = standing(c, plant, own);
      if (!st.start) return { raising: null, stand: null, harvest: null };
      const end = st.end ?? new Date(Math.max(y1, st.start.getTime()) + 1);
      const r = raisingStart(c, plant);
      const h = plantedHarvestWindow(plant, [c.plantedDate], own);
      const hs = h && { start: new Date(Math.max(h.start.getTime(), st.start.getTime())), end: new Date(Math.min(h.end.getTime(), end.getTime())) };
      return {
        raising: r ? { start: r, end: st.start } : null,
        stand: st.end ? { start: st.start, end } : { start: st.start, end, open: true },
        harvest: hs && hs.end > hs.start ? hs : null,
      };
    }
    const w = windowsOf(plant);
    const get = (p: PhaseWindow["phase"]) => w.find((x) => x.phase === p) ?? null;
    const indoors = get("sowIndoors"), transplant = get("transplant"), outdoors = get("sowOutdoors"), harvest = get("harvest");
    const startD = transplant?.start ?? outdoors?.start ?? null;
    // Without any season window (perennials) the crop stands all year.
    const stand = startD && harvest ? { start: startD, end: harvest.end } : !startD && !harvest ? { start: new Date(y0), end: new Date(y1) } : null;
    return {
      raising: indoors && transplant && indoors.start < transplant.start ? { start: indoors.start, end: transplant.start } : null,
      stand: stand ?? (harvest ? { start: harvest.start, end: harvest.end } : startD ? { start: startD, end: new Date(y1) } : null),
      harvest: harvest ? { start: harvest.start, end: harvest.end } : null,
    };
  };

  type Acc = Omit<TimelineRow, "dated"> & { planted: string[]; own: CellPlanting[] };
  const rows = new Map<string, Acc>();
  // Adds a part, joining it with every part it overlaps or touches.
  const add = (list: Seg[], s: Seg | undefined): Seg[] => {
    if (!s) return list;
    const joined: Seg = { ...s };
    const rest = list.filter((o) => {
      if (o.to < joined.from || o.from > joined.to) return true;
      joined.from = Math.min(joined.from, o.from);
      joined.to = Math.max(joined.to, o.to);
      if (o.start < joined.start) joined.start = o.start;
      if (o.end > joined.end) joined.end = o.end;
      if (o.open) joined.open = true;
      return false;
    });
    return [...rest, joined].sort((a, b) => a.from - b.from);
  };

  for (const c of expandGroups(bed, plantMap, gridCellSizeCm).cells) {
    const plant = plantMap.get(c.plantId);
    if (!plant) continue;
    const variety = c.variety?.trim() || undefined;
    const key = `${plant.id}|${variety ?? ""}`;
    const row = rows.get(key) ?? { key, plantId: plant.id, variety, plant, count: 0, pos: refOf(bed, isMember(c) ? c.memberOf : c), window: null, raising: [], stand: [], harvest: [], runsOn: false, planted: [], own: [] };
    row.count += plantCount(c, plant, bed, gridCellSizeCm);
    if (c.plantedDate) row.planted.push(c.plantedDate);
    row.own.push(c);
    const s = spansOf(c, plant);
    const r = seg(s.raising), st = seg(s.stand), h = seg(s.harvest);
    row.raising = add(row.raising, r?.seg);
    row.stand = add(row.stand, st?.seg);
    row.harvest = add(row.harvest, h?.seg);
    row.runsOn ||= !!(st?.runsOn || h?.runsOn);
    rows.set(key, row);
  }

  return [...rows.values()]
    .map(({ planted, own, ...r }) => {
      // Real planting dates win (as in the harvest log): earliest planting + min days … latest + max days.
      const byDates = plantedHarvestWindow(r.plant, planted, season) !== null;
      const h = windowsOf(r.plant).find((x) => x.phase === "harvest");
      // Cleared everywhere: the season's window ends there too.
      const cleared = own.every((c) => c.clearedDate) ? own.map((c) => c.clearedDate!).sort().at(-1) : undefined;
      const window = byDates ? standingHarvestWindow(r.plant, own, season) : h ? cutAtClearing({ start: h.start, end: h.end }, cleared) : null;
      return { ...r, dated: planted.length > 0, window };
    })
    // Crops without a seasonal window (perennials) go last.
    .sort((a, b) => (a.window?.start.getTime() ?? Infinity) - (b.window?.start.getTime() ?? Infinity) || a.key.localeCompare(b.key));
}

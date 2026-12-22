import type { CellPlanting } from "@/types/garden";
import type { SeasonChain, Span } from "@/lib/sequence";

/** One crop per plant, variety and planting date: rows sown together (lamb's lettuce in three rows) count once. */
export function dedupeChain(ch: SeasonChain): SeasonChain {
  const once = (list: CellPlanting[]) => {
    const seen = new Set<string>();
    return list.filter((c) => {
      const k = `${c.plantId}|${c.variety ?? ""}|${c.plantedDate ?? ""}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  return { main: ch.main, before: once(ch.before), after: once(ch.after) };
}

/**
 * "Kartoffel Glorietta 24.04.–15.07. → Feldsalat ab 04.09.": a cleared crop with both dates, one with a computed
 * end with its start only (`from` builds "ab …"), an undated one with its name only.
 */
export function chainTitle(ch: SeasonChain, spanOf: (c: CellPlanting) => Span, name: (c: CellPlanting) => string, day: (d: Date) => string, from: (date: string) => string): string {
  const part = (c: CellPlanting) => {
    const s = spanOf(c);
    if (!s.start) return name(c);
    if (c.clearedDate && s.end) return `${name(c)} ${day(s.start)}–${day(s.end)}`;
    return `${name(c)} ${from(day(s.start))}`;
  };
  return [...ch.before, ch.main, ...ch.after].map(part).join(" → ");
}

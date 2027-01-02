import { normalizeSearch } from "@/lib/searchText";
import type { SeedItem } from "@/types/seed";

/**
 * Whether a seed entry fits the search: every typed word occurs in the plant's shown
 * name, the variety, the shop or the notes ("tomato ox" finds "Tomato · Oxheart").
 * An empty search matches everything.
 */
export function matchesSeedSearch(seed: Pick<SeedItem, "variety" | "shopName" | "notes">, plantName: string, query: string): boolean {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = normalizeSearch([plantName, seed.variety, seed.shopName, seed.notes].filter(Boolean).join("\n"));
  return words.every((w) => text.includes(w));
}

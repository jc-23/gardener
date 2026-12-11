import type { SeedItem } from "@/types/seed";

/**
 * Whether a seed entry fits the search: its plant's shown name, variety, shop or notes.
 * `query` comes trimmed and lower-cased (as in the plant list); empty matches everything.
 */
export function matchesSeedSearch(seed: Pick<SeedItem, "variety" | "shopName" | "notes">, plantName: string, query: string): boolean {
  if (!query) return true;
  return [plantName, seed.variety, seed.shopName, seed.notes].some((text) => text?.toLocaleLowerCase().includes(query));
}

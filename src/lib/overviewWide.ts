import type { Bed } from "@/types/garden";

/** The widest a bed's miniature gets in one overview card. */
export const MINI_WIDTH_PX = 300;
/** The gap between overview cards (`gap-4`). */
const CARD_GAP_PX = 16;

/**
 * Beds that take two columns in the overview: more than 1.5 times as wide as the narrowest bed. Their miniature
 * then keeps roughly the scale of the others instead of shrinking its cells to fit one card.
 */
export function wideBeds(beds: readonly Pick<Bed, "id" | "width">[]): Set<string> {
  if (beds.length < 2) return new Set();
  const narrowest = Math.min(...beds.map((b) => b.width));
  return new Set(beds.filter((b) => b.width > narrowest * 1.5).map((b) => b.id));
}

/** The widest a miniature may get: one card, or two cards and the gap between them. */
export function miniMaxWidth(wide: boolean): number {
  return wide ? 2 * MINI_WIDTH_PX + CARD_GAP_PX : MINI_WIDTH_PX;
}

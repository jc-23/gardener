import type { Bed } from "@/types/garden";

/** The widest a bed's miniature gets in one overview card. */
export const MINI_WIDTH_PX = 300;
/** The gap between overview cards (`gap-4`). */
const CARD_GAP_PX = 16;

/**
 * Beds that take two columns in the overview: wider than long (Tobi 12.12.2026, before: 1.5 times the narrowest bed,
 * which made every bed wider than an 80-cm one span). A long bed fills one card by its height anyway; a wide one would
 * shrink its cells to fit one card. Width and height share a cell size, so cells compare like cm.
 */
export function wideBeds(beds: readonly Pick<Bed, "id" | "width" | "height">[]): Set<string> {
  return new Set(beds.filter((b) => b.width > b.height).map((b) => b.id));
}

/** The widest a miniature may get: one card, or two cards and the gap between them. */
export function miniMaxWidth(wide: boolean): number {
  return wide ? 2 * MINI_WIDTH_PX + CARD_GAP_PX : MINI_WIDTH_PX;
}

/** Frame of a miniature: `p-1` on both sides, `gap-0.5` between grid cells (free beds have none). */
const MINI_PAD_PX = 8;
const MINI_GAP_PX = 2;

/** Cell size of a miniature that fits the given width (and height, if measured); grid beds 14-40 px, free beds 3-40 px. */
export function miniCellPx(
  bed: { width: number; height: number },
  maxWidth: number,
  maxHeight?: number,
  free = false,
): number {
  const gap = free ? 0 : MINI_GAP_PX;
  const fit = (avail: number, n: number) => Math.floor((avail - MINI_PAD_PX - gap * (n - 1)) / n);
  let cell = fit(maxWidth, bed.width);
  if (maxHeight !== undefined) cell = Math.min(cell, fit(maxHeight, bed.height));
  // Grid beds keep 14 px: season badges take half a cell and need that much.
  return Math.max(free ? 3 : 14, Math.min(40, cell));
}

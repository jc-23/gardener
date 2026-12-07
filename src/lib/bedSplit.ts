import { useCallback, useState } from "react";
import { safeLocalStorage } from "@/lib/persistStorage";

/**
 * Share of the bed card the bed takes next to its figures (long beds on a wide
 * card), set with the divider. Stored per browser only: a phone and a desk screen
 * want different splits, so it is neither in the store nor in the sync.
 */
export const BED_SPLIT_KEY = "gardener-bed-split";
/** The bed gets at least this share of the card (percent). */
export const BED_SPLIT_MIN = 20;
/** The figures keep at least this width (16rem). */
export const PANE_MIN_PX = 256;

/** The stored share in percent (0–100), or null for the default layout. */
export function readBedSplit(): number | null {
  const raw = safeLocalStorage.getItem(BED_SPLIT_KEY);
  if (typeof raw !== "string") return null;
  const n = Number(raw);
  return Number.isFinite(n) && raw.trim() !== "" ? Math.min(100, Math.max(0, n)) : null;
}

/** Stores the share; null goes back to the default layout. */
export function writeBedSplit(pct: number | null): void {
  if (pct === null) void safeLocalStorage.removeItem(BED_SPLIT_KEY);
  else void safeLocalStorage.setItem(BED_SPLIT_KEY, String(pct));
}

/** The share within its limits for a card of `cardPx` width: bed ≥ 20 %, figures ≥ 256 px. */
export function clampBedSplit(pct: number, cardPx: number): number {
  const max = cardPx > 0 ? 100 - (PANE_MIN_PX / cardPx) * 100 : 100;
  return Math.round(Math.max(BED_SPLIT_MIN, Math.min(Math.max(BED_SPLIT_MIN, max), pct)));
}

/** The stored share and a setter that stores it. */
export function useBedSplit(): [number | null, (pct: number | null) => void] {
  const [share, setShare] = useState(readBedSplit);
  const set = useCallback((pct: number | null) => {
    writeBedSplit(pct);
    setShare(pct);
  }, []);
  return [share, set];
}

/** Bed and figures stand side by side from a 42rem card (`@2xl`): same test as the container query. */
export function splitIsWide(widthPx: number, rootFontPx: number): boolean {
  return widthPx >= 42 * rootFontPx;
}

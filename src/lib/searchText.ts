/**
 * Text for searching: "Gemüse" matches "gemuse", "Großmann" matches "grossmann".
 * ß, ø and æ have no decomposition under NFD, so they are folded by hand first.
 */
export const normalizeSearch = (s: string) => s
  .toLocaleLowerCase()
  .replace(/ß/g, "ss").replace(/ø/g, "o").replace(/æ/g, "ae")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Where a position in `normalizeSearch(raw)` lies in `raw`: the smallest raw index whose
 * folded prefix reaches `foldedIndex`. Folding changes lengths ("ß" → "ss", and combining
 * accents vanish), so an index found in folded text must be mapped before slicing the raw one.
 */
export function foldedIndexToRaw(raw: string, foldedIndex: number): number {
  let folded = 0;
  let i = 0;
  while (i < raw.length && folded < foldedIndex) {
    const ch = String.fromCodePoint(raw.codePointAt(i)!);
    folded += normalizeSearch(ch).length;
    i += ch.length;
  }
  return i;
}

/** A match of `query` in `raw`, compared folded, as a raw [start, end) range; null if none. */
export function foldedMatch(raw: string, query: string): [number, number] | null {
  const q = normalizeSearch(query);
  if (!q) return null;
  const at = normalizeSearch(raw).indexOf(q);
  if (at < 0) return null;
  return [foldedIndexToRaw(raw, at), foldedIndexToRaw(raw, at + q.length)];
}

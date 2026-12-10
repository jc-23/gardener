/**
 * Typed dates for the date fields. Every app language writes the day before the month (de-DE, en-GB, es-ES, fr-FR),
 * so a typed date is day–month(–year), or ISO.
 */

const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
// Day and month, optionally a year of 2 or 4 digits; ".", ",", "-", "/" or spaces between (a German phone keypad has
// a comma, no full stop); a trailing separator is fine.
const DMY = /^(\d{1,2})[.,\-/\s]+(\d{1,2})(?:[.,\-/\s]+(\d{2}|\d{4})?)?[.,\s]*$/;

const pad = (n: number) => String(n).padStart(2, "0");

function isoOf(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** ISO date of a typed text; "" when empty (no date), null when not a date. Without a year: `fallbackYear`. */
export function parseDateInput(text: string, fallbackYear: number): string | null {
  const s = text.trim();
  if (!s) return "";
  const iso = ISO.exec(s);
  if (iso) return isoOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const dmy = DMY.exec(s);
  if (!dmy) return null;
  const y = dmy[3] === undefined ? fallbackYear : dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
  return isoOf(y, Number(dmy[2]), Number(dmy[1]));
}

/** A typed date that cannot grow any more: taken over while typing (a 2-digit year might still become 4). */
export function isCompleteDateInput(text: string): boolean {
  const s = text.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) || /^\d{1,2}[.,\-/\s]+\d{1,2}[.,\-/\s]+\d{4}$/.test(s);
}

/** What the field shows for editing: "05.07.2026", or "18.05." for a date that recurs every year. */
export function editText(iso: string, display: "date" | "dayMonth"): string {
  const m = ISO.exec(iso);
  if (!m) return "";
  const dm = `${pad(Number(m[3]))}.${pad(Number(m[2]))}.`;
  return display === "dayMonth" ? dm : `${dm}${m[1]}`;
}

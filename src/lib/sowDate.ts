/**
 * Sowing and planting dates typed as day and month, stored as weeks relative
 * to the last frost (the plant data keeps weeks, so every calculation stays as it is).
 */
import { addDays, differenceInCalendarDays, parseISO } from "date-fns";

/** Typed dates further from the frost than this are capped. */
export const SOW_WEEKS_LIMIT = 26;

const DAY_MONTH = /^(\d{1,2})\s*[./\-\s]\s*(\d{1,2})\s*\.?$/;

/** "10.03.", "10.3", "10/03", "1 4" in the given year; null for empty, malformed or non-existent dates. */
export function parseDayMonth(text: string, year: number): Date | null {
  const match = DAY_MONTH.exec(text.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]) - 1;
  const date = new Date(year, month, day);
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day ? date : null;
}

/** Whole weeks from the last frost (negative = before), capped at ±26. */
export function weeksFromDate(date: Date, frostISO: string): number {
  const weeks = Math.round(differenceInCalendarDays(date, parseISO(frostISO)) / 7);
  return Math.max(-SOW_WEEKS_LIMIT, Math.min(SOW_WEEKS_LIMIT, weeks)) || 0;
}

/** The date a week offset stands for, in the frost's year. */
export function dateFromWeeks(weeks: number, frostISO: string): Date {
  return addDays(parseISO(frostISO), weeks * 7);
}

/** "09.03." */
export function formatDayMonth(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(date.getDate())}.${two(date.getMonth() + 1)}.`;
}

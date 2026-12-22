/** Number fields of the plant detail dialogs: decimal comma allowed, empty = no value. */
const NUMBER = /^\d+(?:[.,]\d+)?$/;

/** The typed number if it lies in [min, max]; null for empty; "invalid" otherwise. */
export function parseNumberInput(text: string, min: number, max: number): number | null | "invalid" {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!NUMBER.test(trimmed)) return "invalid";
  const n = Number(trimmed.replace(",", "."));
  return n >= min && n <= max ? n : "invalid";
}

/** A stored number as the field shows it ("2,5"); missing = "". */
export function formatNumberInput(n: number | undefined): string {
  return typeof n === "number" && Number.isFinite(n) ? String(n).replace(".", ",") : "";
}

/**
 * Units that may end a form label in brackets ("Beethöhe (cm)"). Only these are
 * split off and shown inside the field; any other bracket ("(bio)", "(N)")
 * stays part of the label. Collected from the locale files (de/en/es/fr).
 */
const UNITS = new Set([
  "cm", "mm", "m", "m²", "g", "kg", "lb", "oz", "l", "ml", "ppm", "%", "°C", "°F", "€", "€/kg", "€/l",
  // de
  "Liter", "Tage", "Wochen", "Wochen früher", "Jahre", "Min.", "€ pro Stück",
  // en
  "liters", "litres", "days", "weeks", "weeks earlier", "years", "min", "€ each",
  // es
  "litros", "días", "semanas", "semanas de adelanto", "años", "€ por unidad",
  // fr
  "litres", "jours", "semaines", "semaines d'avance", "ans", "€ pièce",
]);

/** Splits "Beethöhe (cm)" into the label text and its known unit, else null. */
export function splitUnit(label: string): { text: string; unit: string } | null {
  const m = /^(.*\S)\s*\(([^()]+)\)\s*$/.exec(label);
  if (!m || !UNITS.has(m[2].trim())) return null;
  return { text: m[1], unit: m[2].trim() };
}

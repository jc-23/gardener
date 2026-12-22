import { describe, it, expect } from "vitest";
import { splitUnit } from "@/lib/fieldUnit";

describe("splitUnit", () => {
  it.each([
    ["Beethöhe (cm)", "Beethöhe", "cm"],
    ["Kosten (€)", "Kosten", "€"],
    ["Preis (€/kg)", "Preis", "€/kg"],
    ["Ernte ab (Tage)", "Ernte ab", "Tage"],
    ["Vorziehen (Wochen früher)", "Vorziehen", "Wochen früher"],
    ["Menge (liters)", "Menge", "liters"],
    ["Semis (semaines d'avance)", "Semis", "semaines d'avance"],
    ["Duración (días)", "Duración", "días"],
    ["Temperatura (°C)", "Temperatura", "°C"],
    ["Fläche (m²)", "Fläche", "m²"],
    ["Gewicht (kg)  ", "Gewicht", "kg"],
  ])("splits %s", (label, text, unit) => {
    expect(splitUnit(label)).toEqual({ text, unit });
  });

  it.each(["Behandlung (bio)", "Stickstoff (N)", "Name (Kopie)", "Kosten (optional)", "Beethöhe", "(cm)", "", "Wert (cm) extra"])(
    "leaves %j alone",
    (label) => {
      expect(splitUnit(label)).toBeNull();
    },
  );
});

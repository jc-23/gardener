export type PlantFamily =
  | "solanaceae"    // Nachtschattengewächse: Tomate, Paprika, Kartoffel
  | "cucurbitaceae" // Kürbisgewächse: Zucchini, Gurke, Kürbis
  | "fabaceae"      // Hülsenfrüchte: Bohne, Erbse
  | "brassicaceae"  // Kreuzblütler: Kohl, Brokkoli, Kohlrabi, Radieschen
  | "apiaceae"      // Doldenblütler: Karotte, Sellerie, Fenchel, Petersilie, Dill
  | "amaryllidaceae"// Lauchgewächse: Zwiebel, Knoblauch, Lauch, Schnittlauch
  | "asteraceae"    // Korbblütler: Kopfsalat, Sonnenblume
  | "chenopodiaceae"// Gänsefußgewächse: Spinat, Rote Bete, Mangold
  | "poaceae"       // Süßgräser: Mais
  | "lamiaceae"     // Lippenblütler: Basilikum, Minze, Rosmarin, Thymian
  | "rosaceae"      // Rosengewächse: Erdbeere, Himbeere
  | "ericaceae"     // Heidekrautgewächse: Heidelbeere
  | "grossulariaceae" // Stachelbeergewächse: Johannisbeere, Stachelbeere
  | "caprifoliaceae" // Geißblattgewächse (früher Baldriangewächse): Feldsalat
  | "malvaceae"     // Malvengewächse: Sommermalve, Mauretanische Malve
  | "boraginaceae"  // Raublattgewächse: Borretsch
  | "urticaceae"    // Brennnesselgewächse: Brennnessel
  | "papaveraceae"  // Mohngewächse: Kalifornischer Mohn
  | "polygonaceae"  // Knöterichgewächse: Rhabarber
  | "other";

export const plantFamilyMap: Record<string, PlantFamily> = {
  tomato: "solanaceae",
  pepper: "solanaceae",
  potato: "solanaceae",
  zucchini: "cucurbitaceae",
  cucumber: "cucurbitaceae",
  pumpkin: "cucurbitaceae",
  bean: "fabaceae",
  pea: "fabaceae",
  cabbage: "brassicaceae",
  broccoli: "brassicaceae",
  cauliflower: "brassicaceae",
  kohlrabi: "brassicaceae",
  kale: "brassicaceae",
  radish: "brassicaceae",
  turnip: "brassicaceae",
  carrot: "apiaceae",
  celery: "apiaceae",
  fennel: "apiaceae",
  parsley: "apiaceae",
  dill: "apiaceae",
  onion: "amaryllidaceae",
  garlic: "amaryllidaceae",
  leek: "amaryllidaceae",
  chives: "amaryllidaceae",
  lettuce: "asteraceae",
  sunflower: "asteraceae",
  spinach: "chenopodiaceae",
  beetroot: "chenopodiaceae",
  chard: "chenopodiaceae",
  corn: "poaceae",
  basil: "lamiaceae",
  mint: "lamiaceae",
  rosemary: "lamiaceae",
  thyme: "lamiaceae",
  strawberry: "rosaceae",
  raspberry: "rosaceae",
  blueberry: "ericaceae",
  currant: "grossulariaceae",
  gooseberry: "grossulariaceae",
  eggplant: "solanaceae",
  arugula: "brassicaceae",
  squash: "cucurbitaceae",
  asparagus: "other",
  lambs_lettuce: "caprifoliaceae", // Feldsalat: Geißblattgewächse (früher Baldriangewächse), fruchtfolgeneutral
  winter_purslane: "other", // Winterportulak: Quellkrautgewächse (Montiaceae), fruchtfolgeneutral
  pak_choi: "brassicaceae",
  endive: "asteraceae",
  chamomile: "asteraceae",
  annual_mallow: "malvaceae",
  mauritanian_mallow: "malvaceae",
  land_cress: "brassicaceae",
  herb_fennel: "apiaceae",
  garden_cress: "brassicaceae",
  sage: "lamiaceae",
  clary_sage: "lamiaceae",
  asian_greens: "brassicaceae",
  borage: "boraginaceae",
  nettle: "urticaceae",
  california_poppy: "papaveraceae",
  cornflower: "asteraceae",
  rhubarb: "polygonaceae",
  melon: "cucurbitaceae",
  marigold: "asteraceae",
  calendula: "asteraceae",
  palm_kale: "brassicaceae",
  leaf_lettuce: "asteraceae",
};

/**
 * Muted categorical palette (mid lightness, low chroma) that reads on white
 * and on the dark surface alike. Neighbours in the rotation order get clearly
 * different hues; meaning is always repeated in text next to the swatch.
 */
export const familyColors: Record<PlantFamily, string> = {
  solanaceae: "#c0675c",
  cucurbitaceae: "#c9a54e",
  fabaceae: "#8f7fb8",
  brassicaceae: "#5c8fab",
  apiaceae: "#d38b5d",
  amaryllidaceae: "#98a65f",
  asteraceae: "#5fa384",
  chenopodiaceae: "#a95f80",
  poaceae: "#b3a387",
  lamiaceae: "#6f9c9c",
  rosaceae: "#d0919b",
  ericaceae: "#6c7fb5",
  grossulariaceae: "#8b6a8f",
  caprifoliaceae: "#7fa86a",
  malvaceae: "#c27aa8",
  boraginaceae: "#5f86c4",
  urticaceae: "#6b8f4e",
  papaveraceae: "#d4804a",
  polygonaceae: "#a8645a",
  other: "#a6a297",
};

export const familyNameKeys: Record<PlantFamily, { de: string; en: string }> = {
  solanaceae: { de: "Nachtschattengewächse", en: "Nightshades" },
  cucurbitaceae: { de: "Kürbisgewächse", en: "Cucurbits" },
  fabaceae: { de: "Hülsenfrüchte", en: "Legumes" },
  brassicaceae: { de: "Kreuzblütler", en: "Brassicas" },
  apiaceae: { de: "Doldenblütler", en: "Umbellifers" },
  amaryllidaceae: { de: "Lauchgewächse", en: "Alliums" },
  asteraceae: { de: "Korbblütler", en: "Composites" },
  chenopodiaceae: { de: "Gänsefußgewächse", en: "Amaranths" },
  poaceae: { de: "Süßgräser", en: "Grasses" },
  lamiaceae: { de: "Lippenblütler", en: "Mints" },
  rosaceae: { de: "Rosengewächse", en: "Rose family" },
  ericaceae: { de: "Heidekrautgewächse", en: "Heathers" },
  grossulariaceae: { de: "Stachelbeergewächse", en: "Gooseberry family" },
  caprifoliaceae: { de: "Geißblattgewächse (Feldsalat)", en: "Honeysuckle family (lamb's lettuce)" },
  malvaceae: { de: "Malvengewächse", en: "Mallow family" },
  boraginaceae: { de: "Raublattgewächse", en: "Borage family" },
  urticaceae: { de: "Brennnesselgewächse", en: "Nettle family" },
  papaveraceae: { de: "Mohngewächse", en: "Poppy family" },
  polygonaceae: { de: "Knöterichgewächse", en: "Knotweed family" },
  other: { de: "Sonstige", en: "Other" },
};

// Recommended rotation order: heavy feeders -> medium -> light/legumes -> rest
export const rotationGroups = [
  { families: ["solanaceae", "cucurbitaceae"] as PlantFamily[], label: { de: "Starkzehrer", en: "Heavy feeders" } },
  { families: ["brassicaceae", "apiaceae", "asteraceae"] as PlantFamily[], label: { de: "Mittelzehrer", en: "Medium feeders" } },
  { families: ["chenopodiaceae", "amaryllidaceae"] as PlantFamily[], label: { de: "Schwachzehrer", en: "Light feeders" } },
  { families: ["fabaceae"] as PlantFamily[], label: { de: "Bodenverbesserer", en: "Soil improvers" } },
];

/**
 * Family of any plant: the family set in the plant form (custom plants and edited
 * catalogue plants), otherwise the catalogue mapping, otherwise "other".
 */
export function familyOf(plantId: string, plant?: { family?: PlantFamily }): PlantFamily {
  return plant?.family ?? plantFamilyMap[plantId] ?? "other";
}

/**
 * Cultivation break per family in years: a family that stood on a spot in year Y is fine there again from
 * Y + N. Mild on purpose (mixed cropping); longer only where pathogens form resting spores (brassicas:
 * clubroot). 0 = no break. Values: docs/2026-12-11-fruchtfolge-werte.md (Tobi 11.12.2026).
 */
const DEFAULT_PAUSE_YEARS = 2;
// "other" is a catch-all, not a family: no break (Tobi 11.12.2026).
const FAMILY_PAUSE_YEARS: Partial<Record<PlantFamily, number>> = { brassicaceae: 4, poaceae: 0, caprifoliaceae: 0, other: 0 };
/** Plants that differ from their family: pea (fusarium wilt) longer; companion flowers none. */
const PLANT_PAUSE_YEARS: Record<string, number> = {
  pea: 4,
  marigold: 0, calendula: 0, cornflower: 0, chamomile: 0, california_poppy: 0, annual_mallow: 0, mauritanian_mallow: 0, borage: 0,
};

export function familyPauseYears(f: PlantFamily): number {
  return FAMILY_PAUSE_YEARS[f] ?? DEFAULT_PAUSE_YEARS;
}

/** Cultivation break of a plant in years (0 = none): its own exception, else its family's. */
export function pauseYearsOf(plantId: string, plant?: { family?: PlantFamily }): number {
  return PLANT_PAUSE_YEARS[plantId] ?? familyPauseYears(familyOf(plantId, plant));
}

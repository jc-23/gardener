/**
 * Text for searching: "Gemüse" matches "gemuse", "Großmann" matches "grossmann".
 * ß, ø and æ have no decomposition under NFD, so they are folded by hand first.
 */
export const normalizeSearch = (s: string) => s
  .toLocaleLowerCase()
  .replace(/ß/g, "ss").replace(/ø/g, "o").replace(/æ/g, "ae")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

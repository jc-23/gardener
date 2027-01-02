/** Text for searching: "Gemüse" matches "gemuse", "Tomate" matches "tomaten". */
export const normalizeSearch = (s: string) => s.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { blockedFor, copiedPartners, partnerEntries } from "@/lib/partners";

const all = plantsData as Plant[];
const garlic = all.find((p) => p.id === "garlic")!;

describe("partnerEntries", () => {
  // Katalog: Knoblauch nennt Erdbeere gut (und umgekehrt), Bohne ungünstig (und umgekehrt);
  // Spargel nennt Knoblauch ungünstig, Knoblauch nennt Spargel nicht; Kartoffel nennt Knoblauch gut.
  const e = partnerEntries(garlic, all);
  it("marks own entries and the plants that name the pair from their side", () => {
    expect(e.good.find((x) => x.id === "strawberry")).toMatchObject({ own: true, from: ["strawberry"] });
    expect(e.good.find((x) => x.id === "potato")).toMatchObject({ own: false, from: ["potato"] });
    expect(e.bad.find((x) => x.id === "asparagus")).toMatchObject({ own: false, from: ["asparagus"] });
    expect(e.bad.find((x) => x.id === "bean")).toMatchObject({ own: true, from: ["bean"] });
  });
  it("leaves out the plant itself and unknown ids; good wins over bad", () => {
    const odd = { ...garlic, companions: [...garlic.companions, "garlic", "gone"], antagonists: [...garlic.antagonists, "tomato"] };
    const x = partnerEntries(odd, all.map((p) => (p.id === "garlic" ? odd : p)));
    expect(x.good.map((g) => g.id)).not.toContain("garlic");
    expect(x.good.map((g) => g.id)).not.toContain("gone");
    expect(x.bad.map((b) => b.id)).not.toContain("tomato");
  });
  it("blocks a plant already on the other side, own or from the other plant", () => {
    expect(blockedFor("good", "asparagus", e, garlic.companions, garlic.antagonists)).toBe(true);
    expect(blockedFor("bad", "tomato", e, garlic.companions, garlic.antagonists)).toBe(true);
    expect(blockedFor("bad", "lambs_lettuce", e, garlic.companions, garlic.antagonists)).toBe(false);
  });
});

describe("copiedPartners", () => {
  it("a copy names both sides itself: nobody else knows its id", () => {
    const { companions, antagonists } = copiedPartners(garlic, all);
    expect(companions).toEqual(expect.arrayContaining([...garlic.companions, "potato"]));
    expect(antagonists).toEqual(expect.arrayContaining([...garlic.antagonists, "asparagus"]));
    expect(companions.filter((id) => antagonists.includes(id) || id === "garlic")).toEqual([]);
  });
});

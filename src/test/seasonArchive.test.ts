import { describe, it, expect } from "vitest";
import { bedHarvests, neighbourSeasons, pastSeasons, seasonDay } from "@/lib/seasonArchive";
import type { SeasonArchive } from "@/types/garden";
import type { HarvestEntry } from "@/types/harvest";

const archive = (season: string, archivedAt = "2026-12-01T00:00:00.000Z", gardenId = "g"): SeasonArchive => ({ season, gardenId, gardenName: "G", beds: [], archivedAt });
const garden = { id: "g", season: "2027" };

describe("pastSeasons", () => {
  it("newest season first, only this garden's", () => {
    const got = pastSeasons([archive("2024"), archive("2026"), archive("2025"), archive("2023", undefined, "other")], garden);
    expect(got.map((a) => a.season)).toEqual(["2026", "2025", "2024"]);
  });
  it("several archives of one year: the latest one counts, whatever their order", () => {
    const late = archive("2026", "2026-12-12T08:00:00.000Z"), early = archive("2026", "2026-12-08T08:00:00.000Z");
    expect(pastSeasons([late, early], garden)).toEqual([late]);
    expect(pastSeasons([early, late], garden)).toEqual([late]);
  });
  it("the running season is not a past one", () => {
    expect(pastSeasons([archive("2027"), archive("2026")], garden).map((a) => a.season)).toEqual(["2026"]);
  });
});

describe("pastSeasons, odd data", () => {
  it("an archive whose season is no year cannot be shown", () => {
    expect(pastSeasons([archive("Sommer"), archive(""), archive("2026")], garden).map((a) => a.season)).toEqual(["2026"]);
  });
});

describe("seasonDay", () => {
  it("is the last day of the season", () => {
    const d = seasonDay("2026");
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 31]);
  });
});

describe("neighbourSeasons", () => {
  it("the season before and after in the list", () => {
    const all = ["2027", "2026", "2024"];
    expect(neighbourSeasons(all, "2026")).toEqual({ older: "2024", newer: "2027" });
    expect(neighbourSeasons(all, "2024")).toEqual({ older: null, newer: "2026" });
    expect(neighbourSeasons(all, "2027")).toEqual({ older: "2026", newer: null });
  });
});

describe("bedHarvests", () => {
  const h = (over: Partial<HarvestEntry>): HarvestEntry => ({ id: "1", gardenId: "g", bedId: "b", plantId: "zucchini", date: "2026-07-25", weightGrams: 1000, ...over });
  it("sums this bed's harvests of the season per crop, heaviest first", () => {
    const got = bedHarvests([
      h({ plantId: "cucumber", weightGrams: 500, count: 3 }), h({}), h({ date: "2026-08-29", weightGrams: 2500 }),
      h({ date: "2027-01-02" }), h({ date: "2025-12-31" }), h({ bedId: "c" }), h({ gardenId: "x" }),
    ], "g", "b", "2026");
    expect(got).toEqual([{ plantId: "zucchini", weightGrams: 3500, count: 0 }, { plantId: "cucumber", weightGrams: 500, count: 3 }]);
  });
  it("only counted harvests stay", () => {
    expect(bedHarvests([h({ weightGrams: undefined, count: 4 })], "g", "b", "2026")).toEqual([{ plantId: "zucchini", weightGrams: 0, count: 4 }]);
  });
});

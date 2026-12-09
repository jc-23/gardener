import { describe, it, expect } from "vitest";
import { isGroup, memberCounts, milpaSettings, newMilpaGroup } from "@/lib/plantGroup";
import { decodeGardenFromUrl, importTemplateToStore } from "@/lib/sharing";
import { cropIdsAt } from "@/lib/sequence";
import type { CellPlanting, Garden } from "@/types/garden";

const milpa = (settings: object = {}): CellPlanting => ({
  cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 50, group: { ...newMilpaGroup(), settings },
});

describe("final review: plant group values stay sensible", () => {
  it("#1 tiny distances fall back to floors: no 60 000 corn on 120 × 500 cm", () => {
    expect(milpaSettings({ settings: { cornInRowCm: 1, cornRowsCm: 1, squashCm: 1, beansPerCorn: 50 } })).toEqual({ cornInRowCm: 10, cornRowsCm: 20, squashCm: 30, beansPerCorn: 10 });
    const corn = memberCounts(milpa({ cornInRowCm: 1, cornRowsCm: 1 }), 10).find((m) => m.member.role === "corn")!.count;
    expect(corn).toBeLessThanOrEqual(6 * 50);
  });

  it("#6 a group whose members are no list is no group (corrupt backup)", () => {
    expect(isGroup({ kind: "group", group: { type: "milpa", members: "x" } as never })).toBe(false);
    expect(isGroup({ kind: "group", group: { type: "milpa" } as never })).toBe(false);
  });

  it("#3 a link's negative offset becomes 0", () => {
    const json = JSON.stringify({ v: 1, name: "G", beds: [{ name: "B", w: 12, h: 50, env: "outdoor_bed", layout: "free", cellSizeCm: 10, cells: [
      [0, 0, "corn", { k: "group", sx: 12, sy: 15, g: { t: "milpa", m: [["corn", "corn"], ["bean", "bean", "", -30], ["squash", "pumpkin"]] } }],
    ] }] });
    const t = decodeGardenFromUrl(btoa(unescape(encodeURIComponent(json))))!;
    const out: CellPlanting[] = [];
    const bed = { id: "b", name: "B", x: 0, y: 0, width: 12, height: 50, layout: "free" as const, cellSizeCm: 10, environmentType: "outdoor_bed" as const, cells: [] };
    importTemplateToStore(t, () => "n", () => {}, (_g, _b, c) => { out.push(c); }, () => ({ gardens: [{ id: "n", name: "x", season: "2026", createdAt: "", updatedAt: "", beds: [bed] } as Garden] }));
    expect(out[0].group!.members[1].delayDays).toBe(0);
  });

  it("#2 the sowing agenda sees bean and squash in a milpa bed", () => {
    const ids = cropIdsAt({ cells: [milpa()] }, () => ({ start: null, end: null }), new Date(2026, 5, 1));
    expect(ids.sort()).toEqual(["bean", "corn", "pumpkin"]);
  });
});

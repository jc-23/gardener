import { describe, it, expect } from "vitest";
import { decodeGardenFromUrl, encodeGardenToUrl, importTemplateToStore } from "@/lib/sharing";
import { buildExportData } from "@/lib/dataExport";
import { importAllData } from "@/lib/dataImport";
import { useStore } from "@/store";
import { normalizeFreeBedEdges } from "@/lib/blocks";
import type { Bed, CellPlanting, Garden, PlantGroup } from "@/types/garden";

const base = { id: "g", season: "2027", createdAt: "x", updatedAt: "x" };
const group = (): PlantGroup => ({
  type: "milpa",
  members: [
    { role: "corn", plantId: "corn", variety: "Cinema" },
    { role: "bean", plantId: "bean", variety: "Neckarkönigin", delayDays: 28 },
    { role: "squash", plantId: "pumpkin", variety: "Uchiki Kuri" },
    { role: "squash", plantId: "squash", variety: "Muscade de Provence", delayDays: 7 },
  ],
  settings: { beansPerCorn: 2, squashCm: 120 },
});
const milpa = (over: Partial<CellPlanting> = {}): CellPlanting => ({
  cellX: 0, cellY: 5, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 30, group: group(), ...over,
});
const bedWith = (cells: CellPlanting[]): Bed => ({
  id: "b6", name: "Beet 6", x: 0, y: 0, width: 12, height: 50, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells,
});

function viaLink(bed: Bed): CellPlanting[] {
  const t = decodeGardenFromUrl(encodeGardenToUrl({ ...base, name: "G", beds: [bed] }))!;
  const gardens: Garden[] = [];
  importTemplateToStore(
    t,
    () => { gardens.push({ ...base, id: "n", name: "x", beds: [] }); return "n"; },
    (_g, b) => { gardens[0].beds.push({ ...b, id: "nb", cells: [] } as Bed); },
    (_g, _b, cell) => { gardens[0].beds[0].cells.push(cell); },
    () => ({ gardens }),
  );
  return gardens[0].beds[0].cells;
}

function rawLink(cells: unknown[]): string {
  const json = JSON.stringify({ v: 1, name: "G", beds: [{ name: "B", w: 12, h: 50, env: "outdoor_bed", layout: "free", cellSizeCm: 10, cells }] });
  return btoa(unescape(encodeURIComponent(json)));
}
function importRaw(cells: unknown[]): CellPlanting[] {
  const t = decodeGardenFromUrl(rawLink(cells))!;
  const out: CellPlanting[] = [];
  importTemplateToStore(t, () => "n", () => {}, (_g, _b, c) => { out.push(c); }, () => ({ gardens: [{ ...base, id: "n", name: "x", beds: [bedWith([])] }] }));
  return out;
}

describe("plant groups in links, backups and old data", () => {
  it("a sharing link keeps the group with its members, varieties, offsets and values (RF 5)", () => {
    const [c] = viaLink(bedWith([milpa()]));
    expect(c.kind).toBe("group");
    expect(c.group).toEqual(group());
    expect([c.cellX, c.cellY, c.spanX, c.spanY, c.rowDir]).toEqual([0, 5, 12, 30, "length"]);
  });

  it("a broken group in a link becomes a plain planting, without an error", () => {
    const cells = importRaw([
      [0, 0, "corn", { k: "group", sx: 12, sy: 15 }],
      [0, 20, "corn", { k: "group", sx: 12, sy: 15, g: { t: "milpa", m: [["corn", "corn"], ["bean", "bean"]] } }],
      [0, 40, "corn", { k: "group", sx: 12, sy: 10, g: { t: "later", m: [["corn", "corn"], ["bean", "bean"], ["squash", "pumpkin"]] } }],
      [0, 0, "corn", { k: "group", sx: 12, sy: 15, g: { t: "milpa", m: "nope" } }],
    ]);
    expect(cells).toHaveLength(4);
    for (const c of cells) {
      expect(c.group).toBeUndefined();
      expect(c.kind).toBeUndefined();
    }
  });

  it("checks the values of a link: bad offsets and settings are dropped, long text cut", () => {
    const [c] = importRaw([[0, 0, "corn", { k: "group", sx: 12, sy: 15, g: {
      t: "milpa",
      m: [["corn", "corn", "x".repeat(500)], ["bean", "bean", undefined, "soon"], ["squash", "pumpkin", 5, 9999]],
      s: { beansPerCorn: -3, cornRowsCm: "60", squashCm: 150, other: 1 },
    } }]]);
    expect(c.group!.members[0].variety!.length).toBeLessThanOrEqual(100);
    expect(c.group!.members[1].delayDays).toBeUndefined();
    expect(c.group!.members[2].variety).toBeUndefined();
    expect(c.group!.members[2].delayDays).toBe(365);
    expect(c.group!.settings).toEqual({ beansPerCorn: 0, squashCm: 150 });
  });

  it("a backup carries the group as it is (RF 5)", () => {
    const garden: Garden = { ...base, name: "G", beds: [bedWith([milpa()])] };
    useStore.setState({ gardens: [garden] });
    const data = JSON.parse(JSON.stringify(buildExportData()));
    useStore.setState({ gardens: [] });
    importAllData(data, "overwrite");
    expect(useStore.getState().gardens[0].beds[0].cells[0].group).toEqual(group());
  });

  it("old data over the edge: the group comes into the bed and keeps its members", () => {
    const [g] = normalizeFreeBedEdges([{ ...base, name: "G", beds: [bedWith([milpa({ cellY: 40 })])] }]);
    const c = g.beds[0].cells[0];
    expect([c.cellY, c.spanY]).toEqual([20, 30]);
    expect(c.group).toEqual(group());
  });
});

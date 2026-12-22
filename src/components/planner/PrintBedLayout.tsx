import { groupName } from "./groupText";
import { isGroup } from "@/lib/plantGroup";
import { useMemo } from "react";
import { cropIdsOf } from "@/lib/plantGroup";
import { useTranslation } from "react-i18next";
import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { useFormat } from "@/hooks/useFormat";
import { cellSizeOf, isFreeBed, kindOf, plantCount, rectOf } from "@/lib/blocks";
import type { CellPlanting, Garden } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { useToday } from "@/hooks/useToday";
import { useStore } from "@/store";
import { bedInSeason, seasonSpanOf } from "@/lib/sequence";
import { chainTitle, dedupeChain } from "@/lib/seasonChainText";
import { MiniChainView, type MiniChain } from "./BedGrid";

interface PrintBedLayoutProps {
  garden: Garden;
  plants: Plant[];
  gridCellSizeCm: number;
  getPlantName: (id: string) => string;
}

export function PrintBedLayout({ garden, plants, gridCellSizeCm, getPlantName }: PrintBedLayoutProps) {
  const now = useToday();
  const { t, i18n } = useTranslation();
  const { formatDate, formatNumber } = useFormat();
  const day = new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, { day: "2-digit", month: "2-digit" });

  const plantMap = useMemo(() => {
    const map = new Map<string, Plant>();
    for (const p of plants) map.set(p.id, p);
    return map;
  }, [plants]);

  const today = formatDate(now, "long");
  const lastFrostDate = useStore((s) => s.lastFrostDate);

  return (
    <>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #print-bed-layout, #print-bed-layout * { visibility: visible !important; }
          #print-bed-layout {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            background: white !important;
            color: black !important;
            padding: 16px !important;
          }
          .no-print { display: none !important; }
        }
      `}</style>
      <div id="print-bed-layout">
        {/* Header controls - hidden when printing */}
        <div className="no-print mb-4 flex items-center gap-3">
          <Button onClick={() => window.print()} size="sm">
            <Printer size={16} aria-hidden="true" />
            {t("planner.print")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              // Dispatch a custom event so the parent can close us
              window.dispatchEvent(new CustomEvent("close-print-view"));
            }}
          >
            <X size={16} aria-hidden="true" />
            {t("common.close")}
          </Button>
        </div>

        {/* Print header */}
        <div className="mb-6 border-b border-gray-300 pb-3 print:border-black">
          <h1 className="text-2xl font-bold text-gray-900 print:text-black">
            {garden.name} — {t("planner.printTitle")}
          </h1>
          <p className="mt-1 text-sm text-gray-500 print:text-gray-700">
            {t("season.current", { year: garden.season })} · {today}
          </p>
        </div>

        {/* Beds */}
        <div className="space-y-8">
          {garden.beds.map((fullBed) => {
            // The whole season: a bed with a crop sequence prints its main crops, the others as badges.
            const view = bedInSeason(fullBed, seasonSpanOf(fullBed, plantMap, lastFrostDate, now), Number(garden.season) || now.getFullYear(), lastFrostDate);
            const bed = view.bed;
            const spanOf = seasonSpanOf(fullBed, plantMap, lastFrostDate, now);
            const name = (c: CellPlanting) => (isGroup(c) ? groupName(t, c) : [getPlantName(c.plantId), c.variety].filter(Boolean).join(" "));
            const chains: MiniChain[] = view.chains.map((raw) => {
              const ch = dedupeChain(raw);
              return { ...ch, title: chainTitle(ch, spanOf, name, (d) => day.format(d), (date) => t("planner.sequence.from", { date })) };
            });
            const chainOf = new Map(chains.map((ch) => [ch.main, ch]));
            const cellChain = new Map(chains.map((ch) => [`${ch.main.cellX}-${ch.main.cellY}`, ch]));
            const chainLines = [...new Set(chains.map((ch) => ch.title))];
            const bedCellCm = cellSizeOf(bed, gridCellSizeCm);
            const widthCm = bed.width * bedCellCm;
            const heightCm = bed.height * bedCellCm;
            const free = isFreeBed(bed);
            // A grid cell is 48 px; free cells are finer in proportion.
            const cellPx = (bedCellCm / gridCellSizeCm) * 48;
            const pathSet = new Set(bed.paths ?? []);

            // Collect unique plants in this bed
            const bedPlantIds = new Set<string>();
            for (const cell of fullBed.cells) for (const id of cropIdsOf(cell)) bedPlantIds.add(id);

            // Build cell lookup
            const cellMap = new Map<string, string>();
            for (const cell of bed.cells) {
              cellMap.set(`${cell.cellX}-${cell.cellY}`, cell.plantId);
            }

            return (
              <div key={bed.id} className="break-inside-avoid">
                <h2 className="mb-2 text-lg font-semibold text-gray-800 print:text-black">
                  {bed.name}
                  <span className="ml-2 text-sm font-normal text-gray-500 print:text-gray-700">
                    {formatNumber(widthCm / 100)} × {formatNumber(heightCm / 100)} m
                  </span>
                </h2>

                {/* Grid */}
                <div
                  className="inline-block border border-gray-400 print:border-black"
                  style={{ lineHeight: 0 }}
                >
                  {free ? (
                    <div className="relative bg-gray-50 print:bg-white" style={{ width: bed.width * cellPx, height: bed.height * cellPx, lineHeight: "normal" }}>
                      {[...pathSet].map((key) => {
                        const [px, py] = key.split("-").map(Number);
                        return <div key={key} className="absolute bg-gray-300 print:bg-gray-300" style={{ left: px * cellPx, top: py * cellPx, width: cellPx, height: cellPx }} />;
                      })}
                      {bed.cells.map((c) => {
                        const plant = plantMap.get(c.plantId);
                        const { x, y, w, h } = rectOf(c);
                        const bw = w * cellPx;
                        const bh = h * cellPx;
                        const plants = plant ? plantCount(c, plant, bed, gridCellSizeCm) : 0;
                        const showCount = kindOf(c) === "row" && plants > 0 && bw >= 40 && bh >= 40;
                        return (
                          <div
                            key={`${c.cellX}-${c.cellY}`}
                            data-block
                            className="absolute flex flex-col items-center justify-center overflow-hidden border border-gray-500 bg-white text-center print:border-black"
                            style={{ left: x * cellPx, top: y * cellPx, width: bw, height: bh }}
                          >
                            {plant && (() => {
                              const size = Math.max(12, Math.min(28, Math.round(Math.min(bw, bh) * 0.5)));
                              const chain = chainOf.get(c);
                              return chain
                                ? <MiniChainView chain={chain} plantMap={plantMap} mainSize={size} small={14} room={bw - 4} />
                                : <PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={size} />;
                            })()}
                            {showCount && (
                              <span className="text-[11px] leading-tight text-gray-700 print:text-black">
                                {t("planner.blockPlants", { count: plants })}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : Array.from({ length: bed.height }, (_, y) => (
                    <div key={y} className="flex" style={{ lineHeight: "normal" }}>
                      {Array.from({ length: bed.width }, (_, x) => {
                        const key = `${x}-${y}`;
                        const isPath = pathSet.has(key);
                        const plantId = cellMap.get(key);
                        const plant = plantId ? plantMap.get(plantId) : undefined;

                        return (
                          <div
                            key={key}
                            className={`relative flex flex-col items-center justify-center border border-gray-200 text-center print:border-gray-400 ${
                              isPath
                                ? "bg-gray-300 print:bg-gray-300"
                                : plant
                                  ? "bg-white print:bg-white"
                                  : "bg-gray-50 print:bg-white"
                            }`}
                            style={{ width: 48, height: 48 }}
                          >
                            {isPath ? (
                              <span className="text-[11px] text-gray-500" aria-label={t("planner.path")}>{"///"}</span>
                            ) : plant ? (
                              <PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={28} />
                            ) : null}
                            {cellChain.get(key) && <MiniChainView chain={cellChain.get(key)!} plantMap={plantMap} mainSize={28} small={14} room={48} compactOnly />}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>

                {/* Legend */}
                {bedPlantIds.size > 0 && (
                  <div className="mt-2">
                    <p className="mb-1 text-xs font-semibold text-gray-600 print:text-black">
                      {t("planner.legend")}:
                    </p>
                    <div className="flex flex-wrap gap-3">
                      {Array.from(bedPlantIds).map((pid) => {
                        const p = plantMap.get(pid);
                        if (!p) return null;
                        return (
                          <span
                            key={pid}
                            className="inline-flex items-center gap-1 text-xs text-gray-700 print:text-black"
                          >
                            <PlantIconDisplay plantId={pid} emoji={p.icon} size={16} />
                            {getPlantName(pid)}
                          </span>
                        );
                      })}
                    </div>
                    {chainLines.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-xs text-gray-700 print:text-black">
                        {chainLines.map((line) => <li key={line}>{line}</li>)}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

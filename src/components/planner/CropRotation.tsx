import { memo, useId, useMemo, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Garden, SeasonArchive } from "@/types/garden";
import { familyColors, type PlantFamily } from "@/data/plantFamilies";
import { classifyBed, type FamilyDetail } from "@/lib/cropRotation";
import { isFreeBed } from "@/lib/blocks";
import { useFormat } from "@/hooks/useFormat";
import { FeederIcon } from "@/components/planner/FeederIcon";
import { FEEDER_ORDER, type RotationFeeder } from "@/lib/feeder";
import { adviseThisYear } from "@/lib/rotationYear";
import { bedPauseHits } from "@/lib/familyPause";
import { expiredPlantings } from "@/lib/standing";
import { Card, CardHeader } from "@/components/ui/Card";
import { usePlantMap } from "@/hooks/usePlants";
import { usePlantName } from "@/hooks/usePlantName";
import { useToday } from "@/hooks/useToday";
import { useStore } from "@/store";
import { hasSuccession, seasonSpanOf } from "@/lib/sequence";

const GROUP_KEYS = FEEDER_ORDER;

/**
 * Crop rotation for the active garden. With last season archived: what belongs on each bed this year (the next
 * nutrient demand after last year's), checked against what is planned, and (advanced) the family breaks. Without
 * an archive of last year: what each bed holds now and which demand should follow next year.
 */
export const CropRotation = memo(function CropRotation({ garden, gridCellSizeCm, archives, advanced }: {
  garden: Garden; gridCellSizeCm: number; archives: SeasonArchive[]; advanced: boolean;
}) {
  const now = useToday();
  const { t } = useTranslation();
  const getPlantName = usePlantName();
  const family = (f: PlantFamily) => t(`planner.families.${f}`);
  const group = (i: number) => t(`planner.rotation.groups.${GROUP_KEYS[i]}`);
  const feederName = (f: RotationFeeder) => t(`planner.rotation.groups.${f}`);
  const plantMap = usePlantMap();
  const lastFrostDate = useStore((s) => s.lastFrostDate);

  const beds = useMemo(
    () =>
      garden.beds
        .map((bed) => {
          // Crop sequences: plantings weigh by their standing time in the garden season; other beds as before.
          const timed = hasSuccession(bed);
          const { families, details, current, next, fixed } = classifyBed(
            bed, plantMap, gridCellSizeCm,
            timed ? seasonSpanOf(bed, plantMap, lastFrostDate, now) : undefined,
            Number(garden.season) || now.getFullYear(),
            lastFrostDate,
          );
          const advice = adviseThisYear(bed, garden, archives, plantMap, gridCellSizeCm, lastFrostDate, now);
          const pauses = advanced ? [...bedPauseHits(bed, garden, archives, plantMap, gridCellSizeCm)] : [];
          const expired = advanced ? expiredPlantings(bed, plantMap, Number(garden.season) || now.getFullYear()) : [];
          return { bed, families, details, current, next, fixed, advice, pauses, expired };
        })
        // Without last year's archive an empty bed has nothing to say (as before).
        .filter(({ bed, advice }) => bed.cells.length > 0 || (advice.state !== "noArchive" && advice.state !== "notInArchive")),
    [garden, archives, advanced, plantMap, gridCellSizeCm, lastFrostDate, now],
  );

  if (beds.length === 0) return null;
  const nextYear = Number(garden.season || now.getFullYear()) + 1;

  return (
    <Card>
      <CardHeader
        title={t("planner.rotation.title")}
        description={beds.some((b) => b.advice.state !== "noArchive")
          ? t("planner.rotation.descriptionThisYear", { year: beds.find((b) => b.advice.state !== "noArchive")!.advice.previousYear })
          : t("planner.rotation.description")}
      />

      {/* A read-only sequence: numbered steps on a flat tint (no borders, so nothing looks like a button), equal width. */}
      <p className="mb-2 text-xs font-medium text-gray-600 dark:text-gray-400">{t("planner.rotation.order")}</p>
      <ol className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4" aria-label={t("planner.rotation.order")}>
        {GROUP_KEYS.map((key, i) => (
          <li key={key} className="flex items-start gap-2 rounded-lg bg-gray-50 px-3 py-2 dark:bg-white/5">
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-white text-xs font-semibold text-gray-700 tabular-nums ring-1 ring-gray-200 dark:bg-gray-900 dark:text-gray-200 dark:ring-white/10" aria-hidden="true">
              {i + 1}
            </span>
            {/* Long compounds ("Nachtschattengewächse") must wrap inside the tile, never run past its edge. */}
            <span className="min-w-0 break-words hyphens-auto">
              <span className="flex items-center gap-1.5 text-sm font-medium text-gray-900 dark:text-gray-100">{group(i)} <FeederIcon feeder={key} decorative /></span>
              <span className="block text-xs text-gray-500 dark:text-gray-400">{t(`planner.rotation.examples.${key}`)}</span>
            </span>
          </li>
        ))}
      </ol>

      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {beds.map(({ bed, families, details, next, fixed, advice, pauses, expired }) => {
          const thisYear = advice.state !== "noArchive" && advice.state !== "notInArchive";
          return (
            <li key={bed.id} data-testid={`rotation-${bed.id}`} className="py-3 first:pt-0 last:pb-0">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{bed.name}</span>
                {thisYear ? (
                  advice.state === "perennial" || advice.state === "container" ? (
                    <span className="text-xs text-gray-500 dark:text-gray-400">{t(`planner.rotation.fixed.${advice.state}`)}</span>
                  ) : (
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {t("planner.rotation.thisYear", { year: advice.year })}{" "}
                      <span className="font-medium text-gray-900 dark:text-gray-100">{advice.recommended ? feederName(advice.recommended) : t("planner.rotation.free")}</span>
                      {advice.matches === true && advice.planned && (
                        <span className="ml-1.5 text-garden-700 dark:text-garden-300">
                          ✓ {advice.planned === advice.recommended ? t("planner.rotation.match") : t("planner.rotation.mismatch", { feeder: feederName(advice.planned) })}
                        </span>
                      )}
                      {advice.matches === false && advice.planned && (
                        <span className="ml-1.5 text-amber-700 dark:text-amber-300">⚠ {t("planner.rotation.mismatch", { feeder: feederName(advice.planned) })}</span>
                      )}
                    </span>
                  )
                ) : fixed ? (
                  <span className="text-xs text-gray-500 dark:text-gray-400">{t(`planner.rotation.fixed.${fixed}`)}</span>
                ) : (
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t("planner.rotation.next", { year: nextYear })}{" "}
                    <span className="font-medium text-gray-900 dark:text-gray-100">{next >= 0 ? group(next) : t("planner.rotation.free")}</span>
                  </span>
                )}
              </div>
              {advice.state === "notInArchive" && (
                <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">{t("planner.rotation.notInArchive", { year: advice.previousYear })}</p>
              )}
              {thisYear ? (
                <>
                  <FamilyBar
                    testId="rotation-previous" label={t("planner.rotation.previousYear", { year: advice.previousYear })} feeder={advice.previous[0]?.[0]}
                    families={advice.previousFamilies} details={advice.previousDetails} inM2={advice.previousFree} family={family}
                  />
                  {families.length > 0 && <FamilyBar testId="rotation-planned" label={t("planner.rotation.planned", { year: advice.year })} feeder={advice.planned ?? undefined} families={families} details={details} inM2={isFreeBed(bed)} family={family} thin />}
                </>
              ) : (
                <FamilyBar families={families} details={details} inM2={isFreeBed(bed)} family={family} />
              )}
              {pauses.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs text-amber-800 dark:text-amber-200">
                  {pauses.map(([c, hit]) => (
                    <li key={`${c.cellX}-${c.cellY}-${c.plantId}`}>
                      ⚠ {t("planner.rotation.pauseLine", { plant: getPlantName(hit.crop ?? c.plantId), family: family(hit.family), year: hit.year, until: hit.until })}
                    </li>
                  ))}
                </ul>
              )}
              {expired.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs text-amber-800 dark:text-amber-200">
                  {expired.map(({ cell, years }) => (
                    <li key={`standing-${cell.cellX}-${cell.cellY}-${cell.plantId}`}>
                      ⚠ {t("planner.standing.expiredLine", { plant: getPlantName(cell.plantId), years, year: cell.plantedDate!.slice(0, 4) })}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
});

/**
 * A bed's families as a bar with legend: demand and ground of each. `label` names the year, `feeder` the bed's demand
 * that year, `thin` for the second (planned) bar. Pointing at a segment or legend entry lists the family's plants.
 */
function FamilyBar({ label, feeder, families, details, inM2, family, thin = false, testId }: {
  label?: string; feeder?: RotationFeeder; families: Array<[PlantFamily, number]>; details: Map<PlantFamily, FamilyDetail>; inM2: boolean;
  family: (f: PlantFamily) => string; thin?: boolean; testId?: string;
}) {
  const { t } = useTranslation();
  const { formatArea, formatPercent } = useFormat();
  const getPlantName = usePlantName();
  const tipId = useId();
  const [tip, setTip] = useState<{ f: PlantFamily; x: number; y: number } | null>(null);
  const active = tip?.f ?? null;
  const planted = families.reduce((s, [, w]) => s + w, 0);
  const size = (n: number) => (inM2 ? formatArea(n) : t("shell.command.cellCount", { count: n }));
  const index = families.findIndex(([f]) => f === active);
  const detail = active ? details.get(active) : undefined;
  const follow = (f: PlantFamily) => (e: MouseEvent) => setTip({ f, x: e.clientX, y: e.clientY });
  const hover = (f: PlantFamily) => ({ onMouseEnter: follow(f), onMouseMove: follow(f), onMouseLeave: () => setTip(null) });
  // Above the pointer, below it near the top of the window; shifted by the pointer's share of the width, so it never leaves the window.
  const below = !!tip && tip.y < 180;
  const tipStyle = tip ? {
    left: tip.x, top: tip.y + (below ? 20 : -12),
    transform: `translate(-${(tip.x / Math.max(1, window.innerWidth)) * 100}%, ${below ? "0" : "-100%"})`,
  } : undefined;
  return (
    <div className="mb-2" data-testid={testId}>
      {label && (
        <p className="mb-1 text-xs font-medium text-gray-600 dark:text-gray-400">
          {label}{feeder && <> · <span className="text-gray-900 dark:text-gray-100">{t(`planner.rotation.groups.${feeder}`)}</span></>}
        </p>
      )}
      <div>
        {planted > 0 && (
          // Taller than the bar it draws, so the thin one is easy to point at.
          <div className="-mt-1 mb-0.5 flex gap-0.5" aria-hidden="true">
            {families.map(([f, count]) => (
              <div key={f} data-testid={`segment-${f}`} className="group py-1" style={{ width: `${(count / planted) * 100}%` }} {...hover(f)}>
                <div className={`${thin ? "h-1.5" : "h-2.5"} group-first:rounded-l-full group-last:rounded-r-full dark:opacity-85`} style={{ backgroundColor: familyColors[f] }} />
              </div>
            ))}
          </div>
        )}
        {active && detail && planted > 0 && (
          <div
            id={tipId} role="tooltip"
            className="pointer-events-none fixed z-50 w-max max-w-[min(24rem,calc(100vw-1rem))] rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700 shadow-lg dark:border-white/10 dark:bg-gray-800 dark:text-gray-200"
            style={tipStyle}
          >
            <p className="mb-1 font-medium text-gray-900 dark:text-gray-100">
              {family(active)} · {t("planner.rotation.share", { percent: formatPercent(families[index][1] / planted) })}
            </p>
            <ul className="space-y-0.5">
              {detail.plants.map((p) => (
                <li key={p.plantId} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">{getPlantName(p.plantId)}</span>
                  {p.feeder && <FeederIcon feeder={p.feeder} />}
                  <span className="text-right tabular-nums text-gray-500 dark:text-gray-400">{size(p.size)}</span>
                  <span className="w-10 text-right font-medium tabular-nums">{formatPercent(p.weight / planted)}</span>
                </li>
              ))}
            </ul>
            {timed(families, details) && <p className="mt-1 text-gray-500 dark:text-gray-400">{t("planner.rotation.shareTimed")}</p>}
          </div>
        )}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
        {families.map(([f]) => (
          <li key={f}>
            <button
              type="button" className="inline-flex cursor-default items-center gap-1.5 rounded-sm" aria-describedby={active === f ? tipId : undefined}
              {...hover(f)} onBlur={() => setTip(null)}
              onFocus={(e) => {
                const { left, top } = e.currentTarget.getBoundingClientRect();
                setTip((now) => (now?.f === f ? now : { f, x: left, y: top }));
              }}
              onKeyDown={(e) => { if (e.key === "Escape") setTip(null); }}
            >
              <span className="size-2 rounded-full" style={{ backgroundColor: familyColors[f] }} aria-hidden="true" />
              {family(f)}
              {details.get(f)?.feeders.map((x) => <FeederIcon key={x} feeder={x} />)}
              <span className="tabular-nums text-gray-500">{size(details.get(f)?.size ?? 0)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Crops after each other: shares count ground times standing time, so they differ from the plain ground. */
function timed(families: Array<[PlantFamily, number]>, details: Map<PlantFamily, FamilyDetail>): boolean {
  return families.some(([f, w]) => Math.abs(w - (details.get(f)?.size ?? w)) > 0.001);
}

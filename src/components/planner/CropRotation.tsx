import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Garden } from "@/types/garden";
import { familyColors, type PlantFamily } from "@/data/plantFamilies";
import { classifyBed } from "@/lib/cropRotation";
import { FEEDER_ORDER } from "@/lib/feeder";
import { Card, CardHeader } from "@/components/ui/Card";
import { usePlantMap } from "@/hooks/usePlants";
import { useToday } from "@/hooks/useToday";
import { useStore } from "@/store";
import { hasSuccession, seasonSpanOf } from "@/lib/sequence";

const GROUP_KEYS = FEEDER_ORDER;

/**
 * Crop rotation for the active garden: what each bed holds by plant family
 * this season and which feeder group should follow next year.
 */
export const CropRotation = memo(function CropRotation({ garden, gridCellSizeCm }: { garden: Garden; gridCellSizeCm: number }) {
  const now = useToday();
  const { t } = useTranslation();
  const family = (f: PlantFamily) => t(`planner.families.${f}`);
  const group = (i: number) => t(`planner.rotation.groups.${GROUP_KEYS[i]}`);
  const plantMap = usePlantMap();
  const lastFrostDate = useStore((s) => s.lastFrostDate);

  const beds = useMemo(
    () =>
      garden.beds
        .filter((bed) => bed.cells.length > 0)
        .map((bed) => {
          // Crop sequences: plantings weigh by their standing time in the season; other beds as before.
          const timed = hasSuccession(bed);
          const { families, current, next, fixed } = classifyBed(
            bed, plantMap, gridCellSizeCm,
            timed ? seasonSpanOf(bed, plantMap, lastFrostDate, now) : undefined,
            Number(garden.season) || now.getFullYear(),
          );
          return { bed, families, current, next, fixed };
        }),
    [garden.beds, garden.season, plantMap, gridCellSizeCm, lastFrostDate, now],
  );

  if (beds.length === 0) return null;
  const nextYear = Number(garden.season || now.getFullYear()) + 1;

  return (
    <Card>
      <CardHeader
        title={t("planner.rotation.title")}
        description={t("planner.rotation.description")}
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
              <span className="block text-sm font-medium text-gray-900 dark:text-gray-100">{group(i)}</span>
              <span className="block text-xs text-gray-500 dark:text-gray-400">{t(`planner.rotation.examples.${key}`)}</span>
            </span>
          </li>
        ))}
      </ol>

      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {beds.map(({ bed, families, next, fixed }) => {
          const planted = families.reduce((s, [, w]) => s + w, 0);
          return (
            <li key={bed.id} className="py-3 first:pt-0 last:pb-0">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{bed.name}</span>
                {fixed ? (
                  <span className="text-xs text-gray-500 dark:text-gray-400">{t(`planner.rotation.fixed.${fixed}`)}</span>
                ) : (
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t("planner.rotation.next", { year: nextYear })}{" "}
                    <span className="font-medium text-gray-900 dark:text-gray-100">{next >= 0 ? group(next) : t("planner.rotation.free")}</span>
                  </span>
                )}
              </div>
              <div className="mb-2 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
                {families.map(([f, count]) => (
                  <div key={f} className="h-full first:rounded-l-full last:rounded-r-full dark:opacity-85" style={{ width: `${(count / planted) * 100}%`, backgroundColor: familyColors[f] }} />
                ))}
              </div>
              <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
                {families.map(([f, count]) => (
                  <li key={f} className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ backgroundColor: familyColors[f] }} aria-hidden="true" />
                    {family(f)} <span className="tabular-nums text-gray-500">{Math.round(count * 10) / 10}</span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </Card>
  );
});

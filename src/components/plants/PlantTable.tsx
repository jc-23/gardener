import { memo, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { usePlantName } from "@/hooks/usePlantName";
import { useFormat } from "@/hooks/useFormat";
import { Badge } from "@/components/ui/Badge";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { sortPlants, type PlantSortKey, type SortDir } from "@/lib/plantTableSort";
import type { Plant, PlantCategory } from "@/types/plant";

interface PlantTableProps {
  plants: Plant[];
  /** Plants standing in at least one bed. */
  plantedIds: Set<string>;
  customIds: Set<string>;
  onOpen: (id: string) => void;
}

const COLUMNS: { key: PlantSortKey; label: string; numeric?: boolean }[] = [
  { key: "name", label: "plants.table.plant" },
  { key: "category", label: "plants.table.category" },
  { key: "sun", label: "plants.table.sun" },
  { key: "water", label: "plants.table.water" },
  { key: "spacing", label: "plants.table.spacing", numeric: true },
  { key: "rowSpacing", label: "plants.table.rowSpacing", numeric: true },
  { key: "harvest", label: "plants.table.harvest", numeric: true },
];

/**
 * The catalogue as a table for large screens: one row per plant, every column sorts
 * (a second click reverses). A row opens the plant like a tile does.
 */
export const PlantTable = memo(function PlantTable({ plants, plantedIds, customIds, onOpen }: PlantTableProps) {
  const { t } = useTranslation();
  const getPlantName = usePlantName();
  const { formatNumber } = useFormat();
  const [sort, setSort] = useState<{ key: PlantSortKey; dir: SortDir }>({ key: "name", dir: "asc" });

  const rows = useMemo(
    () => sortPlants(plants, sort.key, sort.dir, getPlantName, (c: PlantCategory) => t(`plants.category.${c}`)),
    [plants, sort, getPlantName, t],
  );
  const toggle = (key: PlantSortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  const cm = (v: number) => (v > 0 ? `${formatNumber(v)} ${t("common.cm")}` : "–");
  const harvest = (p: Plant) => {
    const min = p.harvestDaysMin, max = Math.max(p.harvestDaysMax, p.harvestDaysMin);
    if (!(min > 0)) return "–";
    return min === max
      ? t("plants.table.harvestDaysOne", { days: formatNumber(min) })
      : t("plants.table.harvestDays", { min: formatNumber(min), max: formatNumber(max) });
  };

  return (
    // Fills the space the list leaves it and scrolls on its own, both ways: down with the
    // header sticking, sideways when narrow (1024 px with the sidebar, long French headers).
    <div data-testid="plant-table-scroll" className="min-h-0 flex-1 overflow-auto rounded-xl border border-gray-200 bg-white shadow-xs dark:border-white/10 dark:bg-gray-900">
      <table className="w-full text-left text-sm">
        {/* Sticky: opaque background, and the bottom line as an inset shadow, since a collapsed
            table border does not travel with a sticky header. */}
        <thead className="sticky top-0 z-10 bg-gray-50 text-xs font-medium text-gray-600 shadow-[inset_0_-1px_0_theme(colors.gray.200)] dark:bg-gray-800 dark:text-gray-400 dark:shadow-[inset_0_-1px_0_rgb(255_255_255/0.1)]">
          <tr>
            {COLUMNS.map(({ key, label, numeric }) => {
              const active = sort.key === key;
              const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
              return (
                <th
                  key={key}
                  scope="col"
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                  className={`px-3 py-2 ${numeric ? "text-right" : ""}`}
                >
                  <button
                    type="button"
                    onClick={() => toggle(key)}
                    className={`inline-flex items-center gap-1 rounded-sm hover:text-gray-900 dark:hover:text-gray-100 ${active ? "text-gray-900 dark:text-gray-100" : ""}`}
                  >
                    {t(label)}
                    <Icon size={14} aria-hidden="true" className={active ? "" : "opacity-40"} />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-white/5">
          {rows.map((plant) => (
            // The whole row opens the plant; the name is the button for keyboard and screen readers.
            <tr key={plant.id} onClick={() => onOpen(plant.id)} className="cursor-pointer hover:bg-gray-50/80 dark:hover:bg-white/5">
              <td className="px-3 py-2">
                <span className="flex items-center gap-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gray-50 dark:bg-white/5" aria-hidden="true">
                    <PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={22} />
                  </span>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onOpen(plant.id); }}
                    className="text-left font-semibold text-gray-900 hover:underline dark:text-gray-100"
                  >
                    {getPlantName(plant.id)}
                  </button>
                  {plantedIds.has(plant.id) && <Badge tone="brand" size="sm">{t("plants.inGarden")}</Badge>}
                  {customIds.has(plant.id) && <Badge variant="outline" size="sm">{t("plants.custom")}</Badge>}
                </span>
              </td>
              <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{t(`plants.category.${plant.category}`)}</td>
              <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{t(`plants.sun.${plant.sunRequirement}`)}</td>
              <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{t(`plants.water.${plant.waterNeed}`)}</td>
              <td className="px-3 py-2 text-right tabular-nums text-gray-700 dark:text-gray-300">{cm(plant.spacingCm)}</td>
              <td className="px-3 py-2 text-right tabular-nums text-gray-700 dark:text-gray-300">{cm(plant.rowSpacingCm)}</td>
              <td className="px-3 py-2 text-right tabular-nums text-gray-700 dark:text-gray-300">{harvest(plant)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});

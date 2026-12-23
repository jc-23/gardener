import { memo, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePlantName } from "@/hooks/usePlantName";
import { useFormat } from "@/hooks/useFormat";
import { Badge } from "@/components/ui/Badge";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { sortPlants, type PlantSortKey } from "@/lib/plantTableSort";
import { nextSort, type SortState } from "@/lib/tableSort";
import { DataBody, DataRow, DataTable, NameCell, SortableHead, Td } from "@/components/ui/DataTable";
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
  const [sort, setSort] = useState<SortState<PlantSortKey>>({ key: "name", dir: "asc" });

  const rows = useMemo(
    () => sortPlants(plants, sort.key, sort.dir, getPlantName, (c: PlantCategory) => t(`plants.category.${c}`)),
    [plants, sort, getPlantName, t],
  );
  const toggle = (key: PlantSortKey) => setSort((s) => nextSort(s, key));
  const cm = (v: number) => (v > 0 ? `${formatNumber(v)} ${t("common.cm")}` : "–");
  const harvest = (p: Plant) => {
    const min = p.harvestDaysMin, max = Math.max(p.harvestDaysMax, p.harvestDaysMin);
    if (!(min > 0)) return "–";
    return min === max
      ? t("plants.table.harvestDaysOne", { days: formatNumber(min) })
      : t("plants.table.harvestDays", { min: formatNumber(min), max: formatNumber(max) });
  };

  return (
    <DataTable testId="plant-table-scroll">
      <SortableHead columns={COLUMNS.map((c) => ({ ...c, label: t(c.label) }))} sort={sort} onSort={toggle} />
      <DataBody>
        {rows.map((plant) => (
          <DataRow key={plant.id} onClick={() => onOpen(plant.id)}>
            <NameCell icon={<PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={22} />} label={getPlantName(plant.id)} onOpen={() => onOpen(plant.id)}>
              {plantedIds.has(plant.id) && <Badge tone="brand" size="sm">{t("plants.inGarden")}</Badge>}
              {customIds.has(plant.id) && <Badge variant="outline" size="sm">{t("plants.custom")}</Badge>}
            </NameCell>
            <Td>{t(`plants.category.${plant.category}`)}</Td>
            <Td>{t(`plants.sun.${plant.sunRequirement}`)}</Td>
            <Td>{t(`plants.water.${plant.waterNeed}`)}</Td>
            <Td numeric>{cm(plant.spacingCm)}</Td>
            <Td numeric>{cm(plant.rowSpacingCm)}</Td>
            <Td numeric>{harvest(plant)}</Td>
          </DataRow>
        ))}
      </DataBody>
    </DataTable>
  );
});

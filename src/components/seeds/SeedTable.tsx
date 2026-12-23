import { memo, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Package } from "lucide-react";
import { usePlantName } from "@/hooks/usePlantName";
import { usePlantMap } from "@/hooks/usePlants";
import { useFormat } from "@/hooks/useFormat";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { DataBody, DataFoot, DataRow, DataTable, NameCell, SortableHead, Td } from "@/components/ui/DataTable";
import { nextSort, type SortState } from "@/lib/tableSort";
import { sortSeeds, type SeedRow, type SeedSortKey } from "@/lib/seedTableSort";
import type { Viability } from "@/lib/seedViability";
import type { SeedItem } from "@/types/seed";

interface SeedTableProps {
  rows: SeedRow[];
  onOpen: (seed: SeedItem) => void;
  /** The entry's "⋯" menu. */
  actionsFor: (seed: SeedItem) => ReactNode;
  statusBadge: (v: Viability) => ReactNode;
}

const COLUMNS: { key: SeedSortKey; label: string; numeric?: boolean }[] = [
  { key: "plant", label: "seeds.table.plant" },
  { key: "variety", label: "seeds.table.variety" },
  { key: "quantity", label: "seeds.table.quantity", numeric: true },
  { key: "source", label: "seeds.table.source" },
  { key: "year", label: "seeds.table.year", numeric: true },
  { key: "viability", label: "seeds.table.viability" },
  { key: "cost", label: "seeds.table.cost", numeric: true },
];

/**
 * The seed stock as a table for large screens, built like the plant table: every column sorts
 * (a second click reverses), a row opens the entry, its menu sits at the end of the row.
 */
export const SeedTable = memo(function SeedTable({ rows, onOpen, actionsFor, statusBadge }: SeedTableProps) {
  const { t } = useTranslation();
  const getPlantName = usePlantName();
  const plantMap = usePlantMap();
  const { formatCurrency, formatNumber } = useFormat();
  const [sort, setSort] = useState<SortState<SeedSortKey>>({ key: "plant", dir: "asc" });

  const sourceOf = useMemo(
    () => (s: SeedItem) => (s.source === "shop" && s.shopName ? s.shopName : t(`seeds.sources.${s.source}`)),
    [t],
  );
  // The value of what is shown, after search and filter; no row without any price.
  const total = rows.reduce((sum, r) => sum + (r.seed.cost ?? 0), 0);
  const sorted = useMemo(() => sortSeeds(rows, sort.key, sort.dir, getPlantName, sourceOf), [rows, sort, getPlantName, sourceOf]);

  return (
    <DataTable testId="seed-table-scroll">
      <SortableHead
        columns={COLUMNS.map((c) => ({ ...c, label: t(c.label) }))}
        sort={sort}
        onSort={(key) => setSort((s) => nextSort(s, key))}
        trailing={<th scope="col" className="w-12 px-3 py-2"><span className="sr-only">{t("common.moreActions")}</span></th>}
      />
      <DataBody>
        {sorted.map(({ seed, viability }) => {
          const plant = plantMap.get(seed.plantId);
          return (
            <DataRow key={seed.id} onClick={() => onOpen(seed)}>
              <NameCell
                icon={plant ? <PlantIconDisplay plantId={seed.plantId} emoji={plant.icon} size={22} /> : <Package size={18} className="text-gray-500" />}
                label={getPlantName(seed.plantId)}
                onOpen={() => onOpen(seed)}
              />
              <Td>{seed.variety?.trim() || "–"}</Td>
              <Td numeric className="whitespace-nowrap">{t(`seeds.unitCount.${seed.unit}`, { count: seed.quantity, n: formatNumber(seed.quantity) })}</Td>
              <Td>{sourceOf(seed)}</Td>
              <Td numeric>{seed.yearAcquired}</Td>
              <Td className="whitespace-nowrap">{statusBadge(viability)}</Td>
              <Td numeric className="whitespace-nowrap">{seed.cost ? formatCurrency(seed.cost) : "–"}</Td>
              {/* The menu is its own control: a click there must not also open the row. */}
              <td className="px-1 py-1 text-right" onClick={(e) => e.stopPropagation()}>{actionsFor(seed)}</td>
            </DataRow>
          );
        })}
      </DataBody>
      {total > 0 && (
        <DataFoot>
          <td colSpan={COLUMNS.length - 1} className="px-3 py-2">{t("seeds.table.total")}</td>
          {/* The menu column stays empty; the sum sits under "Preis". */}
          <td colSpan={2} className="whitespace-nowrap py-2 pr-[60px] pl-3 text-right tabular-nums">{formatCurrency(total)}</td>
        </DataFoot>
      )}
    </DataTable>
  );
});

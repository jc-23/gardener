import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, TriangleAlert, X } from "lucide-react";
import type { Plant } from "@/types/plant";
import { Input } from "@/components/ui/Input";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { usePlants } from "@/hooks/usePlants";
import { usePlantName } from "@/hooks/usePlantName";
import { blockedFor, partnerEntries, type PartnerSide } from "@/lib/partners";
import { EditDialog } from "./EditDialog";
import { useSectionSave } from "./useSectionSave";

const MAX_HITS = 8;

/**
 * Good and unfavourable neighbours of one plant. Pairs named only by the other
 * plant stay locked here; a pair is never good and bad at once.
 */
export function PartnersDialog({ plant, open, onClose }: { plant: Plant; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const getPlantName = usePlantName();
  const all = usePlants();
  const { isCatalog, catalog, saveAndClose } = useSectionSave(plant, onClose);
  const [own, setOwn] = useState<Record<PartnerSide, string[]>>({ good: plant.companions, bad: plant.antagonists });
  const [query, setQuery] = useState<Record<PartnerSide, string>>({ good: "", bad: "" });
  // Locked entries come from the other plants, which this dialog does not change.
  const entries = useMemo(() => partnerEntries(plant, all), [plant, all]);
  const known = useMemo(() => new Set(all.map((p) => p.id)), [all]);

  const side = (key: PartnerSide) => {
    const ownIds = own[key].filter((id) => known.has(id) && id !== plant.id);
    const locked = entries[key].filter((e) => e.from.length > 0 && !ownIds.includes(e.id) && !(key === "bad" && own.good.includes(e.id)));
    const q = query[key].trim().toLowerCase();
    const hits = q
      ? all.filter((p) => p.id !== plant.id && !ownIds.includes(p.id) && !locked.some((e) => e.id === p.id) && getPlantName(p.id).toLowerCase().includes(q)).slice(0, MAX_HITS)
      : [];
    const otherLabel = t(key === "good" ? "plants.edit.badPartners" : "plants.edit.goodPartners");
    return (
      <section className="space-y-2">
        <h3 className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
          {key === "good" ? <Check size={14} strokeWidth={3} aria-hidden="true" className="text-positive" /> : <TriangleAlert size={14} aria-hidden="true" className="text-warning" />}
          {t(key === "good" ? "plants.edit.goodPartners" : "plants.edit.badPartners")}
        </h3>
        <div className="flex flex-wrap gap-2">
          {ownIds.map((id) => (
            <span key={id} className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border py-1 pl-2 pr-1 text-sm ${key === "good" ? "border-positive/40" : "border-warning/40"}`}>
              <PlantIconDisplay plantId={id} emoji={all.find((p) => p.id === id)?.icon ?? ""} size={18} />
              {getPlantName(id)}
              <button
                type="button"
                aria-label={t("plants.edit.removePartner", { name: getPlantName(id) })}
                className="inline-flex size-11 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 sm:size-7 dark:hover:bg-white/10"
                onClick={() => setOwn((o) => ({ ...o, [key]: o[key].filter((x) => x !== id) }))}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </span>
          ))}
          {locked.map((e) => (
            <span key={e.id} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-dashed border-gray-300 py-1 pl-2 pr-3 text-sm text-gray-600 dark:border-white/20 dark:text-gray-400">
              <PlantIconDisplay plantId={e.id} emoji={all.find((p) => p.id === e.id)?.icon ?? ""} size={18} />
              {getPlantName(e.id)}
              <span className="text-xs">{t("plants.edit.fromOther", { name: getPlantName(e.id) })}</span>
            </span>
          ))}
        </div>
        <Input
          label={t(key === "good" ? "plants.edit.addGood" : "plants.edit.addBad")}
          value={query[key]}
          onChange={(e) => setQuery((q) => ({ ...q, [key]: e.target.value }))}
        />
        {hits.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {hits.map((p) => {
              const blocked = blockedFor(key, p.id, entries, own.good, own.bad);
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={blocked}
                  title={blocked ? t("plants.edit.blocked", { side: otherLabel }) : undefined}
                  onClick={() => { setOwn((o) => ({ ...o, [key]: [...o[key], p.id] })); setQuery((q) => ({ ...q, [key]: "" })); }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-gray-200 py-1 pl-2 pr-3 text-sm hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9 dark:border-white/10 dark:hover:bg-white/5"
                >
                  <PlantIconDisplay plantId={p.id} emoji={p.icon} size={18} />
                  {getPlantName(p.id)}
                  {blocked && <span className="text-xs">({t("plants.edit.blocked", { side: otherLabel })})</span>}
                </button>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  return (
    <EditDialog
      open={open}
      onClose={onClose}
      title={t("plants.edit.editSection", { section: t("plants.edit.partners") })}
      onCatalogValues={isCatalog && catalog ? () => setOwn({ good: catalog.companions, bad: catalog.antagonists }) : undefined}
      onSave={() => saveAndClose({ companions: own.good, antagonists: own.bad })}
    >
      {side("good")}
      {side("bad")}
    </EditDialog>
  );
}

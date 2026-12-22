import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Plant, PreservationMethod, SeedSavingInfo } from "@/types/plant";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { viabilityYearsOf, validYears } from "@/lib/plantDepth";
import { formatNumberInput, parseNumberInput } from "@/lib/numberInput";
import { EditDialog } from "./EditDialog";
import { useSectionSave } from "./useSectionSave";

const METHODS: PreservationMethod[] = ["canning", "freezing", "fermenting", "drying", "root_cellar"];
const DIFFICULTIES: SeedSavingInfo["difficulty"][] = ["easy", "moderate", "advanced"];
const MAX_ISOLATION_M = 1000;

interface Draft {
  methods: PreservationMethod[];
  difficulty: SeedSavingInfo["difficulty"] | "";
  isolation: string;
}

const draftOf = (p: Plant): Draft => ({
  methods: p.preservationMethods ?? [],
  difficulty: p.seedSaving?.difficulty ?? "",
  isolation: formatNumberInput(p.seedSaving?.isolationDistanceM),
});

/** Preservation methods and seed saving (difficulty, isolation distance). Viability stays in the plant form. */
export function StorageDialog({ plant, open, onClose }: { plant: Plant; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { isCatalog, catalog, saveAndClose } = useSectionSave(plant, onClose);
  const [draft, setDraft] = useState(() => draftOf(plant));
  const isolation = draft.difficulty ? parseNumberInput(draft.isolation, 0, MAX_ISOLATION_M) : null;

  const handleSave = () => {
    const next: Partial<Plant> = { preservationMethods: METHODS.filter((m) => draft.methods.includes(m)) };
    if (draft.difficulty) {
      next.seedSaving = {
        difficulty: draft.difficulty,
        ...(typeof isolation === "number" ? { isolationDistanceM: isolation } : {}),
        seedViabilityYears: plant.seedSaving?.seedViabilityYears ?? viabilityYearsOf(plant),
      };
    } else {
      next.seedSaving = undefined;
      // The viability shown so far stays (it read from seedSaving), unless the plant has its own.
      if (plant.seedSaving && !validYears(plant.seedViabilityYears)) next.seedViabilityYears = viabilityYearsOf(plant);
    }
    // An unchanged empty list stays missing rather than becoming [].
    if (next.preservationMethods!.length === 0 && !plant.preservationMethods) delete next.preservationMethods;
    saveAndClose(next);
  };

  return (
    <EditDialog
      open={open}
      onClose={onClose}
      title={t("plants.edit.editSection", { section: t("plants.edit.storage") })}
      onCatalogValues={isCatalog && catalog ? () => setDraft(draftOf(catalog)) : undefined}
      onSave={handleSave}
      saveDisabled={isolation === "invalid"}
    >
      <fieldset className="space-y-1">
        <legend className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">{t("plants.edit.preservation")}</legend>
        {METHODS.map((m) => (
          <Checkbox
            key={m}
            label={t(`preservation.methods.${m}`)}
            checked={draft.methods.includes(m)}
            onChange={(e) => setDraft((d) => ({ ...d, methods: e.target.checked ? [...d.methods, m] : d.methods.filter((x) => x !== m) }))}
          />
        ))}
      </fieldset>
      <Select
        label={t("plants.edit.seedDifficulty")}
        value={draft.difficulty}
        onChange={(e) => setDraft((d) => ({ ...d, difficulty: e.target.value as Draft["difficulty"] }))}
        options={[{ value: "", label: t("plants.edit.noDifficulty") }, ...DIFFICULTIES.map((d) => ({ value: d, label: t(`preservation.difficulty.${d}`) }))]}
      />
      {draft.difficulty && (
        <Input
          label={t("plants.edit.isolationM")}
          optional
          inputMode="decimal"
          value={draft.isolation}
          error={isolation === "invalid" ? t("plants.edit.rangeError", { min: "0", max: String(MAX_ISOLATION_M) }) : undefined}
          onChange={(e) => setDraft((d) => ({ ...d, isolation: e.target.value }))}
        />
      )}
    </EditDialog>
  );
}

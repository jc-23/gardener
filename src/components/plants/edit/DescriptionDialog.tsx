import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Plant } from "@/types/plant";
import { Textarea } from "@/components/ui/Textarea";
import { plantDescription } from "@/lib/plantEdit";
import { EditDialog } from "./EditDialog";
import { useSectionSave } from "./useSectionSave";

export const MAX_DESCRIPTION = 2000;

/** Edit the plant's description; empty = none, catalogue values bring the catalogue text back. */
export function DescriptionDialog({ plant, open, onClose }: { plant: Plant; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { isCatalog, catalog, saveAndClose } = useSectionSave(plant, onClose);
  const [text, setText] = useState(() => plantDescription(plant, t));
  const tooLong = text.length > MAX_DESCRIPTION;
  return (
    <EditDialog
      open={open}
      onClose={onClose}
      title={t("plants.edit.editSection", { section: t("plants.edit.description") })}
      onCatalogValues={isCatalog && catalog ? () => setText(plantDescription(catalog, t)) : undefined}
      // Unchanged text stores nothing (a catalogue plant keeps reading its translated text).
      onSave={() => (text.trim() === plantDescription(plant, t).trim() ? onClose() : saveAndClose({ description: text.trim() }))}
      saveDisabled={tooLong}
    >
      <Textarea
        label={t("plants.edit.description")}
        rows={6}
        value={text}
        error={tooLong ? t("plants.edit.descriptionTooLong") : undefined}
        onChange={(e) => setText(e.target.value)}
      />
    </EditDialog>
  );
}

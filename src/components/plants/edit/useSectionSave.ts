import { useTranslation } from "react-i18next";
import type { Plant } from "@/types/plant";
import { useToast } from "@/components/ui/Toast";
import { usePlantName } from "@/hooks/usePlantName";
import { usePlantEditor } from "@/hooks/usePlantEditor";

/** Save a section's fields, confirm with the form's toast, then close. */
export function useSectionSave(plant: Plant, onClose: () => void) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const getPlantName = usePlantName();
  const editor = usePlantEditor(plant);
  const saveAndClose = (next: Partial<Plant>) => {
    if (editor.save(next)) toast(t("plants.saved", { name: getPlantName(plant.id) }), "success");
    onClose();
  };
  return { ...editor, saveAndClose };
}

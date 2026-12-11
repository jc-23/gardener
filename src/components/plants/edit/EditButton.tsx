import { Pencil } from "lucide-react";
import { useTranslation } from "react-i18next";
import { IconButton } from "@/components/ui/IconButton";

/** The ✎ next to a section of the plant detail view (advanced mode only, the caller decides). */
export function EditButton({ section, onClick }: { section: string; onClick: () => void }) {
  const { t } = useTranslation();
  return <IconButton icon={Pencil} size="sm" label={t("plants.edit.editSection", { section })} onClick={onClick} />;
}

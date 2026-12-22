import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Shown for catalogue plants: fills the dialog with the catalogue values (saved only with "Speichern"). */
  onCatalogValues?: () => void;
  onSave: () => void;
  saveDisabled?: boolean;
  children: ReactNode;
}

/** The frame every section dialog of the plant detail view shares. */
export function EditDialog({ open, onClose, title, onCatalogValues, onSave, saveDisabled, children }: Props) {
  const { t } = useTranslation();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {onCatalogValues && (
            <Button variant="ghost" onClick={onCatalogValues} className="mr-auto">{t("plants.edit.catalogValues")}</Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
            <Button onClick={onSave} disabled={saveDisabled}>{t("common.save")}</Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">{children}</div>
    </Modal>
  );
}

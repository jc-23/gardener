import { useTranslation } from "react-i18next";
import { Download } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useStore } from "@/store";
import { useFormat } from "@/hooks/useFormat";
import type { SyncConflict } from "@/hooks/useBackendSync";
import { buildExportData, downloadJson } from "@/lib/dataExport";
import { snapshotAsExport } from "@/lib/syncState";

interface SyncConflictDialogProps {
  conflict: SyncConflict;
  open: boolean;
  /** Decide later: nothing is sent until then. */
  onClose: () => void;
  onTakeServer: () => void;
  onKeepDevice: () => void;
}

/** Both the server and this device have changed: the user picks one state and can save the other first. */
export function SyncConflictDialog({ conflict, open, onClose, onTakeServer, onKeepDevice }: SyncConflictDialogProps) {
  const { t } = useTranslation();
  const { formatDate } = useFormat();
  const lastSyncedAt = useStore((s) => s.lastSyncedAt);

  const sides = [
    {
      key: "server",
      title: t("shell.sync.conflict.server"),
      detail: t("shell.sync.conflict.savedAt", { time: formatDate(conflict.savedAt, "dateTime") }),
      backup: () => downloadJson(snapshotAsExport(conflict.data), "server"),
      action: t("shell.sync.conflict.useServer"),
      choose: onTakeServer,
    },
    {
      key: "device",
      title: t("shell.sync.conflict.device"),
      detail: lastSyncedAt
        ? t("shell.sync.conflict.lastSynced", { time: formatDate(lastSyncedAt, "dateTime") })
        : t("shell.sync.conflict.neverSynced"),
      backup: () => downloadJson(buildExportData(), "device"),
      action: t("shell.sync.conflict.useDevice"),
      choose: onKeepDevice,
    },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      role="alertdialog"
      title={t("shell.sync.conflict.title")}
      description={t("shell.sync.conflict.description")}
      footer={<Button variant="ghost" data-autofocus onClick={onClose}>{t("shell.sync.conflict.later")}</Button>}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {sides.map((side) => (
          <section key={side.key} aria-label={side.title} className="flex flex-col gap-3 rounded-lg border border-gray-200 p-3 dark:border-white/10">
            <div className="flex-1">
              <h3 className="font-medium">{side.title}</h3>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{side.detail}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={side.backup} aria-label={`${t("shell.sync.conflict.backup")}: ${side.title}`}>
              <Download size={16} aria-hidden="true" />
              {t("shell.sync.conflict.backup")}
            </Button>
            <Button variant="secondary" onClick={side.choose}>{side.action}</Button>
          </section>
        ))}
      </div>
    </Modal>
  );
}

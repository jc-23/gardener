import { useTranslation } from "react-i18next";
import { Table, type LucideIcon } from "lucide-react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

/**
 * "Kacheln | Tabelle" or "Liste | Tabelle" for large screens only: below lg a page always
 * shows its first view, so the switch is hidden there.
 */
export function ViewSwitch<V extends string>({ value, onChange, first }: {
  value: V;
  onChange: (v: V) => void;
  first: { value: V; label: string; icon: LucideIcon };
}) {
  const { t } = useTranslation();
  return (
    <div className="hidden lg:ml-auto lg:block">
      <SegmentedControl
        label={t("plants.view.label")}
        value={value}
        onChange={onChange}
        options={[first, { value: "table" as V, label: t("plants.view.table"), icon: Table }]}
        inline
      />
    </div>
  );
}

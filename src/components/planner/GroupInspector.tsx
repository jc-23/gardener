import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, RotateCcw, RotateCw, Trash2, TriangleAlert } from "lucide-react";
import type { Bed, CellPlanting, GroupMember, MilpaSettings, PlantGroup } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useFormat } from "@/hooks/useFormat";
import { usePlants } from "@/hooks/usePlants";
import { usePlantName } from "@/hooks/usePlantName";
import { DEFAULT_DELAY, MAX_DELAY_DAYS, MILPA_DEFAULTS, MILPA_LIMITS, groupMinCm, memberCounts, milpaSettings } from "@/lib/plantGroup";
import { blockSizeLimits, canRotate, rectOf, sizedRect, type Rect } from "@/lib/blocks";
import { NumberField, type SizeHint } from "./BlockInspector";

const SETTING_KEYS: (keyof MilpaSettings)[] = ["cornInRowCm", "cornRowsCm", "beansPerCorn", "squashCm"];

interface Props {
  bed: Bed;
  cell: CellPlanting;
  plant: Plant;
  cellCm: number;
  /** The group gets this rect (within its limits). */
  onResize: (rect: Rect) => void;
  onRotate: () => void;
  /** Stores a changed group (members, values) on the planting. */
  onGroup: (group: PlantGroup) => void;
  shownHint: SizeHint | null;
  onSizeHint: (hint: SizeHint | null) => void;
}

/** One typed offset: empty = the role's default (grey placeholder), applied on Enter or leaving the field. */
function DelayField({ member, onCommit }: { member: GroupMember; onCommit: (days: number | undefined) => void }) {
  const { t } = useTranslation();
  const value = member.delayDays === undefined ? "" : String(member.delayDays);
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(value);
  }
  const commit = () => {
    if (draft.trim() === "") return draft === value ? undefined : onCommit(undefined);
    const n = Math.round(Number(draft.replace(",", ".")));
    if (!Number.isFinite(n)) return setDraft(value);
    const days = Math.max(0, Math.min(MAX_DELAY_DAYS, n));
    if (days !== member.delayDays) onCommit(days);
    setDraft(String(days));
  };
  return (
    <Input
      label={t("planner.group.delay")}
      type="number"
      step={1}
      min={0}
      max={MAX_DELAY_DAYS}
      optional
      placeholder={String(DEFAULT_DELAY[member.role])}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }}
    />
  );
}

/**
 * Inspector part for a plant group (milpa): its size and turn, then one block per member (plant, variety,
 * plants, offset in days; a squash may have more varieties) and the schema values behind "Anpassen".
 * A value that would need more room than the group's rect is refused with a hint.
 */
export function GroupInspector({ bed, cell, plant, cellCm, onResize, onRotate, onGroup, shownHint, onSizeHint }: Props) {
  const { t } = useTranslation();
  const { formatNumber } = useFormat();
  const getPlantName = usePlantName();
  const plants = usePlants();
  const group = cell.group!;
  const rect = rectOf(cell);
  const [open, setOpen] = useState(false);
  const rectKey = (r: Rect) => `${r.x}-${r.y}-${r.w}-${r.h}`;
  const hint = shownHint && shownHint.plantId === cell.plantId && shownHint.rect === rectKey(rect) ? shownHint : null;
  const setHint = (text: string | null) => onSizeHint(text ? { text, rect: rectKey(rect), plantId: cell.plantId } : null);

  const options = useMemo(
    () => plants.map((p) => ({ value: p.id, label: getPlantName(p.id) })).sort((a, b) => a.label.localeCompare(b.label)),
    [plants, getPlantName],
  );
  const counts = memberCounts(cell, cellCm);
  const settings = milpaSettings(group);
  const squashes = group.members.filter((m) => m.role === "squash").length;

  const setMember = (i: number, change: Partial<GroupMember>) => {
    const members = group.members.map((m, j) => {
      if (j !== i) return m;
      const next = { ...m, ...change };
      for (const k of Object.keys(change) as (keyof GroupMember)[]) if (change[k] === undefined) delete next[k];
      return next;
    });
    onGroup({ ...group, members });
  };
  const addSquash = () => {
    const last = group.members.findLast((m) => m.role === "squash");
    onGroup({ ...group, members: [...group.members, { role: "squash", plantId: last?.plantId ?? "pumpkin" }] });
  };
  const removeMember = (i: number) => onGroup({ ...group, members: group.members.filter((_, j) => j !== i) });

  const setSetting = (key: keyof MilpaSettings, n: number) => {
    const [lo, hi] = MILPA_LIMITS[key];
    // Out of bounds: brought to the nearest bound (the field shows what was stored).
    const v = Math.min(hi, Math.max(lo, Math.round(n)));
    setGroup({ ...group, settings: { ...group.settings, [key]: v } });
  };
  /** New schema values, refused when the group then needs more than its rect (hint names the size it would need). */
  const setGroup = (next: PlantGroup) => {
    const min = groupMinCm(next);
    const along = (cell.rowDir ?? "length") === "length";
    const [w, h] = along ? [min.across, min.along] : [min.along, min.across];
    if (Math.ceil(w / cellCm) > rect.w || Math.ceil(h / cellCm) > rect.h) {
      setHint(t("planner.group.tooSmall", { w: formatNumber(w), h: formatNumber(h) }));
      return;
    }
    setHint(null);
    onGroup(next);
  };
  const resetSettings = () => {
    const { settings: _drop, ...rest } = group;
    setGroup(rest);
  };

  const lim = blockSizeLimits(cell, plant, cellCm);
  const resizeSide = (axis: "w" | "h", cm: number) => {
    const cells = Math.max(1, Math.round(cm / cellCm));
    const lo = axis === "w" ? lim.minW : lim.minH;
    const next = sizedRect(bed, cell, axis === "w" ? cells : rect.w, axis === "h" ? cells : rect.h, plant);
    if (!next) return setHint(t("planner.sizeNoFit"));
    if (rectKey(next) !== rectKey(rect)) onResize(next);
    onSizeHint(cells < lo ? { text: t("planner.blockMinHint", { cm: formatNumber(lo * cellCm) }), rect: rectKey(next), plantId: cell.plantId } : null);
  };
  const sideField = (axis: "w" | "h", label: string) => {
    const lo = axis === "w" ? lim.minW : lim.minH;
    return (
      <NumberField
        label={label}
        value={(axis === "w" ? rect.w : rect.h) * cellCm}
        min={lo * cellCm}
        step={cellCm}
        hint={t("planner.group.sizeFrom", { cm: formatNumber(lo * cellCm) })}
        onCommit={(cm) => resizeSide(axis, cm)}
      />
    );
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {sideField("w", t("planner.blockWidth"))}
        {sideField("h", t("planner.blockLength"))}
      </div>
      {hint && (
        <p role="status" className="flex items-center gap-1.5 text-sm text-warning">
          <TriangleAlert size={14} aria-hidden="true" className="shrink-0" />
          {hint.text}
        </p>
      )}
      {canRotate(cell, plant, cellCm) && (
        <Button variant="ghost" size="sm" onClick={onRotate}>
          <RotateCw size={16} aria-hidden="true" />
          {t("planner.rotate")}
        </Button>
      )}

      {group.members.map((m, i) => {
        const count = counts.find((c) => c.index === i)?.count ?? 0;
        return (
          <fieldset key={i} className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-white/10">
            <legend className="px-1 text-sm font-semibold text-gray-900 dark:text-gray-100">{t(`planner.group.roles.${m.role}`)}</legend>
            <div className="flex items-center justify-between gap-2 text-xs text-gray-500 tabular-nums dark:text-gray-400">
              <span>{t("planner.blockPlants", { count })}</span>
              {m.role === "squash" && squashes > 1 && (
                <IconButton icon={Trash2} label={t("planner.group.removeMember")} tone="danger" size="sm" onClick={() => removeMember(i)} className="-my-1" />
              )}
            </div>
            <Select label={t("planner.group.plant")} value={m.plantId} options={options} onChange={(e) => setMember(i, { plantId: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <Input label={t("planner.variety")} value={m.variety ?? ""} onChange={(e) => setMember(i, { variety: e.target.value || undefined })} />
              <DelayField member={m} onCommit={(days) => setMember(i, { delayDays: days })} />
            </div>
          </fieldset>
        );
      })}
      <Button variant="ghost" size="sm" onClick={addSquash}>
        <Plus size={16} aria-hidden="true" />
        {t("planner.group.addSquash")}
      </Button>

      <div>
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {t("planner.group.adjust")}
        </Button>
        {open && (
          <div className="mt-2 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              {SETTING_KEYS.map((key) => (
                <NumberField
                  key={key}
                  label={t(`planner.group.settings.${key}`)}
                  value={settings[key]}
                  min={MILPA_LIMITS[key][0]}
                  max={MILPA_LIMITS[key][1]}
                  step={1}
                  hint={t("planner.group.standard", { value: formatNumber(MILPA_DEFAULTS[key]) })}
                  onCommit={(n) => setSetting(key, n)}
                />
              ))}
            </div>
            {group.settings && (
              <Button variant="ghost" size="sm" onClick={resetSettings}>
                <RotateCcw size={16} aria-hidden="true" />
                {t("planner.group.reset")}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

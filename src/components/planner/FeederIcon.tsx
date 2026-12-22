import { useTranslation } from "react-i18next";
import { Sprout } from "lucide-react";
import type { RotationFeeder } from "@/lib/feeder";

const BARS = { heavy: 3, medium: 2, light: 1 } as const;

/** Nutrient demand at a glance: three, two or one filled bar; a sprout for soil improvers. `decorative` next to its name. */
export function FeederIcon({ feeder, decorative = false }: { feeder: RotationFeeder; decorative?: boolean }) {
  const { t } = useTranslation();
  const name = t(`planner.rotation.groups.${feeder}`);
  const a11y = decorative ? { "aria-hidden": true } : { role: "img", "aria-label": name };
  return (
    <span {...a11y} title={decorative ? undefined : name} className="inline-flex shrink-0 items-center">
      {feeder === "improver" ? (
        <Sprout size={14} className="text-garden-600 dark:text-garden-400" aria-hidden="true" />
      ) : (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="text-earth-700 dark:text-earth-300">
          {[0, 1, 2].map((i) => (
            <rect key={i} x={i * 4.5} y={8 - i * 4} width="3" height={4 + i * 4} rx="0.75" fill="currentColor" opacity={i < BARS[feeder] ? 1 : 0.25} />
          ))}
        </svg>
      )}
    </span>
  );
}

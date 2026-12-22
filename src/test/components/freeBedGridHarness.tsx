import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import i18next, { type i18n as I18n } from "i18next";
import { I18nextProvider } from "react-i18next";
import { DndContext } from "@dnd-kit/core";
import type { ComponentProps } from "react";
import { EditableBedGrid } from "@/components/planner/BedGrid";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed } from "@/types/garden";

/** Catalog plants; the carrot sown densely (3 × 25 cm) as in the plan's test plants. */
export const gridPlants = (plantsData as unknown as Plant[]).map((p) => (p.id === "carrot" ? { ...p, spacingCm: 3, rowSpacingCm: 25 } : p));
export const gridPlantMap = new Map(gridPlants.map((p) => [p.id, p]));

/** An i18next instance with the real locale files. */
export async function realI18n(lng = "de"): Promise<I18n> {
  const locale = (l: string) => JSON.parse(readFileSync(`public/locales/${l}/translation.json`, "utf8")) as Record<string, unknown>;
  const i18n = i18next.createInstance();
  await i18n.init({ lng, fallbackLng: false, resources: Object.fromEntries(["de", "en", "es", "fr"].map((l) => [l, { translation: locale(l) }])) });
  return i18n;
}

/** A free bed's editor grid (jsdom measures no width: 20 px cells at zoom 1). */
export function renderFreeGrid(i18n: I18n, bed: Bed, props: Partial<ComponentProps<typeof EditableBedGrid>> = {}) {
  const view = render(
    <I18nextProvider i18n={i18n}>
      <DndContext>
        <EditableBedGrid
          bed={bed}
          plantMap={gridPlantMap}
          getPlantName={(id) => i18n.t(`plants.catalog.${id}.name`)}
          mode="inspect"
          conflicts={new Map()}
          selectedKey={null}
          zoom={1}
          onActivate={() => {}}
          {...props}
        />
      </DndContext>
    </I18nextProvider>,
  );
  const blocks = () => Array.from(view.container.querySelectorAll<HTMLElement>("[data-block]"));
  return { ...view, blocks };
}

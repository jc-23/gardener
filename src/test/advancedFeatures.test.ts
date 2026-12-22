import { describe, it, expect, beforeEach } from "vitest";
import { useStore } from "@/store";
import { buildExportData, type GardenerExport } from "@/lib/dataExport";
import { importAllData } from "@/lib/dataImport";
import { applySnapshot } from "@/hooks/useBackendSync";

const backup = (settings: Partial<GardenerExport["data"]["settings"]>): GardenerExport => {
  const data = buildExportData();
  return { ...data, data: { ...data.data, settings: { ...data.data.settings, ...settings } } };
};

describe("advanced features switch", () => {
  beforeEach(() => useStore.setState({ advancedFeatures: false }));

  it("is off by default", () => {
    expect(useStore.getInitialState().advancedFeatures).toBe(false);
  });

  it("setAdvancedFeatures switches it", () => {
    useStore.getState().setAdvancedFeatures(true);
    expect(useStore.getState().advancedFeatures).toBe(true);
  });

  it("is persisted", () => {
    const { partialize } = useStore.persist.getOptions();
    useStore.getState().setAdvancedFeatures(true);
    expect(partialize!(useStore.getState())).toMatchObject({ advancedFeatures: true });
  });

  it("the backup carries it", () => {
    useStore.getState().setAdvancedFeatures(true);
    expect(buildExportData().data.settings.advancedFeatures).toBe(true);
  });

  it("an old backup keeps the local value; a new one sets it", () => {
    useStore.getState().setAdvancedFeatures(true);
    const old = backup({});
    delete old.data.settings.advancedFeatures;
    importAllData(old, "overwrite");
    expect(useStore.getState().advancedFeatures).toBe(true);
    importAllData(backup({ advancedFeatures: false }), "overwrite");
    expect(useStore.getState().advancedFeatures).toBe(false);
  });

  it("sync: a snapshot without it keeps the local value; one with it sets it", () => {
    useStore.getState().setAdvancedFeatures(true);
    applySnapshot({ settings: { theme: "dark" } }, "adopt");
    expect(useStore.getState().advancedFeatures).toBe(true);
    applySnapshot({ settings: { advancedFeatures: false } }, "adopt");
    expect(useStore.getState().advancedFeatures).toBe(false);
  });
});

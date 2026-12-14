import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { ReactElement } from "react";
import { CalendarPage } from "@/components/calendar/CalendarPage";
import { TaskCalendar } from "@/components/calendar/TaskCalendar";
import { HarvestLog } from "@/components/harvest/HarvestLog";
import { useFrostRisk } from "@/components/weather/frost";
import { useWeatherAlerts } from "@/components/weather/alerts";
import { useBeds } from "@/components/records/useBeds";
import { useHarvestReady } from "@/hooks/useHarvestReady";
import { useGardenMetrics } from "@/hooks/useGardenMetrics";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting, SeasonArchive } from "@/types/garden";
import type { HarvestEntry } from "@/types/harvest";
import { seed, setupPlannerEnv } from "./sequenceHarness";

const free = (id: string, cells: CellPlanting[]): Bed =>
  ({ id, name: `Beet ${id}`, x: 0, y: 0, width: 13, height: 26, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells });
const at = (plantId: string, y: number, over: Partial<CellPlanting> = {}): CellPlanting => ({ cellX: 0, cellY: y, plantId, kind: "single", spanX: 6, spanY: 6, ...over });
const cabbage = at("cabbage", 0, { plantedDate: "2026-09-10" });
const archive = (season: string, beds: Bed[]): SeasonArchive => ({ season, gardenId: "g1", gardenName: "Garten", beds, archivedAt: `${season}-12-12T08:00:00.000Z` });
const harvest = (id: string, date: string, weightGrams: number, plantId = "zucchini"): HarvestEntry => ({ id, gardenId: "g1", bedId: "1", plantId, date, weightGrams });

const day = (y: number, m: number, d: number) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(y, m - 1, d, 12)); };
function Where() { return <output data-testid="where">{useLocation().search}</output>; }
const show = (page: ReactElement, search = "") => render(<MemoryRouter initialEntries={[{ pathname: "/", search }]}><ToastProvider>{page}</ToastProvider><Where /></MemoryRouter>);
const picker = () => screen.queryByRole("combobox", { name: "season.pick" });
const options = () => within(picker()!).getAllByRole("option").map((o) => (o as HTMLOptionElement).value);
const rows = () => screen.getAllByRole("img").map((r) => r.getAttribute("aria-label") ?? "").filter((l) => /: plants\.details/.test(l)).map((l) => l.split(":")[0]);
const frost = (date: string) => { const n = { date, tempMin: -3 }; return { nights: [n], coldest: n, severity: "danger" as const }; };

beforeEach(() => {
  setupPlannerEnv();
  seed([free("1", [cabbage, at("cucumber", 8)])]);
  useStore.setState((s) => ({
    gardens: s.gardens.map((g) => ({ ...g, season: "2027" })),
    seasonArchives: [archive("2026", [free("1", [cabbage, at("onion", 8, { plantedDate: "2026-03-20" })])]), archive("2025", [free("1", [at("corn", 0)])])],
    harvests: [harvest("a", "2026-07-25", 3000), harvest("b", "2026-12-01", 500, "cabbage"), harvest("c", "2025-08-01", 9000, "corn")],
    lastFrostDate: "2026-05-18",
  }));
  day(2026, 12, 14);
});
afterEach(() => { cleanup(); vi.useRealTimers(); useStore.setState({ seasonArchives: [], harvests: [] }); });

describe("what stands today", () => {
  it("no frost warning for next season's plan; from its planting time there is one", () => {
    const { result, unmount } = renderHook(() => useFrostRisk(frost("2026-12-15")));
    expect(result.current.plantIds).toEqual([]);
    unmount();
    day(2027, 1, 10);
    expect(renderHook(() => useFrostRisk(frost("2027-01-11"))).result.current.plantIds).toEqual([]);
    day(2027, 6, 10);
    expect(renderHook(() => useFrostRisk(frost("2027-06-11"))).result.current.plantIds).toEqual(["cucumber"]);
  });
  it("no watering hint for planned crops, one once they stand", () => {
    const days = (month: string) => [15, 16, 17].map((d) => ({ date: `${month}-${d}`, tempMin: 2, tempMax: 6, precipitation: 0, description: "", icon: "01d", humidity: 60, windSpeed: 5 }));
    const watering = (month: string) => {
      const { result, unmount } = renderHook(() => useWeatherAlerts(days(month) as never));
      const n = result.current.alerts.filter((a) => a.type === "watering").length;
      unmount();
      return n;
    };
    useStore.setState((st) => ({
      gardens: st.gardens.map((g) => ({ ...g, beds: [free("1", [at("cucumber", 8)])] })), seasonArchives: [archive("2026", [free("1", [])])],
    }));
    expect(watering("2026-12")).toBe(0);
    day(2027, 7, 14);
    expect(watering("2027-07")).toBe(1);
  });
  it("the archived cabbage is ripe and counted for the season of the calendar year", () => {
    const now = new Date();
    expect(renderHook(() => useHarvestReady(now)).result.current.map((r) => r.plantId)).toEqual(["cabbage"]);
    const forecast = () => Object.keys(renderHook(() => useGardenMetrics()).result.current.harvest.forecast.byPlant);
    expect(forecast()).not.toContain("cucumber");
    day(2027, 1, 1);
    expect(forecast()).toContain("cucumber");
  });
  it("a bed knows the crops of the current season", () => {
    expect([...renderHook(() => useBeds()).result.current.byId.get("1")!.plantIds]).toEqual(["cabbage", "onion"]);
  });
});

describe("calendar", () => {
  it("opens with the calendar year, offers the plan and the past", async () => {
    show(<CalendarPage />);
    expect(options()).toEqual(["2027", "2026", "2025"]);
    expect(picker()).toHaveValue("2026");
    expect(rows().sort()).toEqual(["cabbage", "onion"]);
    expect(screen.getAllByText("calendar.today").length).toBeGreaterThan(0);
    await userEvent.setup({ advanceTimers: () => {} }).selectOptions(picker()!, "2027");
    expect(screen.getByTestId("where")).toHaveTextContent("season=2027");
    expect(rows().sort()).toEqual(["cabbage", "cucumber"]);
    expect(screen.queryByText("calendar.today")).toBeNull();
    expect(screen.queryByText(/calendar.nowDue/)).toBeNull();
  });
  it("the plan asks nobody to sow what stands since last year", () => {
    show(<CalendarPage />, "?season=2027");
    const label = (name: string) => screen.getAllByRole("img").map((r) => r.getAttribute("aria-label") ?? "").find((l) => l.startsWith(`${name}: `));
    expect(label("cabbage")).not.toMatch(/sowIndoors|sowOutdoors|transplant/);
    expect(label("cabbage")).toMatch(/harvest/);
    expect(label("cucumber")).toMatch(/transplant/);
  });
  it("a past season without planting dates says so", () => {
    show(<CalendarPage />, "?season=2025");
    expect(screen.getByText("calendar.seasonUndated")).toBeInTheDocument();
    expect(rows()).toEqual(["corn"]);
  });
  it("in January it shows the new season", () => {
    day(2027, 1, 1);
    show(<CalendarPage />);
    expect(picker()).toHaveValue("2027");
    expect(options()).toEqual(["2027", "2026", "2025"]);
  });
});

describe("tasks", () => {
  const generate = async () => {
    act(() => useStore.setState({ tasks: [] }));
    show(<TaskCalendar />);
    await userEvent.setup({ advanceTimers: () => {} }).click(screen.getAllByRole("button", { name: "calendar.generate" })[0]);
    return [...new Set(useStore.getState().tasks.map((x) => x.dueDate.slice(0, 4)))];
  };
  afterEach(() => useStore.setState({ tasks: [] }));
  it("generated from next year's plan they are due next year", async () => {
    expect(await generate()).toEqual(["2027"]);
  });
  it("a garden whose season is over plans for the running year", async () => {
    act(() => useStore.setState((s) => ({ gardens: s.gardens.map((g) => ({ ...g, season: "2025" })) })));
    expect(await generate()).toEqual(["2026"]);
  });
  it("a task of a bed only the archive still has keeps its bed name", () => {
    act(() => useStore.setState((s) => ({
      seasonArchives: [archive("2026", [free("1", []), free("old", [cabbage])])],
      tasks: [{ id: "t", gardenId: s.gardens[0].id, bedId: "old", title: "Netz abnehmen", type: "custom", dueDate: "2026-12-14" }],
    })));
    show(<TaskCalendar />);
    expect(screen.getByText(/Beet old/)).toBeInTheDocument();
  });
});

describe("harvest log", () => {
  const log = () => screen.getByRole("region", { name: "harvest.log" });
  it("shows the current season only, another one on request", async () => {
    show(<HarvestLog />);
    expect(options()).toEqual(["2026", "2025"]);
    expect(within(log()).queryByText("corn")).toBeNull();
    expect(within(log()).getByText("cabbage")).toBeInTheDocument();
    expect(screen.getByText("harvest.last30")).toBeInTheDocument();
    await userEvent.setup({ advanceTimers: () => {} }).selectOptions(picker()!, "2025");
    expect(within(log()).getByText("corn")).toBeInTheDocument();
    expect(within(log()).queryByText("cabbage")).toBeNull();
    expect(screen.queryByText("harvest.last30")).toBeNull();
  });
  it("one season only: nothing to choose", () => {
    act(() => useStore.setState((s) => ({ harvests: s.harvests.filter((h) => h.id !== "c") })));
    show(<HarvestLog />);
    expect(picker()).toBeNull();
  });
  it("January starts empty and leads back to the last season", async () => {
    day(2027, 1, 2);
    show(<HarvestLog />);
    expect(screen.getByText("harvest.seasonEmptyTitle")).toBeInTheDocument();
    await userEvent.setup({ advanceTimers: () => {} }).click(screen.getByRole("button", { name: "harvest.toSeason" }));
    expect(picker()).toHaveValue("2026");
  });
});

import { useSeasonSwitch } from "@/hooks/useSeasonSwitch";
import { GardenPlanner } from "./GardenPlanner";
import { SeasonView } from "./SeasonView";

/**
 * The planner of the running season, or the read-only view of a past one (`?season=`). Only one of them is mounted: an
 * archived bed has the id of today's bed, so no key, menu or drag of the editor may exist while one is shown.
 */
export function PlannerPage() {
  const { archive } = useSeasonSwitch();
  return archive ? <SeasonView /> : <GardenPlanner />;
}

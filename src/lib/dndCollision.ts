import { pointerWithin, rectIntersection, type CollisionDetection, type Modifier } from "@dnd-kit/core";
import { getEventCoordinates } from "@dnd-kit/utilities";

/**
 * Collision for the planner. Grid beds keep dnd-kit's default (rect intersection) exactly.
 * In a free bed a plant from the palette lands on the cell under the pointer (the 10 cm
 * cells are much smaller than the drag tile); without a cell under it, the default applies.
 * Moving a planting (kind "cell") always keeps the default.
 */
export function plannerCollision(freeBed: boolean): CollisionDetection {
  if (!freeBed) return rectIntersection;
  return (args) => {
    if (args.active.data.current?.kind === "cell") return rectIntersection(args);
    const hits = pointerWithin(args);
    return hits.length > 0 ? hits : rectIntersection(args);
  };
}

/** The drag tile centred on the pointer (as @dnd-kit/modifiers' snapCenterToCursor). */
export const centreOnPointer: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
  const start = activatorEvent ? getEventCoordinates(activatorEvent) : null;
  if (!draggingNodeRect || !start) return transform;
  return {
    ...transform,
    x: transform.x + start.x - draggingNodeRect.left - draggingNodeRect.width / 2,
    y: transform.y + start.y - draggingNodeRect.top - draggingNodeRect.height / 2,
  };
};

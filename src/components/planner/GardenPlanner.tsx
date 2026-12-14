import { useState, useRef, useMemo, useCallback, useEffect, useLayoutEffect } from "react";
import { isGroup, newMilpaGroup } from "@/lib/plantGroup";
import { groupName } from "./groupText";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Plus, Trash2, Download, Upload, Archive, Share2, Undo2, Copy, Printer, ChevronDown, ChevronUp, LayoutGrid, Fence, X, Sprout, Clipboard, TriangleAlert, Move, ArrowRight, RotateCw, RotateCcw, ClipboardPaste, ArrowLeft,
} from "lucide-react";
import {
  DndContext, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors, DragOverlay,
  type DragStartEvent, type DragEndEvent, type DragMoveEvent, type Modifier,
} from "@dnd-kit/core";
import { useStore } from "@/store";
import { resizeToastText } from "@/lib/resizeToast";
import { useShallow } from "zustand/react/shallow";
import { usePlants, usePlantMap } from "@/hooks/usePlants";
import { FREE_CELL_CM, atNeedSize, bedPlantTotal, canRotate, cellSizeOf, needRect, clashes, isFreeBed, rectsOverlap, tooTight, kindOf, movedPlanting, newPlanting, parseCellKey, pastedPlanting, plantingAt, previewPaste, previewPlace, rectOf, spanRect, type PlantingKind, type PlantingPreview, type Rect, overlapsInTime } from "@/lib/blocks";
import { usePlantName } from "@/hooks/usePlantName";
import { adviseThisYear, standsSinceEarlierYear } from "@/lib/rotationYear";
import { bedPauseFor, bedPauseHits, pauseAreas, plantingPauseHit, type PauseHit } from "@/lib/familyPause";
import { feederOf } from "@/lib/feeder";
import { expiredPlantings, firstHarvestYearOf, fixedInBed, standingExpired, standingOf, standingYear } from "@/lib/standing";
import { useFormat } from "@/hooks/useFormat";
import { useUndo } from "@/hooks/useUndo";
import { useToday } from "@/hooks/useToday";
import { useSeasonSwitch } from "@/hooks/useSeasonSwitch";
import { useSpanOf } from "@/hooks/useSpanOf";
import { bedSections, cropIdsAt, defaultSection, sectionAtMonth, freeCellsAt, seasonSpanOf, overlapDays, raisingStart, sectionLayers, sectionWindow, showSequence } from "@/lib/sequence";
import { applyEnds, gridPlacement, predecessorPlacement, successorDates, withoutEnded } from "@/lib/sequencePlace";
import { gridStation } from "@/lib/multisow";
import { useOpenAddOnNavigate } from "@/hooks/useOpenAddOnNavigate";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { Card } from "@/components/ui/Card";
import { Menu, type MenuItem } from "@/components/ui/Menu";
import { ContextMenu } from "@/components/ui/ContextMenu";
import { plantingMenu, type PlantingAction } from "@/lib/plantingMenu";
import { Tabs } from "@/components/ui/Tabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { List, ListRow } from "@/components/ui/List";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { useToast, useConfirmDelete } from "@/components/ui/Toast";
import { cellsUndo } from "@/lib/cellsUndo";
import type { Bed, CellPlanting, Garden } from "@/types/garden";
import { getFrostProtectionWeeks } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { generateShareUrl, importedBedFields } from "@/lib/sharing";
import { centreOnPointer, plannerCollision } from "@/lib/dndCollision";
import { toISODate } from "@/lib/format";
import { getGardenSowingAgenda, getPlantableNow } from "@/lib/advisor";
import { usePointerFine } from "./usePointerFine";
import { blockDragTarget, blockDropTarget, dragTap, moveDropOutcome, moveRefusal, type CellPos } from "@/lib/moveCell";
import { findPlanting, plantingKey, plantingsAtCorner, refOf, refOfKey } from "@/lib/plantingRef";
import { validatePlacement, analyzeNeighbours, getCellConflicts, getPlacementHints } from "@/lib/placementValidation";
import { recommendBedPlanting, getRecommendedPlants, type PlantingStrategy, type PlantingDirection } from "@/lib/bedRecommendation";
import { wideBeds } from "@/lib/overviewWide";
import { CropRotation } from "./CropRotation";
import { SeasonPicker } from "./SeasonPicker";
import { PlantPalette } from "./PlantPalette";
import { PrintBedLayout } from "./PrintBedLayout";
import { BedOverviewCard } from "./BedOverviewCard";
import { BedEditor } from "./BedEditor";
import { CellInspector, type InspectorSequence } from "./CellInspector";
import { blockCountText, blockSizeText } from "./BlockInspector";
import { PlaceSettings, draftText } from "./PlaceSettings";
import { DEFAULT_FORM, draftTurns, formOf, newDraft, turnDraft, type PlaceForm } from "@/lib/placeDraft";
import { AutoFillDialog, BedDialog, draftToBed, type BedDraft } from "./PlannerDialogs";

type BedDialogState = { open: false } | { open: true; bedId?: string };

/** A block card sits 1 px inside its cells (m-px): its grid origin is 1 px up and left. */
const blockOrigin = (r: { left: number; top: number }) => ({ left: r.left - 1, top: r.top - 1 });

/**
 * Free beds: the drag preview of a block jumps from cell to cell exactly where
 * the drop would put its top-left, snapped into the bed at the edge (same rule as
 * handleDragEnd). Only blocks carry `cellPx`.
 */
const snapBlockDrag: Modifier = ({ transform, active, activatorEvent, activeNodeRect }) => {
  const data = active?.data.current;
  const cellPx = data?.cellPx as number | undefined;
  if (!data || !cellPx || !activeNodeRect || !(activatorEvent instanceof MouseEvent)) return transform;
  const start = { x: activatorEvent.clientX, y: activatorEvent.clientY };
  const origin = blockOrigin(activeNodeRect);
  const [x, y] = [data.x as number, data.y as number];
  const block = { x, y, w: data.w as number, h: data.h as number };
  // Pointer outside the bed: the drop cancels, so the preview follows the cells without snapping.
  const to = blockDragTarget(block, { width: data.bedW as number, height: data.bedH as number }, origin, cellPx, start, transform)
    ?? blockDropTarget(block, origin, cellPx, start, transform);
  return { ...transform, x: (to.x - x) * cellPx, y: (to.y - y) * cellPx };
};

/** The planting a UI key ("x-y" or "x-y-YYYY-MM-DD") stands for. */
function findByKey(bed: Bed, key: string): CellPlanting | undefined {
  const ref = refOfKey(key);
  return ref ? findPlanting(bed, ref) : undefined;
}

function bedNow(gardenId: string, bedId: string): Bed | undefined {
  return useStore.getState().gardens.find((g) => g.id === gardenId)?.beds.find((b) => b.id === bedId);
}

/** Key of the planting with this corner and planting date in the store right now (after a change). */
function keyNow(gardenId: string, bedId: string, x: number, y: number, plantedDate?: string): string {
  const bed = bedNow(gardenId, bedId);
  const c = bed && plantingsAtCorner(bed, x, y).find((p) => p.plantedDate === plantedDate);
  return bed && c ? plantingKey(bed, c) : `${x}-${y}`;
}

export function GardenPlanner() {
  const { t } = useTranslation();
  const pointerFine = usePointerFine();
  const { formatDate, formatNumber } = useFormat();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    gardens, storedActiveGardenId, addGarden, setActiveGarden, addBed, updateBed, deleteBed, deleteGarden,
    setCell, updateCell, removeCell, togglePath, archiveSeason, seasonArchives, gridCellSizeCm, lastFrostDate,
    duplicateGarden, duplicateBed, restoreBed, restoreGarden, placeBlock,
  } = useStore(useShallow((s) => ({
    gardens: s.gardens, storedActiveGardenId: s.activeGardenId, addGarden: s.addGarden, setActiveGarden: s.setActiveGarden,
    addBed: s.addBed, updateBed: s.updateBed, deleteBed: s.deleteBed, deleteGarden: s.deleteGarden, setCell: s.setCell,
    updateCell: s.updateCell, removeCell: s.removeCell, togglePath: s.togglePath, archiveSeason: s.archiveSeason,
    seasonArchives: s.seasonArchives, gridCellSizeCm: s.gridCellSizeCm, lastFrostDate: s.lastFrostDate,
    duplicateGarden: s.duplicateGarden, duplicateBed: s.duplicateBed, restoreBed: s.restoreBed, restoreGarden: s.restoreGarden,
    placeBlock: s.placeBlock,
  })));
  const plants = usePlants();
  const plantMap = usePlantMap();
  const getPlantName = usePlantName();
  const { toast, confirm } = useToast();
  const confirmDelete = useConfirmDelete();
  const { pushUndo, undo, canUndo } = useUndo();
  // Undo found the bed changed since (sync or another tab): nothing is overwritten.
  const staleUndo = useCallback(() => toast(t("planner.bedResizeUndoStale"), "warning"), [toast, t]);

  // Fall back to the first garden: a stale selection must not hide the beds.
  const activeGarden = gardens.find((g) => g.id === storedActiveGardenId) ?? gardens[0];
  const activeGardenId = activeGarden?.id ?? null;
  // Wider than long: width and height share a cell size, so no conversion to cm.
  const wide = useMemo(() => wideBeds(activeGarden?.beds ?? []), [activeGarden?.beds]);

  // The open bed lives in the URL (?bed=…) so the back button returns to the overview.
  const bedParam = searchParams.get("bed");
  const openBed = activeGarden?.beds.find((b) => b.id === bedParam) ?? null;
  // Crop sequences: the sections of the open bed's year and the chosen one (reset when another bed opens).
  const advancedFeatures = useStore((s) => s.advancedFeatures);
  const today = useToday();
  const spanOf = useSpanOf(openBed, plantMap);
  const seqYear = Number(activeGarden?.season) || today.getFullYear();
  const sections = useMemo(
    () => (openBed && showSequence(openBed) ? bedSections(openBed, spanOf, seqYear) : null),
    [openBed, spanOf, seqYear],
  );
  // The choice keeps its first month: after a date change moves the sections, the section with that month stays chosen.
  const [sectionPick, setSectionPick] = useState<{ bedId: string; month: number } | null>(null);
  const pickedIdx = sections && openBed && sectionPick?.bedId === openBed.id ? sectionAtMonth(sections, sectionPick.month) : -1;
  const sectionIdx = sections && openBed ? (pickedIdx >= 0 ? pickedIdx : defaultSection(sections, today, seqYear)) : -1;
  const section = sections && sectionIdx >= 0 ? sections[sectionIdx] : null;
  const layers = useMemo(
    () => {
      if (!openBed || !section) return undefined;
      return sectionLayers(openBed, section, seqYear, spanOf);
    },
    [openBed, section, seqYear, spanOf],
  );
  // A later section (after the first with plantings): a new planting follows what stood there before.
  const seqPlace = useMemo(() => {
    const first = sections ? sections.findIndex((s) => !s.empty) : -1;
    if (!advancedFeatures || !openBed || !sections || !section || first < 0 || sectionIdx <= first) return null;
    const window = sectionWindow(section, seqYear);
    return { window, bed: withoutEnded(openBed, window, spanOf), start: toISODate(window.start) };
  }, [advancedFeatures, openBed, sections, section, sectionIdx, seqYear, spanOf]);
  // Neighbours and conflicts count among the plantings of the chosen section only.
  const viewBed = useMemo(() => (openBed && layers ? { ...openBed, cells: layers.map((l) => l.planting) } : openBed), [openBed, layers]);
  // The plantings that fill their ground in the chosen section: what a tap on the bed means.
  const shown = useMemo(() => (layers ? new Set(layers.filter((l) => l.role === "fill").map((l) => l.planting)) : null), [layers]);
  // A deep link (?bed=…) into another garden switches to that garden.
  useEffect(() => {
    if (!bedParam || openBed) return;
    const owner = gardens.find((g) => g.beds.some((b) => b.id === bedParam));
    if (owner) setActiveGarden(owner.id);
  }, [bedParam, openBed, gardens, setActiveGarden]);

  // --- Modes: inspect (default) · place (a palette plant is chosen) · path · move (a planting is moved) ---
  const [initialPlant] = useState<Plant | null>(() => {
    const id = (location.state as { placePlantId?: string } | null)?.placePlantId;
    return (id && plantMap.get(id)) || null;
  });
  // One bed, or a deep link into a bed (?bed=… from "Jetzt säen"): place right away; else pick the bed first.
  const singleBed = (activeGarden?.beds.length ?? 0) === 1 || !!openBed;
  const [placingPlant, setPlacingPlant] = useState<Plant | null>(singleBed ? initialPlant : null);
  const [pathMode, setPathMode] = useState(false);
  // Free beds, touch: the first corner of a path rectangle; the next tap sets or clears the rectangle.
  // `on` = set paths (the corner is not a path yet).
  const [pathCorner, setPathCorner] = useState<(CellPos & { on: boolean }) | null>(null);
  // Leaving path mode (any way: button, palette, Escape, bed switch) drops the corner.
  if (!pathMode && pathCorner) setPathCorner(null);
  // Move mode: key ("x-y") of the cell whose planting the next tap on a free cell moves.
  const [movingKey, setMovingKey] = useState<string | null>(null);
  const [inspectKey, setInspectKey] = useState<string | null>(null);
  // "Danach …" / "Davor …": the planting whose ground gets the plant chosen next in the palette.
  const [seqPick, setSeqPick] = useState<{ key: string; dir: "after" | "before" } | null>(null);
  // Copy (Ctrl+C / "Kopieren"): the planting as a template, and the kind of bed it came from.
  // Kept until the next copy or a reload; pasting only into a bed of the same kind.
  const [copied, setCopied] = useState<{ cell: CellPlanting; free: boolean } | null>(null);
  // Paste mode: place mode with the copy as template. Ends with place mode (Esc, palette, bed switch, …).
  const [pasteOn, setPasteOn] = useState(false);
  if (pasteOn && !placingPlant) setPasteOn(false);
  // Placing a plant group (milpa): place mode with corn and this flag. Ends with place mode, as pasting does.
  const [placingGroup, setPlacingGroup] = useState(false);
  if (placingGroup && (!placingPlant || pasteOn)) setPlacingGroup(false);
  // Not tied to advanced features: "Mehr davon setzen" on an existing group places another (the palette entry is).
  const groupOn = placingGroup && !!placingPlant && !!openBed && isFreeBed(openBed);
  // What a tap places on top of the plant: the group's kind and members (none for a plain plant).
  const groupGiven = useMemo((): Pick<CellPlanting, "kind" | "group"> | null => (groupOn ? { kind: "group", group: newMilpaGroup() } : null), [groupOn]);
  const pasteTemplate = pasteOn && copied && placingPlant?.id === copied.cell.plantId ? copied.cell : undefined;
  // Free beds: the planting being placed, pasted or moved is turned by 90 degrees (R / ↻). Ends with the mode.
  const [turned, setTurned] = useState(false);
  const turnMode = `${bedParam ?? ""}|${placingPlant?.id ?? ""}|${pasteOn}|${movingKey ?? ""}`;
  const [prevTurnMode, setPrevTurnMode] = useState(turnMode);
  if (prevTurnMode !== turnMode) {
    setPrevTurnMode(turnMode);
    setTurned(false);
  }
  // Free beds, placing a plain plant: its shape is set before it is placed. Kind, direction and row length stay for
  // the next plant until the bed is left; hand-made sizes and clump values only for this plant while it is placed.
  const [placeForm, setPlaceForm] = useState<{ bedId: string | null; form: PlaceForm }>({ bedId: bedParam, form: DEFAULT_FORM });
  if (placeForm.bedId !== bedParam) setPlaceForm({ bedId: bedParam, form: DEFAULT_FORM });
  const [placeEdit, setPlaceEdit] = useState<CellPlanting | null>(null);
  if (placeEdit && (placeForm.bedId !== bedParam || placeEdit.plantId !== placingPlant?.id)) setPlaceEdit(null);
  const draftFor = useCallback((plant: Plant): CellPlanting | null => {
    if (!openBed || !isFreeBed(openBed)) return null;
    return placeEdit?.plantId === plant.id ? placeEdit : newDraft(openBed, plant, placeForm.form);
  }, [openBed, placeEdit, placeForm]);
  const draft = useMemo(() => (placingPlant && !groupOn && !pasteTemplate ? draftFor(placingPlant) : null), [placingPlant, groupOn, pasteTemplate, draftFor]);
  const changeDraft = useCallback((next: CellPlanting) => {
    if (!openBed) return;
    setPlaceEdit(next);
    setPlaceForm((prev) => ({ bedId: prev.bedId, form: formOf(openBed, next, prev.form) }));
  }, [openBed, setPlaceEdit, setPlaceForm]);
  const [pendingPlant, setPendingPlant] = useState<Plant | null>(singleBed ? null : initialPlant);
  const [activeDragPlant, setActiveDragPlant] = useState<Plant | null>(null);
  // Free beds, mouse drag of a planting: the tap its drop stands for (see dragTap), for the preview; null outside the bed.
  const [blockDragTap, setBlockDragTap] = useState<CellPos | null>(null);
  // Dragging a planting in the bed: its preview vanishes on drop instead of flying back to the old cell.
  // Kept after the drop on purpose, so the drop itself still sees it (reset by the next drag).
  const [draggingFromBed, setDraggingFromBed] = useState(false);
  // Free beds: size (px) of the block being dragged, for a preview in its size.
  const [dragBlockSize, setDragBlockSize] = useState<{ width: number; height: number } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  // 1 = the bed fits its column (BedGrid measures); zoom scales from there.
  const [zoom, setZoom] = useState(1);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Mobile sheet height: "peek" keeps the bed visible (actions only), "full" shows everything.
  const [sheetFull, setSheetFull] = useState(false);

  const [bedDialog, setBedDialog] = useState<BedDialogState>({ open: false });
  // "Beet hinzufügen" from other pages (useAddBed) lands here with the dialog open.
  useOpenAddOnNavigate(useCallback(() => setBedDialog({ open: true }), [setBedDialog]));
  const [autoFillBedId, setAutoFillBedId] = useState<string | null>(null);
  const [newGardenOpen, setNewGardenOpen] = useState(false);
  const [gardenName, setGardenName] = useState("");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [showPrint, setShowPrint] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Leaving or switching the bed (also via the URL / browser back) resets the
  // per-bed modes. The plant being placed belongs to the bed it was picked in:
  // it only survives the step from the overview into a bed (a plant chosen
  // there, or a deep link), never a switch to another bed.
  const [prevBedParam, setPrevBedParam] = useState(bedParam);
  if (prevBedParam !== bedParam) {
    setPrevBedParam(bedParam);
    setInspectKey(null);
    setPathMode(false);
    setMovingKey(null);
    setSheetOpen(false);
    if (!bedParam || prevBedParam) setPlacingPlant(null);
    setZoom(1);
  }

  // The planting being moved. When it is gone (undo, "Beet leeren", removed), move mode ends.
  const movingCell = openBed && movingKey ? findByKey(openBed, movingKey) : undefined;
  if (movingKey && !movingCell) setMovingKey(null);

  const mode = pathMode ? "path" : movingCell ? "move" : placingPlant ? "place" : "inspect";

  // Free beds, touch: the cell of the first tap while placing or moving. The preview shows what a
  // second tap inside it sets. Tied to the mode it was made in: any change of mode drops it (turning keeps it:
  // the same spot is then shown turned).
  const previewMode = `${bedParam ?? ""}|${placingPlant?.id ?? ""}|${pasteTemplate ? "paste" : ""}|${movingKey ?? ""}|${pathMode}`;
  const [tapPreview, setTapPreview] = useState<{ tap: CellPos; mode: string } | null>(null);
  const previewTap = tapPreview?.mode === previewMode ? tapPreview.tap : null;

  const openBedById = useCallback((bedId: string) => {
    setZoom(1);
    setInspectKey(null);
    setPathMode(false);
    setMovingKey(null);
    setFeedback(null);
    if (pendingPlant) {
      setPlacingPlant(pendingPlant);
      setPendingPlant(null);
    }
    setSearchParams({ bed: bedId });
  }, [pendingPlant, setSearchParams, setZoom, setInspectKey, setPathMode, setMovingKey, setFeedback, setPlacingPlant, setPendingPlant]);

  /** Crop sequences: a badge (another crop on the same ground) was tapped: inspect that planting. */
  const selectKey = useCallback((key: string) => {
    setPlacingPlant(null);
    setPathMode(false);
    setMovingKey(null);
    setInspectKey(key);
    setSheetOpen(true);
  }, [setPlacingPlant, setPathMode, setMovingKey, setInspectKey, setSheetOpen]);

  const closeBed = useCallback(() => {
    setPlacingPlant(null);
    setPathMode(false);
    setMovingKey(null);
    setInspectKey(null);
    setSheetOpen(false);
    setSearchParams({});
  }, [setSearchParams, setPlacingPlant, setPathMode, setMovingKey, setInspectKey, setSheetOpen]);

  // Deep link from the plant detail page: navigate("/planner", { state: { placePlantId } }).
  // Read once on mount; with a single bed placing starts right away, otherwise
  // the overview asks for a bed first.
  const placePlantId = (location.state as { placePlantId?: string } | null)?.placePlantId;
  useEffect(() => {
    if (!placePlantId) return;
    const beds = activeGarden?.beds ?? [];
    navigate({ pathname: location.pathname, search: beds.length === 1 ? `?bed=${beds[0].id}` : location.search }, { replace: true, state: null });
  }, [placePlantId, activeGarden, navigate, location.pathname, location.search]);

  // Clear feedback after 4 s
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  // Close the print view via the custom event from PrintBedLayout
  useEffect(() => {
    const handler = () => setShowPrint(false);
    window.addEventListener("close-print-view", handler);
    return () => window.removeEventListener("close-print-view", handler);
  }, []);

  // --- Analysis of the open bed --------------------------------------------
  const frostWeeks = openBed ? getFrostProtectionWeeks(openBed) : 0;
  // A section can span months: with a crop sequence only plantings that stand at the same time are neighbours.
  const analysis = useMemo(
    () => (viewBed ? analyzeNeighbours(viewBed, plantMap, layers && ((a, b) => overlapDays(spanOf(a), spanOf(b)) > 0)) : { conflicts: [], companionPairs: 0 }),
    [viewBed, plantMap, layers, spanOf],
  );
  const conflictMap = useMemo(() => getCellConflicts(analysis.conflicts), [analysis]);
  // Hints for the planting being moved use its bed without it: it is never its own neighbour.
  // A planting of the bed is being dragged with the mouse right now (not only "the last drag was one").
  const dragFromBed = draggingFromBed && activeDragPlant !== null;
  // Free bed: what a tap (or a palette drop of `plantId`) at a cell would create, for the preview.
  // The same function judges the hints, the neighbours and what gets set: they never differ.
  const preview = useMemo(() => {
    if (!openBed || !isFreeBed(openBed)) return undefined;
    const bed = openBed;
    return (tap: CellPos, plantId?: string): PlantingPreview | null => {
      const placing = plantId ? plantMap.get(plantId) : pathMode || movingCell ? undefined : placingPlant ?? undefined;
      if (placing && !plantId && pasteTemplate) return previewPaste(bed, tap, pasteTemplate, placing, turned);
      const date = { plantedDate: seqPlace?.start };
      if (placing && !plantId && groupGiven) return previewPlace(seqPlace?.bed ?? bed, tap, { cellX: 0, cellY: 0, plantId: placing.id, ...date, ...groupGiven }, placing, turned);
      const shape = placing && draftFor(placing);
      if (placing && shape) return previewPaste(seqPlace?.bed ?? bed, tap, { ...shape, ...date }, placing);
      const movingPlant = movingCell ? plantMap.get(movingCell.plantId) : undefined;
      // Moving, by tap or mouse drag alike: full size where it fits, else too tight within the limit, turned on request.
      // A drag back over its own place, unturned, drops to nothing: the preview shows it unchanged.
      if (movingCell && movingPlant && !pathMode && dragFromBed && !turned) {
        const home = dragTap({ x: movingCell.cellX, y: movingCell.cellY }, movingCell);
        if (tap.x === home.x && tap.y === home.y) {
          return { planting: movingCell, fits: true, tight: tooTight(movingCell, movingPlant, cellSizeOf(bed, FREE_CELL_CM)) !== null };
        }
      }
      if (movingCell && movingPlant && !pathMode) return movedPlanting(bed, movingCell, tap, movingPlant, turned);
      return null;
    };
  }, [openBed, plantMap, pathMode, movingCell, placingPlant, pasteTemplate, turned, dragFromBed, seqPlace, groupGiven, draftFor]);
  const hints = useMemo(() => {
    if (!openBed) return undefined;
    const plantId = movingCell?.plantId ?? placingPlant?.id;
    if (!plantId) return undefined;
    // The planting being moved is judged in its bed without it: it is never its own neighbour.
    const view = viewBed ?? openBed;
    const judged = movingCell ? { ...view, cells: view.cells.filter((c) => c !== movingCell) } : view;
    if (!preview) return getPlacementHints(plantId, judged, plantMap);
    return getPlacementHints(plantId, judged, plantMap, undefined, {
      candidateAt: (x, y) => {
        const got = preview({ x, y });
        return got?.fits ? rectOf(got.planting) : null;
      },
    });
  }, [openBed, viewBed, movingCell, placingPlant, plantMap, preview]);
  const tapShown = previewTap && preview ? preview(previewTap) : null;

  // Crop rotation (advanced features): the family break of a planting, as text for the mode bar and the inspector.
  const pauseText = useCallback((hit: PauseHit | null, plantId: string) => hit
    ? t("planner.rotation.pauseHint", { plant: getPlantName(hit.crop ?? plantId), family: t(`planner.families.${hit.family}`), year: hit.year, until: hit.until })
    : null, [t, getPlantName]);
  const pauseOf = useCallback((bed: Bed, c: CellPlanting) => (advancedFeatures && activeGarden && !standsSinceEarlierYear(c, activeGarden)
    ? plantingPauseHit(bed, c, activeGarden, seasonArchives, plantMap, gridCellSizeCm)
    : null), [advancedFeatures, activeGarden, seasonArchives, plantMap, gridCellSizeCm]);
  /** After placing or moving: the break of the planting of `plantId` that now covers (x, y), if any. */
  const pauseNoteAt = useCallback((gid: string, bedId: string, plantId: string, x: number, y: number) => {
    const now = bedNow(gid, bedId);
    const c = now?.cells.find((p) => { const r = rectOf(p); return p.plantId === plantId && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h; });
    return now && c ? pauseText(pauseOf(now, c), plantId) : null;
  }, [pauseText, pauseOf]);
  // Plantings of the open bed that stand within their family's break: ⚠ on each, always (not only when chosen).
  const pauseCells = useMemo(() => {
    if (!advancedFeatures || !openBed || !activeGarden) return null;
    const hits = bedPauseHits(openBed, activeGarden, seasonArchives, plantMap, gridCellSizeCm);
    const out = new Map<string, string>([...hits].map(([c, hit]) => [`${c.cellX}-${c.cellY}`, `⚠ ${pauseText(hit, c.plantId)}`]));
    // Standing time run out (strawberries after 3 years): the same ⚠, the gardener decides whether to clear.
    for (const { cell, years } of expiredPlantings(openBed, plantMap, Number(activeGarden.season) || today.getFullYear())) {
      const key = `${cell.cellX}-${cell.cellY}`;
      const text = `⚠ ${t("planner.standing.expired", { years, year: cell.plantedDate!.slice(0, 4) })}`;
      out.set(key, out.has(key) ? `${out.get(key)} · ${text}` : text);
    }
    return out.size > 0 ? out : null;
  }, [advancedFeatures, openBed, activeGarden, seasonArchives, plantMap, gridCellSizeCm, pauseText, t, today]);
  /** Inspector (advanced): the standing year of a planting that stays for years ("3. Standjahr von 3"), ⚠ once run out. */
  const standingLineOf = useCallback((c: CellPlanting): { text: string; expired: boolean } | null => {
    if (!advancedFeatures || !activeGarden) return null;
    const plant = plantMap.get(c.plantId);
    const years = standingOf(plant);
    const season = Number(activeGarden.season) || today.getFullYear();
    const n = standingYear(c.plantedDate, season);
    if (n === null || n < 1 || years === 1) return null;
    if (standingExpired(c.plantedDate, plant, season)) {
      return { text: t("planner.standing.expired", { years, year: c.plantedDate!.slice(0, 4) }), expired: true };
    }
    const first = firstHarvestYearOf(plant);
    const base = years === "permanent" ? t("planner.standing.yearPermanent", { n }) : t("planner.standing.year", { n, years });
    const harvest = n < first ? ` · ${t("planner.standing.firstHarvest", { year: season + first - n })}` : "";
    return { text: base + harvest, expired: false };
  }, [advancedFeatures, activeGarden, plantMap, today, t]);
  const bedAdvice = useMemo(() => (advancedFeatures && openBed && activeGarden
    ? adviseThisYear(openBed, activeGarden, seasonArchives, plantMap, gridCellSizeCm, lastFrostDate, today)
    : null), [advancedFeatures, openBed, activeGarden, seasonArchives, plantMap, gridCellSizeCm, lastFrostDate, today]);
  const rotationLine = useMemo(() => {
    if (!advancedFeatures || !openBed || !activeGarden || !bedAdvice) return null;
    const advice = bedAdvice;
    if (advice.state === "noArchive" || advice.state === "notInArchive") return null;
    const head = advice.state === "perennial" || advice.state === "container"
      ? t(`planner.rotation.fixed.${advice.state}`)
      : t("planner.rotation.editorLine", {
          year: advice.year,
          feeder: advice.recommended ? t(`planner.rotation.groups.${advice.recommended}`) : t("planner.rotation.free"),
          previous: advice.previous[0] ? t(`planner.rotation.groups.${advice.previous[0][0]}`) : "–",
          previousYear: advice.previousYear,
        }) + (advice.matches === null || !advice.planned ? "" : advice.planned === advice.recommended ? " ✓" : ` ${advice.matches ? "✓" : "⚠"} ${t("planner.rotation.mismatch", { feeder: t(`planner.rotation.groups.${advice.planned}`) })}`);
    const pauses = pauseCells?.size ?? 0;
    return pauses > 0 ? `${head} · ⚠ ${t("planner.rotation.editorPauses", { count: pauses })}` : head;
  }, [advancedFeatures, openBed, activeGarden, bedAdvice, pauseCells, t]);
  // Before a tap: the plant being placed or moved, its break on this bed (whole bed: brassicas, peas) or the
  // ground where its family stood within the break (hatched in free beds).
  const shownPlantId = mode === "place" ? placingPlant?.id ?? null : mode === "move" ? movingCell?.plantId ?? null : null;
  const placingPauses = useMemo(() => (advancedFeatures && openBed && activeGarden && shownPlantId
    ? pauseAreas(openBed, shownPlantId, activeGarden, seasonArchives, plantMap, gridCellSizeCm)
    : null), [advancedFeatures, openBed, activeGarden, shownPlantId, seasonArchives, plantMap, gridCellSizeCm]);
  const pauseMarks = useMemo(() => {
    if (!placingPauses || !openBed || !isFreeBed(openBed) || placingPauses.rects.length === 0) return null;
    const size = cellSizeOf(openBed, gridCellSizeCm);
    return placingPauses.rects.map((r) => ({ x: Math.round(r.x / size), y: Math.round(r.y / size), w: Math.round(r.w / size), h: Math.round(r.h / size) }));
  }, [placingPauses, openBed, gridCellSizeCm]);
  const previewPause = (tapShown?.fits && openBed ? pauseText(pauseOf(openBed, tapShown.planting), tapShown.planting.plantId) : null)
    ?? (placingPauses?.wholeBed && shownPlantId ? pauseText(placingPauses.wholeBed, shownPlantId) : null);

  /**
   * Free beds, touch: a tap inside the green preview commits it (at the tap that made it);
   * any other tap, or one into a red preview, shows the preview there instead.
   */
  const tapTwice = (tap: CellPos, commit: (at: CellPos) => void) => {
    if (previewTap && tapShown?.fits) {
      const r = rectOf(tapShown.planting);
      if (tap.x >= r.x && tap.x < r.x + r.w && tap.y >= r.y && tap.y < r.y + r.h) {
        setTapPreview(null);
        commit(previewTap);
        return;
      }
    }
    setTapPreview({ tap, mode: previewMode });
    setFeedback(null);
  };
  // In a bed: that bed's type and protection. On the overview: the union of all beds of the
  // garden (the same agenda as "Heute" and the calendar), so it never says less than a bed would.
  // Crop rotation (advanced features): plants whose break still holds on the open bed leave the suggestions
  // (search and "All" still offer them).
  const pausedIds = useMemo(() => (advancedFeatures && openBed && activeGarden
    ? new Set(plants.filter((p) => bedPauseFor(openBed, p.id, activeGarden, seasonArchives, plantMap, gridCellSizeCm)).map((p) => p.id))
    : null), [advancedFeatures, openBed, activeGarden, plants, seasonArchives, plantMap, gridCellSizeCm]);
  const plantableNow = useMemo(
    () => openBed
      ? getPlantableNow(plants, lastFrostDate, { frostProtectionWeeks: frostWeeks, environmentType: openBed.environmentType }).filter((r) => !pausedIds?.has(r.plantId))
      : getGardenSowingAgenda(plants, lastFrostDate, (activeGarden?.beds ?? []).map((b) => ({
          id: b.id, name: b.name, environmentType: b.environmentType ?? "outdoor_bed", frostProtectionWeeks: getFrostProtectionWeeks(b),
          freeCells: freeCellsAt(b, seasonSpanOf(b, plantMap, lastFrostDate, today), today),
          plantIds: cropIdsAt(b, seasonSpanOf(b, plantMap, lastFrostDate, today), today),
        }))).now.filter((r) => r.action !== "sow_indoors"),
    [plants, plantMap, lastFrostDate, frostWeeks, openBed, activeGarden?.beds, today, pausedIds],
  );
  // The demand due this year on the open bed: its plants first (stable sort), named in the reason.
  const dueFeeder = bedAdvice && bedAdvice.state !== "noArchive" && bedAdvice.state !== "notInArchive" ? bedAdvice.recommended ?? null : null;
  // With a demand due: the plants that have it, ranked by the usual score but without its threshold (off season
  // it drops nearly every vegetable); without one, the plain recommendation.
  const bedFitIds = useMemo(() => {
    if (!openBed) return [];
    const open = pausedIds ? plants.filter((p) => !pausedIds.has(p.id)) : plants;
    if (dueFeeder) {
      const due = open.filter((p) => !fixedInBed(p) && feederOf(p.id, p) === dueFeeder);
      const ids = getRecommendedPlants(openBed, due, { gridCellSizeCm, lastFrostDate, minScore: -Infinity }).map((r) => r.plant.id);
      if (ids.length > 0) return ids;
    }
    return getRecommendedPlants(openBed, open, { gridCellSizeCm, lastFrostDate }).map((r) => r.plant.id);
  }, [openBed, plants, pausedIds, dueFeeder, gridCellSizeCm, lastFrostDate]);
  const paletteDue = useMemo(() => (dueFeeder
    ? { label: t(`planner.rotation.groups.${dueFeeder}`), ids: new Set(bedFitIds.filter((id) => feederOf(id, plantMap.get(id)) === dueFeeder)) }
    : null), [dueFeeder, bedFitIds, plantMap, t]);

  const resolveParams = useCallback((params?: Record<string, string | number>) => {
    if (!params) return params;
    const resolved = { ...params };
    if (typeof resolved.plant === "string") resolved.plant = getPlantName(resolved.plant);
    if (typeof resolved.neighbor === "string") resolved.neighbor = getPlantName(resolved.neighbor);
    return resolved;
  }, [getPlantName]);

  /** Validate and place (with `template`: a copy of it); returns false when refused (feedback explains why). */
  const placeAt = useCallback((bed: Bed, plantId: string, x: number, y: number, template?: CellPlanting, group?: Pick<CellPlanting, "kind" | "group"> | null): boolean => {
    if (!activeGardenId) return false;
    if ((bed.paths ?? []).includes(`${x}-${y}`)) {
      setFeedback(t("planner.onPath"));
      return false;
    }
    // Free bed: a plain plant is set in the shape chosen before (place settings), like a copy of it.
    const shapePlant = !template && !group && bed.id === openBed?.id ? plantMap.get(plantId) : undefined;
    const shape = shapePlant ? draftFor(shapePlant) : null;
    // Neighbours are judged for the planting as it lands (turned, too tight), as the preview shows it.
    let landing: Rect | undefined;
    if (isFreeBed(bed)) {
      const plant = plantMap.get(plantId);
      if (!plant) return false;
      const follow = !template && seqPlace && bed.id === openBed?.id ? seqPlace : null;
      const got = template
        ? previewPaste(bed, { x, y }, template, plant, turned)
        : shape ? previewPaste(follow?.bed ?? bed, { x, y }, { ...shape, plantedDate: follow?.start }, plant)
        : previewPlace(follow?.bed ?? bed, { x, y }, { cellX: 0, cellY: 0, plantId, plantedDate: follow?.start, ...group }, plant, turned);
      if (!got.fits) {
        setFeedback(t("planner.noRoomHere"));
        return false;
      }
      landing = rectOf(got.planting);
    }
    const result = validatePlacement(plantId, x, y, viewBed && viewBed.id === bed.id ? viewBed : bed, plantMap, gridCellSizeCm, landing);
    const error = result.issues.find((i) => i.severity === "error");
    if (error) {
      setFeedback(t(error.messageKey, resolveParams(error.messageParams)));
      return false;
    }
    const gid = activeGardenId;
    let revert: () => void;
    // A later section of a crop sequence: the new planting follows what stood there (its date, their clearing dates).
    const follow = !template && seqPlace && bed.id === openBed?.id ? seqPlace : null;
    if (follow) {
      const plant = plantMap.get(plantId);
      if (!plant) return false;
      const desired: CellPlanting = { cellX: x, cellY: y, plantId, plantedDate: follow.start, ...(isFreeBed(bed) ? group : gridStation(plant)) };
      const landed = shape
        ? pastedPlanting(follow.bed, { x, y }, { ...shape, plantedDate: follow.start }, plant)
        : isFreeBed(bed) ? newPlanting(follow.bed, { x, y }, desired, plant, turned) : desired;
      if (!landed) {
        setFeedback(t("planner.noRoomHere"));
        return false;
      }
      const dates = successorDates(bed, rectOf(landed), follow.window, spanOf);
      const placed: CellPlanting = { ...landed, plantedDate: dates.plantedDate };
      const fixed = applyEnds(bed.cells, dates.fixEnds);
      // Grid: a tap replaces only what the section shows on the cell; a crop of another time stays.
      const got = isFreeBed(bed) ? { cells: [...fixed, placed] } : gridPlacement(fixed, placed, (c) => !!shown?.has(c), spanOf);
      if (!got) {
        setFeedback(t("planner.noRoomHere"));
        return false;
      }
      const before = bed.cells;
      useStore.getState().updateBed(gid, bed.id, { cells: got.cells });
      revert = cellsUndo(gid, bed.id, before, staleUndo);
    } else if (isFreeBed(bed)) {
      // Free bed: a single centred on the cell or a row starting there (newPlanting) — or nothing, with a hint.
      const plant = plantMap.get(plantId);
      if (!plant) return false;
      const copy = template ?? shape;
      const done = copy
        ? useStore.getState().pasteBlock(gid, bed.id, { x, y }, copy, plant, !!template && turned) !== null
        : placeBlock(gid, bed.id, { cellX: x, cellY: y, plantId, ...group }, plant, turned);
      if (!done) {
        setFeedback(t("planner.noRoomHere"));
        return false;
      }
      // The new planting is the last one; its top-left is where newPlanting / pastedPlanting put it.
      const placed = useStore.getState().gardens.find((g) => g.id === gid)?.beds.find((b) => b.id === bed.id)?.cells.at(-1);
      if (!placed) return false;
      revert = () => {
        const now = bedNow(gid, bed.id);
        const ref = now && refOf(now, placed);
        if (ref) useStore.getState().removeCell(gid, bed.id, ref.x, ref.y, ref.planted);
      };
    } else {
      // In a section of the year: planted today if today lies in it, else on its first day (it must stay in view).
      const win = section && shown && bed.id === openBed?.id ? sectionWindow(section, seqYear) : null;
      const day = win && (today < win.start || today >= win.end) ? win.start : today;
      const next: CellPlanting = template
        ? { ...template, cellX: x, cellY: y }
        // No planting date when set (chosen afterwards in the inspector), except in a bed with a crop sequence:
        // there the date orders the crops of a cell.
        : { cellX: x, cellY: y, plantId, ...(shown ? { plantedDate: toISODate(day) } : {}), ...gridStation(plantMap.get(plantId)) };
      // Replaced: only what the chosen section shows on the cell (without sections: all of it, as before).
      // A later crop of the cell stays and the new one ends when it comes; an earlier one gets its computed end.
      const got = gridPlacement(bed.cells, next, (c) => !shown || shown.has(c), spanOf);
      // A copy never overwrites a planting.
      if (!got || (template && (got.replaced.length > 0 || got.placed !== next))) {
        setFeedback(t("planner.noRoomHere"));
        return false;
      }
      // Only the replacement (no crop of another time touched): the store's setCell and the old undo, as before.
      const plain = got.placed === next && got.cells.slice(0, -1).every((c) => bed.cells.includes(c));
      if (plain) {
        const previous = got.replaced;
        setCell(gid, bed.id, next, previous);
        revert = () => {
          const now = bedNow(gid, bed.id);
          const placed = now && plantingsAtCorner(now, x, y).find((c) => c.plantedDate === next.plantedDate);
          if (now && placed) useStore.getState().updateBed(gid, bed.id, { cells: [...now.cells.filter((c) => c !== placed), ...previous] });
        };
      } else {
        // Dates of other crops were written too: undo puts the whole bed back (like a following crop, Task 6).
        const before = bed.cells;
        useStore.getState().updateBed(gid, bed.id, { cells: got.cells });
        revert = cellsUndo(gid, bed.id, before, staleUndo);
      }
    }
    pushUndo({ label: "place", undo: revert });
    // Unfavourable neighbours: placed anyway, with a hint and a one-tap undo.
    const neighbour = result.issues.find((i) => i.type === "antagonist" && i.messageKey === "validation.antagonistDirect");
    if (neighbour) {
      toast(t(neighbour.messageKey, resolveParams(neighbour.messageParams)), "warning", { action: { label: t("common.undo"), onClick: revert } });
      setFeedback(null);
    } else {
      setFeedback(result.issues.length > 0 ? t(result.issues[0].messageKey, resolveParams(result.issues[0].messageParams)) : pauseNoteAt(gid, bed.id, plantId, x, y));
    }
    return true;
  }, [staleUndo, activeGardenId, plantMap, gridCellSizeCm, setCell, placeBlock, pushUndo, t, resolveParams, setFeedback, toast, turned, viewBed, openBed?.id, seqPlace, spanOf, shown, section, seqYear, today, pauseNoteAt, draftFor]);

  /**
   * Mobile: keep the selected cell visible between the top bar and the sheet.
   * Runs after the sheet has rendered, so its real height is known.
   */
  const [revealKey, setRevealKey] = useState<string | null>(null);
  const revealCell = useCallback((x: number, y: number) => {
    if (window.innerWidth >= 768) return;
    setSheetFull(false);
    setRevealKey(`${x}-${y}-${Date.now()}`);
  }, [setSheetFull, setRevealKey]);
  useEffect(() => {
    if (!revealKey) return;
    const at = parseCellKey(revealKey);
    if (!at) return;
    const { x, y } = at;
    const frame = requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]`);
      const main = el?.closest("main");
      const sheet = document.querySelector<HTMLElement>("[data-planner-sheet]");
      if (!el || !main || !sheet) return;
      const cell = el.getBoundingClientRect();
      // The bed header and mode bar stick to the top of <main>; the cell must show below them.
      const stuck = document.querySelector("[data-bed-top]")?.getBoundingClientRect().bottom ?? 0;
      const top = Math.max(main.getBoundingClientRect().top, stuck) + 8;
      const bottom = sheet.getBoundingClientRect().top - 12;
      if (cell.top >= top && cell.bottom <= bottom) return;
      // Centre the cell in the visible strip above the sheet.
      main.scrollBy({ top: cell.top + cell.height / 2 - (top + bottom) / 2, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [revealKey]);

  /** Mobile: after picking a plant, show the bed (the sheet collapses). */
  const revealGrid = useCallback(() => {
    if (window.innerWidth >= 768) return;
    // Scroll <main> only, and keep the bed header (name, mode) in view above the grid.
    requestAnimationFrame(() => {
      const main = document.getElementById("main");
      const anchor = document.querySelector("[data-bed-header]") ?? document.querySelector("[data-bed-grid]");
      if (!main || !anchor) return;
      main.scrollBy({ top: anchor.getBoundingClientRect().top - main.getBoundingClientRect().top - 8, behavior: "smooth" });
    });
  }, []);

  /** Move a planting to a free cell of its bed, keeping all its fields; returns false when refused. */
  const moveAt = useCallback((bed: Bed, from: CellPos, to: CellPos): boolean => {
    if (!activeGardenId) return false;
    const source = findPlanting(bed, from);
    if (!source) {
      setMovingKey(null);
      return false;
    }
    const others = { ...bed, cells: bed.cells.filter((c) => c !== source) };
    // A planting of a free bed is checked with its real rect at the target.
    const spanned = !!(source.spanX || source.spanY);
    const candidate = spanned ? { ...rectOf(source), x: to.x, y: to.y } : undefined;
    const plant = spanned ? plantMap.get(source.plantId) : undefined;
    const result = validatePlacement(source.plantId, to.x, to.y, others, plantMap, gridCellSizeCm, candidate);
    const error = result.issues.find((i) => i.severity === "error");
    if (error) {
      setFeedback(t(error.messageKey, resolveParams(error.messageParams)));
      return false;
    }
    const gid = activeGardenId;
    setMovingKey(null);
    if (!useStore.getState().moveCell(gid, bed.id, from, to, plant)) return false;
    const revert = () => {
      const now = bedNow(gid, bed.id);
      const moved = now && plantingsAtCorner(now, to.x, to.y).find((c) => c.plantedDate === source.plantedDate);
      if (now && moved) useStore.getState().moveCell(gid, bed.id, refOf(now, moved), { x: from.x, y: from.y }, plant);
    };
    pushUndo({ label: "move", undo: revert });
    setInspectKey(keyNow(gid, bed.id, to.x, to.y, source.plantedDate));
    setSheetOpen(true);
    revealCell(to.x, to.y);
    // Unfavourable neighbours: moved anyway, with a hint and a one-tap undo (as when placing).
    const neighbour = result.issues.find((i) => i.type === "antagonist" && i.messageKey === "validation.antagonistDirect");
    if (neighbour) {
      toast(t(neighbour.messageKey, resolveParams(neighbour.messageParams)), "warning", { action: { label: t("common.undo"), onClick: revert } });
      setFeedback(null);
    } else {
      setFeedback(result.issues.length > 0 ? t(result.issues[0].messageKey, resolveParams(result.issues[0].messageParams)) : pauseNoteAt(gid, bed.id, source.plantId, to.x, to.y));
    }
    return true;
  }, [activeGardenId, plantMap, gridCellSizeCm, pushUndo, t, resolveParams, setFeedback, toast, setMovingKey, setInspectKey, setSheetOpen, revealCell, pauseNoteAt]);

  /**
   * Free beds, tap or click: moves `source` to the tapped cell as the preview shows it (turned on
   * request, too tight within the limit) in one undoable step; false when refused.
   */
  const moveBlockAt = useCallback((bed: Bed, source: CellPlanting, tap: CellPos): boolean => {
    const plant = plantMap.get(source.plantId);
    if (!activeGardenId || !plant) return false;
    const got = movedPlanting(bed, source, tap, plant, turned);
    if (!got.fits) {
      setFeedback(t("planner.moveNoFit"));
      return false;
    }
    const landing = got.planting;
    const others = { ...bed, cells: bed.cells.filter((c) => c !== source) };
    const result = validatePlacement(source.plantId, landing.cellX, landing.cellY, others, plantMap, gridCellSizeCm, rectOf(landing));
    const error = result.issues.find((i) => i.severity === "error");
    if (error) {
      setFeedback(t(error.messageKey, resolveParams(error.messageParams)));
      return false;
    }
    const gid = activeGardenId;
    setMovingKey(null);
    const moved = useStore.getState().moveBlock(gid, bed.id, refOf(bed, source), tap, plant, turned);
    if (!moved) return false;
    const revert = () => { useStore.getState().replaceBlock(gid, bed.id, refOf(bedNow(gid, bed.id) ?? bed, moved), source, moved); };
    pushUndo({ label: "move", undo: revert });
    setInspectKey(keyNow(gid, bed.id, moved.cellX, moved.cellY, moved.plantedDate));
    setSheetOpen(true);
    revealCell(moved.cellX, moved.cellY);
    const neighbour = result.issues.find((i) => i.type === "antagonist" && i.messageKey === "validation.antagonistDirect");
    if (neighbour) {
      toast(t(neighbour.messageKey, resolveParams(neighbour.messageParams)), "warning", { action: { label: t("common.undo"), onClick: revert } });
      setFeedback(null);
    } else {
      setFeedback(result.issues.length > 0 ? t(result.issues[0].messageKey, resolveParams(result.issues[0].messageParams)) : pauseNoteAt(gid, bed.id, moved.plantId, moved.cellX, moved.cellY));
    }
    return true;
  }, [activeGardenId, plantMap, gridCellSizeCm, pushUndo, t, resolveParams, setFeedback, toast, setMovingKey, setInspectKey, setSheetOpen, revealCell, turned, pauseNoteAt]);

  /** Free beds, mouse: a handle drag ends; the rect is already clamped to what fits. */
  const handleResizeBlock = useCallback((at: CellPos, rect: Rect) => {
    const bed = openBed;
    if (!bed || !activeGardenId) return;
    const block = findPlanting(bed, at);
    const plant = block ? plantMap.get(block.plantId) : undefined;
    if (!plant) return;
    const gid = activeGardenId;
    const before = bed.cells;
    if (!useStore.getState().resizeBlock(gid, bed.id, at, rect, plant)) return;
    // Undo also brings the selection back to the old corner (a north/west change moved the key).
    const revert = cellsUndo(gid, bed.id, before, staleUndo);
    pushUndo({ label: "resize", undo: () => { revert(); setInspectKey(`${at.x}-${at.y}`); } });
    // A north or west handle moves the top-left, which is the block's key: keep it selected.
    setInspectKey(keyNow(gid, bed.id, rect.x, rect.y, block?.plantedDate));
    setFeedback(null);
  }, [staleUndo, openBed, activeGardenId, plantMap, pushUndo, setInspectKey, setFeedback]);

  /**
   * Free beds: one change of the planting at `at` (with its plant). Refused (`false`): a hint
   * toast, nothing changes. Otherwise one undo step back to the cells before. A planting that moves
   * into the bed by the change (a row at the edge) gets a new key: it stays selected, also after the undo.
   */
  const changeBlock = useCallback((at: CellPos, label: string, change: (gid: string, bedId: string, plant: Plant) => boolean, noFitKey?: string) => {
    const bed = openBed;
    if (!bed || !activeGardenId) return;
    const block = findPlanting(bed, at);
    const plant = block ? plantMap.get(block.plantId) : undefined;
    if (!plant) return;
    const gid = activeGardenId;
    const before = bed.cells;
    if (!change(gid, bed.id, plant)) {
      if (noFitKey) toast(t(noFitKey), "warning");
      return;
    }
    // The store changes the planting in its place of the list.
    const after = bedNow(gid, bed.id);
    const changed = after?.cells[before.indexOf(block!)];
    const oldKey = plantingKey(bed, block!);
    const newKey = after && changed ? plantingKey(after, changed) : oldKey;
    const follow = (from: string, to: string) => setInspectKey((key) => (key === from ? to : key));
    follow(oldKey, newKey);
    const revert = cellsUndo(gid, bed.id, before, staleUndo);
    pushUndo({ label, undo: () => {
      revert();
      // Refused (changed by sync meanwhile): the planting still stands where it was moved to.
      const now = bedNow(gid, bed.id);
      if (now && findByKey(now, oldKey)) follow(newKey, oldKey);
    } });
  }, [staleUndo, openBed, activeGardenId, plantMap, pushUndo, toast, t, setInspectKey]);

  /** Free beds: turns the planting at `at` (inspector, or the button at the planting); its top-left stays. */
  const handleRotate = useCallback((at: CellPos) => {
    changeBlock(at, "rotate", (gid, bedId, plant) => useStore.getState().rotateBlock(gid, bedId, at, plant), "planner.rotateNoFit");
  }, [changeBlock]);

  /** Free beds: single plant ↔ row at the top-left of the planting at `at`. */
  const handleKind = useCallback((at: CellPos, kind: PlantingKind) => {
    changeBlock(
      at, "kind", (gid, bedId, plant) => useStore.getState().setBlockKind(gid, bedId, at, kind, plant),
      kind === "single" ? "planner.kindNoFitSingle" : "planner.kindNoFitRow",
    );
  }, [changeBlock]);

  /** Free beds: spacing-relevant changes (per station, station spacing, another plant); the planting is refitted when it fits. */
  const handleSpacing = useCallback((at: CellPos, updates: Partial<CellPlanting>) => {
    changeBlock(at, "spacing", (gid, bedId, plant) => {
      const next = updates.plantId ? plantMap.get(updates.plantId) : plant;
      if (!next) return false;
      useStore.getState().updateBlockSpacing(gid, bedId, at, updates, next);
      return true;
    });
  }, [changeBlock, plantMap]);

  /** Free beds: a path rectangle (mouse drag, or two taps on touch) sets or clears paths (never over blocks). */
  const handlePathRect = useCallback((rect: Rect, on: boolean) => {
    const bed = openBed;
    if (!bed || !activeGardenId) return;
    const gid = activeGardenId;
    const before = { cells: bed.cells, paths: bed.paths ?? [] };
    useStore.getState().setPathRect(gid, bed.id, rect, on);
    pushUndo({ label: "path", undo: () => useStore.getState().updateBed(gid, bed.id, before) });
  }, [openBed, activeGardenId, pushUndo]);

  /**
   * What a tap (or right click) on cell (tapX, tapY) hits in the shown section: in a free bed a tap
   * anywhere on a block means the block, i.e. its top-left cell. Except on the block `skipKey` (the
   * one being moved): there the tapped cell is the target (a short move south or east).
   */
  const resolveTap = (bed: Bed, tapX: number, tapY: number, skipKey: string | null = null) => {
    const isShown = shown ? (c: CellPlanting) => shown.has(c) : undefined;
    const found = isFreeBed(bed) ? plantingAt(bed, tapX, tapY, isShown) : undefined;
    const block = found && skipKey === plantingKey(bed, found) ? undefined : found;
    const x = block ? block.cellX : tapX;
    const y = block ? block.cellY : tapY;
    const key = `${x}-${y}`;
    const cell = block ?? (isShown ? bed.cells.find((c) => c.cellX === x && c.cellY === y && isShown(c)) : findPlanting(bed, { x, y }));
    return { x, y, key, block, cell, cellKey: cell ? plantingKey(bed, cell) : key };
  };

  // One handler for every cell tap; what it does depends on the mode.
  const handleActivate = (tapX: number, tapY: number) => {
    const bed = openBed;
    if (!bed || !activeGardenId) return;
    const { x, y, key, block, cell, cellKey } = resolveTap(bed, tapX, tapY, movingKey);
    // Paths never go over blocks.
    if (block && pathMode) return;

    if (pathMode && isFreeBed(bed) && !pointerFine) {
      // Touch: two taps span the rectangle (the same cell twice: just that cell).
      if (!pathCorner) setPathCorner({ x, y, on: !(bed.paths ?? []).includes(key) });
      else {
        setPathCorner(null);
        handlePathRect(spanRect(pathCorner, { x, y }), pathCorner.on);
      }
      return;
    }
    if (pathMode) {
      const before = { cells: bed.cells, paths: bed.paths ?? [] };
      togglePath(activeGardenId, bed.id, x, y);
      const gid = activeGardenId;
      pushUndo({ label: "path", undo: () => useStore.getState().updateBed(gid, bed.id, before) });
      return;
    }
    if (movingKey) {
      const from = refOfKey(movingKey);
      if (!from) { setMovingKey(null); return; }
      if (isFreeBed(bed)) {
        // Free bed: the tapped cell (also one under a planting) becomes the planting's middle (a row's start along it),
        // turned on request and too tight within the limit. Landing where it stands, unchanged: move mode ends.
        const moveTo = (at: CellPos) => {
          const plant = movingCell ? plantMap.get(movingCell.plantId) : undefined;
          if (!movingCell || !plant) { setMovingKey(null); return; }
          const got = movedPlanting(bed, movingCell, at, plant, turned);
          const r = rectOf(got.planting), own = rectOf(movingCell);
          // A square single turned onto itself looks the same: no move either.
          const unchanged = got.fits && r.x === own.x && r.y === own.y && r.w === own.w && r.h === own.h
            && ((got.planting.rowDir ?? "length") === (movingCell.rowDir ?? "length") || (kindOf(movingCell) === "single" && r.w === r.h));
          if (unchanged) setMovingKey(null);
          else moveBlockAt(bed, movingCell, at);
        };
        if (pointerFine) moveTo({ x: tapX, y: tapY });
        else tapTwice({ x: tapX, y: tapY }, moveTo);
        return;
      }
      const refusal = moveRefusal(bed, from, { x, y });
      if (refusal === "same" || refusal === "empty") setMovingKey(null);
      else if (refusal === "path") setFeedback(t("planner.onPath"));
      else if (refusal === "taken") setFeedback(t("planner.cellTaken"));
      // A block (spans): the target is not free as a whole (another block, a path, the bed edge).
      else if (refusal === "blocked" || refusal === "outside") setFeedback(t("planner.moveNoFit"));
      else if (!refusal) moveAt(bed, from, { x, y });
      return;
    }
    if (placingPlant) {
      if (cell) {
        // Tapping a planted cell never overwrites it: it switches to inspecting that cell.
        setPlacingPlant(null);
        setInspectKey(cellKey);
        setSheetOpen(true);
        revealCell(x, y);
        return;
      }
      const plantId = placingPlant.id;
      const template = pasteTemplate;
      const group = template ? null : groupGiven;
      if (isFreeBed(bed) && !pointerFine) tapTwice({ x, y }, (at) => placeAt(bed, plantId, at.x, at.y, template, group));
      else placeAt(bed, plantId, x, y, template, group);
      return;
    }
    if (cell) {
      setInspectKey((prev) => (prev === cellKey ? null : cellKey));
      setSheetOpen(true);
      revealCell(x, y);
    } else {
      setInspectKey(null);
      setFeedback(t("planner.pickPlantFirst"));
      setSheetOpen(true);
      setSheetFull(true);
    }
  };
  // Stable callback for the memoised cells; always calls the latest handler.
  const activateRef = useRef(handleActivate);
  useLayoutEffect(() => { activateRef.current = handleActivate; });
  const onActivate = useCallback((x: number, y: number) => activateRef.current(x, y), []);

  /**
   * Right-click menu (mouse): `key` = the planting it is for, null = an empty spot (paste there).
   * `at` is the pointer, x/y the cell.
   */
  const [ctxMenu, setCtxMenu] = useState<{ at: { x: number; y: number }; key: string | null; x: number; y: number } | null>(null);

  /** A right click on cell (tapX, tapY); true = our menu (or a mode ended), false = the browser's menu. */
  const handleContextMenuAt = (tapX: number, tapY: number, clientX: number, clientY: number): boolean => {
    const bed = openBed;
    if (!bed || !activeGardenId) return false;
    // A mode is on: the right click ends it, like Esc, and opens nothing.
    if (placingPlant || movingKey || pathMode || seqPick) {
      setPlacingPlant(null);
      setPathMode(false);
      setPathCorner(null);
      setMovingKey(null);
      setSeqPick(null);
      setCtxMenu(null);
      return true;
    }
    const { x, y, cell, cellKey } = resolveTap(bed, tapX, tapY);
    const at = { x: clientX, y: clientY };
    if (cell) {
      setInspectKey(cellKey);
      setCtxMenu({ at, key: cellKey, x, y });
      return true;
    }
    if (copied && copied.free === isFreeBed(bed) && !(bed.paths ?? []).includes(`${x}-${y}`)) {
      setInspectKey(null);
      setCtxMenu({ at, key: null, x, y });
      return true;
    }
    setCtxMenu(null);
    return false;
  };
  const contextMenuRef = useRef(handleContextMenuAt);
  useLayoutEffect(() => { contextMenuRef.current = handleContextMenuAt; });
  const onContextMenuAt = useCallback((x: number, y: number, cx: number, cy: number) => contextMenuRef.current(x, y, cx, cy), []);

  /**
   * Places `plant` on the ground of the picked planting: after its end ("Danach …") or up to its planting
   * date ("Davor …"). One undo; shows the section of the new planting.
   */
  const placeInSequence = useCallback((plant: Plant) => {
    setSeqPick(null);
    const gid = activeGardenId;
    const bed = openBed;
    const anchor = bed && seqPick ? findByKey(bed, seqPick.key) : undefined;
    if (!gid || !bed || !seqPick || !anchor) return;
    const free = isFreeBed(bed);
    const r = rectOf(anchor);
    const middle = { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
    const station: CellPlanting = { cellX: anchor.cellX, cellY: anchor.cellY, plantId: plant.id, ...(free ? {} : gridStation(plant)) };
    let cells: CellPlanting[] | null = null;
    if (seqPick.dir === "after") {
      const end = spanOf(anchor).end;
      if (!end) return;
      const window = { start: end, end };
      const desired = { ...station, plantedDate: toISODate(end) };
      // Free: the plant as it would be set by a tap in the middle of the ground, among what still stands then.
      const landed = free ? newPlanting(withoutEnded(bed, window, spanOf), middle, desired, plant) : desired;
      if (landed) {
        const dates = successorDates(bed, rectOf(landed), window, spanOf);
        const fixed = applyEnds(bed.cells, dates.fixEnds);
        const next = { ...landed, plantedDate: dates.plantedDate };
        // Grid: never over another crop of that cell; a later one stays and the new one ends when it comes.
        cells = free ? [...fixed, next] : gridPlacement(fixed, next, () => false, spanOf)?.cells ?? null;
      }
    } else if (anchor.plantedDate) {
      cells = predecessorPlacement(bed, anchor.plantedDate, station, plant.harvestDaysMax, new Date(seqYear, 0, 1), spanOf,
        free ? (b, desired) => newPlanting(b, middle, desired, plant) : (b, desired) => (b.cells.some((c) => c.cellX === desired.cellX && c.cellY === desired.cellY && overlapsInTime(c, desired)) ? null : desired));
    }
    if (!cells) {
      setFeedback(t("planner.noRoomHere"));
      return;
    }
    const placed = cells[cells.length - 1];
    const before = bed.cells;
    useStore.getState().updateBed(gid, bed.id, { cells });
    pushUndo({ label: "place", undo: cellsUndo(gid, bed.id, before, staleUndo) });
    setFeedback(null);
    // Show the new planting: the first quiet section with it, else the one it starts in.
    const secs = bedSections({ cells }, spanOf, seqYear);
    const start = new Date(`${placed.plantedDate}T00:00:00`);
    const inside = (i: number) => {
      const w = sectionWindow(secs[i], seqYear);
      return w.end.getTime() > start.getTime();
    };
    let index = secs.findIndex((sec, i) => inside(i) && sec.kind === "quiet" && sec.plantIds.includes(plant.id));
    if (index < 0) index = secs.findIndex((_, i) => inside(i));
    if (index >= 0) setSectionPick({ bedId: bed.id, month: secs[index].from });
    setInspectKey(plantingKey({ cells }, placed));
    setSheetOpen(true);
  }, [staleUndo, activeGardenId, openBed, seqPick, spanOf, seqYear, pushUndo, t, setFeedback, setInspectKey, setSheetOpen]);

  const selectPaletteItem = useCallback((plant: Plant) => {
    if (seqPick) {
      placeInSequence(plant);
      return;
    }
    setPasteOn(false);
    setPathMode(false);
    setMovingKey(null);
    setInspectKey(null);
    setFeedback(null);
    // While pasting (or placing a group of it), the plant from the palette starts normal placing instead of ending it.
    setPlacingPlant((prev) => (prev?.id === plant.id && !pasteOn && !placingGroup ? null : plant));
    setPlacingGroup(false);
    setSheetOpen(false);
    revealGrid();
  }, [seqPick, placeInSequence, pasteOn, placingGroup, revealGrid, setPasteOn, setPathMode, setMovingKey, setInspectKey, setFeedback, setPlacingPlant, setSheetOpen]);

  /** The milpa entry of the palette: starts placing the group (corn with its members), or ends it. */
  const selectGroup = useCallback(() => {
    const corn = plantMap.get("corn");
    if (groupOn || !corn) {
      setPlacingPlant(null);
      setPlacingGroup(false);
      return;
    }
    setSeqPick(null);
    setPasteOn(false);
    setPathMode(false);
    setMovingKey(null);
    setInspectKey(null);
    setFeedback(null);
    setPlacingPlant(corn);
    setPlacingGroup(true);
    setSheetOpen(false);
    revealGrid();
  }, [groupOn, plantMap, revealGrid, setPasteOn, setPathMode, setMovingKey, setInspectKey, setFeedback, setPlacingPlant, setSheetOpen]);

  /** "Danach …" / "Davor …" in the inspector: the palette chooses a plant for the planting's ground. */
  const startPick = useCallback((dir: "after" | "before") => {
    if (!inspectKey) return;
    setSeqPick({ key: inspectKey, dir });
    setInspectKey(null);
    setPlacingPlant(null);
    setPasteOn(false);
    setPathMode(false);
    setMovingKey(null);
    setFeedback(null);
  }, [inspectKey, setInspectKey, setPlacingPlant, setPasteOn, setPathMode, setMovingKey, setFeedback]);

  const plantMore = useCallback((plant: Plant) => {
    setPasteOn(false);
    setInspectKey(null);
    setPathMode(false);
    setMovingKey(null);
    setPlacingPlant(plant);
    setSheetOpen(false);
    revealGrid();
  }, [revealGrid, setPasteOn, setInspectKey, setPathMode, setMovingKey, setPlacingPlant, setSheetOpen]);

  /** Inspector "Verschieben": the selected planting waits for a tap on a free cell. */
  const startMove = useCallback(() => {
    setPlacingPlant(null);
    setPathMode(false);
    setFeedback(null);
    setMovingKey(inspectKey);
    setSheetOpen(false);
    revealGrid();
  }, [inspectKey, revealGrid, setPlacingPlant, setPathMode, setFeedback, setMovingKey, setSheetOpen]);

  const selectedCell = openBed && inspectKey && !placingPlant && !pathMode
    ? findByKey(openBed, inspectKey)
    : undefined;

  /** Ctrl+C / "Kopieren": remembers the selected planting as the copy; null if nothing is selected. */
  const copySelected = useCallback((): { cell: CellPlanting; free: boolean } | null => {
    if (!openBed || !selectedCell) return null;
    const next = { cell: selectedCell, free: isFreeBed(openBed) };
    setCopied(next);
    toast(t("planner.plantCopied", { name: getPlantName(selectedCell.plantId) }), "success");
    return next;
  }, [openBed, selectedCell, setCopied, toast, t, getPlantName]);

  /** Ctrl+V / "Kopieren": paste mode for the copy, in a bed of the same kind only. */
  const startPaste = useCallback((copy: { cell: CellPlanting; free: boolean } | null) => {
    if (!openBed || !copy) return;
    if (copy.free !== isFreeBed(openBed)) {
      setFeedback(t("planner.pasteWrongBed"));
      return;
    }
    const plant = plantMap.get(copy.cell.plantId);
    if (!plant) return;
    setPathMode(false);
    setMovingKey(null);
    setInspectKey(null);
    setFeedback(null);
    setPlacingPlant(plant);
    setPasteOn(true);
    setSheetOpen(false);
    revealGrid();
  }, [openBed, plantMap, t, revealGrid, setPasteOn, setPathMode, setMovingKey, setInspectKey, setFeedback, setPlacingPlant, setSheetOpen]);

  /** R / ↻: turns the draft of the next planting (a square single has nothing to turn), else what is pasted or moved. */
  const toggleTurn = useCallback(() => {
    if (!draft) setTurned((v) => !v);
    else if (draftTurns(draft)) changeDraft(turnDraft(draft));
  }, [draft, changeDraft, setTurned]);

  const copyAndPaste = useCallback(() => startPaste(copySelected()), [startPaste, copySelected]);

  // --- DnD ---------------------------------------------------------------
  // Two kinds of drag: a plant from the palette (placing) and a planting in the bed (kind "cell", moving).
  /**
   * Free beds: the tap a planting dragged with the mouse stands for, from its grab point (blockDragTarget, the
   * top-left it lands on) turned into the tap of a move (dragTap). Null outside the bed or for anything else.
   */
  const blockDragTapOf = (event: DragMoveEvent | DragEndEvent): CellPos | null => {
    const data = event.active.data.current;
    const bed = openBed;
    const cellPx = data?.cellPx as number | undefined;
    if (data?.kind !== "cell" || !bed || !isFreeBed(bed) || !cellPx) return null;
    const start = event.activatorEvent;
    const initial = event.active.rect.current.initial;
    if (!(start instanceof MouseEvent) || !initial) return null;
    const from: CellPos = { x: data.x as number, y: data.y as number, planted: data.planted as string | undefined };
    // The dragged planting by its corner and date (a corner may hold several crops of a sequence).
    const source = findPlanting(bed, from);
    if (!source) return null;
    const { w, h } = data as { w: number; h: number };
    const to = blockDragTarget({ ...from, w, h }, bed, blockOrigin(initial), cellPx, { x: start.clientX, y: start.clientY }, event.delta);
    return to ? dragTap(to, source) : null;
  };

  const handleDragMove = (event: DragMoveEvent) => {
    if (event.active.data.current?.kind !== "cell") return;
    const next = blockDragTapOf(event);
    setBlockDragTap((prev) => (prev?.x === next?.x && prev?.y === next?.y ? prev : next));
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current;
    const plantId = data?.plantId as string | undefined;
    const plant = plantId ? plantMap.get(plantId) ?? null : null;
    setActiveDragPlant(plant);
    setDraggingFromBed(data?.kind === "cell");
    // Not measured yet at drag start: the block's size from its spans.
    const cellPx = data?.kind === "cell" ? (data.cellPx as number | undefined) : undefined;
    setDragBlockSize(cellPx ? {
      width: cellPx * (data?.w as number) - 2,
      height: cellPx * (data?.h as number) - 2,
    } : null);
    if (data?.kind === "cell") {
      // The dragged planting by its corner and date (a corner may hold several crops of a sequence).
      const bed = openBed;
      const dragged = bed ? findPlanting(bed, { x: data.x as number, y: data.y as number, planted: data.planted as string | undefined }) : undefined;
      const key = bed && dragged ? plantingKey(bed, dragged) : `${data.x as number}-${data.y as number}`;
      setPlacingPlant(null);
      setPathMode(false);
      setFeedback(null);
      setInspectKey(key);
      setMovingKey(key);
      return;
    }
    if (plant) {
      setPasteOn(false);
      setPathMode(false);
      setMovingKey(null);
      setInspectKey(null);
      setPlacingPlant(plant);
      setSheetOpen(false);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragPlant(null);
    setBlockDragTap(null);
    const { active, over } = event;
    if (active.data.current?.kind === "cell") {
      const bed = openBed;
      if (!bed) {
        setMovingKey(null);
        return;
      }
      // Free bed: lands like a move tapped there (M), turned on request, too tight within the limit;
      // released outside the bed it cancels quietly, on itself unchanged nothing happens.
      if (isFreeBed(bed) && active.data.current.cellPx) {
        const tap = blockDragTapOf(event);
        // The dragged planting by its corner and date (a corner may hold several crops of a sequence).
        const source = findPlanting(bed, { x: active.data.current.x as number, y: active.data.current.y as number, planted: active.data.current.planted as string | undefined });
        const plant = source ? plantMap.get(source.plantId) : undefined;
        if (!tap || !source || !plant) { setMovingKey(null); return; }
        // Dropped on its own place unturned (a click that wobbled a few pixels): nothing happens, not even a regrow.
        const home = dragTap({ x: source.cellX, y: source.cellY }, source);
        if (!turned && tap.x === home.x && tap.y === home.y) { setMovingKey(null); return; }
        const got = movedPlanting(bed, source, tap, plant, turned);
        const r = rectOf(got.planting), own = rectOf(source);
        const unchanged = got.fits && r.x === own.x && r.y === own.y && r.w === own.w && r.h === own.h
          && ((got.planting.rowDir ?? "length") === (source.rowDir ?? "length") || (kindOf(source) === "single" && r.w === r.h));
        if (unchanged) setMovingKey(null);
        else if (!moveBlockAt(bed, source, tap)) setMovingKey(null);
        return;
      }
      // Grid bed: the cell under the pointer.
      const from: CellPos = { x: active.data.current.x as number, y: active.data.current.y as number, planted: active.data.current.planted as string | undefined };
      const target = over?.data.current;
      const to = target && target.bedId === bed.id ? { x: target.x as number, y: target.y as number } : null;
      const outcome = moveDropOutcome(bed, from, to);
      if (outcome === "move" && to) {
        moveAt(bed, from, to);
        return;
      }
      if (outcome === "path") setFeedback(t("planner.onPath"));
      if (outcome === "taken") setFeedback(t("planner.cellTaken"));
      if (outcome === "noFit") setFeedback(t("planner.moveNoFit"));
      setMovingKey(null);
      return;
    }
    const plantId = active.data.current?.plantId as string | undefined;
    const bedId = over?.data.current?.bedId as string | undefined;
    const x = over?.data.current?.x as number | undefined;
    const y = over?.data.current?.y as number | undefined;
    if (!plantId || !bedId || x === undefined || y === undefined) return;
    const bed = activeGarden?.beds.find((b) => b.id === bedId);
    if (!bed) return;
    if (isFreeBed(bed)) {
      // Dropped on a block: select it (as a tap while placing), never a second planting under it.
      const block = plantingAt(bed, x, y, shown && bed.id === openBed?.id ? (c) => shown.has(c) : undefined);
      if (block) {
        setPlacingPlant(null);
        setInspectKey(plantingKey(bed, block));
        setSheetOpen(true);
        revealCell(block.cellX, block.cellY);
        return;
      }
    }
    // Crop sequences: only what the chosen section shows makes the cell busy.
    if (bed.cells.some((c) => c.cellX === x && c.cellY === y && (!shown || bed.id !== openBed?.id || shown.has(c)))) {
      setFeedback(t("planner.cellTaken"));
      return;
    }
    placeAt(bed, plantId, x, y);
  };

  const handleDragCancel = () => {
    setActiveDragPlant(null);
    setBlockDragTap(null);
    setMovingKey(null);
  };

  // Free bed open: a plant from the palette lands on the cell under the pointer, and its tile
  // is centred on the pointer. Grid beds keep dnd-kit's default collision exactly.
  const freeBedOpen = !!openBed && isFreeBed(openBed);
  const collision = useMemo(() => plannerCollision(freeBedOpen), [freeBedOpen]);

  // Touch: a short press-and-hold starts a drag, a swipe still scrolls.
  // Mouse: a few pixels of movement, so plain clicks keep selecting.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  // --- Bed actions ---------------------------------------------------------
  const findBed = useCallback((bedId: string) => activeGarden?.beds.find((b) => b.id === bedId), [activeGarden]);

  const handleDeleteBed = useCallback(async (bedId: string) => {
    const garden = activeGarden;
    const bed = findBed(bedId);
    if (!garden || !bed) return;
    if (!(await confirm(t("planner.confirmDeleteBed", { name: bed.name }), { confirmLabel: t("common.delete") }))) return;
    const index = garden.beds.findIndex((b) => b.id === bedId);
    deleteBed(garden.id, bedId);
    setBedDialog({ open: false });
    if (bedParam === bedId) closeBed();
    toast(t("planner.bedDeleted", { name: bed.name }), "success", {
      action: { label: t("common.undo"), onClick: () => restoreBed(garden.id, bed, index) },
    });
  }, [activeGarden, findBed, confirm, t, deleteBed, bedParam, closeBed, toast, restoreBed, setBedDialog]);

  const handleDuplicateBed = useCallback((bedId: string) => {
    if (!activeGardenId) return;
    duplicateBed(activeGardenId, bedId);
    toast(t("planner.bedDuplicated"), "success");
  }, [activeGardenId, duplicateBed, toast, t]);

  const handleClearBed = async (bed: Bed) => {
    if (!activeGardenId) return;
    if (!(await confirm(t("planner.confirmClearBed", { name: bed.name }), { confirmLabel: t("planner.clearBed") }))) return;
    const gid = activeGardenId;
    const before = bed.cells;
    updateBed(gid, bed.id, { cells: [] });
    setInspectKey(null);
    const revert = cellsUndo(gid, bed.id, before, staleUndo);
    pushUndo({ label: "clear", undo: revert });
    toast(t("planner.bedCleared"), "success", { action: { label: t("common.undo"), onClick: revert } });
  };

  const handleRemoveCell = useCallback((cell: CellPlanting) => {
    if (!activeGardenId || !openBed) return;
    const gid = activeGardenId;
    const bedId = openBed.id;
    const ref = refOf(openBed, cell);
    removeCell(gid, bedId, ref.x, ref.y, ref.planted);
    setInspectKey(null);
    setMovingKey(null);
    // Back in its place without replacing another crop of a sequence on that corner.
    const revert = () => useStore.getState().setCell(gid, bedId, cell, []);
    pushUndo({ label: "remove", undo: revert });
    toast(t("planner.plantRemoved", { name: getPlantName(cell.plantId) }), "success", {
      action: { label: t("common.undo"), onClick: revert },
    });
  }, [activeGardenId, openBed, removeCell, pushUndo, toast, t, getPlantName, setInspectKey, setMovingKey]);

  // Keyboard: Esc leaves the current mode step by step, Ctrl/Cmd+Z undoes,
  // M starts (or ends) moving the selected planting, Delete/Backspace removes it.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        if (placingPlant) setPlacingPlant(null);
        else if (movingKey) setMovingKey(null);
        // Touch path rectangle: Escape drops only the first corner, path mode stays.
        else if (pathCorner) setPathCorner(null);
        else if (pathMode) setPathMode(false);
        else if (inspectKey) setInspectKey(null);
      }
      if (!typing && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "m" && !document.querySelector("dialog[open], [role=\"menu\"]")) {
        if (movingKey) {
          e.preventDefault();
          setMovingKey(null);
        } else if (inspectKey && !placingPlant && !pathMode && openBed && findByKey(openBed, inspectKey)) {
          e.preventDefault();
          startMove();
        }
      }
      // R turns the planting being placed, pasted or moved in a free bed (its preview and what gets set).
      if (!typing && target?.tagName !== "SELECT" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
        && e.key.toLowerCase() === "r" && !document.querySelector("dialog[open]")
        && openBed && isFreeBed(openBed) && !pathMode && (placingPlant || movingKey)) {
        e.preventDefault();
        toggleTurn();
      }
      // Ctrl/Cmd+C copies the selected planting (selected text stays the browser's), Ctrl/Cmd+V pastes it.
      // Not with Shift (Ctrl+Shift+C is the browser's) and not on key repeat.
      const copyKey = !typing && !e.repeat && !e.shiftKey && target?.tagName !== "SELECT" && (e.ctrlKey || e.metaKey) && !e.altKey && !document.querySelector("dialog[open]");
      if (copyKey && e.key.toLowerCase() === "c" && selectedCell && !window.getSelection()?.toString()) {
        e.preventDefault();
        copySelected();
      }
      if (copyKey && e.key.toLowerCase() === "v" && copied && openBed) {
        e.preventDefault();
        startPaste(copied);
      }
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "Delete" || e.key === "Backspace") && !document.querySelector("dialog[open]")) {
        const selected = inspectKey && !placingPlant && !pathMode && openBed ? findByKey(openBed, inspectKey) : undefined;
        if (selected) {
          e.preventDefault();
          handleRemoveCell(selected);
        }
      }
      // Shift+F10 or the context-menu key: the right-click menu of the selected planting, at its middle.
      if (!typing && ((e.shiftKey && e.key === "F10") || e.key === "ContextMenu") && selectedCell && openBed && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        const el = document.querySelector<HTMLElement>("[data-bed-grid] [data-planted][aria-pressed=\"true\"]");
        const box = el?.getBoundingClientRect();
        const ref = refOf(openBed, selectedCell);
        setCtxMenu({ at: box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 }, key: plantingKey(openBed, selectedCell), x: ref.x, y: ref.y });
      }
      if (!typing && (e.ctrlKey || e.metaKey) && e.key === "z") {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [placingPlant, movingKey, pathMode, pathCorner, inspectKey, openBed, startMove, undo, selectedCell, copied, copySelected, startPaste, handleRemoveCell, toggleTurn]);

  const handleAutoFill = (strategy: PlantingStrategy, direction: PlantingDirection) => {
    const bed = autoFillBedId ? findBed(autoFillBedId) : undefined;
    setAutoFillBedId(null);
    if (!bed || !activeGardenId) return;
    const gid = activeGardenId;
    const taken = new Set([...bed.cells.map((c) => `${c.cellX}-${c.cellY}`), ...(bed.paths ?? [])]);
    const cells = recommendBedPlanting(bed, plants, { gridCellSizeCm, lastFrostDate, strategy, direction })
      .filter((c) => !taken.has(`${c.cellX}-${c.cellY}`))
      .map((c) => ({ ...c, ...gridStation(plantMap.get(c.plantId)) }));
    const before = bed.cells;
    updateBed(gid, bed.id, { cells: [...bed.cells, ...cells] });
    const revert = cellsUndo(gid, bed.id, before, staleUndo);
    pushUndo({ label: "autoFill", undo: revert });
    toast(t("planner.autoFillDone", { count: cells.length }), "success", {
      action: { label: t("common.undo"), onClick: revert },
    });
  };

  const handleSaveBed = (draft: BedDraft) => {
    if (!activeGardenId || !bedDialog.open) return;
    const fields = draftToBed(draft, gridCellSizeCm);
    const editing = bedDialog.bedId ? findBed(bedDialog.bedId) : undefined;
    if (editing && editing.layout === "free") {
      const gid = activeGardenId;
      const before = structuredClone(editing);
      const { width, height, ...rest } = fields;
      updateBed(gid, editing.id, rest);
      let affected = false;
      if (width !== editing.width || height !== editing.height) {
        const result = useStore.getState().resizeFreeBed(gid, editing.id, width, height, plantMap);
        affected = !!result && (result.clipped > 0 || result.removed.length > 0);
        if (result && affected) {
          const bedOf = () => useStore.getState().gardens.find((g) => g.id === gid)?.beds.find((b) => b.id === before.id);
          const after = JSON.stringify(bedOf());
          const undo = () => useStore.getState().replaceBed(gid, before);
          pushUndo({ label: "resize", undo });
          toast(resizeToastText(t, result.clipped, result.removed.length), "success", {
            action: {
              label: t("common.undo"),
              onClick: () => {
                if (JSON.stringify(bedOf()) === after) undo();
                else toast(t("planner.bedResizeUndoStale"), "warning");
              },
            },
          });
        }
      }
      if (!affected) toast(t("planner.bedSaved"), "success");
    } else if (editing) {
      const inside = (x: number, y: number) => x < fields.width && y < fields.height;
      updateBed(activeGardenId, editing.id, {
        ...fields,
        cells: editing.cells.filter((c) => inside(c.cellX, c.cellY)),
        paths: (editing.paths ?? []).filter((k) => { const [x, y] = k.split("-").map(Number); return inside(x, y); }),
      });
      toast(t("planner.bedSaved"), "success");
    } else {
      addBed(activeGardenId, { ...fields, x: 0, y: activeGarden?.beds.length ?? 0 });
      const created = useStore.getState().gardens.find((g) => g.id === activeGardenId)?.beds.at(-1);
      toast(t("planner.bedCreated", { name: fields.name }), "success");
      if (created) openBedById(created.id);
    }
    setBedDialog({ open: false });
  };

  // --- Garden actions ------------------------------------------------------
  const handleCreateGarden = () => {
    if (!gardenName.trim()) return;
    addGarden(gardenName.trim());
    setGardenName("");
    setNewGardenOpen(false);
    closeBed();
  };

  const handleDeleteGarden = async () => {
    const garden = activeGarden;
    if (!garden) return;
    if (!(await confirmDelete("garden", garden.name, t("planner.confirmDeleteGarden")))) return;
    const index = gardens.findIndex((g) => g.id === garden.id);
    deleteGarden(garden.id);
    closeBed();
    toast(t("planner.gardenDeleted", { name: garden.name }), "success", {
      action: { label: t("common.undo"), onClick: () => restoreGarden(garden, index) },
    });
  };

  const handleShare = () => {
    if (!activeGarden) return;
    const url = generateShareUrl(activeGarden);
    navigator.clipboard.writeText(url).then(() => toast(t("planner.shareCopied"), "success")).catch(() => setShareUrl(url));
  };

  const handleExport = () => {
    const data = JSON.stringify(gardens, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gardener-gardens-${toISODate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const imported = JSON.parse(ev.target?.result as string) as Garden[];
        if (!Array.isArray(imported)) throw new Error("Invalid format");
        const store = useStore.getState();
        let count = 0;
        for (const g of imported) {
          if (!g.id || !g.name || !Array.isArray(g.beds)) continue;
          const id = store.addGarden(g.name);
          count++;
          for (const bed of g.beds) {
            store.addBed(id, {
              name: bed.name, x: bed.x, y: bed.y, width: bed.width, height: bed.height,
              environmentType: bed.environmentType ?? "outdoor_bed", paths: bed.paths, ...importedBedFields(bed),
              greenhouseConfig: bed.greenhouseConfig, containerConfig: bed.containerConfig,
              raisedBedConfig: bed.raisedBedConfig, coldFrameConfig: bed.coldFrameConfig,
            });
            const newBed = useStore.getState().gardens.find((sg) => sg.id === id)?.beds.at(-1);
            if (newBed) useStore.getState().updateBed(id, newBed.id, { cells: bed.cells ?? [] });
          }
        }
        toast(t("planner.importDone", { count }), "success");
      } catch {
        toast(t("planner.importFileError"), "error");
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleArchive = async () => {
    if (!activeGardenId) return;
    if (await confirm(t("season.archiveConfirm"), { confirmLabel: t("season.archive"), danger: false })) {
      archiveSeason(activeGardenId);
      closeBed();
      toast(t("planner.archived"), "success");
    }
  };

  // --- Derived for rendering -------------------------------------------------
  const { archives, seasons, goTo } = useSeasonSwitch();
  const totalPlants = activeGarden?.beds.reduce((s, b) => s + bedPlantTotal(b, plantMap, gridCellSizeCm), 0) ?? 0;
  const inspectedCell = openBed && inspectKey ? findByKey(openBed, inspectKey) : undefined;
  const inspectedPlant = inspectedCell ? plantMap.get(inspectedCell.plantId) : undefined;
  /**
   * Crop sequence facts and guards for the inspected planting: with advanced features, or when it has a clearing
   * date or belongs to a sequence (then only shown and guarded: its dates hold the sequence together).
   */
  const inspectorSequence = (bed: Bed, c: CellPlanting, plant: Plant): InspectorSequence | undefined => {
    const own = spanOf(c);
    const r = rectOf(c);
    // The other crops of a sequence on its ground (before or after it).
    const ground = c.plantedDate ? bed.cells.filter((o) => o !== c && rectsOverlap(rectOf(o), r) && !clashes(o, c)) : [];
    if (!advancedFeatures && !c.clearedDate && ground.length === 0) return undefined;
    const overlaps = new Map<string, number>();
    for (const o of ground) {
      const days = overlapDays(own, spanOf(o));
      if (days > 0) overlaps.set(o.plantId, Math.max(days, overlaps.get(o.plantId) ?? 0));
    }
    const computed = spanOf({ ...c, clearedDate: undefined }).end;
    const raising = raisingStart(c, plant);
    return {
      editable: advancedFeatures,
      computedEnd: computed ? toISODate(computed) : null,
      raisingStart: raising ? toISODate(raising) : null,
      overlaps: [...overlaps].map(([plantId, days]) => ({ plantId, days })),
      followers: ground.filter((o) => o.plantedDate! > c.plantedDate!).length,
      predecessors: ground.filter((o) => o.plantedDate! < c.plantedDate!).length,
      after: ground.map((o) => o.plantedDate!).filter((d) => d < c.plantedDate!).sort().at(-1) ?? null,
      before: ground.map((o) => o.plantedDate!).filter((d) => d > c.plantedDate!).sort()[0] ?? null,
      dateTaken: (iso) => bed.cells.some((o) => o !== c && o.cellX === c.cellX && o.cellY === c.cellY && o.plantedDate === iso),
      onAfter: c.plantedDate && own.end ? () => startPick("after") : undefined,
      onBefore: c.plantedDate ? () => startPick("before") : undefined,
    };
  };
  const editingBed = bedDialog.open && bedDialog.bedId ? findBed(bedDialog.bedId) : undefined;
  const autoFillBed = autoFillBedId ? findBed(autoFillBedId) : undefined;

  const gardenMenu = activeGarden ? (
    <Menu
      label={t("planner.gardenMenu")}
      // One garden: a compact "…" (no dropdown that looks like a choice between gardens).
      trigger={gardens.length > 1 ? <><span className="max-w-40 truncate">{t("planner.gardenMenuLabel")}</span><ChevronDown size={16} aria-hidden="true" /></> : undefined}
      items={[
        { label: t("planner.newGarden"), icon: Plus, onSelect: () => setNewGardenOpen(true) },
        { label: t("planner.duplicateGarden"), icon: Copy, onSelect: () => { duplicateGarden(activeGarden.id); closeBed(); toast(t("planner.gardenDuplicated"), "success"); } },
        "separator",
        { label: t("planner.share"), icon: Share2, onSelect: handleShare },
        { label: t("planner.printTitle"), icon: Printer, onSelect: () => setShowPrint(true) },
        { label: t("planner.exportFile"), icon: Download, onSelect: handleExport },
        { label: t("planner.importFile"), icon: Upload, onSelect: () => fileInputRef.current?.click() },
        { label: t("season.archive"), icon: Archive, disabled: totalPlants === 0, onSelect: () => void handleArchive() },
        "separator",
        { label: t("planner.deleteGarden"), icon: Trash2, danger: true, onSelect: () => void handleDeleteGarden() },
      ]}
    />
  ) : null;

  const headerDescription = activeGarden
    ? [
        gardens.length > 1 ? null : activeGarden.name,
        t("season.current", { year: activeGarden.season }),
        // No "0 Beete · 0 Pflanzen": the empty state already says so.
        activeGarden.beds.length > 0 ? t("season.beds", { count: activeGarden.beds.length }) : null,
        totalPlants > 0 ? t("season.plants", { count: totalPlants }) : null,
      ]
        .filter((part): part is string => !!part)
        // Each part wraps as a whole ("90 Pflanzen" never splits across lines).
        .map((part) => part.replace(/ /g, " "))
        .join(" · ")
    : t("planner.subtitle");

  // --- Right-click menu -------------------------------------------------
  const menuCell = ctxMenu?.key && openBed ? findByKey(openBed, ctxMenu.key) : undefined;
  const menuPlant = menuCell ? plantMap.get(menuCell.plantId) : undefined;
  const menuItems = ((): Array<MenuItem | "separator"> => {
    if (!ctxMenu || !openBed) return [];
    const bed = openBed;
    if (!ctxMenu.key) {
      const copy = copied;
      return [{
        label: t("planner.pasteHere"), icon: ClipboardPaste, shortcut: t("planner.keys.paste"),
        onSelect: () => { if (copy) placeAt(bed, copy.cell.plantId, ctxMenu.x, ctxMenu.y, copy.cell, null); },
      }];
    }
    if (!menuCell || !menuPlant) return [];
    const cell = menuCell, plant = menuPlant;
    const cellCm = cellSizeOf(bed, gridCellSizeCm);
    const seq = inspectorSequence(bed, cell, plant);
    const ref = refOf(bed, cell);
    const entries = plantingMenu({
      free: isFreeBed(bed),
      group: isGroup(cell),
      kind: kindOf(cell) === "row" ? "row" : "single",
      advanced: advancedFeatures,
      canRotate: canRotate(cell, plant, cellCm),
      atNeedSize: atNeedSize(cell, plant, cellCm),
      after: seq?.editable ? (seq.onAfter ? "on" : "noDate") : "hidden",
      before: seq?.editable ? (seq.onBefore ? "on" : "noDate") : "hidden",
    });
    const entry: Record<PlantingAction, Omit<MenuItem, "disabled">> = {
      move: { label: t("planner.moveCell"), icon: Move, shortcut: t("planner.keys.move"), onSelect: startMove },
      copy: { label: t("planner.copyCell"), icon: Copy, shortcut: t("planner.keys.copy"), onSelect: () => { copySelected(); } },
      before: { label: t("planner.sequence.before"), icon: ArrowLeft, onSelect: () => seq?.onBefore?.() },
      after: { label: t("planner.sequence.after"), icon: ArrowRight, onSelect: () => seq?.onAfter?.() },
      rotate: { label: t("planner.rotate"), icon: RotateCw, onSelect: () => handleRotate(ref) },
      toRow: { label: t("planner.toRow"), onSelect: () => handleKind(ref, "row") },
      toSingle: { label: t("planner.toSingle"), onSelect: () => handleKind(ref, "single") },
      resetSize: {
        label: t("planner.sizeReset"), icon: RotateCcw,
        onSelect: () => {
          const next = needRect(bed, cell, plant);
          if (next) handleResizeBlock(ref, next);
          else setFeedback(t("planner.sizeNoFit"));
        },
      },
      remove: { label: t("planner.removePlant"), icon: Trash2, danger: true, shortcut: t("planner.keys.remove"), onSelect: () => handleRemoveCell(cell) },
    };
    return entries.map((e) => (e === "separator" ? e : {
      ...entry[e.action],
      ...(e.disabled ? { disabled: true, title: t(e.action === "before" ? "planner.sequence.beforeNeedsDate" : "planner.sequence.afterNeedsDate") } : {}),
    }));
  })();
  const menuGone = !!ctxMenu?.key && !menuCell;
  // The planting went away (sync, Delete, undo) or the bed closed: the menu goes too
  // (adjusted while rendering, so it never comes back when the planting does).
  if (menuGone || (ctxMenu && !openBed)) setCtxMenu(null);
  const menuLabel = menuCell ? t("planner.plantingMenu", { name: isGroup(menuCell) ? groupName(t, menuCell) : getPlantName(menuCell.plantId) }) : t("planner.pasteHere");

  const paletteOrInspector = (variant: "desktop" | "sheet") =>
    inspectedCell && inspectedPlant && openBed && activeGardenId ? (
      <CellInspector
        sequence={inspectorSequence(openBed, inspectedCell, inspectedPlant)}
        gardenId={activeGardenId}
        bed={openBed}
        cell={inspectedCell}
        plant={inspectedPlant}
        frostProtectionWeeks={frostWeeks}
        conflictPartners={conflictMap.get(inspectKey!)?.partners ?? []}
        pauseNote={pauseText(pauseOf(openBed, inspectedCell), inspectedCell.plantId)}
        standingLine={standingLineOf(inspectedCell)}
        onClose={() => setInspectKey(null)}
        // A plant group: more of the same group (its default members), not plain corn.
        onPlantMore={isGroup(inspectedCell) ? (p) => { plantMore(p); setPlacingGroup(true); } : plantMore}
        onRemove={handleRemoveCell}
        onMove={startMove}
        onCopy={copyAndPaste}
        onUpdate={(updates) => {
          const ref = refOf(openBed, inspectedCell);
          updateCell(activeGardenId, openBed.id, ref.x, ref.y, updates, ref.planted);
          // A new planting date may change the key of a planting in a sequence: keep it selected.
          if ("plantedDate" in updates) setInspectKey(keyNow(activeGardenId, openBed.id, ref.x, ref.y, updates.plantedDate));
        }}
        onResizeBlock={(rect) => handleResizeBlock(refOf(openBed, inspectedCell), rect)}
        onRotate={() => handleRotate(refOf(openBed, inspectedCell))}
        onKind={(kind) => handleKind(refOf(openBed, inspectedCell), kind)}
        onSpacing={(updates) => handleSpacing(refOf(openBed, inspectedCell), updates)}
        gridCellSizeCm={gridCellSizeCm}
        hideHeader={variant === "sheet"}
        compact={variant === "sheet" && !sheetFull}
        onExpand={() => { setSheetFull(true); if (inspectKey) setRevealKey(`${inspectKey}-${Date.now()}`); }}
      />
    ) : (
      <>
        {draft && placingPlant && openBed && (
          <PlaceSettings bed={openBed} plant={placingPlant} name={getPlantName(placingPlant.id)} draft={draft} form={placeForm.form} onChange={changeDraft} hideTitle={variant === "sheet"} />
        )}
        {variant === "desktop" && (
          <div className="mb-3">
            <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">{t("planner.paletteTitle")}</h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{pointerFine ? t("planner.dragPlantClick") : t("planner.dragPlant")}</p>
          </div>
        )}
        <PlantPalette
          selectedPlantId={groupOn ? null : placingPlant?.id ?? null}
          onSelectPlant={selectPaletteItem}
          plantableNow={plantableNow}
          bedFitIds={bedFitIds}
          group={advancedFeatures && openBed && isFreeBed(openBed) ? { selected: groupOn, onSelect: selectGroup } : undefined}
          due={paletteDue}
        />
      </>
    );

  return (
    <DndContext sensors={sensors} collisionDetection={collision} onDragStart={handleDragStart} onDragMove={handleDragMove} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}>
      <div>
        {/* Mobile bed view: the top bar already names the page; every pixel goes to the bed. */}
        <div className={openBed ? "max-md:hidden" : undefined}>
        <PageHeader
          title={t("planner.title")}
          description={headerDescription}
          actions={
            <>
              {activeGarden && <SeasonPicker seasons={seasons} value={activeGarden.season} onChange={goTo} />}
              {canUndo && <IconButton icon={Undo2} label={t("planner.undo")} onClick={undo} />}
              {/* Primary first, overflow after it (same order as Aufgaben).
                  Not while a bed is open (it would add a sibling, not edit this one) or while the empty state offers the same button. */}
              {activeGarden && !openBed && activeGarden.beds.length > 0 ? (
                <Button onClick={() => setBedDialog({ open: true })}>
                  <Plus size={16} aria-hidden="true" />
                  {t("planner.addBed")}
                </Button>
              ) : null}
              {/* A brand-new garden: no lone "…" row; the empty state offers its two useful items. */}
              {(activeGarden?.beds.length || gardens.length > 1) ? gardenMenu : null}
            </>
          }
          tabs={
            gardens.length > 1 && activeGardenId ? (
              <Tabs
                label={t("planner.gardens")}
                value={activeGardenId}
                onChange={(id) => { setActiveGarden(id); closeBed(); }}
                items={gardens.map((g) => ({ value: g.id, label: g.name, count: g.beds.length }))}
              />
            ) : undefined
          }
        />
        </div>
        <input ref={fileInputRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImport} aria-hidden="true" tabIndex={-1} />

        {!activeGarden ? (
          <Card>
            <EmptyState
              icon={LayoutGrid}
              title={t("planner.emptyGardenTitle")}
              description={t("planner.emptyGardenText")}
              action={<Button onClick={() => setNewGardenOpen(true)}><Plus size={16} aria-hidden="true" />{t("planner.newGarden")}</Button>}
              secondaryAction={<Button variant="ghost" onClick={() => fileInputRef.current?.click()}><Upload size={16} aria-hidden="true" />{t("planner.importFile")}</Button>}
            />
          </Card>
        ) : showPrint ? (
          <PrintBedLayout garden={activeGarden} plants={plants} gridCellSizeCm={gridCellSizeCm} getPlantName={getPlantName} />
        ) : openBed ? (
          /* ------------------------------------------------ bed editor */
          <>
            <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_320px]">
              <BedEditor
                gardenId={activeGarden.id}
                bed={openBed}
                year={seqYear}
                plantMap={plantMap}
                gridCellSizeCm={gridCellSizeCm}
                mode={mode}
                placingPlant={placingPlant}
                pasting={!!pasteTemplate}
                movingKey={movingKey}
                movingPlant={movingCell ? plantMap.get(movingCell.plantId) ?? null : null}
                hints={hints}
                conflicts={analysis.conflicts}
                conflictMap={conflictMap}
                companionPairs={analysis.companionPairs}
                selectedKey={inspectKey}
                layers={layers}
                onSelectKey={selectKey}
                sequence={sections ? {
                  sections, selected: sectionIdx, year: seqYear, spanOf,
                  onSelect: (index) => setSectionPick({ bedId: openBed.id, month: sections[index].from }),
                } : undefined}
                zoom={zoom}
                feedback={feedback}
                onZoom={setZoom}
                onActivate={onActivate}
                onContextMenuAt={onContextMenuAt}
                onResizeBlock={handleResizeBlock}
                onPathRect={handlePathRect}
                onRotate={handleRotate}
                pathCorner={pathCorner}
                preview={preview}
                previewAt={dragFromBed ? blockDragTap : previewTap}
                previewHint={tapShown ? (tapShown.fits ? (tapShown.tight ? "tight" : "again") : "noFit") : null}
                pauseHint={previewPause}
                pauseMarks={pauseMarks}
                pauseCells={pauseCells}
                rotationLine={rotationLine}
                onTurn={pathMode ? undefined : toggleTurn}
                turned={draft ? draft.rowDir === "width" : turned}
                turnDisabled={!!draft && !draftTurns(draft)}
                onBack={closeBed}
                onStopMode={() => { setPlacingPlant(null); setPathMode(false); setMovingKey(null); setSeqPick(null); }}
                sequencePick={seqPick ? { dir: seqPick.dir, plant: plantMap.get(findByKey(openBed, seqPick.key)?.plantId ?? "") ?? null } : null}
                onSelectCell={(x, y) => { setPlacingPlant(null); setPathMode(false); setMovingKey(null); setInspectKey(`${x}-${y}`); setSheetOpen(true); revealCell(x, y); }}
                onEdit={() => setBedDialog({ open: true, bedId: openBed.id })}
                onAutoFill={() => setAutoFillBedId(openBed.id)}
                onPathMode={() => { setPlacingPlant(null); setMovingKey(null); setInspectKey(null); setPathMode((p) => !p); }}
                onClear={() => void handleClearBed(openBed)}
                onDuplicate={() => handleDuplicateBed(openBed.id)}
                onDelete={() => void handleDeleteBed(openBed.id)}
              />
              <ContextMenu items={menuItems} label={menuLabel} at={ctxMenu && menuItems.length > 0 ? ctxMenu.at : null} onClose={() => setCtxMenu(null)} />
              <aside className="sticky top-4 hidden max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 shadow-xs md:block dark:border-white/10 dark:bg-gray-900">
                {paletteOrInspector("desktop")}
              </aside>
            </div>

            {/* Mobile: palette / inspector in a bottom sheet that reaches down behind the
                bottom nav (no strip of page content between them). Inspecting opens it as a
                peek (actions only, ~30 % height) so the bed and the selected cell stay
                visible; "Details" pulls it up. The spacer lets the last rows scroll above it. */}
            {/* Room for the sheet below the bed. Closed, it is only its handle row, which main's bottom padding already covers. */}
            <div className={!sheetOpen ? "hidden" : sheetFull || !inspectedCell ? "h-[72dvh] md:hidden" : "h-[40dvh] md:hidden"} aria-hidden="true" />
            <section
              data-planner-sheet
              aria-label={inspectedCell ? t("planner.inspectorLabel", { name: inspectedPlant ? getPlantName(inspectedPlant.id) : "" }) : t("planner.paletteTitle")}
              className="fixed inset-x-0 bottom-0 z-30 rounded-t-2xl border-t border-gray-200 bg-white pb-[calc(3.5rem+1px+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.25)] sm:pb-0 md:hidden dark:border-white/10 dark:bg-gray-900"
            >
              {sheetOpen && inspectedCell && (
                <button
                  type="button"
                  onClick={() => { setSheetFull((f) => !f); if (inspectKey) setRevealKey(`${inspectKey}-${Date.now()}`); }}
                  aria-label={sheetFull ? t("planner.sheetLess") : t("planner.sheetMore")}
                  aria-expanded={sheetFull}
                  className="flex h-4 w-full items-start justify-center pt-1.5"
                >
                  <span aria-hidden="true" className="h-1 w-10 rounded-full bg-gray-300 dark:bg-white/20" />
                </button>
              )}
              <div className="flex items-center gap-1 pr-2">
                <button
                  type="button"
                  onClick={() => { setSheetOpen((o) => !o); setSheetFull(!inspectedCell); }}
                  aria-expanded={sheetOpen}
                  className={`flex min-w-0 flex-1 items-center gap-3 pl-4 text-left ${sheetOpen && inspectedCell ? "min-h-12" : "min-h-14"}`}
                >
                  {placingPlant ? (
                    <PlantIconDisplay plantId={placingPlant.id} emoji={placingPlant.icon} size={24} />
                  ) : inspectedPlant ? (
                    <PlantIconDisplay plantId={inspectedPlant.id} emoji={inspectedPlant.icon} size={24} />
                  ) : (
                    <Sprout size={20} aria-hidden="true" className="text-garden-700 dark:text-garden-300" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
                      {inspectedPlant && inspectedCell
                        ? isGroup(inspectedCell) ? groupName(t, inspectedCell) : [getPlantName(inspectedPlant.id), inspectedCell.variety].filter(Boolean).join(" · ")
                        : placingPlant ? t(pasteTemplate ? "planner.pasting" : "planner.placing", { plant: groupOn ? t("planner.group.milpa") : getPlantName(placingPlant.id) }) : t("planner.paletteTitle")}
                    </span>
                    {/* Two lines before "…": the plant count stands at the end of a long size. */}
                    <span data-sheet-meta className="line-clamp-2 text-xs text-gray-500 dark:text-gray-400">
                      {/* A too-tight planting: the mark here, the full "Zu eng – braucht …" in the expanded sheet. */}
                      {inspectedCell && inspectedPlant && isFreeBed(openBed) && tooTight(inspectedCell, inspectedPlant, cellSizeOf(openBed, gridCellSizeCm)) && (
                        <span className="mr-1 inline-flex items-center text-warning">
                          <TriangleAlert size={12} aria-hidden="true" className="inline-block" />
                          <span className="sr-only">{t("planner.tooTight")}</span>
                        </span>
                      )}
                      {inspectedCell
                        ? isFreeBed(openBed)
                          ? [
                              blockSizeText(t, inspectedCell, cellSizeOf(openBed, gridCellSizeCm), formatNumber),
                              inspectedPlant ? blockCountText(t, inspectedCell, inspectedPlant, openBed, cellSizeOf(openBed, gridCellSizeCm), getPlantName) : null,
                            ].filter(Boolean).join(" · ")
                          : t("planner.cellPosition", { row: inspectedCell.cellY + 1, col: inspectedCell.cellX + 1 })
                        : draft ? draftText(t, openBed, draft, formatNumber) : placingPlant ? t("planner.sheetChangePlant") : t("planner.sheetPickHint")}
                    </span>
                  </span>
                  {sheetOpen ? <ChevronDown size={20} aria-hidden="true" className="shrink-0 text-gray-500" /> : <ChevronUp size={20} aria-hidden="true" className="shrink-0 text-gray-500" />}
                </button>
                {inspectedCell && <IconButton icon={X} label={t("planner.closeInspector")} onClick={() => { setInspectKey(null); setSheetOpen(false); }} />}
              </div>
              {sheetOpen && (
                <div className={`${sheetFull || !inspectedCell ? "max-h-[62dvh]" : "max-h-[34dvh]"} overflow-y-auto overscroll-contain border-t border-gray-100 px-4 pt-3 pb-4 dark:border-white/5`}>
                  {paletteOrInspector("sheet")}
                </div>
              )}
            </section>
          </>
        ) : (
          /* ------------------------------------------------ overview */
          <div className="space-y-8">
            {pendingPlant && (
              <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-garden-200 bg-garden-50 px-4 py-3 text-sm text-garden-900 dark:border-garden-500/30 dark:bg-garden-500/10 dark:text-garden-100">
                <PlantIconDisplay plantId={pendingPlant.id} emoji={pendingPlant.icon} size={24} />
                <span className="min-w-0 flex-1">{t("planner.chooseBedFor", { plant: getPlantName(pendingPlant.id) })}</span>
                <Button size="sm" variant="ghost" onClick={() => setPendingPlant(null)}><X size={16} aria-hidden="true" />{t("common.cancel")}</Button>
              </div>
            )}

            {activeGarden.beds.length === 0 ? (
              <Card>
                <EmptyState
                  icon={Fence}
                  title={t("planner.emptyBedsTitle")}
                  description={pointerFine ? t("planner.emptyBedsTextClick") : t("planner.emptyBedsText")}
                  action={<Button onClick={() => setBedDialog({ open: true })}><Plus size={16} aria-hidden="true" />{t("planner.addBed")}</Button>}
                  // A second garden right after creating the first only distracts; importing a shared bed plan stays.
                  secondaryAction={gardens.length > 1 ? undefined : (
                    <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()}><Upload size={16} aria-hidden="true" />{t("planner.importFile")}</Button>
                  )}
                />
              </Card>
            ) : (
              <section aria-label={t("planner.bedsOverview")}>
                <ul className="grid gap-4 sm:grid-flow-row-dense sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {activeGarden.beds.map((bed) => (
                    // A much wider bed takes two columns, so its miniature keeps the scale of the others.
                    <li key={bed.id} className={wide.has(bed.id) ? "flex sm:col-span-2" : "flex"}>
                      <div className="flex w-full">
                        <BedOverviewCard
                          bed={bed}
                          plantMap={plantMap}
                          gridCellSizeCm={gridCellSizeCm}
                          year={seqYear}
                          wide={wide.has(bed.id)}
                          onOpen={openBedById}
                          onEdit={(id) => setBedDialog({ open: true, bedId: id })}
                          onAutoFill={setAutoFillBedId}
                          onDuplicate={handleDuplicateBed}
                          onDelete={(id) => void handleDeleteBed(id)}
                        />
                      </div>
                    </li>
                  ))}
                  {/* Phones already have "Beet hinzufügen" in the header; the tile is the wide-screen affordance. */}
                  <li className="hidden sm:flex">
                    <button
                      type="button"
                      onClick={() => setBedDialog({ open: true })}
                      className="flex min-h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 p-4 text-sm font-medium text-gray-600 transition-colors hover:border-garden-500 hover:bg-garden-50 hover:text-garden-800 dark:border-white/15 dark:text-gray-300 dark:hover:border-garden-400 dark:hover:bg-garden-500/10 dark:hover:text-garden-200"
                    >
                      <Plus size={22} aria-hidden="true" />
                      {t("planner.addBed")}
                    </button>
                  </li>
                </ul>
              </section>
            )}

            <CropRotation garden={activeGarden} gridCellSizeCm={gridCellSizeCm} archives={seasonArchives} advanced={advancedFeatures} />

            {archives.length > 0 && (
              <List header={t("season.archives")}>
                {archives.map((a) => (
                  <ListRow
                    key={`${a.gardenId}-${a.season}`}
                    onClick={() => goTo(a.season)}
                    leading={<Archive size={18} aria-hidden="true" className="text-gray-500" />}
                    title={t("season.current", { year: a.season })}
                    meta={[t("season.beds", { count: a.beds.length }), t("season.plants", { count: a.beds.reduce((s, b) => s + bedPlantTotal(b, plantMap, gridCellSizeCm), 0) })]}
                    trailing={<time dateTime={a.archivedAt} className="text-xs font-normal text-gray-500 dark:text-gray-400">{formatDate(a.archivedAt, "short")}</time>}
                  />
                ))}
              </List>
            )}
          </div>
        )}

        {/* A planting dragged in the bed lands where it is dropped: no animation back to its old cell. */}
        <DragOverlay dropAnimation={draggingFromBed ? null : undefined} modifiers={freeBedOpen && !draggingFromBed ? [centreOnPointer] : [snapBlockDrag]}>
          {/* Free beds: the grid preview is the result (dragTap); a second preview at the pointer only disagrees with it. */}
          {draggingFromBed && freeBedOpen ? null : activeDragPlant && dragBlockSize ? (
            <div
              data-drag-preview
              className="flex items-center justify-center rounded-md border-2 border-dashed border-garden-600 bg-garden-100/50 dark:border-garden-300 dark:bg-garden-500/20"
              style={dragBlockSize}
            >
              <PlantIconDisplay plantId={activeDragPlant.id} emoji={activeDragPlant.icon} size={28} />
            </div>
          ) : activeDragPlant ? (
            <div data-drag-preview className="flex size-12 items-center justify-center rounded-lg bg-white shadow-lg ring-2 ring-garden-500 dark:bg-gray-800">
              <PlantIconDisplay plantId={activeDragPlant.id} emoji={activeDragPlant.icon} size={28} />
            </div>
          ) : null}
        </DragOverlay>

        {/* New garden */}
        <Modal
          open={newGardenOpen}
          onClose={() => setNewGardenOpen(false)}
          title={t("planner.newGarden")}
          footer={
            <>
              <Button variant="secondary" onClick={() => setNewGardenOpen(false)}>{t("common.cancel")}</Button>
              <Button onClick={handleCreateGarden} disabled={!gardenName.trim()}>{t("common.save")}</Button>
            </>
          }
        >
          <Input label={t("planner.gardenName")} value={gardenName} onChange={(e) => setGardenName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleCreateGarden()} autoFocus />
        </Modal>

        <BedDialog
          key={bedDialog.open ? bedDialog.bedId ?? "new" : "closed"}
          open={bedDialog.open}
          bed={editingBed}
          gridCellSizeCm={gridCellSizeCm}
          onClose={() => setBedDialog({ open: false })}
          onSave={handleSaveBed}
          onDelete={(bed) => void handleDeleteBed(bed.id)}
        />

        <AutoFillDialog
          open={!!autoFillBed}
          bedName={autoFillBed?.name ?? ""}
          hasPlants={(autoFillBed?.cells.length ?? 0) > 0}
          onClose={() => setAutoFillBedId(null)}
          onApply={handleAutoFill}
        />

        {/* Share fallback when the clipboard is not available */}
        <Modal
          open={!!shareUrl}
          onClose={() => setShareUrl(null)}
          title={t("planner.share")}
          description={t("planner.shareManual")}
          footer={<Button onClick={() => setShareUrl(null)}>{t("common.close")}</Button>}
        >
          <div className="flex items-end gap-2">
            <Input label={t("planner.shareLink")} value={shareUrl ?? ""} readOnly onFocus={(e) => e.currentTarget.select()} wrapperClassName="flex-1" />
            <IconButton icon={Clipboard} label={t("common.copy")} onClick={() => { if (shareUrl) void navigator.clipboard?.writeText(shareUrl).then(() => toast(t("planner.shareCopied"), "success")).catch(() => {}); }} />
          </div>
        </Modal>
      </div>
    </DndContext>
  );
}

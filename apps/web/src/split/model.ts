import { HandBroke, HandStopped, RefusedCut, type HandRequest, handStage, runHand, stopHandCut, type CutDesk as Desk } from './handCut';
/**
 * The model open in the 3D Splitter: the file as it came, how it was sized, and the cuts made in it, as a list of steps. The parts
 * are what those steps give, so a model is kept as its file and its steps, and opening it again makes the cuts again.
 */
import { colourAsk, rememberTidy, usualTidy, type ColourAsk, type TidyColours } from './colourAsk';
import { freeSplitName, mixed, mixedCuts, mixedJoints, sameSplit, swapsBetween, under, type SplitLook, type SplitRecipe, type Fact, type SplitTree, type Swap } from './splitsKept';
import { setHeirs } from './partHeirs';
import { heldFast, keptFor, lockedOf, lockedWords, PartLocked, type Locks } from './lockParts';
import { inOneColour } from './partColour';
import { BODY_TINT, goFor, partTints, planTints, rgbOf } from './apart';
import { goToStep } from './side';
import { poseInFile, type Pose } from './pose';
import type { CameraView } from '@charm-studio/render';
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { cutWays } from './cutWays';
import { newId, type Vec3 } from '@charm-studio/core';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { needsFlexibleTool, printerById, type BambuCatalog } from '@charm-studio/catalog';
import { slotsOf } from '@charm-studio/bambu3mf/load';
import type { FilamentSlot } from '@charm-studio/document';
import type { FigureWay, PieceShape, Stay, UsefulShape } from '@charm-studio/bambu3mf';
import type { OwnValues } from '@charm-studio/printopt';
import { downloadBytes, MODEL_LIMITS, modelFormat, safeFileName } from '@charm-studio/io';
import { ModelLibrary, type Seen } from '@charm-studio/persistence';
import { splitResults } from './splitResults';
import type { PartShape, PartsView } from '@charm-studio/render';
import { figureInWorker } from '../export/client';
import type { SetAsk } from '../export/figureSet';
import { saveMade, type Made } from '../printing/madeFiles';
import { noteOpened, notTheOriginal } from '../printing/savedName';
import type { PiecePlaces } from '../printing/purgePlaces';
import type { SplitMarks } from '../printing/splitMarks';
import { fitOf, type MarksFit } from '../export/partMarks';
import { forgetParts } from '../printing/forgetParts';
import { PEGS } from '../printing/handPlaces';
import { changeOwn, ownOf, splitSubject, useOwnPrint } from '../printing/ownPrint';
import { bringChoices, choicesNow, choicesOf, dropChoices, keepChoices, mixedChoices, onChoices, type PrintChoices } from '../printing/splitPrint';
import { toast } from '../state/app';
import { flushes, outstanding } from '../state/outstanding';
import { handNow, isBare, MOST_COATS, NO_PAINT, spoolId, tidyPaint, type HandNow, type Paint } from './handPaint';
import { taperShape, taperSizes, jointSizes, flatBetween, FLAT_NOW, knownNumbers, leftNumbers, type FlatFirst, deletedOf, touchSizes, type FreeStep, type ShiftStep, type TouchStep, HELD, OWN_SEATS, BARE, ROUND, STAYS, THIN, WAITS, type MayWait, cleanAsk, seamsOf, sizeGuessWords, heightLikely, slantedCuts, withSeams, PLUG_DEEP_MM, PLUG_SHARE, type PlugChoice, DRAWN_CLEANUP, madeOf, madeOtherwise, planTries, splitStep, loopStep, recipeVersion, isMagnet, partedAt, MAGNET_LAYOUT, PEG_LAYOUT, LOOSE_LAYOUT, oneLayout, defaultRecipe, dot, reach, readRecipe, recipeProblem, uncutSteps, hollowOf, jointKey, type ConnectorChoice, type DivideSizes, type LayChoice, type CutStep, type HandChoice, type HollowChoice, type JoinKind, type JointChoice, type PegChoice, type Plane, type Recipe, type DrawnArea, laidAnew, type DomeWay, type ByHandWay, laidFlat, layOpen, type FlatCut, layKept, withOurs, type Props, LEFT_MOST, type LeftPlace, type PartLooks, type StraightStep, outlineSizes, type OutlineStep, isEye, isHand } from './recipe';
import { goOn, hasMagnets, saveNote, withJoints, type JointMagnets, type ShownMagnet } from './magnets';
import type { Spared } from './keptDesk';
import { axisOf, countsOf, type GridCounts, type NaturalJoint, planesOf } from '@charm-studio/mesh';
import { moveCut, type GridPlan } from './gridPlan';
import type { EyeJoint, FoldSizes, Held, JointTest, PartSize, HealMark, HealWhy, ReadyJob, LightenStage, ThroughStage, Magnet, MeshIssueKind, NoPeg, Prints, PartsCheckStage, Peg, PegJoint, PegPlace, PegShape, TaperShape, TriMesh, Smaller } from '@charm-studio/mesh';
import { sizeOf, tooLarge, type Box } from './partSize';
import { heldBack, otherPart, planAt, recipeAt, sizeTries, tallNow } from './newSize';
import { tookOffWords, pegsAfter, sameNames, taperKind, taperSteps, taperWords, type LineAsk } from './taperAll';
import type { CutLine, CutLineFailed } from './toolDesk';
import { fitsHow, useSplitPrinter, useSplitWay, type PlateSize } from './plates';
import { handJoints, type HandJoint } from './seamPlan';
import { restsStill } from './restsOn';
import { movedSeamWords, bentLine, liveLine, seamMoved, splicedLine } from './seamMove';
import { added, inserted, lastRemoved, moved, NO_HISTORY, recorded, redone, removed, same, shut, undone, type DotHistory, type DotLoop } from './dotEdit';
import { SAME_PULL, cleanWords, ownSeats, type Sits, seamWords, joinSeams, cutUnits, holdsItself, lighterStage, lighterWords, skippedWords, type ColourPlan, type ShownColour } from './clean';
export { unitsOf } from './clean';
import { slantedWays, type BuiltIn, type LoosePeg, type PartThen } from './assembly';
import type { JoinView, MadeJoin } from './joinView';
import { testedGap, type FitGaps } from '../state/joinLists';
import { gridAsk, type Tune } from './recipe';
import { BODY, partOfPiece } from './quickPieces';
import type { SheetInput } from './sheet';
import { cutList } from './filamentPins';
import { figureFacts } from './printFacts';
import { filamentsFor } from './sheetFilaments';
import type { HadPart } from './shapeLevels';
import { colourWord } from './figure';
import type { ByColour } from './groupJob';
import { lastId, planToSave, type SavedPlan } from './savedPlan';
import type { CutReport, GridCutData, JointThings, PlanItemData, PlanOp, PlanShown, Seams } from './worker';
import type { Body, CheckColors, DotPlace, InFilaments, ChoiceChange, ChoiceData, Health, Ink, Lay, ModelWorkerApi, PartClean, PartsFault, PartWay, Opened, PartData, PaintedPart, PlaceData, SeamData, RoomStage, ToRoom, ToSave } from './worker';
import { behindOf, noRooms, roomWords, type Rooms, type Seat } from './rooms';
import type { PlanFix, PlanFixed } from './planFixJob';
import { cm2, HARDLY_MM2 } from './layWords';
import { seamLines, withOthers, seamObject, seamOf, type ShellSeam } from './shellSeam';
import { checkStage } from './beforePrint';
import { doneLines, readyDone, readySizes, readyStage, simplified, type NearShells, type ReadyButton } from './readyWords';
import type { Found } from './readyJob';
import { takeOffWords, tooSmallForOurs } from './holdWords';
import type { GoalLaid, Goals, Steady, Tilted } from './holding';
import { braceBetter } from './holdWords';
import { bestDome, domeCost, domeFor, laidCost, listed, type Goal, type GoalCost } from './goals';
import { EDITOR_NAME } from '../state/uiMode';

export interface ModelPart {
  cutCheck?: CutReport;
  key: string;
  shape: PartShape;
  volumeMm3: number;
  min: Vec3;
  max: Vec3;
  /** Where it goes when the parts are fully apart, mm. */
  way: Vec3;
  /** Number in its name and colour. */
  number: number;
  /** Its colour, when it comes from a plan: the one it had there. */
  tint?: string;
  /** Of an object split off with filling and connecting: what that did. */
  clean?: PartClean;
  /** Which way of it is down on the flat back it was given (cleanup 27), also of what was cut from it later: it is laid on that. */
  flatDown?: Vec3;
  /** It has a connector of its own, made when it came out of `from` as `as`; the rest of it still has that when more is cut out of it. */
  sits?: Sits;
  /** The cuts it comes from that left a flat face with nothing on it: the part that was cut, and the way the piece came off. Handed on to all that is cut from it. */
  flats?: readonly FlatCut[];
}
export interface Joined {
  /** Exact loose peg positions, independent of the preview meshes. */
  positions?: Map<string, readonly Peg[]>;
  /** The parts they belong to. */
  now: Shown;
  /** Parts as they look with their holes. */
  shapes: Record<string, PartShape>;
  /** How far those reach, with a pin or a taper that stands out. */
  boxes: Record<string, Box>;
  pegs: { id: string; shape: PartShape; between: [string, string] }[];
  /** Pegs, pins and tapers that are part of `on`, for See through only. */
  inner: { id: string; shape: PartShape; between: [string, string]; on: string }[];
  /** The holes for pegs, pins and tapers, in the part `into`. */
  holes: { shape: PartShape; between: [string, string]; into: string }[];
  /** `peg`: the first of its pegs, as it was made. `smaller`: what was asked for by hand and did not fit. */
  joints: { between: [string, string]; pegs: number; why: NoPeg | null; /** What its connector does to the printing of the two parts. */ prints?: Prints; /** Filament was chosen where a printed peg has room too. */ roomy?: true; /** The smaller part of the two at its real size, and what that asks for. */ size?: PartSize & Held & { key: string }; peg?: { shape: PegShape; widthMm: number; depthMm: number }; smaller?: Smaller; /** Pins or a taper that are part of one of the two, and of a taper its numbers. */ built?: BuiltIn & { shape?: TaperShape }; /** It in the numbers of its sliders. */ made?: MadeJoin; /** An eye that was chosen as something else than it was cut. */ eye?: EyeJoint; /** Where the parts meet, and each of its pegs as it is printed. */ at: Vec3; loose: LoosePeg[] }[];
  /** The joints that magnets were chosen for, and each magnet as it sits in its part, with the pen marks: only shown, never saved. */
  magnets: JointMagnets[];
  discs: ShownMagnet[];
  /** How much of a part is hollow, for parts that should be. 0: no room for it. null: it failed. */
  roomsMm3: Record<string, number | null>;
}
/** How the parts in view would stand on the plate. */
export interface Ways { now: Shown; joined: Joined | null; /** Laid on a flat side first (`LayChoice.flat`). */ flat: FlatFirst | false; /** Parts with a side down of their own (`LayChoice.down`). */ down?: LayChoice['down']; parts: Record<string, PartWay>; /** Parts that are each other's mirror image, such as two eyes. */ twins: [string, string][] }
/** What was worked out to hold a part while it prints, for the ways in view. `problem`: it could not be worked out. */
export interface PartHolds { tilt?: Tilted & { problem?: string }; /** A dome on its edge with a brace. */ brace?: Tilted & { problem?: string }; /** Whether it stands as it is turned, and as it stands when it is left so. */ turned?: Steady & { problem?: string }; stays?: Steady & { problem?: string }; /** How it lies to look best, to be simple and to be strong. `null`: that could not be worked out, `goalProblem` says why. */ goals?: Goals | null; goalProblem?: string }
/** `with`: its mirror image, laid with it. 'lean': the support of a part that leans for a purpose. */
type HoldJob = { key: string; what: 'tilt' | 'brace' | 'turned' | 'stays' | 'goals' | 'lean'; with?: string };
/** `named`: only the name of that part, so that names given to others since stay. */
type PartChoice = { named: string; name: string } | Pick<ModelState, 'hollow'> | Pick<ModelState, 'lay'>;
/**
 * `choices`, of a step back or forth that is no cut but magnets chosen or taken away: what these joints get when it is taken (null: automatic).
 * `pegs`, of a step that changed what is chosen for the joints: all of it on the other side of the step, and on this one. As long as nothing
 * else has changed it, the step gives it back whole, with the pegs laid out as they were (`PegChoice.layout`). `of`: then the parts and cuts as
 * they were in view, so that what was found for them is still known to be theirs. `lay`, of a step that is no cut either: what was chosen to hold
 * the parts while they print, on the other side of it.
 */
interface Shown { partChoice?: PartChoice; protection?: Spared | null; shelf?: Shelf; /** A step to another size, a turn or a stretch before the first cut: how the model stood on its other side. */ sized?: Sized; /** A step to another split of the model, and the name its parts are put by under in the worker. */ split?: Waiting; /** Of a step that only locked or unlocked parts: the locks on its other side. */ locks?: Locks; /** A step to a size that is no longer kept, and how tall that was: Undo says so once, and goes back through the cuts after that. */ gone?: number; parts: ModelPart[]; cuts: CutStep[]; /** The joints the cuts made, for the room behind their seams. */ seats?: Seat[]; /** Parts there were only on the way here within one step: the cuts of a plan. */ then?: PartThen[]; /** Cuts of the same plan that could not be made again and wait: Undo takes them along, and Redo brings them back. */ rest?: CutStep[]; choices?: Record<string, JointChoice | null>; pegs?: { there: PegChoice; here: PegChoice }; /** Likewise for the colours of the parts, when a step of the split changed them too. */ colours?: { there: TidyColours; here: TidyColours }; of?: Shown; lay?: LayHold; footChange?: FootChange; /** Of a step that only changed how the colours are cleaned: the choice on its other side. */ tidy?: TidyColours; /** The check of the model once it was made ready; missing: of the model as it was opened (`openedHealth`). */ health?: Health; /** Which filaments it had before this step, which changed nothing else. */ paint?: Paint }
type LayHold = Partial<LayChoice>;
/**
 * How the model stood before a step that changed its size. `was`: what was in view then; without it the model is measured anew. `brought`: the step
 * was made in the tile Edit, whose design has it, so Undo goes there. `at`: when it was made (`state/oneUndo.ts`).
 */
export interface Sized { tallMm: number; turns: number; pose: Pose | null; size: Vec3; left: LeftPlace[]; places?: ModelState['tidyColours']['places']; lying: Pick<LayChoice, 'down' | 'hand'>; spared: Recipe['kept'] | null; was?: Shown; brought?: boolean; at?: number }

export interface ModelState {
  /** Nothing open, a file being read, or a model to work on. */
  phase: 'none' | 'opening' | 'open';
  /** In view. A model can stay open while a design is in view. */
  inView: boolean;
  id: string | null;
  name: string;
  info: Opened | null;
  tallMm: number;
  /** The height is one somebody chose, or one the file says and that can be right. */
  heightSure: boolean;
  /** Something waits for the height: the line that asks for it is marked. */
  heightAsked: boolean;
  turns: number;
  /** How the 3D Editor turned or stretched it (`Recipe`). `info.size` is with that. */
  pose: Pose | null;
  health: Health | null;
  /** What is being worked on, in words for the screen. */
  busy: string | null;
  /** What it is busy with can be stopped (`stopStep`), and leaves the model as it was. */
  stoppable: boolean;
  /** Saving stopped to ask how these parts are held: `holdAsked`. */
  askHold: { of: object; keys: readonly string[]; text: string } | null;
  problem: string | null;
  /** The last change is not in the browser's store: no room, or the store refused. */
  unsaved: boolean;
  /** The last change is on its way to the list of models. */
  keeping: boolean;
  /** Goes up when a plan was cut: `cutPlanOf` has something new to say. */
  cutPlans: number;
  now: Shown;
  past: Shown[];
  future: Shown[];
  /** Cuts of a kept model that are still to be made again, or could not be. They stay in its recipe. */
  rest: CutStep[];
  names: Record<string, string>;
  hidden: string[];
  selected: string | null;
  /** The cut being set up; null while the model is only looked at. */
  plane: Plane | null;
  drawing: boolean;
  /**
   * A seam being drawn dot by dot on one part (`part`, once the first dot is down): the dots in order, whether the loop is closed,
   * whether grooves of the model draw the line, and the smooth line as worked out for the dots there are now.
   */
  dots: { part: string | null; points: Vec3[]; closed: boolean; groove: boolean; /** Snap to edges: the line goes to the grooves and colour borders near it, and is made tidy when the loop closes. */ snap?: boolean; seam: SeamData | null; plan?: PlanLine } | null;
  /**
   * The edits to `dots` that can be taken back and made again, and the dot chosen to be taken away by key (CX-45a). They belong to the
   * dots whose `points` are `of`: dots put down some other way (as from a plan) start with no steps to take back. Only the screen.
   */
  dotEdit: (DotHistory & { chosen: number | null; of: Vec3[] }) | null;
  places: PlaceData[] | null;
  /** Places that are not to be cut. */
  kept: number[];
  /** Clicks on the model choose an object to split off. */
  choosing: boolean;
  /**
   * `plan`, of a split by colour as the owner reviewed it: colour parts left on the body (`leave`, by their number in `groups`, never 0,
   * which is the body) and colour parts joined as one (`joins`, sets of two or more). Nothing is cut before "Make parts".
   */
  choice: (ChoiceData & { part: string; limit?: number; plan?: ColourPlan }) | null;
  /** A flat base being set up for the selected part: heights in the model, mm. */
  base: { at: number; upTo: number } | null;
  /** A part being made whole: `places` are where something was cut off it, `kept` those that stay. `floors`: the part stands on them. */
  mend: { floors: number[] } | null;
  /** Spots being chosen to be made smooth: a click adds one. They are the `places`. */
  spots: { triangle: number; radiusMm: number }[] | null;
  /** While choosing spots: a loop is drawn around the place instead (`drawing around`), and the place it went around (`area`, the one place). */
  /** `finding`: a loop was drawn and what it goes around is still being worked out. */
  /** `fresh`: the place is rebuilt, not only smoothed. */
  around: { area: DrawnArea | null; finding?: boolean; fresh?: boolean; /** So many folds end in the place. */ foldsIn?: number } | null;
  /** The model before a place was rebuilt, while it is asked whether that stays: it is the one that is saved (`rebuilt.ts`). */
  staged: ModelState['now'] | null;
  /** What was protected before it: until the rebuilt place stays, that is saved with it. */
  stagedSpared: ModelState['spared'];
  /** What is protected, to be saved with the design (`Recipe.kept`). */
  spared: Recipe['kept'] | null;
  /** Places whose colour is right as it is (`touch.ts`): saved with the design. */
  leftAlone: LeftPlace[];
  /** A kept list of parts that cannot be shown: stored again as it was, until there is another. */
  planAside: NonNullable<Recipe['planAside']> | null;
  /** While a line is drawn across the selected part to divide it in two (CX-36): the connector the smaller piece gets. */
  dividing: { kind: JoinKind; /** The last line drawn did not cross the part. */ missed?: boolean; /** No line: a grid of so many pieces (`gridCut`), as many as the printer needs while `fits`. */ grid?: GridPlan } | null;
  /** Where the check found one kind of fault, shown on the model: they are the `places`. `parts`: the findings of `tried`. */
  marking: MeshIssueKind | 'edges' | ReadyButton | 'parts' | null;
  /** What the check before printing found (CX-49), for the parts as they were then: see `triedNow`. */
  tried: Tried | null;
  /** Rough places of the model as it was opened, worst first; null while they are looked for. */
  rough: { places: PlaceData[]; triangles: number[][]; roughMm: number[]; failed?: boolean } | null;
  /** How far around the next click, mm. */
  spotMm: number;
  /** Smoothing stops at folds and where colours meet. */
  spotStops: boolean;
  /** A tool that works on the model by hand has steps of its own to undo and redo; null: none does. */
  handSteps: { back: boolean; forth: boolean } | null;
  /** Pegs that join the parts again, as the user wants them. */
  pegs: PegChoice;
  /** Parts to be hollow inside, as the user wants them: see `hollowOf`. */
  hollow: Record<string, HollowChoice>;
  /** Which filaments its colours and parts have (`handPaint.ts`). */
  paint: Paint;
  /** The pegs and rooms of the parts in view, once they are worked out. */
  joined: Joined | null;
  /** Parts that are finished, with what they keep (`lockParts.ts`). `lockAsk`: what was just refused for the sake of them, as long as `problem` says so. */
  locks: Locks;
  /** Other splits of this model, kept to compare: `keepSplit`. */
  splits: KeptSplit[];
  lockAsk: { keys: readonly string[]; text: string } | null;
  /** Whether the colours of the parts are made clean, and which are to be of one colour. */
  tidyColours: TidyColours;
  lay: LayChoice;
  ways: Ways | null;
  wayProblem: string | null;
  /** What holds the parts while they print, as far as it is worked out: see `holdsNow`. `holding`: the parts it is being worked out for. */
  holds: { ways: Ways; parts: Record<string, PartHolds> } | null;
  /** What each purpose costs is asked for: the Print page is open. */
  comparing: boolean;
  /** It was opened with supports of ours that nobody may have chosen (`stillOurs`). */
  cameWithOurs: boolean;
  holding: readonly string[];
  /** The automatic split is at work. It can be stopped between two cuts. */
  splitting: 'on' | 'stopping' | null;
  /** The parts are shown on the plate, as they would be printed. */
  onPlate: boolean;
  /** Where parts were one before, for the lines between them. */
  links: { between: [string, string]; at: Vec3 }[];
  pegProblem: string | null;
  /** The joint whose pegs are being chosen by hand, by `jointKey`. */
  pegPick: string | null;
  /** The chosen joint, or a planned cut whose connector is being chosen, drawn through the faded model (`joinView.ts`). */
  joinShown: JoinView | null;
  /** What is being worked out about the choice, in words for the screen. Clicks and buttons stay free. */
  finding: string | null;
  apart: number;
  byPart: boolean;
  /** See through (CX-44): the model faded, the planned cuts and connectors drawn over it. Only the view. */
  seeInside: boolean;
  /** The parts that Split it for me would cut, to be looked at and changed first. Nothing is cut until it is confirmed. */
  plan: PlanState | null;
  /** The quick preview: the parts of the plan as pieces, to look at only (`quick.ts`). It stays while the plan is cut. */
  quick: Quick | null;
  /** While a plan is cut: the parts that are ready, by the `id` they have in the plan, and how many there will be. */
  /** `shown`: what is cut, so that nothing else is shown meanwhile. */
  cutSoFar: { ready: Record<string, string[]>; of: number; shown: PlanMark | null } | null;
}
export interface QuickPiece { id: string; shape: PartShape; volumeMm3: number; min: Vec3; max: Vec3; way: Vec3 }
/** `masks`: the areas of the plan that the pieces were made of. `colours`: shown each in the colour of its part; the user's own Colour by part stays as it is. `apart`: where the slider was before. */
export interface Quick { part: string; pieces: QuickPiece[]; masks: string[]; colours: boolean; apart?: { before: number; now: number }; /** The parts in the order of the plan, for their colours. */ order: string[] }
/** Nothing of a preview leaves the app: its edges and pegs are not the real ones. */
export const PREVIEW_ONLY = 'This is only a quick preview. Press “Cut it” first, then the parts can be saved and printed.';
/** `shown`: the finding that was turned to. */
/** `colors`: pieces of another color were looked for, in the colors that `paint` and `tidy` give. */
export interface Tried { cutOnly?: boolean; now: Shown; joined: Joined | null; faults: PartsFault[]; shown: number | null; colors: boolean; paint: Paint; tidy: TidyColours }
/** The dots are those of a cut of the plan, put there to change it (CX-45b): the plan, which waits, and the dots as they were put. */
/** `index` -1: a part of its own is being drawn. `edge`: which edge of an area, the longest first, and `edges` how many it has. */
/** `drag`: the seam of a finished joint is dragged, which is cut again on letting go (`seamDrag.ts`). */
export interface PlanLine { edge?: number; edges?: number; drag?: true; state: PlanState; index: number; now: Shown; start: { points: Vec3[]; groove: boolean } }
export interface PlanItem extends PlanItemData {
  on: boolean; connector: ConnectorChoice | 'seat' | 'pin' | 'taper' | 'filament' | 'dowel';
  /** The numbers of its connector that were chosen. */
  tune?: Tune;
  /** The gap among them was chosen for this part, and is not that of a fit test for the whole plan. Kept from 2026-12-29 on; before that it is told by the number. */
  ownGap?: true;
  /** It ends at a line drawn by hand, which is shown as even as the cut makes it. */
  lined?: true;
  /** Its line was changed by hand: the dots it goes through now. */
  drawn?: { points: Vec3[]; groove: boolean };
  /** Of a shell that can have its seam in two places: which. Missing: in the groove. */
  shellSeam?: ShellSeam;
  /** Its flat back leans, for a smoother face: only when asked for. */
  slant?: boolean;
  /** The name the plan gave it, and whether it was split off by hand: more or fewer parts leave alone what a person changed (`byHand`). */
  given?: string;
  mine?: true;
  /** Tells it from the others, however the list changes. */
  id: string;
  /** It stays exactly as it is, also when the rest is planned again. */
  locked?: true;
  /** Its area was changed by hand; `own`: it was made by hand. */
  fixed?: true;
  own?: true;
  /** Made of other parts by hand: those as they were, the order of the list then, the parts beside it whose hidden skin changed with it, and the rings that lost what they went round. */
  group?: { was: PlanItem[]; order: string[]; beside: { id: string; was: string; now: string }[]; rings: string[] };
  /** Its seam was dragged on the finished parts: it is cut along that line, or not at all. */
  dragged?: true;
  /** It was a straight cut before its seam was dragged: it stays one, but near the moved stretch. `at`: its places, all when null; missing: where its plane goes through it. */
  bent?: { plane: Plane; at?: StraightStep['at']; line?: Vec3[] };
  /** It was cut by hand, or in a file that was closed since: made again like that step (`handPlan`). */
  hand?: HandCut;
}
/** Of the two parts at the seam, what came off first: where their middles are, what they are called, and how they look. */
export interface HandCut { step: CutStep; mids: [Vec3, Vec3]; names: [string | undefined, string | undefined]; looks: [Pick<ModelPart, 'number' | 'tint'>, Pick<ModelPart, 'number' | 'tint'>] }
interface RowSkin { id: string; object: string }
export interface PlanState {
  part: string;
  items: PlanItem[];
  shown: PlanShown;
  /** The same with the part lit up whose row is pointed at. */
  lit?: PlanShown;
  /** Which part that is, when the quick preview shows it. */
  litAt?: number;
  /** The parts chosen to be grouped or divided, by their `id` (`BODY` for the body), and those lit up on the model. */
  chosen?: string[];
  chosenLit?: { of: string; items: PlanItem[]; shown: PlanShown };
  /** What lies between the chosen parts (`of`), which do not touch: offered to go along when they are made one. */
  between?: { of: string; items: PlanItem[]; take: string[] };
  /** Each click adds a part. */
  several?: true;
  /** The next line drawn divides the chosen part. */
  line?: 'drawn' | 'straight';
  /** It was opened again with its model. */
  reopened?: true;
  /** A part of the plan being changed by clicks. */
  edit: { index: number; ops: PlanOp[]; steps: number; objects: string[] } | null;
  /** Some part is too big for the printer: straight cuts are made after these. */
  straight: boolean;
  /** Made smooth before planning: how many rough places. */
  smoothed: number;
  /** How far that moved the surface at most, mm. */
  smoothedMm?: number;
  /** So many rough places kept their skin, as smoothing would have changed the shape there. */
  stayed?: number;
  /** The model as that left it: taken back when the plan is dropped and nothing else changed. */
  after: Shown | null;
  /** The gaps of a fit test (W-70b) that were asked for its connectors; missing: the usual one. */
  gaps?: FitGaps;
  /** Those of a test for another printer or nozzle, no longer asked for: a part that still has them was not changed by hand. */
  hadGaps?: FitGaps;
  /** At most so many parts in all. */
  most: number;
  plate: PlateSize;
  /** The plugs behind eyes and mouths, as chosen by hand; missing: as the app chooses. */
  plug?: PlugChoice;
  /** Of a plan by shape and colour: how few and how many parts there can be, worked out with so many of them not ticked. */
  levels?: { least: number; most: number; off: number };
  /** By shape and colour, also when it was opened again and `levels` is not worked out: all of the list is cut, however many there are. */
  byShape?: true;
  /** Every colour its own part was asked for. */
  every?: true;
  /** The number of parts asked for last, while its list is worked out: until that is there nothing is cut. */
  asked?: number;
  /**
   * One part split further: the list before (`was`: which of it, missing for the body), the parts made of it with their skin, and which row took
   * the place of one that came out a little differently beside them (`now`, by the `id` before).
   */
  unsplit?: { was?: string; before: PlanItem[]; made: RowSkin[]; now: Record<string, RowSkin>; levels?: PlanState['levels'] };
  /** The part that is looked at while going over them, by its `id`: the others are faint. */
  /** Of a model that is cut already (`reopenPlan`). */
  cut?: boolean | undefined;
  walk?: string;
  /** The parts as they were before each correction, and those taken back. */
  back?: PlanItem[][];
  forth?: PlanItem[][];
}

/** Nothing is being set up: no straight cut and no object. */
const IDLE = { plan: null, plane: null, places: null, kept: [], drawing: false, dots: null, dotEdit: null, choosing: false, choice: null, base: null, mend: null, spots: null, around: null, dividing: null, joinShown: null, marking: null, onPlate: false, finding: null, problem: null } satisfies Partial<ModelState>;
const NOTHING: ModelState = {
  ...IDLE,
  phase: 'none', inView: false, id: null, name: '', info: null, tallMm: 0, heightSure: true, heightAsked: false, turns: 0, pose: null, health: null, rough: null, busy: null, stoppable: false, askHold: null, unsaved: false, keeping: false, cutPlans: 0, now: { parts: [], cuts: [] }, past: [], future: [], rest: [],
  names: {}, hidden: [], selected: null, apart: 0, byPart: false, seeInside: false, pegs: { on: false, gapMm: splitterDefaults.pegs.gapMm, layout: PEG_LAYOUT }, hollow: {}, paint: NO_PAINT, joined: null, locks: {}, splits: [], lockAsk: null, tidyColours: { on: false, one: [] }, leftAlone: [], planAside: null, lay: { on: false, stay: [] }, ways: null, wayProblem: null, holds: null, comparing: false, cameWithOurs: false, holding: [], splitting: null, links: [], pegProblem: null, pegPick: null, spotMm: splitterDefaults.spot.radiusMm, spotStops: true, handSteps: null, tried: null, staged: null, stagedSpared: null, spared: null, quick: null, cutSoFar: null,
};
export const useModel = create<ModelState>(() => NOTHING);
export const modelLibrary = new ModelLibrary(undefined, splitResults);
/** Grows with every change in the library, so that a list of it can be read again. */
export const useLibraryVersion = create<{ version: number }>(() => ({ version: 0 }));
export const listChanged = (): void => useLibraryVersion.setState((s) => ({ version: s.version + 1 }));
const get = useModel.getState, set = useModel.setState;

/** The model is what the user sees and what keys and undo are for. */
export const modelInView = (s: ModelState = get()): boolean => s.inView && s.phase !== 'none';

/* ------------------------------------------------------------------ the worker */

/** One worker for one model. `lost` fails when the worker breaks or the model is closed, so that nothing waits for an answer that never comes. */
let desk: Desk | null = null;
/** Which model the app is busy with: an answer for another one is dropped. */
let session = 0, lastSession = 0, opening = 0;
/** The model that was open when another file was chosen. It comes back when that file cannot be opened. */
let before: { desk: Desk; session: number; state: ModelState; source: string; opening: number; resizeFile: typeof resizeFile; good: Good | null } | null = null;

/** The model's worker is gone: closed, or stopped by the browser. */
class Lost extends Error {}
function newDesk(name: 'model' | 'hand-cut' = 'model'): Desk {
  const worker = name === 'model' ? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'model' })
    : new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'hand-cut' });
  let fails!: (e: Error) => void;
  const lost = new Promise<never>((_, reject) => { fails = reject; });
  lost.catch(() => undefined);
  const end = (why: Error = new Lost('This model was closed.')): void => {
    worker.terminate();
    fails(why);
  };
  // A worker the browser stopped, or an answer it could not hand on: either way the model ends in words, not in waiting (CX-35g).
  worker.onerror = () => end(new Lost('This model stopped, perhaps because it needs more memory than this browser gives. Close it and open it again.'));
  worker.onmessageerror = () => end(new Lost('This model stopped: an answer of it could not be read. Close it and open it again.'));
  return { api: Comlink.wrap<ModelWorkerApi>(worker), lost, end };
}
/** For tests only: a worker given as it is, in place of one started for a file, so that what the app does with its answers can be tested. */
export function workerForTest(api: Partial<ModelWorkerApi>): void {
  desk = { api: api as unknown as Comlink.Remote<ModelWorkerApi>, lost: new Promise<never>(() => undefined), end: () => undefined };
  opening = session = ++lastSession;
  set({ keeping: false }); // what is still being kept is of the model before
}
export const ask = <T>(job: (api: Comlink.Remote<ModelWorkerApi>) => Promise<T>): Promise<T> => (desk ? Promise.race([job(desk.api), desk.lost]) : Promise.reject(new Error('This model was closed.')));

const OUT_OF_MEMORY = /memory|allocation|unreachable|aborted\(/i;
/** The worker refused a step as too large for the browser, or its library is full (`roomFor`): said as it is, and nothing else is tried. */
const TOO_LARGE = /too large to (split|divide|enhance|make lighter)|used all the memory the browser gives/i;

/**
 * A step is being made or looked for: noted for this tab until it ends. When the page is closed meanwhile (by the browser, out of memory,
 * or by a reload), the note is still there when the page is opened again, and that is said (CX-35g). `busyWith` counts the steps that
 * run, so that the note stays until the last one ends.
 */
const WORKING = 'charm-studio:splitter-working';
let busyWith = 0;
function working(name: string | null): void {
  busyWith = Math.max(0, busyWith + (name === null ? -1 : 1));
  try {
    if (name !== null) sessionStorage.setItem(WORKING, name);
    else if (!busyWith) sessionStorage.removeItem(WORKING);
  } catch { /* no storage: nothing to say later */ }
}
/** Read once as the page starts, before any step can note itself: what was being worked on when the page closed, if anything. */
const closedOn = ((): string | null => {
  try {
    const name = sessionStorage.getItem(WORKING);
    sessionStorage.removeItem(WORKING);
    return name;
  } catch {
    return null;
  }
})();
let closedSaid = false;
/** What to say, once, when the page was closed or reloaded while a step of the Splitter was being made; else null. */
export function closedWhileWorking(): string | null {
  if (closedOn === null || closedSaid) return null;
  closedSaid = true;
  return `The page was closed or reloaded while the app was working on “${closedOn}”. If the browser ran out of memory, try cutting it straight into smaller parts first, or use a simpler copy of the model with less detail. Everything before that step is kept.`;
}
/** The cutting library trapped (out of memory, or a fault of its own) or the worker is gone: nothing more can be done with it. */
// The same as isFatal in packages/mesh/src/engine.ts (not loaded here: it brings the library with it).
const BROKEN = /unreachable|aborted\(|memory access out of bounds|table index is out of bounds|allocation failed|out of memory/i;
/** Fits on the plate lying on some side. */
const fatal = (e: unknown): boolean => e instanceof Lost || (e instanceof Error && BROKEN.test(e.message));
/** Nothing more can be done after this one. */
/** Stop was pressed while a plan is cut: asked after every step that was waited for. */
class StopNow extends Error {}
const stops = (e: unknown): boolean => e instanceof StopNow || fatal(e) || (e instanceof Error && OUT_OF_MEMORY.test(e.message));
const words = (e: unknown): string => (e instanceof Error ? (!(e instanceof HandBroke) && !TOO_LARGE.test(e.message) && OUT_OF_MEMORY.test(e.message) ? 'This model needs more memory than this browser gives.' : e.message) : String(e));
/** For what is chosen beside this file (`magnetActions.ts`): asks the model's worker, and says what went wrong. */
export const askModel = ask, failWith = (e: unknown): void => fail(e);
function fail(e: unknown): void {
  if (e instanceof HandStopped) return set({ busy: null });
  if (e instanceof PartLocked) set({ lockAsk: { keys: e.keys, text: e.message } });
  // After that the cutting library cannot be used again.
  if (fatal(e) && !(e instanceof Lost)) desk?.end(new Lost(`${words(e)} Close it and open it again.`));
  set({ busy: null, problem: words(e) });
}

/* ------------------------------------------------------------------ open and close */

export async function openModelFile(file: File): Promise<void> {
  if (!modelFormat(file.name)) return toast('Choose a GLB, OBJ or STL file.', 'warning');
  if (file.size > MODEL_LIMITS.bytes) return toast(`This file is ${Math.round(file.size / 1e6)} MB. Files up to ${MODEL_LIMITS.bytes / 1e6} MB can be opened.`, 'warning');
  await load(file.name, file.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Model', () => file.arrayBuffer(), null, null);
}

export type KeptModel = NonNullable<Awaited<ReturnType<ModelLibrary['open']>>>;
/** A model of the list as it is stored now. */
export async function readKeptModel(id: string): Promise<KeptModel | null> {
  await Promise.all([adding, saving]); // what was just done to it has to be there
  return modelLibrary.open(id);
}
export async function openKeptModel(id: string): Promise<void> {
  let kept: KeptModel | null;
  try {
    kept = await readKeptModel(id);
  } catch (e) {
    return toast(`This model could not be read: ${words(e)}`, 'error');
  }
  if (!kept) return toast('This model is no longer on this computer.', 'warning');
  await openAsRead(id, kept);
}
/** Opens just what was read: another window may have kept something else since, and then what is done here becomes a copy. */
export async function openAsRead(id: string, kept: KeptModel): Promise<void> {
  const { data } = kept, recipe = readRecipe(kept.recipe);
  const problem = recipe ? null : recipeProblem(kept.recipe);
  if (!recipe) toast(`The cuts of this model cannot be read, ${problem ? `because they do not fit together. ${problem}` : 'perhaps because a newer version made them.'} It opens without them as a new copy; the one in your list stays as it is.`, 'warning', 10_000);
  const left = recipe ? leftNumbers(kept.recipe) : 0;
  if (left) toast(`${left === 1 ? 'One connector was' : `${left} connectors were`} kept with settings of another kind. Those were left out; everything else is as you left it.`, 'warning', 8000);
  await load(kept.fileName, kept.card.name, () => Promise.resolve(data), recipe && id, recipe, kept.rev, kept.source);
}

/** The height of the model, ready to be typed. */
function goToHeight(): void {
  goToStep('ready');
  requestAnimationFrame(() => {
    const field = (): HTMLInputElement | null => document.querySelector('[data-testid="model-height"]');
    if (!field()) document.querySelector<HTMLElement>('[data-testid="section-model-size"]')?.click();
    requestAnimationFrame(() => { field()?.focus(); field()?.select(); });
  });
}
/** The file being written to the browser's store, with all that follows from it. */
let adding: Promise<void> = Promise.resolve();
/** Where each opening of a model is kept, and which steps it has seen there last. */
const places = new Map<number, Seen & { id: string }>();
/** Which file the open model was made from: the same for every model of that file, also after a reload. */
let source = '';
/** An opening that ended: forgotten once all of it is kept, unless it came back. */
const retire = (ended: number): void => void Promise.all([adding, saving]).then(() => { if (ended !== session && ended !== before?.session) { places.delete(ended); stored.delete(ended); } });
/** The steps of each opening as they were last stored, or as its file was opened: that is still on the computer. */
const stored = new Map<number, Recipe>();
/** What a model was when it was closed before its file was written. */
let closedEarly: { session: number; recipe: Recipe; about: string } | null = null;
/**
 * While the size is being changed, the plan of cut parts is gone over or some of them are cut again: what is stored, as it was before. It stays that until
 * all is done, also when the model is closed. It is of one model (`session`, and its `id` once it has one) and goes with it: `goodOf` gives it for no other.
 */
interface Good { session: number; id: string | null; recipe: Recipe; about: string }
let lastGood: Good | null = null;
const goodOf = (of: number): Good | null => (lastGood?.session === of ? lastGood : null);

/** The last cuts that were made again belong to one plan: they are one step again. Only once all that can be made are there, as until then they number their parts as they did when they were cut. */
function together(cuts: readonly CutStep[]): void {
  const more = cuts.length - 1 - cuts.map((c) => !c.withLast).lastIndexOf(true);
  if (more > 0) set(({ past, now }) => ({ past: past.slice(0, -more), now: { ...now, then: waysOf(past.slice(-more)) } }));
}
async function load(fileName: string, name: string, read: () => Promise<ArrayBuffer>, id: string | null, known: Recipe | null | ((info: Opened) => Recipe), rev = 0, from: string = newId()): Promise<void> {
  const note = setTimeout(() => toast('One moment: the model before is still being kept in the browser.'), 400);
  await adding;
  clearTimeout(note);
  // What was done last may still turn out not to be kept: known before anything takes its place.
  if (!get().busy) {
    if (get().phase === 'open') keepPlan();
    await beenKept();
  }
  const open = get();
  if (open.phase === 'open') {
    if (open.busy) return toast(`Wait until “${open.name}” is ready, or close it first.`, 'warning');
    if (!mayLose()) return;
    before = { desk: desk!, session, state: open, source, opening, resizeFile, good: goodOf(session) };
  } else {
    desk?.end(); // another file that was still being opened
    retire(session);
  }
  lastGood = null;
  resizeFile = id ? null : { fileName, read };
  noteOpened(fileName);
  clearTimeout(looking);
  ready = null;
  const me = (session = ++lastSession), mine = (): boolean => me === session;
  desk = newDesk();
  source = from;
  opening = me;
  if (id) places.set(me, { id, rev });
  set({ ...NOTHING, phase: 'opening', inView: true, name, id, busy: 'Opening the model…' });
  try {
    const data = await read();
    const info = await ask((a) => a.open(fileName, data));
    if (!mine()) return;
    const recipe = typeof known === 'function' ? known(info) : known, r = recipe ?? defaultRecipe(info);
    if (r.pose) info.size = await ask((a) => a.sizeWith(r.pose!));
    if (!mine()) return;
    for (const key of r.tiltFeet ?? []) changeOwn(splitSubject(id), key, 'tilt_foot', '1');
    set({ info, pose: r.pose ?? null, names: r.names, rest: r.cuts, ...(r.pegs && { pegs: { layout: 1, ...r.pegs } }), hollow: r.hollow ?? {}, paint: r.paint ?? NO_PAINT, locks: r.locks ?? {}, splits: r.splits ?? [], leftAlone: r.left ?? [], planAside: r.planAside ?? null, tidyColours: r.clean ?? (r.cuts.length ? { on: false, one: [] } : usualTidy()), ...(r.lay && { lay: r.lay, cameWithOurs: r.lay.props === true || (r.lay.props !== 'steady' && r.lay.props !== 'large' && Object.values(r.lay.tilt ?? {}).some(Boolean)) }), spared: r.kept ?? null });
    // A model kept with cuts, or with a height other than the first guess, has the height somebody wanted.
    const heightSure = heightLikely(info) || (!!recipe && (r.cuts.length > 0 || r.tallMm !== defaultRecipe(info).tallMm));
    // From here on nothing is asked of what is protected until it is put back (`setSpared`).
    remaking = me;
    if (!(await settle(r.tallMm, r.turns))) return;
    set({ heightSure });
    if (!(await sparedAgain(0))) return;
    // A first size that is a guess is said aloud; a model kept before has the size it was given.
    const guess = recipe ? null : sizeGuessWords(info, (mm) => `${+mm.toFixed(1)} mm`);
    if (guess) toast(guess, 'info', 12000, { label: 'Change size', run: goToHeight });
    if (info.leftOut) toast(info.leftOut.join(' '), 'warning', 12000);
    if (info.pictureMissing) toast('The colors of this model are in a picture that could not be read, so some of it shows without color. Its shape is complete.', 'warning', 8000);
    if (info.coloursElsewhere) toast('The colors of this model are in another file beside it (MTL), so it shows without them. Its shape is complete. A GLB file has its colors inside.', 'warning', 8000);
    if (!id) adding = add(fileName, data, name, me, from);
    held = null;
    checkedBefore = r.checked === 1;
    // Steps that came along with a file are in no store until it is added.
    if (id || !(r.cuts.length || r.pose)) stored.set(me, recipeNow());
    // A recipe from before is kept once all of it is made again, with what each step made: so it is judged by that from then on.
    let keepAfter = !!id && r.cuts.length > 0 && (!checkedBefore || r.cuts.some((c) => !c.made && !('drop' in c)));
    if (r.plan) planWaits = { session: me, plan: r.plan };
    else if (r.planAside) toast(`The list of parts kept with this model ${r.planAside.steps ? 'cannot be read here, perhaps because a newer version made it' : 'does not fit its cuts any more'}, so it is not shown. It stays stored with the model until you make a new one.`, 'warning', 10_000);
    const too = r.plan ? ' The list of parts that was not cut yet waits with them.' : '';
    for (const [i, step] of r.cuts.entries()) {
      set({ busy: `Making cut ${i + 1} of ${r.cuts.length} again…` });
      let made = false, refused: string | null = null;
      try {
        made = !(await make(step, 0));
      } catch (e) {
        // The cutting library itself failed (out of memory) or its worker is gone: the model is closed, so nothing can change what is
        // stored, and all its steps stay stored as they were for the next time it is opened.
        if (fatal(e)) {
          if (!mine()) return;
          remaking = 0;
          toast(`${words(e)} The model was closed; its cuts stay stored. Open it again, perhaps after closing other tabs.`, 'error', 10000);
          return giveUp();
        }
        console.warn('A kept cut could not be made again:', e);
        // Refused as too large for the browser: that is said, with the steps before it made and all of them kept.
        if (e instanceof Error && TOO_LARGE.test(e.message)) refused = e.message;
      }
      if (!mine()) return;
      if (!made) {
        remaking = 0;
        if (step.withLast) together(r.cuts.slice(0, i));
        set({ busy: null, problem: refused ? `Cut ${i + 1} of ${r.cuts.length} was not made again: ${refused} The cuts before it are here; it and the ones after it stay stored with the model until you cut, undo or change its size.${too}` : `Cut ${i + 1} of ${r.cuts.length} could not be made again, so it and the ones after it are missing here. They stay stored with the model until you cut, undo or change its size.${too}` });
        placeSoon();
        return layLater();
      }
      if (cameOutOtherwise && i + 1 < r.cuts.length) {
        // The steps after it were made for the parts as they were: on other parts they would cut something else, or nothing.
        // While they wait, what is stored keeps this step as it was kept (`recipeNow`), so that it is held back the next time too.
        remaking = 0;
        together(r.cuts.slice(0, i + 1));
        const after = r.cuts.length - i - 1;
        held = { session: me, at: i, made: step.made };
        set({ busy: null, rest: r.cuts.slice(i + 1), problem: `Cut ${i + 1} of ${r.cuts.length} came out differently in this version. ${after === 1 ? 'The 1 cut after it is kept for now; making a new cut removes it.' : `The ${after} cuts after it are kept for now; making a new cut removes them.`}${too}` });
        placeSoon();
        return layLater();
      }
      if (cameOutOtherwise) {
        // Nothing comes after it: it is kept as it is now, and that is said once.
        keepAfter = !!id;
        toast('The last cut came out a little differently in this version than when it was made. Have a look at its parts.', 'warning', 10000);
      }
      if (!r.cuts[i + 1]?.withLast) together(r.cuts.slice(0, i + 1));
      if (!(await sparedAgain(i + 1))) return;
      set({ rest: r.cuts.slice(i + 1), ...(i + 1 === r.cuts.length ? { busy: null } : {}) });
    }
    remaking = 0;
    if (r.plan) await planBack(r.plan);
    if (!mine()) return;
    if (keepAfter) keep();
    placeSoon();
    layLater();
  } catch (e) {
    if (!mine()) return;
    if (get().phase === 'opening') {
      giveUp();
      toast(words(e), 'error', 8000);
    } else if (fatal(e)) {
      // Broken while the model was being made ready (its check, its kept cuts): closed, so nothing can change what is stored.
      remaking = 0;
      toast(`${words(e)} The model was closed; its cuts stay stored. Open it again, perhaps after closing other tabs.`, 'error', 10000);
      giveUp();
    } else {
      remaking = 0;
      fail(e);
    }
  }
}

async function add(fileName: string, data: ArrayBuffer, name: string, me: number, from: string): Promise<void> {
  try {
    const recipe = goodOf(me)?.recipe ?? recipeNow(), made = await modelLibrary.add(fileName, data, name, recipe, from);
    places.set(me, { id: made, rev: 0 });
    if (me === session) {
      stored.set(me, recipe);
      resizeFile = null;
      set({ id: made });
      // With its picture, and anything done while the file was being written; but nothing that is half done.
      const good = goodOf(me);
      if (good) await modelLibrary.keep(made, good.recipe, { about: good.about }, places.get(me));
      else keep();
    } else if (closedEarly?.session === me) {
      await modelLibrary.keep(made, closedEarly.recipe, { about: closedEarly.about });
      closedEarly = null;
    }
    listChanged();
  } catch {
    if (me === session) set({ unsaved: true });
    toast(me === session ? 'There is no room to keep this model in the browser. It stays open until you close this page.' : `There was no room to keep “${name}” in the browser.`, 'warning', 8000);
  }
}

/** Protects again what was saved so, once the model is made as far as it was then. False when another model took over. */
async function sparedAgain(cuts: number): Promise<boolean> {
  const { spared, now } = get(), me = session, key = now.parts[0]?.key;
  if (spared?.cuts !== cuts || !key) return true;
  const { cuts: _, ...places } = spared, fits = now.parts.length === 1 && (await ask((a) => a.keptPut(key, places)));
  if (me !== session) return false;
  // New, so that the page looks at it (`kept.ts`).
  set({ spared: fits ? { ...spared } : null });
  if (!fits) {
    toast('The places that were protected could not be found again on this model, so nothing is protected now.', 'warning', 8000);
  }
  return true;
}
/** What is protected on the model as it is now (`kept.ts`): saved with the design. */
export function setSpared(places: Spared | null): void {
  // While kept steps are made again, what was saved waits for the step it belongs to.
  if (remaking === session) return;
  const { spared: was, now, busy } = get(), spared = places && { cuts: now.cuts.length, ...places };
  if (JSON.stringify(was) === JSON.stringify(spared)) return;
  set({ spared });
  // While something is being made, that saves it with the rest.
  if (!busy) keep();
}
/** Clear and its history use the worker's current triangles, even if the view has not refreshed yet. */
export async function changeProtection(to: Spared | null, from?: 'past' | 'future'): Promise<void> {
  const { now, busy } = get(), key = now.parts[0]?.key, me = session;
  if (busy || !key || now.parts.length !== 1 || correcting()) return;
  const current = (): boolean => session === me && get().now === now;
  set({ busy: 'Updating protected places...' });
  try {
    const held = await ask((a) => a.keptOn(key));
    if (!current() || (!from && !held)) return;
    if (to) {
      if (!await ask((a) => a.keptPut(key, to))) throw new Error('The protected places could not be restored.');
    } else await ask((a) => a.keptClear());
    if (!current()) return;
    const past = [...get().past], future = from ? [...get().future] : [];
    if (from) (from === 'past' ? past : future).pop();
    else dropFuture();
    (from === 'past' ? future : past).push({ ...now, protection: held && placesOf(held) });
    set({ past, future, spared: to && { cuts: now.cuts.length, ...to }, problem: null });
    keep();
  } catch (e) {
    if (current()) set({ problem: words(e) });
  } finally {
    if (current()) set({ busy: null });
  }
}
/** This place is right as it is: it is not named again, also when the model is opened another time. */
export function leaveAlone(place: LeftPlace): void {
  set((s) => ({ leftAlone: [...s.leftAlone, place].slice(-LEFT_MOST) }));
  if (!get().busy) keep();
}
const protectOf = (kept: (Spared & { id: number }) | null): { protect?: Spared } => (kept ? { protect: placesOf(kept) } : {});
/** Without its number. */
export const placesOf = ({ id: _, ...places }: Spared & { id: number }): Spared => places;
/** Puts the model at its size. False when another model took over. */
async function settle(tallMm: number, turns: number, steps: (now: Shown) => Partial<Pick<ModelState, 'now' | 'past' | 'future' | 'splits' | 'spared'>> = () => ({ past: [], future: [] })): Promise<boolean> {
  const info = get().info!, { pose } = get(), me = session, high = info.size[turns % 2 ? 1 : 2]!;
  if (!(high > 0)) throw new Error('This model is flat. Only models with a height can be split.');
  // From here on the model in view changes: a failure after this leaves it half changed.
  settling = true;
  ready = null;
  asked++;
  set({ ...IDLE, busy: get().phase === 'open' ? 'Changing the size…' : 'Opening the model…', health: null });
  const d = await ask((a) => (pose ? a.settle(tallMm / high, turns, pose) : a.settle(tallMm / high, turns)));
  if (me !== session) return false;
  // From here on this is the model; the one before it is let go.
  before?.desk.end();
  const ended = before?.session;
  before = null;
  if (ended !== undefined) retire(ended);
  if (aside && aside.session !== session) aside = null;
  const now: Shown = { parts: [partOf(d, [0, 0, 0], 1)], cuts: [] };
  const to = steps(now);
  // A step back or on brings what was in view then.
  inStep.now = !!to.now;
  try { set({ phase: 'open', tallMm, turns, now, hidden: [], selected: d.key, kept: [], busy: 'Looking for faults…', ...to }); } finally { inStep.now = false; }
  const health = await ask((a) => a.check());
  if (me !== session) return false;
  openedHealth = health;
  set({ health, busy: null, rough: null });
  // Rough surface takes longer to find: it comes when it is found, and the model can be used meanwhile.
  roughLooked = !health.ready ? Promise.resolve() : ask((a) => a.rough()).then((rough) => { if (me === session && get().health === health) set({ rough }); }, () => { if (me === session && get().health === health) set({ rough: { places: [], triangles: [], roughMm: [], failed: true } }); });
  return true;
}

/** The check of the model as it was opened: it counts again when the step that made it ready is undone. */
let openedHealth: Health | null = null;
/** Done once the rough places of the model in view are found, or could not be: a plan waits for it (CX-63). */
let roughLooked: Promise<void> = Promise.resolve();
/** Set once `settle` starts to change the model in view. */
let settling = false;
/** Another size or another way up. Only before the first cut: the cuts belong to the size they were made at. */
export async function resizeModel(tallMm: number, turns: number, shape?: { pose: Pose | null; size: Vec3 }, how: 'new' | 'brought' | 'past' | 'future' = 'new'): Promise<void> {
  if (correcting()) return;
  if (get().busy || get().now.cuts.length || !desk) return;
  const me = session, { spared } = get(), back = how === 'past' || how === 'future' ? get()[how].at(-1)!.sized! : null;
  // As it is: no step. A model that is not measured yet gets its first size.
  const first = !get().now.parts.length;
  if (!back && !first && tallMm === get().tallMm && turns === get().turns && (!shape || JSON.stringify(shape.pose) === JSON.stringify(get().pose))) return;
  lastGood = goodNow();
  settling = false;
  const before = { pose: get().pose, info: get().info }, turned = !!shape || turns !== get().turns, stood = { tallMm: get().tallMm, turns: get().turns, pose: get().pose };
  // Places that were left go along to another size; turned or stretched they lie elsewhere.
  const k = tallMm / get().tallMm, left = turns === get().turns && (!shape || JSON.stringify(shape.pose) === JSON.stringify(before.pose)) ? get().leftAlone.map((q) => ({ ...q, at: q.at.map((v) => v * k) as Vec3 })) : [];
  if (shape) set({ pose: shape.pose, info: { ...before.info!, size: shape.size } });
  try {
    // Cuts that could not be made again belong to the old size: they go once the model has its new one, and not when that fails.
    if (await settle(tallMm, turns, first ? undefined : sizeStep(how, before.info!.size, stood))) {
      lastGood = null;
      if (spared && !back) toast(`The protected places were let go, as the model ${shape ? 'was turned or stretched in Edit' : 'has another size now'}.`, 'info');
      // Places cleaned by hand were of the old size or shape too.
      const { places, ...tidy } = get().tidyColours;
      // A side that was chosen to lie down is another one now.
      const { down, hand, ...lay } = get().lay, byHand = Object.entries(hand ?? {}).filter(([k]) => !down?.[k]);
      const { splits } = get(), stay = splits.filter((k) => !splitAway(k, stood));
      // The worker let go of their parts. At another height their steps are made at that height; standing another way they wait as they are.
      set({ rest: [], heightSure: true, heightAsked: false, spared: back?.spared ?? null, leftAlone: left, ...(places && { tidyColours: tidy }), ...(turned && down && { lay: { ...lay, ...(byHand.length && { hand: Object.fromEntries(byHand) }) } }), ...(back && asItStood(back)), splits: splits.map(({ live: _, ...k }) => (stay.some((q) => q.id === k.id) ? atHeight(k, stood) : k)) });
      const wait = stay.filter((k) => splitAway(get().splits.find((q) => q.id === k.id)!)).map((k) => `“${k.name}”`);
      if (wait.length) toast(`${listed(wait)} ${wait.length === 1 ? 'was' : 'were'} cut from the model as it was before. ${wait.length === 1 ? 'It stays' : 'They stay'} kept, and Compare says how to use ${wait.length === 1 ? 'it' : 'them'}.`, 'info', 8000);
      if (back && !(await sparedAgain(0))) return;
      keep();
    }
  } catch (e) {
    if (me !== session) return;
    // Refused before anything changed (such as a flat model): the model stays as it was, and that is said.
    if (!settling && !fatal(e)) {
      lastGood = null;
      return void set({ ...before, problem: words(e) });
    }
    // Failed half way, the model would have its new size and the old steps still waiting: it is closed instead, and what is stored stays.
    toast(`${words(e)} The model was closed; it stays stored as it was. Open it again${fatal(e) ? ', perhaps after closing other tabs' : ''}.`, 'error', 10000);
    giveUp();
  }
}

/** Connectors go by the real size of the parts, so the height has to be known before the first cut. True when it is asked for now. */
function heightFirst(): boolean {
  const s = get();
  if (s.heightSure || s.now.cuts.length) return false;
  set({ heightAsked: true, problem: HEIGHT_FIRST });
  return true;
}
export const HEIGHT_FIRST = 'First say how tall it will be printed.';
/** The answer to that line. */
export async function sayHeight(tallMm: number): Promise<void> {
  const s = get();
  if (s.busy) return;
  if (Math.abs(tallMm - s.tallMm) > 1e-6) await resizeModel(tallMm, s.turns);
  else set({ heightSure: true, heightAsked: false, problem: s.problem === HEIGHT_FIRST ? null : s.problem });
}
/* A size, a turn or a stretch before the first cut is a step like any other (W-82). It is made again on the model that is open. */
/** True while such a step is being taken: it is no new one. */
export const inStep = { now: false };
function sizedNow({ tallMm, turns, pose, info, leftAlone, tidyColours: { places }, lay: { down, hand }, spared, now }: ModelState = get()): Sized {
  return { tallMm, turns, pose, size: info!.size, left: leftAlone, ...(places && { places }), lying: { ...(down && { down }), ...(hand && { hand }) }, spared, was: now };
}
/** What such a step does to the steps before and after it. `size`, `stood`: how the model stood until now. */
function sizeStep(how: 'new' | 'brought' | 'past' | 'future', size: Vec3, stood: Stands): (now: Shown) => Partial<ModelState> {
  const s = get(), step = how === 'past' || how === 'future' ? s[how].at(-1)!.sized! : null, brought = how === 'brought' || !!step?.brought;
  const from: Shown = { ...s.now, sized: { ...sizedNow(s), ...stood, size, ...(brought && { brought }) } };
  if (how === 'past' || how === 'future') return (now) => ({ now: step!.was ?? now, [how]: s[how].slice(0, -1), [how === 'past' ? 'future' : 'past']: [...s[how === 'past' ? 'future' : 'past'], from] });
  // Steps of parts that the worker lets go of now cannot be taken back.
  const last = s.past.map((q) => inPieces(q) || q.gone !== undefined).lastIndexOf(true);
  return () => ({ past: [...s.past.slice(last + 1), from], future: [] });
}
/** What lies on the model, as it was before it was turned or got another size. */
const asItStood = ({ left, places, lying }: Sized): Partial<ModelState> => {
  const { down: _, hand: __, ...lay } = get().lay, { places: ___, ...tidy } = get().tidyColours;
  return { leftAlone: left, tidyColours: { ...tidy, ...(places && { places }) }, lay: { ...lay, ...lying } };
};
/** Its parts are in the worker of the model in view. */
const inPieces = (q: Shown): boolean => !q.shelf && (q.cuts.length > 0 || !!q.split);
/** One step over a size. The parts of cuts that Redo still has are of the model as it is now, so that waits with its worker, and another one takes its place. */
async function otherStand(from: 'past' | 'future', to: Sized): Promise<void> {
  if (!get().future.some(inPieces)) return resizeModel(to.tallMm, to.turns, to, from);
  if (correcting() || resizing) return;
  const first = session, was = get(), { id, future: _, ...plain } = was, past = was.past.slice(0, -1), old: Shelf = { ...shelf({ ...was, past }), stand: true, brought: !!to.brought };
  set({ busy: 'Changing the size…', problem: null });
  let file: { fileName: string; data: ArrayBuffer } | null | undefined;
  try {
    await adding;
    await saving;
    if (first !== session) return;
    const at = get().id ?? id;
    file = at ? await modelLibrary.open(at) : resizeFile && { fileName: resizeFile.fileName, data: await resizeFile.read() };
  } catch { /* said below */ }
  if (first !== session) return;
  if (!file) return set({ busy: null, problem: 'The file of this model could not be read again, so its size stays as it is.' });
  const good = goodNow(), s = get();
  old.state = { ...old.state, past: was.past, id: s.id, unsaved: s.unsaved, keeping: s.keeping };
  resizing = old;
  try { desk = newDesk(); } catch (e) { resizing = null; return set({ busy: null, problem: words(e) }); }
  const me = (session = ++lastSession);
  lastGood = { ...good, session: me };
  try {
    const { fileName, data } = file;
    await ask((a) => a.open(fileName, data));
    if (me !== session) return;
    set({ pose: to.pose, info: { ...was.info!, size: to.size } });
    if (!(await settle(to.tallMm, to.turns, (now) => ({ now: to.was ?? now, past, future: [{ ...plain.now, shelf: old }] })))) return;
    lastGood = null;
    moveRecord(old.session, me);
    old.state = { ...old.state, past };
    resizing = null;
    shelves.add(old);
    set({ rest: [], spared: to.spared, splits: was.splits.map(({ live: __, ...k }) => (splitAway(k, was) ? k : atHeight(k, was))), ...asItStood(to) });
    if (!(await sparedAgain(0))) return;
    keep();
    placeSoon();
    layLater();
  } catch (e) {
    if (me !== session) return;
    sameSize(`${words(e)} The model is as it was, at its old size.`);
  }
}
let standing: Promise<void> = Promise.resolve();
/** Done when a step to another size is. */
export const stood = (): Promise<void> => standing;
/** One step back or on, done when the model is as it was then. */
export function stepOver(from: 'past' | 'future'): Promise<void> {
  step(from);
  return standing;
}
/** Once nothing waits for Redo beyond it, a size from before the first cut needs no worker of its own. */
useModel.subscribe((s, was) => {
  if (s.past === was.past || s.future.length || inStep.now) return;
  for (const q of s.past) if (q.shelf?.stand && !q.shelf.state.future.length && q.shelf !== resizing) {
    q.sized = { ...sizedNow(q.shelf.state), ...(q.shelf.brought && { brought: true }) };
    delete q.shelf;
  }
});
const withoutView = ({ was: _, ...to }: Sized, at: number): Sized => ({ ...to, at });
/** Whether the next of these steps is another size, or a turn. */
export const sizeAt = (steps: readonly Shown[]): boolean => { const q = steps.at(-1); return !!q?.sized || !!q?.shelf; };
/** The steps since the model has the size that it has: only they have parts of it as it is. */
export const sinceSize = <Q extends Shown>(past: readonly Q[]): readonly Q[] => past.slice(1 + past.map((q) => !!q.sized || !!q.shelf?.stand).lastIndexOf(true));
/** The sizes that Undo leads back through, the first one first (`state/sharedModel.ts`). */
export const sizesOf = (steps: readonly Shown[], time: (step: object) => number): Sized[] => steps.flatMap((q): Sized[] => {
  const to = q.sized ?? (q.shelf?.stand ? { ...sizedNow(q.shelf.state), ...(q.shelf.brought && { brought: true }) } : null);
  return to ? [withoutView(to, time(q))] : [];
});
/** A model that was opened again gets them back, before its cuts. */
export function withSizes(sizes: readonly Sized[]): void {
  if (sizes.length) set((s) => { const { parts, cuts } = s.past[0] ?? s.now; return { past: [...sizes.map((sized): Shown => ({ parts, cuts, sized })), ...s.past] }; });
}
/** The steps of a model that is put by. */
export const recipeOf = (state: ModelState, of: number): Recipe => recipeNow(state, of);
/** How the model stands, as such a step. */
export const sizeNow = (): Sized => sizedNow();

/** The model as it is, put by with its worker while it is at another size, so that one step takes it back whole. */
interface Shelf { /** Of a step before the first cut, which Edit can have made (`Sized`). */ stand?: boolean; brought?: boolean; desk: Desk; session: number; state: ModelState; health: Health | null; checked: boolean; held: typeof held }
const shelf = (state: ModelState): Shelf => ({ desk: desk!, session, state: { ...state, ...IDLE, busy: null, stoppable: false, holding: [], comparing: false }, health: openedHealth, checked: checkedBefore, held });
/** The model as it was, while its split is made at another size. It comes back when that is stopped or fails. */
let resizing: Shelf | null = null;
let readingSize: { problem: string | null } | null = null;
/** Sizes put by that a step still leads to. The others are let go: a worker holds much memory. */
const shelves = new Set<Shelf>();
useModel.subscribe((s, was) => {
  if (!shelves.size || (s.past === was.past && s.future === was.future)) return;
  const used = new Set<Shelf | undefined>(), look = (q: Pick<ModelState, 'past' | 'future'> | undefined): void => { for (const { shelf: to } of q ? [...q.past, ...q.future] : []) if (to && !used.has(to)) { used.add(to); look(to.state); } };
  for (const q of [s, before?.state, resizing?.state, aside?.kept]) look(q);
  for (const q of shelves) if (!used.has(q)) { shelves.delete(q); if (q !== resizing) q.desk.end(); }
});
/** Shows a model that was put by. What `more` holds stays as it is now; all else, such as the pegs and their gap, is as it was at that size. */
function fromShelf(to: Shelf, more: Partial<ModelState>): void {
  clearTimeout(looking);
  desk = to.desk;
  session = to.session;
  openedHealth = to.health;
  checkedBefore = to.checked;
  held = to.held;
  lastGood = null;
  ready = null;
  roughLooked = Promise.resolve();
  asked++;
  useModel.setState({ ...to.state, inView: get().inView, ...more }, true);
}
/** Both workers edit one library entry. Carry its revision and pending save queue across Undo and Redo. */
function moveRecord(from: number, to: number): void {
  const place = places.get(from), saved = stored.get(from);
  if (place) places.set(to, place);
  if (saved) stored.set(to, saved);
  retire(from);
}
/** One step to the model at its other size, or back. */
function otherSize(from: 'past' | 'future', to: Shelf): void {
  const s = get(), mine: Shelf = { ...shelf({ ...s, [from]: s[from].slice(0, -1) }), ...(to.stand && { stand: true, brought: !!to.brought }) }, other = from === 'past' ? 'future' : 'past';
  moveRecord(session, to.session);
  shelves.delete(to);
  shelves.add(mine);
  const { id, unsaved, keeping, names, apart, byPart, seeInside, comparing, hollow } = s, splits = keptAt(to);
  fromShelf(to, { id, unsaved, keeping, names, apart, byPart, seeInside, comparing, hollow, splits, cutPlans: s.cutPlans + 1, [other]: [...to.state[other], { ...to.state.now, shelf: mine }],
    // The steps before the first cut are the same on both sides, and were perhaps taken again since.
    ...(to.stand && { past: from === 'past' ? s.past.slice(0, -1) : [...s.past, { ...to.state.now, shelf: mine }] }) });
  keep();
  placeSoon();
  layLater();
}
/** The file of the model in view, for as long as it is not in the browser's store. */
let resizeFile: { fileName: string; read: () => Promise<ArrayBuffer> } | null = null;
/** How tall the model in view is, also when its size was changed after it was made ready. */
export const tallShown = (s: Pick<ModelState, 'tallMm' | 'now'>): number => tallNow({ tallMm: s.tallMm, cuts: s.now.cuts });
/** How long the same split takes at another size, s: a rough number. */
export const resizeTakes = (s: Pick<ModelState, 'now'>): number => (s.now.cuts.length * s.now.parts.reduce((n, p) => n + (p.shape.indices.length + p.shape.cut.indices.length) / 3, 0) * splitterDefaults.newSize.usPerTriangle) / 1e6;
/** Back to the size the model had: stopped, or it could not be made. */
function sameSize(problem: string | null = null): void {
  if (!resizing) return;
  const old = resizing;
  desk?.end();
  resizing = null;
  remaking = 0;
  fromShelf(old, problem ? { problem } : {});
  placeSoon();
  layLater();
}
/**
 * The same split at another size: every step is made again on the model at that size, with all that was put right by hand. What is made for the printer keeps its mm
 * (`newSize.ts`). All of it or nothing: until the last cut is made and looked at the model from before waits, and only that is stored. One step to undo.
 */
export const resizeSplit = (tallMm: number): Promise<void> => splitAgain({ tallMm });
/** The same split at the size it has, all connectors chosen anew, with a slanted back for this part in place of its flat one. Also all of it or nothing, and one step to undo. */
export const slantBack = (key: string): Promise<void> => splitAgain({ slant: key });
/** All joints whose cut has room for it taper in from the seam and then are flat (W-75). All others stay as they are. Made again like at another size, in one step to undo. `magnets`: those go too, as where Magnet is one of the kinds to choose from. */
export async function taperAllJoints(magnets = false): Promise<void> {
  if (wanted(get()) && !get().joined && !get().pegProblem) await quiet();
  const s = get(), kinds = stepsNow().steps.cuts.map((c) => taperKind(c, s.now.parts));
  if (kinds.some((k) => k === 'line' || k === 'object')) return splitAgain({ taper: true, magnets });
  // Nothing to cut again: flat faces only lose what was put on them; and with none of those either, a taper is set on the joints as they are.
  if (!kinds.includes('flat')) return setAllJoints('taper', magnets);
  const { pegs, taken } = pegsFlat(s, s.now.parts, magnets);
  if (JSON.stringify(pegs) !== JSON.stringify(s.pegs)) {
    if (refused(s.now.parts.map((p) => p.key), lockedWords.joints)) return;
    pegStep(pegs, (o) => isHand(o) || (magnets && isMagnet(o)));
  }
  toast(tookOffWords(taken));
}
/** The connectors of `s` where the joints of these parts are flat behind their taper. */
const pegsFlat = (s: ModelState, parts: readonly ModelPart[], magnets = false): ReturnType<typeof pegsAfter> => pegsAfter(magnets && s.pegs.joints ? { ...s.pegs, joints: Object.fromEntries(Object.entries(s.pegs.joints).filter(([, o]) => !isMagnet(o))) } : s.pegs, (s.joined?.joints ?? []).map((j) => ({ between: j.between, holds: j.pegs > 0 || !!j.built || (magnets && isMagnet(s.pegs.joints?.[jointKey(...j.between)])) })), (between) => flatBetween(parts, between), jointKey, (kind) => choiceFor(kind));
async function splitAgain(want: { tallMm: number } | { taper: true; magnets: boolean } | { slant: string }): Promise<void> {
  if (correcting() || resizing || cuttingPlan() || get().staged) return;
  let s = get();
  if (s.busy || s.phase !== 'open' || !desk || !s.now.cuts.length) return;
  const taper = 'taper' in want, slanted = 'slant' in want ? want.slant : null, anew = slanted === null ? null : slantedCuts(s.now.cuts, slanted)?.map(withSeams);
  if (anew === undefined || refused(s.now.parts.map((p) => p.key), anew ? lockedWords.slant : taper ? lockedWords.joints : lockedWords.size)) return;
  const tall = tallNow({ tallMm: s.tallMm, cuts: s.now.cuts }), tallMm = 'tallMm' in want ? want.tallMm : anew ? tallShown(s) : tall;
  if (s.rest.length) return set({ problem: `Some cuts of this model could not be made again. Undo them first, then ${anew ? 'make the slanted back' : taper ? 'choose this for all joints' : 'change its size'}.` });
  const k = taper || anew ? 1 : tallMm / tall, first = session;
  if (!(k > 0) || (!taper && !anew && Math.abs(k - 1) < 1e-9)) return;
  const reading = (readingSize = { problem: s.problem });
  set({ busy: anew ? 'Making it with a slanted back…' : taper ? 'Making the joints…' : 'Changing the size…', stoppable: true, problem: null });
  let file: { fileName: string; data: ArrayBuffer } | null | undefined;
  try {
    await adding;
    await saving;
    if (first !== session || readingSize !== reading) return;
    const { id } = get();
    file = id ? await modelLibrary.open(id) : resizeFile && { fileName: resizeFile.fileName, data: await resizeFile.read() };
  } catch { /* said below */ }
  if (first !== session || readingSize !== reading) return;
  readingSize = null;
  if (!file) return set({ busy: null, stoppable: false, problem: `The file of this model could not be read again, so ${anew ? 'its backs stay as they are' : taper ? 'its joints stay as they are' : 'its size stays as it is'}.` });
  s = get();
  const cutsBefore = recipeNow().cuts, boxes = new Map([...s.past, s.now].flatMap((q) => q.parts.map((p) => [p.key, p]))), done = new Set<string>(), count = { had: 0, kept: 0 };
  const good = goodNow(), at = recipeAt(recipeNow(), k), r = anew ? { ...at.recipe, cuts: anew } : at.recipe, { tail } = at, old = shelf(s), was = old.state.now, cut = cutsOf.get(was.parts), shots: Shown[] = [], changed: string[] = [], plain: string[] = [], out = heldBack(s.pegs, k), joinedBefore = new Set([...old.state.past, was].flatMap((q) => q.parts.filter((p) => p.clean?.connectors.length).map((p) => p.key)));
  // Keep even the redo branch intact until the entire replay succeeds.
  old.state = { ...s, busy: null, stoppable: false, problem: reading.problem };
  resizing = old;
  try { desk = newDesk(); } catch (e) { resizing = null; return set({ busy: null, stoppable: false, problem: words(e) }); }
  const me = (session = ++lastSession);
  lastGood = { ...good, session: me };
  held = null;
  checkedBefore = true;
  try {
    set({ stoppable: true, joined: null, ways: null, holds: null, tried: null, pegs: anew ? { ...oneLayout(r.pegs ?? s.pegs), layout: PEG_LAYOUT } : r.pegs ?? s.pegs, links: [] });
    const { fileName, data } = file;
    await ask((a) => a.open(fileName, data));
    if (me !== session) return;
    remaking = me;
    if (!(await settle(r.tallMm, r.turns))) return;
    shots.push(get().now);
    for (const [i, step] of r.cuts.entries()) {
      set({ busy: anew ? `Making cut ${i + 1} of ${anew.length} again…` : `${taper ? 'Making the joints' : 'Making the split at the new size'}, step ${i + 1} of ${r.cuts.length}…`, stoppable: true });
      let to = step;
      if ('smooth' in step && i >= r.cuts.length - tail) {
        const { triangles, spots } = step.smooth;
        if (triangles) {
          // What was rough along a cut then is not what is rough now: looked for again, within the limit, which is in mm.
          const limit = step.smooth.even ?? { ...splitterDefaults.even }, rough = await ask((a) => a.even(step.part, limit, true));
          if (me !== session) return;
          to = { ...step, smooth: { ...step.smooth, triangles: rough.triangles, even: limit } };
        } else if (spots.length) {
          // Spots of a cut part chosen by hand are named by its triangles, and those are others now: found again by where they are.
          const at = await Promise.race([old.desk.api.middles(step.part, spots.map((q) => q.triangle)), old.desk.lost]), box = get().now.parts.find((p) => p.key === step.part);
          if (me !== session) return;
          const far = splitterDefaults.newSize.farShare * (box ? Math.hypot(...box.max.map((v, c) => v - box.min[c]!)) : 0), is = await ask((a) => a.trianglesAt(step.part, at.map((q) => q.map((v) => v * k) as Vec3), far));
          if (me !== session) return;
          to = { ...step, smooth: { ...step.smooth, spots: spots.map((q, j) => ({ ...q, triangle: is[j]! })).filter((q) => q.triangle >= 0) } };
        }
      }
      let failed: unknown = new Error(anew ? 'It would go through other places of the model.' : `A cut of this split could not be made ${taper ? 'again' : 'at this size'}.`), there = false;
      const kind = taper ? taperKind(step, was.parts) : 'no', before = cutsBefore.at(i - r.cuts.length);
      if (kind === 'flat') count.had++;
      if (kind === 'line' || kind === 'object') {
        const asks: LineAsk = { planeLine: (key, plane) => ask((a) => a.planeLine(key, plane)), cutLine: (key, line, way) => ask((a) => a.cutLine(key, line, way) as Promise<CutLine | CutLineFailed>) };
        const news = await taperSteps(step, kind, asks).catch((e: unknown) => { if (stops(e)) throw e; return []; });
        if (me !== session) return;
        for (const one of news) {
          const had = get().now;
          try { there = !(await make(one, 0)); } catch (e) { if (stops(e)) throw e; }
          if (me !== session) return;
          if (there) {
            const parts = get().now.parts.filter((p) => !had.parts.some((q) => q.key === p.key));
            if (parts.some((p) => p.flats?.some((f) => f.cut === step.part)) && sameNames(parts, boxes, before?.made)) break;
            takeBack(); dropFuture(); set({ future: [] });
            there = false;
          }
        }
        if (there) done.add(step.part); else count.kept++;
      } else if (kind === 'no' && taper && (['plane', 'loop', 'seam', 'object', 'divide'] as const).some((c) => c in step)) count.kept++;
      // At its own size every cut can be made as it was chosen, or the split stays as it is.
      const tries = there ? [] : anew ? [to] : sizeTries(to);
      for (const one of tries) {
        try {
          there = !(await make(one, 0));
        } catch (e) {
          if (stops(e)) throw e;
          failed = e;
        }
        if (me !== session) return;
        // The connector that was chosen does not fit any more: the app picks one that does.
        const kind = there && !anew && 'object' in one ? one.connector?.kind : undefined, none = kind && kind !== 'auto' && kind !== 'none' && get().now.parts.some((p) => joinedBefore.has(p.key) && !p.clean?.connectors.length && !get().past.at(-1)!.parts.some((q) => q.key === p.key));
        if (there && !none) {
          // Only cut, without what filled it or held it: said, as its connector may well be the same.
          if (one !== tries[0] && one === tries.at(-1) && 'object' in to && (to.fill || to.plug || to.stand)) plain.push(...get().now.parts.filter((p) => !get().past.at(-1)!.parts.some((q) => q.key === p.key)).map((p) => s.names[p.key] ?? `Part ${p.number}`));
          break;
        }
        if (there && one !== tries.at(-1)) { takeBack(); dropFuture(); set({ future: [] }); there = false; }
      }
      if (!there) throw anew && !stops(failed) ? new Error(`Cut ${i + 1} of ${anew.length} could not be made again: ${words(failed)}`) : failed;
      if (!r.cuts[i + 1]?.withLast) together(get().now.cuts);
      shots.push(get().now);
    }
    const now = get().now, other = anew ? was.parts.find((p) => !now.parts.some((q) => q.key === p.key))?.key : otherPart(was.parts, now.parts, k, splitterDefaults.newSize.slackMm);
    if (other) throw new Error(`“${s.names[other] ?? 'A part'}” came out otherwise${taper || anew ? '' : ' at this size'}.`);
    if (taper && !done.size) throw new Error('No joint here has room for a side that slides in.');
    const flat = done.size ? pegsFlat(s, now.parts, 'magnets' in want && want.magnets) : null, pegs = flat?.pegs;
    const fits = (p: ModelPart | undefined): string => p?.clean?.connectors[0]?.kind ?? 'none';
    for (const p of was.parts) if (p.clean && fits(p) !== fits(now.parts.find((q) => q.key === p.key))) changed.push(s.names[p.key] ?? `Part ${p.number}`);
    if (cut) {
      // The plan goes on with it, so that the parts can still be gone over. Of a part whose skin came out with other triangles it has nothing to say.
      const after = was.cuts.length - cut.before.cuts.length, shot = after <= tail ? shots[r.cuts.length - after] : undefined, size = (q: Shown | undefined): number | undefined => q?.parts.find((p) => p.key === cut.plan.part)?.shape.positions.length;
      // The part that got the slanted back has it in its plan too, so that it keeps it when some are cut again.
      const leans = anew && cut.steps.find((q) => `${q.at}.1` === slanted)?.id, planNow = (p: PlanState): PlanState => { const q = planAt(p, k); return leans ? { ...q, items: q.items.map((i) => (i.id === leans ? { ...i, slant: true } : i)) } : q; };
      if (shot && size(shot) === size(cut.before)) cutsOf.set(now.parts, { ...cut, plan: planNow(cut.plan), before: shot, ...(cut.draft && { draft: planNow(cut.draft) }) });
    }
    // Triangle numbers can change even when the part keeps its key. Match the scaled skin in the workers.
    const hand = { ...s.paint.hand };
    for (const [key, coat] of Object.entries(hand)) {
      if (key === '0') continue; // The source file always has the same triangle order.
      const skin = await Promise.race([old.desk.api.paintSkin(key, k), old.desk.lost]);
      if (me !== session) return;
      if (!skin) continue;
      hand[key] = await ask((a) => a.paintAtSize(key, skin, coat));
      if (me !== session) return;
    }
    const paint = s.paint.hand ? { ...s.paint, hand } : s.paint;
    // What cannot be read again would be a lost split the next time it is opened.
    if (!readRecipe(structuredClone(recipeNow()))) throw new Error(taper ? 'This split cannot be kept with those joints.' : 'This split cannot be kept at that size.');
    remaking = 0;
    lastGood = null;
    moveRecord(old.session, me);
    old.state = { ...old.state, past: s.past.map((q) => { if (!q.shelf) return q; const { shelf: to, ...at } = q; return { ...at, gone: tallShown(to.state) }; }), future: [] };
    resizing = null;
    shelves.add(old);
    // Those kept beside it go along; their parts are made again when they are asked for.
    const splits = s.splits.map(({ id, name, recipe }) => ({ id, name, recipe: recipeAt(recipe, k).recipe }));
    set((n) => ({ busy: null, stoppable: false, splits, paint, names: s.names, hollow: r.hollow ?? {}, leftAlone: r.left ?? [], ...(r.lay && { lay: r.lay }), ...(pegs && { pegs }), hidden: s.hidden, selected: s.selected, apart: s.apart, rest: [], past: [...n.past, { ...n.now, shelf: old }], future: [], cutPlans: n.cutPlans + 1 }));
    if (k !== 1 && s.joined) {
      const counts = new Map<string, number>();
      for (const [key, list] of s.joined.positions ?? []) {
        const choice = s.pegs.joints?.[key];
        if (choice && 'shared' in choice && choice.shared) counts.set(key, list.length);
      }
      for (const m of s.joined.magnets) {
        const key = jointKey(...m.between), choice = s.pegs.joints?.[key];
        if (isMagnet(choice) && choice.sharedPairs) counts.set(key, (counts.get(key) ?? 0) + m.pairs.length);
      }
      if (counts.size) beforeResize.set(get().now, counts);
    }
    keep();
    placeSoon();
    layLater();
    toast(taper ? taperWords(done.size, count.had, count.kept, flat?.taken) : `${anew ? 'The parts were made again, this one with a slanted back. Undo brings the flat one back.' : `The same split, ${+tallMm.toFixed(2)} mm tall now. Gaps and connectors kept their size.`}${changed.length ? ` Held in another way${anew ? '' : ', as their new size asks for it'}: ${changed.join(', ')}.` : ''}${plain.length ? ` Only cut, without filling or a flat seat: ${plain.join(', ')}.` : ''}${out.length ? ` The connectors of ${out.map((key) => key.split('|').map((p) => s.names[p] ?? 'a part').join(' and ')).join(', ')} are as far out as can be kept, so look at them.` : ''}${s.spared ? ' The protected places were let go.' : ''}`, changed.length || plain.length || out.length || s.spared ? 'warning' : 'success', 8000);
  } catch (e) {
    if (me !== session) return;
    remaking = 0;
    sameSize(`${words(e)} ${anew ? 'Nothing was changed.' : taper ? 'Everything is as it was.' : 'The model is as it was, at its old size.'}`);
  }
}

/* What the tabs share (`state/sharedModel.ts`). */
/** The parts as they are now, with a colour for each triangle, cleaned as they are shown, or in the filaments of `print`; null when another model took over. */
export async function bodiesNow(print: InFilaments | null = null): Promise<Body[] | null> {
  const me = session, keys = get().now.parts.map((p) => p.key), list = await ask((a) => a.bodies(keys, colourAskNow(), print));
  return me === session ? list : null;
}
/** Tools that work by hand (`sculpt.ts`, `rebuilt.ts`) end before the model goes to the 3D Editor. False: what was done could not be kept yet, and waits here. */
export const beforeGoing: (() => Promise<boolean>)[] = [];
/** Which opening this is: it stays the same while the model is cut, and is another one when it is opened again. */
export const openingNow = (): number => opening;
/** Opens a file with steps that are known already, as a new model of the list. The one that was open stays in the list. Gives which opening it is, or null when it did not open. */
export async function openWith(fileName: string, name: string, data: ArrayBuffer, recipe: (info: Opened) => Recipe, from?: string): Promise<number | null> {
  let mine: number | null = null;
  // Asked for as soon as its file is read: until then the one before is there.
  await load(fileName, name, () => { mine = session; return Promise.resolve(data); }, null, recipe, 0, from);
  return mine === session && get().phase === 'open' ? mine : null;
}
export const sourceNow = (): string => source;
/** The steps that made what is shown now, without those that wait because they could not be made again (`waiting`). */
export function stepsNow(): { steps: Recipe; waiting: number } {
  const steps = recipeNow();
  return { steps: { ...steps, cuts: steps.cuts.slice(0, get().now.cuts.length) }, waiting: get().rest.length };
}
/** The place of the model in the list, once its file is written there. */
export async function keptId(): Promise<string | null> {
  await adding;
  return get().id;
}
/** The model with a turn or a stretch made in the 3D Editor, as steps that make it so. */
async function withChange(change: Pose): Promise<Pick<Recipe, 'tallMm' | 'turns'> & { pose: Pose; size: Vec3 }> {
  const { tallMm, turns, pose: had, info } = get(), k = turns % 2 ? 1 : 2, pose = poseInFile(change, turns, had ?? undefined), size = await ask((a) => a.sizeWith(pose));
  return { tallMm: (tallMm / info!.size[k]!) * size[k]!, turns, pose, size };
}
/** Whether a model kept with this turn and size opens again: asked the way it is read. */
const readable = ({ tallMm, turns, pose }: { tallMm: number; turns: number; pose: Pose | null }): boolean => !!readRecipe({ version: recipeVersion(undefined, pose), tallMm, turns, ...(pose && { pose }), cuts: [], names: {} });
/** Turns or stretches the model that is open, before its first step. False when it did not come to that. */
export async function reshape(change: Pose): Promise<boolean> {
  // Steps that wait to be made again are a split as well.
  if (get().busy || get().now.cuts.length || get().rest.length || !desk) return false;
  const me = session, to = await withChange(change);
  if (!readable(to) || me !== session || get().busy) return false;
  await resizeModel(to.tallMm, to.turns, to, 'brought');
  return me === session && get().pose === to.pose;
}
/** The same for a size, a turn and filaments it had before. */
export async function shapeAsBefore({ tallMm, turns, pose = null, paint = NO_PAINT }: Pick<Recipe, 'tallMm' | 'turns' | 'paint'> & { pose?: Pose | null }): Promise<boolean> {
  if (get().busy || get().now.cuts.length || get().rest.length || !desk) return false;
  const s = get();
  // Only the filaments are others: its steps stay.
  if (s.tallMm === tallMm && s.turns === turns && JSON.stringify(s.pose) === JSON.stringify(pose)) { setPaint(paint); return true; }
  // It stood so before a step that Edit made, or stands so after one: then it goes there by its own steps, and those of the person stay.
  const is = (q: Stands): boolean => Math.abs(q.tallMm - tallMm) < 1e-9 && q.turns === turns && JSON.stringify(q.pose ?? null) === JSON.stringify(pose);
  for (const way of ['past', 'future'] as const) {
    const list = s[way].map((q) => (q.sized?.brought ? q.sized : q.shelf?.brought ? q.shelf.state : null)), at = list.map((q) => !!q && is(q)).lastIndexOf(true);
    if (at < 0 || list.slice(at).some((q) => !q)) continue;
    for (let i = at; i < list.length; i++) await stepOver(way);
    if (!is(get())) return false;
    setPaint(paint);
    return true;
  }
  const me = session, size = await ask((a) => a.sizeWith(pose ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]));
  if (!readable({ tallMm, turns, pose }) || me !== session || get().busy) return false;
  await resizeModel(tallMm, turns, { pose, size }, 'brought');
  if (me !== session || get().pose !== pose) return false;
  setPaint(paint);
  return true;
}
/** The same file with other steps, as a new model. The one that is open stays in the list. */
export async function openSteps(steps: Recipe): Promise<number | null> {
  const was = session, from = source, name = get().name, file = await fileNow();
  return file && was === session ? openWith(file.fileName, name, file.data, () => steps, from) : null;
}
/** The same file turned or stretched, as a new model without the steps of this one, which stays in the list. Null when it did not open. */
export async function openChanged(change: Pose): Promise<number | null> {
  const was = session, { paint } = get();
  // What was painted on the parts by hand cannot be put on the uncut model.
  if (Object.keys(paint.hand ?? {}).some((k) => k !== '0')) return null;
  const { size: _size, ...to } = await withChange(change);
  return was === session && readable(to) ? openSteps({ version: 3, ...to, cuts: [], names: {}, ...(!isBare(paint) && { paint }) }) : null;
}
/** Where the 3D view looked from, for when it comes back to the same parts. */
let lastLook: { now: WeakRef<Shown>; view: CameraView } | null = null;
export function leaveLook(view: CameraView): void { lastLook = get().phase === 'none' ? null : { now: new WeakRef(get().now), view }; }
/** What is still held of models that are closed, for tests. */
export const stillHeld = (): { look: boolean; places: number } => ({ look: !!lastLook, places: places.size });
export const lookBefore = (): CameraView | null => (lastLook?.now.deref() === get().now ? lastLook.view : null);
/** Shows the model from there, now or once its view is there. */
export function lookAgain(view: CameraView): void {
  leaveLook(view);
  viewOfModel.view?.setCameraView(view);
}
/** The file the model came from, as it is kept in the browser. */
export async function fileNow(): Promise<{ fileName: string; data: ArrayBuffer } | null> {
  await adding;
  const { id } = get(), kept = id && (await modelLibrary.open(id));
  return kept ? { fileName: kept.fileName, data: kept.data } : null;
}

/** Its steps are not as they were last stored. */
const changed = (s: ModelState, of: number, good: Good | null): boolean => JSON.stringify(good?.recipe ?? recipeNow(s, of)) !== JSON.stringify(stored.get(of));
/** Work that is only here is not thrown away without a question. */
const mayLose = (): boolean => {
  const s = resizing?.state ?? get(), of = resizing?.session ?? session, still = beingKept();
  return !(s.unsaved || still) || !changed(s, of, goodOf(of)) || confirm(still ? `Close “${s.name}”? Its last changes are not kept in this browser yet, so they may be lost.` : `Close “${s.name}”? Its last changes could not be kept in this browser, so they will be lost. Save the parts first to keep them.`);
};
/** Whether the last change of the model in view, or its file, is still on its way to the store: nobody knows yet that it gets there. */
const beingKept = (): boolean => { const s = get(); return !resizing && s.phase === 'open' && (s.keeping || (!s.id && !s.unsaved)) && changed(s, session, goodOf(session)); };
/** Waits for that, but not for ever. False when another model is in view by then. */
async function beenKept(): Promise<boolean> {
  const me = session;
  // What was handed over just now counts as on its way only from the next step on.
  await Promise.resolve();
  if (!beingKept()) return me === session;
  const late = performance.now() + splitterDefaults.keepWaitMs, note = setTimeout(() => toast('One moment: the last change is still being kept in the browser.'), 400);
  while (me === session && beingKept() && performance.now() < late) await new Promise<void>((next) => {
    const done = (): void => { stop(); clearTimeout(end); next(); }, stop = useModel.subscribe(done), end = setTimeout(done, late - performance.now());
  });
  clearTimeout(note);
  return me === session;
}
/** Of the model in view, and of the one that waits while another is opened: what is kept in no store yet. */
const unkeptWork = (s: ModelState, of: number, good: Good | null): boolean => s.phase === 'open' && (!!s.handSteps?.back || (of === session && cuttingPlan()) || ((s.keeping || s.unsaved || !s.id) && changed(s, of, good)));
outstanding.push(() => unkeptWork(get(), session, goodOf(session)) || (!!before && unkeptWork(before.state, before.session, before.good)));
/** Ends the model in view, or the opening of one: then the model that was open before comes back. */
function giveUp(): void {
  clearTimeout(looking);
  const s = get();
  if (s.phase === 'open' && !s.id && !s.unsaved) closedEarly = goodOf(session) ?? goodNow();
  desk?.end();
  readingSize = null;
  if (resizing) { resizing.desk.end(); retire(resizing.session); }
  resizing = null;
  const back = s.phase === 'opening' ? before : null, ended = session;
  before = null;
  if (!back) lastLook = null;
  lastGood = back?.good ?? null;
  if (aside && aside.session !== back?.session) aside = null;
  // Closed while a plan was being cut: the model from before the cut is held no longer.
  if (operation && operation.session !== back?.session) operation = null;
  desk = back?.desk ?? null;
  session = back?.session ?? ++lastSession;
  opening = back?.opening ?? session;
  resizeFile = back?.resizeFile ?? null;
  if (back) source = back.source;
  retire(ended);
  ready = null;
  asked++;
  // A loop that was still being worked out when the model was left: its answer is gone.
  // So are places still being found to show: no answer comes for them any more.
  const marksGone = !!back?.state.marking && back.state.places === null;
  // The brushes were closed when the other model was begun: Undo is that of the model again.
  set(back ? { ...back.state, handSteps: null, finding: null, inView: s.inView, around: back.state.around && { area: back.state.around.area, fresh: back.state.around.fresh }, ...(marksGone && { marking: null }) } : NOTHING);
  if (back?.state.plane && !back.state.places) void look();
  // Nor for the line through the dots: the one shown may be for dots as they were before.
  if (back?.state.dots && !seamFits(back.state.dots)) redrawSeam();
}
let closing: Promise<void> | null = null;
/** Closes the model in view, at once unless its last change is still being kept: when that fails, it is asked first. */
export async function closeModel(): Promise<void> {
  if (get().phase === 'open') keepPlan();
  if (beingKept()) return (closing ??= beenKept().then((same) => { if (same) closeNow(); }).finally(() => { closing = null; }));
  closeNow();
}
function closeNow(): void {
  if (get().phase !== 'open' || mayLose()) giveUp();
}
/** Closes it because it is deleted from the list: there is nothing left to ask about. */
export const closeDeleted = (): void => giveUp();
/** Puts a design in view. The model stays open in its tab. */
export const leaveModel = (): void => set({ inView: false });
export const showModel = (): void => set({ inView: true });

/* ------------------------------------------------------------------ the cut */

const partOf = ({ key, volumeMm3, min, max, picture, cutCheck }: PartData, way: Vec3, number: number): ModelPart => ({ key, volumeMm3, min, max, shape: picture, way, number, ...(cutCheck && { cutCheck }) });
/** What a part is called where it is handed on: the model's own name when it is all there is, unless it is what is left of a split and has a name. */
export const calledAs = (s: Pick<ModelState, 'names' | 'now' | 'name'>, p: ModelPart): string => (s.now.parts.length > 1 || (s.names[p.key] && deletedOf(s.now.cuts).length) ? partNamed(s, p) : s.name);
export const partNamed = (s: Pick<ModelState, 'names' | 'now'>, p: ModelPart): string => s.names[p.key] ?? (s.now.parts.length < 2 ? 'Whole model' : `Part ${p.number}`);
export const selectedPart = (s: ModelState): ModelPart | undefined => s.now.parts.find((p) => p.key === s.selected);

export const WAYS: Record<'side' | 'front' | 'flat', Vec3> = { side: [1, 0, 0], front: [0, 1, 0], flat: [0, 0, 1] };
export function aim(normal: Vec3, share = 0.5): void {
  const p = selectedPart(get());
  if (!p) return;
  const [lo, hi] = reach(p, normal), mid = p.min.map((v, k) => (v + p.max[k]!) / 2) as Vec3, by = lo + share * (hi - lo) - dot(mid, normal);
  setPlane({ normal, point: mid.map((v, k) => v + by * normal[k]!) as Vec3 });
}

let looking = 0;
/** The model a cut is being made in: what was set up for it stays until it is done. */
let cutting = -1;
const isCutting = (): boolean => cutting === session;
/** Moves the cut. Where it goes through is worked out as soon as it stays still. */
export function setPlane(plane: Plane | null): void {
  if (correcting()) return;
  if (isCutting()) return;
  asked++;
  set({ ...IDLE, plane });
  clearTimeout(looking);
  if (plane) looking = window.setTimeout(() => void look(), splitterDefaults.lookAfterMs);
}
export const drawCut = (): void => {
  if (correcting()) return;
  asked++;
  set({ ...IDLE, drawing: true });
};

/* ------------------------------------------------------------------ a seam drawn dot by dot */

/** Starts drawing a seam: each click puts a dot on the part, joined to the last one along its skin. */
export function startDots(): void {
  if (correcting()) return;
  if (get().busy) return;
  asked++;
  drag = null;
  set({ ...IDLE, dots: { part: null, points: [], closed: false, groove: false, snap: true, seam: null } });
  // The part that is meant, most likely: it is made ready while the hand goes to it.
  const { now, selected } = get(), part = now.parts.length === 1 ? now.parts[0]!.key : selected;
  if (part) void ask((a) => a.readyEdges(part)).catch(() => undefined);
}
/** The plan that waits while the line of one of its cuts is changed, unless the model has changed since. */
const waitingPlan = (): PlanState | null => { const p = get().dots?.plan; return p && p.now === get().now ? p.state : null; };
/** Gives up drawing. Dots of a planned cut are dropped, and the plan is there again as it was. */
export function stopDots(): void {
  if (!get().dots) return;
  asked++;
  drag = null;
  const plan = waitingPlan(), ofParts = get().dots!.plan?.drag;
  set({ dots: null, dotEdit: null, problem: null, ...(plan && { plan }) });
  // The seam of finished parts: they come back as they were.
  if (ofParts) dropPlan();
}
/**
 * Seams are worked out one after the other, and only for the newest dots: while one is worked out, edits made meanwhile wait for it, then
 * the newest of them is worked out. `seamWork` is done when the line shown is the one for the dots there are now.
 */
let seamWork: Promise<void> | null = null, seamAgain = false;
/** What each line was worked out for. Dots may have changed since, also in another file opened meanwhile. */
const seamMade = new WeakMap<SeamData, { part: string; points: Vec3[]; closed: boolean; groove: boolean; snap: boolean; follow: string }>();
/** While it is drawn the line snaps as a whole; a closed one goes through its dots, which lie on the edges already. */
const snaps = (d: { closed: boolean; snap?: boolean }): boolean => !!d.snap && !d.closed;
/** Dots that were put beside an edge on purpose, with Alt held. */
const freeDots = new WeakSet<Vec3>();
/** Of the seam of a finished joint: which of its points were moved, and which of those stay off the edges, as all do without Snap to edges. Empty: none was, or the line goes behind something, as it was drawn. */
const followOf = (d: NonNullable<ModelState['dots']>): ('no' | 'yes' | 'free')[] => {
  const start = d.plan?.drag && d.closed && !d.groove && !legsBehind(d.points).length ? d.plan.start.points : null, moved = start ? d.points.map((p) => (start.includes(p) ? 'no' as const : !d.snap || freeDots.has(p) ? 'free' as const : 'yes' as const)) : [];
  return moved.some((m) => m !== 'no') ? moved : [];
};
/** Where each point was before it was moved. Null: it was put in since. */
const movedFrom = (d: NonNullable<ModelState['dots']>): (Vec3 | null)[] => { const start = d.plan!.start.points, same = start.length === d.points.length; return d.points.map((p, i) => (start.includes(p) ? p : same ? start[i]! : null)); };
/** How long the worker took for the last line along the edges, ms: while a dot is dragged it is asked for at once only when that is quick. */
let followMs = 0;
async function followed(part: string, d: NonNullable<ModelState['dots']>, moved: ('no' | 'yes' | 'free')[]): Promise<SeamData> {
  const since = performance.now(), seam = await ask((a) => a.followed(part, d.points, moved, movedFrom(d)));
  followMs = performance.now() - since;
  return seam;
}
/** The line shown is the one for the dots, open or closed and along grooves or not, as they are. */
function seamFits(d: NonNullable<ModelState['dots']>): boolean {
  const m = d.seam && seamMade.get(d.seam);
  return !!m && m.points === d.points && m.closed === d.closed && m.groove === d.groove && m.snap === snaps(d) && m.follow === followOf(d).join() && m.part === d.part;
}
/** The dots the line shown was worked out for: which gap of it was clicked is told by these. */
export const seamDots = (d: NonNullable<ModelState['dots']>): Vec3[] => (d.seam && seamMade.get(d.seam)?.points) ?? d.points;
/** Where the dots are shown, x, y, z one after the other: on the line, when that was snapped to an edge beside them. */
export const dotsAt = (d: NonNullable<ModelState['dots']>): Float32Array => {
  const at = snaps(d) ? d.seam?.at : undefined, was = at && seamMade.get(d.seam!)?.points;
  // While the line for one more dot is worked out, those it was shown for stay where they are on it.
  return Float32Array.from(d.points.flatMap((p) => { const i = was ? was.indexOf(p) : -1; return i < 0 ? (snaps(d) && onLine.get(p)) || p : [at![3 * i]!, at![3 * i + 1]!, at![3 * i + 2]!]; }));
};
/** Where a dot was shown on a line on the edges. There it stays, whatever is drawn after it; one that is moved is another dot. */
const onLine = new WeakMap<Vec3, Vec3>();
const lieAt = (points: readonly Vec3[]): (Vec3 | null)[] => points.map((p) => onLine.get(p) ?? null);
/** Look behind is on: only skin that faces the viewer is clicked. Asked when the click is made, not when its turn comes. */
const frontOnly = (): boolean => !!viewOfModel.view?.looksBehind?.();
/** Whether the hand sees this place of a part. Without a view every place will do. */
const seen = (part: string, at: Vec3): boolean => viewOfModel.view?.seesPlace?.(part, at) ?? true;
/** Dots that came with a second edge taken by hand: between two of them the line stays on it. One that is moved is another dot. */
const onSecond = new WeakSet<Vec3>();
const heldLegs = (points: readonly Vec3[], closed: boolean): number[] => points.flatMap((p, i) => { const q = points[closed ? (i + 1) % points.length : i + 1]; return q && onSecond.has(p) && onSecond.has(q) ? [i] : []; });
/** Dots from which the line goes on behind something that is grown together with the part, to the next dot. */
const goesOn = new WeakSet<Vec3>();
export const legsBehind = (points: readonly Vec3[]): number[] => points.flatMap((p, i) => (goesOn.has(p) ? [i] : []));
/** The line from this dot to the next goes behind what stands in the way, or over it again. One step to take back. */
export function goBehind(leg: number, on: boolean): void {
  const of = get().dots?.points;
  editDots(() => {
    const d = get().dots, p = d?.points[leg];
    if (!d || !p || d.points !== of || goesOn.has(p) === on) return;
    // Another dot at the same place, so that Undo gives the one from before back.
    const q: Vec3 = [...p];
    firstPlace.set(q, dotId(p));
    if (onSecond.has(p)) onSecond.add(q);
    const lies = onLine.get(p);
    if (lies) onLine.set(q, lies);
    if (on) goesOn.add(q);
    changeDots({ ...loopOf(d), points: d.points.map((o) => (o === p ? q : o)) }, null);
  });
}
/** The line goes along the second edge shown beside it, number `k`: dots on that take the place of those beside it. One step to take back. */
export function takeOther(k: number): void {
  const shown = get().dots?.seam, o = shown?.others?.[k], of = shown && seamMade.get(shown)?.points;
  if (o) editDots(() => {
    const d = get().dots;
    // Only one shown for the dots as they are.
    if (!d || d.closed || d.points !== of) return;
    for (const p of o.dots) onSecond.add(p);
    changeDots({ ...loopOf(d), points: [...d.points.slice(0, o.from), ...o.dots, ...d.points.slice(o.to)] }, null);
  });
}
/** The line to the pointer while an open line is drawn: one is worked out at a time, always for where the pointer is last. `part` empty: the pointer is not on it. */
let aimedAt: { part: string; from: Vec3; way: Vec3; front: boolean } | null = null, aiming = false, /** How often the pointer left: a line asked for before that is not shown any more. */ aimLeft = 0;
export function aimDot(part: string, from: Vec3, way: Vec3): void {
  const d = get().dots, on = !!d?.part && part === d.part && !d.closed && d.points.length > 0 && !get().busy;
  aimedAt = on ? { part, from, way, front: frontOnly() } : null;
  if (!on) { aimLeft++; return void viewOfModel.view?.setAim(null); }
  if (!aiming) void followAim();
}
async function followAim(): Promise<void> {
  aiming = true;
  const me = session;
  try {
    while (aimedAt) {
      const { part, from, way, front } = aimedAt, d = get().dots, left = aimLeft;
      aimedAt = null;
      if (!d || d.part !== part || d.closed) return;
      const to = (there: boolean): Promise<Float32Array | null> => ask((a) => a.aimed(part, d.points, from, way, !!d.snap, d.groove, lieAt(d.points), front, there));
      let line = await to(false);
      // As the dot put there then: not onto an edge that cannot be seen.
      if (line && d.snap && !seen(part, [...line.slice(-3)] as Vec3)) line = await to(true);
      const now = get().dots;
      if (me !== session) return;
      // A dot was put down meanwhile: the next move draws it from there.
      if (left === aimLeft && now?.points === d.points && !now.closed) viewOfModel.view?.setAim(line);
    }
  } catch { viewOfModel.view?.setAim(null); } finally { aiming = false; }
}
function redrawSeam(): void {
  if (seamWork) return void (seamAgain = true);
  const me = session;
  seamWork = (async () => {
    do {
      if (me !== session) return;
      seamAgain = false;
      const d = get().dots;
      if (!d) return;
      if (!d.part || d.points.length < 2) { set({ dots: { ...d, seam: null } }); continue; }
      const { part, points, closed, groove } = d, snap = snaps(d), follow = followOf(d);
      try {
        const seam = follow.length ? await followed(part, d, follow) : await ask((a) => (snap ? a.snapped(part, points, heldLegs(points, false), legsBehind(points), lieAt(points)) : a.seam(part, points, closed, groove, legsBehind(points))));
        seamMade.set(seam, { part, points, closed, groove, snap, follow: follow.join() });
        if (snap && seam.at) points.forEach((p, i) => { if (!onLine.has(p)) onLine.set(p, [seam.at![3 * i]!, seam.at![3 * i + 1]!, seam.at![3 * i + 2]!]); });
        const now = get().dots;
        if (me !== session || !now) return;
        if (now.points === points && now.closed === closed && now.groove === groove && snaps(now) === snap && followOf(now).join() === follow.join() && now.part === part) set({ dots: { ...now, seam } });
        else seamAgain = true;
      } catch (e) {
        if (me !== session) return;
        // The line still shown is for other dots: it must not be cut along.
        const now = get().dots;
        set({ problem: words(e), ...(now && { dots: { ...now, seam: null } }) });
      }
    } while (seamAgain);
  })().finally(() => {
    seamWork = null;
    // Asked for by another model while the line of this one was worked out.
    if (seamAgain) { seamAgain = false; redrawSeam(); }
  });
}
/** Clicks and keys while drawing dots happen in the order they were given: a dot takes a moment to find on the skin. */
let dotLine: Promise<void> = Promise.resolve();
const inOrder = (job: () => void | Promise<void>): void => {
  const me = session;
  dotLine = dotLine.then(() => (me === session ? job() : undefined)).catch((e: unknown) => { if (me === session) set({ problem: words(e) }); });
};
/** An edit to the dots; none while a dot is being dragged, which is an edit of its own. */
const editDots = (job: () => void | Promise<void>): boolean => {
  if (dragLive()) return false;
  inOrder(job);
  return true;
};
/** Every dot is told by the first place it had: its number may change, and its place when it is dragged, before an edit gets its turn. */
const firstPlace = new WeakMap<Vec3, Vec3>();
const dotId = (p: Vec3): Vec3 => firstPlace.get(p) ?? p;
const numberOf = (points: readonly Vec3[], id: Vec3 | null): number => (id ? points.findIndex((p) => dotId(p) === id) : -1);
/** What the assistant and the tests wait for: every edit to the dots given so far is made. */
export const dotsDone = (): Promise<void> => dotLine;
const loopOf = (d: NonNullable<ModelState['dots']>): DotLoop => ({ part: d.part, points: d.points, closed: d.closed, snap: !!d.snap, groove: d.groove });
/** The steps of the dots there are now; none for dots that were put down some other way. */
function editNow(): NonNullable<ModelState['dotEdit']> {
  const { dots, dotEdit } = get();
  return dotEdit && dots && dotEdit.of === dots.points ? dotEdit : { ...NO_HISTORY, chosen: null, of: dots?.points ?? [] };
}
/** The dots become `next`; with `step`, as one edit that can be taken back. */
function changeDots(next: DotLoop, chosen: number | null, step = true, line = true, /** The dots as they were before. */ from?: DotLoop): void {
  const d = get().dots;
  if (!d) return;
  const e = editNow(), before = from ?? loopOf(d), history = step && (!same(before, next) || legsBehind(d.points).join() !== legsBehind(next.points).join()) ? recorded(e, before) : { past: e.past, future: e.future };
  set({ problem: null, ...(next.part && { selected: next.part }), dots: { ...d, ...next, seam: next.points.length < 2 ? null : d.seam }, dotEdit: { ...history, chosen: chosen !== null && chosen < next.points.length ? chosen : null, of: next.points } });
  if (line) redrawSeam();
}
const CLOSED = 'The loop is closed. Drag a dot to move it. Click the line to add a dot. Right-click a dot to take it away.';
/** Two dots nearer than this are one. */
const SAME_PLACE_MM = 0.3;
/** A click on a part while drawing dots: a dot where it meets the skin. */
async function addDot(part: string, from: Vec3, way: Vec3, front: boolean): Promise<void> {
  const d = get().dots, me = session;
  if (!d) return;
  if (d.closed) return set({ problem: CLOSED });
  if (d.part && d.part !== part) return set({ problem: `The dots are on ${partNamed(get(), get().now.parts.find((p) => p.key === d.part)!)}. Put the next one there too, or start again.` });
  const at = await placeOn(part, from, way, d, front, [d.points.at(-1), undefined]);
  const now = get().dots;
  // Meanwhile its part may have been hidden.
  if (me !== session || !now || !at || (now.part && now.part !== part) || now.closed || get().hidden.includes(part)) return;
  // The click was for a dot that was still on its way there when it was made: that one is meant, not another on top of it.
  const there = now.points.findIndex((p) => Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) < SAME_PLACE_MM);
  if (there >= 0) return chooseDot(there);
  changeDots(added(loopOf(now), part, at), null);
}
export const undoDot = (): void => void editDots(dropDot);
function dropDot(): void {
  const d = get().dots;
  if (!d?.points.length) return;
  changeDots(lastRemoved(loopOf(d)), null);
}
/** Joins the last dot back to the first: a loop around the part. */
export const closeDots = (): void => void editDots(shutDots);
async function shutDots(): Promise<void> {
  const d = get().dots;
  if (!d || d.closed) return;
  const next = shut(loopOf(d));
  if (!next) return set({ problem: 'Put at least three dots around the part before closing the loop.' });
  await tidied(next);
}
/** Of a loop that was made tidy: the dots as they were drawn. */
const asDrawn = new WeakMap<Vec3[], Vec3[]>();
/** The edge can start a little before the first dot and have different spacing.
 * Walk the drawn loop in order, projecting onto its segments near each new point. */
function lostView(before: Vec3[], after: Vec3[], visible: (q: Vec3) => boolean): boolean {
  const n = before.length;
  if (!n) return false;
  const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const distance = (a: Vec3, b: Vec3): number => Math.hypot(...minus(a, b));
  const near = (i: number, q: Vec3): Vec3 => {
    const a = before[i % n]!, v = minus(before[(i + 1) % n]!, a);
    const t = Math.min(1, Math.max(0, dot(minus(q, a), v) / (dot(v, v) || 1)));
    return [a[0] + t * v[0], a[1] + t * v[1], a[2] + t * v[2]];
  };
  let i = n;
  const hidden = (q: Vec3): boolean => {
    while (i < 2 * n && distance(q, before[(i + 1) % n]!) < distance(q, before[i % n]!)) i++;
    if (visible(q)) return false;
    const a = near(i - 1, q), b = near(i, q);
    if (distance(a, b) < 1e-9) {
      // At a corner both projections can land on the silhouette. Match the
      // side of the corner along the tangent instead of testing the vertex.
      const center = before[i % n]!, tangent = minus(before[(i + 1) % n]!, before[(i - 1) % n]!);
      const t = dot(minus(q, center), tangent) / (dot(tangent, tangent) || 1);
      return visible(center.map((v, k) => v + t * tangent[k]!) as Vec3);
    }
    return visible(distance(q, a) < distance(q, b) ? a : b);
  };
  // Measure consecutive newly hidden line, including a run across the closing point.
  let run = 0, start = 0, first = true;
  for (const [k, a] of after.entries()) {
    const b = after[(k + 1) % after.length]!, length = distance(a, b);
    const steps = Math.ceil(length / 0.25);
    for (let j = 0; j < steps; j++) {
      const t = (j + 0.5) / steps;
      const q = a.map((v, axis) => v + t * (b[axis]! - v)) as Vec3;
      if (hidden(q)) {
        run += length / steps;
        if (run >= 1) return true;
      } else {
        if (first) start = run;
        first = false;
        run = 0;
      }
    }
  }
  return start + run >= 1;
}
/** The dots become this closed loop, with Snap to edges made tidy first: one step, so that undo gives the line back as it was drawn. */
async function tidied(next: DotLoop, from?: DotLoop): Promise<void> {
  const me = session, was = get().dots;
  if (!was?.snap || !next.part || get().hidden.includes(next.part)) return changeDots(next, null, true, true, from);
  const part = next.part;
  let points = next.points;
  try {
    const tidy = await ask((a) => a.tidyLoop(part, next.points, heldLegs(next.points, true), legsBehind(next.points), lieAt(next.points)));
    if (!get().hidden.includes(part)) {
      points = tidy.dots;
      for (const i of tidy.behind ?? []) if (points[i]) goesOn.add(points[i]);
    }
    // Made tidy once more, after it was turned off and on: still those that were put by hand.
    if (points !== next.points) asDrawn.set(points, asDrawn.get(next.points) ?? next.points);
  } catch {
    // Nothing to tidy it by: the line stays as it was drawn.
  }
  const now = get().dots;
  if (me !== session || !now || now.points !== was.points || now.part !== was.part) return;
  if (get().hidden.includes(part)) points = next.points;
  if (points !== next.points && now.snap && viewOfModel.view?.seesPlace) {
    // Keep deliberate jumps in each fit. Other segments still need checking.
    const fit = (dots: Vec3[]) => ask((a) => a.seam(part, dots, true, now.groove, legsBehind(dots)));
    const tidy = await fit(points);
    if (me !== session || get().dots?.points !== was.points) return;
    const visible = (q: Vec3): boolean => seen(part, q);
    const line = (seam: SeamData): Vec3[] => Array.from({ length: seam.line.length / 3 }, (_, i) =>
      [seam.line[i * 3]!, seam.line[i * 3 + 1]!, seam.line[i * 3 + 2]!]);
    const moved = line(tidy);
    const drawn = points.every(visible) && moved.every(visible) ? null : await fit(next.points);
    const current = get().dots;
    if (me !== session || current?.points !== was.points || current.part !== was.part) return;
    if (current.snap && !get().hidden.includes(part)) {
      let seam = tidy;
      if (drawn && lostView(line(drawn), moved, visible)) {
        points = next.points;
        seam = drawn;
        toast('Moving this line to the edge would hide part of it. The line follows your dots.', 'info');
      }
      seamMade.set(seam, { part, points, closed: true, groove: now.groove, snap: false, follow: '' });
      changeDots({ ...next, points, groove: now.groove }, null, true, false, from);
      set({ dots: { ...get().dots!, seam } });
      return;
    }
    points = next.points;
  }
  // Turned off while it was made tidy: closed as it was drawn.
  changeDots({ ...next, points: get().dots?.snap ? points : next.points, snap: !!get().dots?.snap, groove: now.groove }, null, true, true, from);
}
/** Counts the choices of a dot by hand: a drag that is still on its way to its last place does not take one made since back. */
let choices = 0;
/** Chooses a dot, to take it away with Delete; null chooses none. */
export function chooseDot(i: number | null): void {
  const d = get().dots;
  if (!d) return;
  choices++;
  set({ dotEdit: { ...editNow(), chosen: i !== null && i >= 0 && i < d.points.length ? i : null } });
}
/** Takes the dot that is number `i` now away. `next`: the one that then has its number is chosen, or the one before it. False: not taken up. */
export function deleteDot(i: number, next = false): boolean {
  const p = get().dots?.points[i], id = p && dotId(p);
  if (!id) return false;
  return editDots(() => {
    const d = get().dots, at = d ? numberOf(d.points, id) : -1;
    if (d && at >= 0) changeDots(removed(loopOf(d), at), next && d.points.length > 1 ? Math.min(at, d.points.length - 2) : null);
  });
}
/** Takes away the chosen dot, or else the last one. */
export function deleteChosenDot(): void {
  const c = editNow().chosen;
  if (c === null) undoDot();
  else deleteDot(c);
}
/** A click on the line after dot `gap` of the dots it was worked out for (`seamDots`): a new dot there, where the click meets the skin. */
export function insertDot(gap: number, part: string, from: Vec3, way: Vec3): void {
  const was = get().dots;
  if (!was || was.part !== part) return;
  const shown = seamDots(was), before = shown[gap], after = shown[gap + 1], front = frontOnly();
  if (!before) return;
  editDots(async () => {
    const d = get().dots, me = session;
    if (!d || d.part !== part || numberOf(d.points, dotId(before)) < 0) return;
    const k = numberOf(d.points, dotId(before)), at = await placeOn(part, from, way, d, front, [d.points[k], d.points[k + 1]]);
    const now = get().dots;
    if (me !== session || !now || !at || now.part !== part || get().hidden.includes(part)) return;
    const first = numberOf(now.points, dotId(before)), end = after ? numberOf(now.points, dotId(after)) : now.points.length;
    if (first < 0) return;
    // Dots put into the same gap a moment ago: between the two where it makes the way least longer.
    const far = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let to = first, least = Infinity;
    for (let i = first; i < end; i++) {
      const a = now.points[i]!, b = now.points[(i + 1) % now.points.length]!, more = far(a, at) + far(at, b) - far(a, b);
      if (more < least) [to, least] = [i, more];
    }
    changeDots(inserted(loopOf(now), to, at), to + 1);
  });
}
/**
 * A dot dragged along the skin: it goes to where the ray meets the part, the newest place only while the worker is still finding the last.
 * The whole drag is one edit, taken back in one step. `part` empty: let go off the part, where the dot last was. The line is worked out
 * when the dot rests or is let go.
 */
interface Drag { me: number; index: number; id: Vec3; before: DotLoop | null; aim: { part: string; from: Vec3; way: Vec3; free: boolean; front: boolean } | null; done: boolean; going: boolean; /** `choices` when it began. */ choice: number; /** Given up: the dot goes back. */ back?: true }
let drag: Drag | null = null, resting: ReturnType<typeof setTimeout> | undefined;
/** The dot rests this long, ms, before the line is worked out for where it is. */
const REST_MS = 150;
/** What is chosen as a drag goes on: its dot, unless another choice was made since it began. */
const chosenIn = (mine: Drag, i: number): number | null => (mine.choice === choices ? i : editNow().chosen);
const dragLive = (): boolean => !!drag && !drag.done && drag.me === session && !!get().dots;
/** `free`: it is not to go to an edge, nor the line beside it. */
export function dragDot(index: number, part: string, from: Vec3, way: Vec3, done: boolean, free = false): void {
  const { dots: d, dotEdit, busy } = get();
  if (!d) return void (drag = null);
  if (busy) {
    // Something else began: the dot stays where it is now, as a step that can be taken back.
    if (drag && !drag.done) {
      drag.done = true;
      goDrag(drag);
    }
    return;
  }
  // A drag from another model, or of dots that were since put down anew by code, is over.
  if (drag && (drag.me !== session || (dotEdit?.of !== d.points && numberOf(d.points, drag.id) < 0))) drag = null;
  if (drag && !drag.done && drag.index !== index) {
    drag.done = true;
    goDrag(drag);
  }
  // A drag that has been let go may still be on its way to its last place: the next one is a drag, and a step, of its own.
  if (!drag || drag.done) {
    const p = d.points[index];
    if (!p) return;
    drag = { me: session, index, id: dotId(p), before: null, aim: null, done: false, going: false, choice: choices };
  }
  if (part === d.part) drag.aim = { part, from, way, free, front: frontOnly() };
  drag.done ||= done;
  goDrag(drag);
}
const threes = (l: ArrayLike<number>): Vec3[] => Array.from({ length: l.length / 3 }, (_, i) => [l[3 * i]!, l[3 * i + 1]!, l[3 * i + 2]!] as Vec3);
/** A second finger turns the view: the dot that the first one held is where it was, to the last digit, and nothing is there to be taken back. */
export function dragBack(): void {
  if (!drag || drag.done) return;
  Object.assign(drag, { aim: null, done: true, back: true });
  goDrag(drag);
}
/** Told when a dot was let go in another place (`seamDrag.ts`). */
export const letGo: { now?: () => void } = {};
/** A dot is held, or on its way to where it was let go. */
export const holdsDot = (): boolean => !!drag;
function goDrag(mine: Drag): void {
  if (mine.going) return;
  mine.going = true;
  inOrder(async () => {
    try {
      const first = get().dots;
      if (first) mine.before ??= loopOf(first);
      while (mine.aim) {
        const { part, from, way, free, front } = mine.aim, now = get().dots;
        mine.aim = null;
        if (!now) break;
        let at: Vec3 | null = null;
        try {
          const k = numberOf(now.points, mine.id);
          at = await placeOn(part, from, way, free ? { ...now, snap: false } : now, front, [now.points[k - 1], now.points[k + 1]]);
          // Put beside an edge on purpose: there it lies.
          if (at && free) onLine.set(at, at);
        } catch (e) {
          // This place was not found: the drag goes on with the next one.
          if (mine.me === session) set({ problem: words(e) });
        }
        const then = get().dots, i = then ? numberOf(then.points, mine.id) : -1;
        if (mine.me !== session) return;
        if (!at || !then || then.part !== part || i < 0 || get().hidden.includes(part)) continue;
        firstPlace.set(at, mine.id);
        if (free) freeDots.add(at);
        if (goesOn.has(then.points[i]!)) goesOn.add(at);
        changeDots(moved(loopOf(then), i, at), chosenIn(mine, i), false, false);
        // At once, through the dots; the one on the skin follows when the dot rests. No cut is made along this one (`seamFits`).
        const next = get().dots;
        if (next?.closed && next.seam && next.points !== then.points) {
          const line = Float32Array.from(liveLine(threes(next.seam.line), then.points, next.points).flat()), follow = followOf(next);
          const on = follow.length && followMs < splitterDefaults.seamDrag.quickMs ? await followed(part, next, follow).then((q) => q.line, () => line) : await ask((a) => a.ontoSkin(part, line)).catch(() => line), shown = get().dots;
          if (mine.me !== session) return;
          if (shown?.seam && shown.points === next.points && shown.seam === next.seam) set({ dots: { ...shown, seam: { ...shown.seam, line: on, live: true } } });
        }
        clearTimeout(resting);
        // An open line follows the dot; one that is closed is checked as a cut each time, so that waits for a rest.
        if (then.closed) resting = setTimeout(() => { if (mine.me === session) redrawSeam(); }, REST_MS);
        else redrawSeam();
      }
    } finally {
      mine.going = false;
      if (mine.done) endDrag(mine);
    }
  });
}
/** The drag as one step: from the dots before it to the dots now. */
function endDrag(mine: Drag): void {
  if (drag === mine) drag = null;
  const end = get().dots, i = end ? numberOf(end.points, mine.id) : -1;
  if (mine.me !== session || !end || i < 0 || !mine.before || same(mine.before, loopOf(end))) return;
  clearTimeout(resting);
  if (mine.back) {
    set({ dots: { ...end, ...mine.before }, dotEdit: { ...editNow(), of: mine.before.points } });
    return redrawSeam();
  }
  set({ dotEdit: { ...recorded(editNow(), mine.before), chosen: chosenIn(mine, i), of: end.points } });
  redrawSeam();
  letGo.now?.();
}
/** Takes the last edit to the dots back. */
export const undoDots = (): void => void editDots(() => stepDots(undone));
/** Makes the edit taken back again. */
export const redoDots = (): void => void editDots(() => stepDots(redone));
function stepDots(how: typeof undone): void {
  const d = get().dots;
  if (!d) return;
  const r = how(editNow(), loopOf(d));
  if (!r) return;
  set({ problem: null, ...(r.dots.part && { selected: r.dots.part }), dots: { ...d, ...r.dots, seam: r.dots.points.length < 2 ? null : d.seam }, dotEdit: { ...r.history, chosen: null, of: r.dots.points } });
  redrawSeam();
}
/** Whether there is an edit to the dots to take back (`back`) or to make again (`forth`). */
export function dotSteps(s: Pick<ModelState, 'dots' | 'dotEdit'>): { back: boolean; forth: boolean } {
  const e = s.dotEdit && s.dots && s.dotEdit.of === s.dots.points ? s.dotEdit : null;
  return { back: !!e?.past.length, forth: !!e?.future.length };
}
/** Snap to edges on or off. Turned on for a loop that is closed, it makes that tidy; off, the line goes through the dots as they are. */
export function snapToEdges(on: boolean): void {
  const d = get().dots;
  if (!d) return;
  // The seam of a finished joint keeps its points: only the line beside those that were moved is another.
  const tidy = on && d.closed && !d.plan?.drag, was = { snap: !!d.snap, groove: d.groove }, other = was.snap !== on || was.groove;
  // One step to take back, together with what it does to a closed loop.
  set({ dots: { ...d, groove: false, snap: on }, ...(other && !tidy && !d.plan?.drag && d.points.length > 0 && { dotEdit: { ...recorded(editNow(), loopOf(d)), chosen: null, of: d.points } }) });
  if (tidy) editDots(() => { const now = get().dots; return now?.closed ? tidied(loopOf(now), { ...loopOf(now), ...was }) : undefined; });
  else redrawSeam();
}
/**
 * Where a click meets the part. With Snap to edges a dot of a closed line is moved onto an edge right beside it, and of an open one it is kept where it lies on the
 * line then (`onLine`), between the dots `beside` it; neither onto an edge that cannot be seen from here.
 */
async function placeOn(part: string, from: Vec3, way: Vec3, d: NonNullable<ModelState['dots']>, front: boolean, beside: readonly [Vec3 | undefined, Vec3 | undefined]): Promise<Vec3 | null> {
  const there = (): Promise<Vec3 | null> => ask((a) => a.seamDot(part, from, way, d.groove, front));
  if (!d.snap) return there();
  if (d.closed) { const at = await ask((a) => a.edgeDot(part, from, way, front)); return !at || seen(part, at) ? at : there(); }
  const by = (p: Vec3 | undefined): DotPlace | null => (p ? { dot: p, on: onLine.get(p) ?? null } : null), r = await ask((a) => a.snappedDot(part, from, way, [by(beside[0]), by(beside[1])], front));
  if (r) onLine.set(r.at, seen(part, r.on) ? r.on : r.at);
  return r?.at ?? null;
}
/** The closed line for the dots as they are now, once it is worked out; null, and said why, when there is none. */
async function lineReady(me: number): Promise<(NonNullable<ModelState['dots']> & { part: string; seam: SeamData }) | null> {
  await dotLine;
  // Only the line for the dots as they are now: not as they were a moment ago, nor before another file was opened and closed.
  while (seamWork) await seamWork;
  const old = get().dots;
  if (me === session && old?.seam && !seamFits(old)) {
    redrawSeam();
    while (seamWork) await seamWork;
  }
  const { dots: d } = get();
  if (me !== session || !d?.part || !d.seam || get().busy) return null;
  const problem = !seamFits(d) ? 'The line is not ready yet. Try again in a moment.' : !d.seam.closed ? 'Close the loop first: press Enter or Close the loop.' : null;
  if (problem) return set({ problem }), null;
  return { ...d, part: d.part, seam: d.seam };
}
/**
 * Puts dots on the line of a cut of the plan, to change it as one drawn by hand (CX-45b). The plan waits: `keepPlanLine` puts the line
 * into it, `stopDots` leaves the cut as it was. Nothing is cut.
 */
export async function editPlanLine(index: number, edge = 0, ofParts = false): Promise<void> {
  const plan = get().plan, item = plan?.items[index], me = session, mine = ++asked;
  if (!plan || !item || plan.edit || get().busy) return;
  if (item.locked) return set({ problem: 'This part is locked. Unlock it to change it.' });
  const area = !lineCan(item);
  if (area && (!item.on || !item.object || item.band || item.kind === 'plane')) throw new Error('Take this part into the plan first.');
  set({ finding: 'Putting dots on its line…', problem: null });
  try {
    if (area) {
      const { dots, edges } = await ask((a) => a.planEdgeDots(plan.part, item.object, edge)), now = get().plan;
      if (me !== session || mine !== asked || !now || now.items !== plan.items || now.edit) return void (me === session && now && set({ finding: null }));
      const points = dots.map((p) => [...p] as Vec3);
      drag = null;
      set({ ...IDLE, selected: plan.part, dots: { part: plan.part, points, closed: true, groove: false, snap: true, seam: null, plan: { state: now, index, edge, edges, ...(ofParts && { drag: true as const }), now: get().now, start: { points, groove: false } } } });
      return redrawSeam();
    }
    const start = item.drawn ?? { points: (await ask((a) => a.planDots(plan.part, { ...(item.plane && { plane: item.plane }), ...(item.edge && { edge: { loop: seamLines(item)[0]!.loop } }) }))).dots, groove: false };
    // The plan is drawn anew and its rows light up meanwhile: only a change to what is in it leaves the line where it was.
    const now = get().plan;
    if (me !== session || mine !== asked || !now || now.items !== plan.items || now.edit) return void (me === session && now && set({ finding: null }));
    const { lit, ...unlit } = now, state = lit ? unlit : now;
    // Told apart by their arrays: each time new ones, so that no edit made before belongs to them.
    const points = start.points.map((p) => [...p] as Vec3);
    drag = null;
    set({ ...IDLE, selected: plan.part, dots: { part: plan.part, points, closed: true, groove: start.groove, ...(ofParts && { snap: true }), seam: null, plan: { state, index, ...(ofParts && { drag: true as const }), now: get().now, start: { points, groove: start.groove } } } });
    redrawSeam();
  } catch (e) {
    if (me === session && mine === asked) set({ finding: null, problem: words(e) });
  }
}
/** Draws round what should be a part of its own, dot by dot; the plan waits, and `keepPlanLine` puts the part into it. */
export function drawPlanPart(): void {
  const plan = get().plan;
  if (!plan || plan.edit || get().busy) return;
  asked++;
  drag = null;
  set({ ...IDLE, selected: plan.part, dots: { part: null, points: [], closed: false, groove: false, snap: true, seam: null, plan: { state: plan, index: -1, now: get().now, start: { points: [], groove: false } } } });
}
/** The line through the dots becomes that of the planned cut they were put on: flat when it lies flat, or else along the line itself. */
export async function keepPlanLine(): Promise<void> {
  const me = session;
  if (!get().dots?.plan) return;
  const d = await lineReady(me), plan = waitingPlan();
  if (!d?.plan || !plan) return;
  const { index, start } = d.plan, item = plan.items[index];
  const loop = (points: Vec3[]): DotLoop => ({ part: d.part, points, closed: true });
  // Nothing was changed: the cut stays as it was worked out.
  if (d.groove === start.groove && same(loop(start.points), loop(d.points))) return stopDots();
  const { seam } = d, line = threes(seam.line), ofParts = !!d.plan.drag;
  if (!item || !lineCan(item)) {
    if (d.part !== plan.part) return set({ problem: 'The dots are on another part than the plan. Start again on the colored one.' });
    const waits = get().dots;
    asked++;
    drag = null;
    set({ dots: null, dotEdit: null, problem: null, plan });
    const made = await fixPlan(item ? { kind: 'line', part: index, line, ...(ofParts && { moved: seamMoved(start.points, d.points, line) ?? undefined }) } : { kind: 'own', line });
    if (me !== session) return;
    // A line that cannot be used stays, to be moved.
    if (!made) { const { problem } = get(); return set({ plan: null, dots: waits, problem }); }
    if (ofParts) return;
    if (made.at !== undefined) walkPlan(made.items[made.at]!.id);
    return;
  }
  const was = item.edge?.way ?? item.plane!.normal;
  if (!seam.plane) return set({ problem: 'This line goes round nothing that can be cut off. Move the dots further apart.' });
  // The part comes off to the same side as before.
  const plane = { normal: (dot(seam.plane.normal, was) < 0 ? seam.plane.normal.map((v) => -v) : seam.plane.normal) as Vec3, point: seam.plane.point };
  const { edge, line: _, shell: _s, standsMm3: _m, touchesMm2: _u, turned: _t, lies: _l, notFlat: _n, widest: _w, shellSeam: _c, ...rest } = item;
  // A cut that followed an edge goes on doing so. One that was flat stays flat while the line does.
  const cut = edge ? { seam: 'edge' as const, plane, edge: { ...edge, loop: ofParts ? splicedLine(seamLines(item)[0]!.loop, start.points, d.points, line) : line, flat: plane } } : seam.flat && (!ofParts || seam.unevenMm <= splitterDefaults.seamDrag.flatMm) ? { seam: 'flat' as const, plane } : { seam: 'edge' as const, plane, edge: { loop: line, way: plane.normal, offMm: 0, flat: plane } };
  const flat = ofParts ? item.bent ?? (edge ? undefined : { plane: item.plane! }) : undefined, bent = flat && bentLine(flat.line ?? null, start.points, d.points, line, flat.plane, splitterDefaults.seamDrag.easeMm);
  asked++;
  drag = null;
  set({ dots: null, dotEdit: null, problem: null, plan: stepped(plan, plan.items.map((it, i) => (i === index ? { ...rest, object: seamObject(item), ...cut, bent: flat && bent ? { ...flat, line: bent } : undefined, ...(ofParts && { dragged: true as const }), drawn: { points: d.points, groove: d.groove } } : it)), plan.items) });
}
/**
 * Cuts along the closed loop: flat, along the plane it lies on, through the place the loop goes round. The cut is set up as one drawn
 * across the model, so it can still be moved, and is cut with Cut here.
 */
export async function cutAlongSeam(): Promise<void> {
  if (get().dots?.plan) return;
  const me = session, d = await lineReady(me);
  if (!d) return;
  const { dotEdit } = get();
  if (!d.seam.flat || !d.seam.plane) {
    // Along the curve, with a flat floor behind it for the piece to stand on.
    const step = { part: d.part, seam: { dots: d.points, groove: d.groove }, cleanup: DRAWN_CLEANUP };
    asked++;
    cutting = me;
    set({ selected: d.part, busy: 'Cutting along the loop…', problem: null });
    try {
      await make(step, 0);
      if (me === session) done(step.part);
    } catch (e) {
      if (me === session) { fail(e); set({ dots: d, dotEdit }); }
    } finally {
      if (cutting === me) cutting = -1;
    }
    return;
  }
  const plane = d.seam.plane, part = d.part;
  asked++;
  set({ ...IDLE, selected: part, plane });
  const places = await ask((a) => a.places(part, plane));
  if (me !== session || get().plane !== plane) return;
  // The place the loop goes round is cut; others the plane goes through stay.
  const far = places.map((p) => Math.hypot(p.centre[0] - plane.point[0], p.centre[1] - plane.point[1], p.centre[2] - plane.point[2])), near = far.indexOf(Math.min(...far));
  set({ places, kept: places.filter((_, i) => i !== near).map((p) => p.id), problem: null });
}

/** The model a look is running for. */
let lookingFor = 0;
async function look(): Promise<void> {
  // One look at a time; the newest place is looked at when the running one is done.
  const me = session;
  if (lookingFor === me) return;
  lookingFor = me;
  try {
    for (;;) {
      const { plane, selected, health, busy } = get();
      if (!plane || !selected || busy || !health?.ready) return;
      let places: PlaceData[] | null = null, problem: string | null = null;
      try {
        places = await ask((a) => a.places(selected, plane));
      } catch (e) {
        problem = words(e);
      }
      if (me !== session) return;
      const s = get();
      if (s.plane === plane && s.selected === selected) return set({ places, problem });
    }
  } finally {
    if (lookingFor === me) lookingFor = 0;
  }
}
// A cut moved while something else was being done still has to be looked at.
useModel.subscribe((s, was) => {
  if (was.busy && !s.busy && s.phase === 'open' && s.plane && !s.places) void look();
});

export function togglePlace(id: number): void {
  if (get().dividing?.grid) return dragGridCut(id, [0, 0, 0], true); // a grid is cut as a whole: a click chooses a cut, to move it
  const { kept, places, busy, spots, selected, around, marking } = get();
  if (marking === 'parts') return showFault(id);
  if (marking) return;
  // The place goes, and an answer for the loop that comes later is not taken.
  if (around) return void (busy || (asked++, set({ around: { area: null, fresh: around.fresh }, places: [] })));
  if (spots && selected) return void showSpots(selected, spots.filter((_, i) => i !== id), null);
  if (!places || (places.length < 2 && !get().mend) || busy) return;
  set({ kept: kept.includes(id) ? kept.filter((k) => k !== id) : [...kept, id], problem: null });
}

export function selectPart(key: string | null): void {
  const s = get();
  if (s.busy || key === s.selected || goingOver()) return;
  // A cut is set up for one part; another part starts with its own.
  clearTimeout(looking);
  asked++;
  set({ ...IDLE, selected: key, choosing: s.choosing, onPlate: s.onPlate });
}

/* ------------------------------------------------------------------ choosing an object */

/** Grows when what was asked about the choice no longer matters. */
let asked = 0;
/** The part whose objects the worker knows already. */
let ready: string | null = null;
/** Changes to the choice are made one after the other: each builds on the one before. */
let choosingLine: Promise<void> = Promise.resolve();

function inLine(part: string, job: (a: Comlink.Remote<ModelWorkerApi>) => Promise<ChoiceData | void>, proposal?: { kind: 'colour' | 'joints'; limit: number }): void {
  const me = session, turn = asked, still = (): boolean => me === session && turn === asked;
  choosingLine = choosingLine.then(async () => {
    if (!still()) return;
    set({ finding: proposal?.kind === 'colour' ? 'Grouping the colors...' : ready === part ? 'Choosing…' : 'Looking for the objects on it…', problem: null });
    working(get().name);
    try {
      const c = await ask(job);
      if (me === session && !c?.groups) ready = part;
      if (still()) set({ finding: null, ...(c ? { choice: c.groups || c.picks.length ? { limit: proposal?.limit ?? get().choice?.limit, ...c, part } : null } : {}) });
    } catch (e) {
      if (still()) set({ finding: null, problem: words(e), ...(proposal?.kind === 'colour' && { choosing: false }) });
    } finally {
      working(null);
    }
  });
}

/**
 * Joints or colours to split the selected part at, for review. `most`: how many parts this split may make, counting what stays of the part;
 * the parts the model has already do not count (CX-35g), so a colour split after arms and legs were split off still works.
 */
export function propose(kind: 'joints' | 'colour', most: number): void {
  if (correcting()) return;
  const s = get(), part = s.selected, limit = most;
  if (!part || s.busy || !s.health?.ready || limit < 2) return;
  clearTimeout(looking);
  asked++;
  set({ ...IDLE, choosing: true });
  inLine(part, (a) => kind === 'colour' ? a.byColour(part, limit) : a.choose(part, [], { joints: limit - 1 }), { kind, limit });
}

export function startChoosing(): void {
  if (correcting()) return;
  const s = get();
  if (s.busy || !s.health?.ready) return;
  clearTimeout(looking);
  asked++;
  set({ ...IDLE, choosing: true });
  const part = s.selected ?? (s.now.parts.length === 1 ? s.now.parts[0]!.key : null);
  if (part && ready !== part) inLine(part, (a) => a.prepare(part));
}
/** A click on a part, as a ray. */
export function chooseAt(part: string, from: Vec3, way: Vec3, only?: 'add' | 'drop'): void {
  const s = get();
  if (s.busy) return;
  if (s.dots) { const front = frontOnly(); return void editDots(() => addDot(part, from, way, front)); }
  if (s.plan?.edit) return void (part === s.plan.part && planClick(from, way));
  if (s.spots) {
    if (s.spots.length && s.selected !== part) return set({ problem: `The spots you chose are on ${partNamed(s, s.now.parts.find((p) => p.key === s.selected)!)}. Make them smooth or cancel first.` });
    return void showSpots(part, s.spots, { from, way, radiusMm: s.spotMm });
  }
  if (!s.choosing || s.choice?.groups) return;
  if (s.choice && s.choice.part !== part) return set({ problem: `What you chose is on ${partNamed(s, s.now.parts.find((p) => p.key === s.choice!.part)!)}. Split it off or clear it first, then choose on another part.` });
  if (s.selected !== part) {
    asked++;
    set({ selected: part });
  }
  inLine(part, (a) => a.choose(part, picksNow(), { ray: { from, way }, ...(only && { only }) }));
}
const picksNow = (): { triangle: number; step: number }[] => (get().choice?.picks ?? []).map(({ triangle, step }) => ({ triangle, step }));
export function changeChoice(change: Exclude<ChoiceChange, { ray: unknown }>): void {
  const { choice, busy } = get();
  if (!choice || busy) return;
  inLine(choice.part, (a) => {
    const picks = picksNow();
    return picks.length ? a.choose(choice.part, picks, change) : Promise.resolve();
  });
}
export function clearChoice(): void {
  if (isCutting()) return;
  asked++;
  set({ choice: null, finding: null, problem: null });
}
/** How wide each thing chosen would be at each of its steps, mm. */
export const choiceWidths = (): Promise<number[][]> => { const { choice } = get(); return ask(async (a) => (choice ? Promise.all(choice.picks.map((p) => a.widths(choice.part, p.triangle))) : [])); };
/** Escape: one step back from what is being set up. */
/** While a splitting tool is open (CX-56, `cutTool.ts`), Escape, undo, redo and Enter are its own; true: taken. */
export const overModel: { cancel?: () => boolean; undo?: () => boolean; redo?: () => boolean; enter?: () => boolean; /** Why saving has to wait. */ wait?: () => string | null; /** The plan that waits while a part is clicked for it. */ plan?: () => PlanState | null } = {};
/** Nothing is being set up any more but `more`. */
export function clearWork(more: Partial<ModelState> = {}): void {
  asked++;
  drag = null;
  clearTimeout(looking);
  set({ ...IDLE, pegPick: null, ...more });
}
/** Dots put down by code: a closed loop on a part, to be moved like ones by hand. */
export function putDots(part: string, points: Vec3[]): void {
  clearWork({ selected: part, dots: { part, points: points.map((p) => [...p] as Vec3), closed: true, groove: false, seam: null } });
  redrawSeam();
}
/** A closed line found by one stroke takes the place of the dots there are, as one edit. */
export const closeAround = (part: string, points: Vec3[]): void => void editDots(() => { const d = get().dots; if (d && !d.closed) changeDots({ ...loopOf(d), part, points: points.map((p) => [...p] as Vec3), closed: true }, null); });
/** The loop is open again, to go on drawing: with the dots as they were drawn, when nothing was changed since it was made tidy. */
export const openDots = (): void => void editDots(() => { const d = get().dots; if (d?.closed) changeDots({ ...loopOf(d), points: asDrawn.get(d.points) ?? d.points, closed: false }, null); });
/** One step back or forth among the steps of the model, whatever tool is open. */
export const stepModel = (from: 'past' | 'future'): void => step(from);
/**
 * Makes a cut and holds its parts, in one step to undo. `hold`: what is chosen for the joint of a piece and the body it came off; null: nothing.
 * Gives the names of both, or the exact places when the cut goes through others than those chosen from; null when it was not made.
 */
export async function cutWith(cut: CutStep, of: number, hold: ((piece: string, body: string) => HandChoice) | null, request?: HandRequest): Promise<{ piece: string; body: string } | { places: PlaceData[] } | null> {
  const s = get(), me = session, was = new Set(s.now.parts.map((p) => p.key)), old = s.now.parts.find((p) => p.key === cut.part);
  if (!old || s.busy || !s.health?.ready) return null;
  cutting = me;
  set({ busy: 'Cutting…', problem: null });
  try {
    const places = await make(cut, of, undefined, undefined, undefined, request);
    if (me !== session) return null;
    if (places) { set({ busy: null }); return { places }; }
    const made = get().now.parts.filter((p) => !was.has(p.key)), size = (p: ModelPart): number => p.volumeMm3, largest = made.reduce((a, b) => (size(b) > size(a) ? b : a));
    // A piece cut off along a line has moved away; a straight cut moves both sides, and the largest is the body.
    const body = 'plane' in cut ? largest : made.find((p) => p.way === old.way) ?? largest, rest = made.filter((p) => p !== body), piece = rest.reduce((a, b) => (size(b) > size(a) ? b : a), rest[0]!);
    done(cut.part);
    if (hold && piece) {
      if (!get().pegs.on) pegsSince(s.now);
      holdJoints(Object.fromEntries(rest.map((p) => [jointKey(p.key, body.key), hold(p.key, body.key)])));
      keep();
    }
    set({ selected: (piece ?? body).key });
    return { piece: (piece ?? body).key, body: body.key };
  } catch (e) {
    if (e instanceof RefusedCut || e instanceof HandStopped || e instanceof HandBroke) {
      if (me === session) set({ busy: null, problem: s.problem });
      throw e;
    }
    if (me === session) fail(e);
    return null;
  } finally {
    if (cutting === me) cutting = -1;
  }
}

/** Closes the tool for touching up colours (`touch.ts`), or painting with filaments (`byHand.ts`); false when it is not open. */
export const endTouch: { now?: () => boolean } = {}, endPaint: { now?: () => boolean } = {};
export function cancelModel(): void {
  if (stopHandCut()) return;
  if (overModel.cancel?.()) return;
  if (endTouch.now?.() || endPaint.now?.()) return;
  if (get().plan?.line && !get().plan!.edit) return drawPlanLine(null);
  if (choosesParts(get().plan) && partsChosen(get().plan!).length) return choosePlanItem(null);
  // Over cut parts there is no list behind it: it goes back to them, unless something was put right that would be lost.
  if (get().plan?.cut && !get().plan!.edit) { if (!get().plan!.back?.length) dropPlan(); }
  else if (get().plan?.walk && !get().plan!.edit) walkPlan(null);
  else if (get().plan && !get().plan!.edit) dropPlan();
  else if (get().plan?.edit) cancelPlanEdit();
  else if (get().choice) clearChoice();
  // The chosen dot first, then drawing dots.
  else if (get().dots) { if (editNow().chosen === null) stopDots(); else chooseDot(null); }
  else setPlane(null);
}

/**
 * `depthMm`: how much of the inside goes along behind the object, 0 for only as much as it needs. `clean`: fill what was hidden and give each
 * object a connector, with the gap of the pegs; then it takes no more of the inside than it needs. `smoothSeam`: of a split by colour, the
 * seams follow a smooth line through each painted edge; kept with the step, so it is made again the same.
 */
export async function splitOff(depthMm = 0, clean?: { fill: boolean; connector: ConnectorChoice; seat?: boolean; slant?: boolean }, smoothSeam: boolean = splitterDefaults.clean.smoothSeam, join?: JoinKind): Promise<void> {
  const s = get(), me = session;
  if (!s.choice || s.busy || s.finding || (clean && clean.connector !== 'none' && heightFirst())) return;
  const { part } = s.choice, picks = picksNow();
  const says = { shaping: 'Working out where to cut…', cutting: 'Cutting…', checking: 'Checking the parts…' };
  cutting = me;
  set({ busy: says.shaping, problem: null });
  try {
    // The colours go along with the masks, so that one that cannot be cut is named as it was listed, whatever was joined or left.
    const units = s.choice.groups && cutUnits(s.choice.groups, s.choice.plan);
    const masks = units && await Promise.all(units.map((u) => (u.colours.length === 1 ? u.colours[0]!.object : ask((a) => a.joinMasks(part, u.colours.map((g) => g.object))))));
    if (masks && !masks.length) throw new Error('Every color is left on the body, so there is nothing to cut off. Turn one back on, or cancel.');
    const object = masks ?? await ask((a) => a.choiceText(part, picks));
    await make(splitStep(part, object, clean, depthMm, s.pegs.gapMm, smoothSeam), 0, (stage, attempt) => {
      if (me === session && isCutting()) set({ busy: attempt > 1 ? `${says[stage].slice(0, -1)}, try ${attempt} of 3…` : says[stage] });
    }, s.choice.limit, units?.map((u) => u.colours.map(({ rgb, whole }) => ({ rgb, whole }))));
    if (me !== session) return;
    const was = new Set(s.now.parts.map((p) => p.key));
    done(part);
    // The cut only says where a peg fits: the joint gets it.
    if (placesIn(get().now.parts.filter((p) => !was.has(p.key))).length && pegsSince(s.now)) keep();
    // Round pins and the holes for filament are made between the parts once they are cut.
    if (join === 'pin' || join === 'filament' || join === 'dowel') {
      const fresh = get().now.parts.filter((p) => !was.has(p.key)), rest = fresh.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a), fresh[0]!);
      for (const p of fresh) if (p !== rest) holdWith(p.key, was, choiceFor(join));
      if (!get().pegs.on) pegsSince(s.now);
      keep();
    }
    // A peg that was asked for is a loose one where the part has a flat face.
    const flat = join === 'peg' ? get().now.parts.filter((p) => !was.has(p.key) && liesFlat(p)) : [];
    if (flat.length) {
      for (const p of flat) holdWith(p.key, was, { mode: 'on', count: 1 });
      if (!get().pegs.on) pegsSince(s.now);
      keep();
    }
    // The next click is answered sooner when the objects on the rest are known.
    const rest = get().selected;
    if (get().choosing && rest) inLine(rest, (a) => a.prepare(rest));
  } catch (e) {
    if (me === session) fail(e);
  } finally {
    if (cutting === me) cutting = -1;
  }
}

/* ------------------------------------------------------------------ reviewing a split by colour */

const plan = (): ColourPlan => get().choice?.plan ?? { leave: [], joins: [] };
const setPlan = (p: ColourPlan): void => { const c = get().choice; if (c?.groups && !get().busy) set({ choice: { ...c, plan: p } }); };
/** A colour part (with any it is joined to) stays on the body, or is cut off again. */
export function leaveColour(i: number, on: boolean): void {
  // Never the body (0), nor a part that is not in the list.
  if (!Number.isInteger(i) || i < 1 || i >= (get().choice?.groups?.length ?? 0)) return;
  const p = plan(), members = p.joins.find((j) => j.includes(i)) ?? [i];
  setPlan({ ...p, leave: on ? [...new Set([...p.leave, ...members])] : p.leave.filter((m) => !members.includes(m)) });
}
/** Colour parts joined as one part, such as the eyes and the mouth. What they were joined to before is undone. */
export function joinColours(list: number[]): void {
  const p = plan(), all = [...new Set(list.flatMap((i) => p.joins.find((j) => j.includes(i)) ?? [i]))].filter((i) => i > 0).sort((a, b) => a - b);
  if (all.length < 2) return;
  setPlan({ leave: p.leave.filter((m) => !all.includes(m)), joins: [...p.joins.filter((j) => !j.some((m) => all.includes(m))), all] });
}
/** Joined colour parts become parts of their own again. */
export function splitColours(i: number): void {
  const p = plan();
  setPlan({ ...p, joins: p.joins.filter((j) => !j.includes(i)) });
}

/* ------------------------------------------------------------------ a flat, solid base */

/** Starts setting up a base, with the heights that seem right for this part. */
export async function startBase(): Promise<void> {
  if (correcting()) return;
  const s = get(), me = session;
  if (s.busy || !s.selected || !s.health?.ready) return;
  clearTimeout(looking);
  const turn = ++asked, part = s.selected, still = (): boolean => me === session && turn === asked;
  set({ ...IDLE, finding: 'Looking under the model…' });
  try {
    const base = await ask((a) => a.baseOf(part));
    if (still()) set({ finding: null, base });
  } catch (e) {
    if (still()) set({ finding: null, problem: words(e) });
  }
}
export function setBase(change: Partial<{ at: number; upTo: number }>): void {
  const { base, busy } = get();
  if (!base || busy) return;
  const next = { ...base, ...change };
  set({ base: { at: next.at, upTo: Math.max(next.at, next.upTo) }, problem: null });
}
export async function makeBase(): Promise<void> {
  const s = get(), me = session;
  if (!s.base || !s.selected || s.busy) return;
  cutting = me;
  set({ busy: 'Making the base. This can take a minute…', problem: null });
  try {
    await make({ part: s.selected, base: s.base }, 0);
    if (me !== session) return;
    done(s.selected);
  } catch (e) {
    if (me === session) fail(e);
  } finally {
    if (cutting === me) cutting = -1;
  }
}

/** Whether Undo would bring a deleted part back, or Redo delete it again: said so on the button. */
export const dropAt = ({ now, past, future }: Pick<ModelState, 'now' | 'past' | 'future'>, way: 'undo' | 'redo'): boolean => {
  const [from, to] = way === 'undo' ? [past.at(-1)?.cuts, now.cuts] : [now.cuts, future.at(-1)?.cuts], last = to?.at(-1);
  return !!from && !!last && to!.length > from.length && 'drop' in last;
};
/** Takes a part away: it is not shown, saved or printed any more. Undo brings it back, with its name. */
export async function deletePart(key: string, name: string): Promise<void> {
  await deleteParts([key], name);
}
/** Check all the parts and their connectors before publishing one change to the split. */
export async function deleteParts(keys: string[], name?: string): Promise<boolean> {
  const s = get(), me = session, first = keys[0];
  if (!first || correcting() || s.busy || s.quick || s.now.parts.length <= keys.length || new Set(keys).size !== keys.length || keys.some((k) => !s.now.parts.some((p) => p.key === k)) || refused(keys)) return false;
  cutting = me;
  set({ busy: 'Deleting the part…', problem: null });
  try {
    await make(keys, 0);
    if (me !== session) return false;
    done(first, false, keys);
    if (name) toast(`“${name}” is deleted. Undo brings it back.`, 'success');
    return true;
  } catch (e) {
    if (me === session) fail(e);
    return false;
  } finally {
    if (cutting === me) cutting = -1;
  }
}

/* ------------------------------------------------------------------ a part made whole again */

/** Whether something was cut off a part, so that there is a place to make whole. */
export const isCut = (p: ModelPart): boolean => p.shape.cut.indices.length > 0;
/** Shows the places where something was cut off the selected part. What it stands on stays as it is, unless it is chosen. */
export async function startMend(): Promise<void> {
  if (correcting()) return;
  const s = get(), me = session;
  if (s.busy || !s.selected || !s.health?.ready) return;
  clearTimeout(looking);
  const turn = ++asked, part = s.selected, still = (): boolean => me === session && turn === asked;
  set({ ...IDLE, finding: 'Looking where it was cut…' });
  try {
    const { places, floors, kept } = await ask((a) => a.scars(part));
    if (still()) set(places.length ? { finding: null, places, kept, mend: { floors } } : { finding: null, problem: 'There is nothing to fill on this part: the marks of its cuts are too small to see.' });
  } catch (e) {
    if (still()) set({ finding: null, problem: words(e) });
  }
}
/** Starts choosing spots to be made smooth. */
export function startSpots(): void {
  if (correcting()) return;
  const s = get();
  if (s.busy || !s.health?.ready) return;
  clearTimeout(looking);
  asked++;
  set({ ...IDLE, spots: [], places: [] });
}
/** Starts drawing around a crumpled place, to rebuild it. */
export function startRebuild(): void {
  startSpots();
  if (get().spots) set({ around: { area: null, fresh: true } });
}
/** Works out where the spots lie. Clicks follow each other, so each waits for the one before. */
let spotLine: Promise<void> = Promise.resolve();
function showSpots(part: string, spots: { triangle: number; radiusMm: number }[] | null, click: { from: Vec3; way: Vec3; radiusMm: number } | null): void {
  const me = session, turn = asked, still = (): boolean => me === session && turn === asked && !!get().spots && !get().busy;
  spotLine = spotLine.then(async () => {
    if (!still()) return;
    try {
      const r = await ask((a) => a.spots(part, (click ? get().spots : spots) ?? [], click, ...stopsNow()));
      if (still()) set({ selected: part, spots: r.spots, places: r.places, kept: [], problem: null });
    } catch (e) {
      if (still()) set({ problem: words(e) });
    }
  });
}
/** Shows where the check found one kind of fault, or all faulty edges (`edges`), or nothing again. */
export function showMarks(kind: MeshIssueKind | 'edges' | null): void {
  if (correcting()) return;
  const s = get(), me = session, turn = ++asked;
  if (s.busy) return;
  if (!kind || s.marking === kind) return void set({ ...IDLE });
  // Once it is cut or changed otherwise, the places would be shown in the wrong spot.
  if (!checkedNow(s)) return;
  // No places yet while they are found (`null`); none found is said as that.
  set({ ...IDLE, marking: kind, places: null });
  void ask((a) => a.marks(kind, splitterDefaults.check.aroundMm, s.now.parts[0]!.key)).then((places) => {
    if (me === session && turn === asked && get().marking === kind) set({ places });
  }, (e: unknown) => {
    if (me !== session || turn !== asked) return;
    // Only its own state goes: something else may be busy meanwhile (saving the parts). A broken worker ends all of it.
    if (fatal(e)) return void (set({ marking: null, places: null }), fail(e));
    set({ marking: null, places: null, problem: words(e) });
  });
}
/** Shows where a job to make the model ready would work, as the look at it found (`split/ready.ts`), or nothing again. */
export function showReady(id: ReadyButton, places: PlaceData[]): void {
  if (correcting()) return;
  const s = get();
  asked++;
  if (!s.busy) set(s.marking === id ? { ...IDLE } : { ...IDLE, marking: id, places });
}
/** Draws a loop around the place to be made smooth, instead of clicking spots; or clicks spots again. What was chosen goes. */
export function drawAround(on: boolean): void {
  const s = get();
  if (!s.spots || s.busy) return;
  asked++;
  set({ spots: [], places: [], kept: [], around: on ? { area: null } : null, problem: null });
}
/** A new loop was drawn: the last place no longer counts, and an answer for it that comes later is not taken. */
export function loopStarted(): void {
  if (!get().around || get().busy) return;
  asked++;
  set({ around: { area: null, fresh: get().around!.fresh }, places: [], kept: [], problem: null });
}
/** What a loop drawn around a place of a part goes around. A new loop takes the place of the last. */
export function loopAround(part: string, eye: Vec3, ways: Vec3[]): void {
  if (!get().around || get().busy) return;
  // The last loop goes at once: until the new one is worked out nothing can be made smooth, and an answer for the last one is not taken.
  const me = session, turn = ++asked, still = (): boolean => me === session && turn === asked && !!get().around && !get().busy, area: DrawnArea = { eye, ways }, { fresh } = get().around!;
  set({ around: { area: null, finding: true, fresh }, places: [], kept: [], problem: null });
  spotLine = spotLine.then(async () => {
    if (!still()) return unfound(turn);
    try {
      const r = await ask((a) => fresh ? a.area(part, area, stopsNow()[0], true) : a.area(part, area, ...stopsNow()));
      if (still()) set({ selected: part, places: r.places, kept: [], around: { area, fresh, ...(fresh && { foldsIn: r.foldsIn }) }, problem: null });
      else unfound(turn);
    } catch (e) {
      if (still()) set({ around: { area: null, fresh }, problem: words(e) });
      else unfound(turn);
    }
  });
}
/** The answer for the last loop came while something else was being done (a save): it is not taken, and nothing is said to be still found. */
function unfound(turn: number): void {
  const a = get().around;
  if (turn === asked && a?.finding) set({ around: { area: null, fresh: a.fresh } });
}
const stopsNow = (): [FoldSizes] | [] => (get().spotStops ? [{ ...splitterDefaults.folds }] : []);
/** Whether what the check found is of the model as it is now, so that it can be shown on it: as it was opened, or after a step that looked again and kept the places. */
export const checkedNow = ({ now }: Pick<ModelState, 'now'>): boolean => now.parts.length === 1 && (now.parts[0]!.key === '0' || 'free' in (now.cuts.at(-1) ?? {}));
/** Whether smoothing stops at folds and colour lines: what was chosen is shown again so. */
export function setSpotStops(on: boolean): void {
  const { spots, selected, around, busy } = get();
  if (busy) return;
  set({ spotStops: on });
  if (around?.area && selected) loopAround(selected, around.area.eye, around.area.ways);
  else if (spots?.length && selected) showSpots(selected, spots, null);
}
/** Another size for all the spots, and for the next one. */
export function setSpotSize(radiusMm: number): void {
  const { spots, selected } = get();
  set({ spotMm: radiusMm });
  if (spots?.length && selected) showSpots(selected, spots.map((s) => ({ ...s, radiusMm })), null);
}
/** Starts drawing a line across the selected part, to divide it in two there; or stops. */
export const startDivide = (kind: JoinKind | null): void => {
  if (correcting()) return;
  asked++;
  set({ ...IDLE, dividing: kind ? { kind } : null });
};
/** The connector the smaller piece gets, while dividing. */
export const divideWith = (kind: JoinKind): void => { if (get().dividing) set({ dividing: { kind } }); };
/** A line was drawn that does not cross the part from outside it to outside it again: said, and nothing is cut. */
export const strokeMissed = (): void => { const d = get().dividing; if (d && !get().busy) set({ dividing: { ...d, missed: true } }); };

/**
 * A line drawn across a part: it is divided in two there. The cut goes straight in the way it was looked at, so the line's points are
 * taken where the rays through it pass the middle of the part. `eye` and `ways` are in the part's own place.
 */
export async function divideAlong(key: string, eye: Vec3, ways: Vec3[]): Promise<void> {
  const s = get(), me = session, part = s.now.parts.find((p) => p.key === key);
  if (!s.dividing || !part || s.busy) return;
  if (key !== s.selected) return set({ problem: `The line was drawn on ${partNamed(s, part)}. Click that part first, or draw the line on ${partNamed(s, s.now.parts.find((p) => p.key === s.selected)!)}.` });
  const mid = part.min.map((v, k) => (v + part.max[k]!) / 2) as Vec3, unit = (w: Vec3): Vec3 => w.map((v) => v / (Math.hypot(...w) || 1)) as Vec3;
  const line = ways.map((w): [number, number, number] => {
    const u = unit(w), t = dot(mid.map((v, k) => v - eye[k]!) as Vec3, u);
    return eye.map((v, k) => v + t * u[k]!) as [number, number, number];
  });
  const along = unit(ways.map(unit).reduce((a, w) => a.map((v, k) => v + w[k]!) as Vec3, [0, 0, 0] as Vec3));
  cutting = me;
  set({ busy: 'Dividing the part…', problem: null, dividing: { kind: s.dividing.kind } });
  try {
    const { kind } = s.dividing, was = new Set(s.now.parts.map((p) => p.key));
    await make({ part: key, divide: { line, along: along as [number, number, number], connector: { kind: 'none', gapMm: s.pegs.gapMm } } }, 0);
    if (me !== session) return;
    done(key);
    const smaller = get().now.parts.filter((p) => !was.has(p.key)).reduce<ModelPart | null>((a, b) => (!a || b.volumeMm3 < a.volumeMm3 ? b : a), null);
    if (smaller) holdWith(smaller.key, was, choiceFor(kind));
    if (kind !== 'none' && !get().pegs.on) pegsSince(s.now);
    keep();
  } catch (e) {
    if (me === session) fail(e);
  } finally {
    if (cutting === me) cutting = -1;
  }
}

/** Which pieces of the grid cut last meet, and what holds them. */
let gridJoints: GridCutData['joints'] = [];
/** Starts setting up a grid for the selected part, or changes how many pieces it has: shown on the model, nothing is cut. `room`: the largest piece the printer takes. */
export function setGrid(counts: GridCounts, fits: boolean, room: Vec3): void {
  const part = get().selected;
  if (correcting() || isCutting() || !part) return;
  asked++;
  gridHeld = null;
  set({ ...IDLE, dividing: { kind: 'none', grid: { part, counts, fits, room, cuts: null, span: null, face: [], picked: null, moved: false } } });
  clearTimeout(looking);
  if (counts.some((n) => n > 1)) looking = window.setTimeout(() => void lookAtGrid(), splitterDefaults.lookAfterMs);
}
let lookingGrid = 0, gridHeld: { id: number; from: number } | null = null;
/** Chooses the places of the cuts, and shows where they go through. One look at a time: while a cut is moved only the newest counts. */
async function lookAtGrid(): Promise<void> {
  const me = session, { most, places: sizes } = splitterDefaults.gridCut;
  if (lookingGrid === me) return;
  lookingGrid = me;
  try {
    for (;;) {
      const { dividing, selected, busy, health } = get(), grid = dividing?.grid;
      if (!grid || grid.part !== selected || busy || !health?.ready || grid.counts.every((n) => n === 1)) return;
      const now = (): boolean => me === session && get().dividing?.grid === grid && !get().busy;
      try {
        if (!grid.cuts) {
          const { cuts, span } = await ask((a) => a.gridChoose(grid.part, grid.fits ? null : grid.counts, grid.room, most, sizes));
          if (now()) set({ dividing: { kind: 'none', grid: { ...grid, cuts, span, ...(grid.fits && { counts: countsOf(cuts) }) } } });
          if (me !== session) return;
          continue;
        }
        const r = await ask((a) => a.gridPlaces(grid.part, grid.cuts!, sizes));
        if (now()) return set({ places: r.places, dividing: { kind: 'none', grid: { ...grid, face: r.face } } });
      } catch (e) {
        if (now()) return set({ problem: words(e) });
      }
      if (me !== session) return;
    }
  } finally {
    if (lookingGrid === me) lookingGrid = 0;
  }
}
/** Puts one cut of the grid at a place, as a share of the part: its face goes along at once, and is looked at anew when it stays still. */
export function placeGridCut(id: number, share: number): void {
  const { dividing, places, busy } = get(), grid = dividing?.grid, p = selectedPart(get());
  if (!grid?.cuts || !p || p.key !== grid.part || busy || isCutting()) return;
  const was = planesOf(grid.cuts)[id], size = p.max.map((v, k) => v - p.min[k]!) as Vec3;
  if (!was) return;
  const cuts = moveCut(grid.cuts, id, share, size, splitterDefaults.gridCut.places.leastMm), by = (planesOf(cuts)[id]!.share - was.share) * size[was.k]!;
  if (by) set({ problem: null, places: places?.map((q) => (q.id === id ? { ...q, positions: q.positions.map((v, i) => (i % 3 === was.k ? v + by : v)) } : q)) ?? null, dividing: { kind: 'none', grid: { ...grid, cuts, picked: id, moved: true } } });
  else if (grid.picked !== id) set({ dividing: { kind: 'none', grid: { ...grid, picked: id } } });
  clearTimeout(looking);
  if (by) looking = window.setTimeout(() => void lookAtGrid(), splitterDefaults.lookAfterMs);
}
/** A cut of the grid is dragged in the picture: how far from where it was taken hold of, mm. A press without moving chooses it. */
export function dragGridCut(id: number, by: Vec3, done: boolean): void {
  const { dividing } = get(), cuts = dividing?.grid?.cuts, p = selectedPart(get()), plane = cuts && planesOf(cuts)[id];
  if (!plane || !p) return void (gridHeld = null);
  if (gridHeld?.id !== id) gridHeld = { id, from: plane.share };
  placeGridCut(id, gridHeld.from + by[plane.k]! / (p.max[plane.k]! - p.min[plane.k]! || 1));
  if (done) gridHeld = null;
}
/** Cuts the selected part into the grid that is shown, for this printer. One step to undo. */
export async function cutGrid(plate: PlateSize): Promise<void> {
  const s = get(), me = session, grid = s.dividing?.grid;
  if (!grid?.cuts || !s.selected || grid.part !== s.selected || s.busy || grid.counts.every((n) => n === 1)) return;
  clearTimeout(looking);
  cutting = me;
  set({ busy: 'Cutting…', problem: null });
  try {
    await make({ part: s.selected, grid: gridAsk(grid.cuts, plate) }, 0);
    if (me !== session) return;
    done(s.selected);
    // A rail holds its two pieces, which go together from above: a peg out of the side would be in the way of that, and one in its end would weaken it.
    const railed = new Set(gridJoints.filter((j) => j.rails).flatMap((j) => j.parts)), off = gridJoints.filter((j) => j.bare || (!j.level && j.parts.some((k) => railed.has(k))));
    if (off.length) holdJoints(Object.fromEntries(off.map((j) => [jointKey(...j.parts), { mode: 'off' as const }])));
    if (off.length < gridJoints.length && !get().pegs.on) pegsSince(s.now);
    keep();
  } catch (e) {
    if (me === session) fail(e);
  } finally {
    if (cutting === me) cutting = -1;
  }
}

/** Enhance (CX-36): finer triangles and a smooth surface for the selected part, sharp edges and colours kept. One step to undo. */
export async function enhanceModel(): Promise<void> {
  if (correcting()) return;
  const s = get(), me = session;
  if (!s.selected || s.busy) return;
  const { creaseDeg, smoothDeg, maxLevels, fits } = splitterDefaults.enhance;
  cutting = me;
  asked++; // a preview still on its way is not taken
  set({ ...IDLE, busy: 'Enhancing…', problem: null });
  try {
    await make({ part: s.selected, enhance: { creaseDeg, smoothDeg, maxLevels, fits } }, 0);
    if (me === session) done(s.selected);
  } catch (e) {
    if (me === session) fail(e);
  } finally {
    if (cutting === me) cutting = -1;
  }
}

/** Whether the model is still whole: what only the whole model can have done to it, such as Make lighter. */
export const uncut = (s: { now: { parts: ModelPart[]; cuts: CutStep[] } }): boolean => s.now.parts.length === 1 && !s.now.parts[0]!.shape.cut.indices.length && uncutSteps(s.now.cuts.filter((c) => !('lighten' in c)));
/** What the whole model needs before it is cut (CX-62). Null when the look at it was stopped. */
export const lookModel = (key: string): Promise<Found | null> => ask((a) => a.readyLook(key, readySizes()));
/** Makes the whole model ready before any cut (CX-62): these jobs, each only where it is needed. One step to undo. `all`: by the button for all of it. `shells`: what was chosen for two surfaces that nearly touch. */
export async function readyModel(asks: readonly ReadyJob[] | Promise<readonly ReadyJob[]>, all: boolean, shells?: NearShells): Promise<void> {
  if (correcting()) return;
  const s = get(), me = session, key = s.now.parts[0]?.key;
  if (!key || s.busy || !uncut(s)) return;
  cutting = me;
  asked++; // a preview still on its way is not taken
  const mine = (stopping = {});
  set({ ...IDLE, busy: asks instanceof Promise ? 'Looking at what this model needs…' : 'Getting the model ready…', stoppable: true, problem: null });
  try {
    // What it needs is found after it has opened. Asked for sooner, this waits for all of it: else the same model came out in one way or in
    // another, by how soon the button was pressed (as CX-63).
    const found = await Promise.race([asks, new Promise<null>((go) => { endTry = () => go(null); })]);
    if (me !== session) return;
    if (!found || stopping !== mine) throw new Stopped();
    // Once only, or the surface would move further than it may.
    const jobs = found.filter((j) => j !== 'simplify' || !simplified(s.now.cuts));
    if (!jobs.length) throw new Unchanged('This model needs nothing. You can split it.');
    set({ busy: 'Getting the model ready…' });
    const kept = await ask((a) => a.keptOn(key));
    if (me !== session) return;
    if (stopping !== mine) throw new Stopped();
    await make({ part: key, ready: { ...protectOf(kept), jobs, sizes: readySizes(shells), ...(all && { all }), from: s.now.parts[0]!.shape.indices.length / 3 } }, 0);
    if (me === session) done(key);
  } catch (e) {
    if (me === session) {
      // What went wrong after it was stopped is no problem any more, unless the model itself is gone.
      if (e instanceof Unchanged) {
        set({ busy: null });
        toast(e.message, 'info', 8000);
      } else if (e instanceof Stopped || (stopping !== mine && !fatal(e))) set({ busy: null });
      else fail(e);
    }
  } finally {
    if (stopping === mine) stopping = null;
    endTry = null;
    if (me === session) set({ stoppable: false });
    if (cutting === me) cutting = -1;
  }
}
/** Work on the whole model that changes nothing and can be stopped at once (Free what touches). Null when it was stopped or went wrong, which is said. */
export async function tryAside<T>(says: string, job: (a: Comlink.Remote<ModelWorkerApi>, say: (words: string) => void) => Promise<T | null>): Promise<T | null> {
  const s = get(), me = session;
  if (s.busy || !uncut(s)) return null;
  const mine = (stopping = {}), on = (): boolean => me === session && stopping === mine;
  set({ busy: says, stoppable: true, problem: null });
  try {
    const r = await Promise.race([ask((a) => job(a, (busy) => { if (on()) set({ busy }); })), new Promise<null>((go) => { endTry = () => go(null); })]);
    return on() ? r : null;
  } catch (e) {
    if (me === session && (on() || fatal(e))) fail(e);
    return null;
  } finally {
    if (stopping === mine) stopping = null;
    if (me === session) { endTry = null; set({ stoppable: false, busy: null }); }
  }
}
/** Gives things of the whole model a little air: what was tried and looked at (`freeTry`), kept as one step to undo. False when it was not made. */
export async function freeModel(free: FreeStep['free']): Promise<boolean> {
  const s = get(), me = session, key = s.now.parts[0]?.key;
  if (!key || s.busy || !uncut(s)) return false;
  cutting = me;
  asked++;
  set({ busy: 'Keeping it…', problem: null });
  try {
    await make({ part: key, free }, 0);
    if (me === session) done(key);
    return me === session;
  } catch (e) {
    if (me === session) fail(e);
    return false;
  } finally {
    if (cutting === me) cutting = -1;
  }
}
/** Keeps what was moved with a soft edge as one step. False when that could not be. */
export async function shiftModel(shift: ShiftStep['shift']): Promise<boolean> {
  const s = get(), me = session, key = s.now.parts[0]?.key;
  if (!key || s.busy || !uncut(s)) return false;
  cutting = me;
  asked++;
  set({ busy: 'Keeping the new shape…', problem: null });
  try {
    await make({ part: key, shift }, 0);
    if (me === session) done(key);
    return me === session;
  } catch (e) {
    if (me === session) fail(e);
    return false;
  } finally {
    if (cutting === me) cutting = -1;
  }
}
/** The step was stopped by the user: nothing was made, and that is no problem to show. */
class Stopped extends Error {}
/** Nothing was made, as there was nothing to do or nothing could be done without harm: said, and no problem either. */
class Unchanged extends Error {}
let stopping: object | null = null;
/** Stops what can be stopped. The model stays open and as it was. */
export function stopStep(): void {
  if (readingSize) {
    const { problem } = readingSize;
    readingSize = null;
    return set({ busy: null, stoppable: false, problem });
  }
  if (resizing) return sameSize();
  if (stopWaking()) return set({ busy: 'Stopping…', stoppable: false });
  if (!get().stoppable || !stopping) return;
  stopping = null; // no more is said of how far it is
  endTry?.();
  set({ busy: 'Stopping…', stoppable: false });
  void ask((a) => Promise.all([a.noReady(), a.noLighten(), a.noCheck()])).catch(() => undefined);
}

/* ------------------------------------------------------------------ check before printing */

/** Keep only the three largest overruns across the current parts, including a plan made in several steps. */
export function cutFindings(s: Pick<ModelState, 'now' | 'names'>, first = 0): PartsFault[] {
  const { seamMm, runMm, spreadMm, patchMm2 } = splitterDefaults.cutCheck, all: PartsFault[] = [];
  const reports = new Set(s.now.parts.map((p) => p.cutCheck));
  for (const r of reports) {
    if (!r) continue;
    const current = (i: number) => s.now.parts.find((p) => p.cutCheck === r && (p.key === r.keys[i] || p.key.startsWith(r.keys[i] + '.')));
    const add = (at: CutReport['missing'], score: number, message: string, areaMm2 = 0) => {
      if (!at) return;
      const p = current(at.part);
      if (!p) return;
      const { centre, look, face: { positions, indices } } = at;
      let reachMm = Math.sqrt(areaMm2);
      for (let i = 0; i < positions.length; i += 3) reachMm = Math.max(reachMm, Math.hypot(positions[i]! - centre[0], positions[i + 1]! - centre[1], positions[i + 2]! - centre[2]));
      all.push({ kind: 'cut', message, part: p.key, on: p.key, look, mm: score,
        place: { id: 0, positions, indices, centre, areaMm2, reachMm } });
    };
    // By a length of seam, never by its one farthest place. `fallbacks` says how the cut was made: nobody can act on that, so it stays in the report.
    const said = (at: { mm: number }) => 'The cut strayed ' + Number(at.mm.toFixed(2)) + ' mm from the line', on = (at: { part: number }): string => { const p = current(at.part); return p ? ' on ' + partNamed(s, p) : ''; };
    if (r.off && r.off.lengthMm >= runMm) add(r.off, r.off.mm / seamMm, said(r.off) + ', over ' + Math.round(r.off.lengthMm) + ' mm of the seam' + on(r.off) + '.');
    else if (r.p95 && r.p95.mm > spreadMm) add(r.p95, r.p95.mm / seamMm, said(r.p95) + ' in several places' + on(r.p95) + '.');
    for (const patch of r.patches) if (patch.mm2 >= patchMm2) {
      const from = current(r.groups.indexOf(patch.from)), to = current(patch.part);
      const what = from && to ? 'A bit of ' + partNamed(s, from) + ' stayed on ' + partNamed(s, to) : 'A bit stayed on the wrong part';
      add(patch, patch.mm2 / patchMm2, what + ', ' + Number(patch.mm2.toFixed(1)) + ' mm².', patch.mm2);
    }
    if (r.missingMm2 >= patchMm2) add(r.missing, r.missingMm2 / patchMm2, Number(r.missingMm2.toFixed(1)) + ' mm² of skin is missing.', r.missingMm2);
    for (const hole of r.holes) add(hole, 1, 'The joint broke a small hole through the skin here.');
    for (const scrap of r.scraps ?? []) add(scrap, 1, 'A scrap of skin is stuck on the cut face here.');
    for (const bit of r.slivers) add(bit, 1, 'A loose sliver may break off here.');
  }
  return all.sort((a, b) => b.mm - a.mm).slice(0, 3).map((f, i) => ({ ...f, place: { ...f.place, id: first + i } }));
}
function withCuts(s: ModelState, faults: PartsFault[]): PartsFault[] {
  const cuts = cutFindings(s, faults.length);
  return cuts.length ? [...faults, ...cuts] : faults;
}

/** What the last check before printing found, while the parts, their pegs and their rooms are still the ones it looked at. */
export const triedNow = (s: ModelState): Tried | null => (!s.tried?.cutOnly && s.tried?.now === s.now && s.tried.joined === s.joined ? s.tried : null);
/**
 * The same findings once other colors were chosen. The shape is as it was, so what was found in it stays; nothing is known of pieces of
 * another color any more, and where such were found the parts have to be looked at again (null).
 */
const inColors = (t: Tried, { paint, tidyColours: tidy }: Pick<ModelState, 'paint' | 'tidyColours'>): Tried | null => (t.paint === paint && t.tidy === tidy ? t : t.faults.some((f) => f.kind === 'leftover') ? null : { ...t, colors: false, paint, tidy });
/**
 * The ways out that the cuts of a part were planned with, its last cut first. A part goes apart from where it was cut off, and that goes
 * apart as well: only what each cut added is a way out. Where the part catches along the way of the cut it moves the way beside it that is free (`FlatCut.aside`).
 */
export function plannedWays({ past, now }: Pick<ModelState, 'past' | 'now'>, key: string): Vec3[] {
  const all = new Map([...past, now].flatMap((s) => s.parts.map((p) => [p.key, p] as const))), out: Vec3[] = [];
  for (let k = key, up: string; k.includes('.'); k = up) {
    up = k.slice(0, k.lastIndexOf('.'));
    const to = all.get(k), from = all.get(up), way = to && from && (to.way.map((v, i) => v - from.way[i]!) as Vec3);
    if (!way || Math.hypot(...way) <= 1e-6) continue;
    out.push(way);
  }
  return out;
}
const checkList = (s: ModelState) => s.now.parts.map(({ key }) => ({ key, ways: plannedWays(s, key), ...downOf(s, key) }));
/** What the room behind the seams goes by, beside how the parts lie. */
const roomAsk = (s: ModelState): [seats: Seat[], gapMm: number | null] => [s.now.seats ?? [], s.pegs.on ? s.pegs.gapMm : null];

/** The filaments of the parts as they are chosen now, when something was chosen: `inkChoice.ts`, which knows them, puts it here. */
let chosenInks: ((s: ModelState) => Promise<InFilaments | null>) | null = null;
export const inksFrom = (of: typeof chosenInks): void => { chosenInks = of; };
/** The file has colors that can be read, or a file without any was painted here. */
const hasColors = ({ info, paint }: ModelState): boolean => (info?.coloured ? !info.pictureMissing : !!paint.hand);
/**
 * What a piece of another color is told by: what the parts are printed in, as far as somebody chose that, else the colors of the file. Null
 * when each part is printed in one filament.
 */
async function checkColors(s: ModelState): Promise<CheckColors> {
  const { painted, on, chosen, left, hand } = s.paint, clean = colourAskNow();
  if (painted === undefined && !on && !chosen && !left && !hand) return { clean, print: null };
  if (!painted) return null;
  // Without the list of filaments nothing is known of them, and the rest of the check goes on.
  const print = chosenInks && (await chosenInks(s).catch(() => null));
  return print ? { clean, print } : null;
}

// History reuses Shown, but rebuilds Joined. Keep just the findings, never the rebuilt shapes or the camera selection.
const checked = new WeakMap<Shown, { settings: string; tried: Tried }>();
const pocketDirections = (s: ModelState): string => hasMagnets(s.joined?.magnets) ? JSON.stringify(s.now.parts.map(({ key }) => downOf(s, key))) : '';
// A further cut copies the hollow settings even when nothing changed. Compare values when returning to a step.
const checkSettings = (s: ModelState): string => JSON.stringify([s.pegs, s.hollow, pocketDirections(s)]);
useModel.subscribe((s, was) => {
  if (s.tried?.cutOnly && s.tried.now === s.now && s.tried.joined === s.joined) return;
  if (s.tried && s.tried !== was.tried && triedNow(s)) {
    checked.set(s.now, { settings: checkSettings(s), tried: s.tried });
    return;
  }
  if (s.now === was.now && s.joined === was.joined && s.pegs === was.pegs && s.hollow === was.hollow && s.lay === was.lay && s.ways === was.ways && s.paint === was.paint && s.tidyColours === was.tidyColours) return;
  const saved = checked.get(s.now);
  if (!saved && !s.tried) return;
  const same = saved && (!asks(s) || s.joined?.now === s.now) && saved.settings === checkSettings(s);
  const known = saved && same ? inColors(saved.tried, s) : null;
  if (known && (!triedNow(s) || known !== saved?.tried)) set({ tried: { ...known, now: s.now, joined: s.joined, shown: triedNow(s)?.shown ?? null } });
  else if (!known && s.tried) set({ tried: null, ...(s.marking === 'parts' && { marking: null, places: null, kept: [] }) });
});

/**
 * Only a finished plan starts this: the check runs beside whatever the person does, as it works in the worker and gives way there every
 * moment. Turning the model and choosing parts go on with it. Another step makes it wait, and it starts again after that; other parts, or
 * other pegs, end it. It follows the usual peg and orientation jobs without starting a second copy.
 */
function checkAfterPlan(added: number): void {
  const start = get(), me = session, worker = desk;
  if (!worker || added < 1 || start.now.parts.length < 2 || !start.health?.ready) return;
  /** The check that is running; an answer to an earlier one is not used. */
  let running: object | null = null, ended = false;
  const stop = (): void => {
    if (!running) return;
    running = null;
    // It stops at its next pause, before the next step goes into the queue.
    if (worker === desk) void ask(async (w) => w.noCheck()).catch(() => undefined);
  };
  const finish = (): void => {
    ended = true;
    unsubscribe();
    stop();
  };
  const follow = (s: ModelState): void => {
    if (ended) return;
    if (me !== session || s.now !== start.now || s.pegs !== start.pegs || s.hollow !== start.hollow || s.pegProblem || s.phase !== 'open' || triedNow(s)) return finish();
    if (s.busy || s.finding || s.plan || s.plane || s.choice) return stop();
    if (running || (asks(s) && s.joined?.now !== s.now)) return;
    if (s.lay.on && hasMagnets(s.joined?.magnets) && !waysNow(s) && !s.wayProblem) return;
    const mine = (running = {});
    const look = (...colors: [CheckColors?]): Promise<PartsFault[] | null> => ask(async (w) => (s.now.seats || colors.length ? w.checkParts(checkList(s), wanted(s), undefined, ...roomAsk(s), !!s.now.seats && s.lay.on, ...colors) : w.checkParts(checkList(s), wanted(s))));
    let colors: CheckColors = null;
    void (hasColors(s) ? checkColors(s).then((c) => { colors = c; return running === mine ? look(c) : null; }) : look()).then((faults) => {
      if (ended || running !== mine) return;
      running = null;
      const n = get();
      // The pegs were made anew, or a part lies another way: that is looked at again.
      if (faults && (n.joined !== s.joined || pocketDirections(n) !== pocketDirections(s))) return follow(n);
      finish();
      if (faults) set({ tried: inColors({ now: s.now, joined: s.joined, faults: withCuts(s, faults), shown: null, colors: !!colors, paint: s.paint, tidy: s.tidyColours }, n) });
    }).catch(() => { if (running === mine) { running = null; finish(); } });
  };
  const unsubscribe = useModel.subscribe(follow);
  follow(start);
}

/** Ends the wait for the pegs before a check. */
let endTry: (() => void) | null = null;
/** Looks at all parts, as they would be printed, for what would go wrong. Changes nothing, and can be stopped. */
export async function tryParts(): Promise<void> {
  if (correcting()) return;
  const me = session;
  if (get().busy || get().now.parts.length < 2) return;
  const mine = (stopping = {});
  clearTimeout(looking);
  asked++;
  set({ ...IDLE, tried: null, busy: 'Checking the parts…', stoppable: true });
  try {
    if (wanted(get()) && get().joined?.now !== get().now) {
      set({ busy: 'Working out the pegs and hollow parts first…' });
      // Stopped, it does not wait for them any longer; they go on.
      await Promise.race([placingNow(), new Promise<void>((go) => { endTry = go; })]);
      if (me !== session) return;
      if (stopping === mine && get().joined?.now !== get().now) throw new Error('The pegs or the hollow parts could not be made. Turn them off to check the parts without them.');
    }
    const s = get(), { now, joined } = s, pegs = wanted(s);
    // The roof of a pocket for a magnet depends on how the part is printed.
    if (stopping === mine && s.lay.on && hasMagnets(joined?.magnets) && !waysNow(s)) await findWays();
    if (me !== session) return;
    const { paint, tidyColours: tidy } = get(), looks = hasColors(get()), colors = looks && stopping === mine ? await checkColors(get()) : null;
    if (me !== session) return;
    const faults = stopping === mine ? await ask((a) => a.checkParts(checkList(get()), pegs, Comlink.proxy((stage: PartsCheckStage | RoomStage) => { if (me === session && stopping === mine) set({ busy: checkStage(stage) }); }), ...roomAsk(get()), get().lay.on, ...(looks ? [colors] as const : []))) : null;
    if (me !== session) return;
    const tried = faults && stopping === mine ? inColors({ now, joined, faults: withCuts(get(), faults), shown: null, colors: !!colors, paint, tidy }, get()) : null;
    set({ busy: null, ...(tried && { tried, ...(tried.faults.length > 0 && { marking: 'parts' as const, places: tried.faults.map((f) => f.place) }) }) });
  } catch (e) {
    if (me !== session) return;
    if (stopping !== mine && !fatal(e)) set({ busy: null });
    else fail(e);
  } finally {
    if (stopping === mine) stopping = null;
    if (me === session) set({ stoppable: false });
    endTry = null;
  }
}
/** Marks the findings on the model; one of them in front, with its part chosen and in view. Null: no marks any more. */
export function showFault(index: number | null, cuts?: PartsFault[]): void {
  if (correcting()) return;
  const s = get(), t = triedNow(s) ?? (cuts && { now: s.now, joined: s.joined, cutOnly: true, faults: cuts, colors: false, paint: s.paint, tidy: s.tidyColours }), f = index === null ? undefined : t?.faults[index];
  if (s.busy || !t) return;
  clearTimeout(looking);
  asked++;
  set({ ...IDLE, tried: { ...t, shown: f ? index : null }, ...(f && { selected: f.part, hidden: s.hidden.filter((k) => k !== f.part && k !== f.on), marking: 'parts', places: t.faults.map((o) => o.place), kept: t.faults.flatMap((_, i) => (i === index ? [] : [i])) }) });
}

/** Open the findings without moving the camera or choosing a part. */
export function markFindings(): void {
  if (correcting()) return;
  const s = get(), t = triedNow(s);
  if (!t || s.busy || !t.faults.length) return;
  clearTimeout(looking);
  asked++;
  set({ ...IDLE, tried: { ...t, shown: null }, marking: 'parts', places: t.faults.map((f) => f.place) });
}

export async function smoothModel(keepColours: boolean): Promise<void> {
  const s = get(), me = session;
  const area = s.around?.area;
  if (!(s.spots?.length || area) || !s.selected || s.busy) return;
  cutting = me;
  set({ busy: 'Making it smooth…', problem: null });
  try {
    const { selected } = s, kept = await ask((a) => a.keptOn(selected));
    if (me !== session) return;
    await make({ part: selected, smooth: { ...protectOf(kept), ...(area ? { spots: [], area } : { spots: s.spots! }), keepColours, ...(s.spotStops && { stops: { ...splitterDefaults.folds } }) } }, 0);
    if (me === session) done(s.selected);
  } catch (e) {
    if (me === session) fail(e);
  } finally {
    if (cutting === me) cutting = -1;
  }
}
/** Rebuilds the place a loop was drawn around. False when it was not done. */
export async function rebuildModel(): Promise<boolean> {
  const s = get(), me = session, area = s.around?.area;
  if (!s.around?.fresh || !area || !s.selected || s.busy) return false;
  cutting = me;
  set({ busy: 'Rebuilding the place…', problem: null });
  try {
    const { selected } = s, kept = await ask((a) => a.keptOn(selected));
    if (me !== session) return false;
    await make({ part: selected, smooth: { ...protectOf(kept), spots: [], area, keepColours: false, ...(s.spotStops && { stops: { ...splitterDefaults.folds } }), fresh: { ...splitterDefaults.rebuild } } }, 0);
    if (me !== session) return false;
    set({ staged: s.now, stagedSpared: s.spared });
    done(s.selected);
    return true;
  } catch (e) {
    if (me === session) fail(e);
    return false;
  } finally {
    if (cutting === me) cutting = -1;
  }
}
/** The rebuilt place stays: now it is saved. */
export function keepStaged(): void {
  if (!get().staged) return;
  set({ staged: null, stagedSpared: null });
  keep();
}
/** `fit`: the other parts make room, so that it still goes back in its place. */
export async function repairModel(aroundMm: number, fit: boolean): Promise<void> {
  const s = get(), me = session;
  const places = (s.places ?? []).map((p) => p.id).filter((id) => !s.kept.includes(id));
  if (!s.mend || !places.length || !s.selected || s.busy) return;
  cutting = me;
  set({ busy: 'Making the part whole…', problem: null });
  try {
    await make({ part: s.selected, repair: { places, aroundMm, fit } }, 0);
    if (me === session) done(s.selected);
  } catch (e) {
    if (me === session) fail(e);
  } finally {
    if (cutting === me) cutting = -1;
  }
}

const size = (v: number): string => (v < 100 ? `${v.toFixed(v < 10 ? 1 : 0)} mm³` : `${(v / 1000).toFixed(v < 10_000 ? 1 : 0)} cm³`);

/** Of the step made last, while kept steps are made again: it gave other parts than it was kept with (`madeOtherwise`). */
let cameOutOtherwise = false;
/**
 * A kept step that came out otherwise, while the steps after it wait (`rest`): where it is among the cuts, and what it was kept with
 * (nothing, in a recipe from before). In the model it has what it made now; what is stored has it as it was kept for as long as steps
 * wait, so that they are held back the next time too. Once they are gone (a new cut, undo, another size) it is stored as it is now.
 */
let held: { session: number; at: number; made: number[] | undefined } | null = null;
/** Whether the recipe that was opened had its steps kept with what they made (`Recipe.checked`). */
let checkedBefore = true;
/** Makes one step and shows its parts. `of`: how many places there were to choose from. Gives the exact places instead when those are others. */
/** `colours`, of a split by colour: for each mask of the step the colour parts it was made of, to name one that could not be cut. */
async function make(...a: Parameters<typeof makeStep>): Promise<PlaceData[] | null> {
  if (get().staged && remaking !== session) throw new Error('Choose first whether the rebuilt place stays.');
  working(get().name);
  try {
    const [step] = a;
    // Colours touched up by hand are made again one place after the other, so that each can be undone by itself as before; the oldest ones together.
    if ('touch' in step && remaking === session) for (let n = Math.max(1, step.touch.marks.length - splitterDefaults.heal.undoMost); n < step.touch.marks.length; n++) {
      await makeStep({ ...step, touch: { ...step.touch, marks: step.touch.marks.slice(0, n) } }, 0);
      if (remaking !== session) return null;
    }
    return await makeStep(...a);
  } finally {
    working(null);
  }
}
/** How far the last step that made something smooth moved the surface, mm: a plan that smooths first says it with its parts. */
let smoothMovedMm = 0;
/** Said after a step that is meant to change the shape: by how much at most. Nothing under a hundredth of a mm. */
export const movedWords = (mm: number): string => (mm >= 0.01 ? `, and the surface moved by up to ${mm.toFixed(2)} mm there` : '');
/** Parts of a plan that were left on, and why. */
export interface Stayed { name: string; why: 'tiny' | 'round' | 'thin' | 'bare' }
/** The same in words, each reason once. */
export function stayedWords(stayed: readonly Stayed[]): string {
  const say = (why: Stayed['why'], one: string, more: string): string => { const its = stayed.filter((s) => s.why === why).map((s) => s.name); return its.length ? ` Left on, as ${its.length === 1 ? one : more}: ${its.join(', ')}.` : ''; };
  return say('tiny', 'it cannot come off cleanly', 'they cannot come off cleanly') + say('round', 'it could not be put back on', 'they could not be put back on') + say('thin', 'a wall beside it would be too thin to print', 'a wall beside them would be too thin to print') + say('bare', 'cutting it off would leave a bare or torn place on the figure', 'cutting them off would leave bare or torn places on the figure');
}
/** While a plan is cut and there is more to cut after this one: a part on which something else still hangs is not cut yet (`WAITS`). */
let mayWait: MayWait = false;
/** And that part is one only for its colour: left on where it would be no good part (`colourCut.ts`). */
let forColour = false;
/** A part of a plan that is cut as the app thinks best: left on where its cut would lose skin that shows, or tear (`BARE`). Not one cut off by hand, nor one with a connector chosen by hand: that is cut as asked. */
/** 'apart': others can still come off before it, so it is not cut so that it locks. */
let planned: boolean | 'apart' = false;
/** The pieces that the last cut of an object was asked for, by key: more than one where its area lies in several places. */
let askedFor: readonly string[] = [];
/** A place that was touched up and kept its colour, and why. */
/** Which protection the touches of a step were made with: its list of triangles, and the number the worker gave it. */
const touchKept = new WeakMap<Spared, number>();
export class NotTouched extends Error { constructor(readonly why: HealWhy) { super(why); } }
/** Each place touched up is a step back, and each holds the whole model: the oldest ones go, but not the model before all of them. */
function fewerTouched(past: Shown[], part: string): Shown[] {
  const mine = past.filter((p) => { const c = p.cuts.at(-1); return !!c && 'touch' in c && c.part === part && !p.partChoice && p.protection === undefined && !p.choices && !p.lay && !p.paint && !p.tidy; });
  if (mine.length < splitterDefaults.heal.undoMost) return past;
  const gone = mine[0]!;
  ask((a) => a.forget(gone.parts.map((p) => p.key))).catch(() => undefined);
  return past.filter((p) => p !== gone);
}
/** Touches up the colours of the whole model at one place more (CX-66). The step before goes on when it was one of these. Rejects with `NotTouched` when nothing changed. */
export async function touchModel(mark: HealMark): Promise<void> {
  const s = get(), me = session, last = s.now.cuts.at(-1), before = last && 'touch' in last ? last : null, key = s.now.parts[0]?.key;
  if (!key || s.busy || !uncut(s)) return;
  cutting = me;
  asked++;
  set({ busy: 'Changing the color…', problem: null });
  try {
    const kept = await ask((a) => a.keptOn(key));
    if (me !== session) return;
    // Something else is protected than at the last touch: a step of its own.
    const goesOn = before && JSON.stringify(before.touch.sizes) === JSON.stringify(touchSizes()) && (before.touch.protect ? touchKept.get(before.touch.protect) : undefined) === kept?.id;
    const step: TouchStep = goesOn && (kept || !before.touch.protect) ? { part: before.part, touch: { ...before.touch, marks: [...before.touch.marks, mark] } } : { part: key, touch: { marks: [mark], sizes: touchSizes(), ...protectOf(kept) } };
    if (kept && !goesOn) touchKept.set(step.touch.protect!, kept.id);
    const painted = handOf()[key];
    await make(step, 0);
    if (me !== session) return;
    done(key);
    // The skin was divided anew, and older touches are let go: what was put on by hand goes over to the model as it is now.
    const now = get().now.parts[0]!.key;
    if (painted) {
      const paint = await ask((a) => a.handOn(now, painted));
      if (me === session && paint) { set((n) => ({ paint: { ...n.paint, hand: { ...n.paint.hand, [now]: paint } } })); keep(); }
    }
  } catch (e) {
    if (me !== session) return;
    if (e instanceof NotTouched) { set({ busy: null }); throw e; }
    fail(e);
  } finally {
    if (cutting === me) cutting = -1;
  }
}
/** The numbers and colours that were given to the parts at the end of a cut are kept with its last step: opened again, undone and redone, the parts have them too. */
function withLooks(now: Shown, was: readonly ModelPart[]): Shown {
  const last = now.cuts.at(-1), old = new Map(was.map((p) => [p.key, p]));
  if (!last || !now.parts.some((p) => p.number !== old.get(p.key)?.number || p.tint !== old.get(p.key)?.tint)) return now;
  const looks: PartLooks = { version: 1, parts: Object.fromEntries(now.parts.map((p) => [p.key, { number: p.number, ...(p.tint && { tint: p.tint }) }])) };
  return { ...now, cuts: [...now.cuts.slice(0, -1), { ...last, looks }] };
}
/** The parts of a step made again, with the numbers and colours kept with it; as they are when it made other parts than then. */
function lookedAs(parts: ModelPart[], looks: PartLooks | undefined): ModelPart[] {
  if (!looks || Object.keys(looks.parts).length !== parts.length || !parts.every((p) => looks.parts[p.key])) return parts;
  return parts.map((p) => { const { tint: _, ...plain } = p; return { ...plain, ...looks.parts[p.key]! }; });
}
/** Keeps what was brushed as one step, if anything was. False when it could not be. */
export async function sculptModel(): Promise<boolean> {
  const s = get(), me = session, key = s.now.parts[0]?.key;
  if (!key || s.busy || !uncut(s)) return false;
  cutting = me;
  asked++;
  set({ busy: 'Keeping the new shape…', problem: null });
  try {
    const sculpt = await ask((a) => a.sculptSteps());
    if (me !== session) return false;
    if (!sculpt) { set({ busy: null }); return true; }
    await make({ part: key, sculpt }, 0);
    if (me === session) done(key);
    return true;
  } catch (e) {
    if (me === session) fail(e);
    return false;
  } finally {
    if (cutting === me) cutting = -1;
  }
}
/** Keeps the wide surfaces as they were made even, as one step. False when that could not be. */
export async function evenModel(share: number): Promise<boolean> {
  const s = get(), me = session, key = s.now.parts[0]?.key;
  if (!key || s.busy || !uncut(s)) return false;
  cutting = me;
  asked++;
  set({ busy: 'Keeping the new shape…', problem: null });
  try {
    const even = await ask((a) => a.evenStep(key, share));
    if (me !== session) return false;
    await make({ part: key, even }, 0);
    if (me === session) done(key);
    return true;
  } catch (e) {
    if (me === session) fail(e);
    return false;
  } finally {
    if (cutting === me) cutting = -1;
  }
}
async function makeStep(input: CutStep | string[], of: number, onStage?: (stage: 'shaping' | 'cutting' | 'checking', attempt: number) => void, limit?: number, colours?: ShownColour[][], request?: HandRequest): Promise<PlaceData[] | null> {
  let step: CutStep = Array.isArray(input) ? { part: input[0]!, drop: true } : input;
  const drops = Array.isArray(input) ? input : 'drop' in step ? [step.part] : [];
  const me = session, from = get().now, last = from.cuts.at(-1), goesOn = 'touch' in step && !!last && 'touch' in last && last.part === step.part, old = goesOn ? from.parts[0] : from.parts.find((p) => p.key === step.part);
  if (!old) throw new Error('This part is no longer there.');
  if (remaking !== me) spareLocked([step.part, ...('rejoin' in step ? step.rejoin.gone : [])]);
  // Start the preview alongside the cut. A failed preview gets no second try.
  const checkOld = remaking !== me && !cuttingPlan() && wanted(get()) && pegsFor(get()) && !get().joined;
  const preview = checkOld ? placing.then(() => {
    if (me === session && get().now === from && !get().joined && !get().pegProblem) return place();
  }) : null;
  const cutAsk = <T extends { parts: { key: string }[] | null }>(job: (a: Desk['api']) => Promise<T>): Promise<T> => {
    if (!desk?.api.handInput || !isCutting() || get().splitting || cuttingPlan() || remaking === me || 'divide' in step) return ask(job);
    return runHand(desk, () => newDesk('hand-cut'), step.part, 'Preparing the cut', (api, say) => {
      onStage = (stage, attempt) => say(handStage(stage, attempt));
      say('object' in step ? 'Working out where to cut' : 'plane' in step || 'grid' in step ? 'Cutting through the part' : 'Cutting along the line');
      return job(api);
    }, request).catch((e: unknown) => {
      // A trap in the cutter of this cut cannot damage the open model. No other way is tried then: it would take as long and end the same.
      throw e instanceof Error && !(e instanceof Lost) && !TOO_LARGE.test(e.message) && stops(e) ? new HandBroke() : e;
    });
  };
  const depth = step.part.split('.').length - 1, whole = Math.hypot(...old.max.map((v, k) => v - old.min[k]!));
  const go = whole * splitterDefaults.apartShare * 0.8 ** depth, mid = (p: { min: Vec3; max: Vec3 }): Vec3 => p.min.map((v, k) => (v + p.max[k]!) / 2) as Vec3;
  const taken = new Set(get().past.concat(from).flatMap((s) => (s.parts.length > 1 ? s.parts.map((p) => p.number) : [])));
  let next = Math.max(0, ...taken);
  if (remaking !== me) step = withSeams(step); // a cut kept from before is made again as it was
  const fix = seamsOf(step);
  let health = from.health, seams: Seams | undefined, seats: Seat[] | undefined, made: ModelPart[], stored: CutStep, movedMm = 0, said: string | null = null, warn = false, safer = false, tapered = false;
  /** Other parts that changed with it, by the name they had. */
  const also = new Map<string, ModelPart>();
  if ('object' in step || 'divide' in step) {
    const clean = 'divide' in step ? { fill: false, kind: step.divide.connector.kind, gapMm: step.divide.connector.gapMm, cleanup: 1 } : cleanAsk(step);
    const asked = step, cutIt = (how: typeof clean) => cutAsk((a) => ('divide' in asked
      ? a.divide(asked.part, asked.divide.line, asked.divide.along, asked.divide.connector.kind, asked.divide.connector.gapMm, asked.divide.sizes, fix)
      : a.cutOut(asked.part, asked.object, asked.deeper ?? null, limit, how, asked.smoothSeam === true, onStage && Comlink.proxy(onStage), fix, ...((planned ? [mayWait || undefined, forColour, planned] : mayWait ? [mayWait] : []) as [MayWait?, boolean?, (boolean | 'apart')?]))));
    let r = await cutIt(clean), apart = false;
    // What came loose with it was left on it. Where it then hooks behind a part that is off already, that is a part of its own after all.
    if ('joined' in r && r.joined && clean && remaking !== me && me === session) {
      const first = r.parts, off = first.find((p) => p.chosen)!, ways = [off, ...first.filter((p) => p !== off)].map((p) => ({ key: p.key, ways: p.out ? [p.out, ...(p.clean?.aside ? [p.clean.aside] : [])] : [] })), others = from.parts.filter((p) => p !== old).map((p) => ({ key: p.key, ways: Math.hypot(...p.way) ? [p.way] : [] }));
      if (await ask((a) => a.locked([...ways, ...others]))) {
        apart = true;
        r = await cutIt({ ...clean, apart: true } as typeof clean);
        const gone = first.map((p) => p.key).filter((k) => !r.parts.some((p) => p.key === k));
        if (gone.length) await ask((a) => a.forget(gone));
      }
    }
    ({ seams, seats } = r);
    const { parts, blocked, unfilled, seated, failed, skipped } = r;
    if (me !== session) return null;
    askedFor = parts.filter((p) => p.chosen).map((p) => p.key);
    safer = 'safer' in r && r.safer === true;
    // A divide is kept with the sizes its connector was made with, so it is made again the same.
    stored = 'divide' in step && 'sizes' in r ? { ...step, divide: { ...step.divide, sizes: r.sizes as DivideSizes } } : apart ? { ...step, apart } as CutStep : step;
    if (blocked) said = 'Split off. Something lies a little in front of it, so it may not slide straight out.';
    if (clean && 'divide' in step && clean.kind === 'none') said = 'The part is in two pieces.';
    else if (clean) {
      said = cleanWords(parts.filter((p) => p.chosen).map((p) => p.clean), clean.fill, clean.kind !== 'none', unfilled ?? 0, failed ?? null, seated ?? 0);
      warn = !!failed;
    }
    if (skipped?.length) {
      // The others are made; the ones that could not be cut stay with the rest, and that is said, by the colours the list showed for them.
      said = `${said ?? 'Split off.'} ${skippedWords(skipped.map((k) => ({ ...k, colours: colours?.[k.index] })))}`;
      warn = true;
    }
    // An object comes out the way it was set in, or where it catches along that, the way beside it that is free. The largest piece of the rest stays; what else came loose goes away from it.
    const base = parts.find((p) => !p.chosen) ?? parts[0]!; // nothing is left of it when only a lump of the inside stayed
    made = parts.map((d) => {
      const away = mid(d).map((v, k) => v - mid(base)[k]!) as Vec3, far = Math.hypot(...away) || 1, out = (d.chosen && (d.clean?.aside ?? d.out)) || (away.map((v) => v / far) as Vec3);
      const p = partOf(d, d === base ? old.way : (old.way.map((w, k) => w + goFor(d, out, go, whole) * out[k]!) as Vec3), ++next);
      return d.chosen && d.clean ? { ...p, clean: d.clean, ...(holdsItself(d.clean) && { sits: { as: d.key, from: step.part } }) } : p;
    });
  } else if ('size' in step) {
    const r = await ask((a) => a.resize(step.part, step.size.factor));
    if (me !== session) return null;
    stored = step;
    made = [partOf(r, old.way, old.number)];
  } else if ('base' in step) {
    const r = await ask((a) => a.base(step.part, step.base));
    if (me !== session) return null;
    stored = step;
    const { addedMm3: more, removedMm3: less } = r, little = 1e-3 * r.part.volumeMm3;
    said = more < little && less < little ? 'The base is flat. There was nothing to fill and nothing to take away.' : `The base is made: ${size(more)} filled, ${size(less)} taken away below it.`;
    made = [partOf(r.part, old.way, old.number)];
  } else if ('enhance' in step) {
    const r = await ask((a) => a.enhance(step.part, step.enhance, from.parts.filter((p) => p !== old).map((p) => p.key)));
    if (me !== session) return null;
    // Kept with the number of steps it took, so that it is made again the same, whatever the settings are then.
    stored = { ...step, enhance: { ...step.enhance, levels: r.levels } };
    made = [partOf(r.part, old.way, old.number)];
    said = `Enhanced: ${r.before.toLocaleString('en')} triangles became ${r.after.toLocaleString('en')}. Sharp edges, cut faces and colors stay as they were.`;
  } else if ('lighten' in step) {
    const again = remaking === me, stage = Comlink.proxy((pass: number, what: LightenStage) => { if (me === session && stopping) set({ busy: lighterStage(pass, what) }); });
    const r = await ask((a) => a.lighten(step.part, step.lighten, again ? undefined : stage));
    if (me !== session) return null;
    // Also when it was ready just as it was stopped.
    if (!r || (!again && !stopping)) {
      // It took the name of a part that Redo may still hold: that one gets it back.
      if (r) await ask((a) => a.takeBack(r.part.key));
      throw new Stopped();
    }
    stored = { ...step, lighten: { ...step.lighten, done: r.done } };
    made = [partOf(r.part, old.way, old.number)];
    said = lighterWords(r.done);
  } else if ('ready' in step) {
    const again = remaking === me, stage = Comlink.proxy((job: ReadyJob, pass?: number, what?: LightenStage | ThroughStage) => { if (me === session && stopping) set({ busy: readyStage(job, pass, what) }); });
    const r = await ask((a) => a.makeReady(step.part, step.ready, again ? undefined : stage));
    if (me !== session) return null;
    if (!r || (!again && !stopping)) {
      if (r?.part) await ask((a) => a.takeBack(r.part!.key));
      throw new Stopped();
    }
    if (!r.part) throw new Unchanged(r.done.left ? 'This could not be done to this model without harm, so nothing was changed.' : 'There was nothing to change.');
    // Named only where it did something: a version from before refuses a step with it.
    const jobs = step.ready.jobs.filter((j) => (j !== 'through' || r.done.through || r.done.left?.includes('through')) && (j !== 'picture' || r.done.picture));
    stored = { ...step, ready: { ...step.ready, jobs, done: r.done } };
    made = [partOf(r.part, old.way, old.number)];
    health = r.health;
    said = `${doneLines(r.done, step.ready.from).join('. ')}. Undo takes it back.`;
  } else if ('free' in step) {
    const r = await ask((a) => a.free(step.part, step.free)), n = step.free.things.length;
    if (me !== session) return null;
    if (!r) throw new Stopped();
    stored = step;
    made = [partOf(r.part, old.way, old.number)];
    health = r.health;
    said = `${n === 1 ? `${step.free.things[0]!.name}: free now` : `${n} parts are free now`}, with a gap of ${step.free.sizes.gapMm} mm. Undo takes it back.`;
  } else if ('touch' in step) {
    const r = await ask((a) => a.touch(step.part, step.touch.marks, step.touch.sizes, goesOn ? old.key : undefined, step.touch.protect, remaking !== me));
    if (me !== session) return null;
    if (!r.part) throw new NotTouched(r.why!);
    stored = step;
    made = [partOf(r.part, old.way, old.number)];
  } else if ('shift' in step) {
    const r = await ask((a) => a.shift(step.part, step.shift));
    if (me !== session) return null;
    stored = step;
    made = [partOf(r.part, old.way, old.number)];
    said = `It is moved by ${r.movedMm.toFixed(1)} mm. Undo takes it back.`;
  } else if ('sculpt' in step) {
    const r = await ask((a) => a.sculpt(step.part, step.sculpt));
    if (me !== session) return null;
    stored = step;
    made = [partOf(r.part, old.way, old.number)];
    said = `The new shape is kept${movedWords(r.movedMm)}.`;
  } else if ('even' in step) {
    const r = await ask((a) => a.evenOut(step.part, step.even));
    if (me !== session) return null;
    stored = step;
    made = [partOf(r.part, old.way, old.number)];
    said = `Wide surfaces are even now${movedWords(r.movedMm)}. Folds, the face and the hair stay as they were.`;
  } else if ('smooth' in step) {
    const r = await ask((a) => { const { spots, keepColours, area, triangles, stops, fresh, protect, even } = step.smooth; return even ? a.smooth(step.part, spots, keepColours, area, triangles, stops, fresh, protect, even) : protect ? a.smooth(step.part, spots, keepColours, area, triangles, stops, fresh, protect) : fresh ? a.smooth(step.part, spots, keepColours, area, triangles, stops, fresh) : a.smooth(step.part, spots, keepColours, area, triangles, ...(stops ? [stops] : [])); });
    if (me !== session) return null;
    stored = step;
    const p = partOf(r.part, old.way, old.number);
    made = [old.clean ? { ...p, clean: old.clean } : p];
    said = step.smooth.fresh ? `The place is rebuilt${movedWords(r.movedMm)}.` : `${step.smooth.triangles ? 'The rough places are' : step.smooth.area ? 'The place is' : step.smooth.spots.length === 1 ? 'The spot is' : 'The spots are'} smooth now: ${size(Math.abs(r.addedMm3))} ${r.addedMm3 < 0 ? 'taken away' : 'filled'}${movedWords(r.movedMm)}.`;
    smoothMovedMm = r.movedMm;
  } else if ('seam' in step) {
    const r = await cutAsk((a) => a.seamCut(step.part, step.seam.dots, step.seam.groove, step.cleanup !== undefined, undefined, fix)), n = r.plane.normal;
    if (me !== session) return null;
    ({ seams, seats } = r);
    stored = step;
    // The piece moves out along its floor, the rest stays.
    made = (r.parts ?? []).map((d) => partOf(d, d.key === r.piece ? (old.way.map((w, k) => w + goFor(d, n, go, whole) * n[k]!) as Vec3) : old.way, ++next));
    said = `Cut along the loop. The piece stands on a flat face of ${Math.round(r.floorMm2)} mm² that goes ${r.depthMm.toFixed(1)} mm into the part.`;
  } else if ('outline' in step) {
    const r = await cutAsk((a) => a.outlineCut(step.part, step.outline, fix)), n = r.way;
    if (me !== session) return null;
    ({ seams, seats } = r);
    stored = step;
    // The piece moves out the way it comes off, the rest stays.
    made = (r.parts ?? []).map((d) => partOf(d, d.key === r.piece ? (old.way.map((w, k) => w + goFor(d, n, go, whole) * n[k]!) as Vec3) : old.way, ++next));
  } else if ('taper' in step) {
    const r = await cutAsk((a) => a.taperCut(step.part, step.taper, fix)), n = step.taper.way;
    if (me !== session) return null;
    ({ seams, seats } = r);
    stored = step;
    tapered = true;
    // The piece moves out the way it comes off, the rest stays.
    made = (r.parts ?? []).map((d) => partOf(d, d.key === r.piece ? (old.way.map((w, k) => w + goFor(d, n, go, whole) * n[k]!) as Vec3) : old.way, ++next));
  } else if ('band' in step) {
    const r = await ask((a) => a.bandCut(step.part, step.band.points, step.band.way, fix)), n = r.plane.normal;
    if (me !== session) return null;
    ({ seams, seats } = r);
    stored = step;
    // The middle moves out the way it looks, the ring stays.
    made = (r.parts ?? []).map((d) => partOf(d, d.key === r.piece ? old.way : (old.way.map((w, k) => w + goFor(d, n, go, whole) * n[k]!) as Vec3), ++next));
    said = 'Cut the band off as a ring. What it was round goes through it.';
  } else if ('grid' in step) {
    const r = await cutAsk((a) => a.gridCut(step.part, step.grid, fix)), { layers } = step.grid.cuts, manyOf = ({ cell: [, , z] }: { cell: GridCounts }): GridCounts => [layers[z]!.x.length + 1, layers[z]!.y.length + 1, layers.length];
    if (me !== session) return null;
    ({ seams } = r);
    stored = step;
    // Each goes out of the middle of the grid by its place in it.
    made = r.parts.map((d) => partOf(d, old.way.map((w, k) => w + go * (d.cell[k]! - (manyOf(d)[k]! - 1) / 2)) as Vec3, ++next));
    gridJoints = r.joints;
    const flat = r.joints.filter((j) => !j.level && !j.rails && !j.bare).length, slid = r.joints.filter((j) => j.rails).length;
    // One in a hollow of another does not come down past it.
    const numberOf = (key: string): number => made.find((p) => p.key === key)!.number, inside = r.caught.map(([a, b]) => `Part ${numberOf(a)} inside Part ${numberOf(b)}`);
    said = `${made.length} pieces. ${slid ? 'Put them together in the order of their numbers, each down from above.' : 'No piece had room for a rail.'}${flat && slid ? ` ${flat} ${flat === 1 ? 'joint has' : 'joints have'} no room for a rail and ${flat === 1 ? 'stays' : 'stay'} flat, for glue.` : ''}${inside.length ? ` ${inside.slice(0, 3).join(', ')}${inside.length > 3 ? ` and ${inside.length - 3} more` : ''}: put in both together.` : ''}`;
    warn = flat > 0 || inside.length > 0;
  } else if ('loop' in step) {
    const r = await cutAsk((a) => a.loopCut(step.part, step.loop.points, step.loop.way, !!step.loop.rim, step.loop.foot ?? null, step.loop.footStop ?? null, fix, !!step.loop.shell)), n = r.plane.normal;
    if (me !== session) return null;
    ({ seams, seats } = r);
    stored = step;
    // The piece moves out along its floor, the rest stays.
    made = (r.parts ?? []).map((d) => partOf(d, d.key === r.piece ? (old.way.map((w, k) => w + goFor(d, n, go, whole) * n[k]!) as Vec3) : old.way, ++next));
    said = `Cut along the edge. The piece has a flat face of ${Math.round(r.floorMm2)} mm² that goes ${r.depthMm.toFixed(1)} mm into the part.`;
  } else if ('drop' in step) {
    if (from.parts.length < 2) throw new Error('This is the only part, so it stays.');
    stored = step;
    made = [];
  } else if ('rejoin' in step) {
    const r = await ask((a) => a.rejoin(step.part, step.rejoin.whole, step.rejoin.gaps, step.rejoin.sizes));
    if (me !== session) return null;
    if (!r.part) throw new NotRejoined(r.why!);
    stored = step;
    made = [partOf(r.part, old.way, old.number)];
  } else if ('repair' in step) {
    const r = await ask((a) => a.repair(step.part, step.repair.places, step.repair.aroundMm, step.repair.fit ? from.parts.filter((p) => p !== old).map((p) => p.key) : []));
    if (me !== session) return null;
    stored = step;
    made = [partOf(r.part, old.way, old.number)];
    for (const { from: key, part } of r.room) {
      const was = from.parts.find((p) => p.key === key)!;
      also.set(key, { ...partOf(part, was.way, was.number), ...(was.flats && { flats: was.flats }) });
    }
    said = `The part is whole again: ${size(Math.abs(r.addedMm3))} ${r.addedMm3 < 0 ? 'less' : 'more'} than before.${also.size ? ` ${also.size === 1 ? 'One other part' : `${also.size} other parts`} made room for it.` : ''}`;
  } else {
    const r = await cutAsk((a) => a.cut(step.part, step.plane, step.at && { at: step.at, of }, fix, step.bend?.line)), n = step.plane.normal;
    if (me !== session) return null;
    if (!r.parts) return r.places;
    ({ seams, seats } = r);
    const { parts } = r;
    stored = { ...step, at: r.at };
    movedMm = r.movedMm;
    made = parts.map((d) => {
      // Along the cut, and a little away from the middle so that two arms cut at once do not go side by side.
      const out = mid(d).map((v, k) => v - mid(old)[k]!) as Vec3, along = dot(out, n);
      const way = old.way.map((w, k) => w + d.side * go * n[k]! + (parts.length > 2 ? 0.5 * (out[k]! - along * n[k]!) : 0)) as Vec3;
      return partOf(d, way, ++next);
    });
  }
  if (made.length === 1 && old.cutCheck && !made[0]!.cutCheck && 'smooth' in step) made[0]!.cutCheck = old.cutCheck;
  // A part with a flat back is laid on it, and so is what is left of it when its middle is taken out.
  made = made.map((p) => { const down = p.clean?.down && p.clean.connectors.some((c) => c.flat) ? p.clean.down : old.flatDown; return down ? { ...p, flatDown: down } : p; });
  // What stays where it was is the same part, with the connector it had.
  const { sits } = old;
  if (sits && !('rejoin' in step)) made = made.map((p) => (!p.sits && (made.length === 1 || p.way === old.way) ? { ...p, sits } : p));
  if (remaking !== me) await sparesLocked(from, made, also, 'rejoin' in step ? step.rejoin.gone : drops);
  if (me !== session) return null;
  if (preview && made.length > 1) {
    // Give a running preview one debounce interval after the cut is ready.
    // Changing the parts cancels any preview that is still running.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([preview, new Promise<void>((resolve) => { timer = setTimeout(resolve, PREVIEW_DELAY_MS); })]);
    } finally { clearTimeout(timer); }
    if (me !== session) return null;
    if (get().now !== from) throw new Error('The parts changed. Try the cut again.');
  }
  // A flat face stays one for both sides, whatever is cut from them later.
  const plain = made.find(liesFlat), flats: readonly FlatCut[] = [...(old.flats ?? []), ...(plain ? [{ cut: old.key, way: plain.clean!.way ?? null, ...(plain.clean!.aside && { aside: plain.clean!.aside }), ...('cleanup' in step && step.cleanup && { cleanup: step.cleanup }) }] : tapered && 'taper' in step ? [{ cut: old.key, way: step.taper.way }] : [])];
  if (flats.length) made = made.map((p) => ({ ...p, flats }));
  // Kept with what it made, so that it shows when it comes out otherwise another day.
  const volumes = made.map((p) => p.volumeMm3), again = remaking === me;
  cameOutOtherwise = again && madeOtherwise(step, volumes, safer, checkedBefore);
  stored = { ...stored, made: again && !cameOutOtherwise && step.made ? step.made : madeOf(volumes), ...(!again && cuttingPlan() && begun?.session === me && from.cuts.length > begun.cuts && { withLast: true as const }) };
  const i = from.parts.indexOf(old), s = get(), others = (p: ModelPart): ModelPart => also.get(p.key) ?? p, out = 'rejoin' in step ? new Set(step.rejoin.gone) : drops.length > 1 ? new Set(drops) : null, stay = (l: ModelPart[]): ModelPart[] => (out ? l.filter((p) => !out.has(p.key)) : l).map(others), now = { parts: lookedAs([...stay(from.parts.slice(0, i)), ...made, ...stay(from.parts.slice(i + 1))], step.looks), cuts: [...(goesOn ? from.cuts.slice(0, -1) : from.cuts), stored], ...((from.seats || seats) && { seats: [...(from.seats ?? []), ...(seats ?? [])] }), ...(health && { health }) };
  // Keep ordinary drop steps in saved designs. Replay them as one Undo step.
  for (const part of drops.slice(1)) now.cuts.push({ part, drop: true, made: madeOf([]), withLast: true });
  if (preview && made.length > 1 && !s.joined) {
    withoutPlaces.add(now);
    toast('The cut went through without the old connector positions. Check the new joints.', 'warning');
  }
  if (!again && made.length > 1 && s.pegs.on && s.joined?.now === from && s.joined.positions) {
    const affected = (keys: string[]): boolean => keys.includes(step.part) && !keys.some((k) => k in s.locks);
    beforeCut.set(now, {
      name: partNamed(s, old),
      children: made.map((p) => p.key),
      neighbors: [
        ...s.joined.joints.filter((j) => j.pegs),
        ...s.joined.magnets.filter((m) => m.pairs.length),
      ].flatMap(({ between }) => between.includes(step.part) ? between.filter((k) => k !== step.part) : []),
      magnets: s.joined.magnets.filter((m) => affected(m.between)),
      positions: new Map([...s.joined.positions].filter(([key]) => affected(key.split('|')))),
    });
  }
  const gone = s.future.flatMap((f) => f.parts.map((p) => p.key)).filter((k) => ![now, from, ...s.past].some((f) => f.parts.some((p) => p.key === k)));
  ask((a) => a.forget(gone)).catch(() => undefined);
  // Pieces now loose: show it, unless the slider was moved already.
  // After an object the rest is next in line, for the next object.
  const onward = 'object' in step || 'divide' in step ? made.find((p) => p.way === old.way)! : made[0] ?? now.parts.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a)), loose = now.parts.length > 1;
  asked++;
  set({ ...IDLE, choosing: s.choosing && 'object' in step && !limit, now, past: goesOn ? fewerTouched([...s.past, from], step.part) : [...s.past, from], future: [], selected: onward.key, apart: s.apart || (loose ? splitterDefaults.apartAfterCut : 0), health: health ?? openedHealth });
  if (of && Math.abs(movedMm) >= 0.0005) toast(`The cut was moved by ${Math.max(0.01, Math.abs(movedMm)).toFixed(2)} mm, so that it leaves no thin film.`);
  seamsNow = joinSeams(seamsNow, seams);
  // A plan can undo a trial cut. Keep its warning with the step until the plan settles.
  if (operation?.session === me && recutting !== me) {
    if (warn && said) operation.warnings.set(stored, said);
    return null;
  }
  if (seamWords(seams)) said = `${said ?? 'Cut.'} ${seamWords(seams)}`;
  // Only when it was asked for now, not when a kept model is opened.
  if (said && isCutting() && recutting !== session) toast(said, warn ? 'warning' : 'object' in step ? 'info' : 'success', 'object' in step && (step.fill !== undefined || step.connector) ? 8000 : undefined);
  return null;
}

export async function cutModel(): Promise<void> {
  const s = get(), me = session;
  if (!s.plane || !s.selected || !s.places?.length || s.busy) return;
  const chosen = s.places.filter((p) => !s.kept.includes(p.id));
  if (!chosen.length) return set({ problem: 'Choose at least one red spot to cut.' });
  const all = chosen.length === s.places.length;
  cutting = me;
  set({ busy: 'Cutting…', problem: null });
  try {
    const others = await make({ part: s.selected, plane: s.plane, at: all ? null : chosen.map(({ centre, areaMm2, reachMm }) => ({ centre, areaMm2, reachMm })) }, s.places.length);
    if (me !== session) return;
    if (others) return set({ busy: null, places: others, kept: [], problem: `Looked at closely, the cut goes through ${others.length} ${others.length === 1 ? 'place' : 'places'}. Choose again which ones to cut. Nothing was cut yet.` });
    done(s.selected);
  } catch (e) {
    if (me === session) fail(e);
  } finally {
    if (cutting === me) cutting = -1;
  }
}
/**
 * Cuts all parts that are shown until everything fits the plate and no cut would save much support. Every cut is a step like one by
 * hand: it can be undone, and is made again when the model is opened. `most`: how many parts this split may make, as for a split at
 * joints: at most `most - 1` cuts, each adding one part. The parts the model has already do not count against it (CX-35g).
 */
export async function splitByItself(most: number, plate: PlateSize): Promise<void> {
  if (correcting()) return;
  const s = get(), me = session;
  if (s.busy || s.phase !== 'open' || !s.health?.ready) return;
  clearTimeout(looking);
  asked++;
  cutting = me;
  const { widthMm, depthMm, heightMm } = plate, ideas = new Map<string, Awaited<ReturnType<ModelWorkerApi['suggest']>>>();
  let mine = s.now.parts.map((p) => p.key).filter((k) => !s.hidden.includes(k) && !(k in s.locks)), cuts = 0;
  const end = s.now.parts.length + most - 1;
  set({ ...IDLE, splitting: 'on', busy: 'Looking for the best cut…' });
  const goesOn = (): boolean => me === session && get().splitting === 'on';
  try {
    while (goesOn() && get().now.parts.length < end) {
      for (const key of mine) {
        if (!ideas.has(key)) ideas.set(key, await ask((a) => a.suggest(key, { widthMm, depthMm, heightMm })));
        if (!goesOn()) break;
      }
      if (!goesOn()) break;
      // Only to fit the printer: a straight cut through a figure that fits leaves a seam that does not look natural (owner, 2026-12-21).
      const key = mine.find((k) => ideas.get(k)!.idea?.why === 'size');
      if (!key) break;
      const was = new Set(get().now.parts.map((p) => p.key));
      set({ busy: `Making cut ${cuts + 1}…` });
      try {
        const others = await make({ part: key, plane: ideas.get(key)!.idea!.plane, at: null }, 0);
        if (me !== session) return;
        if (others) throw new Error('The cut goes through other places than expected.');
      } catch (e) {
        if (me !== session) return;
        if (e instanceof Error && OUT_OF_MEMORY.test(e.message)) throw e;
        ideas.set(key, { ...ideas.get(key)!, idea: null }); // no clean cut there: this part stays
        continue;
      }
      cuts++;
      done(key);
      mine = [...mine.filter((k) => k !== key), ...get().now.parts.map((p) => p.key).filter((k) => !was.has(k))];
      set({ busy: 'Looking for the next cut…' });
    }
    if (me !== session) return;
    const stopped = get().splitting === 'stopping', unseen = stopped ? [] : mine.filter((k) => !ideas.has(k)), sizes = unseen.length ? await ask((a) => a.ways(unseen, false)) : [];
    if (me !== session) return;
    const left = mine.filter((k) => ideas.get(k)?.fits === false).length + sizes.filter((w) => !fitsHow(w.turned.size, plate) && !fitsHow(w.stands.size, plate)).length;
    set((n) => ({ busy: null, splitting: null, ...(cuts && { lay: laidFlat(n.lay) }) }));
    if (cuts) keep();
    toast(`${cuts ? `Made ${cuts} ${cuts === 1 ? 'cut' : 'cuts'}. Now there are ${get().now.parts.length} parts.` : stopped ? 'Stopped. Nothing was cut.' : 'Nothing was cut: every part fits the printer.'}${left ? ` ${left === 1 ? 'One part is' : `${left} parts are`} still too big for the printer: allow more parts.` : ''}`, left ? 'warning' : 'success', 8000);
  } catch (e) {
    if (me === session) fail(e);
  } finally {
    if (cutting === me) cutting = -1;
    if (me === session) {
      if (get().splitting) set({ splitting: null });
      placeSoon();
      layLater();
    }
  }
}
export const stopSplitting = (): void => { if (get().splitting) set({ splitting: 'stopping', busy: 'Stopping…' }); };
/** Keep positions across the state change that clears the old preview. */
const withoutPlaces = new WeakSet<Shown>();
const beforeResize = new WeakMap<Shown, Map<string, number>>();
const beforeCut = new WeakMap<Shown, { name: string; children: string[]; neighbors: string[]; magnets: JointMagnets[]; positions: Map<string, readonly Peg[]> }>();
/** A cut by the user is made: it takes the place of cuts that could not be made again. `busyStill`: the work goes on, so the model stays busy
 * and nothing else can change it in between. */

function done(part: string, busyStill = false, dropped?: string[]): void {
  const { now, past } = get(), was = past.at(-1)?.parts ?? [], last = now.cuts.at(-1)!;
  // Parts that are new in place of one: still the same part, under another key.
  const same = 'rejoin' in last ? [part] : 'base' in last || 'repair' in last || 'smooth' in last || 'enhance' in last || 'lighten' in last || 'ready' in last || 'touch' in last || 'sculpt' in last || 'even' in last || 'free' in last || 'shift' in last ? was.filter((p) => !now.parts.includes(p)).map((p) => p.key) : [];
  // Touched up again it is called by how many places were (`0.1`, `0.2`): not a part of the one before.
  const again = 'touch' in last ? now.parts[0]!.key : null, onto = (k: string): string => again ?? `${k}.1`, changed = dropped ?? (again !== null ? [again] : [part, ...same]);
  // Names and choices given to the parts of a cut that was undone do not belong to these.
  const fromBefore = (k: string): boolean => k === again || changed.some((c) => k.startsWith(`${c}.`));
  const others = <T>(all: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([k]) => !fromBefore(k)));
  // The very split that was kept has its choices for printing back.
  if (!bringKept(get().splits.find(isNow))) {
    // One kept before its choices were: the only ones known are those there are now.
    for (const k of get().splits) if (!choicesOf(k.id)) keepChoices(k.id, printNow());
    forgetParts(get().id, fromBefore);
  }
  const pieces = new Map(changed.map((c) => [c, now.parts.map((p) => p.key).filter((k) => k.startsWith(`${c}.`))]));
  set((n) => {
    const names = others(n.names), hidden = n.hidden.filter((k) => !changed.some((c) => k.startsWith(`${c}.`)) && !('drop' in last && now.parts.length === 1 && now.parts[0]!.key === k)); // the only one left has no list to show it again
    for (const k of same) {
      if (names[k]) names[onto(k)] = names[k];
      if (hidden.includes(k)) hidden.push(onto(k));
    }
    const onward = (keys: readonly string[]): string[] => keys.flatMap((k) => (same.includes(k) ? [k, onto(k)] : changed.some((c) => k.startsWith(`${c}.`)) ? [] : [k])), stay = onward(n.lay.stay), posed = n.lay.posed && onward(n.lay.posed), tilt = n.lay.tilt && others(n.lay.tilt), hand = n.lay.hand && others(n.lay.hand), down = n.lay.down && others(n.lay.down);
    for (const k of same) {
      if (tilt && k in tilt) tilt[onto(k)] = tilt[k]!;
      if (hand && k in hand) hand[onto(k)] = hand[k]!;
      if (down && k in down) down[onto(k)] = down[k]!;
    }
    // What holds a joint goes on with the parts that came of its two.
    const previous = beforeCut.get(now);
    const inherited = goOn(n.pegs, pieces, new Set(was.map((p) => p.key)), previous?.positions, previous?.magnets, withoutPlaces.has(now));
    // Automatic cuts also need a layout boundary when no connector was picked.
    const prior = past.at(-1);
    const pegs = prior && inherited.on && (inherited.layout ?? 1) < PEG_LAYOUT && (pieces.get(part)?.length ?? 0) > 1
      ? withJoints(inherited, {}, { peg: PEG_LAYOUT, magnet: MAGNET_LAYOUT }, prior.cuts).pegs : inherited;
    return { busy: busyStill ? n.busy : null, rest: [], ...(n.spared && n.spared.cuts >= now.cuts.length && { spared: null }), names, locks: others(n.locks), hollow: others(n.hollow), ...(n.paint.hand && { paint: tidyPaint({ ...n.paint, hand: others(n.paint.hand) }) }), hidden, lay: { ...n.lay, stay, ...(tilt && { tilt }), ...(hand && { hand }), ...(down && { down }), ...(posed && { posed }) }, ...(pegs !== n.pegs && { pegs, past: n.past.map((p, i) => (i === n.past.length - 1 ? { ...p, of: p, pegs: { there: n.pegs, here: pegs } } : p)) }) };
  });
  keep();
}

/* ------------------------------------------------------------------ pegs, and rooms inside */

/** Any change to the pegs by hand lays them out the newest way (`PEG_LAYOUT`); untouched, a model keeps the pegs it was kept with. */
export function setPegs(change: Partial<PegChoice>): void {
  if (change.on === false && pegsStay()) return;
  const s = get();
  if (Object.entries(change).every(([key, value]) => JSON.stringify(value) === JSON.stringify(s.pegs[key as keyof PegChoice]))) return;
  const pegs = { ...oneLayout(s.pegs), ...change, layout: PEG_LAYOUT };
  if (change.gapMm !== undefined) return pegStep(pegs, () => false);
  dropFuture();
  set({ pegs, past: [...s.past, { ...s.now, choices: {}, pegs: { there: s.pegs, here: pegs } }], future: [] });
  keep();
}
/**
 * Joints that were cut since `was` get pegs, laid out the newest way. Those from before keep what they had, by the layout they had, or stay
 * without where pegs were off: their parts may be printed. `step`: it goes with the last step, so Undo takes both back. False when nothing changed.
 */
function pegsSince(was: Shown, step = true): boolean {
  const { now, pegs } = get(), had = new Set(was.cuts), since = new Set(now.cuts.filter((c) => !had.has(c)).map((c) => c.part)), newest = pegs.on && (pegs.layout ?? 1) >= LOOSE_LAYOUT;
  // Pegs off, and no cut before found room for one: those cuts made with the newest way of joining get what it gives now.
  const plain = !pegs.on && !placesIn(was.parts).length, waits = (c: CutStep): boolean => plain && 'object' in c && (c.cleanup ?? 0) >= PLACES_CLEANUP && c.connector?.kind !== 'none';
  const cuts = [...new Set(newest ? pegs.older?.cuts ?? [] : was.cuts.filter((c) => now.cuts.includes(c) && !waits(c)).map((c) => c.part))].filter((k) => !since.has(k)), but = pegs.on ? pegs.older?.but?.filter((k) => cuts.includes(partedAt(...(k.split('|') as [string, string])))) : undefined;
  if (newest && cuts.length === (pegs.older?.cuts.length ?? 0)) return false;
  const next: PegChoice = { ...oneLayout(pegs), on: true, layout: PEG_LAYOUT, ...(cuts.length > 0 && { older: { ...(newest && pegs.older?.older && { older: pegs.older.older }), ...(newest ? pegs.older!.layout !== undefined && { layout: pegs.older!.layout } : pegs.on && { layout: pegs.layout ?? 1 }), cuts, ...(but?.length && { but }) } }) };
  set((n) => ({ pegs: next, ...(step && { past: n.past.map((p, i) => (i === n.past.length - 1 ? { ...p, of: p.of ?? p, pegs: { there: p.pegs?.there ?? pegs, here: next } } : p)) }) }));
  return true;
}
/** What is kept for a joint that gets this connector. `on`: the part with the pins or the taper. */
export const choiceFor = (kind: JoinKind, on?: string, tune?: Tune): HandChoice => (kind === 'none' ? { mode: 'off' } : { mode: kind === 'peg' ? 'on' : kind, ...(on !== undefined && (kind === 'pin' || kind === 'taper') && { on }), ...(kind !== 'filament' && tune && numbersFor(kind, tune)) });
/** Of these numbers, those that this connector knows. */
function numbersFor(kind: JoinKind, tune: Tune): Tune {
  const { mode: _, ...known } = knownNumbers<HandChoice>({ ...tune, mode: kind === 'peg' ? 'on' : kind === 'none' ? 'off' : kind });
  return known;
}
/** The smaller of two parts, by its volume: the arm, not the body. */
const smallerOf = (parts: readonly ModelPart[], [a, b]: readonly [string, string]): string => { const of = (k: string): number => parts.find((p) => p.key === k)?.volumeMm3 ?? 0; return of(a) < of(b) ? a : b; };
/** The connector a joint is chosen to have; null where none was. */
export const kindOf = (o: JointChoice | undefined): JoinKind | null => (!o || isMagnet(o) ? null : isEye(o) ? 'taper' : o.mode === 'off' ? 'none' : o.mode === 'pin' || o.mode === 'taper' || o.mode === 'filament' || o.mode === 'dowel' ? o.mode : 'peg');
/** One connector for all joints, in place of what was chosen for each but magnets and eyes: one step to undo. */
/** It came off with a flat face, and nothing on that. */
export const liesFlat = (p: ModelPart): boolean => p.clean?.why === 'apart';
/** `magnets`: those go too, as where Magnet is one of the kinds to choose from. */
export function setAllJoints(kind: JoinKind, magnets = false): void {
  const s = get(), { all: _, shape: __, joints, older: ___, ...rest } = s.pegs;
  const stays = (o: JointChoice): boolean => isEye(o) || (isMagnet(o) && !magnets), kept = Object.entries(joints ?? {}).filter(([, o]) => stays(o)), others = Object.entries(joints ?? {}).filter(([, o]) => !isMagnet(o));
  const { joints: _all, ...bare } = s.pegs, pegs: PegChoice = kind === 'none' ? (magnets ? { ...bare, on: false, ...(others.length > 0 && { joints: Object.fromEntries(others) }) } : { ...s.pegs, on: false }) : { ...rest, on: true, layout: PEG_LAYOUT, ...(kept.length > 0 && { joints: Object.fromEntries(kept) }), ...((kind !== 'peg' || s.now.parts.some((p) => p.flats)) && { all: kind }) };
  if (JSON.stringify(pegs) === JSON.stringify(s.pegs) || (!pegs.on && pegsStay())) return;
  pegStep(pegs, (o) => (kind === 'none' ? magnets && isMagnet(o) : !stays(o)));
}
/** Other connectors for all joints, as one step to undo. `goes`: which choices for single joints go with it. */
function pegStep(pegs: PegChoice, goes: (o: JointChoice) => boolean = isHand): void {
  const s = get();
  dropFuture();
  set({ pegs, past: [...s.past, { ...s.now, choices: Object.fromEntries(Object.entries(s.pegs.joints ?? {}).filter(([, o]) => goes(o))), pegs: { there: s.pegs, here: pegs } }], future: [] });
  keep();
}
/** Changes some of it. */
export const changePaint = (change: Partial<Paint>): void => setPaint({ ...get().paint, ...change });
/** The parts of steps that were taken back are let go, as a new step comes in their place. */
function dropFuture(): void {
  const s = get(), kept = new Set([s.now, ...s.past].flatMap((q) => q.parts.map((p) => p.key))), gone = s.future.flatMap((q) => q.parts.map((p) => p.key)).filter((k) => !kept.has(k));
  if (gone.length) ask((a) => a.forget(gone)).catch(() => undefined);
}
/** What was chosen before a cut holds the joints it made: between `piece`, which came off, and the rest. It goes with the step, so Undo takes both back. */
function holdWith(piece: string, was: ReadonlySet<string>, choice: HandChoice): void {
  holdJoints(Object.fromEntries(get().now.parts.map((p) => p.key).filter((k) => k !== piece && !was.has(k)).map((k) => [jointKey(piece, k), choice])));
}
/** The same for joints by their keys. */
function holdJoints(joints: Record<string, HandChoice>): void {
  set((n) => {
    // What this step cut is no joint from before.
    const before = new Set(n.past.at(-1)?.cuts), { pegs } = withJoints(n.pegs, joints, { peg: PEG_LAYOUT, magnet: MAGNET_LAYOUT }, n.now.cuts.filter((c) => before.has(c)));
    return { pegs, past: n.past.map((p, i) => (i === n.past.length - 1 ? { ...p, of: p.of ?? p, pegs: { there: p.pegs?.there ?? n.pegs, here: pegs } } : p)) };
  });
}
/** Changes what holds the joint of two parts by hand, or gives it back to the automatic choice (null). In place of magnets, all of it. */
export function setPegJoint(key: string, change: HandChoice | null): void {
  const had = get().pegs.joints?.[key], now = change && { ...(isHand(had) && had), ...change };
  if (now?.shared) {
    delete now.shared;
    const count = get().joined?.positions?.get(key)?.length;
    if ((now.mode === 'on' || now.mode === 'dowel') && !now.count && (count === 2 || count === 3)) now.count = count;
  }
  for (const k of Object.keys(now ?? {}) as (keyof HandChoice)[]) if (now![k] === undefined) delete now![k];
  chooseJoints({ [key]: now && Object.keys(now).length ? now : null });
}
/**
 * Sets what is chosen for these joints, whole (null: automatic): one step that Undo takes back, also when it is only a number.
 */
export function chooseJoints(change: Record<string, JointChoice | null>): void {
  const s = get(), { pegs, was } = withJoints(s.pegs, change, { peg: PEG_LAYOUT, magnet: MAGNET_LAYOUT }, get().now.cuts);
  // The same again is no step: Undo would seem to do nothing.
  if (Object.keys(change).every((key) => JSON.stringify(pegs.joints?.[key] ?? null) === JSON.stringify(was[key])) || refused(Object.keys(change).flatMap((k) => k.split('|')))) return;
  dropFuture();
  set({ pegs, past: [...s.past, { ...s.now, choices: was, pegs: { there: s.pegs, here: pegs } }], future: [] });
  keep();
}
/* ------------------------------------------------------------------ other splits of the model, to compare */

/** The state of a split that waits, and the name its parts are put by under in the model's worker of this opening. */
interface Waiting { by: string; session: number; state: Aside; /** What was chosen for printing its parts when another one took its place. */ print: PrintChoices }
/** `live`: its parts are there; without it only its steps are, as after the design was opened again. */
export interface KeptSplit { id: string; name: string; recipe: SplitRecipe; live?: Waiting & { look: SplitLook } }
let putBys = 0;
const asideNow = (): Aside => { const s = get(); return Object.fromEntries(ASIDE.map((k) => [k, s[k]])) as Aside; };
/** Of a kept split that can be shown and taken at once. */
export const liveOf = (k: KeptSplit | undefined): KeptSplit['live'] | undefined => (k?.live?.session === session ? k.live : undefined);
const stepsAlone = (): SplitRecipe => { const { splits: _, left: __, ...r } = recipeNow(); return r; };
type Stands = Pick<ModelState, 'tallMm' | 'turns' | 'pose'>;
/** Why the parts of a kept split cannot be made from the model as it stands, with what helps; null: they can. */
export function splitAway({ recipe: r }: Pick<KeptSplit, 'recipe'>, s: Stands = get()): string | null {
  if (r.turns !== s.turns || JSON.stringify(r.pose ?? null) !== JSON.stringify(s.pose ?? null)) return 'It was cut while the model was turned or stretched another way. Put the model back like that to use it.';
  return Math.abs(r.tallMm - s.tallMm) < 1e-6 ? null : `It was cut at another height. Set the height to ${Math.round(10 * r.tallMm) / 10} mm in Prepare to use it.`;
}
/** The steps of a kept split for the model at the height it has now. What was done to the whole model first cannot go along (`recipeAt`): then they stay as they are. */
function atHeight(k: KeptSplit, stood: Stands): KeptSplit {
  const { tallMm, turns, pose } = get();
  if (turns !== stood.turns || JSON.stringify(pose ?? null) !== JSON.stringify(stood.pose ?? null) || tallMm === stood.tallMm) return k;
  const { recipe } = recipeAt(k.recipe, tallMm / stood.tallMm);
  return recipe.tallMm === k.recipe.tallMm ? k : { ...k, recipe: { ...recipe, tallMm } };
}
/** Rounded, as going to another size and back leaves the last digits of a number behind. */
const roundly = (r: SplitRecipe): SplitRecipe => JSON.parse(JSON.stringify(r, (_, v: unknown) => (typeof v === 'number' ? +v.toPrecision(9) : v))) as SplitRecipe;
/**
 * The splits that are kept now, for the model at the size it goes to with Undo or Redo. Only the person deletes one, so the list of then does not count:
 * what was kept, named or deleted since stays so. One that was there then has its parts and its exact steps of then.
 */
function keptAt(to: Shelf): KeptSplit[] {
  const s = get(), k = tallShown(to.state) / tallShown(s), turned = to.state.turns !== s.turns || JSON.stringify(to.state.pose ?? null) !== JSON.stringify(s.pose ?? null), { splits: _, left: __, ...then } = recipeNow(to.state, to.session);
  return s.splits.map(({ live: ___, ...q }) => {
    const was = to.state.splits.find((x) => x.id === q.id);
    if (was) return was.name === q.name ? was : { ...was, name: q.name };
    // Cut while the model stood another way than now or then: it waits as it is.
    if (Math.abs(k - 1) < 1e-9 || (to.stand && (splitAway(q, s) || turned))) return q;
    const { recipe } = recipeAt(q.recipe, k), tallMm = Math.abs(recipe.tallMm - then.tallMm) < 1e-6 ? then.tallMm : recipe.tallMm;
    if (to.stand && recipe.tallMm === q.recipe.tallMm) return q;
    return { ...q, recipe: sameSplit(roundly(recipe), roundly(then)) ? { ...then, names: recipe.names, paint: recipe.paint, lay: recipe.lay } : { ...recipe, tallMm } };
  });
}
/** Whether this kept split is what is in view. */
export const isNow = (k: KeptSplit): boolean => sameSplit(k.recipe, stepsAlone());
const printNow = (): PrintChoices => choicesNow(splitSubject(get().id));
/** What was chosen for printing its parts is there again. False: that is not known, and all stays as it is. */
function bringKept(k: KeptSplit | undefined): boolean {
  const print = k && choicesOf(k.id);
  if (print) bringChoices(splitSubject(get().id), print);
  return !!print;
}
// What is chosen on the Print page while a kept split is in view belongs to it.
onChoices(() => { const s = get(), k = s.phase === 'open' && s.splits.length && remaking !== session ? s.splits.find(isNow) : undefined; if (k) keepChoices(k.id, printNow()); });
/** Nothing is under way that a change of the split would get between. */
export const splitsFree = (s: ModelState): boolean => s.phase === 'open' && !!s.health?.ready && !s.busy && !s.quick && !s.staged && !s.plan && !s.dots && !s.rest.length && !s.splitting && !cuttingPlan() && !resizing;
/** How the split in view looks. */
export function lookOfNow(): SplitLook {
  const s = get(), j = s.joined?.now === s.now ? s.joined : null, tints = partTints(s.now.parts), ways = waysApart(s.now, j);
  return {
    parts: s.now.parts.map((p) => ({ key: p.key, name: partNamed(s, p), tint: tints.get(p.key)!, shape: cleanShape.of?.(p.key) ?? j?.shapes[p.key] ?? p.shape, way: ways.get(p.key)! })),
    pegs: (j?.pegs ?? []).map(({ id, shape, between: [a, b] }) => ({ id, shape, way: ways.get(a)!.map((v, k) => (v + ways.get(b)![k]!) / 2) as Vec3, tint: splitterDefaults.pegs.colour })),
  };
}
/** Worker names that a step or a kept split still leads to; the parts of the others are let go. */
useModel.subscribe((s, was) => {
  if (!putBys || !desk || s.phase !== 'open' || (s.past === was.past && s.future === was.future && s.splits === was.splits)) return;
  // The newest is just being put by, and nothing may lead to it yet.
  const still = new Set<string>([`split ${putBys}`]), seen = new Set<object>(), look = (q: Pick<ModelState, 'past' | 'future'> | undefined): void => {
    if (!q || seen.has(q)) return;
    seen.add(q);
    for (const { split } of [...q.past, ...q.future]) if (split) { still.add(split.by); look(split.state); }
  };
  for (const q of [s, operation?.kept, aside?.kept]) look(q);
  for (const { live } of s.splits) if (live) { still.add(live.by); look(live.state); }
  ask((a) => a.dropBy([...still])).catch(() => undefined);
});
/** The split in view, put by in the worker: its parts wait there under a name of their own. */
async function putNow(): Promise<Waiting & { look: SplitLook }> {
  const by = `split ${++putBys}`, me = session;
  if (wanted(get()) && get().joined?.now !== get().now) await place();
  await ask((a) => a.putBy(by));
  return { by, session: me, state: asideNow(), print: printNow(), look: lookOfNow() };
}
/** Keeps the split in view under a name, to try another one. */
export async function keepSplit(): Promise<void> {
  const s = get(), me = session;
  if (correcting() || !splitsFree(s) || s.now.parts.length < 2) return;
  const same = s.splits.find(isNow);
  if (same) return toast(`This split is already kept as “${same.name}”.`, 'info');
  if (s.splits.length >= splitterDefaults.splits.most) return set({ problem: `${splitterDefaults.splits.most} splits are kept already. Delete one you no longer need first.` });
  set({ busy: 'Keeping this split…', problem: null });
  try {
    const live = await putNow();
    if (me !== session) return;
    const name = freeSplitName(s.splits.map((k) => k.name));
    const id = newId();
    keepChoices(id, live.print);
    set((n) => ({ busy: null, splits: [...n.splits, { id, name, recipe: stepsAlone(), live }] }));
    keep();
    toast(`Kept as “${name}”. Now undo or cut anew, then compare the two.`, 'success');
  } catch (e) {
    if (me === session) fail(e);
  }
}
export function renameSplit(id: string, name: string): void {
  const to = name.trim();
  if (!to || get().busy) return;
  set((s) => ({ splits: s.splits.map((k) => (k.id === id ? { ...k, name: to } : k)) }));
  keep();
}
export function dropSplit(id: string): void {
  if (get().busy) return;
  dropChoices(id);
  set((s) => ({ splits: s.splits.filter((k) => k.id !== id) }));
  keep();
}
/** What the locks say against another split: a locked part has to be in it as it is. True: refused, and said. */
async function locksStay(to: Waiting): Promise<boolean> {
  const mine = lockedOf(get().locks, get().now.parts.map((p) => p.key)), theirs = mine.filter((k) => k in to.state.locks && to.state.now.parts.some((p) => p.key === k)), same = theirs.length ? await ask((a) => a.sameIn(to.by, theirs)) : [];
  return refused(mine.filter((k) => !same.includes(k)), lockedWords.undo);
}
/** Shows another state of the parts, that the worker has by now. The one before is one step of Undo away, whole. */
function showSplit(to: Aside, from: Waiting): void {
  const s = get(), n = s.spared?.cuts ?? 0;
  clearTimeout(looking);
  asked++;
  // The filaments that were chosen stay; what was put on parts by hand belongs to the parts.
  set({ ...IDLE, ...to, joined: null, ways: null, wayProblem: null, holds: null, tried: null, lockAsk: null, paint: tidyPaint({ ...s.paint, hand: to.paint.hand }), apart: s.apart, byPart: s.byPart, health: to.health ?? openedHealth, busy: null, past: [...to.past, { ...to.now, split: from }], future: [],
    ...(s.spared && !sameSplit({ ...stepsAlone(), cuts: s.now.cuts.slice(0, n) }, { ...stepsAlone(), cuts: to.now.cuts.slice(0, n) }) && { spared: null }) });
  keep();
  placeSoon();
  layLater();
}
/** The split in view is kept as well before another one takes its place, unless it is already: Undo is gone once the design is closed. */
const keptToo = (live: Waiting & { look: SplitLook }): KeptSplit[] => { const { splits } = get(), known = splits.find(isNow), id = known?.id ?? newId(), full = !known && splits.length >= splitterDefaults.splits.most; if (!full) keepChoices(id, live.print); return known || full ? splits : [...splits, { id, name: freeSplitName(splits.map((k) => k.name)), recipe: stepsAlone(), live }]; };
/** Said when there was no room to keep it: then only Undo leads back. */
const undoOnly = (): string => (get().splits.length >= splitterDefaults.splits.most && !get().splits.some(isNow) ? ` The split from before is not kept, as there are ${splitterDefaults.splits.most} already.` : '');
/** Takes a kept split in the place of the one in view: one step to undo. Its parts are made again first when they are not there, as after a new height. */
export async function takeSplit(id: string): Promise<boolean> {
  if (!liveOf(get().splits.find((q) => q.id === id)) && !(await wakeSplit(id))) return false;
  const k = get().splits.find((q) => q.id === id), to = liveOf(k), me = session;
  if (!k || !to || correcting() || !splitsFree(get())) return false;
  set({ busy: 'Changing the split…', problem: null });
  try {
    if (await locksStay(to)) { set({ busy: null }); return false; }
    const from = await putNow();
    await ask((a) => a.takeUp(to.by));
    if (me !== session) return false;
    const alas = undoOnly();
    set({ splits: keptToo(from) });
    showSplit(to.state, from);
    bringKept(k);
    toast(`“${k.name}” is the split now. Undo goes back.${alas}`, alas ? 'info' : 'success');
    return true;
  } catch (e) {
    if (me === session) fail(e);
    return false;
  }
}
const treeOf = (now: Shown): SplitTree => ({ keys: now.parts.map((p) => p.key), cuts: now.cuts });
/** The parts of a kept split that can be taken alone, as the seams round them are the same in both. */
export async function swapsWith(id: string): Promise<Swap[]> {
  const to = liveOf(get().splits.find((q) => q.id === id));
  if (!to) return [];
  const mine = treeOf(get().now), theirs = treeOf(to.state.now), all = new Set<string>();
  for (const k of [...mine.keys, ...mine.cuts.map((c) => c.part)]) for (let q = k; q; q = q.slice(0, Math.max(0, q.lastIndexOf('.')))) all.add(q);
  const same = new Set(await ask((a) => a.sameIn(to.by, [...all])));
  return swapsBetween(mine, theirs, (k) => same.has(k));
}
/** Takes one piece as it was cut in a kept split; all other parts stay. One step to undo. */
export async function takeSwap(id: string, { node, gives, takes }: Swap): Promise<boolean> {
  const k = get().splits.find((q) => q.id === id), to = liveOf(k), s = get(), me = session;
  if (!k || !to || correcting() || !splitsFree(s)) return false;
  if (refused(takes)) return false;
  set({ busy: 'Changing these parts…', problem: null });
  try {
    const from = await putNow(), locks = s.locks, hurt = await ask((a) => a.mixUp(to.by, node, takes, gives, keptFor(locks, heldFast(locks, s.now.parts.map((p) => p.key))) ?? {}, s.pegs.gapMm));
    if (me !== session) return false;
    if (hurt.length) { set({ busy: null }); refused(hurt, lockedWords.joint); return false; }
    const t = to.state, mine = get(), at = mine.now.parts.findIndex((p) => under(p.key, node)), stay = mine.now.parts.filter((p) => !under(p.key, node)), used = new Set(stay.map((p) => p.number));
    let next = Math.max(0, ...used);
    const fresh = t.now.parts.filter((p) => under(p.key, node)).map((p) => (used.has(p.number) ? { ...p, number: ++next } : p)), before = mine.now.parts.slice(0, at).length, parts = [...stay.slice(0, before), ...fresh, ...stay.slice(before)], keys = parts.map((p) => p.key);
    // The steps are in another order now: the numbers go along with them (`withLooks`), so that the parts are called the same when it is opened again.
    const seats = [...(mine.now.seats ?? []).filter((q) => !under(q.of, node)), ...(t.now.seats ?? []).filter((q) => under(q.of, node))], { joints: _, ...pegs } = mine.pegs, joints = mixedJoints(mine.pegs.joints, t.pegs.joints, node, keys);
    const mine_ = mine.lay, both = (a: readonly string[] = [], b: readonly string[] = []): string[] => [...a.filter((q) => !under(q, node)), ...b.filter((q) => under(q, node))], laid = { ...mine_, stay: both(mine_.stay, t.lay.stay), ...((mine_.posed || t.lay.posed) && { posed: both(mine_.posed, t.lay.posed) }), ...((mine_.tilt || t.lay.tilt) && { tilt: mixed(mine_.tilt, t.lay.tilt, node) }), ...((mine_.hand || t.lay.hand) && { hand: mixed(mine_.hand, t.lay.hand, node) }), ...((mine_.down || t.lay.down) && { down: mixed(mine_.down, t.lay.down, node) }) };
    const alas = undoOnly();
    set({ splits: keptToo(from) });
    showSplit({ ...asideNow(), now: withLooks({ parts, cuts: mixedCuts(mine.now.cuts, t.now.cuts, node), ...(seats.length && { seats }), then: waysOf([...mine.past, mine.now, ...t.past, t.now]), ...(mine.now.health && { health: mine.now.health }) }, []), past: [], future: [],
      names: mixed(mine.names, t.names, node), hollow: mixed(mine.hollow, t.hollow, node), hidden: mine.hidden.filter((q) => !under(q, node)), lay: laid, pegs: { ...pegs, ...(Object.keys(joints).length > 0 && { joints }) }, paint: { ...mine.paint, hand: mixed(mine.paint.hand, t.paint.hand, node) }, selected: fresh[0]?.key ?? null }, from);
    const theirs = choicesOf(k.id);
    if (theirs) bringChoices(splitSubject(get().id), mixedChoices(from.print, theirs, (q) => under(q, node)));
    toast(`These parts are as in the other split now. Undo goes back.${alas}`, alas ? 'info' : 'success');
    return true;
  } catch (e) {
    if (me === session) fail(e);
    return false;
  }
}
/** One step to the other split, or back: the parts, what was chosen for them, and all steps before and after. The worker does what it is asked in this order. */
function otherSplit(from: 'past' | 'future', to: Waiting): void {
  const s = get(), by = `split ${++putBys}`, other = from === 'past' ? 'future' : 'past', mine: Waiting = { by, session, print: printNow(), state: { ...asideNow(), [from]: s[from].slice(0, -1) } };
  clearTimeout(looking);
  asked++;
  const lost = (e: unknown): void => { if (mine.session === session) fail(e); };
  ask((a) => a.putBy(by)).catch(lost);
  ask((a) => a.takeUp(to.by)).catch(lost);
  set({ ...IDLE, ...to.state, joined: null, ways: null, wayProblem: null, holds: null, tried: null, paint: tidyPaint({ ...s.paint, hand: to.state.paint.hand }), apart: s.apart, byPart: s.byPart, health: to.state.health ?? openedHealth, [other]: [...to.state[other], { ...to.state.now, split: mine }] });
  bringChoices(splitSubject(get().id), to.print);
  keep();
  placeSoon();
  layLater();
}
/**
 * Makes the parts of a kept split again, from the last step that it has in common with the one in view, which comes back as it was in any case.
 * What was worked out before is taken from the browser's store, so this is quick when that is still there.
 */
export async function wakeSplit(id: string): Promise<boolean> {
  const k = get().splits.find((q) => q.id === id), me = session;
  if (!k || liveOf(k) || correcting() || !splitsFree(get())) return !!liveOf(k);
  const s = get(), r = k.recipe, way = [...sinceSize(s.past).filter((q) => !q.shelf && !q.split), s.now], first = way.filter((q) => q.cuts.length <= r.cuts.length && sameSplit({ ...r, cuts: q.cuts }, { ...r, cuts: r.cuts.slice(0, q.cuts.length) })).at(-1);
  const away = splitAway(k, s);
  if (!first || away) { set({ problem: away ? `“${k.name}” could not be made again here. ${away}` : `“${k.name}” could not be made again here.` }); return false; }
  let live: KeptSplit['live'], why = '';
  try {
    set({ busy: `Making “${k.name}” again…`, problem: null });
    await beginOperation(s);
    if (me !== session) return false;
    remaking = me;
    const mark = way.indexOf(first), { cuts: _, ...bare } = first;
    set({ ...IDLE, busy: `Making “${k.name}” again…`, stoppable: true, now: { ...bare, cuts: first.cuts }, past: way.slice(0, mark), future: [], names: r.names, paint: tidyPaint({ ...s.paint, hand: r.paint?.hand }), pegs: { layout: 1, on: false, gapMm: s.pegs.gapMm, ...r.pegs }, hollow: r.hollow ?? {}, locks: r.locks ?? {}, tidyColours: r.clean ?? { on: false, one: [] }, lay: r.lay ?? { on: false, stay: [] }, hidden: [], joined: null, ways: null, holds: null, tried: null, selected: null });
    waking = true;
    for (const [i, step] of r.cuts.entries()) {
      if (i < first.cuts.length) continue;
      if (!waking) throw new HandStopped();
      set({ busy: `Making “${k.name}” again, step ${i + 1} of ${r.cuts.length}…`, stoppable: true });
      if (await make(step, 0)) throw new Error('One of its cuts goes through other places now.');
      if (me !== session) return false;
      if (cameOutOtherwise) throw new Error('One of its cuts comes out differently in this version.');
    }
    if (!waking) throw new HandStopped();
    set({ busy: `Making “${k.name}” again…`, stoppable: false });
    remaking = 0;
    live = await putNow();
    const clean = colourAskNow();
    if (clean) {
      const made = await ask((a) => a.cleanParts(clean, get().joined ? Object.keys(get().joined!.shapes) : []));
      if (made) live = { ...live, look: { ...live.look, parts: live.look.parts.map((p) => (made.shapes[p.key] ? { ...p, shape: made.shapes[p.key] as PartShape } : p)) } };
    }
  } catch (e) {
    if (me !== session) return false;
    if (fatal(e)) { remaking = 0; fail(e); }
    why = e instanceof HandStopped ? '' : `“${k.name}” could not be made again: ${words(e)}`;
  } finally {
    waking = false;
    if (me === session) {
      remaking = 0;
      if (operation) dropOperation(null);
      set((n) => ({ stoppable: false, problem: why || null, splits: n.splits.map((q) => (q.id === id && live ? { ...q, live } : q)) }));
      placeSoon();
      layLater();
    }
  }
  return !!live;
}
let waking = false;
/** Stops `wakeSplit` after the step it is at. */
export function stopWaking(): boolean { const was = waking; waking = false; return was; }
/** One thing about the split in view (null) or a kept one; null when it was stopped or cannot be told. */
export const factOf = (id: string | null, what: Fact): Promise<number | null> => {
  const to = id === null ? null : liveOf(get().splits.find((q) => q.id === id)), now = id === null ? get().now : to?.state.now;
  return now ? ask((a) => a.splitFact(to?.by ?? null, now.parts.map((p) => p.key), what)) : Promise.resolve(null);
};
export const noFacts = (): void => void ask((a) => a.noFacts()).catch(() => undefined);

/* ------------------------------------------------------------------ locked parts */

/** What was refused for the sake of a locked part, to be unlocked right there; null once something else is said. */
export const lockAsked = ({ lockAsk, problem }: Pick<ModelState, 'lockAsk' | 'problem'>, text: string | null = problem): readonly string[] | null => (lockAsk && text?.startsWith(lockAsk.text) ? lockAsk.keys : null);
const namesOf = (keys: readonly string[]): string[] => { const s = get(); return keys.map((k) => { const p = s.now.parts.find((q) => q.key === k); return p ? partNamed(s, p) : s.names[k] ?? 'A part'; }); };
/** Says that locked parts among these keep something from being done, and true. */
function refused(keys: readonly string[], text: string | ((names: readonly string[]) => string) = lockedWords.self): boolean {
  const mine = [...new Set(lockedOf(get().locks, keys))];
  if (!mine.length) return false;
  const says = typeof text === 'string' ? text : text(namesOf(mine));
  set({ problem: says, lockAsk: { keys: mine, text: says } });
  return true;
}
/** For a tool that is about to work on a part. */
export const partIsLocked = (key: string): boolean => refused([key]);
const pegsStay = (): boolean => refused(heldFast(get().locks, get().now.parts.map((p) => p.key)), lockedWords.pegs);
/** No step works on a locked part. */
function spareLocked(keys: readonly string[]): void {
  const mine = [...new Set(lockedOf(get().locks, keys))];
  if (mine.length) throw new PartLocked(mine, lockedWords.self(namesOf(mine)));
}
/** After a step beside locked parts: whether it left them, and what is round their connectors. If not, what it made is let go. */
async function sparesLocked(from: Shown, made: readonly ModelPart[], also: ReadonlyMap<string, ModelPart>, gone: readonly string[]): Promise<void> {
  const { locks, pegs } = get(), fast = heldFast(locks, from.parts.map((p) => p.key)), changed = lockedOf(locks, [...also.keys()]), after = [...made, ...also.values()].map((p) => p.key);
  const before = from.parts.map((p) => p.key).filter((k) => !(k in locks) && (also.has(k) || gone.includes(k) || after.some((a) => a.startsWith(`${k}.`))));
  const hurt = !changed.length && fast.length && before.length ? await ask((a) => a.hurts(before, after, keptFor(locks, fast)!, pegs.gapMm)) : [];
  if (!changed.length && !hurt.length) return;
  // They took names of parts that Redo may still hold.
  await ask((a) => a.forget(after)).catch(() => undefined);
  if (after.length && !cuttingPlan()) set({ future: [] });
  throw changed.length ? new PartLocked(changed, lockedWords.self(namesOf(changed))) : new PartLocked(hurt, (after.length ? lockedWords.joint : lockedWords.ball)(namesOf(hurt)));
}
/** A part is locked no more: its connectors may be laid out anew. */
const freed = (was: Locks, is: Locks): boolean => heldFast(was, Object.keys(was)).some((k) => !(k in is));
function laidAgain(): void {
  if (get().joined) set({ joined: null, pegProblem: null });
  placeSoon();
}
/** Locks a part as it is now, with its connectors and colors, or lets go of it: one step to undo. */
export async function lockPart(key: string, on: boolean): Promise<void> {
  if (correcting()) return;
  const s = get(), me = session, part = s.now.parts.find((p) => p.key === key);
  if (!part || s.busy || s.quick || s.staged || s.now.parts.length < 2 || on === key in s.locks) return;
  if (!on) return unlockParts([key]);
  set({ busy: 'Locking the part…', problem: null });
  try {
    if (wanted(get()) && get().joined?.now !== s.now) await place();
    if (me !== session) return;
    const n = get();
    if (n.now !== s.now) return set({ busy: null });
    if (n.pegProblem || (wanted(n) && !n.joined)) throw new Error('The connectors are not worked out yet, so the part cannot be locked.');
    const lock = await ask((a) => a.lockOf(key, n.pegs.gapMm, colourAskNow()));
    if (me !== session) return;
    set({ busy: null });
    lockStep({ ...get().locks, [key]: lock });
  } catch (e) {
    if (me === session) fail(e);
  }
}
/** Lets go of these parts, one or several: one step to undo. */
export function unlockParts(keys: readonly string[]): void {
  const { locks, busy } = get(), left = Object.fromEntries(Object.entries(locks).filter(([k]) => !keys.includes(k)));
  if (busy || correcting() || Object.keys(left).length === Object.keys(locks).length) return;
  lockStep(left);
  set({ problem: null, lockAsk: null });
}
function lockStep(locks: Locks): void {
  const s = get();
  dropFuture();
  set({ locks, past: [...s.past, { ...s.now, locks: s.locks }], future: [] });
  if (freed(s.locks, locks)) laidAgain();
  keep();
}
/** A part as it is saved: with the pin or the taper that stands out of it, once that is worked out. */
export const finishedBox = (joined: Joined | null, p: ModelPart): Box => joined?.boxes[p.key] ?? p;
/** Shows the pegs of one joint to be chosen by hand, or none. */
export const pickPegJoint = (key: string | null): void => set({ pegPick: key });
export { jointKey };
/** Makes a part hollow or solid. Parts cut from it later get the same. */
export function setHollow(key: string, change: Partial<HollowChoice>): void {
  if (refused([key])) return;
  const { hollow } = get(), was = hollowOf(hollow, key), next = { ...was, ...change };
  if (was.on === next.on && was.wallMm === next.wallMm && was.solidMm === next.solidMm) return;
  choosePart({ hollow: { ...hollow, [key]: next } });
}
/** What is being worked out, so that saving can wait for it. */
let placing: Promise<void> = Promise.resolve(), soon = 0;
/** The session whose kept cuts are being made again: its pegs wait for the last one. */
let remaking = 0;
/** What was done to the seams since the automatic split began, for its message at the end. */
let seamsNow: Seams | undefined;
// They belong to the parts in view, whatever made or unmade those: so they follow every change of them.
useModel.subscribe((s, was) => {
  if (s.now === was.now && s.pegs === was.pegs && s.hollow === was.hollow) {
    if (s.health !== was.health && !s.joined) placeSoon();
    return;
  }
  if (s.joined || s.pegProblem) set({ joined: null, pegProblem: null });
  clearTimeout(soon);
  if (asks(was) && desk) ask((a) => a.noPegs()).catch(() => undefined);
  placeSoon();
});
/** The lines between the parts: they only help the eye, so a failure just leaves them away. */
let linking = 0;
useModel.subscribe((s, was) => {
  if (s.now === was.now) return;
  clearTimeout(linking);
  if (s.links.length) set({ links: [] });
  if (s.now.parts.length < 2) return;
  const now = s.now, me = session;
  linking = window.setTimeout(() => {
    if (me !== session || get().now !== now || !desk) return;
    ask((a) => a.links(now.parts.map((p) => p.key))).then((links) => { if (me === session && get().now === now) set({ links }); }, () => undefined);
  }, 300);
});
/** A little later: several cuts often follow each other. */
const PREVIEW_DELAY_MS = 500;
function placeSoon(): void {
  clearTimeout(soon);
  if (wanted(get())) soon = window.setTimeout(() => { if (wanted(get())) void place(); }, PREVIEW_DELAY_MS);
}
export const hollowed = (s: ModelState): boolean => s.now.parts.some((p) => hollowOf(s.hollow, p.key).on);
/** A locked part keeps its half of a connector also when it is the only one left. */
const pegsFor = (s: ModelState): boolean => s.pegs.on && (s.now.parts.length > 1 || heldFast(s.locks, s.now.parts.map((p) => p.key)).length > 0);
const asks = (s: ModelState): boolean => pegsFor(s) || hollowed(s);
/** What came of an eye that was chosen as something else than it was cut. */
const eyeOf = (eyes: readonly EyeJoint[], [a, b]: readonly number[]): { eye?: EyeJoint } => { const eye = eyes.find((e) => e.parts.includes(a!) && e.parts.includes(b!)); return eye ? { eye } : {}; };
/** The pins or the taper of a joint, for the screen and the sheet. */
function builtOf({ posts, pins, taper: t }: PegJoint, keys: readonly string[]): Pick<Joined['joints'][number], 'built'> {
  const all = posts ?? pins ?? [], [pin] = all;
  if (pin) return { built: { kind: posts ? 'peg' : 'pin', on: keys[pin.on]!, count: all.length, widthMm: pin.widthMm, lengthMm: pin.lengthMm } };
  return t ? { built: { kind: 'taper', on: keys[t.on]!, count: 1, widthMm: 2 * Math.sqrt(t.areaMm2 / Math.PI), lengthMm: t.shape.heightMm, shape: t.shape } } : {};
}
/** The cleanup from which a cut says where it found room for a peg. */
const PLACES_CLEANUP = 28;
/** Where the cuts found room for pegs, of all parts; which two they join follows from where they lie. */
export const placesIn = (parts: readonly ModelPart[]): PegPlace[] => parts.flatMap((p) => p.clean?.connectors.flatMap((c) => c.places ?? []) ?? []);
const wanted = (s: ModelState): boolean => asks(s) && !s.splitting && s.phase === 'open' && !!s.health?.ready && remaking !== session;
function place(): Promise<void> {
  clearTimeout(soon);
  const { now, pegs, hollow, locks } = get(), me = session, still = (): boolean => me === session && get().now === now && get().pegs === pegs && get().hollow === hollow && (get().locks === locks || !freed(locks, get().locks));
  return (placing = (async () => {
    try {
      const keys = now.parts.map((p) => p.key), inside = keys.map((k) => hollowOf(hollow, k)), seated = now.parts.filter((p) => holdsItself(p.clean)).map((p) => p.key), places = placesIn(now.parts), locked = keptFor(get().locks, keys);
      const r = await ask((a) => a.pegs(keys, pegsFor(get()) ? pegs.gapMm : null, inside.map((h, i) => (h.on ? { wallMm: h.wallMm, solidMm: h.solidMm, behindMm: behindOf(keys[i]!, now.seats) } : null)), seated, { ...((pegs.layout ?? 1) >= LOOSE_LAYOUT && { ...(places.length > 0 && { places }), ways: cutWaysOf(get(), keys) }), ...(pegs.shape && { shape: pegs.shape }), ...(pegs.joints && { joints: pegs.joints }), layout: pegs.layout ?? 1, ...(pegs.older && { older: pegs.older }), loose: [...new Map(now.parts.flatMap((p) => (p.flats ?? []).map((f) => [f.cut, f] as const)))].map(([cut, f]): [string, Vec3 | null, number, Vec3?] => [cut, f.way, f.cleanup ?? 24, f.aside]), ...((pegs.layout ?? 1) >= OWN_SEATS && { seats: ownSeats(now.parts) }), ...(pegs.all && { all: pegs.all }), ...(pegs.magnets && { roomMm: pegs.magnets.roomMm }), ...(locked && { locks: locked }) }));
      if (!r || !still()) return;
      const names = (two: readonly number[]): [string, string] => two.map((i) => keys[i]!) as [string, string], between = r.joints.map((j) => names(j.parts)), of = r.joints.flatMap((j, i) => j.pegs.map(() => between[i]!));
      const loose = (s: TriMesh): PartShape => ({ ...s, normals: new Float32Array(s.positions.length), cut: { positions: new Float32Array(0), indices: new Uint32Array(0) } });
      const positions = new Map(r.joints.map((j, i) => [jointKey(...between[i]!), j.pegs] as const));
      const counts = beforeResize.get(now);
      if (counts) {
        beforeResize.delete(now);
        for (const m of r.magnets) {
          const key = jointKey(...names(m.parts));
          counts.set(key, (counts.get(key) ?? 0) - m.pairs.length);
        }
        if ([...counts].some(([key, count]) => count > (positions.get(key)?.length ?? 0))) {
          toast('Some connectors no longer fit at this size. Check the joints before printing.', 'warning');
        }
      }
      const previous = beforeCut.get(now);
      if (previous && pegs.on) {
        beforeCut.delete(now);
        const warnings = new Set<string>();
        const magnetic = new Set(r.magnets.filter((m) => m.pairs.length).map((m) => jointKey(...names(m.parts))));
        for (const [i, j] of r.joints.entries()) {
          const pair = between[i]!, child = pair.find((k) => previous.children.includes(k)), neighbor = pair.find((k) => previous.neighbors.includes(k));
          if (!child || !neighbor || magnetic.has(jointKey(child, neighbor)) || j.pegs.length || j.posts || j.pins || j.taper || pegs.joints?.[jointKey(child, neighbor)]?.mode === 'off') continue;
          const name = (key: string): string => partNamed(get(), now.parts[keys.indexOf(key)]!);
          warnings.add(`${name(child)} has no connector on the face next to ${name(neighbor)}.`);
        }
        const present = new Set(r.joints.flatMap((j) => j.pegs.map((p) => p.at.join())));
        const missing = [...previous.positions.values()].flat().filter((p) => !present.has(p.at.join()));
        const pockets = new Set(r.magnets.flatMap((m) => m.pairs.flatMap((p) => p.pockets.map((q) => q.at.join()))));
        const lost = missing.length + previous.magnets.flatMap((m) => m.pairs).filter((p) => !pockets.has(p.pockets[0].at.join())).length;
        if (lost) warnings.add(`The cut on ${previous.name} crosses a hole or leaves its wall too thin. ${lost === 1 ? 'One connector was' : `${lost} connectors were`} left out of both parts. Undo and move the cut to keep the holes.`);
        if (warnings.size) toast([...warnings].join(' '), 'warning');
      }
      set({ pegProblem: null, joined: {
        positions,
        now,
        shapes: Object.fromEntries(r.parts.map((p) => [p.key, p.picture])),
        boxes: Object.fromEntries(r.parts.map(({ key, min, max }) => [key, { min, max }])),
        pegs: r.shapes.map((s, i) => ({ id: `peg ${i}`, between: of[i]!, shape: loose(s) })),
        inner: r.built.map((b, i) => ({ id: `built ${i}`, between: between[b.joint]!, on: keys[b.on]!, shape: loose(b.shape) })),
        holes: r.holes.map((h) => ({ between: between[h.joint]!, into: keys[h.into]!, shape: loose(h.shape) })),
        // Two parts that do not meet have no joint, so there is nothing to tell of the magnets kept for them (`goOn`).
        magnets: r.magnets.flatMap(({ parts, centre, peg: _, ...m }, i) => (m.why === 'apart' ? [] : [{ ...m, between: names(parts), parts: m.pairs.map((p) => names(p.pockets.map((q) => q.part))), at: centre, pull: r.pulls[i]!, ...(r.walls[i] && { thin: { key: keys[r.walls[i].part]!, mm: r.walls[i].mm, ...(r.walls[i].thinBefore && { thinBefore: true as const }) } }), seat: parts.some((k) => seated.includes(keys[k]!)) }])),
        discs: r.discs.flatMap(({ joint, part, shape, mark }, i) => [shape, ...(mark ? [mark] : [])].map((s, n) => ({ id: `magnet ${i}${n ? ' mark' : ''}`, between: names(r.magnets[joint]!.parts), part: keys[part]!, shape: loose(s), mark: n > 0 }))),
        joints: r.joints.map((j, i) => ({ between: between[i]!, pegs: j.pegs.length, why: j.why, ...(j.prints && { prints: j.prints }), ...(j.roomy && { roomy: j.roomy }), ...(j.size && { size: { ...j.size, key: keys[j.size.part]! } }), at: j.centre, loose: j.pegs.map(({ shape = 'square', widthMm, lengthMm, sized, filament, drill, pivot, roomMm, growMm }) => ({ shape, widthMm, lengthMm, ...(drill && { drill: true as const, ...(growMm !== undefined && { growMm }), ...(roomMm !== undefined && { roomMm }) }), ...(pivot && { pivot: true as const, into: smallerOf(now.parts, between[i]!) }), ...(sized && { sized }), ...(filament && { filament: true as const }), ...(j.turns && { turns: true as const }), ...(j.blockedBy !== undefined && { blockedBy: keys[j.blockedBy]! }) })), ...(j.pegs[0] && { peg: { shape: j.pegs[0].shape ?? 'square', widthMm: j.pegs[0].widthMm, depthMm: (j.pegs[0].lengthMm - (j.pegs[0].apartMm ?? 0)) / 2 } }), ...(j.smaller && { smaller: j.smaller }), ...builtOf(j, keys), made: { ...r.made[i]!, on: keys[r.made[i]!.on]!, into: keys[r.made[i]!.into]! }, ...eyeOf(r.eyes, j.parts) })),
        roomsMm3: Object.fromEntries(keys.flatMap((k, i) => (inside[i]!.on ? [[k, r.roomsMm3[i]!]] : []))),
      } });
    } catch (e) {
      if (still()) set({ pegProblem: words(e) });
    }
  })());
}

/* ------------------------------------------------------------------ the best way up */

/** What the plates show, and how the parts lay before; kept, so that coming back to the same split finds the same plates and layers again. */
let shownFor: { now: Shown; was: LayChoice; laid: LayChoice } | null = null;
/** Files that are being made from how the parts lie now. While there are any, the parts stay as the plates showed them. */
let making = 0, leftPlates = false;
/** Who shows the parts as on the plates now: the page, and a project being made elsewhere. The last one to leave puts them back. */
let onPlates = 0;
function layAsBefore(): void {
  leftPlates = false;
  if (shownFor && get().lay === shownFor.laid) set({ lay: shownFor.was });
}
/** Makes a file: how the parts lie is read more than once meanwhile, and must not change in between. */
async function whileMade<T>(make: () => Promise<T>): Promise<T> {
  making++;
  try { return await make(); } finally {
    making--;
    // One file may follow at once, for the second printer.
    if (leftPlates) setTimeout(() => { if (leftPlates && !making) layAsBefore(); });
  }
}
/** Nobody chose how the parts lie: they are turned on the plates and in the project, and stand as in the model everywhere else. */
export const laidThere = ({ lay, now }: Pick<ModelState, 'lay' | 'now'>): boolean => !lay.on && lay.auto === undefined && layOpen(lay) && now.cuts.length > 0;
/**
 * On the Print page the parts lie the best way up unless someone chose otherwise. The saved split stays as it is. What comes back is called when
 * the page is left: how the parts lie decides which of two gives room behind their seam, so they go back to how they lay, unless someone chose
 * a way or a support meanwhile, and not before the files being made are done.
 */
export function layForPrint(): (() => void) | undefined {
  const { lay, now } = get();
  // Back before the files were done, or there already.
  if (shownFor && lay === shownFor.laid) { shownFor.now = now; return leaveOnce(); }
  if (!laidThere({ lay, now })) return;
  if (shownFor?.now !== now || shownFor.was !== lay) shownFor = { now, was: lay, laid: { ...lay, on: true, flat: FLAT_NOW, auto: true } };
  set({ lay: shownFor.laid });
  return leaveOnce();
}
function leaveOnce(): () => void {
  let here = true;
  leftPlates = false;
  onPlates++;
  return () => {
    if (!here) return;
    here = false;
    if (--onPlates) return;
    if (making) leftPlates = true;
    else layAsBefore();
  };
}
/** Makes a project with the parts as the plates show them, also when it is asked for beside the parts, where they lie as in the model. */
export async function asOnPlates<T>(make: () => Promise<T>): Promise<T> {
  const leave = layForPrint();
  try { return await make(); } finally { leave?.(); }
}
/** Back to how the parts stand in the model, or the best way up again. */
export function layFlat(on: boolean): void {
  const { lay } = get();
  if (lay.auto === undefined && lay.on) return void setLay(on);
  set({ lay: { ...lay, on, ...(on && { flat: FLAT_NOW }), auto: on }, ...(!on && { onPlate: false }) });
}
/** Turns the parts for printing, or leaves them. */
export function setLay(on: boolean): void {
  const { lay } = get(), auto = on ? undefined : false;
  // Said again by a person or the assistant: nothing turns, but from now on it is their word and not the app's. No step, so Redo stays.
  if (lay.on === on) {
    if (lay.auto === auto) return;
    set({ lay: { ...lay, auto } });
    return keep();
  }
  choosePart({ lay: on ? { ...laidAnew(lay), auto } : { ...lay, on, auto } });
}
/** Leaves one part as it stands, or turns it after all. */
export function setStay(key: string, stays: boolean): void {
  const { lay } = get();
  if (lay.stay.includes(key) === stays && (!(lay.goal || lay.hand) || (lay.hand?.[key] === 'own' && !lay.down?.[key]))) return;
  const stay = [...lay.stay.filter((k) => k !== key), ...(stays ? [key] : [])];
  if (lay.goal || lay.hand) return holdStep({ stay, hand: { ...lay.hand, [key]: 'own' }, ...(lay.down?.[key] && { down: withoutDown(lay, [key]) }) });
  holdStep({ stay });
}
/** Shows the parts on the plate, or together again. What was being set up ends. */
export function showOnPlate(on: boolean): void {
  if (correcting()) return;
  if (get().busy) return;
  clearTimeout(looking);
  asked++;
  set({ ...IDLE, onPlate: on });
}
/** They belong to the shapes in view, with their holes and rooms. */
export const waysNow = (s: ModelState): Ways | null => (s.ways?.now === s.now && s.ways.joined === s.joined && s.ways.flat === (s.lay.flat ?? false) && s.ways.down === s.lay.down ? s.ways : null);
/** Also when the parts are not turned, as long as the Print page asks what turning them would cost. */
const mayLay = (s: ModelState): boolean => (s.lay.on || s.comparing) && !s.splitting && s.phase === 'open' && !!s.health?.ready && remaking !== session && (!asks(s) || !!s.joined || !!s.pegProblem);
/** Waits until nothing is being worked out any more. */
export async function quiet(): Promise<void> {
  for (;;) {
    const drawing = planDrawn;
    await Promise.all([choosingLine, spotLine, placing, drawing]);
    if (drawing !== planDrawn) continue;
    const s = get();
    if (s.phase === 'none') return;
    const open = s.phase === 'open' && !!s.health && !s.busy && !s.finding && !s.splitting && remaking !== session;
    if (open && !(wanted(s) && !s.joined && !s.pegProblem) && !(mayLay(s) && !waysNow(s) && !s.wayProblem) && !(s.plane && !s.places && !s.problem)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
}
let laying: Promise<void> = Promise.resolve(), laySoon = 0;
useModel.subscribe((s, was) => {
  if (s.now === was.now && s.joined === was.joined && s.lay.on === was.lay.on && s.lay.flat === was.lay.flat && s.lay.down === was.lay.down && s.comparing === was.comparing && s.health === was.health && s.pegProblem === was.pegProblem && s.phase === was.phase) return;
  if (s.wayProblem) return set({ wayProblem: null });
  layLater();
});
function layLater(): void {
  clearTimeout(laySoon);
  if (mayLay(get()) && !waysNow(get())) laySoon = window.setTimeout(() => void findWays(), 200);
}
function findWays(): Promise<void> {
  clearTimeout(laySoon);
  const { now, joined } = get(), flat = get().lay.flat ?? false, { down } = get().lay, me = session, still = (): boolean => me === session && get().now === now && get().joined === joined && (get().lay.flat ?? false) === flat && get().lay.down === down;
  return (laying = laying.then(async () => {
    if (!still() || !mayLay(get()) || waysNow(get())) return;
    try {
      const keys = now.parts.map((p) => p.key), [list, twins] = await ask((a) => Promise.all([a.ways(keys, !!joined, flat, down ?? {}, now.parts.map((p) => p.flatDown ?? null)), a.twins(keys, !!joined)]));
      if (still()) set({ wayProblem: null, ways: { now, joined, flat, ...(down && { down }), twins, parts: Object.fromEntries(keys.map((k, i) => [k, list[i]!])) } });
    } catch (e) {
      if (still()) set({ wayProblem: words(e) });
    }
  }));
}
/** How a part is laid on the plate. */
export const layOf = (s: ModelState, key: string): Lay | null => {
  const w = waysNow(s)?.parts[key];
  return w ? tiltNow(s, key)?.lay ?? steadyNow(s, key)?.lay ?? laidNow(s, key)?.lies.lay ?? (holdOfPart(s, key) === 'stays' ? w.stands : w.turned) : null;
};
/** Which way of a part is down when it is printed, when it is turned for that. */
export const downOf = (s: ModelState, key: string): { down?: Vec3 } => {
  const w = s.lay.on ? waysNow(s)?.parts[key] : undefined;
  return w ? { down: tiltNow(s, key)?.down ?? steadyNow(s, key)?.down ?? laidNow(s, key)?.lies.down ?? (holdOfPart(s, key) === 'stays' ? w.now : w.best).down } : {};
};

/* ------------------------------------------------------------------ supports of our own */

const NO_HOLDS: Record<string, PartHolds> = {};
export const holdsNow = (s: ModelState): Record<string, PartHolds> => (s.holds && s.holds.ways === waysNow(s) ? s.holds.parts : NO_HOLDS);
/** What a part is laid for: chosen for it by hand, or for all; null when it lies as chosen in the 3D Splitter. */
export const goalOf = (s: ModelState, key: string): Goal | null => { const by = s.lay.hand?.[key] ?? s.lay.goal; return !by || by === 'own' ? null : by; };
/**
 * Whether the choice for all parts puts support of ours under this one: the only place that asks, for props, for domes laid for a purpose and for the support a part leans on.
 * What was chosen for one part by itself (`lay.tilt`) goes before it. Splits from before 2026-12-28 (`props: true`) keep it on small parts too.
 */
export const oursFor = (s: ModelState, key: string): boolean => {
  const { props } = s.lay, part = props === 'large' ? s.now.parts.find((p) => p.key === key) : undefined;
  return props === true || (props === 'large' && !(part && tooSmallForOurs(part)));
};
/** What was worked out for a purpose, unless it is the usual way or not known yet. Without supports of our own no part leans on one. */
const laidFor = (s: ModelState, key: string, goal: Goal): GoalLaid | null => {
  const goals = holdsNow(s)[key]?.goals, { props = 'steady' } = s.lay, laid = goals?.laid[goal] ?? null;
  return props && !oursFor(s, key) ? goals?.bare[goal] ?? null : laid?.what === 'own' && !props ? null : laid;
};
export const laidNow = (s: ModelState, key: string): GoalLaid | null => { const goal = goalOf(s, key); return goal && laidFor(s, key, goal); };
/** By which of the things worked out for it a part is held, when it is no dome of our own. */
const holdOfPart = (s: ModelState, key: string): 'stays' | 'turned' | Goal => { const goal = goalOf(s, key); return goal ? (laidNow(s, key) ? goal : 'turned') : s.lay.stay.includes(key) ? 'stays' : 'turned'; };
/** The way chosen for a dome; null for the usual one, and as long as it is not known which is best. */
const domeOf = (s: ModelState, key: string): 'brace' | 'tilt' | null => {
  const goal = goalOf(s, key);
  if (goal) return (oursFor(s, key) && domeFor(goal, holdsNow(s)[key] ?? {})) || null;
  return domeChosen(s, key);
};
const domeChosen = (s: ModelState, key: string): 'brace' | 'tilt' | null => { const way = s.lay.tilt?.[key]; return way === 'brace' ? way : way === true ? 'tilt' : null; };
/** A dome tilted or standing with a brace, when that is chosen, worked out and worth it. */
export const tiltNow = (s: ModelState, key: string): (Tilted & { kind: 'brace' | 'tilt'; down: Vec3; lay: Lay }) | null => {
  const kind = domeOf(s, key), t = kind ? holdsNow(s)[key]?.[kind] : undefined;
  return kind && t?.worth && t.lay && t.down ? { ...t, kind, lay: t.lay, down: t.down } : null;
};
/** Left exactly as it is while another part was positioned: nothing turns or holds it until something is chosen for it. Only `setPartsDown` says both of these of one part. */
const keptUpright = (lay: LayChoice, key: string): boolean => lay.stay.includes(key) && lay.down?.[key]?.[2] === -1;
/** Whether a part stands as it lies, or would without what holds it; null for a tilted one, and until it is worked out. */
export const standsNow = (s: ModelState, key: string): (Steady & { problem?: string }) | null => {
  if (tiltNow(s, key) || keptUpright(s.lay, key)) return null;
  const how = holdOfPart(s, key);
  return (how === 'stays' || how === 'turned' ? holdsNow(s)[key]?.[how] : laidNow(s, key)) ?? null;
};
/** What the page says of a part as long as `standsNow` has no answer: it was left as it is, so nobody asks, or it is still worked out. Null: there is an answer, or nothing to say. */
export const noStandYet = (s: ModelState, key: string): 'left' | 'checking' | null => {
  if (tiltNow(s, key) || standsNow(s, key)) return null;
  return keptUpright(s.lay, key) ? 'left' : s.now.cuts.length > 0 && !s.lay.tilt?.[key] ? 'checking' : null;
};
/** Only support of ours would hold it. */
export const needsOurs = (h: Pick<Steady, 'what'>): boolean => h.what === 'prop' || h.what === 'own';
/** What keeps a part from falling over, when that is switched on and it needs it. */
export const steadyNow = (s: ModelState, key: string): (Steady & { down: Vec3; lay: Lay }) | null => {
  const h = s.lay.props ? standsNow(s, key) : null;
  return h?.lay && h.down && (oursFor(s, key) || !needsOurs(h)) ? { ...h, lay: h.lay, down: h.down } : null;
};
/** Small parts that have support of ours all the same: chosen for that part by itself, or kept from a split of before. */
export const smallWithOurs = (s: ModelState): string[] => s.now.parts.filter((p) => tooSmallForOurs(p) && (tiltNow(s, p.key) ?? steadyNow(s, p.key))?.support).map((p) => p.key);
/** A split that came with supports of ours, from when the app put them there by itself, and still has them. */
export const stillOurs = (s: ModelState): boolean => s.cameWithOurs && s.lay.on && s.now.parts.some((p) => (tiltNow(s, p.key) ?? steadyNow(s, p.key))?.support);
/** Domes for which a way of ours was chosen, where that counts: not where the part is laid for a purpose. */
export const domesOfOurs = (s: ModelState): string[] => Object.keys(s.lay.tilt ?? {}).filter((k) => s.lay.tilt![k] && !goalOf(s, k));
/** The support that is made with a part as it lies now, to be drawn; the same object as long as it is the same. */
/** Whether support of ours holds a part where it shows. */
export const holdsSeen = (h: Pick<Steady, 'seen' | 'under'> | null | undefined): boolean => !!h && (h.seen > 0 || !!h.under);
export const supportNow = (s: ModelState, key: string): PartShape | null => {
  const added = (tiltNow(s, key) ?? steadyNow(s, key))?.support;
  if (!added) return null;
  const known = drawn.get(added) ?? facetted(added);
  drawn.set(added, known);
  return known;
};
/** With hard edges however many triangles it has: each has its corners for itself, which look the way it does. */
function facetted({ positions: p, indices: x }: TriMesh): PartShape {
  const positions = Float32Array.from({ length: 3 * x.length }, (_, i) => p[3 * x[Math.floor(i / 3)]! + (i % 3)]!), normals = new Float32Array(positions.length);
  for (let t = 0; t < positions.length; t += 9) {
    const [a, b, c, d, e, f] = [3, 4, 5, 6, 7, 8].map((k) => positions[t + k]! - positions[t + (k % 3)]!) as [number, number, number, number, number, number], n = [b * f - c * e, c * d - a * f, a * e - b * d], long = Math.hypot(...n) || 1;
    for (let k = 0; k < 9; k++) normals[t + k] = n[k % 3]! / long;
  }
  return { positions, indices: Uint32Array.from({ length: x.length }, (_, i) => i), normals, cut: { positions: new Float32Array(0), indices: new Uint32Array(0) } };
}
const drawn = new WeakMap<TriMesh, PartShape>();
const twinOf = (s: ModelState, key: string): string | undefined => { const two = waysNow(s)?.twins.find((t) => t.includes(key)); return two?.find((k) => k !== key); };
/** What is to be worked out, in this order: first the ways chosen for domes, then whether the other parts stand, then what other ways a dome has. With `chosen` only what these parts are saved with. */
function* holdJobs(s: ModelState, chosen?: readonly string[]): Generator<HoldJob> {
  if (!mayLay(s) || !waysNow(s) || !s.now.cuts.length || (chosen && !s.lay.on)) return;
  const has = holdsNow(s), keys = s.now.parts.map((p) => p.key).filter((k) => !chosen || chosen.includes(k)), sizeOf = (key: string): number => s.now.parts.find((p) => p.key === key)!.shape.indices.length;
  /** How a part lies for each purpose, with its mirror image. What a dome has of its own is asked first, as another support has to be better than that. */
  const purposes = (key: string): HoldJob => {
    const twin = twinOf(s, key), both = twin === undefined ? [key] : [key, twin], raw = both.find((k) => !has[k]?.tilt), half = both.find((k) => has[k]?.tilt?.dome && !has[k]?.brace);
    return raw !== undefined ? { key: raw, what: 'tilt' } : half !== undefined ? { key: half, what: 'brace' } : { key, what: 'goals', ...(twin !== undefined && { with: twin }) };
  };
  for (const key of keys) if (goalOf(s, key) && has[key]?.goals === undefined) yield purposes(key);
  for (const key of keys) if (laidNow(s, key)?.rough) yield { key, what: 'lean' };
  for (const key of keys) {
    if (goalOf(s, key)) continue;
    const way = s.lay.tilt?.[key], first = way === 'best' ? 'tilt' : domeOf(s, key);
    if (first && !has[key]?.[first]) yield { key, what: first };
    else if (way === 'best' && !has[key]?.brace) yield { key, what: 'brace' };
  }
  if (!chosen || s.lay.props) for (const key of keys) {
    const what = holdOfPart(s, key);
    if (!tiltNow(s, key) && (what === 'stays' || what === 'turned') && !has[key]?.[what]) yield { key, what };
  }
  if (chosen) return;
  // What each purpose costs is only asked on the Print page. The largest part first, as it takes longest: with it last the others wait for nothing.
  if (s.comparing) for (const key of [...keys].sort((a, b) => sizeOf(b) - sizeOf(a))) if (has[key]?.goals === undefined) yield purposes(key);
  for (const key of keys) if (!has[key]?.tilt) yield { key, what: 'tilt' };
  for (const key of keys) if (has[key]?.tilt?.dome && !has[key]!.brace) yield { key, what: 'brace' };
}
/** The first of these that is about no part that is being worked on. */
function nextHold(s: ModelState, chosen?: readonly string[], taken: readonly string[] = []): HoldJob | null {
  for (const job of holdJobs(s, chosen)) if (!taken.includes(job.key) && !(job.with !== undefined && taken.includes(job.with))) return job;
  return null;
}
/** So much is worked out at once, each beside the page: large parts take seconds, and memory. */
export const LANES = (({ hardwareConcurrency: n = 1, deviceMemory: gb = 8 }: { hardwareConcurrency?: number; deviceMemory?: number }) => (gb < 8 || n < 6 ? 1 : n < 12 ? 2 : 3))(globalThis.navigator ?? {});
let holdWork: { of: number } | null = null, holdSoon = 0;
/** Works it all out, a few at a time, beside everything else: a shell takes ten seconds and more. */
async function workOutHolds(): Promise<void> {
  clearTimeout(holdSoon);
  if (holdWork?.of === session) return;
  const mine = (holdWork = { of: session }), still = (): boolean => mine.of === session, running = new Map<Promise<void>, HoldJob>();
  const taken = (): string[] => [...running.values()].flatMap((job) => (job.with === undefined ? [job.key] : [job.key, job.with]));
  try {
    for (;;) {
      while (still() && running.size < LANES) {
        const job = nextHold(get(), undefined, taken());
        if (!job) break;
        const run: Promise<void> = holdOne(job, still).finally(() => { running.delete(run); if (still()) set({ holding: taken() }); });
        running.set(run, job);
        set({ holding: taken() });
      }
      if (!running.size) break;
      await Promise.race(running.keys());
    }
  } finally {
    if (holdWork === mine) holdWork = null;
    if (still()) {
      set({ holding: [] });
      ask((a) => a.noHolding()).catch(() => undefined);
    }
  }
}
async function holdOne({ key, what, with: twin }: HoldJob, still: () => boolean): Promise<void> {
  const s = get(), ways = waysNow(s)!, w = ways.parts[key]!, has = holdsNow(s), finished = !!ways.joined, tableMm = Math.min(...s.now.parts.map((p) => p.min[2]!)), keys = twin === undefined ? [key] : [key, twin], goal = goalOf(s, key);
  let made: Record<string, PartHolds> | null = null;
  try {
    if (what === 'goals') {
      const goals = await ask((a) => a.goals(keys.map((k) => ({ key: k, now: has[k]?.turned?.problem ? null : has[k]?.turned ?? null, dome: ((d) => (d ? domeCost(d) : null))(bestDome(has[k] ?? {})) })), finished, tableMm));
      made = goals && Object.fromEntries(keys.map((k, i) => [k, { goals: goals[i]! }]));
    } else if (what === 'lean') {
      const laid = laidNow(s, key)!, got = await ask((a): Promise<GoalLaid | 'none' | null> => a.lean(key, finished, goal!, laid, tableMm)), other = twinOf(s, key);
      // What cannot be made after all is left, and by its mirror image too: they lie as they do to be simple.
      const without = (k: string): Record<string, PartHolds> => { const g = holdsNow(get())[k]?.goals; return g?.laid[goal!]?.what === 'own' ? { [k]: { goals: { ...g, laid: { ...g.laid, [goal!]: goal !== 'simple' && !g.laid.simple?.rough ? g.laid.simple : null } } } } : {}; };
      const goals = holdsNow(get())[key]?.goals;
      made = got === 'none' ? { ...without(key), ...(other !== undefined && without(other)) } : got && goals ? { [key]: { goals: { ...goals, laid: { ...goals.laid, [goal!]: got } } } } : null;
    } else if (what === 'tilt' || what === 'brace') {
      const dome = await ask((a) => a[what](key, finished, w.best.down));
      made = dome && { [key]: { [what]: dome } };
    } else {
      const how = await ask((a) => a.steady(key, finished, what === 'stays'));
      made = how && { [key]: { [what]: how } };
    }
  } catch (e) {
    const problem = words(e), none = { levelMm2: 0, marksMm2: 0 };
    made = Object.fromEntries(keys.map((k) => [k, what === 'goals' || what === 'lean' ? { goals: null, goalProblem: problem } : what === 'tilt' || what === 'brace' ? { [what]: { worth: false, dome: false, words: '', shows: none, usual: none, problem } satisfies PartHolds['tilt'] } : { [what]: { what: 'none', now: { verdict: 'stands', why: null, atMm: null }, props: 0, seen: 0, grams: 0, brimMm: 0, problem } satisfies PartHolds['turned'] }]));
  }
  if (still() && made && waysNow(get()) === ways) set((n) => { const now = holdsNow(n); return { holds: { ways, parts: { ...now, ...Object.fromEntries(Object.entries(made!).map(([k, m]) => [k, { ...now[k], ...m }])) } } }; });
  if (still()) settleDomes();
}
/** Domes that were to get the better way get it by name once both are known. No step to undo: nothing was shown before. */
function settleDomes(): void {
  const s = get(), has = holdsNow(s), known = Object.entries(s.lay.tilt ?? {}).filter(([k, way]) => way === 'best' && has[k]?.tilt && has[k]?.brace);
  if (!known.length) return;
  set({ lay: { ...s.lay, tilt: { ...s.lay.tilt, ...Object.fromEntries(known.map(([k]) => [k, braceBetter(has[k]!) ? 'brace' : true] as const)) } } });
  keep();
}
// Everything `mayLay` goes by is watched: what was asked for while it said no is begun once it says yes, also when only that changed
// (connectors that find no room, with the parts and their ways up as they were).
useModel.subscribe((s, was) => {
  if (s.ways === was.ways && s.now === was.now && s.joined === was.joined && s.lay === was.lay && s.splitting === was.splitting && s.comparing === was.comparing && s.health === was.health && s.phase === was.phase && s.pegProblem === was.pegProblem) return;
  // What is being worked out belongs to parts that are gone, or is not wanted any more.
  if (s.holding.length && (waysNow(s) !== waysNow(was) || !mayLay(s))) ask((a) => a.noHolding()).catch(() => undefined);
  clearTimeout(holdSoon);
  if (nextHold(s) !== null) holdSoon = window.setTimeout(() => void workOutHolds(), 300);
});
/** Waits for what was chosen to hold these parts. False when the model was closed meanwhile, or nobody waits for it any more (`gone`). */
async function holdsReady(keys: readonly string[], gone = (): boolean => false): Promise<boolean> {
  const me = session, { busy } = get();
  for (let job = nextHold(get(), keys); job !== null; job = nextHold(get(), keys)) {
    const p = get().now.parts.find((q) => q.key === job!.key)!, name = partNamed(get(), p);
    set({ busy: job.what === 'tilt' || job.what === 'brace' ? `Working out the support of ${name}…` : job.what === 'goals' ? `Working out how ${name} should lie…` : job.what === 'lean' ? `Making the support of ${name}…` : `Checking whether ${name} stands while it prints…` });
    void workOutHolds();
    await new Promise((r) => setTimeout(r, 100));
    if (me !== session) return false;
    if (gone()) {
      set({ busy });
      return false;
    }
  }
  set({ busy });
  const s = get(), bad = s.now.parts.find((p) => keys.includes(p.key) && s.lay.on && !goalOf(s, p.key) && holdsNow(s)[p.key]?.[domeOf(s, p.key) ?? 'tilt']?.problem && s.lay.tilt?.[p.key]);
  if (bad) throw new Error(`The support of ${partNamed(s, bad)} could not be worked out. Under “On the plate”, choose the usual way up for it.`);
  const lost = s.now.parts.find((p) => keys.includes(p.key) && s.lay.on && goalOf(s, p.key) && holdsNow(s)[p.key]?.goals === null);
  if (lost) throw new Error(`How ${partNamed(s, lost)} should lie could not be worked out. Under “How should the parts lie?”, choose “As in ${EDITOR_NAME}” for this part.`);
  const unsure = s.now.parts.find((p) => keys.includes(p.key) && s.lay.props && standsNow(s, p.key)?.problem);
  if (unsure) throw new Error(`Whether ${partNamed(s, unsure)} stands while it prints could not be worked out. Under “On the plate”, switch off “Keep parts from falling over” to save without that.`);
  return true;
}
interface FootChange { key: string; value: string | null }
/** A foot that changes as one step with the side of its part: the step itself is kept. */
let swapping = false;
/** Apply only this part's foot choice and return the inverse for the same history step. */
function swapFoot(change?: FootChange): { footChange?: FootChange } {
  if (!change) return {};
  const subject = splitSubject(get().id), { key, value } = change;
  const previous = ownOf(subject).parts[key]?.tilt_foot ?? null;
  swapping = true;
  try { changeOwn(subject, key, 'tilt_foot', value); } finally { swapping = false; }
  return { footChange: { key, value: previous } };
}
function holdStep(change: LayHold, foot?: FootChange): void {
  const s = get();
  dropFuture();
  set({ lay: { ...s.lay, ...change }, past: [...s.past, { ...s.now, lay: holdOf(s.lay, change), ...swapFoot(foot) }], future: [] });
  keep();
}
/** `and`: a step that also changed these gives them back too. */
const holdOf = ({ on, stay, tilt, props, goal, hand, down, posed, necks, slicer }: LayChoice, and: LayHold = {}): LayHold => ({ ...(and.on !== undefined && { on }), ...(and.stay && { stay }), ...(tilt && { tilt }), ...(props !== undefined && { props }), ...(goal && { goal }), ...(hand && { hand }), ...(down && { down }), ...(posed && { posed }), ...(necks && { necks }), ...(slicer && { slicer }) });
/** For all parts that would fall over: another side or a brim ('steady'), with props of ours too but for small ones ('large'), or nothing. */
export const setProps = (on: Props): void => chooseHold({ props: on });
/**
 * Several of these choices together are one step to undo: whether parts are laid at all, the switch for small supports, and domes. A dome that is chosen here lies by
 * hand when the parts are laid for a purpose. Nothing happens when all of it is so already.
 */
export function chooseHold({ on, props, tilt, slicer }: { on?: true; props?: Props; tilt?: Record<string, DomeWay>; /** Bambu Studio makes support, or it does not. */ slicer?: boolean }): void {
  const { lay } = get(), own = lay.goal || lay.hand, domes = Object.entries(tilt ?? {}).filter(([k, way]) => (lay.tilt?.[k] ?? false) !== way || (own && goalOf(get(), k)));
  // Chosen for all parts, it holds those too that were left alone until now: support of ours also when it was chosen before they were. And a part that is to be tilted lies no longer as it was left or as Position for me laid it.
  const kept = props && ((lay.props ?? false) !== props || withOurs(props)) ? Object.keys(lay.down ?? {}).filter((k) => keptUpright(lay, k)) : [], freed = [...kept, ...domes.flatMap(([k, way]) => (way && lay.down?.[k] && (keptUpright(lay, k) || lay.posed?.includes(k)) ? [k] : []))];
  const change: { [K in keyof LayHold]: LayHold[K] | undefined } = {
    ...(on && !lay.on && { on }), ...(props !== undefined && (lay.props ?? false) !== props && { props }), ...(freed.length && { down: withoutDown(lay, freed) }), ...(slicer !== undefined && !!lay.slicer !== slicer && { slicer: slicer || undefined }),
    ...(domes.length && { tilt: { ...lay.tilt, ...Object.fromEntries(domes) }, ...(own && { hand: { ...lay.hand, ...Object.fromEntries(domes.map(([k]) => [k, 'own'] as const)) } }) }),
  };
  if (Object.keys(change).length) holdStep(change as LayHold);
}
/** Whether support of ours is joined to the parts by small necks, or only touches them: kept with the model, one step to undo. */
export function setNecks(on: boolean): void {
  if (!!get().lay.necks !== on) holdStep({ necks: on || undefined } as LayHold);
}
/** Support of ours is chosen for the parts. */
export const oursChosen = ({ on, props, goal, tilt }: LayChoice): boolean => on && (withOurs(props) || (!goal && Object.values(tilt ?? {}).some(Boolean)));
/** The slicer makes no support: nobody asked for it, or ours was chosen. It is never what is left over (owner, 2026-12-29). */
export const noSlicerNow = (noSupport: boolean, lay: LayChoice): boolean => noSupport || oursChosen(lay);
/** Prints a dome tilted with its own support (true), standing with a brace, the better of the two, or the usual way. */
export const setTilt = (key: string, on: DomeWay): void => chooseHold({ tilt: { [key]: on } });
/**
 * Lays all parts for one purpose (W-65), but those that were chosen by hand: one step to undo. What Position for me laid or left alone is not by hand, and follows. Parts that were left as they stand before anyone could choose
 * a purpose were chosen by hand too.
 */
export function setGoal(goal: Goal): void {
  const { lay } = get();
  const free = Object.keys(lay.down ?? {}).filter((k) => lay.hand?.[k] === 'own' && !laidByHand(lay, k));
  if (lay.on && lay.goal === goal && !free.length) return;
  const hand = free.length ? Object.fromEntries(Object.entries(lay.hand!).filter(([k]) => !free.includes(k))) : lay.goal || lay.hand ? lay.hand : lay.on && lay.stay.length ? Object.fromEntries(lay.stay.map((k) => [k, 'own'] as const)) : undefined;
  holdStep({ goal, props: lay.props ?? 'steady', ...(!lay.on && { on: true }), ...(hand && { hand }), ...(free.length && { down: withoutDown(lay, free), posed: lay.posed!.some((k) => !free.includes(k)) ? lay.posed!.filter((k) => !free.includes(k)) : undefined, stay: lay.stay.filter((k) => !free.includes(k)) }) } as LayHold);
}
/** Lays one part otherwise than all, by hand; null gives it back. */
export const setPartWay = (key: string, way: ByHandWay | null): void => setPartsWay([key], way);
/** The same for several parts: one step to undo. */
export function setPartsWay(all: readonly string[], way: ByHandWay | null): void {
  const { lay } = get(), keys = all.filter((k) => (lay.hand?.[k] ?? null) !== way || lay.down?.[k]), others = Object.fromEntries(Object.entries(lay.hand ?? {}).filter(([k]) => !keys.includes(k)));
  if (!keys.length) return;
  holdStep({ hand: way ? { ...others, ...Object.fromEntries(keys.map((k) => [k, way] as const)) } : others, ...(keys.some((k) => lay.down?.[k]) && { down: withoutDown(lay, keys) }), ...(!lay.on && { on: true }), props: lay.props ?? 'steady' });
}
const withoutDown = ({ down = {} }: LayChoice, keys: readonly string[]): LayChoice['down'] => { const rest = Object.entries(down).filter(([k]) => !keys.includes(k)); return rest.length ? Object.fromEntries(rest) : undefined; };
/**
 * Lays parts with these sides down, whatever they would lie like: one step to undo. They lie by hand from then on, but where the app found the side (`found`), so that Position for me may lay
 * them anew.
 */
export function setPartsDown(down: Readonly<Record<string, Vec3>>, found = false, foot?: FootChange): void {
  const { lay, now } = get();
  // Enabling positioning would otherwise turn every untouched part to its suggested side.
  const kept = !lay.on && (found || foot) ? now.parts.filter(({ key }) => !down[key]).map(({ key }) => key) : [];
  const requested = Object.keys(down);
  if (kept.length) down = { ...Object.fromEntries(kept.map((key) => [key, [0, 0, -1] as Vec3])), ...down };
  const others = Object.entries(lay.tilt ?? {}).filter(([k]) => !down[k]), posed = [...(lay.posed ?? []).filter((k) => !down[k]), ...(found ? requested : []), ...kept.filter((key) => !laidByHand(lay, key))];
  holdStep({ hand: { ...lay.hand, ...Object.fromEntries(Object.keys(down).map((k) => [k, 'own' as const])) }, down: { ...lay.down, ...down }, ...((posed.length > 0 || lay.posed) && { posed: posed.length ? posed : undefined }), stay: [...lay.stay.filter((k) => !down[k]), ...kept], ...(lay.tilt && { tilt: others.length ? Object.fromEntries(others) : undefined }), ...(!lay.on && { on: true }), props: lay.props ?? 'steady' } as LayHold, foot);
}
/** A person said how this part lies. What Position for me found is no such thing. */
export const laidByHand = ({ stay, tilt, hand, down, posed }: LayChoice, key: string): boolean => !(down?.[key] && posed?.includes(key)) && (stay.includes(key) || !!tilt?.[key] || !!hand?.[key]);
/** Whether the Print page is open, which says what each purpose costs. */
export const compareGoals = (comparing: boolean): void => { if (get().comparing !== comparing) set({ comparing }); };
/** What a part costs when it is laid for a purpose, or 'own'; null as long as that is worked out, or when it could not be. */
export function costNow(s: ModelState, key: string, way: ByHandWay): GoalCost | null {
  const known = holdsNow(s)[key], goals = known?.goals;
  if (!goals) return null;
  const kind = way === 'own' ? domeChosen(s, key) : oursFor(s, key) ? domeFor(way, known) : null;
  if (kind === undefined) return null;
  const t = kind ? known[kind] : undefined;
  if (t?.worth) return domeCost(t);
  return way === 'own' ? (s.lay.stay.includes(key) ? goals.stands : goals.usual) : laidCost(goals, laidFor(s, key, way));
}
/** Whether a part lies otherwise for this purpose than to be simple. */
export function liesOtherwise(s: ModelState, key: string, goal: Goal): boolean {
  const known = holdsNow(s)[key], goals = known?.goals;
  if (!goals || goal === 'simple') return false;
  const dome = (g: Goal): string | null => (oursFor(s, key) && domeFor(g, known)) || null;
  if (dome(goal) || dome('simple')) return dome(goal) !== dome('simple');
  const a = laidFor(s, key, goal)?.lies.down, b = laidFor(s, key, 'simple')?.lies.down;
  return a && b ? a.some((v, k) => Math.abs(v - b[k]!) > 1e-6) : !!a !== !!b;
}
/** The few colours of the model in view. */
/** Which of those colours meet on the figure as it is now, and which parts sit against each other. */
export const meetingOfModel = (most: number): ReturnType<ModelWorkerApi['meeting']> => ask((a) => a.meeting(get().now.parts.map((p) => p.key), most, handOf(), colourAskNow()));
export const inksOfModel = (most: number): Promise<Ink[] | null> => ask((a) => a.inks(get().now.parts.map((p) => p.key), most, handOf(), colourAskNow()));
/** What was put on the parts by hand, for the worker. */
export const handOf = (s: ModelState = get()): HandNow => handNow({ paint: s.paint, parts: s.now.parts, cuts: s.now.cuts });
/** Changes which filaments the model has: one step to undo. Nothing else changes, so nothing is worked out again. */
export function setPaint(next: Paint): void {
  const s = get(), paint = tidyPaint(next);
  if (s.phase !== 'open' || JSON.stringify(paint) === JSON.stringify(s.paint) || refused(Object.keys(s.locks).filter((k) => JSON.stringify(paint.hand?.[k]) !== JSON.stringify(s.paint.hand?.[k])))) return;
  dropFuture();
  set({ paint, past: [...s.past, { ...s.now, paint: s.paint }], future: [] });
  keep();
}
/** How the colours of the parts are cleaned, for the worker. */
export const colourAskNow = (): ColourAsk | null => { const { tidyColours, now, locks } = get(); return colourAsk(tidyColours, now.parts.map((p) => p.key), deletedOf(now.cuts), locks); };
/** Another choice for the colours of the parts: a step to undo, though no cut. The switch is remembered for the next model, unless it is not `lasting`. */
export function chooseTidy(to: TidyColours, lasting = true): void {
  const s = get();
  // While a plan is cut nothing changes the model in between, and Stop puts all of it back.
  if (s.busy || s.splitting || recutting === session) return;
  if (lasting && to.on !== s.tidyColours.on) rememberTidy(to.on);
  // Before the first cut there is nothing to see of it, so nothing to undo.
  if (s.now.parts.length + deletedOf(s.now.cuts).length < 2) set({ tidyColours: to });
  else {
    dropFuture();
    set({ tidyColours: to, past: [...s.past, { ...s.now, tidy: s.tidyColours }], future: [] });
  }
  keep();
}
/** The test piece for pegs, or with `magnet` the one for its pockets. */
export async function saveTestPiece(of: { magnet: Magnet } | { round: { widthMm: number; gapMm: number; pivot?: boolean } } | { eye: 'fixed' | 'turn'; ballMm: number } | { like: JointTest }): Promise<void> {
  const me = session;
  try {
    const f = await ask((a) => ('magnet' in of ? a.magnetTest(of.magnet) : 'round' in of ? a.roundPinTest(of.round) : 'eye' in of ? a.eyeTest(of.ballMm, of.eye) : a.testPiece(of.like)));
    if (me !== session) return;
    downloadBytes(f.bytes, f.name);
    toast(`Saved ${f.name}. Print it as it lies, without supports.`, 'success');
  } catch (e) {
    if (me === session) fail(e);
  }
}

/* ------------------------------------------------------------------ undo, names, saving */

/** The connector for all joints as it was before a step, also when the room was changed since; that stays. */
function withAll(now: PegChoice, step: Shown['pegs']): PegChoice {
  if (!step || (step.there.on === step.here.on && step.there.all === step.here.all) || now.on !== step.here.on || now.all !== step.here.all) return now;
  const { all: _, ...rest } = now;
  return { ...rest, on: step.there.on, ...(step.there.all && { all: step.there.all }) };
}
/** A user choice changes one setting without rebuilding the cut or changing selection. */
function beforeChoice(s: ModelState, choice: PartChoice): PartChoice {
  if ('named' in choice) return { named: choice.named, name: s.names[choice.named] ?? '' };
  if ('hollow' in choice) return { hollow: s.hollow };
  return { lay: s.lay };
}
const chosenNow = (choice: PartChoice): Partial<ModelState> => ('named' in choice ? { names: renamed(choice.named, choice.name) ?? get().names } : { ...choice, ...('lay' in choice && !choice.lay.on && { onPlate: false }) });
function choosePart(choice: PartChoice): void {
  const s = get();
  dropFuture();
  set({ ...chosenNow(choice), past: [...s.past, { ...s.now, partChoice: beforeChoice(s, choice) }], future: [] });
  keep();
}
function step(from: 'past' | 'future', anyway = false): void {
  const s = get();
  if ((s.busy && !anyway) || !s[from].length) return;
  const size = s[from].at(-1)!.shelf, split = s[from].at(-1)!.split;
  if (size) return otherSize(from, size);
  if (s[from].at(-1)!.sized) return void (standing = otherStand(from, s[from].at(-1)!.sized!));
  if (split) return otherSplit(from, split);
  const { gone } = s[from].at(-1)!;
  if (gone !== undefined) {
    set({ [from]: s[from].slice(0, -1) });
    return void toast(`${Math.abs(gone - tallShown(s)) < 1e-6 ? 'How the parts were made before that is no longer kept: only the last time is.' : `The split at ${+gone.toFixed(1)} mm is no longer kept: only the last size is. Set that height again to get it back.`} Another Undo goes back through the cuts.`, 'info', 8000);
  }
  clearTimeout(looking);
  const past = [...s.past], future = [...s.future];
  const back = from === 'past' ? past.pop()! : future.pop()!, whole = back.pegs?.here === s.pegs ? back.pegs.there : null, tidy = back.colours?.here === s.tidyColours ? back.colours.there : null;
  let to = back.of ?? back;
  if (back.protection !== undefined) return void changeProtection(back.protection, from);
  if (back.partChoice) {
    const choice = back.partChoice;
    (from === 'past' ? future : past).push({ ...s.now, partChoice: beforeChoice(s, choice) });
    set({ ...chosenNow(choice), past, future });
    keep();
    return;
  }
  if (back.locks) {
    (from === 'past' ? future : past).push({ ...s.now, locks: s.locks });
    set({ locks: back.locks, past, future, problem: null });
    if (freed(s.locks, back.locks)) laidAgain();
    keep();
    return;
  }
  // Only after a model was opened again: else the lock itself is taken back first.
  const goes = to.parts === s.now.parts ? [] : lockedOf(s.locks, s.now.parts.map((p) => p.key)).filter((k) => !to.parts.some((p) => p.key === k));
  if (refused(goes, lockedWords.undo) || (back.choices && !(whole ?? withAll(s.pegs, back.pegs)).on && pegsStay())) return;
  if (back.tidy) {
    (from === 'past' ? future : past).push({ ...s.now, tidy: s.tidyColours });
    set({ tidyColours: back.tidy, past, future });
    keep();
    return;
  }
  if (back.lay) {
    // What holds the parts while they print: the parts, and what else was chosen for them, stay as they are.
    const { tilt: _, props: __, goal: _goal, hand: _hand, down: _down, posed: _posed, necks: _necks, slicer: _slicer, ...rest } = s.lay;
    (from === 'past' ? future : past).push({ ...s.now, lay: holdOf(s.lay, back.lay), ...swapFoot(back.footChange) });
    set({ lay: { ...rest, ...back.lay }, past, future });
    // A choice from before the better way of a dome was known: it may be known by now, with nothing left to work out.
    settleDomes();
    keep();
    return;
  }
  if (back.paint) {
    // Filaments: neither the parts nor what holds them changed.
    (from === 'past' ? future : past).push({ ...s.now, paint: s.paint });
    set({ paint: back.paint, past, future });
    keep();
    return;
  }
  if (back.choices) {
    // Magnets chosen or taken away: the parts and their cuts stay as they are.
    const { pegs: changed, was } = withJoints(s.pegs, back.choices, { peg: PEG_LAYOUT, magnet: MAGNET_LAYOUT }, get().now.cuts), pegs = whole ?? withAll(changed, back.pegs);
    (from === 'past' ? future : past).push({ ...s.now, choices: was, pegs: { there: s.pegs, here: pegs } });
    set({ pegs, past, future });
    keep();
    return;
  }
  // A rebuilt place that was only looked at and is not wanted: Redo would bring it back as if it had been kept.
  if (s.staged && from === 'past') {
    const gone = s.now.parts.map((p) => p.key).filter((k) => ![to, ...past].some((f) => f.parts.some((p) => p.key === k)));
    ask((a) => a.forget(gone)).catch(() => undefined);
  } else (from === 'past' ? future : past).push(whole || tidy ? { ...s.now, of: s.now, ...(whole && { pegs: { there: s.pegs, here: whole } }), ...(tidy && { colours: { there: s.tidyColours, here: tidy } }) } : s.now);
  // What waits behind a cut goes and comes with it: the rest of a plan, which alone would be stored as half a plan, and cuts that wait as it came out otherwise.
  const other = from === 'past' ? future : past, left = other.at(-1);
  if (s.rest.length && left && !s.staged) other[other.length - 1] = { ...left, rest: s.rest };
  asked++;
  // Back before the cut of a plan: the plan is there again, with all that was grouped, named and drawn in it, and with what was made smooth for it.
  const planned = from === 'past' && !anyway ? planBefore(s.now, to) : null, cutThen = from === 'future' && s.plan ? cutsOf.get(to.parts) : undefined;
  if (cutThen && s.plan!.part === cutThen.plan.part && !cutThen.hand && !cutThen.again) planLeft.set(cutThen, s.plan!);
  if (planned && planned.now !== to) { past.push(to); to = planned.now; }
  set({ ...IDLE, ...(whole && { pegs: whole }), ...(tidy && { tidyColours: tidy }), staged: null, stagedSpared: null, ...(s.spared && s.spared.cuts > to.cuts.length && { spared: null }), choosing: s.choosing, now: to, health: to.health ?? openedHealth, past, future, rest: back.rest ?? [], selected: to.parts.some((p) => p.key === s.selected) ? s.selected : to.parts.find((p) => p.key === (from === 'past' ? s.now.cuts.at(-1)?.part : `${to.cuts.at(-1)?.part}.1`))?.key ?? to.parts.find((p) => !s.now.parts.includes(p))?.key ?? to.parts[0]!.key , ...(planned && { selected: planned.plan.part, plan: planned.plan }) });
  keep();
}
/** While drawing dots, the steps are those of the dots. */
export const undoModel = (): void => void (overModel.undo?.() || (get().dots ? undoDots() : stepPlan('back') || step('past')));
/** Takes back the last step, also while busy with the work that made it. */
const takeBack = (): void => step('past', true);
export const redoModel = (): void => void (overModel.redo?.() || (get().dots ? redoDots() : stepPlan('forth') || step('future')));

export function renamePart(key: string, name: string): void {
  if (renamed(key, name)) choosePart({ named: key, name });
}
/** A name that is no step of its own: given by a cut, which is one already, or brought from Edit, where it was one. */
export function nameFromCut(key: string, name: string): void {
  const names = renamed(key, name);
  if (names) { set({ names }); keep(); }
}
function renamed(key: string, name: string): ModelState['names'] | null {
  const clean = name.trim(), names = { ...get().names };
  if ((names[key] ?? '') === clean) return null;
  if (clean) names[key] = clean;
  else delete names[key];
  return names;
}
export const hidePart = (key: string): void => set((s) => ({ hidden: s.hidden.includes(key) ? s.hidden.filter((k) => k !== key) : [...s.hidden, key] }));

const recipeNow = (s = get(), of = session): Recipe => {
  const waiting = s.rest.length > 0, back = waiting && held?.session === of && held.at < s.now.cuts.length ? held : null;
  // While steps wait behind one that came out otherwise, that one is stored as it was kept, and the recipe as it was: see `held`.
  const cuts = (s.staged ?? s.now).cuts.map((c, i) => {
    if (i !== back?.at) return c;
    const { made: _now, ...plain } = c;
    return (back.made ? { ...plain, made: back.made } : plain) as CutStep;
  });
  const spared = s.staged ? s.stagedSpared : s.spared, lay = layKept(s.lay);
  const planned = (waiting || s.staged ? undefined : planToSave(s.plan ?? s.dots?.plan?.state ?? overModel.plan?.(), cuts.length)) ?? (s.staged ? undefined : keptPlan(cuts.length + s.rest.length));
  const tiltFeet = feetIn(ownOf(splitSubject(s.id)), lay);
  return { version: tiltFeet.length ? 5 : recipeVersion(s.pegs, s.pose, s.locks), ...(tiltFeet.length && { tiltFeet }), ...(planned ? { plan: planned } : s.planAside && { planAside: s.planAside }), ...(s.splits.length > 0 && { splits: s.splits.map(({ id, name, recipe }) => ({ id, name, recipe })) }), ...(Object.keys(s.locks).length > 0 && { locks: s.locks }), ...((!waiting || checkedBefore) && { checked: 1 }), tallMm: s.tallMm, turns: s.turns, ...(s.pose && { pose: s.pose }), cuts: [...cuts, ...s.rest], names: s.names, ...(s.leftAlone.length > 0 && { left: s.leftAlone }), ...((s.tidyColours.on || s.tidyColours.one.length > 0 || s.tidyColours.places || !(cuts.length + s.rest.length)) && { clean: s.tidyColours }), ...(spared && spared.cuts <= cuts.length + s.rest.length && { kept: spared }), ...((s.pegs.on || s.pegs.gapMm !== splitterDefaults.pegs.gapMm || s.pegs.shape || s.pegs.all || s.pegs.joints || s.pegs.magnets) && { pegs: s.pegs }), ...(Object.keys(s.hollow).length > 0 && { hollow: s.hollow }), ...(!isBare(s.paint) && { paint: s.paint }), ...(lay && { lay }) };
};
/** The picture of a part with its colours clean, when there is one (`cleanParts.ts`). */
export const cleanShape: { of: ((key: string) => PartShape | undefined) | null } = { of: null };
/** The view gives the picture for the list of models. */
export const viewOfModel: { picture: (() => string) | null; /** Pictures to point at, for an assistant. */ view: Pick<PartsView, 'look' | 'fit' | 'lookFrom' | 'lookTo' | 'orbitBy' | 'onTurned' | 'cameraView' | 'setCameraView' | 'lookingFrom' | 'standing' | 'pointIn' | 'pointsIn' | 'showSpot' | 'around' | 'placeIn' | 'setSingleColours' | 'held' | 'seeing' | 'dotsShown' | 'setAim' | 'modelOnScreen' | 'looksBehind' | 'seesPlace'> | null } = { picture: null, view: null };
// For measuring memory in the browser (CX-35h, `e2e/split-memory.spec.ts`), on the dev server only: what the model worker's library
// holds, in bytes (0 with no model open), and what the 3D view holds.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window.__charmStudio ??= {}).splitter = { memory: (): Promise<number> => (desk ? ask((a) => a.memory()) : Promise.resolve(0)), reach: () => get().now.parts.map(({ min, max }) => ({ min, max })), held: () => viewOfModel.view?.held() ?? null, standing: (x: number, y: number) => viewOfModel.view?.standing(x, y) ?? null, seeing: () => viewOfModel.view?.seeing() ?? null, lookingFrom: () => viewOfModel.view?.lookingFrom() ?? null, joint: () => { const j = get().joinShown; return j && { live: j.live, stopped: j.stopped, ask: j.ask }; },
    // Draw dots, for tests: the dots and the line through them, where they are on the screen, and the chosen dot.
    dots: () => { const d = get().dots; return d && { part: d.part, points: d.points, closed: d.closed, line: d.seam ? [...d.seam.line] : null, lineClosed: d.seam?.closed ?? null, chosen: editNow().chosen, ...dotSteps(get()) }; },
    dotsShown: () => viewOfModel.view?.dotsShown() ?? null };
}
const aboutNow = (): string => {
  const { parts, cuts } = get().staged ?? get().now;
  return parts.length > 1 ? `${parts.length} parts` : cuts.length ? 'base' in cuts[0]! ? 'With a solid base' : 'Changed' : hollowed(get()) ? 'Hollow' : 'Not cut yet';
};
const goodNow = (): Good => ({ session, id: get().id, recipe: recipeNow(), about: aboutNow() });
/** The last change of each opening that was to be kept. Older ones of the same model still waiting are part of it: on a slow computer their pictures kept the last one waiting, and a page closed then lost it. */
const lastKeep = new WeakMap<Seen & { id: string }, { about: { about?: string } }>();
let saving = Promise.resolve();
const feetIn = (own: ReturnType<typeof ownOf>, lay: LayChoice | null | undefined): string[] => Object.keys(lay?.down ?? {}).filter((key) => own.parts[key]?.tilt_foot === '1');
/** The foot of a tilted part is a setting, and kept with the split as well: switched under Settings it is kept anew, or the next opening would bring it back. */
useOwnPrint.subscribe(({ of }, { of: was }) => {
  const { id, lay } = get(), subject = splitSubject(id), feet = (m: typeof of): string => { const own = m.get(subject); return own ? feetIn(own, lay).join(' ') : ''; };
  if (id && !swapping && of.get(subject) !== was.get(subject) && feet(of) !== feet(was)) keep();
});
export function keep(): void {
  const { id, now, rest } = get(), me = session;
  // While the plan of cut parts is gone over, and until all of it is cut again, what is stored stays the cut parts.
  // While a plan is being cut it stays the model from before: closed meanwhile, that is what opens again.
  if (resizing || !id || aside?.session === me || recutting === me || operation?.session === me) return;
  // While cuts are being made again, the list already says how many parts there are.
  // While a change of size is checked, what is stored stays the steps from before it: kept only once the new size is sure.
  const good = goodOf(me);
  if (good?.id && good.id !== id) return;
  const place = places.get(me) ?? { id, rev: 0 };
  places.set(me, place);
  const recipe = good?.recipe ?? recipeNow(), about = rest.length ? (lastKeep.get(place)?.about ?? {}) : { about: aboutNow() }, mine = { about };
  lastKeep.set(place, mine);
  const still = (): boolean => me === session, older = (): boolean => lastKeep.get(place) !== mine;
  // A model that waits while another file is opened is told as well, for when it comes back.
  const tell = (change: Partial<ModelState>): void => { if (still()) set(change); else if (before?.session === me) before.state = { ...before.state, ...change }; };
  set({ keeping: true });
  let had: Recipe | undefined;
  saving = saving.then(async () => {
    if (older()) return;
    // While it is being written nobody knows which of the two is there: neither is as it was stored.
    had = stored.get(me);
    stored.delete(me);
    let kept = await modelLibrary.keep(place.id, recipe, about, place);
    if (kept === 'changed') {
      // Another window kept other steps of this model: both stay, this one under a name of its own from now on.
      const own = await modelLibrary.copy(place.id, recipe, about);
      if (own) {
        const was = still() ? get().name : own.name;
        Object.assign(place, { id: own.id, rev: 0 });
        tell({ id: own.id, name: own.name });
        toast(`“${was}” was also changed in another window. What you did here is kept as “${own.name}”.`, 'info', 10_000);
      }
      kept = !!own;
    }
    if (kept) stored.set(me, recipe); else if (had) stored.set(me, had);
    had = undefined;
    tell({ unsaved: !kept, ...(!older() && { keeping: false }) });
    if (!kept && still()) toast('This model was deleted from the list, so changes to it are no longer kept.', 'warning');
    listChanged();
    // The picture, as soon as the view shows what was kept.
    await new Promise((r) => setTimeout(r, 60));
    // A quick preview is not the model.
    if (!kept || older() || !still() || get().now !== now || rest.length || get().quick) return;
    let picture: string | null = null;
    try {
      picture = viewOfModel.picture?.() ?? null;
    } catch {
      /* a picture is only nice to have */
    }
    if (picture) await modelLibrary.keep(place.id, recipe, { ...about, picture }, place);
  }).catch((e: unknown) => {
    if (had) stored.set(me, had);
    tell({ unsaved: true, ...(!older() && { keeping: false }) });
    toast(`The last change could not be kept: ${words(e)}`, 'warning');
  });
}

/** What is being worked out, or started now. */
const placingNow = async (): Promise<void> => {
  await placing;
  if (!get().joined && asks(get())) await place();
};

/** A part as it is laid now, with what holds it. */
function laidNowAs(s: ModelState, key: string): Pick<ToSave, 'lay' | 'held' | 'support' | 'brimMm'> {
  // An unchanged upright part needs no centering or rotation in its saved mesh.
  if (!s.lay.on || keptUpright(s.lay, key)) return {};
  const tilt = tiltNow(s, key), steady = steadyNow(s, key);
  return { lay: layOf(s, key)!, ...(tilt && { held: tilt.kind, ...(!tilt.slicerToo && { support: false }) }), ...(steady?.support && { held: holdOfPart(s, key), ...(steady.what === 'own' && { support: false as const }) }), ...(steady?.brimMm && { brimMm: steady.brimMm }) };
}
/** The support of a part that is to touch it only: where it holds a face that shows, unless that was turned off; everywhere when asked. */
function looseNow(s: ModelState, job: PrintJob, key: string): TriMesh | null | undefined {
  const tilt = tiltNow(s, key), steady = steadyNow(s, key);
  return job.touch || (job.touchSeen && !tilt && holdsSeen(steady)) ? (tilt ?? steady)?.support : null;
}
/** Who asked for the rooms last: the worker makes them for one at a time, and ends the others itself. */
let roomsFor: object | null = null;
/** Room behind the seams, for all parts as they lie now: which part gives it goes by its neighbours too, also when only one is saved. Null when it was stopped, or the model was closed. */
async function roomsNow(pegs: boolean, gone?: () => boolean, job?: PrintJob, apart: ReadonlySet<string> = new Set()): Promise<Rooms | null> {
  const me = session, { now, busy } = get(), keys = now.parts.map((p) => p.key), mine = {}, seats = now.seats?.some((q) => q.room);
  if (!seats) return noRooms();
  // How the others lie decides too. One that cannot be held is told of when it is saved itself.
  if (get().lay.on && !(await holdsReady(keys, gone).catch((e: unknown) => { if (fatal(e)) throw e; return true; }))) return null;
  if (me !== session || get().now !== now) return null;
  const s = get(), list = keys.map((key): ToRoom => {
    if (keptUpright(s.lay, key)) return { key, turned: false };
    const { held, lay } = laidNowAs(s, key), support = (tiltNow(s, key) ?? steadyNow(s, key))?.support;
    return { key, turned: s.lay.on, ...downOf(s, key), ...(held && lay && { held, lay }), ...(support && { support }), ...(held && job && (apart.has(key) || looseNow(s, job, key)) && { loose: true }) };
  });
  roomsFor = mine;
  // Beside everything else it says nothing, and is stopped by whoever does not wait for it any more, unless somebody else has asked since.
  const watch = gone && window.setInterval(() => { if (gone() && roomsFor === mine) void ask((a) => a.noRooms()).catch(() => undefined); }, 500);
  if (!gone) { stopping = mine; set({ busy: 'Making room behind the seams…', stoppable: true }); }
  try {
    const r = await ask((a) => a.rooms(list, ...roomAsk(s), pegs, gone ? undefined : Comlink.proxy((stage: RoomStage) => { if (me === session && stopping === mine) set({ busy: checkStage(stage) }); })));
    return me === session && (gone || stopping === mine) ? r : null;
  } finally {
    window.clearInterval(watch);
    if (stopping === mine) stopping = null;
    if (me === session && !gone) set({ busy: stopping ? get().busy : busy, stoppable: false });
  }
}
/** What there is to save, once the pegs, rooms and turns are worked out. Null when the model was closed meanwhile, or it was stopped. */
async function readyToSave(only?: string, gone?: () => boolean, job?: PrintJob): Promise<{ list: ToSave[]; pegs: boolean; rooms: Rooms; fits: Record<string, MarksFit> } | null> {
  const s = get(), me = session;
  if (s.quick) throw new Error(PREVIEW_ONLY);
  const list = s.now.parts.filter((p) => !only || p.key === only).map((p) => ({ key: p.key, name: calledAs(s, p) }));
  const pegs = wanted(s);
  if (pegs && get().joined?.now !== s.now) {
    await placingNow();
    if (me !== session) return null;
    if (get().joined?.now !== s.now) throw new Error('The pegs or the hollow parts could not be made. Turn them off to save the parts without them.');
  }
  const failed = s.now.parts.filter((p) => list.some((l) => l.key === p.key) && pegs && get().joined?.roomsMm3[p.key] === null);
  if (failed.length) throw new Error(`${failed.map((p) => partNamed(s, p)).join(', ')} could not be made hollow. Try another wall, or turn “hollow” off for it.`);
  if (s.lay.on && !waysNow(get())) {
    await findWays();
    if (me !== session) return null;
    if (!waysNow(get())) throw new Error('The best way up could not be found. Turn it off to save the parts as they stand.');
  }
  // Beside everything else, a job that was started meanwhile goes first: what it says it is doing is its own to end.
  while (gone && !gone() && me === session && get().busy) await new Promise((r) => setTimeout(r, 200));
  if (gone && (gone() || me !== session || get().now !== s.now)) return null;
  if (s.lay.on && !(await holdsReady(list.map((l) => l.key), gone))) return null;
  // What was painted on parts that have support of ours already: that goes where it stands below red, and is an object by itself then.
  const now = get(), held = job ? list.flatMap(({ key }) => { const { held, lay } = laidNowAs(now, key), support = (tiltNow(now, key) ?? steadyNow(now, key))?.support; return held && lay && support ? [{ key, lay, support, paint: job.paints?.[key] }] : []; }) : [];
  const asked = held.flatMap(({ paint, ...h }) => (paint ? [{ ...h, paint }] : [])), said = asked.length ? await ask((a) => a.heldPaints(asked, pegs)) : [], fits = Object.fromEntries(asked.map(({ key }, i) => [key, said[i]!.fit])), apart = new Set(asked.flatMap(({ key }, i) => (said[i]!.below ? [key] : [])));
  if ((gone && gone()) || me !== session) return null;
  const rooms = await roomsNow(pegs, gone, job, apart);
  if (!rooms) return null;
  return { list: list.map((l): ToSave => { const h = held.find((q) => q.key === l.key); return { ...l, ...laidNowAs(get(), l.key), ...(h && { added: h.support, ...(h.paint && fits[l.key] !== 'other' && { onBare: h.paint.marks }), ...(apart.has(l.key) && { loose: h.support }) }) }; }), pegs, rooms, fits };
}

export function saveParts(only?: string): Promise<void> { return whileMade(() => savePartsNow(only)); }
async function savePartsNow(only?: string): Promise<void> {
  const s = get(), me = session;
  if (s.quick) return void toast(PREVIEW_ONLY, 'info', 8000);
  if (s.busy) return;
  const wait = overModel.wait?.();
  if (wait) return set({ problem: wait });
  if (s.staged) return void set({ problem: 'Choose first whether the rebuilt place stays.' });
  set({ busy: 'Making the files…', ...(s.rest.length ? {} : { problem: null }) }); // cuts are still missing: that stays said
  try {
    const r = await readyToSave(only);
    if (!r) {
      if (me === session) set({ busy: null });
      return;
    }
    const { list, pegs, rooms } = r, cut = pegs ? toCut(list.map((l) => l.key)) : null, f = await ask((a) => a.save(list, s.name, pegs, cut));
    if (me !== session) return;
    set({ busy: null });
    // For the browser tests: the parts are the whole less this.
    (window.__charmStudio ??= {}).roomTakenMm3 = rooms.takenMm3;
    downloadBytes(f.bytes, f.name);
    const own = list.filter((l) => l.support === false).map((l) => l.name), brims = list.filter((l) => l.brimMm);
    toast(`Saved ${f.name}. Open it in your printing program.${own.length ? ` ${own.join(', ')} ${own.length === 1 ? 'has its own support: turn supports off for it there.' : 'have their own support: turn supports off for them there.'}` : ''}${brims.length ? ` Turn a brim of ${brims[0]!.brimMm} mm on for ${brims.map((l) => l.name).join(', ')}.` : ''}${pegs ? saveNote(get().joined?.magnets, list.map((l) => l.key)) : ''}${pegs && list.length === 1 && get().joined?.pegs.some((p) => p.between.includes(list[0]!.key)) ? ' Its pegs come with “Save the parts”.' : ''}${cut ? ` ${cut.split('\n')[0]}` : ''}${roomWords(rooms) && ` ${roomWords(rooms)}`}`, 'success');
  } catch (e) {
    if (me === session) fail(e);
  }
}

/** How the second part of a joint goes off the first along its connector, where that is not the way it would move: `square`, turned to `axis`. */
function leanOf(now: Shown, { between, made, pegs }: Joined['joints'][number]): { between: [string, string]; square?: Vec3; axis: Vec3 } | null {
  if (made?.axis) return { between: [made.on, made.into], ...(made.way && { square: made.way }), axis: made.axis };
  // Its loose pegs may have had to go the way of the cut after all: then it moves along them.
  const cut = partedAt(...between), square = pegs && made?.way ? now.parts.find((p) => between.includes(p.key))?.flats?.find((f) => f.cut === cut)?.aside : undefined;
  if (!square || Math.abs(dot(square, made!.way!)) > SAME_PULL) return null;
  return { between, square, axis: dot(square, made!.way!) < 0 ? (made!.way!.map((v) => -v) as Vec3) : made!.way! };
}
/** The ways the parts move apart: along their connectors, where these lean. */
export const waysApart = (now: Shown, joined: Joined | null): Map<string, Vec3> => slantedWays(new Map(now.parts.map((p) => [p.key, p.way])), (joined?.now === now ? joined.joints : []).map((j) => leanOf(now, j) ?? { between: j.between }));
/** The way of the loose pegs that hold a part to what it was cut out of, if there are any. */
export const pegWayOf = (now: Shown, joined: Joined | null, part: ModelPart): Vec3 | null => {
  const at = part.key.slice(0, part.key.lastIndexOf('.')), j = joined?.now === now ? joined.joints.find((q) => q.pegs > 0 && q.between.includes(part.key) && partedAt(...q.between) === at) : undefined;
  return j?.made?.axis ?? j?.made?.way ?? null;
};
/** What the assembly sheet is made of, once the pegs are worked out. Null when the model was closed meanwhile. */
export function sheetInput(): Promise<SheetInput | null> { return whileMade(sheetInputNow); }
async function sheetInputNow(): Promise<SheetInput | null> {
  /** The way the second part goes off the first, where their connector leans. */
  const leans = ({ between: [a], made }: Joined['joints'][number]): { axis?: Vec3 } => (made?.axis ? { axis: made.on === a ? made.axis : (made.axis.map((v) => -v) as Vec3) } : {});
  const s = get(), me = session, { now } = s, keys = now.parts.map((p) => p.key);
  if (s.quick) throw new Error(PREVIEW_ONLY);
  if (wanted(s) && s.joined?.now !== now) await placingNow();
  const [links, pieces] = await ask((a) => Promise.all([a.links(keys), a.pieces(keys)])), joined = get().joined?.now === now ? get().joined : null;
  if (me !== session) return null;
  if (s.pegs.on && !joined) throw new Error('The pegs could not be made. Turn them off to save the sheet without them.');
  if (s.lay.on && !waysNow(get())) await findWays();
  if (s.lay.on && waysNow(get()) && !(await holdsReady(keys))) return null;
  const own = keys.flatMap((key) => { const what = s.lay.on ? takeOffWords(tiltNow(get(), key)?.kind ?? null, steadyNow(get(), key)) : null; return what ? [{ key, what }] : []; });
  const ways = waysApart(now, joined), tints = partTints(now.parts), joints = joined?.joints ?? [], jointOf = new Map(joints.map((j) => [jointKey(...j.between), j])), sizes = joints.flatMap((j) => j.loose);
  const magnets = joined?.magnets ?? [], magnetsOf = new Map(magnets.filter((m) => m.pairs.length).map((m) => [jointKey(...m.between), m])), withMagnets = (two: [string, string]): { magnets?: JointMagnets } => { const m = magnetsOf.get(jointKey(...two)); return m ? { magnets: m } : {}; };
  const met = links.map((l) => { const j = jointOf.get(jointKey(...l.between)); return { ...l, ...(j && { pegs: j.loose, why: j.why, ...(j.built && { built: j.built }), ...(j.made?.axis && { between: j.between, ...leans(j) }) }), ...withMagnets(l.between) }; }), known = new Set(links.map((l) => jointKey(...l.between)));
  return {
    // What was deleted may have been the top or the foot.
    title: s.name, tallMm: deletedOf(now.cuts).length ? Math.max(...now.parts.map((p) => p.max[2])) - Math.min(...now.parts.map((p) => p.min[2])) : tallNow({ tallMm: s.tallMm, cuts: now.cuts }), cuts: now.cuts, picture: s.info?.picture ?? null, filaments: filamentsFor(now),
    parts: now.parts.map((p, i) => ({ key: p.key, number: p.number, name: partNamed(s, p), named: !!s.names[p.key], volumeMm3: p.volumeMm3, min: p.min, max: p.max, size: sizeOf(finishedBox(joined, p)), way: ways.get(p.key)!, shape: cleanShape.of?.(p.key) ?? joined?.shapes[p.key] ?? p.shape, tint: tints.get(p.key)!, pieces: pieces[i]! })),
    pegs: (joined?.pegs ?? []).map((p, i) => ({ ...p, peg: sizes[i]! })),
    magnets, discs: joined?.discs ?? [], ...(own.length && { own }),
    meetings: [...met, ...joints.filter((j) => !known.has(jointKey(...j.between))).map((j) => ({ between: j.between, at: j.at, pegs: j.loose, why: j.why, ...(j.built && { built: j.built }), ...leans(j), ...withMagnets(j.between) }))],
    then: partsThen({ past: s.past, now }),
  };
}
/** Saves how to put the parts together, as one page with pictures. */
export async function saveSheet(): Promise<void> {
  const s = get(), me = session;
  if (s.quick) return void toast(PREVIEW_ONLY, 'info', 8000);
  if (s.busy || s.now.parts.length < 2) return;
  set({ busy: 'Making the assembly sheet…', ...(s.rest.length ? {} : { problem: null }) });
  try {
    const input = await sheetInput();
    if (!input) return;
    const html = await (await import('./sheet')).makeSheet(input);
    if (me !== session) return;
    set({ busy: null });
    const name = safeFileName(`${s.name} assembly sheet`, '.html');
    downloadBytes(new TextEncoder().encode(html), name, 'text/html');
    toast(`Saved ${name}. It opens in any browser, also on a phone, and can be printed.${hasMagnets(input.magnets) ? ` ${magnetDefaults.warning.short}` : ''}`, 'success');
  } catch (e) {
    if (me === session) fail(e);
  }
}

/** What to cut of filament for the joints of these parts, for the file that is printed. */
const toCut = (keys: readonly string[]): string | null => { const s = get(); return cutList(s.joined?.joints ?? [], keys, (k) => { const p = s.now.parts.find((q) => q.key === k); return p ? partNamed(s, p) : 'the rest'; }); };
/** What a project is made from beside the parts: see `saveProject`. */
export interface PrintJob { catalog: BambuCatalog; printerId: string; filaments: Omit<FilamentSlot, 'id'>[]; most: number; to: number[]; /** The colours of `to`, as `inksOfModel` named them. */ colours: string[]; painted: boolean; purgeMm3?: number | undefined; /** What the purge pieces are; without, plain blocks. */ shape?: PieceShape; /** A whole figure: this stands beside it in place of the prime tower. */ keep?: UsefulShape; /** One after another without purge pieces. */ noPiece?: boolean; /** Where the purge piece of a part was put, by its key. */ pieceAt?: PiecePlaces; /** The support that was painted on parts, by their keys. */ paints?: SplitMarks; /** By colour: where parts stay, by their keys (`staysIn`). */ stays?: Readonly<Record<string, Stay>>; alone?: boolean; /** Of `filaments`: painted parts that have this one get plates of their own (W-70d). */ away?: number; /** Parts of one filament each share plates, printed one colour after another. */ byColour?: boolean; /** Parts that are printed already, and whether the loose pegs are left out too. */ leave?: { keys: readonly string[]; pegs: boolean }; /** Printed together with parts of other figures, which wait in the export worker. */ set?: SetAsk; /** Bambu Studio makes no support either. */ noSupport?: boolean; /** Our own support is an object by itself that only touches its part. */ touch?: boolean; /** These parts may have theirs joined to them, where it cannot only touch. */ joinOk?: readonly string[]; /** Likewise, but only where it holds a face that shows. */ touchSeen?: boolean; /** Of `filaments`, the one for the layers of Bambu Studio's support that a part lies on. */ contact?: number; /** A second nozzle that a roll outside feeds prints no part. */ mainNozzle?: boolean; /** Only these parts, by their keys, for one of two printers; `pegs`: with the loose pegs; `tag`: at the end of the name of the file; `beside`: it waits to be printed beside another file for the same printer. */ only?: { keys: readonly string[]; pegs: boolean; tag: string; beside?: true }; /** The profile, the nozzle and what was changed on the Print page; `parts`: for one part, by its key. */ way?: FigureWay & { parts?: Readonly<Record<string, OwnValues>> } }
/**
 * The parts as they go into the project, lying as they are printed. Null when the model was closed meanwhile. `gone`: asked beside everything
 * else, by a page that may be left before it is done; then null too.
 */
export async function partsToPrint(job: PrintJob, gone?: () => boolean): Promise<{ list: ToSave[]; pegs: boolean; rooms: Rooms; parts: (PaintedPart & { key?: string; own?: OwnValues; pieceAt?: readonly [number, number]; stay?: Stay })[]; /** There are loose pegs, which come after the parts. */ loose: boolean; /** Of the parts whose support was painted: whether they are still as they were then. */ fits: Readonly<Record<string, MarksFit>> } | null> {
  const r = await readyToSave(undefined, gone, job);
  if (!r) return null;
  // Where it holds a face that shows it only touches, unless that was turned off; everywhere when asked.
  r.list = r.list.map((l) => { const loose = l.held && looseNow(get(), job, l.key); return loose ? { ...l, loose } : l; });
  const parts = await ask((a) => a.painted(r.list, r.pegs, job.most, job.to, job.colours, job.painted, handOf(), colourAskNow()));
  // Taken out only now: the parts are painted, and the pegs made, for all of them together.
  const wanted = (i: number): boolean => (i < r.list.length ? !job.leave?.keys.includes(r.list[i]!.key) : !job.leave?.pegs) && (!job.only || (i < r.list.length ? job.only.keys.includes(r.list[i]!.key) : job.only.pegs));
  const fits: Record<string, MarksFit> = Object.fromEntries(r.list.flatMap((l, i) => { const was = job.paints?.[l.key]; return was ? [[l.key, r.fits[l.key] ?? fitOf(was.of, parts[i]!)]] : []; }));
  return { ...r, loose: parts.length > r.list.length, fits, parts: parts.flatMap((p, i) => { if (!wanted(i)) return []; const own = job.way?.parts?.[r.list[i]?.key ?? ''], pieceAt = job.pieceAt?.[r.list[i]?.key ?? ''], stay = job.stays?.[r.list[i]?.key ?? PEGS], key = r.list[i]?.key ?? '', painted = !p.bare && fits[key] && fits[key] !== 'other' ? job.paints![key]!.marks : null; return [{ ...p, ...(painted && { painted }), ...(stay && { stay }), ...(p.stuck && { key: r.list[i]!.key }), ...(pieceAt && { pieceAt }), ...(job.noSupport && { noSlicer: true as const }), ...(own && { own }) }]; }) };
}
/** What a file says about the thing that stands in place of the prime tower. */
const USEFUL_NAMES: Readonly<Record<UsefulShape, string>> = { cup: 'pencil cup', castle: 'castle', planter: 'plant pot' };
export const keptWords = (keep: UsefulShape, turns: { pieces: number; shaped?: number; purgeMm3: number }): string => (turns.pieces ? `A ${turns.shaped ? USEFUL_NAMES[keep] : 'purge block'} of about ${Math.max(1, Math.round((turns.purgeMm3 / 1000) * splitterDefaults.purge.gramsPerCm3))} g takes the first plastic after every change, in place of the usual tower. Not tried in print yet.` : `The ${USEFUL_NAMES[keep]} does not fit here. The usual tower stays.`);
/** How a job lays the parts on plates and prints them. */
export const orderOf = (job: PrintJob): { touch?: number; byColour?: true; set?: SetAsk; mainNozzle?: true; inTurn?: true; purgeMm3?: number; shape?: PieceShape; noPiece?: true; keepAlone?: true; alone?: true; away?: number; turnsWhereFree?: true } & FigureWay => ({ /* As in the picture of the two files. */ ...(job.only && { turnsWhereFree: true }), ...(job.away && { away: job.away }), ...(job.way?.strategy && { strategy: job.way.strategy }), ...(job.way?.nozzleMm && { nozzleMm: job.way.nozzleMm }), ...(job.way?.bedType && { bedType: job.way.bedType }), ...(job.way?.own && { own: job.way.own }), ...(job.purgeMm3 && { inTurn: true, purgeMm3: job.purgeMm3, ...(job.shape && { shape: job.shape }) }), ...(job.noPiece && { inTurn: true, noPiece: true }), ...(job.keep && { inTurn: true, shape: job.keep, keepAlone: true }), ...(job.alone && { alone: true }), ...(job.byColour && { byColour: true }), ...(job.set && { set: job.set }), ...(job.contact && { touch: job.contact }), ...(job.mainNozzle && { mainNozzle: true }) });

/**
 * Saves all parts as one Bambu Studio project. `filaments`: what to print with, and `to`: which of them each colour of `inksOfModel(most)` gets,
 * counted from 1. `painted`: with the colours on the surface, else every part in the one it has most of. `purgeMm3`: painted parts are printed one
 * after another, each with a purge piece that takes this much after a change. `alone`: each painted part gets a plate. Returns what to know about the file.
 */
export async function saveProject(job: PrintJob): Promise<string | null> {
  const made = await makeProject(job);
  await saveMade(made);
  return made?.text ?? null;
}
/** The parts that saving stopped at to ask how they are held, as long as nothing else was done since. */
export const holdAsked = ({ askHold, now, problem }: Pick<ModelState, 'askHold' | 'now' | 'problem'>): readonly string[] | null => (askHold?.of === now && askHold.text === problem ? askHold.keys : null);
/** The project of `saveProject`, made but not saved: also for looking at its layers. `text`: what to know about it. */
export function makeProject(job: PrintJob): Promise<(Made & { text: string }) | null> { return whileMade(() => makeProjectNow(job)); }
async function makeProjectNow(job: PrintJob): Promise<(Made & { text: string }) | null> {
  const s = get(), me = session;
  if (s.quick) return toast(PREVIEW_ONLY, 'info', 8000), null;
  if (s.busy) return null;
  set({ busy: 'Making the project…', ...(s.rest.length ? {} : { problem: null }) });
  try {
    const r = await partsToPrint(job);
    if (!r) {
      if (me === session) set({ busy: null });
      return null;
    }
    // Never without a word: it is asked beside the button that saves, here and on the Print page.
    const stuck = r.parts.filter((p) => p.stuck && !job.joinOk?.includes(p.key ?? ''));
    if (stuck.length) {
      const text = `The support of ${stuck.map((p) => p.name).join(' and ')} cannot only touch it. Choose on the Print page how it is held.`;
      if (me === session) set({ askHold: { of: s.now, keys: stuck.map((p) => p.key!), text } });
      throw new Error(text);
    }
    const { catalog, printerId, filaments } = job, cut = r.pegs ? toCut(r.list.map((l) => l.key)) : null, f = await figureInWorker({ title: s.name, catalog, printerId, filaments, parts: r.parts, measured: true, ...(cut && { note: cut }), ...orderOf(job) });
    if (me !== session) return null;
    if (!f.ok) throw new Error(f.issues.find((i) => i.severity === 'error')?.message ?? 'The project could not be made.');
    set({ busy: null });
    const facts = figureFacts(get(), { printer: printerById(catalog, printerId)?.name ?? printerId, nozzle: job.way?.nozzleMm ?? splitterDefaults.project.nozzleMm, parts: r.parts, filaments, holds: f.holds ?? [], stands: f.stands ?? [], ours: r.parts.map((p, i) => { const c = f.cradles?.[i]; return !!c?.made || (!!c?.fan && !c.fan.not) || r.list.some((l) => l.name === p.name && !!l.held); }), lids: r.parts.map((_, i) => { const l = f.cradles?.[i]?.lid; return !!l && !l.not && !l.offered; }), noSupport: !!job.noSupport, contact: f.touch && job.contact ? filaments[job.contact - 1]!.name : null, result: f });
    const name = notTheOriginal(safeFileName(job.only ? `${s.name} ${job.only.tag}` : s.name, '.3mf')), model = printerById(catalog, printerId), slots = slotsOf(model).length, many = f.plates.flatMap((l, k) => (l.filter((n) => !needsFlexibleTool(model, catalog, filaments[f.given[n - 1]! - 1]!)).length > slots ? [k + 1] : [])), mixed = f.plates.filter((l) => l.length > 1).length;
    const note = r.pegs ? saveNote(get().joined?.magnets, r.list.map((l) => l.key)) : '', told = (): void => void toast(`Saved ${name}. Open it in Bambu Studio and slice it there.${note}`, 'success');
    return { files: [{ file: name, bytes: f.bytes, type: 'application/octet-stream', pieces: f.pieces, ...(f.needs && { job: { subject: `model ${s.id}`, printer: { id: job.only?.beside ? `${printerId} ${job.only.tag}` : printerId, name: `${printerById(catalog, printerId)?.name ?? printerId}${job.only?.beside ? `, ${job.only.tag}` : ''}` }, name: s.name, about: true, uses: f.needs, facts } }) }], told, text: [
      `${f.plates.length} ${f.plates.length === 1 ? 'plate' : 'plates'} for the ${f.summary.printer.replace(/ \d.*nozzle$/, '')}.`,
      ...(cut ? [cut.split('\n')[0]!] : []),
      mixed && job.byColour ? 'On a plate each color is one object. The lowest is printed first, the tallest last.' : mixed ? `${mixed === f.plates.length ? (mixed === 1 ? 'It changes' : 'All change') : `${mixed} of them ${mixed === 1 ? 'changes' : 'change'}`} filament while printing, which takes more time and filament.` : 'No plate changes filament while printing.',
      ...(job.keep ? [keptWords(job.keep, f.turns)] : f.turns.pieces ? [`${f.turns.plates === 1 ? 'One plate prints its' : `${f.turns.plates} plates print their`} parts one after another, with ${f.turns.pieces === 1 ? 'a purge piece' : `${f.turns.pieces} purge pieces`} of about ${Math.max(1, Math.round((f.turns.purgeMm3 / 1000) * splitterDefaults.purge.gramsPerCm3))} g in all${f.turns.shaped ? '' : ' to throw away'}.`] : []),
      ...(many.length ? [`Plate ${many.join(', ')} ${many.length === 1 ? 'has' : 'have'} more than ${slots} colors, more than ${printerById(catalog, printerId)?.tools ? 'the printer has tools for' : 'one AMS holds'}.`] : []),
      ...(roomWords(r.rooms) ? [roomWords(r.rooms)] : []),
      ...(job.leave?.pegs && r.loose ? ['Its loose pegs are not in the file.'] : []),
    ].join(' ') };
  } catch (e) {
    if (me === session) fail(e);
    return null;
  }
}

/* ------------------------------------------------------------------ Split it for me: plan, look, change, then cut */

/** The words for why a planned part pays. */
/** Not worth it on its own, and nothing else to say about it: these stand under one line of the list. */
export const savesLittle = (i: PlanItemData & Pick<PlanItem, 'drawn' | 'fixed' | 'own'>): boolean => !i.drawn && !i.fixed && !i.own && !i.chosen && !i.limited && !i.band && i.why !== 'same';
/** What was done to it, or why it is left out, in a few words: the whole of it, and what it saves, is in `planWhy`. */
export function planShort(i: PlanItemData & Pick<PlanItem, 'drawn' | 'fixed' | 'own'>): string {
  if (i.own) return 'Made by you';
  if (i.fixed) return 'Changed by you';
  if (i.drawn) return 'Along the line you changed';
  if (i.why === 'same') return 'Same color as the body';
  if (i.limited) return 'Over the most parts';
  if (i.band) return 'Its own color';
  if (!i.chosen) return 'Saves little';
  return i.under ? 'Takes the underside along' : '';
}
export function planWhy(i: PlanItemData & Pick<PlanItem, 'drawn' | 'shellSeam' | 'own'>): string {
  if (i.own) return 'You drew round this and made it a part of its own';
  const bits: string[] = [];
  if (i.supportSavedMm3 >= 50) bits.push(`${(i.supportSavedMm3 / 1000).toFixed(1)} cm³ less support`);
  if (i.changesSaved >= 1) bits.push(`${Math.round(i.changesSaved)} fewer filament changes`);
  if (i.why === 'band') return 'A band of another color round it. As a ring of its own it prints in its one color, and so does what it goes round, which goes through the ring. Its seam lies in the groove between the two';
  if (i.why === 'same') return `Stays on: it has the color of the body, so both print as one piece${bits.length ? ` (cut off it would save ${bits.join(', ')})` : ''}`;
  if (i.stand && i.stand.way[2] < 0 && i.chosen) return `One piece: the claws of this foot come off together, joined by a thin strip under the foot. It goes in from below${bits.length ? ` (${bits.join(', ')})` : ''}`;
  if (i.stand && i.chosen) return `A part of its own: only its front comes off, above a thin shelf of the foot that holds it from below${bits.length ? ` (${bits.join(', ')})` : ''}`;
  if (i.limited) return `Worth it (${bits.join(', ') || 'it prints better on its own'}), but left out: there would be more parts than allowed`;
  if (i.why === 'natural' && i.chosen) return `A part of its own: ${edgeWords(i) ?? flatWords(i) ?? 'it comes off along a joint or a color line'}${bits.length ? ` (${bits.join(', ')})` : ''}${notFlatWords(i)}${i.under ? '. It takes the underside along, which shows only from below' : ''}`;
  if (!i.chosen) return `Not worth it on its own: ${bits.length ? `it would save ${bits.join(', ')}, less than its seam costs` : 'it saves little'}`;
  if (!bits.length) bits.push('it prints better on its own');
  const flat = edgeWords(i) ?? flatWords(i);
  return flat ? `${bits.join(', ')}; ${flat}` : bits.join(', ');
}
/** How a part is cut along its own edge: where the seam lies, and what is behind it. */
function edgeWords(i: PlanItemData & Pick<PlanItem, 'drawn' | 'shellSeam'>): string | null {
  if (i.seam !== 'edge' || !i.edge) return null;
  if (i.drawn) return 'cut along the line you changed, with a flat face behind it for the connector. Cut flat instead if it does not come free there';
  const behind = 'behind the seam the cut runs inward to a flat face for the connector, so support for the joint is only needed where it is hidden';
  if (seamOf(i) === 'rim') return 'cut along its rim, the seam where the rim is widest; behind the seam the cut runs inward to a flat face inside the shell, and the body comes out of the shell. Cut in the groove instead if it does not come free there, or else flat';
  return i.kind === 'limb' ? `cut where it goes into the part of another color, the seam on that edge; ${behind}. Cut flat instead if it does not come free there` : `cut along its rim, the seam in the groove where it meets the body; behind the seam the cut runs inward to a flat face inside the shell, and the body comes out of the shell. Cut flat instead if it does not come free there`;
}
/** How a part that is cut flat prints: standing on its cut face, or lying another way where it has a line to be cut in. Estimates, as all of the plan. */
function flatWords(i: PlanItemData & Pick<PlanItem, 'drawn'>): string | null {
  if (i.drawn && i.seam === 'flat') return 'cut flat along the line you changed';
  if (i.seam !== 'flat' || i.standsMm3 === undefined) return null;
  const needs = i.standsMm3 < splitterDefaults.wayUp.leastMm3 ? 'without support' : `with about ${(i.standsMm3 / 1000).toFixed(1)} cm³ of support${i.touchesMm2 === undefined ? '' : i.touchesMm2 < HARDLY_MM2 ? ' that hardly touches what shows' : `, touching ${cm2(i.touchesMm2)} that shows`}`;
  if (i.shell) return `cut flat by one plane, to print on that face with the dome up, ${needs}${i.shell.unevenMm > 1 ? `. Its edge is not flat (up to ${Math.round(i.shell.unevenMm)} mm off), so the seam lies ${Math.round(i.shell.offMm)} mm from it on average and ${(i.shell.biteMm2 / 100).toFixed(0)} cm² of the body comes off with it` : ''}`;
  // In the line the model has there, when the seam is within a millimetre and a half of it on average.
  const where = i.line && i.line.offMm <= 1.5 ? ' in the line where it joins the body' : i.turned ? ', turned at the joint' : ' at the joint';
  return i.lies ? `cut flat${where}; it prints lying on its own flat side, not on the cut face, ${needs}` : `cut flat${where} so that it prints standing on that face ${needs}`;
}
/** Why a large area of colour is not cut flat. */
const notFlatWords = (i: PlanItemData): string => (i.notFlat ? `. Not cut flat: its edge is up to ${Math.round(i.notFlat.unevenMm)} mm off flat, and one plane would take ${(i.notFlat.biteMm2 / 100).toFixed(0)} cm² of the body with it` : '');
/** Limbs, a shell and the straight cut: cut flat along a plane. */
export const flatCut = (i: Pick<PlanItemData, 'kind' | 'plane'>): boolean => i.kind !== 'colour' || !!i.plane;
/** A shell in the plan: pins that stick out of it hold it on its body (owner, 2026-12-23). */
const isShell = (i: PlanItem): boolean => i.kind === 'colour' && !!i.plane;
/** The connector a part of the plan gets, one of the three or none: the one chosen, or the one that Automatic picks. */
export function planJoin(i: PlanItem, all?: PegChoice['all']): JoinKind {
  const c = i.connector;
  if (c === 'auto') return !flatCut(i) ? (i.suggested === 'seat' ? 'taper' : 'peg') : isShell(i) ? 'pin' : (all ?? 'peg');
  return c === 'plug' || c === 'bars' || c === 'seat' ? 'taper' : c;
}
/** Whether it is known before the cut: a natural part gets a peg the way it comes off where there is room, else a taper or none. */
export const joinKnown = (i: PlanItem): boolean => i.connector !== 'auto' || flatCut(i) || i.suggested === 'seat';
/** A part of the plan for which nobody chose how it is cut or joined. */
const untouched = (i: PlanItem, gaps: FitGaps | undefined): boolean => i.kind === 'colour' && !i.plane && !i.band && !i.hand && !i.edge && !i.bent && !i.stand && !i.end && !i.slant && !i.locked && (i.connector === 'auto' || i.connector === 'taper') && !tunedAlone(i, gaps);
/** Such a plan comes apart along its joints, the flattest first, each with a taper (owner, 2026-12-31: a taper wherever it can be made): by shape and color, with no connector for all and nothing chosen for one part, and few enough parts to weigh every joint. */
export function tapersAll(plan: PlanState, all?: PegChoice['all']): boolean {
  const on = plan.items.filter((i) => i.on);
  return !!(plan.levels || plan.byShape) && !all && !plan.plug && on.length > 1 && on.length < splitterDefaults.naturalJoints.mostThings && on.every((i) => !!i.object && untouched(i, planGaps(plan)));
}
/** The part that gets the pins or the taper of a planned cut: a shell its own, else the body, so that the smaller part lies flat to print. */
export const ownPins = isShell;
/** The cut of a part of the plan has a line that can be changed by dots: a limb or a shell that is in the plan. */
export const lineCan = (i: PlanItem): boolean => i.on && i.kind !== 'plane' && !!i.plane;
/** A part of the plan can be changed by clicks: an area of colour that is in the plan. A flat cut goes where its plane is. */
export const changeable = (i: PlanItem): boolean => i.kind === 'colour' && !i.plane && !i.band && i.on && !!i.object;

/**
 * Plans the split of the model: rough places on the model as opened are made smooth first (one step, undone again if the plan is
 * cancelled), then the parts worth cutting off are found and shown. Nothing is cut: `cutPlan` does that once the plan is right.
 */
export async function planParts(most: number, plate: PlateSize, every = false): Promise<void> {
  if (correcting()) return;
  if (get().busy || get().phase !== 'open' || !get().health?.ready || heightFirst()) return;
  if (get().plan) dropPlan();
  const s = get(), me = session;
  clearTimeout(looking);
  asked++;
  const keys = s.now.parts.map((p) => p.key).filter((k) => !s.hidden.includes(k));
  const key = s.selected && keys.includes(s.selected) ? s.selected : keys.reduce((a, b) => (s.now.parts.find((p) => p.key === a)!.volumeMm3 >= s.now.parts.find((p) => p.key === b)!.volumeMm3 ? a : b), keys[0]!);
  if (!key || refused([key])) return;
  set({ ...IDLE, busy: 'Looking at the model…' });
  let after: Shown | null = null;
  try {
    let smoothed = 0, smoothedMm = 0, stayed = 0;
    // Before: what the check found rough on the model as it was opened is made smooth, keeping its colours.
    // Not when there is something to redo, or steps of the recipe still to make: taking the smoothing back must leave them as they were.
    const first = get().now.parts.length === 1 && !get().future.length && !get().rest.length;
    // They are looked for after the model has opened. A plan asked for sooner waits for them: else the same model came apart in one
    // way or in another, by how soon the button was pressed and how busy the computer was (CX-63).
    if (first && key === '0' && !get().rough) {
      set({ busy: 'Looking for rough places first…' });
      await roughLooked;
      if (me !== session) return;
    }
    // Of a model that was made ready, but not smooth, they are looked for again.
    const again = first && key !== '0' && uncut(s) && s.now.cuts.some((c) => 'ready' in c) && !readyDone(s.now.cuts).includes('smooth');
    const rough = key === '0' ? get().rough : again ? await ask((a) => a.rough(key)) : null;
    if (me !== session) return;
    let part = key;
    if (rough?.triangles.length && first) {
      set({ busy: 'Making rough places smooth first…' });
      const limit = { ...splitterDefaults.even }, even = await ask((a) => a.even(key, limit)), { triangles } = even;
      if (me !== session) return;
      stayed = even.stayed;
      // A place that cannot be made smooth stays as it is: the parts are planned all the same.
      const kept = await ask((a) => a.keptOn(key));
      if (me !== session) return;
      const made = triangles.length > 0 && await make({ part: key, smooth: { ...protectOf(kept), spots: [], triangles, keepColours: true, even: limit } }, 0).then(() => true, (e: unknown) => { if (me !== session || stops(e)) throw e; return false; });
      if (me !== session) return;
      if (made) {
        done(key, true);
        after = get().now;
        smoothed = even.places - even.stayed;
        smoothedMm = smoothMovedMm;
        part = get().now.parts[0]!.key;
      }
    }
    set({ busy: 'Finding the parts that print better on their own…' });
    // "Parts, at most" counts the parts this plan makes, not the parts there are already (CX-35g).
    const allowed = most;
    const { items, straight, levels, ...shown } = await ask((a) => a.plan(part, { widthMm: plate.widthMm, depthMm: plate.depthMm, heightMm: plate.heightMm }, allowed, every));
    if (me !== session) return;
    if (!items.length) {
      if (after && get().now === after) unsmooth();
      set({ busy: null });
      toast(straight ? 'No part would print better on its own, but the model is too big for the printer: Split it straight instead.' : 'No part would print better on its own. Nothing to cut.', 'success', 8000);
      return;
    }
    set({ busy: null, selected: part, planAside: null, plan: { part, most, plate, items: items.map((i) => ({ ...asItem(i), on: i.chosen })), shown, edit: null, straight, smoothed, smoothedMm, stayed, after, ...(every && { every }), ...(levels && { byShape: true as const, levels: { ...levels, off: 0 } }) } });
    planWaits = null;
  } catch (e) {
    if (me !== session) return;
    if (after && get().now === after) unsmooth();
    fail(e);
  }
}

/** The plan kept with the model that is not shown, as its steps could not all be made again or it could not be shown: stored on while the steps are the same. */
let planWaits: { session: number; plan: SavedPlan } | null = null;
const keptPlan = (steps: number): SavedPlan | undefined => (planWaits?.session === session && planWaits.plan.at === steps ? planWaits.plan : undefined);
// Another step made or one taken back: it was for the parts from before.
useModel.subscribe((s, was) => { if (planWaits && remaking !== session && s.now.cuts !== was.now.cuts) planWaits = null; });
/** Shows the plan that was kept with the model, as it was. When it does not fit the model any more, the model is there without it, and that is said. */
async function planBack(saved: SavedPlan): Promise<void> {
  const { at: _, undoes, ...kept } = saved;
  const me = session, there = (): boolean => { const s = get(); return me === session && !s.plan && !s.busy && s.now.parts.some((p) => p.key === kept.part); };
  planWaits = { session: me, plan: saved };
  if (!there()) return;
  planIds = Math.max(planIds, lastId(kept.items));
  try {
    const shown = await ask((a) => a.planShow(kept.part, shownObjects(kept), undefined, linedIn(kept)));
    if (!there()) return;
    // The smoothing made for it goes with it, as before: it is the last step still.
    set({ selected: kept.part, plan: { ...kept, shown, edit: null, after: undoes && 'smooth' in (get().now.cuts.at(-1) ?? {}) ? get().now : null, reopened: true } });
    planWaits = null;
  } catch (e) {
    console.warn('The kept plan could not be shown:', e);
    if (me === session) set({ problem: 'The list of parts kept with this model could not be shown. It stays stored until you cut or plan the parts again.' });
  }
}
/** A change of the plan is kept soon after, not each letter of a name. */
let planKept = 0;
/** Whose plan was changed and is not kept yet: the page may close, or the model make way for another, before the time is over. */
let planLate: number | null = null;
function keepPlan(): void {
  clearTimeout(planKept);
  if (planLate !== session || get().phase !== 'open' || remaking === session) planLate = null;
  else if (!get().busy) { planLate = null; keep(); }
}
flushes.push(keepPlan);
outstanding.push(() => planLate === session && get().phase === 'open' && changed(get(), session, goodOf(session)));
useModel.subscribe((s, was) => {
  const a = s.plan, b = was.plan;
  if (s.phase !== 'open' || !s.id || s.id !== was.id || a === b || a?.cut || b?.cut || (a && b && a.items === b.items && a.gaps === b.gaps && a.plug === b.plug && a.part === b.part)) return;
  clearTimeout(planKept);
  planLate = session;
  const soon = (): void => { planKept = window.setTimeout(() => { keepPlan(); if (planLate !== null) soon(); }, splitterDefaults.planGroup.keepAfterMs); };
  soon();
});

let planIds = 0;
const planId = (): string => `p${++planIds}`;
/** The objects of the plan, blank where a part is not in it. */
/** What a preview is made of, and what a cut takes: the part, the areas, and the parts of the plan that have one, in its order. */
export interface PlanMark { part: string; masks: string[]; order: string[] }
export const shownOf = (plan: Pick<PlanState, 'part' | 'items'>): PlanMark => { const masks = shownObjects(plan); return { part: plan.part, masks, order: plan.items.flatMap((i, k) => (masks[k] ? [i.id] : [])) }; };
export const shownObjects = (plan: Pick<PlanState, 'items'>): string[] => plan.items.map((i) => (i.on ? seamObject(i) : ''));
/** Which of them end at a line drawn by hand. */
const linedIn = (plan: Pick<PlanState, 'items'>): number[] => plan.items.flatMap((i, k) => (i.lined ? [k] : []));
/** Each part with the skin it takes, also when it is not ticked. */
export const plannedParts = (items: readonly PlanItem[]): { object: string; on: boolean }[] => items.map((i) => ({ object: seamObject(i), on: i.on }));
let showing = 0, clicks: Promise<void> = Promise.resolve(), editNo = 0;
/** The plan being drawn, so that what waits for the app to be quiet also waits for it. */
export let planDrawn: Promise<void> = Promise.resolve();
/** Draws the plan, or the part being changed with its clicks. Always from the plan as kept, so that a change never builds on one shown before. */
function showPlan(edit?: { index: number; ops: PlanOp[]; ray?: { from: Vec3; way: Vec3 }; grow?: number }): Promise<void> {
  const job = drawPlan(edit);
  planDrawn = job;
  return job;
}
async function drawPlan(edit?: { index: number; ops: PlanOp[]; ray?: { from: Vec3; way: Vec3 }; grow?: number }): Promise<void> {
  const plan = get().plan, me = session, mine = ++showing;
  if (!plan) return;
  set({ finding: edit ? 'Changing it…' : null, problem: null });
  try {
    const walk = edit || !plan.walk ? -1 : plan.items.findIndex((i) => i.id === plan.walk && i.on && i.object);
    const shown = await ask((a) => (walk >= 0 ? a.planOnly(plan.part, shownObjects(plan), walk, linedIn(plan)) : a.planShow(plan.part, shownObjects(plan), edit, edit ? [] : linedIn(plan))));
    const now = get().plan;
    if (me !== session || mine !== showing || !now || now.part !== plan.part || (edit ? now.edit?.index !== edit.index : !!now.edit)) return;
    const { lit: _, ...rest } = now;
    set({ finding: null, plan: { ...rest, shown, ...(edit && { edit: { index: edit.index, ops: shown.ops ?? edit.ops, steps: shown.steps ?? 0, objects: shown.objects ?? shownObjects(now) } }) } });
  } catch (e) {
    if (me === session && mine === showing) set({ finding: null, problem: words(e) });
  }
}
/** A new row of the plan. */
const asItem = (i: PlanItemData): PlanItem => ({ ...i, on: true, connector: 'auto', given: i.name, id: planId() });
/** With the gap of the fit test that was asked for in this plan, as every row has it. */
const gapped = (i: PlanItem, { gaps }: Pick<PlanState, 'gaps'>): PlanItem => { const s = get(); return gaps ? { ...i, tune: withGap(i.tune, planJoin(i, s.pegs.all), gaps, !!s.plan && plannedSide(i, downOf(s, s.plan.part).down)) } : i; };
const gapOf = (tune: Tune | undefined, kind: JoinKind): number | undefined => (kind === 'taper' ? tune?.taper?.gapMm : tune?.gapMm);
/** Whether its connector has numbers chosen for it alone, and not only the gap that all of the plan got. */
function tunedAlone(i: PlanItem, gaps: FitGaps | undefined): boolean {
  if (!i.tune) return false;
  if (i.ownGap) return true;
  const kind = planJoin(i, get().pegs.all), gapMm = gapOf(i.tune, kind);
  if (Object.keys(withGap(i.tune, kind, undefined, false)).length > 0) return true;
  // Printed lying or standing: which of the two it got goes by how it was laid then.
  return ![false, true].some((lying) => gapMm === (kind === 'none' || kind === 'filament' || kind === 'dowel' || !gaps ? undefined : testedGap(gaps, kind, lying)));
}
/** A part of the plan that a person changed: more or fewer parts, and splitting another one, leave it as it is. */
export const byHand = (i: PlanItem, gaps?: FitGaps): boolean => !!i.mine || !!i.locked || !!i.fixed || !!i.own || !i.on || i.connector !== 'auto' || !!i.drawn || !!i.shellSeam || tunedAlone(i, gaps) || (i.given !== undefined && i.name !== i.given);
const planGaps = ({ gaps, hadGaps }: PlanState): FitGaps | undefined => gaps ?? hadGaps;
const hadParts = (plan: PlanState): HadPart[] => plan.items.map((i) => ({ object: i.object, keep: byHand(i, planGaps(plan)), off: !i.on, ...(i.lined && { lined: true as const }) }));
/** Numbers of parts asked for and not made yet. `move`: one drag of the slider, which is one step to take back; a press of a button or a key has none. */
let wanting: { count: number; move?: object | undefined; first?: FirstOf | undefined }[] = [], levelling: Promise<void> | null = null;
/** The parts made last, and by which move: moved on from there, it is still that step. */
let slid: { items: PlanItem[]; move: object } | null = null;
/** Undo while a number of parts is worked out calls it off. */
let levelsOff = 0;
/** The list to start from in place of the one that is there; `only`: it is taken as it is, no part is joined or divided (`hardParts.ts`). */
export interface PlanFirst { items: PlanItem[]; only: boolean; /** Told of the list that was made from it. */ came?: (items: PlanItem[]) => void }
/** Asked when the turn of a number comes, and once more when the list was changed meanwhile: so what a person changed is always in it. Null: the list as it is. */
export type FirstOf = (plan: PlanState) => PlanFirst | null;
/** The plan with this many parts in all (owner, 2026-12-27), at once. While one is worked out only the last number of a drag waits; each press is made. */
export function setPlanCount(count: number, move?: object, first?: FirstOf): Promise<void> {
  const from = get().plan;
  if (!from?.levels || from.edit || get().busy) return Promise.resolve();
  if (move && wanting.at(-1)?.move === move) wanting.pop();
  wanting.push({ count, move, first });
  set({ plan: { ...from, asked: count } });
  return (levelling ??= (async () => {
    const me = session, turn = levelsOff;
    try {
      for (let next = wanting.shift(); next; next = wanting.shift()) {
        const plan = get().plan;
        if (me !== session || !plan?.levels || plan.edit) return;
        const mine = ++showing, want = next.count, first = next.first?.(plan), start = first?.items ?? plan.items, r = await ask((a) => a.planLevel(plan.part, want, hadParts({ ...plan, items: start }))), now = get().plan;
        if (me !== session || turn !== levelsOff || now?.part !== plan.part || now.edit) return;
        // Something was changed in the list meanwhile: once more, from what is there now.
        if (now.items !== plan.items || now.gaps !== plan.gaps || mine !== showing) { if (!next.move || wanting[0]?.move !== next.move) wanting.unshift(next); continue; }
        const { lit: _, unsplit: __, ...rest } = now;
        // A part that comes out as it was is the same row.
        const items = first?.only ? start : r.items.map(({ had, ...i }): PlanItem => (had === undefined ? start.find((o) => !byHand(o, planGaps(plan)) && o.object === i.object && o.name === i.name && o.suggested === i.suggested) ?? gapped(asItem(i), plan) : start[had]!)), same = items.length === plan.items.length && items.every((i, k) => i === plan.items[k]);
        const goesOn = !!next.move && slid?.move === next.move && slid.items === plan.items;
        set({ problem: null, finding: null, plan: { ...(same ? rest : stepped(rest, items, goesOn ? undefined : plan.items)), items, shown: r.shown, levels: { least: r.levels.least, most: r.levels.most, off: start.filter((i) => !i.on).length } } });
        first?.came?.(items);
        if (first?.only) void showPlan();
        slid = next.move && !same ? { items, move: next.move } : goesOn ? { items, move: next.move! } : null;
      }
    } catch (e) {
      if (me === session) set({ problem: words(e) });
    } finally {
      levelling = null;
      wanting = [];
      const plan = get().plan;
      if (plan?.asked !== undefined) { const { asked: _, ...rest } = plan; set({ plan: rest }); }
    }
  })());
}
/** A name that no other part has, with a number behind it if need be. */
function newName(names: Set<string>, base: string): string {
  let name = base;
  for (let k = 2; names.has(name); k++) name = `${base} ${k}`;
  names.add(name);
  return name;
}
/** What came of splitting one part goes in its place, as one step; no other part changes. `was`: the part that was split, none for the body. */
async function putSplit(plan: PlanState, was: PlanItem | undefined, fresh: PlanItem[]): Promise<void> {
  const items = was ? plan.items.flatMap((i) => (i === was ? fresh : [i])) : [...plan.items, ...fresh], { lit: _, line: _l, ...rest } = get().plan!;
  set({ problem: null, plan: { ...stepped(rest, items, plan.items), chosen: fresh.map((i) => i.id), unsplit: { ...(was && { was: was.id }), before: plan.items, made: fresh.map(({ id, object }): RowSkin => ({ id, object })), now: {}, ...(plan.levels && { levels: plan.levels }) }, ...(plan.walk && !items.some((i) => i.id === plan.walk) && { walk: fresh[0]!.id }) } });
  void showPlan();
  await levelsAgain();
}
/** How few and how many parts there can be now, after the list was changed by hand. */
async function levelsAgain(): Promise<void> {
  const plan = get().plan, me = session;
  if (!plan?.levels) return;
  const off = plan.items.filter((i) => !i.on).length, r = await ask((a) => a.planLevel(plan.part, plan.items.length - off + 1, hadParts(plan))).catch(() => null), now = get().plan;
  if (r && me === session && now?.items === plan.items) set({ plan: { ...now, levels: { least: r.levels.least, most: r.levels.most, off } } });
}
/** The plan as it is once nothing is worked out any more, when parts of it can be chosen and changed. */
async function planFree(): Promise<PlanState | null> {
  await levelling;
  await fixing;
  const plan = get().plan;
  return plan && !plan.edit && plan.asked === undefined && !get().busy ? plan : null;
}
/** One part of the plan split in two along its most natural line; -1: something more off the body. The new parts stay as they are when the number of parts is changed. `known`: what was found for it already. */
export async function splitPlanItem(index: number, known?: readonly PlanItemData[]): Promise<void> {
  const of = get().plan?.items[index]?.id;
  await levelling;
  const plan = get().plan, me = session, at = index < 0 ? -1 : (plan?.items.findIndex((i) => i.id === of) ?? -1), item = plan?.items[at];
  if (!plan?.levels || plan.edit || get().busy || (index >= 0 && (!item?.on || item.locked))) return;
  set({ ...(!known && { busy: 'Looking for the best line…' }), problem: null });
  try {
    const got = known ?? await ask((a) => a.planFurther(plan.part, hadParts(plan), at));
    if (me !== session) return;
    set({ busy: null });
    if (!got) return toast(`No natural line was found in ${index < 0 ? 'the body' : item!.name || 'this part'}. It stays one part.`, 'success', 8000);
    const names = new Set(plan.items.map((i) => (i === item ? '' : i.name)));
    await putSplit(plan, item, got.map((i, k): PlanItem => { const name = newName(names, i.name || `${item?.name || 'Part'} ${k + 1}`); return { ...gapped(asItem({ ...i, name }), plan), mine: true }; }));
  } catch (e) {
    if (me === session) fail(e);
  }
}

/* Parts chosen on the model or in the list, to make them one or to divide one of them (owner, 2026-12-28). The work on the skin is in groupJob.ts. */

/** `BODY`: the body among the chosen parts, as a piece of the quick preview is called too. */
export { BODY };
/** The chosen parts that are still in the plan, by their `id`. */
export const partsChosen = ({ chosen, items }: Pick<PlanState, 'chosen' | 'items'>): string[] => (chosen ?? []).filter((id) => id === BODY || items.some((i) => i.id === id && i.on && i.object));
/** Chooses a part, `more`: beside the others, or lets go of it again; null: none. */
export function choosePlanItem(id: string | null, more = false): void {
  const plan = get().plan;
  if (!plan || plan.edit) return;
  const was = partsChosen(plan), chosen = id === null ? [] : !more && !plan.several ? [id] : was.includes(id) ? was.filter((c) => c !== id) : [...was, id], { chosen: _, ...rest } = plan;
  if (chosen.join() === (plan.chosen ?? []).join()) return;
  // A line that was to go across the part from before does not move on to another one.
  const { line, ...still } = rest;
  set({ problem: null, plan: { ...still, ...(chosen.length > 0 && { chosen }) } });
  if (line) toast('Another part was selected, so no line is drawn any more. Choose Draw a line or Straight cut again for this one.', 'info', 6000);
}
/** Whether each click adds a part, for a screen that is touched. */
export function choosePlanSeveral(on: boolean): void {
  const plan = get().plan;
  if (!plan) return;
  const { several: _, ...rest } = plan;
  set({ plan: { ...rest, ...(on && { several: true as const }) } });
}
/** Whether a click on the model chooses a part of the plan. */
export const choosesParts = (plan: PlanState | null): boolean => !!plan && !plan.edit && !plan.walk && !plan.cut && !plan.line;
/** A click on the model while the plan is there: true when it was for this. `piece`: that of the quick preview that was clicked, which says by itself what it is. */
export function planSpot(id: string | null, from: Vec3, way: Vec3, more: boolean, piece?: string): boolean {
  const plan = get().plan, me = session;
  if (!plan || !choosesParts(plan)) return false;
  if (piece !== undefined) { choosePlanItem(partOfPiece(piece), more); return true; }
  if (id !== plan.part) { if (!more) choosePlanItem(null); return true; }
  void ask((a) => a.planHit(plan.part, shownObjects(plan), from, way)).then((at) => {
    const now = get().plan;
    if (me === session && now?.items === plan.items && at !== null) choosePlanItem(at < 0 ? BODY : plan.items[at]!.id, more);
  }, () => undefined);
  return true;
}
/** Why the chosen parts cannot be grouped or divided, or null. */
function boundFast(of: readonly PlanItem[]): string | null {
  const locked = of.find((i) => i.locked), flat = of.find((i) => i.kind === 'plane');
  return locked ? `“${locked.name || 'A part'}” is locked. Unlock it first, under “Go over the parts”.` : flat ? `“${flat.name || 'A part'}” is a straight cut through the model, so it stays by itself.` : null;
}
/** A part made of others or of a piece of one: what was only true of that one goes. */
function asPiece({ tune: _t, ownGap: _w, lined: _e, locked: _l, group: _g, own: _o, mine: _m, limited: _i, ...item }: PlanItem, name: string, object: string, suggested: PlanItemData['suggested'], plan: PlanState): PlanItem {
  return gapped({ ...asArea(item), id: planId(), name, given: name, connector: 'auto', object, suggested, mine: true, chosen: true, supportSavedMm3: 0, changesSaved: 0, gainMm3: 0 }, plan);
}
const named = (of: readonly PlanItem[]): string => `${of.map((i) => `“${i.name || 'A part'}”`).join(' and ')} ${of.length === 1 ? 'lies' : 'lie'}`;
/** What lies between the chosen parts, in words, while it is offered to go along with them. */
export function betweenChosen(plan: PlanState): { take: string[]; words: string } | null {
  const b = plan.between;
  return b && b.items === plan.items && b.of === partsChosen(plan).join() ? { take: b.take, words: `${named(plan.items.filter((i) => b.take.includes(i.id)))} between them. Take ${b.take.length === 1 ? 'it' : 'them'} too?` } : null;
}
/** The parts stay as they are. */
export function leaveBetween(): void {
  const plan = get().plan;
  if (!plan?.between) return;
  const { between: _, ...rest } = plan;
  set({ plan: rest });
}
/** What is said of a separate rim that a group switched off. */
const ringWords = (rings: readonly PlanItem[]): string => (rings.length ? ` ${rings.map((i) => `“${i.name || 'The rim'}”`).join(' and ')} ${rings.length === 1 ? 'is no part of its own any more and stays' : 'are no parts of their own any more and stay'} on, as ${rings.length === 1 ? 'it goes' : 'they go'} round a part of the group.` : '');
/** The chosen parts become one, with the name and the colour of the largest. With the body among them they are not cut off. */
export async function groupPlanItems(also: readonly string[] = []): Promise<void> {
  const plan = await planFree(), me = session;
  if (!plan) return;
  const ids = [...new Set([...partsChosen(plan), ...also])], its = plan.items.flatMap((i, k) => (ids.includes(i.id) ? [k] : [])), members = its.map((k) => plan.items[k]!), skins = members.map(seamObject);
  if (ids.length < 2) return;
  // A ring round one of them has nothing to go round any more.
  const rings = plan.items.filter((i) => i.on && i.band && !ids.includes(i.id) && skins.includes(i.band.round)), no = boundFast([...members, ...rings]);
  if (no) return void set({ problem: no });
  const { lit: _, chosen: _c, between: _b, ...rest } = plan, off = (i: PlanItem): PlanItem => (rings.includes(i) ? { ...i, on: false } : i);
  if (ids.includes(BODY)) {
    set({ problem: null, plan: stepped(rest, plan.items.map((i) => (members.includes(i) ? { ...i, on: false } : off(i))), plan.items) });
    toast(`${members.length === 1 ? `${members[0]!.name || 'This part'} is` : `${members.length} parts are`} not cut off any more. Tick ${members.length === 1 ? 'it' : 'them'} in the list to cut ${members.length === 1 ? 'it' : 'them'} off again.${ringWords(rings)}`, 'success', 8000);
    void showPlan();
    return levelsAgain();
  }
  set({ finding: 'Making them one…', problem: null });
  try {
    const objects = shownObjects(plan), r = await ask((a) => a.planGroup(plan.part, objects, its)), now = get().plan;
    if (me !== session) return;
    set({ finding: null });
    if (now?.items !== plan.items) return;
    if (r.between.length) {
      const between = r.between.map((k) => plan.items[k]!), held = boundFast(between);
      if (held) return void set({ problem: `${named(between)} between them. ${held}` });
      return void set({ plan: { ...now, between: { of: ids.join(), items: plan.items, take: between.map((i) => i.id) } } });
    }
    if (r.apart.length) { const far = r.apart.map((k) => `“${plan.items[k]!.name || 'A part'}”`); return void set({ problem: `${far.join(' and ')} ${far.length === 1 ? 'does' : 'do'} not touch the others, so they would not come out as one piece. Choose the part between them as well, or leave ${far.length === 1 ? 'it' : 'them'} out.` }); }
    const big = members[r.mm2.indexOf(Math.max(...r.mm2))]!, beside = plan.items.flatMap((i, k) => (ids.includes(i.id) || r.objects[k] === objects[k] ? [] : [{ id: i.id, was: i.object, now: r.objects[k]! }]));
    const one: PlanItem = { ...asPiece(big, big.name, r.objects[r.at]!, r.suggested, plan), group: { was: members, order: plan.items.map((i) => i.id), beside, rings: rings.map((i) => i.id) } };
    const items = plan.items.flatMap((i, k): PlanItem[] => (k === r.at ? [one] : ids.includes(i.id) ? [] : beside.some((b) => b.id === i.id) ? [{ ...i, object: r.objects[k]! }] : [off(i)])), { lit: _l, chosen: _d, between: _n, ...left } = now;
    set({ plan: { ...stepped(left, items, plan.items), chosen: [one.id] } });
    if (rings.length) toast(`Grouped as “${one.name || 'one part'}”.${ringWords(rings)} Ungroup brings ${rings.length === 1 ? 'it' : 'them'} back.`, 'info', 8000);
    void showPlan();
    await levelsAgain();
  } catch (e) {
    if (me === session) fail(e);
  }
}
/** A part that was made of others comes apart into them again, each as it was; what it got since stays with the one beside it. */
export async function ungroupPlanItem(id: string): Promise<void> {
  const plan = await planFree(), me = session, at = plan?.items.findIndex((i) => i.id === id) ?? -1, item = plan?.items[at];
  if (!plan || !item?.group || !item.on) return;
  const no = boundFast([item]), { was, order, beside, rings } = item.group;
  if (no) return void set({ problem: no });
  // Each goes where it was among the parts that are still there: before the first that came after it, else behind the last that came before it.
  const place = new Map(order.map((o, i) => [o, i])), list = plan.items.flatMap((i, k): { k: number; at: number | undefined }[] => (k === at ? [] : [{ k, at: place.get(i.id) }]));
  was.forEach((m, k) => {
    const mine = place.get(m.id)!, next = list.findIndex((l) => l.at !== undefined && l.at > mine), last = list.reduce((b, l, i) => (l.at !== undefined && l.at < mine ? i : b), -1);
    list.splice(next >= 0 ? next : last >= 0 ? last + 1 : Math.min(at, list.length), 0, { k: -1 - k, at: mine });
  });
  set({ finding: 'Taking it apart…', problem: null });
  try {
    const objects = shownObjects(plan), skins = was.map(seamObject), old = (k: number): string | undefined => { const b = beside.find((q) => q.id === plan.items[k]!.id); return b && b.now === plan.items[k]!.object ? b.was : undefined; };
    const texts = list.map(({ k }) => (k < 0 ? skins[-1 - k]! : (objects[k] && old(k)) || objects[k]!)), r = await ask((a) => a.planUngroup(plan.part, objects, at, list.map((l) => l.k), texts)), now = get().plan;
    if (me !== session) return;
    set({ finding: null });
    if (now?.items !== plan.items) return;
    const items = list.map(({ k }, i): PlanItem => {
      const it = k < 0 ? was[-1 - k]! : plan.items[k]!, object = r[i]!;
      if (k < 0) return object === texts[i] ? it : object ? { ...asArea(it), object } : { ...it, on: false };
      const ring = rings.includes(it.id) && !it.on && it.band && was.some((m, q) => seamObject(m) === it.band!.round && r[list.findIndex((l) => l.k === -1 - q)] === it.band!.round);
      return ring ? { ...it, on: true } : object === objects[k] ? it : object === old(k) ? { ...it, object } : object ? { ...asArea(it), object } : { ...it, on: false };
    }), { lit: _, chosen: _c, ...left } = now;
    set({ plan: { ...stepped(left, items, plan.items), chosen: was.map((m) => m.id) } });
    void showPlan();
    await levelsAgain();
  } catch (e) {
    if (me === session) fail(e);
  }
}
/** What the chosen part can be split into, for as long as nothing of the list changes. */
export interface SplitFound { shape: PlanItemData[] | null; colour: ByColour | null }
export async function findSplits(id: string): Promise<SplitFound> {
  const plan = get().plan, at = plan?.items.findIndex((i) => i.id === id) ?? -1;
  if (!plan?.levels || (at < 0 && id !== BODY)) return { shape: null, colour: null };
  const had = hadParts(plan), colour = await ask((a) => a.planByColour(plan.part, had, at));
  return { colour, shape: get().plan?.items === plan.items ? await ask((a) => a.planFurther(plan.part, had, at)) : null };
}
/** One part, or the body, with every colour of it a part of its own. The largest colour stays the part it was. */
export async function splitByColour(id: string, { items: got }: ByColour): Promise<void> {
  const plan = await planFree(), item = plan?.items.find((i) => i.id === id);
  if (!plan || !got.length || (!item && id !== BODY)) return;
  const no = item && boundFast([item]), names = new Set(plan.items.map((i) => i.name));
  if (no) return void set({ problem: no });
  const fresh = (item ? got.slice(0, -1) : got).map((i): PlanItem => {
    const name = newName(names, i.name && !names.has(i.name) ? i.name : `${item?.name || 'Body'}, ${colourWord(i.rgb).toLowerCase()}`);
    return { ...gapped(asItem({ ...i, name }), plan), mine: true };
  });
  await putSplit(plan, item, item ? [...fresh, { ...item, mine: true }] : fresh);
}
/** The next line drawn on the model divides the chosen part: as it was drawn, or straight from its one end to the other. Null: no line any more. */
export function drawPlanLine(line: 'drawn' | 'straight' | null): void {
  const plan = get().plan;
  if (!plan || plan.edit || (line && get().busy)) return;
  const { line: _, ...rest } = plan;
  set({ problem: null, plan: { ...rest, ...(line && { line }) } });
}
/** A line drawn on the model (`divideAlong` for a part that is cut already): only the chosen part is divided there. True when it was for this. */
export function planLine(eye: Vec3, ways: Vec3[]): boolean {
  const drawn = get().plan;
  if (!drawn?.line) return false;
  // It is for the part that was selected when it was drawn.
  const { line } = drawn, [id] = chosenOrWalked(drawn);
  void (async () => {
    const plan = await planFree(), me = session, at = plan?.items.findIndex((i) => i.id === id) ?? -1, item = plan?.items[at];
    if (!plan) return;
    if (!id || (!item && id !== BODY)) { const { line: _, ...rest } = plan; return void set({ problem: 'That part is not in the list any more. Select a part first, then draw the line across it.', plan: rest }); }
    const no = item && boundFast([item]), name = item?.name || 'the body';
    if (no) return void set({ problem: no });
    set({ finding: 'Dividing it…', problem: null });
    try {
      const r = await ask((a) => a.planAcross(plan.part, shownObjects(plan), at, eye, line === 'straight' ? [ways[0]!, ways.at(-1)!] : ways)), now = get().plan;
      if (me !== session) return;
      set({ finding: null });
      if (now?.items !== plan.items) return;
      if (!r) return void set({ problem: `That line does not divide ${item ? `“${name}”` : name}. Draw it right across that part.` });
      const names = new Set(plan.items.map((i) => i.name));
      const from: PlanItem = item ?? { id: '', name: 'Part of the body', kind: 'colour', chosen: true, on: true, connector: 'auto', why: 'support', object: '', rgb: [200, 200, 200], suggested: 'peg', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0 };
      const small: PlanItem = { ...asPiece(from, newName(names, from.name), r[0]!.object, r[0]!.suggested, plan), lined: true };
      await putSplit(now, item, item ? [small, { ...asArea(item), object: r[1]!.object, suggested: r[1]!.suggested, mine: true }] : [small]);
    } catch (e) {
      if (me === session) fail(e);
    }
  })();
  return true;
}
/** The chosen parts, or while going over the parts of a cut plan the one that is looked at. */
export const chosenOrWalked = (plan: PlanState): string[] => (plan.walk ? [plan.walk] : partsChosen(plan));
/** Lights up the chosen parts on the model, the others faint. */
export async function lightChosen(): Promise<void> {
  const plan = get().plan, me = session;
  if (!plan || plan.edit || plan.walk) return;
  const ids = partsChosen(plan), { chosenLit: _, ...rest } = plan;
  if (!ids.length) { if (plan.chosenLit) set({ plan: rest }); return; }
  try {
    const shown = await ask((a) => a.planLit(plan.part, shownObjects(plan), ids.map((id) => plan.items.findIndex((i) => i.id === id)), linedIn(plan))), now = get().plan;
    if (me === session && now && now.items === plan.items && !now.edit && partsChosen(now).join() === ids.join()) set({ plan: { ...now, chosenLit: { of: ids.join(), items: plan.items, shown } } });
  } catch { /* the plan stays as it is shown */ }
}
/** What the view shows of the plan: the row pointed at, else the chosen parts, else all of it. */
export const planSeen = (plan: PlanState): PlanShown => plan.lit ?? (plan.chosenLit && !plan.edit && !plan.walk && plan.chosenLit.items === plan.items && plan.chosenLit.of === partsChosen(plan).join() ? plan.chosenLit.shown : plan.shown);
/** A plan that was opened again with its model: how it can have more or fewer parts, by colour or by shape, is worked out anew. The list stays as it is. */
export async function planLevelsBack(): Promise<void> {
  const plan = get().plan, me = session;
  if (!plan || plan.levels || plan.edit || plan.cut || get().busy) return;
  set({ busy: 'Looking at the parts again…', problem: null });
  try {
    const { levels } = await ask((a) => a.plan(plan.part, { widthMm: plan.plate.widthMm, depthMm: plan.plate.depthMm, heightMm: plan.plate.heightMm }, plan.most, !!plan.every)), now = get().plan;
    if (me !== session) return;
    set({ busy: null });
    if (!levels || !now) return void set({ problem: 'This model has no other numbers of parts.' });
    await ask((a) => a.planKnow(plan.part, now.items.map((i) => i.object)));
    if (me !== session || get().plan !== now) return;
    const { reopened: _, ...rest } = now;
    set({ plan: { ...rest, byShape: true, levels: { ...levels, off: 0 } } });
    await levelsAgain();
  } catch (e) {
    if (me === session) fail(e);
  }
}
/** An area of another colour that would stay on item `on` (-1: the body) comes off as a part of its own all the same: before that one, as it lies on it. */
export async function takeMixed(on: number, pieces: number[], name: string): Promise<void> {
  await levelling;
  const plan = get().plan, me = session, from = plan?.items[on];
  if (!plan?.levels || plan.edit || get().busy) return;
  if (from?.locked) return void set({ problem: `“${from.name || 'This part'}” is locked, and this would change it. Unlock it first.` });
  try {
    const got = await ask((a) => a.planTake(plan.part, pieces, hadParts(plan), on)), now = get().plan;
    if (me !== session || now?.items !== plan.items) return;
    if (!got) return void set({ problem: `Nothing of that color is on ${from ? `“${from.name || 'this part'}”` : 'the body'} any more.` });
    const at = on < 0 ? plan.items.length : on, items = [...plan.items.slice(0, at), { ...gapped(asItem({ ...got, name }), plan), mine: true as const }, ...plan.items.slice(at)];
    const { lit: _, unsplit: __, ...rest } = now;
    set({ problem: null, plan: stepped(rest, items, plan.items) });
    void showPlan();
    await levelsAgain();
  } catch (e) {
    if (me === session) set({ problem: words(e) });
  }
}
/** Whether the last split of one part can be taken back by itself: its parts are still there, with the skin they got. */
export function canUnsplit({ unsplit: u, items }: PlanState): boolean {
  const same = (m: RowSkin | undefined): boolean => !!m && items.some((i) => i.id === m.id && i.object === m.object);
  return !!u && u.made.every(same) && u.before.every((o) => o.id === u.was || items.some((i) => i.id === o.id) || same(u.now[o.id]));
}
/** Takes back the last split of one part, and nothing that was done to the others since. It is a step like any other. */
export function unsplitPlan(): void {
  const plan = get().plan;
  if (!plan?.unsplit || plan.edit || plan.asked !== undefined || get().busy || !canUnsplit(plan)) return;
  const { unsplit: { was, before, made, now, levels }, lit: _, ...rest } = plan, ids = made.map((m) => m.id), locked = plan.items.find((i) => i.locked && ids.includes(i.id));
  if (locked) return void set({ problem: `“${locked.name || 'A part'}” is locked, and this would change it. Unlock it first.` });
  // The list of before, with each part as it is now; one that came out differently beside the split goes back, with what was chosen for it since.
  const by = new Map(plan.items.map((i) => [i.id, i])), back = before.map((o): PlanItem => { const n = o.id === was ? undefined : by.get(o.id) ?? by.get(now[o.id]?.id ?? ''); return !n || n.id === o.id ? n ?? o : { ...asNow([o], [{ ...n, id: o.id }])[0]!, on: n.on }; });
  // What was added since comes off first, as it did.
  const known = new Set([...ids, ...before.map((o) => o.id), ...Object.values(now).map((n) => n.id)]), items = [...plan.items.filter((i) => !known.has(i.id)), ...back];
  set({ problem: null, plan: { ...stepped(rest, items, plan.items), ...(levels && { levels }), ...(plan.walk && ids.includes(plan.walk) && { walk: was ?? items.find((i) => i.on && i.object)?.id }) } });
  void showPlan();
  void levelsAgain();
}
/** Lights up on the model the part of the plan whose row is pointed at, ticked or not; null: none is. A short wait, so that going over the list is free. */
let lighting = 0;
export function lightPlanItem(index: number | null): void {
  clearTimeout(lighting);
  lighting = 0; // an answer still on its way is for a row that is no longer pointed at
  const plan = get().plan;
  if (!plan) return;
  if (index === null) { if (plan.lit) { const { lit: _, litAt: _a, ...rest } = plan; set({ plan: rest }); } return; }
  const item = plan.items[index], me = session;
  if (!item?.object || plan.edit) return;
  lighting = window.setTimeout(async () => {
    const p = get().plan, mine = lighting;
    if (!p || p.edit) return;
    // The row is still pointed at: it lights up once the work at hand is done.
    if (get().busy) return lightPlanItem(index);
    // One that is not ticked comes last, so that the others keep their colours.
    const objects = shownObjects(p);
    // The pieces of the quick preview are there already; while a connector is chosen they are not what is shown.
    if (get().quick && objects[index] && typeof get().joinShown?.of !== 'number') return set({ plan: { ...p, lit: p.shown, litAt: index } });
    const list = objects[index] ? objects : [...objects, item.object];
    try {
      const lit = await ask((a) => a.planLit(p.part, list, objects[index] ? index : list.length - 1, linedIn(p))), now = get().plan;
      if (me === session && mine === lighting && now && now.items === p.items && !now.edit) { const { litAt: _, ...rest } = now; set({ plan: { ...rest, lit } }); }
    } catch { /* the plan stays as it is shown */ }
  }, splitterDefaults.lightAfterMs);
}
/** Changes by clicks wait for the one before, so that each adds to what the last one made. */
function queueEdit(change: (e: NonNullable<PlanState['edit']>) => Parameters<typeof showPlan>[0] | null, mine = editNo): Promise<void> {
  clicks = clicks.then(async () => {
    // A click made while changing one part never goes to the next part changed.
    const e = mine === editNo ? get().plan?.edit : null, next = e && change(e);
    if (next) await showPlan(next);
  });
  return clicks;
}
/** Takes a part in or out of the plan, names it, or chooses its connector or where the seam of a shell lies. */
export function setPlanItem(index: number, change: Partial<Pick<PlanItem, 'on' | 'name' | 'connector' | 'shellSeam' | 'tune' | 'slant'>>, history: 'step' | 'withCut' = 'step'): void {
  const plan = get().plan, item = plan?.items[index];
  // Locked, it stays as it is but for its name.
  if (!plan || !item || plan.edit || (item.locked && Object.keys(change).some((k) => k !== 'name'))) return;
  if (change.shellSeam && !seamOf(item)) throw new Error('The seam of this part has one place only.');
  // A band comes off the part it goes round: it is taken with that part, and goes when that part goes.
  const taken = change.on === true && item.band ? item.band.round : null, without = change.on === false && !item.band ? item.object : null;
  const rims = plan.items.filter((it) => it.locked && ((taken !== null && !it.band && !it.on && it.object === taken) || (without !== null && it.on && it.band?.round === without)));
  if (rims.length) return void set({ problem: `“${rims[0]!.name || 'A part'}” is locked and goes with this part. Unlock it first.` });
  const all = get().pegs.all, { ownGap: had, ...plain } = item, next: PlanItem = { ...plain, ...change, ...(change.name !== undefined && { name: change.name.slice(0, 80) }) };
  const was = planJoin(item, all), kind = planJoin(next, all);
  if (kind !== was && kind !== 'none' && next.tune) next.tune = numbersFor(kind, next.tune);
  const gapMm = gapOf(next.tune, kind), own = gapMm !== undefined && (had || (!!change.tune && gapMm !== gapOf(item.tune, was))) && (!!change.tune || kind === was || !plan.gaps);
  if (own) next.ownGap = true;
  // Another connector gets the gap that was asked for that kind, but not in place of one chosen for this part.
  else if (plan.gaps && (change.connector !== undefined || kind !== was)) next.tune = withGap(next.tune, planJoin(next, all), plan.gaps, plannedSide(next, downOf(get(), plan.part).down));
  const items = plan.items.map((it, i) => (i === index ? next : taken !== null && !it.band && it.object === taken && !it.on ? { ...it, on: true } : without !== null && it.band?.round === without && it.on ? { ...it, on: false } : it));
  // A repeated choice, including an empty tuning panel, must leave Redo alone.
  if (items.every((it, i) => i === index || it === plan.items[i]) && next.name === item.name && next.on === item.on && next.connector === item.connector && next.shellSeam === item.shellSeam && next.slant === item.slant && next.ownGap === item.ownGap && JSON.stringify(next.tune ?? {}) === JSON.stringify(item.tune ?? {})) return;
  set({ plan: history === 'withCut' ? { ...plan, items } : stepped(plan, items, plan.items) });
  if (change.on !== undefined || change.shellSeam) void showPlan();
}
/** Several parts taken in or out of the plan at once, as one step. */
export function tickPlan(items: PlanItem[]): void {
  const plan = get().plan;
  if (!plan || plan.edit || plan.asked !== undefined || get().busy || (items.length === plan.items.length && items.every((i, k) => i === plan.items[k]))) return;
  set({ plan: stepped(plan, items, plan.items) });
  void showPlan();
}
/** The roof belongs to the part receiving the connector. A loose peg has two receivers.
 * Before cutting, use the planned cut direction in the body's print coordinates. */
function sideHole(axis: Vec3 | undefined, down: Vec3 = [0, 0, -1]): boolean {
  if (!axis) return false;
  const dot = axis[0] * down[0] + axis[1] * down[1] + axis[2] * down[2];
  return Math.abs(dot) < splitterDefaults.fitTest.lying.maxVertical * Math.hypot(...axis) * Math.hypot(...down);
}
function tilted(way: Vec3, tune?: Pick<Tune, 'tiltDeg' | 'towardDeg'>): Vec3 {
  return axisOf({ way, tilt: tune?.tiltDeg ? { deg: tune.tiltDeg, toward: tune.towardDeg ?? 0 } : undefined });
}
export function plannedSide(item: PlanItem, down?: Vec3): boolean {
  const way = item.edge?.way ?? item.band?.way ?? item.plane?.normal;
  if (!way) return false;
  // The preview face points out of the part carrying the connector (worker.planFace).
  const normal = item.plane?.normal ?? way;
  const axis = item.tune?.tiltDeg ? tilted(ownPins(item) ? [-normal[0], -normal[1], -normal[2]] : normal, item.tune) : way;
  return sideHole(axis, down);
}
export function lyingJoint(s: ModelState, of: string | number | undefined): boolean {
  if (typeof of === 'number') {
    const item = s.plan?.items[of];
    return !!item && plannedSide(item, downOf(s, s.plan!.part).down);
  }
  const view = s.joinShown;
  if (of && view?.of === of && view.live && view.on && view.near.length === 1) {
    const way = view.on.face.way;
    return sideHole(view.ask.kind === 'none' ? way : tilted(way, view.ask), downOf(s, view.near[0]!).down);
  }
  if (!of || s.joined?.now !== s.now) return false;
  const joint = s.joined.joints.find((j) => jointKey(...j.between) === of), made = joint?.made;
  if (!made) return false;
  const receivers = joint.loose.length ? joint.between : [made.into];
  return receivers.some((key) => sideHole(made.axis ?? made.way, downOf(s, key).down));
}

/** The numbers of a connector with the gap of a test for that kind; without one, with the usual gap. */
function withGap(tune: Tune | undefined, kind: JoinKind, gaps: FitGaps | undefined, lying: boolean): Tune {
  const { gapMm: _, taper, ...rest } = tune ?? {}, { gapMm: __, ...shape } = taper ?? {}, gapMm = kind === 'none' || kind === 'filament' || kind === 'dowel' || !gaps ? undefined : testedGap(gaps, kind, lying), leans = { ...shape, ...(kind === 'taper' && gapMm !== undefined && { gapMm }) };
  return { ...rest, ...(Object.keys(leans).length > 0 && { taper: leans }), ...(kind !== 'taper' && gapMm !== undefined && { gapMm }) };
}
/** All connectors of the plan get the gaps of a fit test, or the usual one again (null). Only when asked for. */
export function setPlanGaps(gaps: FitGaps | null): void {
  const s = get(), { plan } = s;
  if (!plan || plan.edit || s.busy) return;
  const { gaps: _, hadGaps: __, ...rest } = plan, down = downOf(s, plan.part).down, open = ({ ownGap: _o, ...it }: PlanItem): PlanItem => it;
  // The parts that Undo, Undo this split and Ungroup bring back have it too.
  const all = (it: PlanItem): PlanItem => (it.locked ? it : { ...open(it), tune: withGap(it.tune, planJoin(it, s.pegs.all), gaps ?? undefined, plannedSide(it, down)), ...(it.group && { group: { ...it.group, was: it.group.was.map(all) } }) }), { back, forth, unsplit } = rest;
  set({ plan: { ...rest, ...(gaps && { gaps }), items: plan.items.map(all), ...(back && { back: back.map((l) => l.map(all)) }), ...(forth && { forth: forth.map((l) => l.map(all)) }), ...(unsplit && { unsplit: { ...unsplit, before: unsplit.before.map(all) } }) } });
}
// Keep dimensions already chosen, but stop applying or marking a test selected for another setup.
function forgetPlanTest(): void {
  const plan = get().plan;
  if (!plan?.gaps) return;
  const { gaps: _, ...rest } = plan;
  set({ plan: { ...rest, hadGaps: plan.gaps } });
}
useSplitPrinter.subscribe((next, prev) => { if (next.id !== prev.id) forgetPlanTest(); });
useSplitWay.subscribe((next, prev) => { if (next.nozzleMm !== prev.nozzleMm) forgetPlanTest(); });

/** Whether a part of the plan gets a plug behind it, where there is room: an eye or a mouth with the automatic connector. */
export const plugged = (i: PlanItem): boolean => i.on && !flatCut(i) && i.suggested === 'seat' && planJoin(i) === 'taper' && i.connector !== 'plug' && i.connector !== 'bars';
/** How wide and how deep the plugs behind eyes and mouths are, for all of the plan. */
export function setPlanPlug(change: Partial<PlugChoice>): void {
  const plan = get().plan, { shares, deepsMm } = splitterDefaults.inlayPlug;
  if (!plan || plan.edit || get().busy || plan.items.some((i) => i.locked && plugged(i))) return;
  const within = (v: number, [lo, hi]: readonly [number, number]): number => Math.min(hi, Math.max(lo, v)), now = { share: shares[0]!, deepMm: deepsMm[0]!, ...plan.plug, ...change };
  set({ plan: { ...plan, plug: { share: within(now.share, PLUG_SHARE), deepMm: within(now.deepMm, PLUG_DEEP_MM) } } });
}
/** Starts changing a part of the plan: a click adds the thing under it, or takes it away when it is already in. Returns which change it is. */
export function editPlanItem(index: number): number {
  const plan = get().plan, item = plan?.items[index];
  if (!plan || !item || get().busy) throw new Error('The plan cannot be changed now.');
  if (item.locked) throw new Error('This part is locked. Unlock it to change it.');
  if (plan.edit) throw new Error(plan.edit.index === index ? 'This part is being changed already.' : 'Another part of the plan is being changed: keep or cancel that first.');
  if (!changeable(item)) throw new Error(!flatCut(item) ? 'Take this part into the plan first.' : 'This part is cut along a line: change that by its dots, not by clicks.');
  const mine = ++editNo;
  set({ plan: { ...plan, edit: { index, ops: [], steps: 0, objects: shownObjects(plan) } } });
  void queueEdit((e) => ({ index: e.index, ops: [] }));
  return mine;
}
/** `of`: the change the click belongs to; it is dropped when that change is over. */
export function planClick(from: Vec3, way: Vec3, of = editNo): Promise<void> {
  return queueEdit((e) => ({ index: e.index, ops: e.ops, ray: { from, way } }), of);
}
/** The thing clicked last, one size larger or smaller. */
export function planGrow(by: number): Promise<void> {
  return queueEdit((e) => (e.ops.length ? { index: e.index, ops: e.ops, grow: by } : null));
}
/** Takes back the last click. */
export function planUndoClick(): Promise<void> {
  return queueEdit((e) => (e.ops.length ? { index: e.index, ops: e.ops.slice(0, -1) } : null));
}
/** Waits for the clicks still being worked out. */
export const planSettled = (): Promise<void> => clicks;
export async function keepPlanEdit(of = editNo): Promise<void> {
  await clicks;
  const plan = get().plan;
  if (!plan?.edit || of !== editNo) return;
  const { index, objects } = plan.edit;
  editNo++;
  set({ plan: objects[index] && objects[index] !== plan.items[index]!.object ? { ...stepped(plan, plan.items.map((it, i) => (i === index ? { ...it, object: objects[index]!, end: undefined } : it)), plan.items), edit: null } : { ...plan, edit: null } });
  void showPlan();
}
export function cancelPlanEdit(of = editNo): void {
  const plan = get().plan;
  if (!plan?.edit || of !== editNo) return;
  showing++;
  editNo++;
  set({ finding: null, plan: { ...plan, edit: null } });
  void showPlan();
}
/* Go over the parts: corrections before anything is cut, each there at once and undoable. The work on the skin is in packages/mesh/src/planFix.ts. */

/** A part whose area was changed by hand is cut along its own edge, whatever it was planned as. */
function asArea({ plane: _p, seam: _s, edge: _e, widest: _w, stand: _t, end: _n, band: _b, standsMm3: _m, touchesMm2: _o, turned: _u, line: _l, lies: _i, shell: _h, notFlat: _f, drawn: _d, shellSeam: _c, ...rest }: PlanItem): PlanItem {
  return { ...rest, kind: 'colour', fixed: true };
}
let fixing: Promise<unknown> = Promise.resolve();
/** Waits for the corrections given so far. */
export const planFixed = (): Promise<unknown> => fixing;
/** What is no part of a correction, a name, a lock or a connector, stays as it is now. */
const asNow = (items: PlanItem[], now: readonly PlanItem[]): PlanItem[] => {
  const by = new Map(now.map((i) => [i.id, i]));
  return items.map((i) => {
    const n = by.get(i.id);
    if (!n || (n.name === i.name && n.locked === i.locked && n.connector === i.connector && n.tune === i.tune && n.shellSeam === i.shellSeam)) return i;
    const { locked: _, tune: _t, ownGap: _o, shellSeam: _s, ...rest } = i;
    return { ...rest, name: n.name, connector: n.connector, ...(n.locked && { locked: true }), ...(n.tune && { tune: n.tune }), ...(n.ownGap && { ownGap: true as const }), ...(n.shellSeam && { shellSeam: n.shellSeam }) };
  });
};
/** The same skin for the same parts, whatever they are called. */
const sameSkin = (a: readonly PlanItem[], b: readonly PlanItem[]): boolean => a === b || (a.length === b.length && a.every((i, k) => { const o = b[k]!; return i.id === o.id && i.on === o.on && i.object === o.object && i.plane === o.plane && i.edge === o.edge && !!i.locked === !!o.locked; }));
/** Corrections being worked out, and how many times they were called off (Undo meanwhile takes back what is not there yet). */
let pending = 0, calledOff = 0;
/**
 * A correction to the plan. `from`: the parts it starts from, for a slider that is still being moved, or another size of the last click; it then
 * takes the place of the last step. Null when it was not made: `problem` says why.
 */
export function fixPlan(fix: PlanFix, from?: PlanItem[], still: () => boolean = () => true): Promise<(PlanFixed & { items: PlanItem[] }) | null> {
  const me = session, turn = calledOff;
  pending++;
  const fixed = async (): Promise<(PlanFixed & { items: PlanItem[] }) | null> => {
    const plan = get().plan;
    if (me !== session || turn !== calledOff || !plan || plan.edit || get().busy || !still()) return null;
    const items = asNow(from ?? plan.items, plan.items), objects = shownObjects({ items }), locked = items.flatMap((i, k) => (i.locked && i.on ? [k] : []));
    try {
      const r = await ask((a) => a.planFix(plan.part, objects, fix, locked)), now = get().plan;
      if (me !== session || turn !== calledOff || !now || now.part !== plan.part || now.edit) return null;
      // The plan was changed meanwhile, a part locked: worked out again on what it is now.
      if (!sameSkin(now.items, plan.items)) return from ? null : await fixed();
      const list = items.slice(), was = objects.slice();
      if (r.at !== undefined) {
        was.splice(r.at, 0, '');
        list.splice(r.at, 0, { id: planId(), name: 'New part', kind: 'colour', chosen: true, on: true, connector: 'auto', why: 'support', object: '', rgb: [200, 200, 200], suggested: 'peg', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, own: true });
      }
      const next = asNow(list.map((it, i): PlanItem => {
        const object = r.objects[i]!;
        // A ring goes with the line of the part it lies round: with another one it is not cut.
        if (it.band && r.objects.some((o, k) => o !== was[k] && list[k]!.object === it.band!.round)) {
          if (it.locked && it.on) throw new Error(`“${it.name || 'Its rim'}” is locked and goes with this part. Unlock it first.`);
          return { ...it, on: false };
        }
        return object === was[i] ? it : object ? { ...asArea(it), object, suggested: r.suggested[i] ?? it.suggested } : { ...it, on: false };
      }), now.items);
      if (next.every((it, i) => it === items[i]) && next.length === items.length && !from) { await showPlan(); return { ...r, items: next }; }
      // A slider that goes on takes the place of its own last step.
      set({ problem: null, plan: stepped(now, next, from && now.back?.at(-1) === from ? undefined : from ?? now.items) });
      await showPlan();
      return { ...r, items: next };
    } catch (e) {
      if (me === session && turn === calledOff) set({ problem: words(e), finding: null });
      return null;
    }
  }, job = fixing.then(fixed).finally(() => { pending--; });
  fixing = job;
  return job;
}
/** The plan with other parts, and the step back to `was`; without one, the last step back stays the last. */
function stepped(plan: PlanState, items: PlanItem[], was?: PlanItem[]): PlanState {
  const { forth: _, ...rest } = plan;
  return { ...rest, items, ...(was && { back: [...(plan.back ?? []), was].slice(-splitterDefaults.planFix.undoMost) }) };
}
/** One correction back, or forth again; false when there is none. */
export function stepPlan(to: 'back' | 'forth'): boolean {
  const plan = get().plan, list = plan?.[to];
  // While it is being cut the plan stays as it is.
  if (!plan || plan.edit || get().splitting) return false;
  // Not there yet: Undo calls it off, and what was put right before stays.
  if (pending) {
    if (to === 'back') { calledOff++; set({ plan: { ...plan, items: plan.items.slice() }, finding: null, problem: null }); }
    return true;
  }
  if (plan.asked !== undefined) { if (to === 'back') { levelsOff++; wanting = []; void showPlan(); } return true; }
  if (!list?.length) return false;
  // Names, connectors and locks now have their own steps. Restore the whole row, including linked bands.
  const other = to === 'back' ? 'forth' : 'back', items = list.at(-1)!;
  // Locked since: it stays as it is, also when a step back would change it.
  const stays = plan.items.find((i) => { const n = i.locked && i.on && items.find((o) => o.id === i.id); return i.locked && i.on && (!n || !n.on || seamObject(n) !== seamObject(i) || n.plane !== i.plane || n.edge !== i.edge); });
  if (stays) { set({ problem: `“${stays.name || 'A part'}” is locked, and this would change it. Unlock it first.` }); return true; }
  set({ problem: null, plan: { ...plan, items, [to]: list.slice(0, -1), [other]: [...(plan[other] ?? []), plan.items], ...(plan.walk && !items.some((i) => i.id === plan.walk && i.on) && { walk: items.find((i) => i.on && i.object)?.id }) } });
  void showPlan();
  // Parts made one or divided change how few and how many there can be.
  void levelsAgain();
  return true;
}
/** Looks at one part of the plan, the others faint; null: at all of them again. */
export function walkPlan(id: string | null): void {
  const plan = get().plan;
  if (!plan || plan.edit || plan.walk === (id ?? undefined)) return;
  const { walk: _, lit: _l, ...rest } = plan;
  set({ problem: null, plan: { ...rest, ...(id && { walk: id }) } });
  void showPlan();
}
export function lockPlanItem(id: string, on: boolean): void {
  const plan = get().plan;
  const item = plan?.items.find((i) => i.id === id);
  if (!plan || plan.edit || !item || !!item.locked === on) return;
  const { locked: _, ...rest } = item;
  set({ plan: stepped(plan, plan.items.map((i) => i !== item ? i : on ? { ...rest, locked: true } : rest), plan.items) });
}
/** Plans the parts again, but for those that are locked: they stay exactly as they are, with their names and connectors. */
export async function planAgain(): Promise<void> {
  if (correcting()) return;
  const old = get().plan, me = session;
  if (!old || old.edit || get().busy) return;
  await fixing;
  const kept = (get().plan ?? old).items.filter((i) => i.locked && i.on);
  await planParts(old.most, old.plate, old.every);
  if (me === session && get().plan && (old.gaps || old.plug)) set({ plan: { ...get().plan!, ...(old.gaps && { gaps: old.gaps }), ...(old.plug && { plug: old.plug }), items: get().plan!.items.map((i) => gapped(i, old)) } });
  const plan = get().plan;
  if (me !== session || !plan) return void (me === session && kept.length && set({ problem: 'No other part was found, so nothing was planned.' }));
  if (!kept.length) return;
  try {
    const { order, objects } = await ask((a) => a.planMerge(plan.part, kept.map(seamObject), shownObjects(plan))), now = get().plan;
    if (me !== session || !now) return;
    const items = order.map((o, i): PlanItem => {
      if (o >= 0) return kept[o]!;
      const it = now.items[-1 - o]!, object = objects[i]!;
      return !it.on || !it.object || object === seamObject(it) ? it : object ? { ...asArea(it), object } : { ...it, on: false };
    });
    set({ plan: { ...now, items } });
    await showPlan();
  } catch (e) {
    if (me === session) set({ problem: words(e) });
  }
}

/** Drops the plan. What was made smooth for it is taken back too, if nothing else has changed since. */
export const dropPlan = (): void => {
  const plan = get().plan;
  if (get().busy || !plan) return;
  // The plan of parts that are cut already: they come back as they were.
  if (plan.cut) { const cut = putBack(); if (cut?.hand) return; if (cut) { const { draft: _, ...rest } = cut; cutsOf.set(get().now.parts, rest); return; } }
  showing++;
  set({ plan: null, problem: null, finding: null });
  // With a cut that Redo can make again, the smoothing stays: that cut was made on it.
  if (plan.after && get().now === plan.after && !get().future.length) unsmooth();
};
/** Takes back the smoothing made for a plan, leaving nothing to redo: there was nothing before it either. After a choice made since, that is the last step, and both stay. */
function unsmooth(): void {
  const last = get().past.at(-1);
  if (last?.partChoice || last?.protection !== undefined || last?.lay || last?.choices || last?.paint || last?.tidy || last?.locks) return;
  takeBack();
  set({ future: [] });
  keep();
}

/**
 * Cutting a plan is one operation: until it is through nothing of it is stored and nothing of the steps before is given
 * up, not even what could be redone. The parts from before wait in the model's worker, as a cut can give the names of undone parts to others.
 */
let operation: { session: number; kept: Aside; warnings: WeakMap<CutStep, string> } | null = null;
/** From the first cut of a plan until all of it is through, or everything is back as it was. */
export const cuttingPlan = (): boolean => operation?.session === session || recutting === session;
/** Whether a cut still holds the model from before it, for tests. */
export const holdsBeforeCut = (): boolean => !!operation;
async function beginOperation(s: ModelState): Promise<void> {
  operation = { session, warnings: new WeakMap(), kept: Object.fromEntries(ASIDE.map((k) => [k, s[k]])) as Aside };
  // Closed before its file was written, that is what it was.
  lastGood = goodNow();
  await ask((a) => a.holdParts());
}
/** Where the step began that a plan is cut in: how many steps and cuts there were before it. */
let begun: { session: number; past: number; cuts: number } | null = null;
/** What was cut since `begun` becomes one step: one Undo, one Redo, and no half of a plan is ever stored. `was`: what else was chosen before it. */
function asOne(was: Pick<ModelState, 'pegs' | 'tidyColours'>): void {
  const { past, pegs, tidyColours: tidy } = get(), from = past[begun!.past];
  if (!from) return;
  const start = from.of ?? from;
  set({
    future: [],
    past: [...past.slice(0, begun!.past), { ...start, of: start, ...(pegs !== was.pegs && { pegs: { there: was.pegs, here: pegs } }), ...(tidy !== was.tidyColours && { colours: { there: was.tidyColours, here: tidy } }) }],
  });
}
const waysOf = (list: readonly Shown[]): PartThen[] => list.flatMap((q) => [...(q.then ?? []), ...q.parts.map(({ key, way, clean }) => ({ key, way, ...(clean && { clean }) }))]);
/** Every part there was so far, also on the way within a step: how the parts of now go together is read from it. */
export const partsThen = (s: Pick<ModelState, 'now' | 'past'>): PartThen[] => waysOf([...s.past, s.now]);
/** The way each of these parts, and what it was cut from, came off; also where a whole plan is one step. */
export const cutWaysOf = (s: Pick<ModelState, 'now' | 'past'>, keys: readonly string[]): Record<string, Vec3> => cutWays([{ parts: partsThen(s) }], keys);
/** Everything as it was before, with `plan`; what was made on the way is let go. */
function dropOperation(plan: PlanState | null): void {
  const { kept } = operation!, n = get();
  operation = lastGood = null;
  asked++;
  set({ ...IDLE, ...kept, apart: n.apart, byPart: n.byPart, busy: null, splitting: null, cutSoFar: null, plan });
  ask((a) => a.letParts(true)).catch(() => undefined);
}
/** It is through: from here on the parts are the model, and are stored. */
function endOperation(): void {
  operation = lastGood = null;
  ask((a) => a.letParts(false)).catch(() => undefined);
  keep();
}

/**
 * Cuts the parts of the plan, one after the other, each filled and with its connector; then smooths rough places along the new seams. Only
 * the part that was planned and what is cut from it is touched. Where the list has a slider for the number of parts, all that it shows is cut: "Parts, at
 * most" was for planning, and what was cut off before does not count. Busy all the time, so nothing else changes the model in between.
 */
export async function cutPlan(request?: number | { atMost: number }, quiet = false, /** The parts of the plan in the order of their colours, when some of them are cut already. */ colours?: string[], /** Goes on with a cut that was not finished: these parts of its plan. */ onto?: { cut: PlanCut; ids: readonly string[] }): Promise<PlanCut | null> {
  if (correcting()) return null;
  // The number of parts was changed a moment ago: what is cut is the list that belongs to it.
  while (levelling) await levelling;
  const s = get(), me = session, plan = onto ? onto.cut.plan : s.plan;
  if (!plan || plan.edit || s.busy) return null;
  // The assistant promises a count of physical pieces, including loose ones.
  const strict = typeof request === 'object', most = strict ? request.atMost : request;
  const items = plan.items.filter((i) => i.on && (!onto || onto.ids.includes(i.id))), before = new Set((onto?.cut.before ?? s.now).parts.map((p) => p.key)), allowed = plan.levels || plan.byShape ? Math.max(plan.most, plan.items.filter((i) => i.on).length + before.size) : plan.most, limit = onto ? most ?? allowed : Math.min(most ?? allowed, allowed), hidden = new Set(s.hidden.filter((k) => before.has(k)));
  if (!items.length && !onto) return null;
  cutting = me;
  // Cut again, it is a step of `recutPlan`, which puts back what was there before and stores the end of it.
  const mine = recutting !== me;
  set({ ...IDLE, busy: 'Cutting…', splitting: 'on', cutSoFar: { ready: Object.fromEntries((onto?.cut.steps ?? []).map((q) => [q.id, q.pieces])), of: (onto?.cut.steps.length ?? 0) + items.length, shown: onto ? null : shownOf(plan) } });
  const gapMm = s.pegs.gapMm, made: string[] = (onto?.cut.steps ?? []).flatMap((q) => q.pieces), open = new Map<string, OpenPart>(), skipped: string[] = [], stayed: Stayed[] = [], torn: string[] = [], over: string[] = [], flatInstead: string[] = [], grooveInstead: string[] = [], noTaper: string[] = [];
  let pegged = false, smoothed = 0, uneven = 0;
  seamsNow = undefined;
  const all = s.pegs.all;
  /** The connector of a flat cut, chosen or picked, for the joints of the part that came off. An ordinary peg nobody asked for needs nothing said. */
  const hold = (item: PlanItem, piece: string, was: ReadonlySet<string>): void => {
    const kind = planJoin(item, all);
    if (kind !== 'none') pegged = true;
    const chosen = item.connector !== 'auto' || kind === 'pin';
    // A peg that nothing but its gap was asked for stays the automatic one.
    if (chosen || Object.keys(item.tune ?? {}).length) holdWith(piece, was, chosen || kind !== 'peg' ? choiceFor(kind, ownPins(item) ? piece : undefined, item.tune) : { ...item.tune });
  };
  const goesOn = (): boolean => me === session && get().splitting === 'on';
  // The planned part and what comes of it, and not what is already cut off from it.
  const ours = (k: string): boolean => (k === plan.part || k.startsWith(`${plan.part}.`)) && !hidden.has(k);
  const body = (): string[] => get().now.parts.map((p) => p.key).filter((k) => ours(k) && !made.some((m) => k === m || k.startsWith(`${m}.`)));
  /** Pieces of a planned part that lies in several places, past its first: one part of the plan, however many pieces it comes off in. */
  const morePieces = new Set<string>();
  /** How many parts there are, by what the plan counts: small pieces that came loose beside a cut keep no planned part from being cut. */
  const counted = (): number => {
    if (strict) return get().now.parts.length;
    const n = get(), loose = n.now.parts.filter((p) => ours(p.key) && !before.has(p.key) && !n.names[p.key]).length, more = [...morePieces].filter((k) => n.now.parts.some((p) => p.key === k || p.key.startsWith(`${k}.`))).length;
    return n.now.parts.length - Math.max(0, loose - 1) - more; // one of the loose ones is the body
  };
  /** After a cut: too many parts, and it is taken back. */
  let cuts = 0;
  /** What a try was refused for while the model was the same: asked once more the answer is the same, and on a large part each one takes minutes. */
  const refused = new Map<string, Error>();
  const tooMany = (item: PlanItem): boolean => {
    // A cut that shatters the figure is taken back all the same.
    if (counted() <= limit && get().now.parts.length <= 2 * limit) {
      cuts++;
      return false;
    }
    // Taken back for good: it cannot be redone, and nothing else can, as the worker has the parts of this cut under the keys a redo would use.
    takeBack();
    set({ future: [] });
    over.push(item.name || 'a part');
    leave(item, 'limit');
    return true;
  };
  // One that has to wait goes behind the others, before the cut through what is left; and once more when something else came off since.
  // One that has something in front of it waits as long as another could still go with what hangs on it: that one may be what is in front.
  // One on which something large hangs, a face between the hair and the body, is cut as before only once each of the others was tried as well:
  // with the hair off, the face comes straight off too.
  const log: PlanCutStep[] = [...(onto?.cut.steps ?? [])], had = log.length, logged = (next: PlanCutStep): void => { const k = log.findIndex((q, i) => i >= had && !!q.id && q.id === next.id), was = log[k], step = was ? { ...next, at: was.left.length ? was.at : next.at, pieces: [...was.pieces, ...next.pieces], left: [...was.left, ...next.left] } : next; if (was) log[k] = step; else log.push(step); set((n) => ({ cutSoFar: n.cutSoFar && { ...n.cutSoFar, ready: { ...n.cutSoFar.ready, [step.id]: step.pieces } } })); }, queue = items.slice(), waited = new Map<PlanItem, number>(), hangs = new Set<PlanItem>(), alone = new Map<PlanItem, number>(), stuck = new Map<PlanItem, number>();
  /** The pieces of a thing that came off before, and the name of the next one: one that lies in several places, two shoes, can come off in as many cuts. */
  const offOf = (item: PlanItem): string[] => log.find((q, i) => i >= had && !!q.id && q.id === item.id)?.pieces ?? [];
  const nameNext = (item: PlanItem, key: string, name = item.name): void => { const n = offOf(item).length; if (name) nameFromCut(key, n ? `${name}, piece ${n + 1}` : name); if (n) morePieces.add(key); };
  const later = (item: PlanItem, n: number): void => {
    const end = queue.findIndex((i, k) => k > n && i.kind === 'plane');
    queue.splice(end < 0 ? queue.length : end, 0, item);
  };
  /** The cut of this part went through: Stop waits until it has its name and its connector, so that nothing that is finished is lost. */
  let through = false;
  /** After every wait: the model may be another one by now, and Stop may have been pressed. */
  const gone = (): boolean => {
    if (me !== session) return true;
    if (!goesOn() && !(mine && through)) throw new StopNow();
    return false;
  };
  const cutNow = async (step: CutStep, of: number): Promise<Awaited<ReturnType<typeof make>>> => {
    const other = await make(step, of);
    if (!other) through = true;
    return other;
  };
  /** How much the seam of a cut strays from its line, how far times how long, mm2, by the stretch that the check after the cut tells (`cutCheck.runMm`); 0 when it tells none, null when it was not measured. */
  const strayed = (was: ReadonlySet<string>): number | null => {
    const check = get().now.parts.find((p) => !was.has(p.key) && p.cutCheck)?.cutCheck;
    return check ? (check.off && check.off.lengthMm >= splitterDefaults.cutCheck.runMm ? check.off.mm * check.off.lengthMm : 0) : null;
  };
  /** A cut through a groove whose seam strayed from it: along the other lines the plan has for it, and the one kept that strays least, never one that was not measured. What still does is told by the check. `told`: what was done to the seams before that cut, as only the one kept counts. */
  const alongOthers = async (at: string, line: NonNullable<PlanItemData['edge']>, was: ReadonlySet<string>, told: Seams | undefined): Promise<void> => {
    const undo = (): void => { takeBack(); set({ future: [] }); seamsNow = told; };
    let best = strayed(was), kept = line, now = line;
    for (const loop of best ? line.others ?? [] : []) {
      undo();
      now = { ...line, loop };
      try {
        await cutNow(loopStep(at, now), 0);
        if (gone()) return;
        const mm = strayed(was);
        if (mm !== null && best !== null && mm < best) { best = mm; kept = now; }
        if (mm === 0) return;
      } catch (e) {
        if (gone() || stops(e)) throw e;
        await cutNow(loopStep(at, kept), 0);
        now = kept;
      }
      if (gone()) return;
    }
    if (now === kept) return;
    undo();
    await cutNow(loopStep(at, kept), 0);
  };
  /** What a straight cut made whose seam was dragged. Its edge is as clean as that of any straight cut, and each side made smooth by itself would no longer lie against the other. */
  const level = new Set<string>();
  /** A straight cut whose seam was dragged: straight still, with its flat back, but near the moved stretch. False when it cannot be made so. */
  const bentCut = async (item: PlanItem, at: string): Promise<boolean> => {
    const { plane, line, at: places } = item.bent!;
    if (!item.dragged || !line) return false;
    try {
      const spots = places === undefined ? await ask((a) => a.limbPlace(at, plane)).then((p) => (p ? [p.at] : undefined)) : places;
      const was = new Set(get().now.parts.map((p) => p.key));
      if (gone() || spots === undefined || (await cutNow({ part: at, plane, at: spots, bend: { line } }, 0))) return false;
      for (const p of get().now.parts) if (!was.has(p.key)) level.add(p.key);
      return true;
    } catch (e) {
      if (stops(e)) throw e;
      return false;
    }
  };
  /**
   * First what comes apart along one clean line each, with a taper and a flat face behind it, the flattest line first (owner, 2026-12-31): a head at the
   * collar before its face comes off its hair. Only what nobody chose anything else for. What is refused, and small things, go on as before.
   */
  const byJoints = async (): Promise<void> => {
    if (onto || !tapersAll(plan, all)) return;
    const things = [...queue];
    let whole: JointThings | null = null;
    const asked = things.map((i) => i.object), keys = get().now.parts.map((p) => p.key).filter(ours), first = await ask((a) => a.locate(asked[0]!, keys));
    const parts = first ? [first] : [], stuck: number[][] = [], tested = testedGap(planGaps(plan) ?? {}, 'taper', false);
    // Every piece here is a part of the plan or the body, named or not yet; a further place of one is known as such only once it is free. So at the limit the other pieces go first.
    const many = (): number => counted() + Math.max(0, get().now.parts.filter((p) => ours(p.key) && !before.has(p.key) && !get().names[p.key]).length - 1), waited = new Set<string>(), held: { key: string; here: number[] }[] = [];
    let full = false;
    while (parts.length && !gone()) {
      const key = parts.pop()!, { joints, on, things: told } = await ask((a) => a.joints(key, asked, whole)).catch((e: unknown) => { if (gone() || stops(e)) throw e; return { joints: [] as NaturalJoint[], on: [] as number[], things: whole ?? { small: [], mm2: [] } }; }), here = on.filter((i) => !told.small.includes(i));
      if (gone()) return;
      whole ??= told;
      // Cut free: what is left here is one thing. The body keeps no name.
      if (here.length < 2) {
        const item = things[here[0] ?? -1];
        if (item && key !== first) {
          nameNext(item, key);
          made.push(key);
          if (!offOf(item).length) queue.splice(queue.indexOf(item), 1);
          logged({ id: item.id, at: key, pieces: [key], left: [] });
        }
        continue;
      }
      // A further place of a thing that is off already is no further part.
      const can = strict ? (counted() < limit ? joints : []) : many() < limit ? joints : joints.filter((j) => j.members.length === 1 && !!things[j.members[0]!] && offOf(things[j.members[0]!]!).length > 0);
      if (joints.length && !can.length) {
        if (parts.length && !waited.has(key)) parts.unshift(key); else { full = true; held.push({ key, here }); stuck.push(here); }
        waited.add(key);
        continue;
      }
      let apart = false;
      for (const joint of can) {
        set({ busy: `Cutting along joint ${get().now.parts.length - s.now.parts.length + 1}…` });
        const was = new Set(get().now.parts.map((p) => p.key)), told = seamsNow, shape = { ...taperShape(), ...(tested !== undefined && { gapMm: tested }) };
        const { mostOffMm, goodOffMm, close } = splitterDefaults.naturalJoints;
        const undo = (): void => { takeBack(); set({ future: [] }); seamsNow = told; };
        /** How far its seam leaves the line, mm; null: refused. */
        const tried = async (at: { line: Vec3[]; way: Vec3 }, side: 'part' | 'body', sizes = taperSizes()): Promise<number | null> => {
          try {
            if (await cutNow({ part: key, taper: { line: at.line, way: at.way, shape, sizes, on: side } }, 0)) return null;
            if (strict && counted() > limit) { undo(); return null; }
            const check = get().now.parts.find((p) => !was.has(p.key) && p.cutCheck)?.cutCheck;
            // One whose seam could not be measured is none to prefer.
            const off = check ? check.off?.mm ?? 0 : mostOffMm;
            if (off > mostOffMm) { undo(); return null; }
            return off;
          } catch (e) { if (gone() || stops(e)) throw e; return null; }
        };
        // First the raised side on the upper part, which then stands on its flat face while the hollow below looks up.
        const sides: ['part' | 'body', 'part' | 'body'] = Math.abs(joint.way[2]) > 0.5 && !joint.above ? ['body', 'part'] : ['part', 'body'];
        /** Along this line, with the raised side where the seam keeps to it better. Then closer to the line, where it is not on it yet. */
        const along = async (at: { line: Vec3[]; way: Vec3 }): Promise<boolean> => {
          const one = await tried(at, sides[0]);
          if (gone()) return false;
          let [best, side, there] = [one, sides[0], one !== null];
          if (one === null || one > goodOffMm) {
            if (one !== null) undo();
            const two = await tried(at, sides[1]);
            if (gone()) return false;
            if (two !== null && (one === null || two < one)) [best, side, there] = [two, sides[1], true];
            else { if (two !== null) undo(); there = false; }
          }
          if (best === null) return false;
          if (best > close.offMm) {
            if (there) undo();
            const closer = await tried(at, side, jointSizes());
            if (gone()) return false;
            if (closer !== null && closer <= best) return true;
            if (closer !== null) undo();
            there = false;
          }
          return there || (await tried(at, side)) !== null;
        };
        // Where something hangs over the line, a cuff over a wrist: along where that is seen to end, and what lies under it stays.
        const cutIt = (await along(joint)) || (!!joint.clear && (await along(joint.clear)));
        if (gone()) return;
        if (!cutIt) { through = false; continue; }
        done(key, true);
        cuts++;
        parts.push(...get().now.parts.map((p) => p.key).filter((k) => !was.has(k) && k.startsWith(`${key}.`)));
        isSafe();
        through = false;
        apart = true;
        break;
      }
      if (!apart) stuck.push(here);
    }
    // No more parts are allowed: what is still in one piece is called after the largest thing on it, unless it is the body.
    for (const { key, here } of held) {
      const item = here.includes(things.length) ? undefined : things[here.reduce((a, b) => ((whole?.mm2[b] ?? 0) > (whole?.mm2[a] ?? 0) ? b : a))];
      if (!item) continue;
      nameNext(item, key);
      made.push(key);
      if (!offOf(item).length) queue.splice(queue.indexOf(item), 1);
      logged({ id: item.id, at: key, pieces: [key], left: [] });
    }
    // Of a thing in several places one came free and another did not: that one goes the usual way, like all that is left.
    for (const i of stuck.flat()) { const item = things[i]; if (item && offOf(item).length) queue.push(item); }
    if (!full) for (const i of new Set(queue)) if (!whole?.small.includes(things.indexOf(i))) noTaper.push(i.name || 'a part');
  };
  /** The model as it was after the last part that is finished. */
  let safe: { state: Aside; log: number } | null = null, current: PlanItem | null = null;
  const isSafe = (): void => { if (mine) safe = { state: asideNow(), log: log.length }; };
  const leave = (item: PlanItem, why: OpenPart['why'], text?: string): void => void open.set(item.id, { id: item.id, name: item.name || 'A part', why, ...(text && { text }) });
  /** Stopped, or something broke: the model is again as it was after the last part that was finished, and it is noted what is left. False when nothing was. */
  const backToSafe = (e: unknown): boolean => {
    if (!mine || !safe || safe.log <= had) return false;
    log.length = safe.log;
    set({ ...IDLE, ...safe.state, future: [] });
    if (!(e instanceof StopNow) && current) leave(current, 'failed', words(e));
    for (const i of items) if (!open.has(i.id) && !log.some((q) => q.id === i.id)) leave(i, 'stopped');
    made.splice(0, made.length, ...log.flatMap((q) => q.pieces));
    return true;
  };
  /** Names, numbers and colours, and all of it one step. `why`: it did not come to its end. */
  const finish = (why: unknown): PlanCut => {
    // What is left of the planned part, the largest piece without a name, is the body.
    const left = get().now.parts.filter((p) => ours(p.key) && !before.has(p.key) && !get().names[p.key]);
    if (made.length && left.length && !items[0]?.hand) nameFromCut(left.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a)).key, 'Body');
    // A large piece that no part of the plan is, and that nothing holds any more, is never just handed over: it has a name, and is told.
    // After a cut by hand its two parts are no such pieces, whether they had a name or not.
    const byHand = items[0]?.hand, ofMade = (p: ModelPart): boolean => made.some((k) => under(p.key, k)), mostOf = (l: ModelPart[]): ModelPart | null => l.reduce<ModelPart | null>((a, b) => (a && a.volumeMm3 >= b.volumeMm3 ? a : b), null), fresh = get().now.parts.filter((p) => ours(p.key) && !before.has(p.key));
    const rest = mostOf(fresh.filter((p) => !ofMade(p))), two = byHand ? [rest?.key, mostOf(fresh.filter(ofMade))?.key] : [];
    const strays = made.length ? fresh.filter((p) => !two.includes(p.key) && !get().names[p.key] && p.volumeMm3 >= splitterDefaults.strayPiece.leastMm3).map((p) => p.key) : [], known = Object.values(get().names).filter((n) => n.startsWith('Loose piece')).length;
    strays.forEach((k, i) => nameFromCut(k, i + known ? `Loose piece ${i + known + 1}` : 'Loose piece'));
    if ((pegged && !get().pegs.on) || get().pegs.older || placesIn(get().now.parts.filter((p) => !before.has(p.key))).length) pegsSince(s.now, false);
    // Each keeps the colour and the place it had in the plan and its preview; what is left comes first.
    const order = colours ?? onto?.cut.order ?? coloured(items), tints = planTints(order), stepFor = (k: string): string | null => log.reduce<{ id: string; of: string } | null>((best, q) => q.pieces.reduce((b, of) => ((k === of || k.startsWith(`${of}.`)) && of.length > (b?.of.length ?? 0) ? { id: q.id, of } : b), best), null)?.id ?? null;
    const placed = new Map(get().now.parts.filter((p) => ours(p.key) && !before.has(p.key)).map((p) => [p.key, stepFor(p.key)])), at = (k: string): number => { const id = placed.get(k); return id ? order.indexOf(id) + 1 || order.length + 1 : 0; };
    const numbers = [...placed.keys()].map((k) => get().now.parts.find((p) => p.key === k)!.number).sort((a, b) => a - b), numbered = new Map([...placed.keys()].sort((a, b) => at(a) - at(b)).map((k, i) => [k, numbers[i]!]));
    const looks = (p: ModelPart): ModelPart => { if (byHand) { const like = p.key === two[1] ? byHand.looks[0] : p.key === two[0] ? byHand.looks[1] : null; return like ? { ...p, ...like } : p; } if (!placed.has(p.key)) return p; const id = placed.get(p.key), tint = id ? tints.get(id) : BODY_TINT; return { ...p, number: numbered.get(p.key)!, ...(tint && { tint: rgbOf(tint) }) }; };
    if (mine) {
      const warnings = new Set(get().now.cuts.map((step) => operation!.warnings.get(step)).filter(Boolean));
      if (warnings.size) toast([...warnings].join(' '), 'warning', 8000);
    }
    // The switch for the colours stays as it is. Cut again, the split of before goes from the steps, and what it knew of the way there is kept.
    set((n) => ({ now: { ...withLooks({ ...n.now, parts: n.now.parts.map(looks) }, n.now.parts), then: [...(n.now.then ?? []), ...waysOf(n.past.slice(begun!.past + (mine ? 1 : 0)))] }, ...(n.quick?.apart && { quick: { ...n.quick, apart: undefined } }), busy: null, splitting: null, plan: null, cutSoFar: null, lay: laidFlat(n.lay) }));
    if (mine) { asOne(operation!.kept); endOperation(); }
    const still = plan.items.flatMap((i) => open.get(i.id) ?? onto?.cut.open?.filter((o) => o.id === i.id && !onto.ids.includes(o.id)) ?? []);
    // Gone on with after Stop, the model from before is that of the first part that was cut, not the one that was half cut.
    // What was chosen in the plan is part of this one step: taken back, the plan is there with all of it, and the next step is the one before the plan.
    const { back: _b, forth: _f, ...planCut } = plan, cut: PlanCut = { plan: { ...planCut, walk: undefined }, before: onto?.cut.before ?? s.now, steps: log, stopped: !!why, order, ...(onto?.cut.again && { again: true as const }), ...(still.length > 0 && { open: still }), ...(!!why && { rough: true as const }) };
    cutsOf.set(get().now.parts, cut);
    set((n) => ({ cutPlans: n.cutPlans + 1 }));
    const parts = get().now.parts.length, cutOff = parts - s.now.parts.length;
    const big = get().now.parts.filter((p) => tooLarge(sizeOf(p), plan.plate));
    if (why) {
      // A fault that ends the model's worker is said in full: what is kept opens again.
      const left = cut.open?.length ?? 0, stay = `${log.length} of ${log.length + left} parts are cut and stay.`;
      if (why instanceof StopNow) toast(`Stopped. ${stay} ${left ? 'The others can be cut later' : 'The seams can be made smooth later'}, or Undo takes all of it back.`, 'info', 10000);
      else {
        fail(why);
        set((n) => ({ problem: `${n.problem ?? words(why)} ${stay}` }));
      }
    } else if (!quiet || skipped.length || over.length || stayed.length || strays.length || torn.length) toast(`${onto ? `The cut is finished: ${parts} parts` : `Cut into ${parts} parts`}.${smoothed ? ` ${smoothed} rough ${smoothed === 1 ? 'place' : 'places'} along the seams made smooth.` : ''}${uneven ? ` ${uneven} rough ${uneven === 1 ? 'place' : 'places'} along the seams stayed as ${uneven === 1 ? 'it was' : 'they were'}, to keep the shape.` : ''}${seamWords(seamsNow) && ` ${seamWords(seamsNow)}`}${noTaper.length ? ` No even taper could be made for ${noTaper.join(', ')}: cut the usual way.` : ''}${grooveInstead.length ? ` Cut in the groove, as it does not come free on its widest line: ${grooveInstead.join(', ')}.` : ''}${flatInstead.length ? ` Cut flat, as ${flatInstead.length === 1 ? 'it does' : 'they do'} not come free along ${flatInstead.length === 1 ? 'its' : 'their'} own edge: ${flatInstead.join(', ')}.` : ''}${skipped.length ? ` Could not cut ${skipped.join(', ')}: ${skipped.length === 1 ? 'it stays' : 'they stay'} on.` : ''}${stayedWords(stayed)}${strays.length ? ` ${strays.length === 1 ? 'A large piece that was not planned came loose: it is named “Loose piece”.' : `${strays.length} large pieces that were not planned came loose: they are named “Loose piece”.`} Glue it to the part beside it, or undo and choose fewer parts.` : ''}${torn.length ? ` Look at the seam of ${torn.join(', ')}: a patch there ended on the wrong part.` : ''}${over.length ? ` Not cut, as there would be more parts than allowed: ${over.join(', ')}.` : ''}${big.length ? ' Some part is still too big for the printer: Cut straight to fit the printer next.' : ''}`, skipped.length || over.length || torn.length || big.length || strays.length ? 'warning' : 'success', 10000);
    if (!why || why instanceof StopNow) checkAfterPlan(cutOff);
    return cut;
  };
  try {
    if (mine) {
      // What was made smooth for the plan is part of the same step, unless something else was chosen since.
      const last = s.past.at(-1), smoothed = !!plan.after && plan.after === s.now && !!last && !last.partChoice && last.protection === undefined && !last.lay && !last.choices && !last.paint && !last.tidy && !last.locks;
      begun = { session: me, past: s.past.length - (smoothed ? 1 : 0), cuts: (smoothed ? last : s.now).cuts.length };
      await beginOperation(s);
    }
    if (gone()) return null;
    await byJoints();
    if (gone()) return null;
    for (const [n, item] of queue.entries()) {
      const name = item.name || 'a part';
      through = false;
      current = item;
      isSafe();
      if (gone()) return null;
      if (counted() >= limit) {
        over.push(name);
        leave(item, 'limit');
        continue;
      }
      set({ busy: `Cutting off ${name} (${n + 1} of ${queue.length})…` });
      try {
        if (item.kind === 'plane') {
          // Last: what is left of the planned part, cut through where the plan put the cut.
          const at = get().now.parts.filter((p) => body().includes(p.key)).sort((a, b) => b.volumeMm3 - a.volumeMm3)[0]?.key;
          const was = new Set(get().now.parts.map((p) => p.key));
          if (!at || (await cutNow({ part: at, plane: item.plane!, at: null }, 0))) throw new Error('The cut does not go through as planned.');
          if (gone()) return null;
          done(at, true);
          if (tooMany(item)) continue;
          const [piece] = get().now.parts.filter((p) => !was.has(p.key)).sort((a, b) => a.volumeMm3 - b.volumeMm3);
          if (piece) hold(item, piece.key, was);
          logged(stepOf(item, at, was, piece ? [piece.key] : []));
          continue;
        }
        if (item.hand) {
          const { step: { made: _m, looks: _l, withLast: _w, ...like }, mids, names } = item.hand, at = get().now.parts.filter((p) => body().includes(p.key)).sort((a, b) => b.volumeMm3 - a.volumeMm3)[0]!.key, was = new Set(get().now.parts.map((p) => p.key));
          if ('object' in like) await cutNow({ ...like, part: at, object: item.object }, 0);
          else if ('outline' in like) await cutNow({ ...like, part: at, outline: { ...like.outline, line: item.edge!.loop } }, 0);
          else if ('taper' in like) try { await cutNow({ ...like, part: at, taper: { ...like.taper, line: item.edge!.loop } }, 0); } catch (e) {
            if (gone()) return null;
            if (stops(e)) throw e;
            await cutNow(smoothStep(at, item.edge!), 0);
          }
          else if (item.bent && await bentCut(item, at)) { /* Straight still, but near the moved stretch. */ }
          else if (gone()) return null;
          else if (item.edge) try { await cutNow(loopStep(at, item.edge), 0); } catch (e) {
            if (gone()) return null;
            if (stops(e)) throw e;
            await cutNow(smoothStep(at, item.edge), 0);
          }
          else {
            const place = await ask((a) => a.limbPlace(at, item.plane!));
            if (gone()) return null;
            if (!place || (await cutNow({ part: at, plane: item.plane!, at: [place.at] }, place.of))) throw new Error('The cut goes through other places than before.');
          }
          if (gone()) return null;
          done(at, true);
          if (tooMany(item)) continue;
          const fresh = get().now.parts.filter((p) => !was.has(p.key)), off = (p: ModelPart, k: 0 | 1): number => Math.hypot(...midOf(p).map((v, i) => v - mids[k][i]!));
          const piece = fresh.reduce((a, b) => (off(b, 0) - off(b, 1) < off(a, 0) - off(a, 1) ? b : a)), rest = fresh.filter((p) => p !== piece).reduce<ModelPart | null>((a, b) => (a && a.volumeMm3 >= b.volumeMm3 ? a : b), null);
          if (names[0]) nameFromCut(piece.key, names[0]);
          if (names[1] && rest) nameFromCut(rest.key, names[1]);
          made.push(piece.key);
          logged(stepOf(item, at, was, [piece.key]));
          continue;
        }
        // Anywhere on the planned part or what came of it: an ear on a head cut off before, the yellow under a tail.
        const among = get().now.parts.map((p) => p.key).filter((k) => ours(k) && !offOf(item).some((p) => under(k, p))), found = await ask((a) => a.locate(item.object, among));
        if (gone()) return null;
        if (!found) throw new Error('It is no longer there.');
        let at = found;
        if (item.band) {
          // Off the part it goes round, once that has come off itself: the cut goes through all that lies behind the line.
          const round = items.find((i) => !i.band && i.object === item.band!.round), named = get().names[at];
          if (round && queue.includes(round, n + 1)) {
            later(item, n);
            continue;
          }
          if (!made.some((m) => at === m || at.startsWith(`${m}.`))) throw new Error('What it goes round was not cut off.');
          const was = new Set(get().now.parts.map((p) => p.key));
          await cutNow({ part: at, band: { points: item.band.loop, way: item.band.way } }, 0);
          if (gone()) return null;
          done(at, true);
          if (tooMany(item)) continue;
          const fresh = get().now.parts.map((p) => p.key).filter((k) => !was.has(k)), ring = await ask((a) => a.locate(item.object, fresh));
          if (gone()) return null;
          const middle = fresh.find((k) => k !== ring);
          if (ring) {
            nameFromCut(ring, item.name || 'Rim');
            made.push(ring);
          }
          // What it went round keeps its name, its pins (they follow a part that is cut again) and its way on the plate. The ring gets
          // no pegs or pins: it lies on the lip of what goes through it, held between that and what that is seated on.
          if (middle && named) nameFromCut(middle, named);
          logged(stepOf(item, at, was, ring ? [ring] : []));
          if (ring) holdJoints(Object.fromEntries(get().now.parts.map((p) => p.key).filter((k) => k !== ring).map((k) => [jointKey(ring, k), { mode: 'off' as const }])));
          continue;
        }
        if (item.plane) {
          const was = new Set(get().now.parts.map((p) => p.key));
          // A limb where it goes into another colour, or a shell along its rim: along that edge, with a flat floor behind it.
          let along = item.bent ? await bentCut(item, at) : false, usedGroove = false;
          if (gone()) return null;
          // A line that was drawn or dragged stays where it was put.
          for (const line of along ? [] : seamLines(item).flatMap((l) => (item.dragged || item.drawn ? [{ ...l, others: undefined }] : withOthers(l)))) {
            try {
              const told = seamsNow;
              await cutNow(loopStep(at, line), 0);
              if (gone()) return null;
              if (line.rim && line.others) await alongOthers(at, line, was, told);
              if (gone()) return null;
              along = true;
              usedGroove = seamOf(item) === 'rim' && line.loop !== item.widest!.loop;
              break;
            } catch (e) {
              if (gone()) return null;
              if (stops(e)) throw e;
              if (item.dragged) { await cutNow(smoothStep(at, line), 0); if (gone()) return null; along = true; break; }
            }
          }
          if (!along) {
            // A limb or a shell: flat along its plane, through that place only, so that its edge is clean and it stands on that face to print. Pegs join it again.
            const plane = item.edge ? item.edge.flat : item.plane, place = await ask((a) => a.limbPlace(at, plane));
            if (gone()) return null;
            if (!place || (await cutNow({ part: at, plane, at: [place.at] }, place.of))) throw new Error('The cut goes through other places than planned.');
            if (gone()) return null;
          }
          done(at, true);
          if (tooMany(item)) continue;
          if (item.edge && !along) flatInstead.push(name);
          if (usedGroove) grooveInstead.push(name);
          // The new part with most of the limb in it is the limb.
          const fresh = get().now.parts.map((p) => p.key).filter((k) => !was.has(k)), limb = await ask((a) => a.locate(item.object, fresh));
          if (gone()) return null;
          if (limb) nameNext(item, limb);
          logged(stepOf(item, at, was, limb ? [limb] : []));
          if (limb) {
            made.push(limb);
            hold(item, limb, was);
          }
          continue;
        }
        // Come loose already by a cut beside it: there is nothing left to cut.
        // So it is with the last part on a piece that came loose: a scrap that no part of the plan is would be left, held by the parts round it. It stays on.
        const largest = get().now.parts.filter((p) => ours(p.key) && !get().names[p.key]).reduce<ModelPart | undefined>((a, b) => (a && a.volumeMm3 >= b.volumeMm3 ? a : b), undefined);
        const loose = !get().names[at] && !!largest && largest.key !== at, others = loose ? queue.slice(n + 1).filter((i) => i.kind !== 'plane') : [];
        let only = loose;
        for (const o of others) if (only && (await ask((a) => a.locate(o.object, [at])))) only = false;
        if (gone()) return null;
        if (get().now.parts.length > 1 && (await ask((a) => a.isAll(item.object, at, only)))) {
          // Not where only a small thing that lies on it has come off, as a bare arm in its sleeve: then most of its skin is elsewhere.
          const home = await ask((a) => a.home(item.object, among));
          if (gone()) return null;
          if (!home || home === at) {
            nameNext(item, at);
            made.push(at);
            logged({ id: item.id, at, pieces: [at], left: [] });
            continue;
          }
          at = home;
        }
        // Filled and connected as chosen; when that cannot be made, without a connector, then as it is cut.
        const was = new Set(get().now.parts.map((p) => p.key)), kind = item.connector === 'pin' || item.connector === 'filament' || item.connector === 'dowel' ? 'none' : item.connector === 'taper' ? 'plug' : item.connector;
        const tries = planTries(at, item.object, kind, (planJoin(item, all) === 'taper' ? item.tune?.taper?.gapMm : item.tune?.gapMm) ?? gapMm, plan.plug, item.stand, item.end, !!item.slant && plugged(item) && !plan.plug);
        let last: unknown = null, cut = false, waits = false, stays: Stayed['why'] | null = null;
        const hung = hangs.delete(item), behind = queue.slice(n + 1), again = hung && waited.get(item) === cuts;
        if (again && alone.get(item) === cuts && behind.some((i) => hangs.has(i) && alone.get(i) !== cuts)) {
          hangs.add(item);
          later(item, n);
          continue;
        }
        const canWait = (): boolean => stuck.get(item) !== cuts && behind.some((i) => i.kind !== 'plane' && stuck.get(i) !== cuts);
        for (const [t, step] of tries.entries()) {
          const apart = canWait();
          let tried = '';
          try {
            mayWait = behind.some((i) => i.kind !== 'plane') && (waited.get(item) !== cuts || (!hung && behind.some((i) => hangs.has(i))) || (again && alone.get(item) !== cuts && 'along')) || (item.why === 'colours' && item.connector === 'auto' && 'last');
            if (mayWait === 'along') alone.set(item, cuts);
            forColour = !!item.area && item.connector === 'auto';
            planned = item.connector === 'auto' && (apart ? 'apart' : true);
            tried = JSON.stringify([item.id, t, mayWait, cuts, at, get().now.parts.map((p) => p.key)]);
            // Refused only as it would be locked in while others can still come off: asked once more when none can.
            const same = refused.get(tried) ?? (apart ? refused.get(`${tried} apart`) : undefined);
            if (same) {
              mayWait = forColour = planned = false;
              throw same;
            }
            await cutNow(step, 0).finally(() => { mayWait = forColour = planned = false; });
            if (gone()) return null;
            done(at, true);
            cut = true;
            stays = null;
            break;
          } catch (e) {
            if (gone()) return null;
            if (stops(e)) throw e;
            last = e;
            if (e instanceof Error && [STAYS, ROUND, THIN, BARE].some((why) => e.message.includes(why))) refused.set(apart && !item.area && e.message.includes(ROUND) ? `${tried} apart` : tried, e);
            if (e instanceof Error && e.message.includes(STAYS)) {
              stays = 'tiny';
              break;
            }
            // Made with another connector or none it may be a good part after all.
            const poor = e instanceof Error ? (e.message.includes(ROUND) ? 'round' : e.message.includes(THIN) ? 'thin' : e.message.includes(BARE) ? 'bare' : null) : null;
            if (poor) stays = poor;
            if (e instanceof Error && (e.message.includes(WAITS) || e.message.includes(HELD))) {
              waits = true;
              if (e.message.includes(WAITS)) hangs.add(item);
              break;
            }
          }
        }
        if (waits) {
          waited.set(item, cuts);
          later(item, n);
          continue;
        }
        if (stays) {
          // Only once all the others were cut or are as stuck: what comes off after it may be what frees it.
          if (canWait()) {
            stuck.set(item, cuts);
            later(item, n);
          } else { stayed.push({ name, why: stays }); leave(item, stays === 'tiny' ? 'tiny' : 'failed', stays === 'tiny' ? undefined : stayedWords([{ name, why: stays }]).trim()); }
          continue;
        }
        if (!cut) throw last ?? new Error('It could not be cut.');
        if (tooMany(item)) continue;
        nameNext(item, `${at}.1`);
        // Pins need a flat face: where there is none, the joint says so.
        if (item.connector === 'pin' || item.connector === 'filament' || item.connector === 'dowel' || item.connector === 'none') hold(item, `${at}.1`, was);
        // Everything chosen that came off, not only the first piece: what stays is the largest piece of the rest.
        const fresh = get().now.parts.filter((p) => p.key.startsWith(`${at}.`)), rest = fresh.filter((p) => p.key !== `${at}.1`).reduce<ModelPart | undefined>((a, b) => (a && a.volumeMm3 >= b.volumeMm3 ? a : b), undefined);
        // A part cut off before, such as a tail whose underside comes off now, keeps its name.
        const named = get().names[at];
        if (named && rest && !get().names[rest.key]) nameFromCut(rest.key, named);
        // A part whose area lies in several places comes off in as many pieces: all of them were planned, and each says what it belongs to.
        if (item.name) askedFor.filter((k) => k !== `${at}.1` && k !== rest?.key && fresh.some((p) => p.key === k)).forEach((k, i) => { nameFromCut(k, `${item.name}, piece ${i + 2}`); morePieces.add(k); });
        const off = fresh.filter((p) => p !== rest).map((p) => p.key);
        made.push(...off);
        if (fresh.some((p) => p.clean?.torn)) torn.push(name);
        logged(stepOf(item, at, was, off));
        // What the cut itself gave nothing to hold it by gets a peg once all are cut, as one cut flat does (owner, 2026-12-25).
        // One with a flat face stays plain, but where a peg was chosen for it: then it is a loose one.
        const cutOff = item.connector === 'auto' || item.connector === 'peg' ? fresh.filter((p) => p !== rest && p.clean) : [], bare = cutOff.filter((p) => !p.clean!.connectors.length);
        if (item.connector === 'peg') for (const p of bare.filter(liesFlat)) holdWith(p.key, was, { mode: 'on', count: 1, ...(item.tune?.gapMm !== undefined && { gapMm: item.tune.gapMm }) });
        if (bare.some((p) => item.connector === 'peg' || !liesFlat(p)) || cutOff.some((p) => p.clean!.connectors.some((c) => c.places))) pegged = true;
      } catch (e) {
        if (gone()) return null;
        if (stops(e)) throw e;
        skipped.push(name);
        leave(item, 'failed', words(e));
      }
    }
    through = false;
    current = null;
    isSafe();
    // After: rough places along the new seams are made smooth, keeping colours. Only on the planned part and what was cut from it.
    // Only the parts the cuts made, and only when something was cut.
    for (const key of cuts || onto ? get().now.parts.map((p) => p.key).filter((k) => ours(k) && !before.has(k) && !level.has(k)) : []) {
      const limit = { ...splitterDefaults.even }, r = await ask((a) => a.even(key, limit, true)), { triangles } = r;
      if (gone()) return null;
      uneven += r.stayed;
      if (!triangles.length) continue;
      set({ busy: 'Making the seams smooth…' });
      try {
        const kept = await ask((a) => a.keptOn(key));
        if (gone()) return null;
        await make({ part: key, smooth: { ...protectOf(kept), spots: [], triangles, keepColours: true, even: limit } }, 0);
        if (gone()) return null;
        done(key, true);
        smoothed += r.places - r.stayed;
        isSafe();
      } catch (e) {
        if (gone()) return null;
        if (stops(e)) throw e;
      }
    }
    // The last look at Stop: nothing waits from here on. It came too late where all of it stays anyway.
    if (mine ? me !== session : gone()) return null;
    return finish(null);
  } catch (e) {
    if (me !== session) return null;
    if (backToSafe(e)) return finish(e);
    // Before the first part was finished: all is as it was. Cut again, `recutPlan` does that.
    if (mine && operation) dropOperation(onto ? null : plan);
    if (!(e instanceof StopNow)) fail(e);
    else if (!mine) return { plan, before: s.now, steps: [], stopped: true };
    else toast(onto ? 'Stopped. Nothing more was cut.' : 'Stopped. The plan is as it was, and nothing is cut.', 'info');
    return null;
  } finally {
    if (cutting === me) cutting = -1;
    if (me === session) {
      if (get().splitting || get().cutSoFar) set({ splitting: null, cutSoFar: null });
      if (get().busy) set({ busy: null });
      placeSoon();
      layLater();
    }
  }
}

/** What a plan was cut into: for each part of it that was cut, the part it was cut from (`at`), what came off and what was left. A part that was loose already, after a cut beside it, is its own piece: `pieces` is `at` itself. */
export interface PlanCutStep { id: string; at: string; pieces: string[]; left: string[] }
/** A part of a plan that is not cut: the cut was stopped before it, it could not be made (`text` says why), it is tiny and held in from all around, or there would be too many parts. */
export interface OpenPart { id: string; name: string; why: 'stopped' | 'failed' | 'tiny' | 'limit'; text?: string }
/** `again`: some of it was cut again, so that a part between two cuts may lack what an older cut took. */
export interface PlanCut { plan: PlanState; before: Shown; steps: PlanCutStep[]; stopped: boolean; /** What of the plan is still to do. */ open?: OpenPart[]; /** The seams were not made smooth yet. */ rough?: true; again?: true; /** Read from the steps of the file for one seam (`handPlan`): it is no plan to go over. */ hand?: true; /** The order its colours go by: what is cut again goes on with it, so that no two parts get one colour. */ order?: string[]; /** The plan as it was put right, when it could not be cut again like that: it is there when the parts are gone over again. `called`: what its parts were called then. */ draft?: PlanState; called?: Record<string, string | undefined> }
/** By the parts there were once it was cut, not by their names, which another model has too: with other parts, after another cut or Undo, it is not their plan. */
const cutsOf = new WeakMap<Shown['parts'], PlanCut>();
const coloured = (items: readonly PlanItem[]): string[] => items.filter((i) => i.on && i.object).map((i) => i.id);
const stepOf = (item: PlanItem, at: string, was: ReadonlySet<string>, pieces: string[]): PlanCutStep => ({ id: item.id, at, pieces, left: get().now.parts.map((p) => p.key).filter((k) => !was.has(k) && !pieces.includes(k)) });
/** The plan that was there when its cut was made again with Redo: what was changed in it meanwhile is there after the next Undo. */
const planLeft = new WeakMap<PlanCut, PlanState>();
/**
 * The plan that `now` was cut by when a step back goes to before that cut (`to`), and the model it was made for: that one has rough places made
 * smooth, which was part of the step, and the plan fits no other. Not from the second half of a cut that was finished later.
 */
function planBefore(now: Shown, to: Shown): { now: Shown; plan: PlanState } | null {
  const cut = cutsOf.get(now.parts);
  if (!cut || cut.hand || cut.again || cutsOf.has(cut.before.parts) || !cut.before.parts.some((p) => p.key === cut.plan.part)) return null;
  if (to.parts !== cut.before.parts && !(cut.plan.after === cut.before && to.cuts.length === cut.before.cuts.length - 1)) return null;
  const { walk: _w, cut: _c, ...plan } = planLeft.get(cut) ?? cut.plan;
  return { now: cut.before, plan };
}
/** The plan the parts now were cut by, to go over them; null when there is none, or something else was changed since. */
export const cutPlanOf = (n: Pick<ModelState, 'now' | 'plan' | 'busy'>): PlanCut | null => (n.plan || n.busy ? null : (cutsOf.get(n.now.parts) ?? null));

/** Some of the plan is still to be cut. */
export const unfinished = (s: Pick<ModelState, 'now' | 'plan' | 'busy'>): boolean => { const cut = cutPlanOf(s); return !!cut?.open?.length || !!cut?.rough; };
/** Cuts what was left when a cut was stopped or a part of it broke, on the parts there are; what is cut stays as it is. One step to undo. */
export async function cutRest(): Promise<void> {
  const s = get(), cut = cutPlanOf(s), ids = cut?.open?.filter((o) => o.why === 'stopped' || o.why === 'limit').map((o) => o.id) ?? [];
  if (!cut || (!ids.length && !cut.rough)) return;
  await cutPlan(Math.max(cut.plan.most, s.now.parts.length + ids.length + 1), false, undefined, { cut, ids });
}
/** This part of the plan stays where it is: nothing more is said of it. */
export function leaveOpen(id: string): void {
  const s = get(), cut = cutPlanOf(s);
  if (!cut) return;
  cutsOf.set(s.now.parts, { ...cut, plan: { ...cut.plan, items: cut.plan.items.map((i) => (i.id === id ? { ...i, on: false } : i)) }, open: cut.open?.filter((o) => o.id !== id) });
  set((n) => ({ cutPlans: n.cutPlans + 1 }));
}
/** Chooses the part that something still to be cut sits on, so that it is seen where it is. */
export async function showOpen(id: string): Promise<void> {
  const now = get().now, item = cutPlanOf(get())?.plan.items.find((i) => i.id === id);
  const on = item?.object ? await ask((a) => a.locate(item.object, now.parts.map((p) => p.key))).catch(() => null) : null;
  if (on && get().now === now) set({ selected: on });
}
/** While the parts are gone over: what of the plan could not be cut. */
export const openWhileFixing = (): readonly OpenPart[] => (aside?.session === session && get().plan?.cut ? aside.cut.open ?? [] : []);

/** Of the parts there are, what came off in this cut and was not cut off again from that: not the eye that was cut out of the face. The largest first. */
export function partsOf(steps: readonly PlanCutStep[], of: PlanCutStep, parts: readonly ModelPart[]): ModelPart[] {
  const piece = (s: PlanCutStep, k: string): string | undefined => s.pieces.filter((p) => under(k, p)).sort((a, b) => b.length - a.length)[0];
  return parts.filter(({ key }) => { const mine = piece(of, key); return mine !== undefined && !steps.some((s) => s !== of && (piece(s, key)?.length ?? 0) > mine.length); }).sort((a, b) => b.volumeMm3 - a.volumeMm3);
}
/** The part that has the name of this one of the plan. When one cut took two off in one piece, the last of them named it. */
const namedBy = (steps: readonly PlanCutStep[], of: PlanCutStep, parts: readonly ModelPart[]): ModelPart | undefined => { const [part] = partsOf(steps, of, parts); return part && steps.slice(steps.indexOf(of) + 1).some((s) => s.pieces.includes(s.at) && under(part.key, s.at)) && !of.pieces.every((p) => p === of.at) ? undefined : part; };
/** What the parts of a plan are called, by the plan's own names for them. */
const calledNow = (steps: readonly PlanCutStep[]): Record<string, string | undefined> => { const s = get(); return Object.fromEntries(steps.map((q) => { const part = namedBy(steps, q, s.now.parts); return [q.id, part && s.names[part.key]]; })); };

const ASIDE = ['now', 'past', 'future', 'names', 'pegs', 'lay', 'hidden', 'hollow', 'paint', 'apart', 'byPart', 'selected', 'joined', 'health', 'tried', 'holds', 'ways', 'tidyColours', 'locks'] as const;
type Aside = Pick<ModelState, (typeof ASIDE)[number]>;
/** The cut parts, while their plan is gone over: nothing of that is stored until they are cut again. */
let aside: { session: number; cut: PlanCut; kept: Aside; /** Only for the points of one seam. */ seam: boolean; /** Of parts of the plan whose lock is another while it is gone over: what it is in the plan. */ locks: ReadonlyMap<string, boolean> } | null = null;
/** The plan as it is kept: a part of it is locked there because its cut part is, and that may be unlocked later. */
const ownLocks = (items: PlanItem[], locks: ReadonlyMap<string, boolean>): PlanItem[] => items.map((i) => { const was = locks.get(i.id); if (was === undefined || was === !!i.locked) return i; const { locked: _, ...rest } = i; return was ? { ...rest, locked: true } : rest; });
/** Shows the model as it was before the plan was cut, with the plan, to put it right. The cut parts wait. */
export function reopenPlan(of?: PlanCut, seam = false): boolean {
  const s = get(), cut = of ?? cutPlanOf(s);
  if (!cut) return false;
  clearTimeout(looking);
  asked++;
  lastGood = goodNow();
  const locks = new Map<string, boolean>();
  aside = { session, cut, seam, locks, kept: Object.fromEntries(ASIDE.map((k) => [k, s[k]])) as Aside };
  // A name given to a cut part is the name of its part in the plan.
  // With corrections that wait, the names in them stay, but for one given to the cut part since.
  const plan = cut.draft ?? cut.plan, called = calledNow(cut.steps), items = plan.items.map((i) => { const name = called[i.id]; return name && !(cut.draft && cut.called?.[i.id] === name) ? { ...i, name } : i; })
    // A cut part that is locked is so in its plan too. For its seam only the lock of the part itself counts, not one of the plan from before it was cut.
    .map((i) => {
      const off = cut.steps.flatMap((q) => (q.id === i.id ? partsOf(cut.steps, q, s.now.parts) : [])), locked = off.some((p) => p.key in s.locks), { locked: was, ...rest } = i;
      if (!off.length || locked === !!was || (was && !seam)) return i;
      locks.set(i.id, !!was);
      return locked ? { ...rest, locked: true as const } : rest;
    });
  set({ ...IDLE, now: cut.before, past: [], future: [], pegs: { ...s.pegs, on: false }, joined: null, tried: null, hidden: [], apart: 0, selected: cut.plan.part, plan: { ...plan, items, back: cut.draft ? [cut.plan.items] : [], forth: [], walk: undefined, cut: true } });
  return true;
}
/** Along a dragged line where no flat floor fits behind it, round a thick body: one smooth face through the line, which goes through the points as they were put. */
const smoothStep = (part: string, { loop, way }: { loop: Vec3[]; way: Vec3 }): OutlineStep => { const { flatMm, flatShare } = splitterDefaults.seamDrag; return { part, outline: { line: loop, way, shape: null, on: 'part', sizes: { ...outlineSizes(), flatMm, flatShare } } }; };
const midOf = (p: Pick<ModelPart, 'min' | 'max'>): Vec3 => p.min.map((v, k) => (v + p.max[k]!) / 2) as Vec3;
/** The joints of parts without a plan in memory (`seamPlan.ts`), with the middle of each. */
export async function handJointsNow(): Promise<(HandJoint & { at: Vec3 })[]> {
  const { now, locks } = get();
  if (now.parts.length < 2 || !now.cuts.length) return [];
  const links = await ask((a) => a.links(now.parts.map((p) => p.key)));
  return handJoints(now.cuts, links.map((l) => l.between), (k) => k in locks).map((j) => ({ ...j, at: links.find((l) => l.between[0] === j.two[0] && l.between[1] === j.two[1])!.at }));
}
/** Which of the two parts of such a joint came off the other. */
export function cameOff({ cut, two, sides }: HandJoint, parts: readonly ModelPart[]): [ModelPart, ModelPart] {
  const [a, b] = two.map((k) => parts.find((p) => p.key === k)!) as [ModelPart, ModelPart], first = 'object' in cut.step ? sides[0] === cut.made[0] : a.volumeMm3 <= b.volumeMm3;
  return first ? [a, b] : [b, a];
}
/** A plan of just this one cut, as if it had been made by a plan: to change its line, and cut only that joint again. */
export async function handPlan(j: HandJoint & { at: Vec3 }): Promise<PlanCut> {
  const s = get(), { now } = s, { step } = j.cut, [piece, body] = cameOff(j, now.parts), mids: [Vec3, Vec3] = [midOf(piece), midOf(body)], out = mids[0].map((v, k) => v - mids[1][k]!) as Vec3;
  const root = partOf(await ask((a) => a.again(j.root)), body.way, body.number), toPiece = (n: Vec3): Vec3 => (dot(n, out) < 0 ? n.map((v) => -v) as Vec3 : n), middle = (l: readonly Vec3[]): Vec3 => l.reduce((a, q) => a.map((v, k) => v + q[k]! / l.length) as Vec3, [0, 0, 0] as Vec3);
  let line: Partial<PlanItem> = {}, object = '';
  if ('object' in step) {
    // Of a split by colour, the one this part came of.
    for (const o of [step.object].flat()) if (!object && ([step.object].flat().length === 1 || (await ask((a) => a.locate(o, [piece.key, body.key]))) === piece.key)) object = o;
    if (!object) throw new Error('This seam cannot be found on the model any more.');
  } else if ('seam' in step) {
    const { line: l, plane } = await ask((a) => a.seam(j.root, step.seam.dots, true, step.seam.groove));
    if (!plane) throw new Error('This seam cannot be found on the model any more.');
    const flat = { normal: toPiece(plane.normal), point: plane.point };
    line = { seam: 'edge', plane: flat, edge: { loop: threes(l), way: flat.normal, offMm: 0, flat } };
  } else if ('loop' in step) {
    const { points, way, rim, shell, foot, footStop } = step.loop, flat = { normal: way, point: middle(points) };
    line = { seam: 'edge', plane: flat, edge: { loop: points, way, offMm: 0, flat, ...(rim && { rim: true as const }), ...(shell && { shell: true as const }), ...(foot && { foot }), ...(footStop && { footStop }) } };
  } else if ('taper' in step) {
    const { line: loop, way } = step.taper, flat = { normal: way, point: middle(loop) };
    line = { seam: 'edge', plane: flat, edge: { loop, way, offMm: 0, flat } };
  } else if ('outline' in step) {
    const l = step.outline.line, m = middle(l), round = l.reduce((a, q, i) => { const p = l[(i + 1) % l.length]!, u = q.map((v, k) => v - m[k]!) as Vec3, w = p.map((v, k) => v - m[k]!) as Vec3; return [a[0] + u[1] * w[2] - u[2] * w[1], a[1] + u[2] * w[0] - u[0] * w[2], a[2] + u[0] * w[1] - u[1] * w[0]] as Vec3; }, [0, 0, 0] as Vec3), long = Math.hypot(...round) || 1;
    const flat = { normal: step.outline.way ?? toPiece(round.map((v) => v / long) as Vec3), point: m };
    line = { seam: 'edge', plane: flat, edge: { loop: l, way: flat.normal, offMm: 0, flat } };
  } else if ('plane' in step) {
    const flat = { normal: toPiece(step.plane.normal), point: j.at }, loop = step.bend?.line;
    line = { ...(loop ? { seam: 'edge', plane: flat, edge: { loop, way: flat.normal, offMm: 0, flat } } : { seam: 'flat', plane: flat }), bent: { plane: step.plane, at: step.at, ...(loop && { line: loop }) } };
  }
  else throw new Error('This kind of cut has no seam to drag.');
  const look = ({ number, tint }: ModelPart): Pick<ModelPart, 'number' | 'tint'> => ({ number, ...(tint && { tint }) });
  const item: PlanItem = { id: planId(), name: s.names[piece.key] ?? '', kind: 'colour', chosen: true, on: true, connector: 'auto', why: 'support', object, rgb: [200, 200, 200], suggested: 'peg', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, ...line, hand: { step, mids, names: [s.names[piece.key], s.names[body.key]], looks: [look(piece), look(body)] } };
  const shown = await ask((a) => a.planShow(j.root, [object])), sides = piece.key === j.two[0] ? j.sides : [j.sides[1], j.sides[0]];
  // A crumb that this very cut took off is joined with the others: so little that it could not be printed, it is not told apart from the rounding of the cut beside it. One that was named, locked or deleted stays as it is.
  const crumb = (k: string): boolean => { const own = now.parts.filter((p) => under(p.key, k)); return own.length === 1 && own[0]!.volumeMm3 < splitterDefaults.seamDrag.crumbMm3 && !s.names[own[0]!.key] && !(own[0]!.key in s.locks); };
  const kept = j.stays.flatMap((q) => { if (q.at !== j.cut.at) return [q]; const pieces = q.pieces.filter((k) => !crumb(k)); return pieces.length ? [{ ...q, pieces }] : []; });
  return {
    plan: { part: j.root, items: [item], shown, edit: null, straight: false, smoothed: 0, after: null, most: now.parts.length + splitterDefaults.planFix.undoMost, plate: { name: '', widthMm: Infinity, depthMm: Infinity, heightMm: Infinity } },
    before: { ...now, parts: [root, ...now.parts.filter((p) => !under(p.key, j.root))] },
    steps: [{ id: item.id, at: j.cut.at, pieces: [sides[0]!], left: [sides[1]!] }, ...kept.map((q) => ({ id: planId(), ...q }))],
    stopped: false, again: true, hand: true,
  };
}
const GOING_OVER = 'The parts are being gone over. Cut them again, or choose Cancel, before you change something else.';
/** Whether the plan of cut parts is gone over, also while the line of one of them is moved by its dots. */
const goingOver = (): boolean => { const s = get(); return !!(s.plan?.cut || s.dots?.plan?.state.cut || overModel.plan?.()?.cut); };
/** Nothing else changes the model then: said, and true. */
export function correcting(): boolean {
  if (!goingOver()) return false;
  if (!get().busy) set({ problem: GOING_OVER });
  return true;
}
/** What the assistant is told when its step has to wait: only the plan itself may change, as the ordinary cut knows of no locks and of no parts that stay. Null: go on. */
export const whileGoingOver = (step: string): string | null => (goingOver() && step !== 'plan_change' && step !== 'plan_adjust' ? 'The user is going over the parts that are already cut, to put them right. Only plan_change and plan_adjust work now. Ask the user to press “Cut again” or “Cancel” in the app first.' : null);
/** Whatever else takes the plan away while the parts are gone over: they come back, and the corrections wait. The only place that looks for it, so that nothing is held back from being stored for good. */
useModel.subscribe((s, was) => {
  if (!aside || aside.session !== session || s.phase !== 'open' || s.plan?.cut || s.dots?.plan?.state.cut || overModel.plan?.()?.cut) return;
  // Points of a seam that were only looked at are no correction: nothing waits, and every seam can be moved as before.
  const draft = was.plan?.cut ? (aside.seam && !was.plan.back?.length ? null : was.plan) : was.dots?.plan?.drag ? null : was.dots?.plan?.state, { locks } = aside, cut = putBack();
  if (cut && !cut.hand && draft) cutsOf.set(get().now.parts, { ...cut, draft: { ...draft, items: ownLocks(draft.items, locks), edit: null, walk: undefined, cut: undefined }, called: calledNow(cut.steps) });
});
/** The model goes to another tab: the cut parts come back, and the corrections wait. */
export function pauseCorrecting(): void {
  if (!goingOver()) return;
  const { dots } = get(), was = dots?.plan?.drag && dots.plan.start.points, moved = was && (was.length !== dots!.points.length || was.some((p, i) => p !== dots!.points[i]));
  set({ plan: null, dots: null });
  if (moved) toast('The seam was not cut again yet. The parts are as they were.', 'info');
}
/** Back to the cut parts as they were. */
function putBack(): PlanCut | null {
  if (!aside || aside.session !== session) return (aside = null);
  const { cut, kept } = aside;
  aside = lastGood = null;
  asked++;
  // The filaments may have been chosen anew meanwhile: that is no part of the correction.
  set({ ...IDLE, ...kept, paint: get().paint });
  return cut;
}
/** What of a plan has to be cut again: what is seen of it, how it is held or where its line goes is another than before, and what was cut out of such a part or lies round it. */
async function changedOf(cut: PlanCut, now: PlanState, /** Only a seam was moved: what was stopped waits on. */ seam = false): Promise<{ /** Put right itself. */ own: Set<string>; /** With what has to go along. */ out: Set<string> }> {
  const was = cut.plan, before = shownObjects(was), old = now.items.map((i) => before[was.items.findIndex((w) => w.id === i.id)] ?? ''), seen = await ask((a) => a.planChanged(was.part, old, shownObjects(now))), how = (i: PlanItem | undefined): string => { if (!i?.on) return ''; const { name: _, locked: _l, fixed: _f, own: _o, mm2: _m, saves: _s, ...rest } = i as PlanItem & Record<string, unknown>; return JSON.stringify({ ...rest, object: 0 }); };
  // Those the cut did not get to are cut along with the corrections.
  const own = new Set<string>((seam ? [] : cut.open ?? []).flatMap((o) => (o.why === 'stopped' && now.items.some((i) => i.id === o.id && i.on) ? [o.id] : []))), plug = JSON.stringify(was.plug) !== JSON.stringify(now.plug);
  for (const [i, item] of now.items.entries()) if ((item.on && seen.includes(i)) || (plug && plugged(item)) || how(item) !== how(was.items.find((w) => w.id === item.id))) own.add(item.id);
  for (const item of was.items) if (item.on && !now.items.some((i) => i.id === item.id)) own.add(item.id);
  return { own, out: withTheirs(cut, own) };
}
/** Something that changes was cut out of a part that does not: that part is cut again as well. */
function withTheirs(cut: PlanCut, own: ReadonlySet<string>): Set<string> {
  const out = new Set(own);
  for (let more = true; more;) {
    more = false;
    for (const s of cut.steps) if (!out.has(s.id) && cut.steps.some((c) => out.has(c.id) && c !== s && s.pieces.some((p) => under(c.at, p)))) { out.add(s.id); more = true; }
  }
  return out;
}
/** From where on a plan is cut again: the first cut of it, the part it is joined to before, the cuts that stay, and what those took out of that part. */
function joinFor(cut: PlanCut, out: ReadonlySet<string>, part: string, all = false): { first: PlanCutStep; root: string; stays: PlanCutStep[]; gaps: string[][] } | null {
  const first = all ? cut.steps[0] : cut.steps.find((s) => out.has(s.id)), stays = all ? [] : cut.steps.filter((s) => !out.has(s.id));
  if (!first) return null;
  const root = all || cut.again ? part : first.at;
  return { first, root, stays, gaps: stays.filter((s) => cut.again || (cut.steps.indexOf(s) > cut.steps.indexOf(first) && under(s.at, root))).map((s) => [s.at, ...s.left]) };
}
/** How many parts of the plan are cut again as it is now, of how many. */
export async function toRecut(): Promise<{ again: number; of: number } | null> {
  const plan = get().plan;
  if (!plan?.cut || !aside) return null;
  const { cut } = aside, { out } = await changedOf(cut, plan);
  return { again: plan.items.filter((i) => i.on && out.has(i.id)).length + cut.plan.items.filter((i) => i.on && out.has(i.id) && !plan.items.some((n) => n.on && n.id === i.id)).length, of: plan.items.filter((i) => i.on).length };
}
/** Until all of a plan is cut again nothing of it is stored, and no step says anything of its own. */
let recutting = -1;
/** The parts that stay cannot be kept apart from what is cut again; any other fault is a fault, and is said. */
class NotRejoined extends Error { constructor(readonly why: 'loose' | 'unsound') { super('The other parts cannot be left as they are.'); } }
/** Said when a seam cannot be moved because of the parts beside it. */
const SEAM_HELD = { hand: 'This seam cannot be moved while the parts beside it stay as they are. Undo the cuts made after it, then move it.', plan: 'This seam cannot be moved by itself. Choose “Go over the parts” and change its line there: the other parts are cut again with it.' };
/**
 * Whether the parts beside a seam can stay when it is moved, asked as soon as its points are shown: what they are joined to does not depend on the new line.
 * What is wrong in plain words, or null. The joining is kept for the cut.
 */
export async function seamHeld(id: string): Promise<string | null> {
  const me = session, of = aside, { now } = get();
  if (!of?.seam) return null;
  const out = withTheirs(of.cut, new Set([id])), to = joinFor(of.cut, out, of.cut.plan.part);
  if (!to?.gaps.length) return null;
  const why = await ask((a) => a.rejoinAhead(to.root, to.gaps, splitterDefaults.planFix.rejoin));
  if (!why || me !== session || aside !== of || get().now !== now) return null;
  if (of.cut.hand) return SEAM_HELD.hand;
  return why === 'loose' && (await heldBy(of.cut, out, of.kept.now)).length ? null : SEAM_HELD.plan;
}
/** A seam was left as it was: nothing has to be joined for it. */
export const seamLeft = (): void => { if (desk) ask((a) => a.noAhead()).catch(() => undefined); };
/** The parts that stay which touch one that is cut again. */
async function heldBy(cut: PlanCut, out: ReadonlySet<string>, now: Shown): Promise<string[]> {
  const of = (key: string): string | undefined => cut.steps.find((s) => s.pieces.some((p) => under(key, p)))?.id, links = await ask((a) => a.links(now.parts.map((p) => p.key)));
  return [...new Set(links.flatMap(({ between: [a, b] }) => { const x = of(a), y = of(b); return [x && out.has(x) ? y : undefined, y && out.has(y) ? x : undefined]; }))].filter((id): id is string => !!id && !out.has(id));
}
/** Each part as it is saved, with its connectors, as a print that tells it from any other shape. */
async function finishedNow(now: Shown): Promise<Record<string, string>> {
  if (wanted(get()) && get().joined?.now !== now) await place();
  return ask((a) => a.prints(now.parts.map((p) => p.key)));
}
/** What was chosen by hand for a part that is cut again goes on with the part that took its place: how it is held, a room inside, how it lies, and that it is of one colour. */
function carryOver(was: readonly PlanCutStep[], before: readonly ModelPart[], is: readonly PlanCutStep[], /** Only what was cut from this part goes with them. */ of?: string): { /** What is called so lay on a side that is gone. */ fallen: string[]; /** The names each had and has. */ moved: [string, string][] } {
  if (of !== undefined) before = before.filter((p) => under(p.key, of));
  const s = get(), parts = of === undefined ? s.now.parts : s.now.parts.filter((p) => under(p.key, of)), body = (steps: readonly PlanCutStep[], of: readonly ModelPart[]): ModelPart | undefined => of.filter((p) => !steps.some((q) => q.pieces.some((k) => under(p.key, k)))).reduce<ModelPart | undefined>((a, b) => (a && a.volumeMm3 >= b.volumeMm3 ? a : b), undefined), to = new Map<string, string>();
  const pair = (a: ModelPart | undefined, b: ModelPart | undefined): void => { if (a && b) to.set(a.key, b.key); };
  pair(body(was, before), body(is, parts));
  for (const q of was) { const now = is.find((i) => i.id === q.id); if (now) pair(partsOf(was, q, before)[0], partsOf(is, now, parts)[0]); }
  const other = (k: string): string => to.get(k) ?? k, joints: Record<string, JointChoice> = {}, there = new Set(parts.map((p) => p.key));
  for (const [key, choice] of Object.entries(s.pegs.joints ?? {})) {
    const two = key.split('|'), [a, b] = two.map(other) as [string, string], next = jointKey(a, b);
    if (next === key || !there.has(a) || !there.has(b) || s.pegs.joints![next]) continue;
    joints[next] = !isHand(choice) || choice.on === undefined ? choice : { ...choice, on: other(choice.on) };
  }
  if (Object.keys(joints).length) set({ pegs: { ...s.pegs, joints: { ...s.pegs.joints, ...joints } } });
  const moved = [...to].filter(([a, b]) => a !== b), rooms = moved.flatMap(([a, b]) => { const h = hollowOf(s.hollow, a); return h.on ? [[b, h] as const] : []; }), stay = moved.flatMap(([a, b]) => (s.lay.stay.includes(a) ? [b] : []));
  if (s.tidyColours.one.length) {
    // Each part by itself: the names of new parts begin like that of the body, whose choice is not theirs.
    const from = new Map(before.map((p) => [p.key, p.key]));
    for (const [a, b] of to) from.set(b, a);
    for (const q of is) { const old = was.find((i) => i.id === q.id), had = old ? partsOf(was, old, before) : []; partsOf(is, q, parts).slice(1).forEach((p, i) => { const a = had[i + 1] ?? had[0]; if (a && !from.has(p.key)) from.set(p.key, a.key); }); }
    const one = parts.flatMap((p) => { const a = from.get(p.key); return a !== undefined && inOneColour(s.tidyColours, a) ? [p.key] : []; }), mine = new Set(one);
    if (parts.some((p) => inOneColour(s.tidyColours, p.key) !== mine.has(p.key))) set({ tidyColours: { ...s.tidyColours, one } });
  }
  if (rooms.length) set({ hollow: { ...s.hollow, ...Object.fromEntries(rooms) } });
  if (stay.length) set((n) => ({ lay: { ...n.lay, stay: [...new Set([...n.lay.stay, ...stay])] } }));
  // How a part was laid by hand. A side that was cut away is no side to lie on: the part is laid like the others then, and that is said.
  const { hand, down, tilt } = s.lay, gone = moved.filter(([a, b]) => { const d = down?.[a], old = before.find((p) => p.key === a), now = parts.find((p) => p.key === b); return !!d && !!old && !!now && !restsStill(old.shape.positions, now.shape.positions, d); });
  const taken = <T>(of: Record<string, T> | undefined, but: readonly (readonly [string, string])[] = []): Record<string, T> | null => { const own = of && moved.filter((m) => m[0] in of && !(m[1] in of) && !but.includes(m)); return own?.length ? { ...of, ...Object.fromEntries(own.map(([a, b]) => [b, of![a]!])) } : null; };
  const hands = taken(hand, gone), downs = taken(down, gone), tilts = taken(tilt);
  if (hands || downs || tilts) set((n) => ({ lay: { ...n.lay, ...(hands && { hand: hands }), ...(downs && { down: downs }), ...(tilts && { tilt: tilts }) } }));
  return { fallen: gone.map(([, b]) => partNamed(get(), parts.find((p) => p.key === b)!)), moved };
}
/**
 * Cuts again only what the corrections changed; the other parts stay to the last bit. All of it or nothing: until the last cut is made nothing is stored,
 * the new parts have keys of their own, and when something fails the parts from before stay, with the corrections waiting on the plan. One step to undo.
 */
export async function recutPlan(/** What the part is called whose seam was dragged, and its place in the plan: when that cannot be cut, nothing waits to be put right. */ seam?: string, moved?: string): Promise<void> {
  const me = session;
  let fallen: string[], moves: [string, string][];
  if (!get().plan?.cut || !aside || get().busy) return;
  await planFixed();
  const fixed = get().plan;
  if (me !== session || !fixed?.cut || !aside || get().busy) return;
  const { cut, locks } = aside, { part } = fixed;
  set({ busy: 'Looking at what changed…', problem: null });
  let out: Set<string>;
  try { ({ out } = await changedOf(cut, fixed, seam !== undefined)); } catch (e) { if (me === session) fail(e); return; }
  if (me !== session) return;
  set({ busy: null });
  putBack();
  /** As it is kept with the parts. */
  const stored: PlanState = { ...fixed, items: ownLocks(fixed.items, locks), walk: undefined, cut: undefined };
  const kept = Object.fromEntries(ASIDE.map((k) => [k, get()[k]])) as Aside, now = kept.now, hand = handOf();
  lastGood = goodNow();
  const rename = (): void => { for (const s of cut.steps) if (!out.has(s.id)) { const p = namedBy(cut.steps, s, get().now.parts), name = fixed.items.find((i) => i.id === s.id)?.name; if (p && name && get().names[p.key] !== name) nameFromCut(p.key, name); } };
  if (!out.size) { lastGood = null; rename(); if (!cut.hand) cutsOf.set(get().now.parts, { ...cut, plan: { ...stored, back: [], forth: [] }, draft: undefined, called: undefined }); toast('Nothing changed, so nothing was cut again.'); return; }
  let holding = false;
  const back = (why: string, /** The new line is kept, to be cut with others. */ waits = seam === undefined): void => {
    if (waits) cutsOf.set(kept.now.parts, { ...cut, draft: stored, called: calledNow(cut.steps) });
    set({ ...IDLE, ...kept, busy: null, splitting: null, problem: `${why} The parts are as they were before.${waits ? ` ${seam === undefined ? 'Your corrections wait' : 'The new line waits'} under “Go over the parts”.` : ''}` });
    // The worker has all parts from before again, also those that can be redone: the new ones had taken some of their names.
    if (holding) ask((a) => a.letParts(true)).catch(() => undefined);
  };
  /** A part that is locked and would be cut again, whatever the reason. */
  const lockedIn = (l: (i: PlanItem) => boolean): string | null => { const i = fixed.items.find((q) => q.on && q.locked && cut.steps.some((c) => c.id === q.id) && l(q)); return i ? i.name || 'A part' : null; }, says = (name: string): string => `“${name}” is locked, and this cannot be cut without cutting it again. Unlock it, or take the correction beside it back.`;
  /** The whole plan anew, when the parts that stay cannot be kept apart from the others. */
  const order = [...new Set([...(cut.order ?? coloured(cut.plan.items)), ...coloured(fixed.items)])];
  let all = false, again: readonly string[] = [], from = part, stays: PlanCutStep[] = [], first: PlanCutStep | undefined, made: PlanCut | null = null;
  recutting = me;
  begun = { session: me, past: kept.past.length, cuts: now.cuts.length };
  set({ busy: 'Looking at what changed…' });
  try {
    holding = true;
    await ask((a) => a.holdParts());
    if (me !== session) return;
    set({ busy: null });
    const held = fixed.items.filter((i) => i.locked && cut.steps.some((c) => c.id === i.id)), sealed = held.length ? await finishedNow(now) : null;
    if (me !== session) return;
    for (let wider = false; ;) {
      const hers = lockedIn((i) => all || out.has(i.id));
      if (hers) return back(says(hers));
      const to = joinFor(cut, out, part, all);
      first = to?.first;
      stays = to?.stays ?? (all ? [] : cut.steps.filter((s) => !out.has(s.id)));
      if (!to) break;
      const { root, gaps } = to, off = (s: PlanCutStep, k: string): boolean => s.pieces.some((p) => p !== root && under(k, p)), largest = (l: ModelPart[]): string | undefined => l.reduce<ModelPart | undefined>((a, b) => (a && a.volumeMm3 >= b.volumeMm3 ? a : b), undefined)?.key;
      const parts = now.parts.filter((p) => under(p.key, root) && !stays.some((s) => off(s, p.key))), mine = parts.map((p) => p.key), leaf = largest(parts.filter((p) => !cut.steps.some((s) => off(s, p.key)))) ?? largest(parts);
      if (!leaf) return back('There is nothing left to cut this from.');
      const coats = new Set(mine.flatMap((k) => (hand[k] ?? []).slice(0, 1).flatMap((h) => h.paint.coats.map(spoolId))));
      if (coats.size > MOST_COATS) return back(`More than ${MOST_COATS} filaments are painted on what would be cut again, and one part cannot hold so many. Use fewer there first.`);
      again = mine;
      cutting = me;
      set({ busy: 'Joining what is cut again…' });
      try {
        await make({ part: leaf, rejoin: { whole: root, gone: mine.filter((k) => k !== leaf), gaps, sizes: splitterDefaults.planFix.rejoin } }, 0);
        if (me !== session) return;
        done(leaf);
        from = `${leaf}.1`;
        break;
      } catch (e) {
        if (me !== session) return;
        if (!(e instanceof NotRejoined) || all) {
          // The library may have gone through its stack: it cannot be trusted any more either.
          fail(e instanceof RangeError || (e instanceof Error && /call stack/i.test(e.message)) ? new Error(`Unreachable: ${e.message}`) : e);
          return back(get().problem ?? 'It could not be cut again.');
        }
        if (cut.hand) return back(SEAM_HELD.hand);
        // It sits in a part that stays, as an eye in a face: then that one is cut again as well, not all of them.
        const more = wider || e.why !== 'loose' ? [] : await heldBy(cut, out, now);
        if (me !== session) return;
        wider = true;
        for (const id of more) out.add(id);
        // Dragged, one seam is one seam: what else would have to be cut again is for the person to choose.
        if (!more.length && seam !== undefined) return back('This joint cannot be cut again without all the others.', true);
        if (!more.length) all = true;
      } finally {
        if (cutting === me) cutting = -1;
        if (me === session) set({ busy: null });
      }
    }
    // Everything that was put right or was off before has to come off now too.
    const todo = all ? fixed.items : fixed.items.filter((i) => out.has(i.id)), wanted = todo.filter((i) => i.on && (out.has(i.id) || cut.steps.some((s) => s.id === i.id)));
    if (todo.some((i) => i.on)) {
      set({ plan: { ...fixed, part: from, items: todo, most: Math.max(fixed.most, get().now.parts.length + todo.length + 1), walk: undefined, cut: undefined, after: null } });
      made = await cutPlan(undefined, true, order);
      if (me !== session) return;
      // What was not cut before either takes nothing back when it still cannot be: it is said again, with why.
      const lost = made ? wanted.filter((i) => !cut.open?.some((o) => o.id === i.id) && !made!.steps.some((s) => s.id === i.id)).map((i) => i.name || 'a part') : [];
      if (!made || made.stopped || lost.length) return back(made?.stopped ? 'Stopped.' : seam !== undefined && lost.length ? `The seam of “${seam}” cannot go there. ${made?.open?.find((o) => o.text)?.text ?? ''}`.trim() : lost.length ? `Changed like that, this could not be cut off: ${lost.join(', ')}.` : (get().problem ?? 'It could not be cut again.'));
    }
    // What was painted on them goes straight onto the parts that were made of them, also where that is nothing. What was there before stays for Undo.
    if (again.some((k) => hand[k])) {
      const old = new Set(now.parts.map((p) => p.key)), fresh = get().now.parts.map((p) => p.key).filter((k) => !old.has(k));
      set({ busy: 'Putting the paint back on…' });
      const paint = await ask((a) => a.handOnto(fresh, [...again], hand));
      if (me !== session) return;
      set((n) => ({ busy: null, paint: tidyPaint({ ...n.paint, hand: { ...n.paint.hand, ...Object.fromEntries(fresh.map((k, i) => [k, paint[i]!])) } }) }));
    }
    rename();
    const steps = [...stays, ...(made?.steps ?? [])];
    ({ fallen, moved: moves } = carryOver(cut.steps, now.parts, steps, cut.hand && part));
    // The last word on the locks, before anything is taken over: however it was reached, a locked part is what it was, with its connectors.
    if (held.length) {
      set({ busy: 'Looking at the locked parts…' });
      const is = await finishedNow(get().now);
      if (me !== session) return;
      const other = held.find((i) => { const at = (list: readonly PlanCutStep[], parts: readonly ModelPart[], prints: Record<string, string>): string => { const s = list.find((q) => q.id === i.id); return s ? partsOf(list, s, parts).map((p) => prints[p.key]).sort().join() : ''; }, had = at(cut.steps, now.parts, sealed!); return !had || had !== at(steps, get().now.parts, is); });
      if (other) return back(`“${other.name || 'A part'}” is locked, and it would come out otherwise. Unlock it, or take the correction beside it back.`);
      set({ busy: null });
    }
  } catch (e) {
    if (me === session) { fail(e); back(get().problem ?? 'It could not be cut again.'); }
    return;
  } finally {
    if (recutting === me) { recutting = -1; if (me === session) lastGood = null; }
  }
  const still = made?.open ?? [], open = fixed.items.flatMap((i) => (i.on ? still.find((o) => o.id === i.id) ?? (out.has(i.id) ? [] : cut.open?.find((o) => o.id === i.id) ?? []) : []));
  // A cut by hand has no plan to go over, before or after.
  if (cut.hand) cutsOf.delete(get().now.parts); else cutsOf.set(get().now.parts, { plan: { ...stored, back: [], forth: [] }, before: cut.before, steps: [...stays, ...(made?.steps ?? [])], stopped: false, order, ...(open.length > 0 && { open }), ...(cut.rough && { rough: true as const }), ...((first || cut.again) && { again: true as const }) });
  ask((a) => a.letParts(false)).catch(() => undefined);
  // One step back takes all of it back.
  asOne(kept);
  // How each prints goes on with it too (`inkChoice.ts`).
  setHeirs(get().now.parts, now.parts, moves);
  set((n) => ({ cutPlans: n.cutPlans + 1 }));
  keep();
  // Beside the joint that was moved: what was cut again with it, and what had not come off before.
  const beside = (before: boolean): string[] => fixed.items.filter((i) => i.on && out.has(i.id) && i.id !== moved && cut.steps.some((q) => q.id === i.id) === before && !open.some((o) => o.id === i.id)).map((i) => i.name || 'a part');
  toast(seam !== undefined ? movedSeamWords(seam, beside(true), beside(false), cut.hand ? now.parts.length - get().now.parts.length : 0) : all ? 'Cut again from the start, as the other parts could not be left as they are.' : `Cut ${fixed.items.filter((i) => i.on && out.has(i.id)).length} of ${fixed.items.filter((i) => i.on).length} parts again. The others are as they were.`, 'success');
  if (fallen.length) toast(`${fallen.map((n) => `“${n}”`).join(' and ')} cannot lie on the side you chose any more, as that side was changed. Look at how ${fallen.length > 1 ? 'they lie' : 'it lies'} in Print.`, 'warning', 10000);
}

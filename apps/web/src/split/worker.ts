import { checkSizes } from './checkSizes';
import { posed, posedSize, type Pose } from './pose';
import { coloursOf, bitmapOf, decode, insideOnePicture } from '../state/modelColours';
/**
 * Everything heavy about one opened model: reading the file, its colours, the check, the cuts and the saved files. One worker
 * holds one model; closing the model ends the worker, which also gives its memory back and makes late answers impossible.
 */
import * as Comlink from 'comlink';
import { zipSync } from 'fflate';
import { assistDefaults, sheetDefaults, contactTestDefaults, cradleDefaults, eyeDefaults, letGoDefaults, looseHoldDefaults, magnetDefaults, propDefaults, shellWayDefaults, splitterDefaults, standDefaults } from '@charm-studio/defaults';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { readModel, safeFileName, writeBinaryStl, type ModelFile, type SolidPlace } from '@charm-studio/io';
import { placesLaid, placesNow, placesOn } from './solid';
import { printedOf } from './filamentPins';
import { apartBy } from './cutWays';
import type { ByHand, Disc, Finished as FinishedPegs, PegWorkerApi } from './pegs.worker';
import { codeVersion } from './codeVersion';
import { keptResults, type Finished } from './keptResults';
import { sumOf } from '@charm-studio/persistence/results';
import { resting } from './restEngine';
import { readyDesk } from './readyDesk';
import { loadTried, loopTried, toolDesk, triedOn } from './toolDesk';
import { freeDesk } from './freeDesk';
import type { Found } from './readyJob';
import type { GoalLaid, Goals, Steady, Tilted } from './holding';
import type { Goal, GoalCost } from './goals';
import type { LightenWorkerApi } from './lighten.worker';
import { seamOf, weighed, type WayAsk } from './weighed';
import { type FlatFirst, touchSizes, HELD, isOlder, type OlderJoints, partedAt, STAYS, WAITS, type MayWait, jointKey, type DivideSizes, type DrawnArea, type JointChoice, type LightenStep, type ReadyStep, testGapsFor, BARE, ROUND, THIN, isHand } from './recipe';
import { quickPieces, skinOfPiece, type QuickHeld, type QuickRef } from './quickPieces';
import { PLAN_TINTS, planShape, type PlanShown as ShownPlan, maskOf, near } from './planShape';
import { areaFacts, cleanOrder, colourWord, frontFromEyes, limbName, nameAreas, nameAsClicked, nameOnCut, nameParts, type Frame } from './figure';
import { acrossObjects, Apart, byColour, groupObjects, ungroupObjects, type ByColour } from './groupJob';
import { knowRows, mixedIn, planAt, planFurther, planTake, type HadPart, type Levels, type MixedArea, type ShapeItem, type ShapePlan } from './shapeLevels';
import { cutFrom, fitsStanding, nearFace, sureKind, wholeFigure, type WholeFigure } from '@charm-studio/mesh';
import { shapeFigure, type ShapeFigure } from './shapePlan';
import { everyColour } from './everyColour';
import { colourFault, type ColourFault } from './colourCut';
import { piecesOf } from './pieces';
import { seenPast, type CutAway } from '@charm-studio/mesh';
import { boxOf, chooseCuts, evenCuts, faceBetween, gridCut, lookFor, planesOf, spanOf, throughFace, type GridPart, type GridCounts, type GridCuts, type GridLook, type GridPlaceSizes, type GridSpan } from '@charm-studio/mesh';
import { hurtJoints, keepJoints, plainSeams, type KeptJoints } from '@charm-studio/mesh';
import { liesIn, seamRough, wentWhole, wrongSkin, piecesIn, backsIn } from '@charm-studio/mesh';
import { checkPockets, eyeTestPiece, type EyeJoint, magnetName, magnetTestPiece, type Magnet, type MagnetAsk, type MagnetJoint, type PocketFinding } from '@charm-studio/mesh';
import { acrossOf, axisOf, joinFace, joinShow, joinStart, reachOf, roundPinTest, taperFace, withMiddle, type JoinAsk, type JoinFace, type JoinMade, type JoinShown, type JointTest, type NoPeg, type PegShape } from '@charm-studio/mesh';
import { evenOut, type EvenLimit, furthestMoved, placeDots, type PlacedDots, type Protection, type RepairResult, samePaint, clearBelow, looseHold, type LineBy, type GivenLine } from '@charm-studio/mesh';
import { closedSeam, edgeLeg, edgeMarks, edgesAhead, facing, hitOn, labOf, placeOnSkin, SEAM_SIZES, seamSkin, seamThrough, snapLine, snapPlace, snapOpen, putDots, lineBetween, withoutSlips, type WayBetween, type EdgeMarks, type KnownLegs, type SeamSkin, climbsOver, liesOnEdge, raggedOf } from '@charm-studio/mesh';
import { byPlace, chosenSkin, type NaturalJoint, naturalJoints, withoutCrumbs } from '@charm-studio/mesh';
import { BAND_CUT_SIZES, cutBand, CURVE_CUT_SIZES, cutAlongLoop, edgeLoop, rimInGroove, limbLoop, smoothOutline, wayOffLoop, type CurveCutSizes, type EdgeLoop } from '@charm-studio/mesh';
import { addRooms, noRooms, pairsNow, seatsOf, TOUCHING_MM, upperGoes, wayBetween, type RoomPart, type Rooms, type Seat, type Pair } from './rooms';
import { insideFirst, type InsideFirst, pegBoxes, roomsIn, type KeptBox, looseIn, pegKinds, withSpares, type PegPlace, CLEANUP, cutFlatBack, flatsIn, leansIn, growth, widest, closedParts, crumbsIn, cuffsIn, cutCrumbs, type CutCrumbSizes, cutLargeSeat, cleanIn, evenIn, oneColour, tidyIn, evenSeam, hideSeam, keepFeet, MeshError, onSkin, ownColours, type CutChoice, type HiddenSeam, type ObjectCut, lostSkin, lostSkinMost, trueSeams, seamsIn, rimsIn } from '@charm-studio/mesh';
import { carryChoice, liesOn, liesUpon, type ReadyDone, type ReadyJob, type ReadyPaint, mirrored, pairsOf } from '@charm-studio/mesh';
import { FIT_KINDS, fitPiece, lyingFitPiece, cutInlay, cutInlayAlong, isFatal, wayOf, type InlayCut, type PlugSizes, contactPiece, letGoPiece, rulePiece, type LetGoSample, type RulePiece } from '@charm-studio/mesh';
import { KeptDesk, type Spared } from './keptDesk';
import { evenDesk } from './evenDesk';
import { sculptDesk } from './sculptDesk';
import { shiftDesk } from './shiftDesk';
import { foldedFor, kindOf, staysFor } from './shapeWork';
import { findOneColour, type OneColourSizes, partPictures, type SmallPicture, type FoldSizes, type FaultSizes, faultMark, findFaults, asFixed, foldShadows, seenFromOutside, takenSkin, type ShadowSizes, type TakenShadow, type Fault, middleAt, paintOnly, trianglesAt, type RebuildSizes, fill, fillFind, staying, onShape, inPattern, sizesFor, shapesOf, fitted, finer, brushWithin, fillTurns, groovesOf, heal, healFind, healPaint, platesOf, TriTree, type Grooves, type HealFound, type HealMark, type HealPaint, type HealSizes, type HealWhy, type Plates, strayPatches, type StraySizes, smallSpots, type SpotSizes } from '@charm-studio/mesh';
import { faultyEdges, nearestTo, carryCoats, coatsOn, packCoats, plateAt, strokeInside, stripesFrom, under, type Palette } from '@charm-studio/mesh';
import { handInks, type FilamentCoat, type HandNow, type HandPaint } from './handPaint';
import { groovePaint, type GrooveAsk, type GroovePaint } from './groovePaint';
import { areaAt, coloursWorn, coatsAsSaved, coatsOnto, coatsOfPart, coatsOnFinished, coatsOnRoomy, filamentsOn, inkOn, placesOf, putOn, sharesOf, type Coated, type Filaments } from './paintWork';
import type { GridStep, TouchSizes } from './recipe';
import { fitOf, redOn, type MarksFit, type OnBare, type PartMarks } from '../export/partMarks';
import { marksOnto } from '../export/marksOnto';
import type { Marks } from '../export/supportPaint';
import { followedLine } from './seamMove';
import { cutCheck, type ColourReport, type CutCheck, type CutRequest, checkParts, withoutFlakes, type PartsCheckStage, type PartsFinding } from '@charm-studio/mesh';
import { colourCandidates, figureParts, findLimbs, frontAndBack, leftOver, pullOrders, seenFrom as inSight, heldOrder, leftLoose, type ColourPart, naturalParts, neighboursOf, planCuts, printablePlane, shellPlane, skinFor, type PartCandidate, type PartIdea, withinRoom, ownersOf } from '@charm-studio/mesh';
import { PartPaint, type PartColours } from './partPaint';
import type { ColourAsk } from './colourAsk';
import type { PartLock } from './lockParts';
import type { Fact } from './splitsKept';
import { fittedTo, knifeLine, LookPlaces, soundAs } from '@charm-studio/mesh';
import { crumbsBack, lumpsBack, undersideWith, joinsIn, pocketsIn, patchesIn, flatBackIn, lockedIn, catchesAt, comesOffWith, evenOff, withBands, withUnseen, seenFrom as shownFrom, asSaved, marginColoured, wholeMark, cutPull, PullTries, frameOf, pullsIn, lastTriesIn, type PullCut, cutRow, cutStanding, inRows, isRow, rowStand, sideOf, type Limb, endOf, offSole, oneBody, type Stand, type CleanSplit, inlaysIn, levelIn, placedIn, plugsIn, painted, engineBytes, dividePart, enhance, type LightenStage, type ThroughStage, growsInto, sealed, cleanSplit, colourGroups, shownGroups, type GroupNotes, cutColours, jointPicks, checkMesh, choiceShape, coloursOfPart, connect, Cutter, cutObject, findScars, findSpots, flatBase, guessBase, inRegion, joinsOf, likeOf, loadEngine, makeRoom, outlines, packChoice, paletteOf, partPicture, pegsToPrint, pegTestPiece, place, bestWayUp, flatWayUp, suggestCut, withoutSpecks, type PlateBox, type SplitIdea, laid, layDown, type WayUp, rayHit, findRough, type RoughPlace, loopArea, placesAround, rebuildArea, smoothArea, smoothSpots, spotAround, type SmoothSpot, triangleArea, regionsAt, regionTree, rejoin, type RejoinSizes, repairPart, tidyChoice, unpackChoice, volume, wayOut, type BaseHeights, type ConnectorKind, type Deeper, type NoConnector, type Engine, type MeshIssueKind, type Look, type ObjectStage, type PartPicture, type PegJoint, type Plane, type RegionTree, type Spot, spotOf, type TriMesh, type Vec3, clearRim, coloursThatMeet, flatJointIn } from '@charm-studio/mesh';
import { skinBoxes, type Box } from './partSize';
import { planHard } from './planHardJob';
import { assistBody, assistSeams, assistSeen } from './assistJob';
import { planChanged, planEdges, planFix, planLook, planMerge, type PlanFix, type PlanFixed, type PlanLook } from './planFixJob';

export interface Opened {
  triangles: number;
  coloured: boolean;
  /** The picture on its surface, when the whole model has one. Otherwise parts come with a colour for each point. */
  picture: ImageBitmap | null;
  /** The file has a picture for its surface that this browser cannot read, or that lies in another file. */
  pictureMissing: boolean;
  /** What of its shape is missing, in whole sentences. */
  leftOut?: string[];
  /** Its colours are in another file beside it. */
  coloursElsewhere: boolean;
  /** Size in the file's own units, as it lies there. */
  size: Vec3;
  up: 'y' | 'z';
  unitMm: number;
}
/** A part as it is printed: its filament, and those of its triangles where they differ (0 for its own). Both count from 1. */
export interface PaintedPart { name: string; /** Its support should only touch it, but the two could not be told apart: they are one here. */ stuck?: true; filament: number; paint?: Uint8Array; positions: Float32Array; indices: Uint32Array; /** `false`: the slicer makes no support for it, as it has its own. */ support?: false; /** Nor for any: nobody asked for it. */ noSlicer?: true; /** The brim it stands with, mm. */ brimMm?: number; /** 1 for each triangle of a hidden face: one that a cut made. */ hidden: Uint8Array; /** Its support as an object by itself, which only touches it. */ beside?: TriMesh; /** Solid plastic round its threads and inserts, as it lies. */ solid?: SolidPlace[]; /** With support of ours: the part to paint support on, what is painted there, and the same on this one. */ bare?: NonNullable<OnBare['bare']>; painted?: Marks; onBare?: Marks; lost?: 'some' | 'all' }
/** A part to be saved. `lay`: how it lies; missing: as it stands. `held`: with its own support, made for this way of lying. `loose`: that support, turned as the part was, to be an object by itself. */
export interface ToSave { key: string; name: string; lay?: Lay; held?: Held; loose?: TriMesh; support?: false; brimMm?: number; /** With support of ours: what was made, and the support that was painted on the part without it (`bareOf`). */ added?: TriMesh; onBare?: Marks }
/** What was made with a part to hold it: tilted with its support, or with props, for the way it is turned or as it stands. */
export type Held = 'tilt' | 'brace' | 'turned' | 'stays' | Goal;
export interface PartData { cutCheck?: CutReport; key: string; volumeMm3: number; min: Vec3; max: Vec3; picture: PartPicture }
export interface PlaceData extends Spot { edgePlaces?: number; sampled?: boolean; id: number; positions: Float32Array; indices: Uint32Array }
/** One finding of the check before printing (CX-49), with the parts by their names. `on`: the one its place is on; `look`: where to look at it from. */
export interface PartsFault { message?: string; kind: 'cut' | PartsFinding['kind'] | PocketFinding['kind'] | InsideFirst['kind']; part: string; on: string; other?: string; blocker?: string; pegs?: true; /** Thin: a flake or a flat edge, not a wall. */ flake?: true; /** Ragged: along a flat cut. */ flat?: true; /** Of a pocket for a magnet. */ magnet?: Magnet; mm: number; look: Vec3; place: PlaceData }
/** `shown`: how many points of each fault can be shown on the model (at most 200). */
export interface Health { ready: boolean; bodies: number; issues: { kind: MeshIssueKind; count: number; shown: number }[] }
/** The places to cut, and how many places there were to choose from (0: not known). */
export interface Choice { at: Spot[]; of: number }
/** `joints`: which pieces meet, and how many rails hold them; `level`: one stands on the other. `joined`: small bits that went with the piece beside them. `caught`: the first lies in a hollow of the second. */
export interface GridCutData extends CutData { parts: (PartData & { side: 0; cell: GridCounts })[]; joints: { parts: [string, string]; rails: number; level: boolean; bare?: true }[]; joined: number; caught: [string, string][] }
export interface CutData {
  cutCheck?: CutReport;
  /** Null when the exact cut has other places than the ones chosen from: then `places` has the exact ones, and nothing was cut. */
  parts: (PartData & { side: -1 | 0 | 1 })[] | null;
  places: PlaceData[];
  /** The exact places that were cut, null for all. */
  at: Spot[] | null;
  /** Missing when the seams were left as they were cut. */
  seams?: Seams;
  /** The joints it made, for the room behind their seams, which is made last. */
  seats?: Seat[];
  /** How far the cut moved so that it leaves no film, mm. */
  movedMm: number;
}
/** One thing that was clicked: the triangle, and how far the choice has grown from it, as a step from small to large. */
export interface Pick { triangle: number; step: number }
export interface ChoiceData {
  groups?: ReturnType<typeof colourGroups>;
  /** Of a split by colour: patches that come off with the part around them, and patches too small to be a part. */
  notes?: GroupNotes;
  tint?: Float32Array;
  picks: (Pick & { steps: number; wideMm: number })[];
  positions: Float32Array;
  indices: Uint32Array;
  /** The line around it, as pairs of points. */
  edge: Float32Array;
}
/** `only`: a ray that just adds, or just takes away; else a click does what fits. */
export type ChoiceChange = { ray: { from: Vec3; way: Vec3 }; only?: 'add' | 'drop' } /** An object is named by the triangle that was clicked. */
  | { grow: number; by: number } | { drop: number };
/** Filling and connecting after a split, as asked for (`cleanSplit`). */
export interface CleanAsk { fill: boolean; kind: ConnectorKind; gapMm: number; /** Which cleanup (`CLEANUP`): the one kept with the split. */ cleanup: number; /** A flat seat this thick for objects that lie in the surface; missing: none. */ seatMm?: number; /** The plug of an eye or a mouth, as chosen by hand. */ plug?: { share: number; deepMm: number }; /** The flat back of an eye leans, for a smoother face: asked for by hand. */ slant?: true; /** Of a claw in front of a foot: which way it comes off, and above which height. */ stand?: Stand; /** A plane it ends at, where its colour goes on beyond it (`evened`). */ end?: Plane; /** Chosen by hand: all of it comes off (`ObjectStep.whole`). */ whole?: true | 2; /** What comes loose with it stays a part of its own (`ObjectStep.apart`). */ apart?: boolean; /** The line it was drawn along, where that lies on the skin (`ObjectStep.line`). */ line?: GivenLine[] }
/** What filling and connecting did to one part. `supportMm3`: what it needs standing on its connector, or lying on its flat seat, an estimate; null without either. */
/** A part on its way to the 3D Editor. */
export interface Body { key: string; positions: Float32Array; indices: Uint32Array; rgb?: Uint8Array; /** The filament of each triangle, by its place in `InFilaments.hexes`; `rgb` has its colour then. */ of?: Uint8Array; /** Where it prints solid round its threads. */ solid?: SolidPlace[] }
/** What the parts are painted with, as for `paintLook`. `hexes`: the colour of each filament. */
export interface InFilaments { most: number; to: number[]; colours: string[]; painted: boolean; hand: HandNow; hexes: string[] }
export interface PartClean { /** The way it comes straight off, where nothing holds it on a flat face: loose pegs go along it. */ way?: Vec3; /** Where it catches along that one: the way beside it that is free (`PullCut.aside`). */ aside?: Vec3; /** A piece that hung on the rest by it alone went along (`cutOut`): skin of it that shows, mm2. */ cameMm2?: number; /** Of what was chosen by hand: skin that stays on the rest, as the part could not come off with it, mm2. */ leftMm2?: number; /** What was not chosen and went along, such as a band round the hair that held it: skin that shows, mm2. */ tookMm2?: number; /** Of what is seen of an open mouth from in front, the share that stays on the face in its colour. */ leftShare?: number; /** What was filled behind its lip, so that it is one piece, mm3. */ behindMm3?: number; filled: boolean; connectors: { kind: 'plug' | 'bars' | 'peg' | 'seat'; areaMm2: number; depthMm: number; holeMm: number; share: number; /** Pegs put where the body has room: how many. */ placed?: number; /** Where the cut found room for them (cleanup 27): the joint gets them. */ places?: PegPlace[]; /** The flat back of a small part: it sits in a shallow seat, or is glued on flat; that of an eye goes deep. */ flat?: 'seat' | 'glue' | 'deep'; /** Less deep than it was to be: the body has no more room. */ short?: boolean; /** The back leans by this, degrees. */ leanDeg?: number }[]; why: NoConnector | null; supportMm3: number | null; /** What points down when it stands on its connector, as `supportMm3` was estimated. */ down?: Vec3 | null; /** It got a flat seat to lie on. */ seat?: boolean; /** No way off was clean: a patch of what is seen is on the wrong part. */ torn?: true }
export interface ObjectCutData {
  cutCheck?: CutReport;
  /** `out`: the way an object comes out, null when that is not clear. The rest is what was left. `clean`: only when it was asked for. */
  parts: (PartData & { chosen: boolean; out: Vec3 | null; clean?: PartClean })[];
  /** What came loose with it was left on it. */
  joined?: true;
  seams?: Seams;
  seats?: Seat[];
  /** Something of the rest lies in front of what was chosen. Only known of a deeper cut. */
  blocked: boolean;
  /** Of filling and connecting: objects left as they were cut, as they lie in the surface; why nothing could be changed, in words. */
  unfilled?: number;
  /** How many of the objects that `unfilled` counts got a flat seat. */
  seated?: number;
  failed?: string | null;
  /** Of filling and connecting: a check newer than cleanup 1 held something back (`CleanSplit.safer`). */
  safer?: boolean;
  /** Of a split by colour: the colours that could not be cut out and stay with the rest, by their place in what was asked, and why. */
  /** Colours that could not be cut out: their place in the list asked for, why, and their colour as painted. */
  skipped?: { index: number; why: string }[];
}
/** `room`: the other parts that were changed, by the name they had. */
export interface RepairData { part: PartData; addedMm3: number; room: { from: string; part: PartData; removedMm3: number }[] }
/** One colour of the model. `share`: of its whole surface, `parts`: of the surface of each part. */
export interface Ink { hex: string; share: number; parts: Record<string, number> }
export interface BaseData { part: PartData; addedMm3: number; removedMm3: number }
/** `parts` are those with holes, `shapes` the pegs in the order of the joints, where they sit. `roomsMm3`: how much of each part is hollow. */
/** `magnets`, `discs` and `pulls`: as `Finished` in pegs.worker.ts has them. */
export interface PegData { parts: PartData[]; joints: PegJoint[]; shapes: TriMesh[]; built: { joint: number; on: number; shape: TriMesh }[]; holes: { joint: number; into: number; shape: TriMesh }[]; made: (JoinMade & { props?: true })[]; roomsMm3: (number | null)[]; magnets: MagnetJoint[]; discs: Disc[]; pulls: number[]; walls: FinishedPegs['walls']; eyes: EyeJoint[] }
/** The face of a cut for the sliders of a connector: which ways are right and up on it, and how far it reaches. */
export interface FaceShown { face: JoinFace; right: Vec3; up: Vec3; reach: [[number, number], [number, number]] }
const hexOf = (rgb: readonly number[]): string => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const faceShown = (face: JoinFace): FaceShown => ({ face, ...acrossOf(face.way), reach: reachOf(face) });
/** What was chosen by hand, by the names of the parts. `roomMm`: round a magnet. */
export interface ChosenJoints { /** `PegChoice.older`. */ older?: OlderJoints; shape?: PegShape; joints?: Record<string, JointChoice>; layout?: number; roomMm?: number; all?: import('./pegs.worker').JoinAll; /** Cuts that left a flat face with nothing on it, by the part that was cut (`FlatCut`), and the way the piece came off, where that is known. */ loose?: [string, Vec3 | null, number?, Vec3?][]; places?: PegPlace[]; /** The way each piece went as it was cut off, by its key and those it was cut from (`cutWays`). */ ways?: Record<string, Vec3>; /** What locked parts keep, by their names. */ locks?: Record<string, KeptJoints>; /** The joints that a connector made with the cut holds (`ownSeats`). */ seats?: [string, string][] }
type Mesh = TriMesh & { source: Int32Array; railRoots?: GridPart['railRoots'] };

let engine: Promise<Engine> | null = null, loaded: Engine | null = null;
/** The parts with holes for pegs and rooms inside, and the pegs, as long as they belong to the parts in view. */
let pegged: Finished | null = null;
let pegging: { end(): void } | null = null;
let lightening: { end(): void } | null = null;
/** The check before printing that is at work: it stops as soon as this is something else. */
let checking: object | null = null;
/** So long it goes on before it says how far it is, and hears that it is to stop, ms. */
const CHECK_TURN_MS = 80;
const LIGHTER_STOPPED = 'The model could not be made lighter, perhaps because that needs more memory than this browser gives. Nothing was changed.';
function olderByIndex(keys: string[], group: OlderJoints): NonNullable<ByHand['older']> {
  const pairs = keys.flatMap((a, i) => keys.slice(i + 1).flatMap((b, k): [number, number][] => isOlder(group, a, b) ? [[i, i + 1 + k]] : []));
  return { pairs, ...(group.layout !== undefined && { layout: group.layout }), ...(group.older && { older: olderByIndex(keys, group.older) }) };
}
/** What was chosen by hand for joints, by the two parts of each as they stand in `keys`. */
const byIndex = (keys: string[], { shape, joints = {}, layout, older, roomMm, all, places, ways, loose, locks, seats }: ChosenJoints): ByHand => ({
  ...(older && { older: olderByIndex(keys, older) }),
  ...(places && { places }),
  ...(ways && { apart: apartBy(keys, ways), keys }),
  ...(loose?.length && { loose: keys.flatMap((a, i) => keys.slice(i + 1).flatMap((b, k): [number, number, Vec3 | null, number?, Vec3?][] => { const cut = loose.find(([at]) => at === partedAt(a, b)); return cut ? [[i, i + 1 + k, cut[1], cut[2] ?? 24, cut[3]]] : []; })) }),
  ...(locks && { locked: keys.flatMap((k, part) => (locks[k] ? [{ ...locks[k], part }] : [])) }),
  ...(seats && { seats: seats.map(([a, b]): [number, number] => [keys.indexOf(a), keys.indexOf(b)]) }),
  ...(shape && { shape }),
  ...(all && { all }),
  ...(layout !== undefined && { layout }),
  ...(roomMm !== undefined && { roomMm }),
  joints: keys.flatMap((a, i) => keys.slice(i + 1).flatMap((b, k): ByHand['joints'] => { const o = joints[jointKey(a, b)];
    if (!isHand(o)) return o ? [[i, i + 1 + k, o]] : [];
    // The part that was chosen for the pins, or what was cut from it later.
    const { on, ...rest } = o, at = on === undefined ? -1 : [a, b].findIndex((q) => q === on || q.startsWith(`${on}.`));
    return [[i, i + 1 + k, { ...rest, ...(at >= 0 && { on: at ? i + 1 + k : i }) }]];
  })),
});
/** What a part has to pass along to go in, by its pegs, pins or taper, each as a peg as long as what goes in on both sides. */
const heldAlong = (j: PegJoint): { way: Vec3; lengthMm: number; apartMm?: number }[] => [...j.pegs, ...[...(j.posts ?? []), ...(j.pins ?? [])].map((p) => ({ way: axisOf(p), lengthMm: p.apartMm + 2 * p.lengthMm, apartMm: p.apartMm })), ...(j.taper ? [{ way: axisOf(j.taper), lengthMm: j.taper.apartMm + 2 * j.taper.shape.heightMm, apartMm: j.taper.apartMm }] : [])];
/** Work for a worker of its own beside this one, ended when it is done: measuring which magnets or whether filament fits. */
async function aside<T>(work: (api: Comlink.Remote<PegWorkerApi>) => Promise<T>): Promise<T> {
  const worker = new Worker(new URL('./pegs.worker.ts', import.meta.url), { type: 'module', name: 'magnets' });
  try {
    return await Promise.race([work(Comlink.wrap<PegWorkerApi>(worker)), new Promise<never>((_, fail) => { worker.onerror = () => fail(new Error('That could not be measured, perhaps because that needs more memory than this browser gives.')); })]);
  } finally {
    worker.terminate();
  }
}
/** A joining that was begun before it is asked for (`rejoinAhead`), and the very parts it is of. */
let ahead: { of: readonly Mesh[]; sizes: string; made: Promise<ReturnType<typeof rejoin> | null>; end(): void } | null = null;
function dropAhead(): void { ahead?.end(); ahead = null; }
const gapsOf = (gaps: string[][]): { before: Mesh; left: Mesh[] }[] => gaps.map(([before, ...left]) => ({ before: part(before!), left: left.map(part) }));
/** What a joining is of: its parts one after the other, with an end to each cut. */
const asJoined = (gaps: string[][], sizes: RejoinSizes): string => JSON.stringify([gaps.map((g) => g.length), sizes]);
const joinedOf = (whole: string, gaps: string[][]): Mesh[] => [part(whole), ...gaps.flatMap((g) => g.map(part))];
const sameAhead = (of: readonly Mesh[], sizes: string): boolean => !!ahead && ahead.sizes === sizes && ahead.of.length === of.length && ahead.of.every((m, i) => m === of[i]);
/** The workers that make supports of our own, kept while there are parts to look at: as many as are asked for at once. And what they made, by the shape of the part. */
interface Holder { api: Comlink.Remote<PegWorkerApi>; stopped: Promise<null>; busy: boolean; end(): void }
let holders: Holder[] = [];
const heldOf = new WeakMap<TriMesh, Partial<Record<Held, Mesh>>>();
const keepHeld = (mesh: Mesh, made: Partial<Record<Held, Mesh>>): void => { heldOf.set(mesh, { ...heldOf.get(mesh), ...made }); };
function holderNow(): Holder {
  const idle = holders.find((h) => !h.busy);
  if (idle) return idle;
  const worker = new Worker(new URL('./pegs.worker.ts', import.meta.url), { type: 'module', name: 'holding' });
  let stop!: () => void, fails!: (e: Error) => void;
  const stopped = new Promise<null>((resolve, reject) => { stop = () => resolve(null); fails = reject; }), mine: Holder = { api: Comlink.wrap<PegWorkerApi>(worker), stopped, busy: false, end: () => { worker.terminate(); holders = holders.filter((h) => h !== mine); stop(); } };
  stopped.catch(() => undefined);
  worker.onerror = () => { fails(new Error('A support could not be worked out, perhaps because that needs more memory than this browser gives.')); mine.end(); };
  holders.push(mine);
  return mine;
}
/** Null when it was stopped. */
async function holding<T>(work: (api: Comlink.Remote<PegWorkerApi>) => Promise<T>): Promise<T | null> {
  const mine = holderNow();
  mine.busy = true;
  try {
    return await Promise.race([work(mine.api), mine.stopped]);
  } finally {
    mine.busy = false;
  }
}
/** A part as it lies, for the room behind its seams. `turned`: it is laid to print, also when `down` is not known yet. `lay` and `support`: of what holds it, when it is saved with that. */
export interface ToRoom { key: string; turned: boolean; down?: Vec3; held?: Held; lay?: Lay; support?: TriMesh; /** That support is to touch it only, so it is saved without; with it where they cannot be told apart. */ loose?: boolean }
export type RoomStage = { what: 'room'; done: number; of: number };
/** The parts that have room behind their seams, as they were asked for last, and what that was made from. */
interface Roomy { held: Held | undefined; /** The part as it was cut. */ plain: Mesh; base: Mesh; mesh: Mesh; rooms: Rooms; asked: string; others: readonly Mesh[] }
let roomed = new Map<string, Roomy[]>();
const roomyOf = (key: string, held: Held | undefined, base: Mesh | undefined): Roomy | undefined => roomed.get(key)?.find((r) => r.held === held && r.base === base);
let rooming: { end(): void } | null = null;
/** So many parts get their room at once, each in a worker of its own: large ones need memory. */
const ROOM_LANES = (({ hardwareConcurrency: n = 1, deviceMemory: gb = 8 }: { hardwareConcurrency?: number; deviceMemory?: number }) => (gb < 8 || n < 6 ? 1 : 2))(globalThis.navigator ?? {});
/** The part as it was cut, when it was finished since. */
const plainOf = (key: string, mesh: Mesh): Mesh | null => { const plain = part(key); return plain === mesh ? null : plain; };
/** The joints of cuts, but for those that a ball eye took the place of: its socket has the room it needs. */
const pairsHere = (keys: readonly string[], seats: readonly Seat[]): Pair[] => { const at = [...(pegged?.parts.keys() ?? [])], balls = (pegged?.eyes ?? []).filter((e) => e.made && e.ballMm).map((e) => e.parts.map((i) => at[i]!)); return pairsNow(keys, seats).filter((p) => !balls.some((two) => two.includes(keys[p.goes]!) && two.includes(keys[p.stays]!))); };
/** An eye that became a ball: the way it comes out, straight away from its socket. */
const ballWay = (key: string): Vec3 | undefined => { const at = [...(pegged?.parts.keys() ?? [])]; return (pegged?.eyes ?? []).find((e) => e.made && !!e.ballMm && at[e.eye] === key)?.way; };
const isBall = (key: string): boolean => !!ballWay(key);
const shapeOf = (key: string, finished: boolean): Mesh => (finished && pegged?.parts.get(key)) || part(key);
/** The clean colours of the parts (`partPaint.ts`): asked for with whatever shows or saves them, and never put into the parts. */
const partPaint = new PartPaint((key) => part(key), async () => { const rgb = await (triangleColours ??= coloursByTriangle()); return rgb && { rgb, mixed: mixedTriangles }; });
/** A mesh as it is shown: with clean colours, else itself (`PartPaint.over`). */
type Shown = (key: string, mesh: Mesh, moved?: boolean) => Mesh;
/** What a part was made of for its file, with the triangles of the model it names and not those it is shown like; `of`: which of its triangles each one was, missing when they are the same. `base`: that before it got room behind its seams. */
interface Was { mesh: Mesh; of?: Int32Array; base?: Mesh }
/** A part as it goes into a file. */
interface Saved { mesh: Mesh; positions: Float32Array; was: Was }
/** `mesh`: `was` as it is shown and lies. */
function closed(mesh: Mesh, was: Was): Saved {
  const saved = asSaved(mesh);
  if (saved === mesh) return { mesh, positions: mesh.positions, was };
  // Some triangles went: numbered, so that each of the others still knows which one it was.
  const { source: of, ...rest } = asSaved({ ...mesh, source: Int32Array.from(mesh.source, (_, t) => t) });
  return { mesh: { ...rest, source: of.map((t) => (t < 0 ? -1 : mesh.source[t]!)) }, positions: rest.positions, was: { ...was, of } };
}
/** Never without a word: a part that gives room was asked for in a form that this was not made for. */
function snug(key: string): void {
  if (roomed.get(key)?.some((r) => r.plain === part(key))) throw new Error('The room behind the seams of a part is not worked out for the way it is saved now. Try again.');
}
/** A part as it is saved: as it lies, with what holds it, and with the room behind its seams that was made for just this shape as it lies now. */
function toSave({ key, lay, held }: globalThis.Pick<ToSave, 'key' | 'lay' | 'held'>, finished: boolean, shown: Shown = (_, m) => m): Saved {
  const own = finished ? pegged!.parts.get(key)! : part(key), made = held ? heldOf.get(own)?.[held] : own;
  if (!made) throw new Error('The support of a part is not worked out yet. Try again.');
  const roomy = roomyOf(key, held, made);
  if (!roomy) snug(key);
  const mesh = roomy?.mesh ?? made, as = shown(key, mesh, !!held);
  return closed(!held && lay ? { ...as, positions: laid(as.positions, lay) } : as, { mesh, ...(roomy && { base: made }) });
}
/** How a part with what holds it got onto the plate: `lay` puts its middle over the origin, but it was made beside that. */
function layHeld({ positions: p }: Mesh, lay: Lay): globalThis.Pick<Lay, 'turn' | 'move'> {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const k = i % 3; min[k] = Math.min(min[k]!, p[i]!); max[k] = Math.max(max[k]!, p[i]!); }
  return { turn: lay.turn, move: [lay.move[0] + (min[0]! + max[0]!) / 2, lay.move[1] + (min[1]! + max[1]!) / 2, lay.move[2] + min[2]!] };
}
/** A part and its support as two objects; null: they have to stay one. */
/** A part as it lies, without support of ours and without room behind its seams, whatever is made of it: what support is painted on. With that support as it was made. */
function bareOf(key: string, finished: boolean, support: TriMesh, lay: Lay): { mesh: Mesh; support: TriMesh } {
  const own = shapeOf(key, finished), { mesh, positions } = closed({ ...own, positions: laid(own.positions, lay) }, { mesh: own });
  return { mesh: { ...mesh, positions }, support: connect({ positions: laid(support.positions, lay), indices: support.indices }) };
}
/** That support without what stands below red. The same one when nothing does; null when nothing is left. */
function clearedOf(e: Engine, { mesh, support }: ReturnType<typeof bareOf>, marks: Marks): TriMesh | null {
  const red = redOn(mesh, marks);
  return red.length ? clearBelow(e, support, mesh, red, { besideMm: cradleDefaults.redMm, firstLayerMm: standDefaults.sizes.firstLayerMm }) : support;
}
function looseOf(e: Engine, { mesh, positions, was }: Saved, loose: TriMesh, lay?: Lay): (Saved & { beside: TriMesh }) | null {
  const turned = connect({ positions: lay ? laid(loose.positions, lay) : loose.positions.slice(), indices: loose.indices });
  // Numbered, so that each triangle still knows which one it was: what was painted by hand goes along.
  const made = looseHold(e, { ...mesh, positions, source: Int32Array.from(mesh.source, (_, t) => t) }, turned, { ...looseHoldDefaults, padMm: propDefaults.sizes.padMm, firstLayerMm: standDefaults.sizes.firstLayerMm });
  if (!made) return null;
  const of = made.mesh.source;
  return { mesh: { ...made.mesh, source: of.map((t) => (t < 0 ? -1 : mesh.source[t]!)) }, positions: made.mesh.positions, beside: made.support, was: { ...was, of: was.of ? of.map((t) => (t < 0 ? t : was.of![t]!)) : of } };
}
function dropPegs(): void {
  pegging?.end();
  pegging = pegged = null;
}
let file: ModelFile | null = null;
let look: Look | undefined;
let missing = false;
/** The one picture of the model as it came, until its colours are asked for. */
let onlyPicture: { bytes: Uint8Array; mime: string } | null = null;
/** Red, green and blue of every triangle of the file. */
let triangleColours: Promise<Uint8Array | null> | null = null;
/** How the last part asked for with an automatic connector came off, for the same one asked for without (`cutOnce`). */
let pulledLast: { mesh: Mesh; asked: string; off: ReturnType<typeof pullOf> } | null = null;
/** 1 for each triangle of the file that has several colours on it. Known once its colours are. */
let mixedTriangles: Uint8Array | null = null;
/** Of each of those the colour on it that is furthest from its own (`triangleColours`): what it shows a line of beside a seam. */
let strayColours: Uint8Array | null = null;
/** The picture of the model that is open, read, once its colours were asked for: the colours are fixed along it. */
let readPicture: { width: number; height: number; data: Uint8ClampedArray } | null = null;
/** The file's triangles at their place in mm: what colours are looked up in. */
let placed: TriMesh | null = null;
// Child keys follow the cut tree. All steps on a piece use its original coordinates.
const parts = new class extends Map<string, Mesh> {
  override set(key: string, mesh: Mesh): this {
    const dot = key.lastIndexOf('.');
    if (dot >= 0 && !mesh.railRoots) {
      const roots = this.get(key.slice(0, dot))?.railRoots;
      if (roots) mesh.railRoots = roots;
    }
    return super.set(key, mesh);
  }
}();
/** The parts from before a plan is cut, until all of it is through (`holdParts`). */
let heldParts: Map<string, Mesh> | null = null;
/** What had the name that the model made ready or lighter took: Redo may still want it when that is stopped at the last moment (`takeBack`). */
let stoodThere: { key: string; mesh: Mesh | undefined } | null = null;
const putUnder = (key: string, mesh: Mesh): void => { stoodThere = { key, mesh: parts.get(key) }; parts.set(key, mesh); };
/** The parts of other splits of the model, by the names they were put by under. */
const byName = new Map<string, Map<string, Mesh>>();
/** What is being told of a split just now. */
let telling: object | null = null;
const thinOf = new WeakMap<TriMesh, number>(), PLAIN_COLOURS = splitterDefaults.filaments.most;
/** The skin of a part for drawing seams on, with and without grooves drawing the path. */
const seamSkins = new WeakMap<Mesh, Map<boolean, SeamSkin>>();
function seamSkinOf(key: string, groove: boolean): SeamSkin {
  const mesh = part(key);
  let known = seamSkins.get(mesh);
  if (!known) seamSkins.set(mesh, (known = new Map()));
  let skin = known.get(groove);
  if (!skin) known.set(groove, (skin = seamSkin(mesh, { ...SEAM_SIZES, ...splitterDefaults.seam, ...(groove ? {} : { groove: 0 }) })));
  return skin;
}
/** The edges of each part a line can snap to: its grooves, and the borders of the colours it is painted in. */
const edgesKnown = new WeakMap<Mesh, Promise<EdgeMarks>>();
async function edgesOf(key: string): Promise<{ skin: SeamSkin; marks: EdgeMarks }> {
  const mesh = part(key), skin = seamSkinOf(key, false);
  let marks = edgesKnown.get(mesh);
  if (!marks) {
    edgesKnown.set(mesh, (marks = marksOf(mesh, skin)));
    // One that failed is tried again the next time.
    marks.catch(() => edgesKnown.delete(mesh));
  }
  return { skin, marks: await marks };
}
async function marksOf(mesh: Mesh, skin: SeamSkin): Promise<EdgeMarks> {
  const rgb = await (triangleColours ??= coloursByTriangle()), D = splitterDefaults;
  let paint: Uint8Array | null = null, lab: ArrayLike<number> = [];
  if (rgb && placed) {
    const { of, colours } = paletteOf(placed, rgb, D.filaments.most);
    lab = labOf(Uint8Array.from(colours.flatMap((c) => c.rgb)));
    paint = withoutSpecks(skin, Uint8Array.from(skin.source, (t) => { const s = mesh.source[t]!, f = Math.max(s, likeOf(s)); return f < 0 ? 255 : of[f]!; }), D.project.leastPatchMm2);
  }
  return edgeMarks(skin, paint, (a, b) => Math.min(1, Math.hypot(lab[3 * a]! - lab[3 * b]!, lab[3 * a + 1]! - lab[3 * b + 1]!, lab[3 * a + 2]! - lab[3 * b + 2]!) / D.snap.differFull));
}
/** The main colours on a part, by their number; null when it has none. Kept for the part that is worked on. */
let paintedOn: { mesh: Mesh; paint: Uint8Array | null } | null = null;
async function paintOn(mesh: Mesh): Promise<Uint8Array | null> {
  if (paintedOn?.mesh === mesh) return paintedOn.paint;
  const rgb = await (triangleColours ??= coloursByTriangle()), D = splitterDefaults;
  let paint: Uint8Array | null = null;
  if (rgb && placed) {
    const { of } = paletteOf(placed, rgb, D.filaments.most);
    paint = withoutSpecks(mesh, Uint8Array.from(mesh.source, (s) => { const f = Math.max(s, likeOf(s)); return f < 0 ? 255 : of[f]!; }), D.project.leastPatchMm2);
  }
  paintedOn = { mesh, paint };
  return paint;
}
/**
 * The legs of a line, from dot to dot, that something stands in the way of; those in `behind` go behind it: then the line is given in the bend
 * of the skin there. `at`: which point of the line each dot is.
 */
function pastFront(skin: SeamSkin, line: readonly Vec3[], at: readonly number[], closed: boolean, behind: readonly number[]): { line: Vec3[]; over: NonNullable<SeamData['over']>; tops: Vec3[]; covered: Vec3[]; /** For each point of the line, whether it goes by the skin from there. */ by: (LineBy | null)[]; /** Where a point of the line as it was is now. */ now: (i: number) => number } {
  const face = facing(skin), out: Vec3[] = line.slice(0, at[0] ?? 0), over: NonNullable<SeamData['over']> = [], tops: Vec3[] = [], covered: Vec3[] = [], by: (LineBy | null)[] = out.map(() => null), moved: { from: number; to: number; at: number; count: number }[] = [];
  at.forEach((from, leg) => {
    const last = leg === at.length - 1, to = last ? (closed ? line.length : from) : at[leg + 1]!, a = line[from]!, b = last ? line[at[0]!]! : line[to]!, own = line.slice(from, to), on = behind.includes(leg);
    const o = !last || closed ? climbsOver(skin.tree, a, b, face(a), face(b), splitterDefaults.goesBehind) : null, put = o && on ? o.shown.slice(0, -1) : own;
    if (o) over.push({ leg, on, from: out.length + (on ? o.from : 0), to: out.length + (on ? o.to : own.length), deepMm: 2 + Math.max(o.riseMm, Math.hypot(...o.shown[o.from]!.map((v, k) => v - o.shown[o.to]![k]!))) });
    if (o && on) { tops.push(o.skin[o.top]!); covered.push(...o.on.map((i) => o.skin[i]!)); }
    moved.push({ from, to, at: out.length, count: put.length });
    out.push(...put);
    const mm = splitterDefaults.goesBehind.reachShare * Math.hypot(...a.map((v, k) => v - b[k]!));
    by.push(...put.map((_, i) => (o && on ? { mm, out: o.out[i]! } : null)));
  });
  if (!closed) out.push(...line.slice(at.at(-1) ?? 0));
  return { line: out, by, over, tops, covered, now: (i) => { const m = moved.filter((q) => q.from <= i).at(-1); return m ? m.at + (m.count === m.to - m.from ? i - m.from : Math.min(m.count, Math.round(((i - m.from) * m.count) / Math.max(1, m.to - m.from)))) : i; } };
}
/** Which point of a line through dots each of them is, one after the other. */
function dotPlaces(line: readonly Vec3[], dots: readonly Vec3[]): number[] {
  let from = 0;
  return dots.map((d, k) => {
    let best = from, least = Infinity;
    for (let i = from; i < line.length - (dots.length - 1 - k); i++) { const e = Math.hypot(...d.map((v, c) => v - line[i]![c]!)); if (e < least) { least = e; best = i; } }
    from = best + 1;
    return best;
  });
}
/** The ways over the skin of a part from one dot to the next, along an edge where one leads there, by where the two lie: with one more dot only one of them is new. */
const legsKnown = new WeakMap<SeamSkin, Map<string, { drawn: readonly Vec3[]; led: readonly Vec3[] }>>();
const legsOf = (skin: SeamSkin, marks: EdgeMarks, dots: readonly Vec3[], as: 'drawn' | 'led' = 'led'): ((i: number) => readonly Vec3[]) => { const way = wayOn(skin, marks, as); return (i) => way(dots[i]!, dots[(i + 1) % dots.length]!); };
function wayOn(skin: SeamSkin, marks: EdgeMarks, as: 'drawn' | 'led' = 'led'): WayBetween {
  const legs = legsKnown.get(skin) ?? new Map<string, { drawn: readonly Vec3[]; led: readonly Vec3[] }>(), sizes = { ...SEAM_SIZES, ...splitterDefaults.seam, groove: 0, towards: true };
  legsKnown.set(skin, legs);
  return (...ends) => {
    const key = ends.join();
    let leg = legs.get(key);
    if (!leg) {
      if (legs.size >= 500) legs.clear();
      const drawn = seamThrough(skin, ends, false, sizes).points;
      legs.set(key, (leg = { drawn, led: edgeLeg(skin, marks, drawn, splitterDefaults.snap) }));
    }
    return leg[as];
  };
}
/** Which call of `readyEdges` goes on, and how long it works at a time, ms. */
let readying = 0;
const READY_MS = 25;
/** What `seamThrough` drew between two dots of a part before: while one dot of a closed loop is moved only the two beside it are new. */
const threadsKnown = new WeakMap<SeamSkin, KnownLegs>();
function threadsOf(skin: SeamSkin): KnownLegs {
  let known = threadsKnown.get(skin);
  if (!known || known.size >= 500) threadsKnown.set(skin, (known = new Map()));
  return known;
}
/** `at`: where the dots lie on a line that was snapped to edges, x, y, z one after the other. */
export interface SeamData { line: Float32Array; closed: boolean; flat: boolean; plane: Plane | null; unevenMm: number; lengthMm: number; at?: Float32Array; /** While a dot is dragged only the line is new: what is told by its points waits for the rest. */ live?: true; /** Second edges that are as good as the one the line took. */ others?: OtherEdge[]; /** Stretches of the line, by its points, where it is not sure (`others`) or where a cut would come out ragged. */ unsure?: { from: number; to: number; ragged: boolean }[]; /** Legs of it, by the dot they begin at, where something stands in the way; `on`: the line goes behind that. `from`, `to`: the covered stretch, by its points. */ over?: { leg: number; on: boolean; from: number; to: number; /** What stands there reaches so far out or across, about, mm. */ deepMm: number }[] }
/** A dot as it was put down, and where it lies on the line that is on the edges; null where that is not known yet. */
export interface DotPlace { dot: Vec3; on: Vec3 | null }
/** A second edge beside a line, and the dots that put the line on it: they take the place of the dots from `from` up to and without `to`. */
export interface OtherEdge { line: Float32Array; dots: Vec3[]; from: number; to: number }
/** A drawn loop made tidy: its new dots, and the share of it that lies on an edge of the model. */
export interface TidyLoop { dots: Vec3[]; onEdge: number; /** Which of its legs go behind something, by the dot they begin at. */ behind: number[] }
/** A cut along a seam that is not flat: the parts as after any cut, largest first; the piece that came off, the flat floor it stands on and what then points down. */
export interface SeamCutData extends CutData { piece: string; plane: Plane; down: Vec3; floorMm2: number; depthMm: number; seamOffMm: number }

const ready = (): Promise<Engine> => (engine ??= loadEngine(wasmUrl).then((e) => (loaded = e)));

/** What helps when a split is too large: a straight cut, which is never refused, or a model with fewer triangles (not a smaller size). */
const SMALLER = 'Try cutting it straight into smaller parts first, or use a simpler copy of the model with less detail.';
/** The library is full: only ending its worker gives the memory back, and closing the model does that. */
export const FULL = 'The Splitter has used all the memory the browser gives it. Save your work, then close the model and open it again.';
export type HeavyStep = keyof typeof splitterDefaults.memory.bytesPerTriangle | 'enhance';
/**
 * Refuses a step before it starts, in words, when the cutting library would need more memory than is safe in a browser: the page would
 * close, or the library fail half way (CX-35g). `heldBytes`: what the library holds now; `triangles`: of the part. No solid lives from
 * one step to the next, so a step reuses what the library holds and makes it larger only by what it needs beyond that (a split by
 * colour done again, or a split at the joints after it, left the library as large as it was: worker.memory.test.ts). Enhance is
 * refused only when the library is already full: it needs next to nothing of it.
 */
export function roomFor(heldBytes: number, triangles: number, step: HeavyStep): void {
  const { mostBytes, bytesPerTriangle } = splitterDefaults.memory;
  if (heldBytes > mostBytes) throw new Error(FULL);
  if (step === 'enhance' || bytesPerTriangle[step] * triangles <= mostBytes) return;
  throw new Error(`${step === 'colour' ? 'This model is too large to split by color' : step === 'divide' ? 'This part is too large to divide' : step === 'lighten' ? 'This model is too large to make lighter' : 'This part is too large to split off this way'} in the browser. ${SMALLER}`);
}

const part = (key: string): Mesh => {
  const m = parts.get(key);
  if (!m) throw new Error('This part is no longer there.');
  return m;
};
/** The way a whole model faces: told once, by the first look at its parts, plan, or cut. */
const fronts = new WeakMap<Mesh, Promise<Vec3>>(), faces = (mesh: Mesh, front: Vec3 | Promise<Vec3>): void => { if (!fronts.has(mesh)) fronts.set(mesh, Promise.resolve(front)); };
/** The model a part was cut from, for the names of what is on that part: undefined for a model that is whole, or when it is not known any more. */
const figureOf = async (key: string): Promise<WholeFigure | undefined> => {
  const from = key.includes('.') ? parts.get(key.split('.')[0]!) : undefined;
  if (!from) return undefined;
  if (!fronts.has(from)) faces(from, tools.facing(from));
  return wholeFigure(from, await fronts.get(from)!);
};

/** The part being looked at, kept ready: moving the cut then only costs the cut. */
let cutter: { mesh: Mesh; tool: Cutter } | null = null;
function dropCutter(): void {
  cutter?.tool.dispose();
  cutter = null;
}
/** Of places that changed a little, those nearest to the wanted ones; one that is no longer there is left out. Null when none is left. */
function nearestSpots(wanted: readonly Spot[], places: readonly Spot[]): number[] | null {
  const found = new Set<number>();
  for (const w of wanted) {
    const far = places.map((p, i) => (found.has(i) ? Infinity : Math.hypot(...p.centre.map((v, k) => v - w.centre[k]!)) + Math.abs(p.reachMm - w.reachMm))), at = far.indexOf(Math.min(...far));
    if (at >= 0 && far[at]! < Math.max(1, w.reachMm)) found.add(at);
  }
  return found.size ? [...found] : null;
}
async function cutterOf(key: string): Promise<Cutter> {
  const engine = await ready(), mesh = part(key);
  if (cutter?.mesh === mesh) return cutter.tool;
  dropCutter();
  const tool = new Cutter(engine, mesh);
  cutter = { mesh, tool };
  return tool;
}

/** The few colours of the model that is open, worked out once for each number of them. */
let palettes: { of: Mesh; by: Map<number, Palette> } | null = null;
/** `bare`: a file without colours is gray for what is painted over it, also while its picture is missing. */
async function paletteNow(most: number, bare = false): Promise<Palette | null> {
  const rgb = await (triangleColours ??= coloursByTriangle());
  if (!placed || !file || (!rgb && (bare ? file.coloured : look || missing))) return null;
  // A file without any colours prints in one filament, as in the list of several files. One whose picture is missing waits for it.
  if (!rgb) { const c = parseInt(sheetDefaults.noColour.slice(1), 16); return { colours: [{ rgb: [c >> 16, (c >> 8) & 255, c & 255], share: 1 }], of: new Uint8Array(file.indices.length / 3) }; }
  if (palettes?.of !== placed) palettes = { of: placed as Mesh, by: new Map() };
  let p = palettes.by.get(most);
  if (!p) palettes.by.set(most, (p = paletteOf(placed, rgb, most, undefined, splitterDefaults.filaments.paint.whites, splitterDefaults.filaments.paint.details)));
  return p;
}
/** What was put on a part by hand (`paintWork.ts`). */
const coated = (key: string, hand: HandNow): Coated | null => coatsOfPart(part(key), hand[key], (k) => parts.get(k));
/**
 * What the check before printing goes by to tell a piece of another color: the clean colors as they are shown, and over them the filaments,
 * once any were chosen (`print`). Null: not looked for, as each part is printed in one filament.
 */
export type CheckColors = { clean: ColourAsk | null; print: InFilaments | null } | null;
/** The filament chosen for each triangle of a part. `to`: the filament of each of the `colours` that `inks` gives. `from`: the part as it is, or finished. What was put on by hand lies over them, by the triangles of `from`. */
async function inksIn(most: number, to: readonly number[], colours: readonly string[], hand: HandNow): Promise<(key: string, from: Mesh, was: Was) => Filaments> {
  const palette = await paletteNow(most, true), put = handInks(hand);
  if (!palette) throw new Error('This file has no colors.');
  const hexes = palette.colours.map((c) => hexOf(c.rgb)), place = (h: string): number => { const i = colours.indexOf(h); return i < 0 ? 0 : to[i]!; }, filamentOf = hexes.map(place), handTo = put.map(({ id }) => place(id));
  if (filamentOf.includes(undefined as never) || handTo.includes(undefined as never) || !colours.every((h) => hexes.includes(h) || put.some((i) => i.id === h))) throw new Error('The colors have changed. Try again.');
  return (key, from, was) => {
    const c = coated(key, hand), held = coatsAsSaved(from, coatsOnFinished(part(key), c, from, from !== part(key) && isBall(key)), was.base ?? was.mesh), on = was.base ? coatsOnRoomy(was.base, held, was.mesh) : held, of = was.of && on ? Uint8Array.from(was.of, (t) => (t < 0 ? 0 : on[t]!)) : on;
    return { palette, filamentOf, coat: c && of && { of, to: placesOf(c.coats, put).map((i) => handTo[i] ?? 0) } };
  };
}
/** The filaments as they go into a file: specks take the one round them, small details stay. `saved`: the part as it lies in the file, in its clean colours. */
async function printsIn(...ask: Parameters<typeof inksIn>): Promise<(key: string, from: Mesh, saved: Mesh, painted: boolean, was: Was) => ReturnType<typeof filamentsOn>> {
  const by = await inksIn(...ask);
  return (key, from, saved, painted, was) => filamentsOn(saved, by(key, from, was), painted, splitterDefaults.project.leastPatchMm2);
}
/** A click or a stroke with a filament. `area`: skin of one colour that hangs together; `stripe`: up to the grooves round it, `turns` every other one of a ring too. */
export type PaintAsk = { tool: 'part' } | ({ eye: Vec3; ways: Vec3[]; cut?: CutAway | undefined } & ({ tool: 'area'; most: number; clean?: ColourAsk | null } | { tool: 'stripe'; leastMm: number; turns: boolean; sizes: TouchSizes } | { tool: 'brush'; radiusMm: number; stays: { leastMm: number } | null; sizes: TouchSizes }));
export interface PaintLook { key: string; of: Uint8Array; main: number }
async function skinFound(key: string, ask: PaintAsk, hand: HandNow): Promise<Uint8Array | null> {
  const mesh = part(key);
  if (ask.tool === 'part') return new Uint8Array(mesh.source.length).fill(1);
  const mark = api.touchMark(key, ask.eye, ask.ways, ask.tool === 'brush' ? ask.radiusMm : null, null, ask.cut), spot = mark?.lines[0]?.[0], at = spot ? nearestTo(mesh, spot) : -1;
  if (!mark || at < 0) return null;
  // The face of a cut has the filament that the part has most of.
  if (mesh.source[at] === -1 && ask.tool !== 'brush') return null;
  if (ask.tool === 'area') { const p = await paletteNow(ask.most, true); return p && areaAt((await partPaint.over(ask.clean))(key, mesh), p, coated(key, hand)?.of ?? null, at); }
  const { mostMm2 } = splitterDefaults.heal, bare = (on: Uint8Array): Uint8Array => on.map((v, t) => (v && mesh.source[t] !== -1 ? 1 : 0));
  if (ask.tool === 'stripe') {
    const m = fitted(mesh, { ...mark, fill: ask.leastMm }, (l, fine, raised) => platesFor(mesh, l, ask.sizes, fine, raised), ask.sizes.fill, splitterDefaults.thinShapes), plates = platesFor(mesh, m.fill!, ask.sizes, m.fine, !!m.raised), its = sizesFor(ask.sizes.fill, m), on = plateAt(mesh, plates, at, its).on;
    // The others of its ring that have the same turn, whatever they are painted: their colours do not count here.
    if (ask.turns) { const shape = touchedFrom.get(mesh) ?? mesh; for (const s of stripesFrom(shape, plates, nearestTo(shape, spot!), () => 0.5, its.stripes)) if (s.first && s.triangle >= 0) { const t = shape === mesh ? s.triangle : nearestTo(mesh, centreOf(shape, s.triangle)); plateAt(mesh, plates, t, its).on.forEach((v, i) => { if (v) on[i] = 1; }); } }
    return bare(on);
  }
  const inside = ask.stays && staying(mesh, mark, ask.stays.leastMm, (l, fine, raised) => platesFor(mesh, l, ask.sizes, fine, raised), ask.sizes.fill, splitterDefaults.thinShapes, mostMm2);
  if (inside) return bare(strokeInside(mesh, inside, platesFor(mesh, inside.fill!, ask.sizes, inside.fine, !!inside.raised), sizesFor(ask.sizes.fill, inside), mostMm2));
  const on = under(mesh, neighboursOf(mesh.indices, mesh.positions.length / 3), mark, 0);
  // A brush narrower than a triangle still paints the one it is on.
  if (!on.some(Boolean)) on[at] = 1;
  return bare(on);
}
const centreOf = ({ positions: p, indices: x }: Mesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;

/** The last check of the opened model, so that it is not made twice. */
const checked = new WeakMap<Mesh, ReturnType<typeof checkMesh>>();
/** The objects on the part being looked at. Worked out once, the first time one is asked for. */
/** The colour of each triangle of a part, from the file: two corners of the same paint win at a hard edge. */
function localColours(mesh: Mesh, rgb: Uint8Array): Uint8Array {
  const local = new Uint8Array(mesh.indices.length);
  mesh.source.forEach((s, t) => {
    const from = Math.max(s, likeOf(s));
    if (from < 0) return;
    local.set(rgb.subarray(3 * from, 3 * from + 3), 3 * t);
    // Two vertices of the same paint win. Averaging across a hard
    // boundary invents a thin stripe of an entirely new colour.
    if (look && 'colours' in look) {
      const { colours } = look, { indices } = file!;
      for (let j = 0; j < 3; j++) {
        const a = 3 * indices[3 * from + j]!, b = 3 * indices[3 * from + (j + 1) % 3]!;
        if (colours[a] === colours[b] && colours[a + 1] === colours[b + 1] && colours[a + 2] === colours[b + 2]) {
          local.set(colours.subarray(a, a + 3), 3 * t);
          break;
        }
      }
    }
  });
  return local;
}
/** The colours of the model as it was opened, for the jobs that make it ready. `lost`: it has some, and they could not be read. */
async function paintOf(): Promise<{ paint: ReadyPaint | null; lost: boolean }> {
  const rgb = await (triangleColours ??= coloursByTriangle());
  return { paint: rgb && !missing ? { rgb, mixed: mixedTriangles, ...(readPicture && look && 'uv' in look && placed && { picture: { ...readPicture, uv: look.uv, on: { positions: placed.positions, indices: placed.indices } } }) } : null, lost: missing || (!!look && !rgb) };
}
/** Models whose colours were fixed: a plan goes by the colours as they came (`liesUpon`). */
const fixed = new WeakSet<Mesh>();
/** The last plan by shape and colour, for more or fewer parts of it. */
let shaped: { key: string; plan: ShapePlan; /** The same figure with every colour a part, once that was asked for one of its parts. */ every?: ShapePlan } | null = null;
/** That plan, worked out once. */
function everyPlan(): ShapePlan {
  const { plan } = shaped!;
  if (plan.figure.every) return plan;
  const figure = shaped!.every?.figure ?? everyColour(plan.mesh, near(plan.mesh), plan.figure, plan.colours, plan.sizes.every, plan.sizes, plan.many), { shown, mesh } = plan;
  if (shaped!.every) return shaped!.every;
  const on = shown === mesh ? null : liesOn(shown, mesh);
  return (shaped!.every = { ...plan, figure, shownOf: () => (on ? Int32Array.from(on, (t) => (t < 0 ? -1 : figure.of[t]!)) : figure.of), made: new Map(), pieces: new Map() });
}
/**
 * What a model made ready was before its colours were fixed and it was made lighter. A plan of the parts is made on that and carried over: both
 * leave the shape, but each line and limb is found by the triangles, and with others the same figure came apart otherwise (CX-62).
 */
const planned = (() => {
  const known = new WeakMap<Mesh, Mesh | (() => Mesh)>(), lent = new WeakMap<Mesh, ReadonlyMap<number, number>>();
  return {
    /** Where the triangles of this model have their colors from, when they have numbers of their own (`ownNumbers`). */
    lent: (mesh: Mesh): ReadonlyMap<number, number> | undefined => lent.get(mesh),
    get(mesh: Mesh): Mesh | undefined { const is = known.get(mesh), made = typeof is === 'function' ? is() : is; if (made) known.set(mesh, made); return made; },
    /** `later`: worked out when a plan asks for it. */
    set: (mesh: Mesh, later: Mesh | (() => Mesh), from?: ReadonlyMap<number, number>): void => { known.set(mesh, later); if (from) lent.set(mesh, from); },
    has: (mesh: Mesh): boolean => known.has(mesh),
  };
})();
/** The colours of the model that is open, as touching them up by hand needs them. */
let touchPaint: Promise<HealPaint | null> | null = null;
const paintToTouch = (sizes: HealSizes): Promise<HealPaint | null> => (touchPaint ??= paintOf().then(({ paint }) => paint && placed && healPaint(placed, paint, sizes)));
/** Colours only: the shape is that of the part it was before, so a click finds its place on the same tree. */
const touchTrees = new WeakMap<Mesh, TriTree>(), touchedFrom = new WeakMap<Mesh, Mesh>();
function touchTree(mesh: Mesh): TriTree {
  const from = touchedFrom.get(mesh) ?? mesh;
  let tree = touchTrees.get(from);
  if (!tree) touchTrees.set(from, (tree = new TriTree(from.positions, from.indices)));
  return tree;
}
/** What a cut costs on each part's skin, for the places of a grid: worked out once. */
const gridLooks = new WeakMap<Mesh, GridLook>();
async function gridLook(mesh: Mesh, sizes: GridPlaceSizes): Promise<GridLook> {
  const had = gridLooks.get(mesh), look = had ?? lookFor(mesh, await paintToTouch(touchSizes()), sizes);
  if (!had) gridLooks.set(mesh, look);
  return look;
}
/** The grooves of the model, and the areas between them for each depth that was asked for: worked out once, on the shape as it was before any colour was changed. */
const grooves = new WeakMap<Mesh, Map<number, { all: Grooves; by: Map<number, Plates>; raised: Map<number, Plates> }>>();
function platesFor(mesh: Mesh, leastMm: number, sizes: TouchSizes, fine = 1, raised = false): Plates {
  const from = touchedFrom.get(mesh) ?? mesh;
  let each = grooves.get(from);
  if (!each) grooves.set(from, (each = new Map()));
  let known = each.get(fine);
  if (!known) each.set(fine, (known = { all: groovesOf(from, finer(sizes.fill, fine)), by: new Map(), raised: new Map() }));
  const by = raised ? known.raised : known.by;
  let plates = by.get(leastMm);
  if (!plates) by.set(leastMm, (plates = raised ? shapesOf(known.all, leastMm) : platesOf(known.all, leastMm, sizes.fill)));
  return plates;
}
/** A mark as it is made and kept: on a shape too thin for the usual grooves, or on a bit that is no patch of its own, it goes by that shape (within.ts). */
function fitMark(mesh: Mesh, paint: HealPaint, m: HealMark, sizes: TouchSizes, stays: boolean): HealMark {
  const { heal: { mostMm2 }, fill: { depthsMm, usual }, thinShapes: thin } = splitterDefaults, plates = (least: number, fine?: number, raised?: boolean): Plates => platesFor(mesh, least, sizes, fine, raised), least = depthsMm[usual]!;
  if (m.fill !== undefined) return fitted(mesh, m, plates, sizes.fill, thin);
  if (m.radiusMm !== undefined) return (stays && staying(mesh, m, least, plates, sizes.fill, thin, mostMm2)) || m;
  const r = healFind(mesh, paint, m, sizes);
  return (r.ok ? inPattern(mesh, paint, m, r, least, plates, sizes.fill, thin) : r.why === 'large' && onShape(mesh, paint, m, least, plates, sizes.fill, thin, mostMm2)) || m;
}
/** A place whose colour looks wrong, as the page has it. */
export interface StrayPlace { id: number; at: Vec3; way: Vec3; hex: string; to: string; mm2: number; shape: HealFound['shape']; mark: HealMark; /** How it looks now and how then: of a whole part that would be one colour, of a shadow and of a small spot. */ part?: { before: SmallPicture; after: SmallPicture }; /** `shadow`: a dark line that could be shadow in a fold. `taken`: one that was cleaned away, to be put back. `small`: a spot that Fix colours left, as it may be meant. */ is?: 'shadow' | 'taken' | 'small' }
/** So large are these two, dots. */
const SMALL = [216, 168] as const;
/** How a place looks now, and how in the colour it would take. */
function beforeAfter(mesh: Mesh, paint: HealPaint, { triangles, to, way }: { triangles: number[]; to: Vec3; way: Vec3 }, near: Int32Array): { before: SmallPicture; after: SmallPicture } {
  const shows = (t: number): Uint8Array => { const s = Math.max(mesh.source[t]!, likeOf(mesh.source[t]!), 0); return paint.rgb.subarray(3 * s, 3 * s + 3); }, on = new Set(triangles), [before, after] = partPictures(mesh, triangles, way, [shows, (t) => (on.has(t) ? to : shows(t))], ...SMALL, near) as [SmallPicture, SmallPicture];
  return { before, after };
}
/** Those found last: their triangles with the ones beside them, and what each of them showed. */
let named: { places: Vec3[]; source: number[] }[] = [];
/** Protected places of the model that is open. */
const keptDesk = new KeptDesk(() => placed);
const KEPT_WOULD_CHANGE = 'This would change the places you protected, so nothing was changed. Clear them first.';
/** With triangles of their own for what is protected on large ones: a triangle has one colour, and moves as a whole. */
const roomForKept = (mesh: Mesh, kept?: Protection | null): Mesh => fittedTo(mesh, kept, splitterDefaults.brush.sizes.sideMm) as Mesh;
/** These triangles without what is protected: of those that are so only in part, the pieces that are not. */
function besideKept(mesh: Mesh, triangles: readonly number[], guard: Protection): { on: TriMesh; triangles: number[] } {
  const on = roomForKept({ ...mesh, source: mesh.source.map((_, t) => t) }, guard), own = guard.within(on), wanted = new Set(triangles), out: number[] = [];
  on.source.forEach((s, t) => { if (own[t]! < 0 && wanted.has(s)) out.push(t); });
  return { on, triangles: out };
}
/** One mark on a model. */
function touchUp(mesh: Mesh, paint: HealPaint, m: HealMark, sizes: TouchSizes, kept?: Protection | null, fresh = false): { mesh: Mesh; why?: HealWhy } {
  const its = sizesFor(sizes.fill, m), r = m.only ? paintOnly(mesh, m) : m.fill === undefined ? heal(mesh, paint, m, sizes) : m.radiusMm !== undefined ? brushWithin(mesh, paint, m, platesFor(mesh, m.fill, sizes, m.fine, !!m.raised), its, sizes.lines, sizes.picture.stepMm, sizes.mostMm2) : m.turns !== undefined ? fillTurns(mesh, paint, m, platesFor(mesh, m.fill, sizes), touchedFrom.get(mesh) ?? mesh, sizes.fill, sizes.lines) : fill(mesh, paint, m, platesFor(mesh, m.fill, sizes, m.fine, !!m.raised), its, sizes.lines);
  if (!r.ok) return { mesh, why: r.why };
  // A new one that nobody could see is none. One that was kept is made again as it was.
  if (fresh && r.mm2 === 0) return { mesh, why: 'same' };
  const made = (kept ? kept.coloursBack(r.mesh as Mesh) : r.mesh) as Mesh;
  if (kept && samePaint(mesh, made)) return { mesh, why: 'kept' };
  touchedFrom.set(made, touchedFrom.get(mesh) ?? mesh);
  return { mesh: made };
}
/**
 * What goes with a model that was touched up, beside its triangles: the shape it was before any touch, where the grooves are looked for, and what a
 * plan is made on. That one gets the same colours, but only when a plan asks for it: it takes as long as the touch itself.
 */
function wasTouched(mesh: Mesh, from: Mesh, paint: HealPaint, marks: readonly HealMark[], sizes: TouchSizes, kept?: Protection | null): void {
  touchedFrom.set(mesh, touchedFrom.get(from) ?? from);
  if (fixed.has(from)) fixed.add(mesh);
  if (planned.has(from)) planned.set(mesh, () => {
    const was = planned.get(from)!, under = marks.reduce((u, m) => touchUp(u, paint, m, sizes, kept).mesh, roomForKept(was, kept));
    if (fixed.has(was)) fixed.add(under);
    return under;
  }, planned.lent(from));
}
/** From where a spot that faces `way` is seen: from there, or the least to one side that nothing stands before it. */
function pastCut(tree: TriTree, at: Vec3, way: Vec3): Vec3 {
  const l = Math.hypot(...way) || 1, n = way.map((v) => v / l) as Vec3, a = Math.abs(n[2]) < 0.9 ? [-n[1], n[0], 0] : [0, -n[2], n[1]], la = Math.hypot(...a), u = a.map((v) => v / la) as Vec3, w: Vec3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], FAR = 1000;
  for (const tilt of [0, 20, 40, 60, 75]) for (let i = 0; i < (tilt ? 12 : 1); i++) {
    const c = Math.cos((tilt * Math.PI) / 180), s = Math.sin((tilt * Math.PI) / 180), t = (i * Math.PI) / 6, to = n.map((v, k) => c * v + s * (Math.cos(t) * u[k]! + Math.sin(t) * w[k]!)) as Vec3;
    const hit = touches(tree, at.map((v, k) => v + FAR * to[k]!) as Vec3, to.map((v) => -v) as Vec3);
    if (hit && Math.hypot(...hit.map((v, k) => v - at[k]!)) < 0.2) return to;
  }
  return n;
}
/** Where a ray meets a part from outside, to a thousandth of a millimetre: it is stored with the step. */
function touches(tree: TriTree, from: Vec3, way: Vec3): Vec3 | null {
  let far = Infinity;
  tree.ray(from, way, (_, d, side) => { if (side < 0 && d > 0 && d < far) far = d; });
  return far < Infinity ? (from.map((v, k) => Math.round(1000 * (v + far * way[k]!)) / 1000) as Vec3) : null;
}
/** Where the check found each kind of fault, as it was opened. */
let found = new Map<MeshIssueKind, Vec3[]>();
interface Objects { mesh: Mesh; tree: RegionTree; /** Regions with their edge made smooth, as they were asked for. */ tidy: Map<number, Uint8Array> }
let objects: Objects | null = null;
async function objectsOf(key: string): Promise<Objects> {
  const mesh = part(key);
  if (objects?.mesh === mesh) return objects;
  objects = null;
  const colours = await (triangleColours ??= coloursByTriangle()), cut = mesh.source.includes(-1);
  let own: Uint8Array | undefined;
  if (colours || cut) {
    own = new Uint8Array(3 * mesh.source.length).fill(204);
    // Faces made by a cut get a colour that nothing else has, so that they are a thing of their own.
    mesh.source.forEach((s, t) => own!.set(s === -1 ? [255, 0, 255] : colours ? colours.subarray(3 * Math.max(s, likeOf(s)), 3 * Math.max(s, likeOf(s)) + 3) : [204, 204, 204], 3 * t));
  }
  return (objects = { mesh, tree: regionTree(mesh, own), tidy: new Map() });
}
/** Colours on one triangle further apart than this, in red, green or blue, make it one of several colours: as the picture of a part keeps them apart. */
const MIXED = 24;
async function coloursByTriangle(): Promise<Uint8Array | null> {
  const { indices } = file!, n = indices.length / 3, out = new Uint8Array(3 * n), mixed = new Uint8Array(n), stray = new Uint8Array(3 * n), seen: number[] = [];
  /** Of the colours seen on a triangle the one furthest from what it has as a whole. */
  const furthest = (t: number): void => {
    let most = -1;
    for (let i = 0; i < seen.length; i += 3) {
      const d = (seen[i]! - out[3 * t]!) ** 2 + (seen[i + 1]! - out[3 * t + 1]!) ** 2 + (seen[i + 2]! - out[3 * t + 2]!) ** 2;
      if (d > most) { most = d; for (let k = 0; k < 3; k++) stray[3 * t + k] = seen[i + k]!; }
    }
    seen.length = 0;
  };
  if (!look) return null;
  if ('colours' in look) {
    const { colours: c } = look;
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
      const v = [0, 1, 2].map((j) => c[3 * indices[3 * t + j]! + k]!);
      if (Math.max(...v) - Math.min(...v) > MIXED) mixed[t] = 1;
    }
    mixedTriangles = mixed;
    strayColours = stray;
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) out[3 * t + k] = Math.round((look.colours[3 * indices[3 * t]! + k]! + look.colours[3 * indices[3 * t + 1]! + k]! + look.colours[3 * indices[3 * t + 2]! + k]!) / 3);
    for (let t = 0; t < n; t++) { for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) seen.push(c[3 * indices[3 * t + j]! + k]!); furthest(t); }
    return out;
  }
  const image = onlyPicture && (await decode(onlyPicture.bytes, onlyPicture.mime)), { uv } = look;
  onlyPicture = null;
  if (!image) return null;
  const { width: w, height: h, data } = image;
  readPicture = { width: w, height: h, data };
  // The middle, and halfway from there to each corner.
  const at = [[1 / 3, 1 / 3, 1 / 3], [2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3]] as const;
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [2 * indices[3 * t]!, 2 * indices[3 * t + 1]!, 2 * indices[3 * t + 2]!] as const, sum = [0, 0, 0];
    for (const [i, j, k] of at) {
      const u = i * uv[a]! + j * uv[b]! + k * uv[c]!, v = i * uv[a + 1]! + j * uv[b + 1]! + k * uv[c + 1]!;
      const px = 4 * (Math.min(h - 1, Math.floor((v - Math.floor(v)) * h)) * w + Math.min(w - 1, Math.floor((u - Math.floor(u)) * w)));
      for (let q = 0; q < 3; q++) sum[q]! += data[px + q]! / 4;
    }
    out.set(sum, 3 * t);
    // Closer than a dot of the picture apart where it is small, else at 45 places; a little inside, as the dots beside a seam are of something else.
    const span = Math.max(Math.abs(uv[a]! - uv[b]!) * w, Math.abs(uv[a + 1]! - uv[b + 1]!) * h, Math.abs(uv[a]! - uv[c]!) * w, Math.abs(uv[a + 1]! - uv[c + 1]!) * h), m = Math.min(8, Math.max(1, Math.ceil(span)));
    const lo = [255, 255, 255], hi = [0, 0, 0];
    for (let i = 0; i <= m; i++) for (let j = 0; i + j <= m; j++) {
      const [e, f, g] = [i, j, m - i - j].map((q) => 0.05 + (0.85 * q) / m) as [number, number, number];
      const u = e * uv[a]! + f * uv[b]! + g * uv[c]!, v = e * uv[a + 1]! + f * uv[b + 1]! + g * uv[c + 1]!;
      const px = 4 * (Math.min(h - 1, Math.floor((v - Math.floor(v)) * h)) * w + Math.min(w - 1, Math.floor((u - Math.floor(u)) * w)));
      for (let q = 0; q < 3; q++) {
        seen.push(data[px + q]!);
        lo[q] = Math.min(lo[q]!, data[px + q]!);
        hi[q] = Math.max(hi[q]!, data[px + q]!);
      }
    }
    if (hi.some((v, q) => v - lo[q]! > MIXED)) mixed[t] = 1;
    furthest(t);
  }
  mixedTriangles = mixed;
  strayColours = stray;
  return out;
}
/** The triangles that some picks stand for. Through the text that is kept, so that what is shown is what is cut, now and later. */
function chosenBy({ mesh, tree, tidy }: Objects, picks: readonly Pick[]): { text: string; on: Uint8Array } {
  const both = new Uint8Array(mesh.source.length), add = (to: Uint8Array, from: Uint8Array): void => from.forEach((v, t) => { if (v) to[t] = 1; });
  for (const p of picks) add(both, inRegion(tree, regionOf(tree, p)));
  // Each on its own too: beside a head of hair, an eye would be taken for a speck.
  const all = picks.length > 1 ? tidyChoice(tree, both) : both;
  for (const p of picks) {
    const r = regionOf(tree, p), own = tidy.get(r) ?? tidyChoice(tree, inRegion(tree, r));
    tidy.set(r, own);
    if (picks.length === 1) all.set(own);
    else add(all, own);
  }
  const text = packChoice(mesh, all);
  return { text, on: unpackChoice(mesh, text, tree.neighbours) };
}
const regionOf = (tree: RegionTree, { triangle, step }: Pick): number => regionsAt(tree, triangle).regions[step]!;
function widthOf({ positions: p, indices: x }: Mesh, on: Uint8Array): number {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  on.forEach((yes, t) => {
    if (yes) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) {
      const v = p[3 * x[3 * t + c]! + k]!;
      min[k] = Math.min(min[k]!, v);
      max[k] = Math.max(max[k]!, v);
    }
  });
  return Math.max(...max.map((v, k) => v - min[k]!));
}

/** A part put on the plate: turned by the rows of `turn`, then moved. */
export type Lay = ReturnType<typeof layDown>;
/** `flat`: found for a part with a flat back whose way down is that. */
export interface PartWay { now: WayUp; best: WayUp; stands: Lay; turned: Lay; flat?: string }
/** Worked out once for each shape. */
const waysOf = new WeakMap<TriMesh, PartWay>(), flatWays = { 1: new WeakMap<TriMesh, PartWay>(), 2: new WeakMap<TriMesh, PartWay>() };
/** As the model in view asks for it: on a flat side first (`flatWayUp`), or as before 2026-12-28. */
let flatFirst: FlatFirst | false = false;
/** Sides that were chosen by hand to lie down, by the key of the part (`LayChoice.down`), and those ways, worked out once. */
let downs: Readonly<Record<string, Vec3>> = {};
const downOf = new WeakMap<TriMesh, Map<string, PartWay>>();
/** How a part of a split is laid: the way that needs least support, unless another clearly leaves fewer marks where it shows (CX-42). */
const LAY = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay, stays: splitterDefaults.wayUp };
/** For laying it on a flat side: with what a hollow part must stand firmly on to be turned over. */
const FLAT = { ...splitterDefaults.flatWay, stand: { ...standDefaults.sizes, ...standDefaults.filaments[splitterDefaults.filaments.type] } };
/** `back`: the way down of a part made with a flat back. */
function wayUpOf(mesh: Mesh, flat: FlatFirst | false, back?: Vec3 | null): PartWay {
  const rule = flat === true ? 1 : 2, list = flat ? flatWays[rule] : waysOf, known = list.get(mesh);
  if (known && (!back || known.flat === String(back))) return known;
  // The faces a cut made are hidden once the parts are glued: support there leaves no mark that shows.
  const hidden = Uint8Array.from(mesh.source, (s) => Number(s === -1)), { now, best } = flat ? { now: wayOf(mesh, [0, 0, -1], LAY, 1, hidden), best: flatWayUp(mesh, LAY, FLAT, hidden, rule) } : bestWayUp(mesh, LAY, 1, hidden), w: PartWay = { now, best, stands: layDown(mesh.positions, now.down), turned: layDown(mesh.positions, best.down), ...(back && { flat: String(back) }) };
  // Made with a flat back to print on, it lies on that, whatever the estimate says: laid on its side an eye shows its layers across its face.
  if (back) {
    const lies = wayOf(mesh, back, LAY, 1, hidden), lay = layDown(mesh.positions, back);
    if (lies.contactMm2 >= splitterDefaults.flatEnough.standsOn * lay.size[0] * lay.size[1]) Object.assign(w, { best: lies, turned: lay });
  }
  list.set(mesh, w);
  return w;
}
const placeOf = (p: { id: number; areaMm2: number; centre: Vec3; face: TriMesh }): PlaceData => ({ id: p.id, ...spotOf(p), positions: p.face.positions, indices: p.face.indices });
function bounds(p: Float32Array): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    const k = i % 3;
    if (p[i]! < min[k]!) min[k] = p[i]!;
    if (p[i]! > max[k]!) max[k] = p[i]!;
  }
  return { min, max };
}

/** What the quick preview was last made of. */
let quickHeld: QuickHeld | null = null;
/** A piece of the quick preview: `key` is what the plan calls it. */
export type QuickData = PartData & Omit<QuickRef, 'id'>;

/** Models that were brushed: where their points were before, and how a place on them is found on the model as it was opened. */
const brushed = new WeakMap<Mesh, { was: Float32Array; places: LookPlaces }>();
/** For a part: of itself, or of the last one it comes from that was brushed. */
function lookPlaces(key: string): LookPlaces | undefined {
  for (let k = key; k; k = k.slice(0, Math.max(0, k.lastIndexOf('.')))) { const mesh = parts.get(k), its = mesh && brushed.get(mesh); if (its) return its.places; }
  return undefined;
}
function setBrushed(key: string, mesh: Mesh, was: Float32Array): void { brushed.set(mesh, { was, places: new LookPlaces(mesh, was, lookPlaces(key)) }); }
function dataOf(key: string, m = part(key)): PartData {
  return { key, volumeMm3: volume(m), ...bounds(m.positions), picture: partPicture(m, placed!, look, lookPlaces(key)) };
}
const buffersOf = ({ picture: p }: PartData): Transferable[] => [p.positions, p.normals, p.indices, p.cut.positions, p.cut.indices, ...(p.colours ? [p.colours] : []), ...(p.uv ? [p.uv] : [])].map((a) => a.buffer as ArrayBuffer);

/** Most files have one picture for everything: then the graphics card can show it as it is, sharper than a colour for each point. */
async function onePicture(m: ModelFile): Promise<ImageBitmap | null> {
  const first = m.materials[0]?.picture, p = first === undefined ? undefined : m.pictures[first];
  if (!m.uv || m.colours || !p?.bytes.length || m.materials.some((x) => x.picture !== first || x.colour.some((c) => Math.abs(c - 1) > 0.01))) return null;
  try {
    const b = await bitmapOf(p.bytes, p.mime), shrink = 4096 / Math.max(b.width, b.height);
    if (!insideOnePicture(m, b.width, b.height)) { b.close(); return null; }
    if (shrink >= 1) return b;
    const resizeWidth = Math.max(1, Math.round(b.width * shrink)), resizeHeight = Math.max(1, Math.round(b.height * shrink));
    b.close();
    return await bitmapOf(p.bytes, p.mime, { resizeWidth, resizeHeight, resizeQuality: 'high' });
  } catch {
    return null;
  }
}

/** One change to a planned part: the thing around a triangle at one of its sizes, added or taken away. */
export interface PlanOp { triangle: number; step: number; add: boolean }
export interface PlanItemData {
  name: string; kind: 'limb' | 'colour' | 'plane';
  /** Worth it: in the plan to begin with. */
  chosen: boolean;
  /** It takes the underside along, mm2 (`undersideWith`). */
  under?: number;
  /** Worth it, but left out so as not to make more parts than allowed. */
  limited?: boolean;
  /** What it takes, as kept with the model (`packChoice`). */
  object: string;
  /** A part only for its colour (`ShapeItem`). */
  area?: true;
  /**
   * A limb or a shell is cut flat along this plane, through the one place near its point, so that its edge is clean and it stands on
   * that face to print. The plane is turned and moved near the joint until the part needs least support so (`printablePlane`,
   * `shellPlane`); `object` is then all that comes off.
   */
  plane?: Plane;
  /** Cut flat along `plane`: every limb, and a shell. `edge`: along its own edge instead, as `edge` says. */
  seam?: 'flat' | 'edge';
  /**
   * A limb cut where it goes into another colour, or a shell cut along its rim: the seam follows `loop`, which lies on that edge to
   * within `offMm`, and behind it the cut runs inward to a flat floor across `way`, which takes one large peg. `flat`: the plane it is
   * cut along instead when that cut cannot be made. `plane` is then only where the floor is expected, for judging the part.
   */
  edge?: { loop: Vec3[]; /** Of a line through a groove: what to cut along instead when the seam strays from `loop`, or it cannot be cut, the best first. */ others?: Vec3[][]; way: Vec3; offMm: number; flat: Plane; /** The rim of a shell, or the edge of a limb that lies against what it comes out of: the cut goes on outward through the groove the line lies in. */ rim?: true; /** That line is a shell's: its rim is left thick (`edgeCut.shallow`). */ shell?: true; /** Of a limb whose root goes on beyond the line (a tail under the rim of a shell): points round the root; what lies inside them comes off with the limb. `footStop`: where its pocket ends. */ foot?: Vec3[]; footStop?: Plane };
  /**
   * Of a shell cut along its rim: the other line its seam can follow, where the rim is widest, when much less of what shows then rests on support
   * (`clearRim`). `object`: the shell with its seam there. With the seam in the groove, and there: finished surface of the shell that rests
   * on support, mm2, and how many main colours what is left of the body has, 0 when that is not known.
   */
  widest?: { loop: Vec3[]; way: Vec3; offMm: number; object: string; marksMm2: [number, number]; bodyColours: [number, number] };
  /**
   * A band of another colour round the part before it in the plan, the white bead round a shell: it comes off that part as a ring of its
   * own (`bandCut`). `loop`: the line between the two; `way`: the way the middle looks; `round`: the `object` of the part it goes round.
   */
  band?: { loop: Vec3[]; way: Vec3; round: string };
  /** A claw in front of a foot: it comes off level, `way`, above a shelf of the foot at the height `at` (`offSole`). Or all claws of a foot as one piece, straight down, joined by a strip that high (`cutRow`). */
  stand?: Stand;
  /** Of a belly, or the strip that goes on from it: it ends at this plane, where the seam is out of sight (`hideSeam`). Its normal points out of it. */
  end?: Plane;
  /** Of a flat cut: what the part is expected to need standing on its cut face, mm3 of space under overhangs; and whether the plane was turned or moved from the joint for that. */
  standsMm3?: number;
  /** And how much of its finished surface rests on that, mm2. */
  touchesMm2?: number;
  turned?: boolean;
  /**
   * Of a limb cut flat where a line goes round it that the model already has, a crease or a change of colour: how far the seam lies
   * from that line on average and at most, mm, and how far the plane of the joint as it was found would lie on average.
   */
  line?: { offMm: number; farMm: number; beforeMm: number | null };
  /** The part is expected to print lying another way than on its cut face, a leg on its sole: `standsMm3` is then for that way, and this is what it would need on the cut face. */
  lies?: { onFaceMm3: number };
  /** Of a shell cut flat: skin of the shell that stays on the body and skin of the body that comes off with it, mm2. Its edge is not flat, so one plane cannot follow it. */
  shell?: { leftMm2: number; biteMm2: number; unevenMm: number; offMm: number; farMm: number };
  /** Of a large area of colour that is not cut flat: what one plane would take of the body with it, mm2. Too much: it is cut along its own edge. */
  notFlat?: { biteMm2: number; unevenMm: number };
  rgb: [number, number, number];
  /** `band`: a band of another colour round the part before it (see `band`). */
  why: PartIdea['why'] | 'band';
  /** The connector that Automatic is expected to make: the same rule as `cleanSplit`, worked out before the cut. */
  suggested: 'plug' | 'bars' | 'peg' | 'seat';
  supportSavedMm3: number; changesSaved: number; gainMm3: number;
}
/** A joint the plan may cut at: a limb, or the thing one ends in. `stays`: of the colour of the body, so it stays on. `neck`: it is cut at its narrowest place, whatever support it needs there: anywhere else a slice of it would be left behind. */
type PlanJoint = globalThis.Pick<Limb, 'triangles' | 'plane' | 'tip' | 'neckMm2' | 'kind' | 'areaMm2'> & { name: string; stays: boolean; neck?: true };
export interface PlanShown extends ShownPlan { ops?: PlanOp[] }
export interface PlanData extends PlanShown { items: PlanItemData[]; /** Of a plan by shape and colour: more or fewer parts can be asked for (`planLevel`). */ levels?: Levels; fits: boolean; /** Some part is too big for the printer: straight cuts come after. */ straight: boolean }

/**
 * The connector Automatic would make for what is cut off along `on`, as `cleanSplit` decides it: a tapered seat for what lies flat in
 * the surface (its skin rises and falls by less than `seat.flat` times the size of its face; `cleanSplit` then still needs room for it
 * in the body), else from the cut face: a peg for an end that stands out at least 1.5 times the size of its face, rectangles along a
 * face at least 2.2 times as long as it is wide, else a plug.
 */
/** The rough places of a part, looked for once: the marks on the model, the smoothing before a plan and the plan ask for the same. */
const roughFound = new WeakMap<TriMesh, RoughPlace[]>();
function roughIn(mesh: TriMesh): readonly RoughPlace[] {
  let list = roughFound.get(mesh);
  if (!list) roughFound.set(mesh, (list = findRough(mesh)));
  return list;
}
/** Whether what is chosen is small enough on its part to be cut as an inlay: the same share as a small area in the plan. */
function smallOn(mesh: Mesh, on: Uint8Array): boolean {
  let all = 0, mine = 0;
  for (let t = 0; t < on.length; t++) {
    const a = triangleArea(mesh.positions, mesh.indices, t);
    all += a;
    if (on[t]) mine += a;
  }
  return mine > 0 && mine < splitterDefaults.partPlan.smallShare * all;
}
/** The plugs to try: as chosen by hand first, then wider and shorter ones, as without a choice. */
function plugSizes(cleanup: number, by?: { share: number; deepMm: number }): PlugSizes {
  const D: PlugSizes = { ...splitterDefaults.inlayPlug, ...(cleanIn(cleanup) && { skinMm: splitterDefaults.inlaySkinMm }) };
  return by ? { ...D, shares: [by.share, ...D.shares.filter((v) => v > by.share)], deepsMm: [by.deepMm, ...D.deepsMm.filter((v) => v < by.deepMm)] } : D;
}
/**
 * What is chosen cut straight back as an inlay (`cutInlay`), with what it needs printed face up on its flat back. Null when it is not
 * small, does not lie in the surface or has no room behind it: then it is cut along its own edge as before. `entire`: along all that is seen of
 * it from in front (`InlaySizes.whole`), an eye with its lashes, or not at all.
 */
function inlayOf(engine: Engine, mesh: Mesh, on: Uint8Array, gapMm: number, plug: PlugSizes | null, cleanup: number, stand?: Stand, end?: Plane, entire = false, grow = 1, deep: false | 'flat' | 'lean' = false): (InlayCut & { clean: PartClean }) | null {
  const D = splitterDefaults, small = smallOn(mesh, on), sizes = { ...D.inlay, depthsMm: D.inlay.depthsMm.map((d) => d * grow), gapMm, ledgeMm: D.clean.sizes.ledgeMm, ...(entire && { whole: D.wholeMark.outline }), ...(deep && { deep: { ...D.deepInlay, ...(deep === 'lean' && { lean: D.leanBack }), ...(gapMm !== D.pegs.gapMm && { gapMm }) } }) }, mostAstray = D.inlayAstray;
  const seated = (cut: InlayCut & { leftShare?: number }): InlayCut & { clean: PartClean } => {
    const down = (cut.deep?.up ?? cut.way).map((v) => -v) as Vec3, connector = { kind: 'seat' as const, areaMm2: cut.areaMm2, depthMm: cut.depthMm, holeMm: cut.depthMm + (pocketsIn(cleanup) ? Math.max(D.inlay.endGapMm, gapMm, 0) : 0), share: cut.share, ...(cut.deep && { holeMm: cut.depthMm + D.deepInlay.endGapMm, flat: 'deep' as const, ...(cut.deep.short && { short: true }), ...(cut.deep.leanDeg && { leanDeg: cut.deep.leanDeg }) }) };
    // The walls of a deep back go in by steps far finer than a layer: the way-up estimate counts them, a printer does not.
    return { ...cut, clean: { filled: false, connectors: [connector], why: null, supportMm3: cut.deep && cut.deep.hangsMm2 < D.deepInlay.hangsMm2 ? 0 : wayOf(cut.parts[0]!.mesh, down, { overhangDeg: D.layWay.overhangDeg }).supportMm3, down, ...((cut.leftShare ?? 0) >= D.pocketSaidShare && { leftShare: cut.leftShare! }), ...(cut.behindMm3 && { behindMm3: cut.behindMm3 }) } };
  };
  if (!small || end) {
    // From cleanup 12 a large area that faces one way, a belly, has the tapered seat as well, and so has the strip that goes on from it.
    if (stand || !evenIn(cleanup)) return null;
    try {
      const cut = cutLargeSeat(engine, mesh, on, { ...D.curveCut, ...D.largeSeat, gapMm, ...(tidyIn(cleanup) && { corner: D.seatCorner, beadMm: D.seamBeadMm }) }), [piece, rest] = keepFeet(engine, mesh, on, [cut.parts[0]!, cut.parts[1]!], cut.way, { ...D.footRoom, gapMm }, end);
      return seated({ ...cut, parts: [piece, rest] });
    } catch (e) {
      if (isFatal(e)) throw e;
      return null;
    }
  }
  try {
    // The claws of a foot as one piece come out downward, and lie on the plate as they stand.
    if (stand && isRow(stand)) {
      const cut = seated(cutRow(engine, mesh, on, { ...sizes, mostAstray }, D.clawRow, stand.at)), down: Vec3 = [0, 0, -1];
      return { ...cut, clean: { ...cut.clean, supportMm3: wayOf(cut.parts[0]!.mesh, down, { overhangDeg: D.layWay.overhangDeg }).supportMm3, down } };
    }
    // A claw in front of a foot comes off level, above its shelf; from cleanup 9 with a flat underside.
    if (stand) return seated(cutStanding(engine, mesh, on, { ...sizes, ...(levelIn(cleanup) && { mostAstray, seat: D.clawSeat }) }, plug, stand));
    // From cleanup 8 an inlay is looked over for skin that is not its own; one kept before is cut again as it was.
    return seated(cutInlay(engine, mesh, on, { ...sizes, ...(placedIn(cleanup) && { mostAstray }) }, plug));
  } catch (e) {
    if (isFatal(e)) throw e;
  }
  // From cleanup 29 a very small one, a mouth of 3 by 5 mm, has its outline followed in finer steps where the usual ones miss too much of it.
  if (!stand && !entire && pocketsIn(cleanup) && on.reduce((s, v, t) => (v ? s + triangleArea(mesh.positions, mesh.indices, t) : s), 0) < D.inlayTiny.mostMm2) try {
    return seated(cutInlay(engine, mesh, on, { ...sizes, stepMm: D.inlayTiny.stepMm, mostAstray }, plug));
  } catch (e) {
    if (isFatal(e)) throw e;
  }
  // From cleanup 8, what cannot come out the way it faces is cut along a way that it can: the inside of a mouth, under the upper jaw.
  if (stand || entire || !placedIn(cleanup)) return null;
  try {
    const angled = cutInlayAlong(engine, mesh, on, { ...sizes, mostAstray }, D.inlayWay);
    return seated({ ...angled, fallbacks: ['The straight back did not fit. An angled back was used.'] });
  } catch (e) {
    if (isFatal(e)) throw e;
  }
  // From cleanup 29 the inside of a wide open mouth, with walls all round, comes out through its opening: cut last out of the face, it was held there.
  // From 35 on nothing that stands out: of a collar with 619 mm2 of skin, that way took a slab through the chest with 19 mm2 of it.
  if (pocketsIn(cleanup) && !standsOut(mesh, on, cleanup)) for (const pocket of D.inlayPocket) try {
    return seated(cutInlayAlong(engine, mesh, on, { ...sizes, deep: undefined, mostAstray }, { ...D.inlayWay, ...pocket, check: checkSizes() }));
  } catch (e) {
    if (isFatal(e)) throw e;
  }
  return null;
}
/**
 * A small part with a flat back (`cutFlatBack`; cleanup 27), or how it is cut without that (`inlay`), whichever prints better: compared are
 * what of it lies on the plate and the support it needs, as `wayOf` finds them for the size it has. Null: it is no small part, or no flat back can be made.
 */
function flatOf(engine: Engine, whole: Mesh, tries: readonly { mesh: Mesh; on: Uint8Array }[], gapMm: number, inlay: ReturnType<typeof inlayOf>, cleanup: number | undefined, onStage?: (stage: ObjectStage, attempt: number) => void): (NonNullable<typeof inlay> & { /** What the flat back was cut from: the part with its smooth edge, or as it was. */ cutOf?: { mesh: Mesh; on: Uint8Array } }) | null {
  const { heldBy, flatBack, flatEnough: { enough, littleMm3, sits }, wayUp, cutCrumbs: crumbs } = splitterDefaults;
  const printed = (mesh: Mesh, way: Vec3): { contactMm2: number; supportMm3: number } => wayOf(mesh, way.map((v) => -v) as Vec3, wayUp);
  if (inlay?.deep && inlay.clean.supportMm3 === 0) return inlay;
  const was = inlay && printed(inlay.parts[0]!.mesh as Mesh, inlay.way);
  if (was && was.supportMm3 <= littleMm3 && was.contactMm2 >= enough * coverOf(tries.at(-1)!, inlay.way).footMm2) return inlay;
  // Found before that there is none: the same part is tried again when it waited for others, and each search takes seconds.
  const { on: last } = tries.at(-1)!, none = noFlat.get(whole) ?? [], same = (a: Uint8Array): boolean => a.length === last.length && a.every((v, t) => v === last[t]);
  if (none.some((n) => n.gapMm === gapMm && n.tries === tries.length && same(n.on))) return inlay;
  const noneHere = (): typeof inlay => { noFlat.set(whole, [...none, { on: last.slice(), gapMm, tries: tries.length }]); return inlay; };
  for (const { mesh, on } of tries) {
    // Before the slow work: as wide as this it is held by a connector, whatever its hidden side is like.
    if (coverOf({ mesh, on }, null).acrossMm > heldBy.betweenMm) return inlay;
    try {
      const cut = cutFlatBack(engine, mesh, on, { ...flatBack, gapMm, ...(piecesIn(cleanup) && { raise: backsIn(cleanup) ? splitterDefaults.flatEven : splitterDefaults.flatRaise }) }, heldBy, onStage), closed = closedParts(whole, cut.parts);
      if (!closed) continue;
      const crumb = cutCrumbs(closed, crumbs), parts = closed.filter((_, i) => !crumb[i]);
      if (parts.length !== 2) continue;
      const now = printed(parts[0]!.mesh as Mesh, cut.way);
      if (was && (now.supportMm3 > was.supportMm3 + littleMm3 || (now.supportMm3 > was.supportMm3 - littleMm3 && now.contactMm2 <= was.contactMm2))) return inlay;
      const seat = cut.seatMm > 0 && cut.sits >= sits;
      return { ...cut, cutOf: { mesh, on }, parts, areaMm2: cut.backMm2, depthMm: cut.seatMm, share: cut.backMm2 / cut.footMm2, clean: { filled: false, connectors: [{ kind: 'seat', areaMm2: cut.backMm2, depthMm: cut.seatMm, holeMm: cut.seatMm + flatBack.endGapMm, share: cut.backMm2 / cut.footMm2, flat: seat ? 'seat' : 'glue' }], why: null, supportMm3: now.supportMm3, down: cut.way.map((v) => -v) as Vec3 } };
    } catch (e) {
      if (isFatal(e)) throw e;
      // Along its other line there is no more room behind it either.
      if (e instanceof MeshError && (e.code === 'bad-pick' || e.code === 'too-deep')) return noneHere();
    }
  }
  return noneHere();
}
/** What the loose pegs are called in a project and as a file: how many, and how many of them are spares. */
function pegsName(pegs: readonly PegJoint['pegs'][number][]): string {
  const spares = pegKinds(pegs).reduce((n, k) => n + k.print - k.needed, 0);
  return spares ? `Pegs (${pegs.length} and ${spares} spare)` : `Pegs (${pegs.length})`;
}
/** What of a part got no flat back, for as long as that part is there. */
const noFlat = new WeakMap<Mesh, { on: Uint8Array; gapMm: number; tries: number }[]>();
/** What is chosen covers so much, seen along a way, or along the one it faces, mm2, and is so wide there. */
const unitOf = (v: Vec3): Vec3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
function coverOf({ mesh: { positions: p, indices: x }, on }: { mesh: Mesh; on: Uint8Array }, along: Vec3 | null): { footMm2: number; acrossMm: number } {
  const faces: Vec3[] = [], sum: Vec3 = [0, 0, 0];
  on.forEach((yes, t) => {
    if (!yes) return;
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], [ux, uy, uz, vx, vy, vz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!, p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!], n: Vec3 = [(uy * vz - uz * vy) / 2, (uz * vx - ux * vz) / 2, (ux * vy - uy * vx) / 2];
    faces.push(n);
    for (let k = 0; k < 3; k++) sum[k]! += n[k]!;
  });
  const long = Math.hypot(...sum) || 1, w = along ?? (sum.map((v) => v / long) as Vec3);
  const u = unitOf(Math.abs(w[2]) < 0.9 ? [w[1], -w[0], 0] : [0, w[2], -w[1]]), v: Vec3 = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], points: [number, number][] = [];
  on.forEach((yes, t) => { if (yes) for (let k = 0; k < 3; k++) { const q = 3 * x[3 * t + k]!; points.push([p[q]! * u[0] + p[q + 1]! * u[1] + p[q + 2]! * u[2], p[q]! * v[0] + p[q + 1]! * v[1] + p[q + 2]! * v[2]]); } });
  return { footMm2: faces.reduce((s, n) => s + Math.max(0, n[0] * w[0] + n[1] * w[1] + n[2] * w[2]), 0), acrossMm: widest(points) };
}
/**
 * What is chosen cut so that it comes straight off, with square pegs along that way (`cutPull`; from cleanup 16): along the even line, or
 * along its triangles where that cannot be cut or leaves a part open. Null when it has no such way: then it is cut along its own edge as before.
 * `mayWait`: throws `WAITS` instead where only something that hangs on it is in the way, and `HELD` where something lies in front of it. When
 * it may not wait any more, or with 'along', a small piece that hangs on nothing else goes along with it. With 'last' it throws `STAYS` for
 * something tiny that has no such way, and for a part whose only way leaves too much of what is seen on the wrong part (`tooRagged`). From cleanup 25 `HELD` is also for a cut that fails, while it may wait for all others. `paint`: the colours of the first of `tries`, for a band that goes round it. `cleanup`: made as that one does.
 * `flatOnly`: no connector was chosen, so a cut with a peg built in is thrown away by who asks: a whole part by hand is then weighed so that such a cut never takes the place of one with a flat face.
 */
function pullOf(engine: Engine, whole: Mesh, tries: readonly { mesh: Mesh; on: Uint8Array }[], gapMm: number, cleanup: number | undefined, mayWait: MayWait, onStage?: (stage: ObjectStage, attempt: number) => void, grow = 1, asked = false, byHand: true | 2 | false = false, paint: Uint8Array | null = null, flatOnly = false): { from: { mesh: Mesh; on: Uint8Array }; parts: PullCut['parts']; fallbacks?: string[]; way: Vec3; clean: PartClean; keep: KeptBox[]; flat?: true } | null {
  const { unseen, jointRoom: room } = splitterDefaults, apart = looseIn(cleanup), crumbs = { ...crumbSizes(cleanup), ...(apart && splitterDefaults.hiddenCrumb) }, newest = lastTriesIn(cleanup), of = splitterDefaults.pull, pull = { ...of, ...(apart && splitterDefaults.loosePull), ...(!newest && { givesMm3: 0 }), ...((byHand || !joinsIn(cleanup)) && { join: undefined }), ...(!byHand && piecesIn(cleanup) && { dropsSeenMm2: splitterDefaults.plannedCut.dropsSeenMm2 }), ...(joinsIn(cleanup) && { comesOff: { ...checkSizes(), ...(flatBackIn(cleanup) && { aside: splitterDefaults.asideWays }) } }), ...(byHand && { mostWrong: of.handWrong }), ...(byHand === 2 && { backShare: splitterDefaults.byHand.backShare, lumpMm2: splitterDefaults.byHand.lumpMm2, leans: splitterDefaults.byHand.leans, seamFineMm: splitterDefaults.byHand.seamFineMm }), ...(grow > 1 && { widthsMm: of.widthsMm.map((w) => w * grow), mostDeepMm: of.mostDeepMm * grow, goodPegMm: of.goodPegMm * grow }) };
  const { mesh: { positions, indices }, on } = tries.at(-1)!, tiny = on.reduce((s, yes, t) => s + (yes ? triangleArea(positions, indices, t) : 0), 0) < pull.stayMm2;
  let waits = false, held = false, fails = false, ragged: ReturnType<typeof pullOf> = null;
  const failed = tries.map(() => new Set<number>()), loose = tries.map(() => false), shows: Uint8Array[] = [], crumbsOf = new WeakMap<PullCut['parts'], PullCut['parts']>();
  // How much skin may be lost was found on figures 150 mm tall: on one twice as tall, four times as much is as little of it. From the cleanup that evens the seams; a split kept before has the one size it was made with.
  let lost = 0;
  const mostLost = (): number => (seamsIn(cleanup) ? (lost ||= lostSkinMost(whole.positions, splitterDefaults.byHand.mostLostMm2, splitterDefaults.height.usualMm)) : splitterDefaults.byHand.mostLostMm2);
  // Each without anything going along first, whether it may wait or not: made again, when nothing waits any more, a cut comes out the same.
  // Last, when it is that or a cut that lets nothing come off: what comes loose and is large becomes a part of its own.
  // 2.5: held, with what nobody sees counting less, so that a lock behind an ear does not hold all of the hair. 3: with all of that skin. 4: held by a band that goes round it, with that band; 5: with both.
  for (const how of mayWait === true ? [0] : !newest || byHand === true ? [0, 1] : byHand ? [0, 1, 2.5, 3, 4, 5] : mayWait === 'along' ? [0, 1, 3] : [0, 1, 2, 3]) for (const [i, line] of tries.entries()) {
    const along = how > 0;
    if (how > 2 ? (how <= 3 ? waits || !held : !waits && !held) || tiny || i > 0 : along && !loose[i]) continue;
    const banded = how >= 4 && paint ? withBands(line.mesh, line.on, paint, splitterDefaults.byHand.bands) : null, wide = how === 2.5 ? line.on : how === 3 ? withUnseen(line.mesh, line.on, unseen, !byHand) : how === 5 && banded ? withUnseen(line.mesh, banded, unseen, false) : banded, from = wide ? { mesh: line.mesh, on: wide } : line;
    if (how > 2 && !wide) continue;
    // What is left of a cut without its crumbs, or null when a part is open. By hand a hole in either part is worse than another way of cutting.
    const seen = byHand === 2 ? (shows[i] ??= shownFrom(line.mesh, pull.sight)) : null, back = (parts: PullCut['parts']): PullCut['parts'] | null => (piecesIn(cleanup) && crumbsOf.get(parts)?.length ? crumbsBack(engine, parts, crumbsOf.get(parts)!, shownOn(line.mesh, shows[i] ??= shownFrom(line.mesh, pull.sight)), splitterDefaults.crumbsBack) : null);
    const kept = (cut: PullCut): PullCut['parts'] | null => {
      const closed = closedParts(whole, cut.parts), crumb = closed && cutCrumbs(closed, byHand === 2 ? { ...crumbs, chosenShare: splitterDefaults.byHand.splinterShare } : crumbs), parts = closed && closed.filter((_, k) => !crumb![k]);
      if (parts) crumbsOf.set(parts, closed!.filter((_, k) => crumb![k]));
      return parts && seen && lostSkin(line.mesh, parts, seen) > mostLost() ? null : parts;
    };
    // A whole part by hand, from the cleanup that evens its seam: its sheet has squares of a size in mm, and the cut is weighed against others (`weighed`).
    const whole2 = byHand === 2 && seamsIn(cleanup), sizes = { ...pull, pegGapMm: gapMm, ...(roomsIn(cleanup) && { wide: { leastAcrossMm: room.leastAcrossMm, gapMm: room.rimMm, pegBevelMm: room.bevelMm } }), ...(flatJointIn(cleanup) && { flat: flatBackIn(cleanup) ? splitterDefaults.pullFlat : splitterDefaults.pullFlat24 }), ...(seamsIn(cleanup) && { looseAlong: true as const, againAlong: true as const }), ...(backsIn(cleanup) && { specksMm2: splitterDefaults.specksMm2 }), ...(how === 2 && { own: true }), ...(how === 2.5 && { unseenLess: true as const, mostWrong: splitterDefaults.byHand.mostWrong }), ...(whole2 && { squareMm: splitterDefaults.byHand.squareMm }) };
    // The next best way is looked for past the same ways again: what came of those is known.
    const tries = new PullTries(), once = (more: WayAsk & StripAsk & AlongAsk, tried?: Set<number>): Made | null => {
      // Another cut than the last one looked at may be the one that is taken.
      const looked = new Map<PullCut, PullCut['parts'] | null>();
      const cut = cutPull(engine, from.mesh, from.on, { ...sizes, ...more }, onStage, along, tried, seen ? (made) => { const its = kept(made); looked.set(made, its); return its !== null; } : undefined, apart, tries), parts = looked.get(cut) ?? kept(cut);
      return parts && { cut, parts };
    };
    try {
      const usual = once({}, how > 2 ? undefined : failed[i]);
      if (!usual) continue;
      const off = (made: Made): boolean => !pull.comesOff || comesOffWith(made.cut, made.parts, pull.comesOff, pull.looseMm3), strip = !whole2 && backsIn(cleanup) ? stripInstead(usual, once, from, off) : usual;
      const first = !whole2 && backsIn(cleanup) && strip === usual ? cleanerWay(usual, once, from, off, pull.tries) : strip;
      const { cut, parts, even } = whole2 ? weighedCut(first, once, from, seen, pull.comesOff && { off: (made, parts) => comesOffWith(made, parts, pull.comesOff!, pull.looseMm3), caught: (made, parts) => catchesAt(made, parts, pull.comesOff!, pull.looseMm3) }, flatOnly, piecesIn(cleanup), back) : withCrumbs(first, back(first.parts), pull.comesOff ? (parts) => comesOffWith(first.cut, parts, pull.comesOff!, pull.looseMm3) : null), [peg] = cut.pegs, { endGapMm } = pull;
      const connectors: PartClean['connectors'] = peg ? [{ kind: 'peg', areaMm2: peg.widthMm ** 2, depthMm: peg.deepMm, holeMm: peg.deepMm + endGapMm, share: 0, ...(apart ? { places: cut.places.map((q) => ({ ...q, ...(asked && { asked: true as const }) })) } : { placed: cut.pegs.length }) }] : [];
      // By hand the seam of each part is made even once more, the cutter left teeth as wide as its mesh; what is said of the parts is counted before that, since it slides skin a little along itself.
      const made = { from, parts: even, fallbacks: cut.fallbacks, way: cut.way, ...(cut.flat && { flat: true as const }), keep: apart ? [] : pegBoxes(cut, gapMm, endGapMm), clean: { filled: false, connectors, why: peg ? null : cut.flat ? 'apart' : 'no-room', ...(!peg && cut.flat && { way: cut.way, ...(cut.aside && { aside: cut.aside }) }), supportMm3: null, down: null, ...(seen && leftOn(line, parts, seen)), ...(seen && banded && tookOn(line, banded, seen)) } } satisfies ReturnType<typeof pullOf>;
      // Too much of what is seen would end on the wrong part: only when it is asked for by hand, and nothing is better.
      if (apart && !byHand && tooRagged(line, parts)) {
        ragged ??= { ...made, clean: { ...made.clean, torn: true } };
        continue;
      }
      return made;
    } catch (e) {
      if (!(e instanceof MeshError) || isFatal(e)) throw e;
      if (e.code === 'falls-apart') waits = loose[i] = true;
      if (e.code === 'held') held = true;
      if (e.code === 'cut-failed') fails = true;
    } finally { tries.free(); }
  }
  if (mayWait === 'last') {
    if (ragged || (tiny && !waits)) throw new Error(STAYS);
  // From cleanup 25 also where the straight cut fails: a glove under the hair comes off well once the hair is off, and cut before that it locks both.
  } else if ((waits || held || tiny || ragged || (fails && mayWait === true && joinsIn(cleanup))) && mayWait) throw new Error(waits ? WAITS : HELD);
  return ragged;
}
/** Whether a cut leaves more of what is seen on the wrong part than `splitterDefaults.ragged` allows. */
function tooRagged({ mesh, on }: { mesh: Mesh; on: Uint8Array }, made: PullCut['parts']): boolean {
  const { nearMm, mostMm2, mostShare } = splitterDefaults.ragged, enough = Math.max(mostMm2, mostShare * on.reduce((s, yes, t) => s + (yes ? triangleArea(mesh.positions, mesh.indices, t) : 0), 0));
  return leftOver(mesh, on, made, { nearMm, enough }, () => inSight(mesh, splitterDefaults.pull.sight)) > enough;
}
type StripAsk = { strip?: Parameters<typeof cutPull>[3]['strip'] };
/** A cut along this way alone (`along` of `PullSizes`). */
type AlongAsk = { along?: Vec3 };
/** A cut straight off with the parts that are kept of it. */
interface Made { cut: PullCut; parts: PullCut['parts'] }
/**
 * The cut of a whole part taken off by hand, weighed against others (`weighed`): each is measured with the seam of its parts made even, which is
 * how they are kept, and the seam of each side of the cut on its own too; skin on the wrong side counts where it shows (`seen`), without what went with the part as asked: a loose piece (`along` of the
 * cut), a bow or a band that hangs on it alone (`wentWhole`). A way that cannot be cut, or does not pass, is no loss: what is there stays. `byPlace`: skin of a triangle that the line divided is told by where it lies (cleanup 35). `crumbs`: gives back what of a cut was left out as too small and shows, joined to its parts, or null (cleanup 35 too).
 */
function weighedCut(first: Made, once: (more: WayAsk) => Made | null, from: { mesh: Mesh; on: Uint8Array }, seen: Uint8Array | null, comes?: { off: (cut: PullCut, parts: PullCut['parts']) => boolean; caught: (cut: PullCut, parts: PullCut['parts']) => Vec3[] }, flatOnly = false, byPlace = false, crumbs?: (parts: PullCut['parts']) => PullCut['parts'] | null): Made & { even: PullCut['parts'] } {
  const { rough, seamAfter, seamBack, wholeShare } = splitterDefaults.byHand;
  const judge = (made: Made) => {
    const evened = (hold?: readonly Vec3[], share?: number): PullCut['parts'] => trueSeams(made.parts, from.mesh, share ? { ...seamAfter, mostMm: share * seamAfter.mostMm } : seamAfter, hold && { at: hold, reachMm: seamBack.reachMm });
    // The seam is there to look good on a cut that comes off: where the cut came off as it was made and catches with its seams even, the seam gives way
    // there and not the cut (`evenOff`), and the cut is weighed as it is then. A peg built in where only a flat face is of use is asked nothing.
    const kept = comes && !(flatOnly && !made.cut.flat) ? evenOff(made.parts, { even: evened, comes: (parts) => comes.off(made.cut, [...parts]), caught: (parts) => comes.caught(made.cut, [...parts]) }, seamBack) : null;
    const even = kept ? [...kept.parts] : evened(), seams = even.map((q) => seamRough(q.mesh, rough));
    const side = (chosen: boolean): number => seamOf(seams.filter((_, i) => even[i]!.chosen === chosen)).share;
    return { ...made, even, off: kept?.off, at: made.cut.at, flat: !!made.cut.flat, shares: [side(true), side(false)], wrongMm2: wrongSkin(from.mesh, from.on, even, seen, [...(made.cut.along ?? []), ...wentWhole(from.mesh, from.on, even, wholeShare)], byPlace), ...seamOf(seams) };
  };
  // Whether a cut comes off was asked of it as it is in the end, with its seams as they are kept: a way that was tried alone may catch.
  // The question also told the cut which way it comes off so (`aside`), which is what is shown and where loose pegs stand.
  const won = weighed(judge(first), (more) => { try { const made = once(more); return made && judge(made); } catch (e) { if (!(e instanceof MeshError) || isFatal(e)) throw e; return null; } }, splitterDefaults.byHand, comes && ((made) => made.off !== false), flatOnly);
  // Of the cut that is kept, what was left out as a crumb and shows goes back on the part it lies on, unless the part catches with it.
  const back = crumbs?.(won.parts), full = back && judge({ cut: won.cut, parts: back });
  return full && (full.off !== false || won.off === false) ? full : won;
}
/**
 * A cut of a plan, or in its place one for a long narrow joint (`splitterDefaults.pullStrip`): where a part with a flat back leaves much skin on the wrong side, the joint is
 * such a one, and that cut leaves clearly less there and comes off too.
 */
function stripInstead(made: Made, once: (more: StripAsk) => Made | null, from: { mesh: Mesh; on: Uint8Array }, comes: (made: Made) => boolean): Made {
  const { leastMm2, share, ...strip } = splitterDefaults.pullStrip, wrong = ({ cut, parts }: Made): number => wrongSkin(from.mesh, from.on, parts, null, cut.along, true), was = made.cut.flat ? wrong(made) : 0;
  if (was <= leastMm2) return made;
  try {
    const other = once({ strip });
    return other && wrong(other) <= share * was && comes(other) ? other : made;
  } catch (e) {
    if (!(e instanceof MeshError) || isFatal(e)) throw e;
    return made;
  }
}
/**
 * A cut of a plan, or one along another way (`splitterDefaults.pullCleaner`). The way is taken by a guess before anything is cut, and of ways about as clean the one with the most flat. Where the
 * finished cut with its flat face leaves much of what shows on the wrong side or bare, it is cut along the next ways too, and if one of them leaves less, along that one leaned a little each way.
 * The best that comes off is kept if it leaves clearly less of it.
 */
function cleanerWay(made: Made, once: (more: WayAsk & AlongAsk) => Made | null, from: { mesh: Mesh; on: Uint8Array }, comes: (made: Made) => boolean, ways: number): Made {
  const { leastMm2, share, leanBy } = splitterDefaults.pullCleaner;
  // Looking at what shows takes seconds: only where there is enough at all.
  if (!made.cut.flat || wrongSkin(from.mesh, from.on, made.parts, null, undefined, true) + lostSkin(from.mesh, made.parts) <= leastMm2) return made;
  const seen = shownFrom(from.mesh, splitterDefaults.pull.sight), torn = ({ parts }: Made): number => wrongSkin(from.mesh, from.on, parts, seen, undefined, true) + lostSkin(from.mesh, parts, seen), was = torn(made);
  if (was <= leastMm2) return made;
  let best = { made, left: was };
  // False when there is no such cut. One that is not better is not asked whether it comes off.
  const tried = (more: WayAsk & AlongAsk): Made | null => {
    try {
      const other = once(more), left = other ? torn(other) : Infinity;
      if (other && left < best.left && comes(other)) best = { made: other, left };
      return other;
    } catch (e) {
      if (!(e instanceof MeshError) || isFatal(e)) throw e;
      return null;
    }
  };
  for (const notWays = [made.cut.at]; notWays.length < ways && best.left > leastMm2;) {
    const other = tried({ notWays: [...notWays] });
    if (!other) break;
    notWays.push(other.cut.at);
  }
  // Each takes as long as a cut: where the first was the best of them, leaning it has not helped either.
  if (best.made === made) return made;
  const [u, v, w] = frameOf(best.made.cut.way);
  for (const [a, b] of [[leanBy, 0], [-leanBy, 0], [0, leanBy], [0, -leanBy]] as const) if (best.left > leastMm2) tried({ along: [0, 1, 2].map((k) => w[k]! + a * u[k]! + b * v[k]!) as Vec3 });
  return best.left <= share * was ? best.made : made;
}
/** A cut of a plan with what was left out as a crumb and shows back on its parts (`more`), unless it does not come off so. */
function withCrumbs(made: Made, more: PullCut['parts'] | null, comes: ((parts: PullCut['parts']) => boolean) | null): Made & { even: PullCut['parts'] } {
  const parts = more && (!comes || comes(more)) ? more : made.parts;
  return { ...made, parts, even: parts };
}
/** How much of the skin that shows on `mesh` a piece of it has, mm2, told by the triangles of the file. */
function shownOn(mesh: Mesh, seen: Uint8Array): (piece: Mesh) => number {
  const shows = new Set<number>();
  mesh.source.forEach((s, t) => { if (s >= 0 && seen[t]) shows.add(s); });
  return ({ positions, indices, source }) => source.reduce((sum, s, t) => sum + (s >= 0 && shows.has(s) ? triangleArea(positions, indices, t) : 0), 0);
}
/** The pieces of the rest that hang on nothing: large enough to count, and not the largest, which is the body. */
const strayOf = (list: readonly { chosen: boolean; volumeMm3: number }[]): number[] => {
  const rest = list.flatMap((p, i) => (p.chosen ? [] : [i])).sort((a, b) => list[b]!.volumeMm3 - list[a]!.volumeMm3);
  return rest.slice(1).filter((i) => list[i]!.volumeMm3 >= splitterDefaults.strayPiece.leastMm3);
};
/**
 * What was chosen together with the skin of pieces that came loose with it: they hung on the body by it alone, so cut with it they stay on it
 * and nothing new is cut. Each area of what was not chosen belongs to one piece; its corners tell which. Null when none is found.
 */
export function withLoose(mesh: TriMesh, on: Uint8Array, near: ArrayLike<number>, loose: readonly TriMesh[]): Uint8Array | null {
  const at = (p: ArrayLike<number>, i: number): string => `${p[3 * i]},${p[3 * i + 1]},${p[3 * i + 2]}`, corners = new Set<string>(), more = Uint8Array.from(on), met = Uint8Array.from(on);
  for (const { positions } of loose) for (let i = 0; i < positions.length / 3; i++) corners.add(at(positions, i));
  let any = false;
  for (let s = 0; s < on.length; s++) {
    if (met[s]) continue;
    const list = [s];
    let its = 0;
    met[s] = 1;
    for (let i = 0; i < list.length; i++) {
      const t = list[i]!;
      for (let k = 0; k < 3; k++) {
        its += Number(corners.has(at(mesh.positions, mesh.indices[3 * t + k]!)));
        const o = near[3 * t + k]!;
        if (o >= 0 && !met[o]) { met[o] = 1; list.push(o); }
      }
    }
    if (its <= 1.5 * list.length) continue;
    for (const t of list) more[t] = 1;
    any = true;
  }
  return any ? more : null;
}
/**
 * What was chosen and lies on another part after all, where that is enough to be seen. The parts say of each triangle which one of the
 * file it was, as the mesh that was cut does; one that the line itself divides belongs to both sides and is not counted.
 */
function leftOn({ mesh, on }: { mesh: Mesh; on: Uint8Array }, parts: readonly { mesh: Mesh; chosen: boolean }[], seen: Uint8Array): { leftMm2: number } | null {
  // What nobody sees when the parts are together is no loss.
  const mine = new Set<number>(), both = new Set<number>();
  mesh.source.forEach((s, t) => { if (s >= 0 && on[t] && seen[t]) mine.add(s); });
  mesh.source.forEach((s, t) => { if (!on[t] && mine.has(s)) both.add(s); });
  const mm2 = parts.reduce((sum, { mesh: { positions, indices, source }, chosen }) => (chosen ? sum : sum + source.reduce((a, s, t) => a + (mine.has(s) && !both.has(s) ? triangleArea(positions, indices, t) : 0), 0)), 0);
  return mm2 >= splitterDefaults.byHand.saidMm2 ? { leftMm2: mm2 } : null;
}
/** What goes round the chosen part and went along with it, where that is enough to be seen. */
function tookOn({ mesh: { positions, indices }, on }: { mesh: Mesh; on: Uint8Array }, banded: Uint8Array, seen: Uint8Array): { tookMm2: number } | null {
  const mm2 = banded.reduce((sum, yes, t) => sum + (yes && !on[t] && seen[t] ? triangleArea(positions, indices, t) : 0), 0);
  return mm2 >= splitterDefaults.byHand.saidMm2 ? { tookMm2: mm2 } : null;
}
/** The line of a planned cut: the edge it follows, or round the place its plane goes through. */
function lineOf(key: string, cut: { plane?: Plane; edge?: { loop: Vec3[] } }): Vec3[] | undefined {
  if (cut.edge || !cut.plane) return cut.edge?.loop;
  const { normal, point } = cut.plane, long = Math.hypot(...normal), n = normal.map((v) => v / long) as Vec3, off = (o: { centre: Vec3 }): number => Math.hypot(...o.centre.map((v, k) => v - point[k]!));
  const at = outlines(part(key), n, n[0] * point[0] + n[1] * point[1] + n[2] * point[2]).reduce<ReturnType<typeof outlines>[number] | null>((a, b) => (!a || off(b) < off(a) ? b : a), null);
  return at ? Array.from({ length: at.rim }, (_, i) => [at.face.positions[3 * i]!, at.face.positions[3 * i + 1]!, at.face.positions[3 * i + 2]!] as Vec3) : undefined;
}
function connectorFor(mesh: Mesh, on: Uint8Array, toward?: Vec3): 'plug' | 'bars' | 'peg' | 'seat' {
  const p = mesh.positions, x = mesh.indices, n: Vec3 = [0, 0, 0], pts: Vec3[] = [];
  on.forEach((yes, t) => {
    if (!yes) return;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    n[0] += uy * vz - uz * vy;
    n[1] += uz * vx - ux * vz;
    n[2] += ux * vy - uy * vx;
    if (pts.length < 20000) pts.push([p[a]!, p[a + 1]!, p[a + 2]!]);
  });
  const dir = toward ?? n, l = Math.hypot(...dir) || 1, w = dir.map((v) => v / l) as Vec3;
  const k = Math.abs(w[0]) < 0.6 ? 0 : 1, e: Vec3 = k ? [0, 1, 0] : [1, 0, 0], d = e[0] * w[0] + e[1] * w[1] + e[2] * w[2];
  const u0 = e.map((v, i) => v - d * w[i]!) as Vec3, ul = Math.hypot(...u0), u = u0.map((v) => v / ul) as Vec3, v: Vec3 = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  const A = pts.map((q) => q[0] * u[0] + q[1] * u[1] + q[2] * u[2]), B = pts.map((q) => q[0] * v[0] + q[1] * v[1] + q[2] * v[2]), H = pts.map((q) => q[0] * w[0] + q[1] * w[1] + q[2] * w[2]);
  const ma = A.reduce((s, q) => s + q, 0) / A.length, mb = B.reduce((s, q) => s + q, 0) / B.length;
  let xx = 0, xy = 0, yy = 0;
  A.forEach((a, i) => { xx += (a - ma) ** 2; xy += (a - ma) * (B[i]! - mb); yy += (B[i]! - mb) ** 2; });
  const turn = Math.atan2(2 * xy, xx - yy) / 2, c = Math.cos(turn), s = Math.sin(turn);
  const L = A.map((a, i) => c * (a - ma) + s * (B[i]! - mb)), W = A.map((a, i) => -s * (a - ma) + c * (B[i]! - mb));
  const long = Math.max(...L) - Math.min(...L), wide = Math.max(...W) - Math.min(...W), high = Math.max(...H) - Math.min(...H), size = Math.sqrt(Math.max(1e-6, (Math.PI / 4) * long * wide));
  // As `flatness` measures it: against the face as it is seen along the way it faces, which is half of what its triangles add up to.
  const seen = Math.sqrt(Math.max(1e-6, Math.hypot(...n) / 2));
  if (!toward && high < splitterDefaults.inlay.flat * seen) return 'seat';
  return high >= 1.5 * size ? 'peg' : long >= 2.2 * wide ? 'bars' : 'plug';
}
/** The parts of a split as they are handed on, with what filling and connecting did to each (`c`, when it was asked for). */
function handOn(key: string, list: readonly { mesh: Mesh; chosen: boolean }[], c: CleanSplit | null): ObjectCutData['parts'] {
  return list.map((p, i) => {
    const name = `${key}.${i + 1}`, done = c?.parts[i];
    parts.set(name, p.mesh);
    return {
      ...dataOf(name), chosen: p.chosen, out: wayOut(p.mesh),
      ...(done && { clean: { filled: done.filled, connectors: done.connectors.map(({ kind, areaMm2, depthMm, holeMm, share, placed, places }) => ({ kind, areaMm2, depthMm, holeMm, share, ...(placed && { placed }), ...(places && { places }) })), why: done.why, supportMm3: done.supportMm3, down: done.down, ...(done.seat && { seat: true }) } }),
    };
  });
}

export interface CutReport extends CutCheck { keys: string[]; groups: number[] }
/** The check after a cut only tells: when it fails itself, the finished cut stays and there is no report. */
function unlessItFails<T>(check: () => T): T | undefined {
  try {
    return check();
  } catch (e) {
    console.warn('The check after the cut failed. The cut is kept.', e);
    return undefined;
  }
}
/** Only called on a kept result. Use the final geometry with its provenance before cosmetic recolouring. */
function measured(before: Mesh, made: PartData[], list: readonly { mesh: Mesh; side?: number; chosen?: boolean }[], request: CutRequest, groups = list.map((p) => p.side ?? Number(!!p.chosen))): CutReport | undefined {
  return unlessItFails(() => {
    const seen = (): Uint8Array => shownFrom(before, splitterDefaults.pull.sight);
    const result: CutCheck = cutCheck(before, list.map(({ mesh }, i) => ({ mesh, group: groups[i]! })), { seen, ...request }, splitterDefaults.cutCheck);
    const report = { ...result, keys: made.map((p) => p.key), groups };
    for (const p of made) p.cutCheck = report;
    return report;
  });
}

/**
 * Whether a finished cut left too much skin that shows on neither part, or on the wrong one (`plannedCut`): of a figure of the usual height
 * (`figure` is the whole one, also when a cuff comes off a sleeve), or as a share of the skin of what was cut off (`its`), whichever is more: a whole head of hair is not left on for a hole that is next to nothing on it.
 * While the part can still wait (not `last`) the share does not count, as hair came off without a hole after the parts beside it were gone, and only
 * `whileWaiting` as much may be on the wrong one. No less may be missing: an arm that lost 3 mm2 had to wait, and hair and bodice could not be cut after it.
 */
function isBare(figure: Mesh, its: readonly Mesh[], check: CutReport | undefined, last: boolean): boolean {
  if (!check) return false;
  const { bareMm2, wrongMm2, bareShare, wrongShare, whileWaiting } = splitterDefaults.plannedCut, skin = !last ? 0 : its.reduce((sum, m) => sum + chosenSkin(m, new Uint8Array(m.source.length)).all, 0);
  const most = (mm2: number, share: number): number => Math.max(share * skin, lostSkinMost(figure.positions, mm2, splitterDefaults.height.usualMm));
  return check.missingMm2 > most(bareMm2, bareShare) || check.patches.reduce((sum, p) => sum + p.mm2, 0) > most(last ? wrongMm2 : whileWaiting * wrongMm2, wrongShare);
}

/** What was done to the seams of a cut by itself: `even`, laid along one even line; `fixedMm2`, how much skin beside them took the colour of its own side. */
export interface Seams { even: boolean; fixedMm2: number }
/** The parts of a cut with the colour beside their seams put right: slivers of the other side's colour take that of their own (`ownColours`). `choice`: what was chosen, for a cut that follows a choice. */
async function ownSides(list: readonly Mesh[], number: number, choice: CutChoice | null = null): Promise<{ list: Mesh[]; fixedMm2: number }> {
  const rgb = await (triangleColours ??= coloursByTriangle()), mixed = mixedTriangles, stray = strayColours;
  if (!rgb) return { list: [...list], fixedMm2: 0 };
  const { sources, recolouredMm2 } = ownColours(list, (s) => (s < 0 ? null : [rgb[3 * s]!, rgb[3 * s + 1]!, rgb[3 * s + 2]!]), mixed && ((s) => mixed[s] === 1), { ...splitterDefaults.seamColour, ...(tidyIn(number) && { blur: splitterDefaults.seamBlur }) }, choice, stray && ((s) => [stray[3 * s]!, stray[3 * s + 1]!, stray[3 * s + 2]!]));
  return { list: list.map((mesh, i) => ({ ...mesh, source: sources[i]! })), fixedMm2: recolouredMm2 };
}
/** The claws of a foot as one piece, in one colour: what of the sole came along in the strip under it shows that of the claws. */
async function clawColoured(piece: Mesh, { mesh, on }: { mesh: Mesh; on: Uint8Array }): Promise<Mesh> {
  const rgb = await (triangleColours ??= coloursByTriangle()), claws = new Set<number>();
  if (!rgb) return piece;
  on.forEach((v, t) => { if (v) claws.add(mesh.source[t]!); });
  return { ...piece, source: oneColour(piece, (t) => claws.has(piece.source[t]!), (s) => { const m = Math.max(s, likeOf(s)); return [rgb[3 * m]!, rgb[3 * m + 1]!, rgb[3 * m + 2]!]; }, splitterDefaults.seamBlur.differs) };
}
/** How the wall of a cut through a groove goes, and through how much air it follows its line. */
const grooveCut = (): { wallDeg: number; foldMm: number } => ({ wallDeg: splitterDefaults.curveCut.wallDeg, foldMm: splitterDefaults.edgeCut.clean.clear.foldMm });
/** The sizes of a cut along a line, as a step with this cleanup number makes it: from 13 without hairs of skin beside the line. */
const loopSizes = (fix: number): CurveCutSizes => ({ ...CURVE_CUT_SIZES, ...splitterDefaults.curveCut, madeIsSkin: fix > 0, ...(tidyIn(fix) && { beadMm: splitterDefaults.seamBeadMm }) });
/** The parts of a straight cut or a cut along a line, largest first or as they come. `fix`: with the colour beside the seam put right; the line stays where it is. */
async function sidesOf<P extends { mesh: Mesh }>(list: P[], fix: number): Promise<{ list: P[]; physical: P[]; seams?: Seams }> {
  if (!fix) return { list, physical: list };
  const physical = tidyIn(fix) ? list.map((p) => ({ ...p, mesh: asSaved(p.mesh) })) : list;
  const own = await ownSides(physical.map((p) => p.mesh), fix);
  return { physical, list: list.map((p, i) => ({ ...p, mesh: own.list[i]! })), seams: { even: false, fixedMm2: own.fixedMm2 } };
}
/** The sizes of the even line of a cut. From the cleanup that evens the seams of parts a small ring, an eye or a dot, gets a softer line of its own (`evenRing`): before, one too short stayed in teeth, and one a little longer was drawn in. */
const lineSizes = (cleanup: number, more?: Partial<Parameters<typeof evenSeam>[2]>): Parameters<typeof evenSeam>[2] => ({ ...splitterDefaults.evenSeam, ...more, ...(seamsIn(cleanup) && { ...splitterDefaults.evenRing, givenMm: splitterDefaults.evenGiven.givenMm, givenCurtainMm: splitterDefaults.evenGiven.curtainMm }) });
/** What is chosen with its edge made one even line, and the surface divided on it (`evenSeam`). `end`: a plane it ends at, where its colour goes on. `given`: lines it was drawn along, which its edge takes where `sizes` say how near. As it was when there is nothing to make even. */
async function evened(mesh: Mesh, on: Uint8Array, end?: Plane, sizes: Parameters<typeof evenSeam>[2] = splitterDefaults.evenSeam, given?: readonly GivenLine[]): Promise<{ mesh: Mesh; on: Uint8Array; even: boolean; smoothed?: boolean }> {
  const rgb = end ? await (triangleColours ??= coloursByTriangle()) : null, model = (t: number): number => Math.max(mesh.source[t]!, likeOf(mesh.source[t]!)), sum = [0, 0, 0, 0];
  if (end) on = onSkin(mesh, on);
  if (rgb) on.forEach((v, t) => { const s = model(t); if (v && s >= 0) { const a = triangleArea(mesh.positions, mesh.indices, t); for (let k = 0; k < 3; k++) sum[k]! += a * rgb[3 * s + k]!; sum[3]! += a; } });
  const same = (t: number): boolean => { const s = model(t); return !!rgb && s >= 0 && Math.hypot(...[0, 1, 2].map((k) => rgb[3 * s + k]! - sum[k]! / sum[3]!)) < splitterDefaults.seamColour.offLine; };
  const even = evenSeam(mesh, on, sizes, end ? { ...end, same } : null, undefined, given);
  return even ? { mesh: { ...even.mesh, source: even.mesh.source.map((t) => mesh.source[t]!) }, on: even.on, even: true, smoothed: even.lines.length > 0 && even.lines.every((l) => l.offMm > 0) } : { mesh, on, even: false };
}

/** From cleanup 35: what stands out of the skin, an arm or a collar, is no eye and no mouth (`markLies`). */
function standsOut(mesh: Mesh, on: Uint8Array, cleanup: number | undefined): boolean {
  if (!piecesIn(cleanup ?? 0)) return false;
  const { flat, out } = liesIn(mesh, on);
  return flat < splitterDefaults.markLies.flat && out > splitterDefaults.markLies.out;
}
/** Something small on even skin, an eye, with all of its lashes and rim (`wholeMark`); null where there is no such thing. */
async function wholeOf(mesh: Mesh, on: Uint8Array, cleanup: number | undefined): Promise<{ on: Uint8Array; isMargin: (source: number) => boolean; isStray: (source: number) => boolean } | null> {
  const rgb = await (triangleColours ??= coloursByTriangle()), model = (t: number): number => Math.max(mesh.source[t]!, likeOf(mesh.source[t]!));
  if (!rgb || !smallOn(mesh, on)) return null;
  // An arm between a sleeve and a glove has no lashes: with the rim of an eye it took a wedge of the bodice along.
  if (standsOut(mesh, on, cleanup)) return null;
  const mark = wholeMark(mesh, on, (t) => { const s = model(t); return s < 0 ? null : [rgb[3 * s]!, rgb[3 * s + 1]!, rgb[3 * s + 2]!]; }, { ...splitterDefaults.wholeMark, ...(looseIn(cleanup) && splitterDefaults.dividedMark) }), its = new Set<number>(), stray = new Set<number>();
  mark?.on.forEach((v, t) => { if (v && !mark.margin[t]) its.add(model(t)); });
  mark?.stray.forEach((v, t) => { if (v) stray.add(model(t)); });
  // All other skin that comes off with it, too: between two lashes, and under one that hangs over.
  return mark && { on: mark.on, isMargin: (s) => !its.has(s), isStray: (s) => stray.has(s) || its.has(s) };
}
/** The split of `cutOut`, once there is room for it. */
async function splitPart(engine: Engine, key: string, { mesh: whole, line }: { mesh: Mesh; /** What is chosen with its edge made even, and the surface divided on it. */ line: { mesh: Mesh; on: Uint8Array; smoothed?: boolean } | null }, object: string | string[], deeper: Deeper | null, limit: number | undefined, clean: CleanAsk | null, smoothSeam: boolean, onStage: ((stage: ObjectStage, attempt: number) => void) | undefined, fix: number): Promise<{ parts: ObjectCutData['parts']; finish: () => ObjectCutData }> {
  const skipped: { index: number; why: string }[] = [];
  const alongLine = (): ObjectCut | null => {
    if (!line) return null;
    try {
      const made = cutObject(engine, line.mesh, line.on, onStage, deeper), closed = closedParts(whole, made.parts);
      return closed && { ...made, parts: closed };
    } catch (e) {
      if (!(e instanceof MeshError)) throw e;
      return null;
    }
  };
  // Along the even line, or along the triangles where that cannot be cut or leaves a part open.
  const straight = alongLine(), mesh = straight ? line!.mesh : whole, reports: ColourReport[] = [];
  const cut = straight ?? (Array.isArray(object) ? { parts: cutColours(engine, whole, object, onStage, skipped, smoothSeam, fix && smoothSeam ? lineSizes(fix, { speckMm2: splitterDefaults.seamColour.crumbMm2 }) : null, reports), blocked: false } : cutObject(engine, whole, unpackChoice(whole, object), onStage, deeper));
  // From here the parts are what is kept and shown: each triangle counts as what it is shown as (after a smooth seam).
  const r = { ...cut, parts: cut.parts.map((p) => ({ ...p, mesh: painted(p.mesh) })) };
  // What comes loose inside is no part, and a crumb that shows leaves no bare place: both go back to what they lie on.
  // So it is where a part is cut as it is, with no filling, as the last try of a plan is: that goes by the number its seams are kept with.
  const number = clean ? clean.cleanup : fix;
  if (piecesIn(number) && !Array.isArray(object) && r.parts.length > 2) {
    const back = lumpsBack(engine, r.parts, shownOn(mesh, shownFrom(mesh, splitterDefaults.pull.sight)), splitterDefaults.crumbsBack, { ...crumbSizes(number), ...splitterDefaults.hiddenCrumb });
    if (back) r.parts = cut.parts = back;
  }
  const { repair: { aroundMm }, pegs: { widthsMm, endGapMm }, wayUp: { overhangDeg } } = splitterDefaults;
  let c = clean && cleanSplit(engine, mesh, r.parts, { fill: clean.fill, kind: clean.kind, gapMm: clean.gapMm, cleanup: clean.cleanup, endGapMm, aroundMm, widthsMm, overhangDeg, countDeg: splitterDefaults.layWay.overhangDeg, ...splitterDefaults.clean.sizes, ...(patchesIn(clean.cleanup) && { patch: splitterDefaults.clean.patch }), ...(clean.seatMm && { seat: true, seatMm: clean.seatMm }) }, await (triangleColours ??= coloursByTriangle()));
  // No crumb becomes a part, also where it is cut without filling: such a cut goes by the number its seams are kept with.
  if (crumbsIn(clean ? clean.cleanup : fix) && !Array.isArray(object)) {
    const crumb = cutCrumbs(r.parts.map((p, i) => c?.parts[i] ?? p), { ...crumbSizes(clean ? clean.cleanup : fix), ...(looseIn(clean ? clean.cleanup : fix) && splitterDefaults.hiddenCrumb) }), stays = <T,>(list: readonly T[]): T[] => list.filter((_, i) => !crumb[i]);
    r.parts = stays(r.parts);
    cut.parts = stays(cut.parts);
    if (c) c = { ...c, parts: stays(c.parts) };
  }
  if (limit && r.parts.length > limit) throw new Error('This would make too many parts. Take away an object or raise the part limit.');
  const done = c?.parts ?? r.parts, from = straight ? line! : Array.isArray(object) ? null : { mesh: whole, on: unpackChoice(whole, object) }, own = fix ? await ownSides(done.map((p) => p.mesh), fix, from && { ...from, rest: done.map((p) => !p.chosen) }) : null;
  const made = handOn(key, own ? done.map((p, i) => ({ ...p, mesh: own.list[i]! })) : done, c), seats = seatsOf(key, made.map((p) => ({ ...p, goes: p.chosen })), fix, { withinMm: TOUCHING_MM });
  // A colour that stays with the rest is named, in the page, by the colour the list showed for it: the numbers of the parts change.
  return { parts: made, finish: () => {
    const multi = Array.isArray(object), smoothed = multi ? reports.length > 0 && reports.every((r) => r.even) : !!straight && !!line?.smoothed;
    // Held against the line it was cut along, one for each colour, and not against the ragged edge of the colour.
    const areas = multi ? reports.map(({ asked }, i) => ({ ...asked!, group: i + 1 })) : [{ ...from!, group: 1 }];
    const fallbacks = multi ? reports.flatMap((r) => r.fallbacks) : [
      ...('fallbacks' in cut ? cut.fallbacks ?? [] : []),
      ...(fix && !smoothed && !clean?.stand ? [straight ? 'A short edge kept its steps.' : 'The smooth cut did not fit. The original edge was used.'] : []),
    ];
    const cutCheck = measured(whole, made, c ? done : cut.parts, { areas, smoothed, fallbacks, ...(clean && { gapMm: clean.gapMm }) }, multi ? made.map((_, i) => i) : undefined);
    return Comlink.transfer({ cutCheck, seats, parts: made, blocked: r.blocked, ...(c && { unfilled: c.unfilled, seated: c.seated, failed: c.failed, safer: c.safer }), ...(skipped.length && { skipped }), ...(own && { seams: { even: smoothed, fixedMm2: own.fixedMm2 } }) }, made.flatMap(buffersOf));
  } };
}

/** Which crumbs a cut leaves out: a small one of what was chosen only from cleanup 25. */
const crumbSizes = (cleanup: number | undefined): CutCrumbSizes => (joinsIn(cleanup) ? splitterDefaults.cutCrumbs : { ...splitterDefaults.cutCrumbs, chosenShare: 0 });
/** The cut of an eye without the specks it leaves beside it, too small to be printed. One kept with an older cleanup keeps them, as they were counted then. */
function bareInlay<T extends InlayCut>(cut: T, cleanup: number | undefined): T {
  if (!cuffsIn(cleanup)) return cut;
  const { speckMm } = splitterDefaults.cutCrumbs, sizes = crumbSizes(undefined), speck = cutCrumbs(cut.parts.map((p) => ({ ...p, mesh: p.mesh as Mesh })), { ...sizes, longMm: speckMm, chosenMm: speckMm });
  return { ...cut, parts: cut.parts.filter((_, i) => !speck[i]) };
}

/** What the splitting tools ask of this worker (CX-56). */
const tools = toolDesk({
  part, engine: ready, loopSizes, whole: figureOf, faces,
  behindLine: (key, dots, legs) => {
    const skin = seamSkinOf(key, false), seam = seamThrough(skin, dots, true, { ...SEAM_SIZES, ...splitterDefaults.seam, groove: 0 }), { line, by, tops, covered } = pastFront(skin, seam.points, dotPlaces(seam.points, dots), true, legs);
    return { line, by, tops, covered, beside: legs.flatMap((i) => [dots[i]!, dots[(i + 1) % dots.length]!]) };
  }, skin: (key) => { seamSkinOf(key, false); void edgesOf(key).catch(() => undefined); }, around: (key, plane) => lineOf(key, { plane }),
  colours: async (mesh) => { const rgb = await (triangleColours ??= coloursByTriangle()); return rgb && localColours(mesh, rgb); },
  keep: async (key, list, fix, way, line, flat) => {
    dropCutter();
    const own = await sidesOf(list, fix), made = own.list.map((p, i) => {
      const name = `${key}.${i + 1}`;
      parts.set(name, p.mesh);
      return { ...dataOf(name), side: p.side };
    });
    return { cutCheck: measured(part(key), made, own.physical, { line }), parts: made, seats: seatsOf(key, made.map((p) => ({ key: p.key, goes: p.side === 1 })), fix, { way, withinMm: TOUCHING_MM, ...(flat && { flat }) }), ...(own.seams && { seams: own.seams }) };
  },
});

/** Whether a rough place lies along the faces of a cut. */
const besideCut = (mesh: Mesh, near: Int32Array, r: { triangles: number[] }): boolean => r.triangles.some((t) => mesh.source[t] === -1 || [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && mesh.source[o] === -1; }));
/** Of the whole figure: which things of the plan are too small for a joint of their own, a mouth, and stay on what they lie on (beside a face alone a mouth is not small); and the skin of each, mm2, that of the body last. */
export interface JointThings { small: number[]; mm2: number[] }
/** What `even` made last, for the step that follows it. */
let lastEven: { mesh: Mesh; triangles: number[]; made: RepairResult } | null = null;
/** What a cut by hand needs in a worker of its own: the part, the skin it came from with its colours, and the parts before it that were brushed. */
async function handInput(key: string) {
  dropCutter(); // its memory is needed there
  const mesh = part(key), rgb = await (triangleColours ??= coloursByTriangle()), brushes: { key: string; mesh: Mesh; was: Float32Array }[] = [];
  for (let k = key; k; k = k.slice(0, Math.max(0, k.lastIndexOf('.')))) {
    const parent = parts.get(k), brush = parent && brushed.get(parent);
    if (parent && brush) brushes.unshift({ key: k, mesh: parent, was: brush.was });
  }
  return { key, mesh, tried: triedOn(mesh), placed: placed!, look, rgb, mixed: mixedTriangles, stray: strayColours, brushes };
}
/** What the page may ask of the tools. The two that the worker asks itself stay here: under the same names as in the second worker (`pick.worker.ts`), a worker that stands in for both would ask itself without end. */
const { facing: _facing, pickNames: _pickNames, ...forPage } = tools;
const api = {
  handInput,
  loadHand(input: Awaited<ReturnType<typeof handInput>>): void {
    ({ placed, look, mixed: mixedTriangles, stray: strayColours } = input);
    triangleColours = Promise.resolve(input.rgb);
    for (const b of input.brushes) { parts.set(b.key, b.mesh); setBrushed(b.key, b.mesh, b.was); }
    parts.set(input.key, input.mesh);
    loadTried(input.tried);
  },
  handParts(keys: string[]): [string, Mesh][] {
    return keys.map((key) => [key, part(key)]);
  },
  /** What this cut gave before, with its parts put back: `keptResults.ts` knows; else null. */
  async handKnown(_what: string, _asked: unknown[]): Promise<boolean> { return false; },
  /** Puts back the parts that `handKnown` found last, and gives their answer; null when they do not fit any more. */
  async handBack(): Promise<unknown> { return null; },
  /** The parts that a cut by hand gave. `what`, `asked`, `answer`: the cut, for what is kept of it (`keptResults.ts`). */
  keepHand(made: [string, Mesh][], _what: string, _asked: unknown[], _answer: unknown): void {
    loadTried(null);
    dropCutter();
    for (const [key, mesh] of made) parts.set(key, mesh);
  },
  async open(name: string, data: ArrayBuffer): Promise<Opened> {
    const m = readModel(name, new Uint8Array(data));
    missing = false;
    const picture = await onePicture(m), colours = picture ? undefined : await coloursOf(m, () => { missing = true; });
    const one = picture && m.pictures[m.materials[0]!.picture!]!;
    onlyPicture = one && { bytes: one.bytes.slice(), mime: one.mime };
    partPaint.forget();
    shaped = triangleColours = objects = mixedTriangles = strayColours = readPicture = touchPaint = null;
    look = picture ? { uv: m.uv! } : colours && { colours };
    file = { ...m, pictures: [] };
    const { min, max } = bounds(m.positions);
    const opened: Opened = { triangles: m.indices.length / 3, coloured: m.coloured, picture, pictureMissing: missing, coloursElsewhere: !!m.coloursElsewhere, ...(m.leftOut && { leftOut: m.leftOut }), size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], up: m.up, unitMm: m.unitMm };
    return Comlink.transfer(opened, picture ? [picture] : []);
  },

  /** Puts the whole model at its place and size. Parts made before are gone. */
  settle(scale: number, turns: number, pose?: Pose): PartData {
    if (!file) throw new Error('No model is open.');
    dropCutter();
    objects = null;
    parts.clear();
    byName.clear();
    heldParts = telling = null;
    touchPaint = null;
    placed = { positions: place(pose ? posed(file.positions, pose) : file.positions, { scale, turns }), indices: file.indices };
    parts.set('0', connect(placed));
    const d = dataOf('0');
    return Comlink.transfer(d, buffersOf(d));
  },

  /** The whole model another size, after it was made ready at the one it had (`SizeStep`). It keeps its name, and all that is known of it but for places. */
  resize(key: string, factor: number): PartData {
    const mesh = part(key), at = (m: TriMesh): Float32Array => m.positions.map((v) => v * factor), as = (m: Mesh): Mesh => { const made = { ...m, positions: at(m) }; if (fixed.has(m)) fixed.add(made); return made; };
    if (mesh.source.includes(-1) || !placed) throw new Error('Only the whole model can be made another size.');
    dropCutter();
    objects = touchPaint = null;
    const made = as(mesh), under = planned.get(mesh), health = checked.get(mesh);
    if (under) planned.set(made, as(under), planned.lent(mesh));
    if (health) checked.set(made, { ...health, volumeMm3: health.volumeMm3 * factor ** 3, issues: health.issues.map((i) => ({ ...i, at: i.at.map((q) => q.map((v) => v * factor) as Vec3) })) });
    placed = { positions: at(placed), indices: placed.indices };
    found = new Map([...found].map(([k, l]) => [k, l.map((q) => q.map((v) => v * factor) as Vec3)]));
    parts.set(key, made);
    const d = dataOf(key);
    return Comlink.transfer(d, buffersOf(d));
  },
  /** Scale a copy of the exact painted skin. The original stays available for Cancel and Undo. */
  paintSkin(key: string, factor: number): Mesh | null {
    const m = parts.get(key);
    return m ? { positions: m.positions.map((v) => v * factor), indices: m.indices, source: m.source } : null;
  },
  paintAtSize(key: string, mesh: Mesh, paint: HandPaint): HandPaint {
    const to = part(key), of = coatsOn(paint, mesh.source.length);
    if (!of) throw new Error('The paint could not be read at the previous size.');
    if (!paint.coats.length || (paint.coats.length === 1 && paint.coats[0]!.on === undefined)) return { ...paint, triangles: to.source.length };
    const next = packCoats<FilamentCoat>(carryCoats([{ mesh, of }], to, Infinity), paint.coats);
    if (next.coats.length !== paint.coats.length) throw new Error('Some paint could not be placed at this size.');
    return next;
  },
  /** Where these triangles of a part are, in its middle. */
  middles(key: string, triangles: number[]): Vec3[] {
    const { positions: p, indices: x } = part(key);
    return triangles.map((t) => [0, 1, 2].map((c) => (p[3 * x[3 * t]! + c]! + p[3 * x[3 * t + 1]! + c]! + p[3 * x[3 * t + 2]! + c]!) / 3) as Vec3);
  },
  /** The triangles of a part at these places, each once; -1 where there is none within `farMm`. */
  trianglesAt(key: string, at: Vec3[], farMm: number): number[] {
    const m = part(key), tree = new TriTree(m.positions, m.indices);
    return at.map((q) => tree.nearestTriangle(...q, farMm));
  },
  /** How large the file is with what the 3D Editor did to it, in its own units. */
  sizeWith(pose: Pose): Vec3 {
    if (!file) throw new Error('No model is open.');
    return posedSize(file.positions, pose);
  },
  /** The parts as they are now, for the 3D Editor: with one colour for each triangle, as in the file. Faces made by a cut get the one most of the part has. */
  /** `clean`: with the colours as they are shown. */
  /** `print`: in these filaments, as "As printed" shows them; else in the colours of the file. */
  async bodies(keys: string[], clean: ColourAsk | null = null, print: InFilaments | null = null): Promise<Body[]> {
    const solid = file?.solid && placed ? placesNow(file.solid, file, placed) : [];
    const rgb = await (triangleColours ??= coloursByTriangle()), show = await partPaint.over(clean), by = rgb && print && (await printsIn(print.most, print.to, print.colours, print.hand)), inks = print?.hexes.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
    const out = keys.map((key): Body => {
      const mesh = show(key, part(key)), here = placesOn(solid, mesh), body: Body = { key, positions: mesh.positions.slice(), indices: mesh.indices.slice(), ...(here.length && { solid: here }) };
      if (!rgb) return body;
      if (by && inks) {
        const raw = part(key), { filament, paint } = by(key, raw, mesh, print.painted, { mesh: raw }), of = new Uint8Array(mesh.source.length), seen = new Uint8Array(3 * of.length);
        for (let t = 0; t < of.length; t++) {
          of[t] = (paint?.[t] || filament) - 1;
          const ink = inks[of[t]!]!;
          seen[3 * t] = ink[0]!;
          seen[3 * t + 1] = ink[1]!;
          seen[3 * t + 2] = ink[2]!;
        }
        return { ...body, rgb: seen, of };
      }
      const own = new Uint8Array(mesh.indices.length), area = new Map<number, number>(), bare: number[] = [];
      for (let t = 0; t < mesh.source.length; t++) {
        const s = Math.max(mesh.source[t]!, likeOf(mesh.source[t]!));
        if (s < 0) { bare.push(t); continue; }
        own[3 * t] = rgb[3 * s]!;
        own[3 * t + 1] = rgb[3 * s + 1]!;
        own[3 * t + 2] = rgb[3 * s + 2]!;
      }
      // Only unpainted faces need the dominant color. Sum in the original
      // triangle order so equal areas still choose the first color.
      if (!bare.length) return { ...body, rgb: own };
      for (let t = 0; t < mesh.source.length; t++) {
        if (Math.max(mesh.source[t]!, likeOf(mesh.source[t]!)) < 0) continue;
        const c = ((own[3 * t]! >> 4) << 8) | ((own[3 * t + 1]! >> 4) << 4) | (own[3 * t + 2]! >> 4);
        area.set(c, (area.get(c) ?? 0) + triangleArea(mesh.positions, mesh.indices, t));
      }
      const most = [...area].reduce((a, b) => (b[1] > a[1] ? b : a), [0xccc, 0])[0];
      for (const t of bare) own.set([(most >> 8) * 17, ((most >> 4) & 15) * 17, (most & 15) * 17], 3 * t);
      return { ...body, rgb: own };
    });
    return Comlink.transfer(out, out.flatMap((b) => [b.positions.buffer, b.indices.buffer, ...(b.rgb ? [b.rgb.buffer] : []), ...(b.of ? [b.of.buffer] : [])]) as ArrayBuffer[]);
  },

  async check(): Promise<Health> {
    const mesh = part('0'), h = checkMesh(await ready(), mesh);
    checked.set(mesh, h);
    found = new Map(h.issues.map((i) => [i.kind, i.at]));
    return { ready: h.ready, bodies: h.shells, issues: h.issues.map(({ kind, count, at }) => ({ kind, count, shown: at.length })) };
  },
  /** Rough places of the model as it was opened, worst first, each as its triangles and as a place to show. */
  /** `key`: another part than the model as it was opened; `seams`: only rough places along the faces of its cuts. */
  rough(key = '0', seams = false): { places: PlaceData[]; triangles: number[][]; roughMm: number[] } {
    const mesh = part(key), { positions: q, indices: x } = mesh, near = seams ? neighboursOf(x, q.length / 3) : null;
    const list = roughIn(mesh).filter((r) => !near || besideCut(mesh, near, r));
    return {
      triangles: list.map((r) => r.triangles),
      roughMm: list.map((r) => r.roughMm),
      places: list.map((r, id) => {
        const positions = new Float32Array(9 * r.triangles.length);
        r.triangles.forEach((t, i) => { for (let c = 0; c < 3; c++) { const v = 3 * x[3 * t + c]!; positions.set(q.subarray(v, v + 3), 9 * i + 3 * c); } });
        return placeOf({ id, centre: r.centre, areaMm2: r.areaMm2, face: { positions, indices: Uint32Array.from({ length: 3 * r.triangles.length }, (_, i) => i) } });
      }),
    };
  },
  /**
   * Which rough places can be made smooth without moving further than the limit (`evenOut`): the triangles of those, and how
   * many there are and stay as they were. What comes out is kept for the `smooth` that follows. `seams`: as for `rough`.
   */
  async even(key: string, limit: EvenLimit, seams = false): Promise<{ triangles: number[]; places: number; stayed: number }> {
    const engine = await ready(), mesh = part(key), near = seams ? neighboursOf(mesh.indices, mesh.positions.length / 3) : null, list = roughIn(mesh).filter((r) => !near || besideCut(mesh, near, r));
    if (!list.length) return { triangles: [], places: 0, stayed: 0 };
    const colours = await (triangleColours ??= coloursByTriangle());
    dropCutter(); // its memory is needed
    let r: ReturnType<typeof evenOut>;
    const stay = keptDesk.of(mesh, keptDesk.on(mesh))?.faces(mesh);
    try { r = evenOut(engine, mesh, list, limit, colours, stay); } catch (e) { if (isFatal(e)) throw e; return { triangles: [], places: list.length, stayed: list.length }; }
    const triangles = [...new Set(list.flatMap((q, i) => (r.places[i]!.made ? q.triangles.filter((t) => !stay?.[t]) : [])))].sort((a, b) => a - b);
    lastEven = r.made && { mesh, triangles, made: r.made };
    return { triangles, places: list.length, stayed: r.places.filter((q) => !q.made).length };
  },
  /** Where the check found one kind of fault, or every faulty edge, on the model as it was opened, or as a step left it that says so: the surface around each point, near points as one place. */
  marks(kind: MeshIssueKind | 'edges', aroundMm: number, key = '0'): PlaceData[] {
    const mesh = part(key), { positions: q, indices: x } = mesh;
    if (kind === 'edges') {
      const { edgeShare, mostEdges } = splitterDefaults.check, { min, max } = bounds(q), tall = max[2] - min[2];
      return faultyEdges(mesh, edgeShare * tall, mostEdges).map((face, id) => ({ edgePlaces: face.places, sampled: face.sampled, ...placeOf({ id, centre: [0, 1, 2].map((k) => { let s = 0; for (let i = k; i < face.positions.length; i += 3) s += face.positions[i]!; return (3 * s) / face.positions.length; }) as Vec3, areaMm2: 0, face }) }));
    }
    return placesAround(mesh, (key === '0' ? found.get(kind) : checked.get(mesh)?.issues.find((i) => i.kind === kind)?.at) ?? [], aroundMm).map((triangles, id) => {
      const positions = new Float32Array(9 * triangles.length), centre: Vec3 = [0, 0, 0];
      triangles.forEach((t, i) => { for (let c = 0; c < 3; c++) { const v = 3 * x[3 * t + c]!; positions.set(q.subarray(v, v + 3), 9 * i + 3 * c); for (let k = 0; k < 3; k++) centre[k]! += q[v + k]! / (3 * triangles.length); } });
      return placeOf({ id, centre, areaMm2: triangles.reduce((n, t) => n + triangleArea(q, x, t), 0), face: { positions, indices: Uint32Array.from({ length: 3 * triangles.length }, (_, i) => i) } });
    });
  },

  /** The places the plane goes through, largest first: quick, to follow the slider. The cut looks for itself. */
  places(key: string, { normal, point }: Plane): PlaceData[] {
    return outlines(part(key), normal, normal[0] * point[0] + normal[1] * point[1] + normal[2] * point[2]).map((p, id) => placeOf({ ...p, id }));
  },

  /** Cuts one part. The new parts are called after it: 0.1, 0.2 and so on, largest first. `line`: the seam as it was moved at one side; the cut is straight but near there. */
  async cut(key: string, plane: Plane, choice: Choice | null, fix = 0, line?: Vec3[]): Promise<CutData> {
    const bend = line && { line, ...splitterDefaults.seamDrag.bend }, tool = await cutterOf(key), exact = tool.places(plane, bend);
    // The places of a face that was bent are those of the flat one, a little larger or smaller. What it meets besides, where it rises or falls, stays joined.
    const flat = bend && !choice ? outlines(part(key), plane.normal, plane.normal.reduce((n, v, k) => n + v * plane.point[k]!, 0)).map(spotOf) : [];
    const spots = exact.map(spotOf), chosen = bend ? nearestSpots(choice?.at ?? flat, spots) : choice && (choice.of && choice.of !== exact.length ? null : findSpots(choice.at, spots));
    if ((choice || bend) && !chosen) return { parts: null, places: exact.map(placeOf), at: null, movedMm: 0 };
    const r = tool.cut(plane, chosen ?? undefined, bend), upper = roomsIn(fix) ? upperGoes(r.parts as { mesh: Mesh; side: number }[], plane.normal) : 1;
    dropCutter();
    const { list, physical, seams } = await sidesOf(r.parts as (typeof r.parts[number] & { mesh: Mesh })[], fix), made = list.map((p, i) => {
      const name = `${key}.${i + 1}`;
      parts.set(name, p.mesh);
      return { ...dataOf(name), side: p.side };
    });
    const seats = seatsOf(key, made.map((p) => ({ key: p.key, goes: p.side === upper })), fix, { way: plane.normal.map((v) => v * upper) as Vec3 });
    return Comlink.transfer({ cutCheck: measured(part(key), made, physical, { plane }), seams, seats, parts: made, places: [], at: chosen && chosen.map((id) => spots[id]!), movedMm: r.planeMovedMm }, made.flatMap(buffersOf));
  },

  /** Finds the objects on a part, so that the first click is answered at once. */
  async prepare(key: string): Promise<void> {
    await objectsOf(key);
  },

  async byColour(key: string, limit: number): Promise<ChoiceData> {
    const mesh = part(key), rgb = await (triangleColours ??= coloursByTriangle());
    if (!rgb) throw new Error('This model has no colors. Try splitting at joints.');
    const local = localColours(mesh, rgb);
    const { project, filaments } = splitterDefaults;
    const notes: GroupNotes = { nested: 0, merged: 0, whole: 0 }, { groups, masks } = shownGroups(mesh, local, Math.min(limit, filaments.most), project.leastPatchMm2, project.nozzleMm, splitterDefaults.clean.part, notes);
    if (groups.length < 2) throw new Error('Only one color covers enough of this part. Try splitting at joints.');
    const positions = new Float32Array(mesh.indices.length * 3), tint = new Float32Array(positions.length);
    // As whole numbers, so that every value stays the same to the last bit.
    const from = new Uint32Array(mesh.positions.buffer, mesh.positions.byteOffset, mesh.positions.length), to = new Uint32Array(positions.buffer), indices = new Uint32Array(mesh.indices.length);
    for (let i = 0; i < indices.length; i++) {
      const v = 3 * mesh.indices[i]!;
      indices[i] = i;
      to[3 * i] = from[v]!;
      to[3 * i + 1] = from[v + 1]!;
      to[3 * i + 2] = from[v + 2]!;
    }
    groups.forEach((group, g) => {
      const linear = group.rgb.map((v) => (v / 255) ** 2.2), mask = masks[g]!;
      for (let t = 0; t < mask.length; t++) if (mask[t]) for (let i = 9 * t; i < 9 * t + 9; i++) tint[i] = linear[i % 3]!;
    });
    return Comlink.transfer({ groups, notes, tint, positions, indices, edge: new Float32Array(), picks: [] }, [positions.buffer, indices.buffer, tint.buffer]);
  },

  /** Colour parts joined as one part (the owner's review of a split by colour): one mask with the triangles of all of them. */
  joinMasks(key: string, masks: string[]): string {
    const mesh = part(key), all = new Uint8Array(mesh.source.length);
    for (const m of masks) unpackChoice(mesh, m).forEach((yes, t) => { if (yes) all[t] = 1; });
    return packChoice(mesh, all);
  },

  /** Changes what is chosen on a part. A click on something chosen takes it away again. */
  async choose(key: string, before: Pick[], change: ChoiceChange | { joints: number }): Promise<ChoiceData> {
    const known = await objectsOf(key), { mesh, tree } = known;
    let picks = before.map(({ triangle, step }) => ({ triangle, step }));
    if ('joints' in change) {
      picks = jointPicks(mesh, tree, change.joints);
      if (!picks.length) throw new Error('No narrow joints stood out. Click an object to choose it yourself.');
    } else if ('drop' in change) picks = picks.filter((p) => p.triangle !== change.drop);
    else if ('grow' in change) {
      const p = picks.find((q) => q.triangle === change.grow);
      if (p) p.step = Math.max(0, Math.min(regionsAt(tree, p.triangle).regions.length - 1, p.step + change.by));
    } else {
      const triangle = rayHit(mesh, change.ray.from, change.ray.way);
      if (triangle >= 0 && mesh.source[triangle] === -1) throw new Error('That is a face made by a cut. Click on the surface of the model itself.');
      if (triangle >= 0 && picks.length && chosenBy(known, picks).on[triangle]) {
        const own = picks.filter((p) => inRegion(tree, regionOf(tree, p))[triangle]);
        // A spot that only came along, such as a shine, stands for the thing clicked last.
        if (change.only !== 'add') picks = picks.filter((p) => (own.length ? !own.includes(p) : p !== picks.at(-1)));
      } else if (triangle >= 0 && change.only !== 'drop') {
        const p = { triangle, step: regionsAt(tree, triangle).best }, on = inRegion(tree, regionOf(tree, p));
        // What lies within the new thing is part of it.
        picks = [...picks.filter((q) => !inRegion(tree, regionOf(tree, q)).every((v, t) => !v || on[t])), p];
      }
    }
    const { on } = chosenBy(known, picks);
    if (picks.length && !on.includes(1)) throw new Error('That is too small to be split off. Choose something larger.');
    if (picks.length && !mesh.source.some((s, t) => s >= 0 && on[t])) throw new Error('That surface was made new by a repair and is no object of its own. Click beside it.');
    const shape = choiceShape(mesh, tree.neighbours, on);
    const list = picks.map((p) => ({ ...p, steps: regionsAt(tree, p.triangle).regions.length, wideMm: widthOf(mesh, inRegion(tree, regionOf(tree, p))) }));
    return Comlink.transfer({ picks: list, ...shape }, [shape.positions.buffer as ArrayBuffer, shape.indices.buffer as ArrayBuffer, shape.edge.buffer as ArrayBuffer]);
  },

  /** How wide the thing around a triangle is at each of its steps, from small to large, mm. */
  async widths(key: string, triangle: number): Promise<number[]> {
    const { mesh, tree } = await objectsOf(key);
    return regionsAt(tree, triangle).regions.map((_, step) => widthOf(mesh, inRegion(tree, regionOf(tree, { triangle, step }))));
  },

  /** What is chosen, as the text that is kept with the model. */
  async choiceText(key: string, picks: Pick[]): Promise<string> {
    return chosenBy(await objectsOf(key), picks).text;
  },

  /** Splits off what was chosen along its own edge. The new parts are called like those of a straight cut: what was chosen first. */
  /** `clean`: after the split, fill what was hidden and give each object a connector; null for the parts as they were cut. */
  /** `smoothSeam`: of a split by colour, the seams follow a smooth line through each painted edge, as kept with the step. */
  /** `area`: it is a part only for its colour, so nothing is cut, and it throws `ROUND` or `THIN`, where it would be no good part (`colourFault`); `HELD` while it may wait. */
  /** From cleanup 25 a large piece that comes loose with it is cut once more, now with it: what hung on the body by this part alone stays on this part. Not one chosen by hand: that comes off as it was chosen. */
  /** `whole`: a part of a plan, which throws `BARE` when the finished cut left more skin that shows on no part or on the wrong one than `plannedCut` says; `HELD` while it may wait. 'apart': others can still come off first, so a cut along its own edge that locks it in is not kept either (`ROUND`): the face of a figure was cut so while the hair was on, and never came out. */
  async cutOut(key: string, object: string | string[], deeper: Deeper | null, limit: number | undefined, clean: CleanAsk | null, smoothSeam: boolean, onStage?: (stage: ObjectStage, attempt: number) => void, seamsToo = 0, mayWait: MayWait = false, area = false, whole: boolean | 'apart' = false): Promise<ObjectCutData> {
    if (whole) {
      const r = await api.cutOut(key, object, deeper, limit, clean, smoothSeam, onStage, seamsToo, mayWait, area);
      const waits = !!mayWait && mayWait !== 'last';
      const bare = isBare(part('0'), r.parts.filter((p) => p.chosen).map((p) => part(p.key)), r.cutCheck, !waits), list = r.parts.map((p) => ({ mesh: part(p.key), ways: p.chosen && p.out ? [p.out] : [] }));
      // The cut straight off is asked whether it comes off while it is made; the ones tried after it, along the part's own edge, are asked here.
      const locks = !bare && whole === 'apart' && clean?.kind !== 'auto' && r.parts.some((p, i) => p.chosen && lockedIn(list, i, checkSizes()));
      if (!bare && !locks) return r;
      for (const p of r.parts) parts.delete(p.key);
      if (locks) throw new Error(waits ? HELD : ROUND);
      throw new Error(waits ? HELD : BARE);
    }
    if (area) {
      const r = await api.cutOut(key, object, deeper, limit, clean, smoothSeam, onStage, seamsToo, mayWait), off = r.parts.filter((p) => p.chosen), rest = r.parts.filter((p) => !p.chosen).sort((a, b) => b.volumeMm3 - a.volumeMm3)[0];
      let fault: ColourFault | null = null;
      if (rest) for (const p of off) fault ??= colourFault(part(key), { mesh: part(p.key), way: p.out }, part(rest.key), checkSizes());
      if (!fault) return r;
      for (const p of r.parts) parts.delete(p.key);
      throw new Error(mayWait && mayWait !== 'last' ? HELD : fault === 'round' ? ROUND : THIN);
    }
    const first = await api.cutOnce(key, object, deeper, limit, clean, smoothSeam, onStage, seamsToo, mayWait);
    if (!clean || !joinsIn(clean.cleanup) || clean.whole || clean.apart || clean.stand || clean.end || deeper || Array.isArray(object)) return first;
    const stray = strayOf(first.parts), its = first.parts.reduce((s, p) => s + (p.chosen ? p.volumeMm3 : 0), 0);
    if (!stray.length || stray.reduce((s, i) => s + first.parts[i]!.volumeMm3, 0) > splitterDefaults.pull.join.share * its) return first;
    const mesh = part(key), more = withLoose(mesh, unpackChoice(mesh, object), neighboursOf(mesh.indices, mesh.positions.length / 3), stray.map((i) => part(first.parts[i]!.key))), kept = first.parts.map((p) => [p.key, part(p.key)] as const);
    if (!more) return first;
    const second = await api.cutOnce(key, packChoice(mesh, more), deeper, limit, clean, smoothSeam, onStage, seamsToo, mayWait).catch((e: unknown) => { if (isFatal(e)) throw e; return null; });
    if (second?.parts.some((p) => p.chosen) && strayOf(second.parts).length < stray.length) {
      for (const [k] of kept) if (!second.parts.some((p) => p.key === k)) parts.delete(k);
      // How much of it shows is said with the part.
      const { saidMm2 } = splitterDefaults.byHand, seen = shownFrom(mesh, splitterDefaults.pull.sight), shows = new Set<number>();
      mesh.source.forEach((s, t) => { if (s >= 0 && seen[t]) shows.add(s); });
      const cameMm2 = stray.reduce((sum, i) => { const m = kept[i]![1]; return sum + m.source.reduce((a, s, t) => a + (shows.has(s) ? triangleArea(m.positions, m.indices, t) : 0), 0); }, 0), most = second.parts.filter((p) => p.chosen).reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a));
      if (cameMm2 >= saidMm2 && most.clean) most.clean = { ...most.clean, cameMm2 };
      return { ...second, joined: true };
    }
    for (const p of second?.parts ?? []) parts.delete(p.key);
    for (const [k, m] of kept) parts.set(k, m);
    return first;
  },
  /** One cut, as `cutOut` asks for it. */
  async cutOnce(key: string, object: string | string[], deeper: Deeper | null, limit: number | undefined, clean: CleanAsk | null, smoothSeam: boolean, onStage?: (stage: ObjectStage, attempt: number) => void, seamsToo = 0, mayWait: MayWait = false): Promise<ObjectCutData> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    roomFor(engineBytes(engine), mesh.indices.length / 3, Array.isArray(object) ? 'colour' : 'object');
    // Something small that lies in the surface, an eye or a mouth, is cut straight back to a flat back with a tapered seat (owner,
    // 2026-12-21): it prints face up on that back. Only for Automatic; whatever cannot be cut so is cut as before.
    // Only for a split made with cleanup 3 or later: one kept before is made again as it was then.
    // From cleanup 12 along one even line through its edge. A claw has a shelf of its own under it, and no line all round.
    // The claws of a foot as one piece are cut along a line that is even by itself (`cutRow`), and have one colour from cleanup 13.
    const row = !!clean?.stand && isRow(clean.stand) && tidyIn(clean.cleanup), fix = seamsToo || (clean && evenIn(clean.cleanup) ? clean.cleanup : 0), one = !!clean && !Array.isArray(object) && !deeper, straight = one && pullsIn(clean.cleanup) && !clean.stand && !clean.end;
    // From cleanup 16 a taper asked for is that same seat on something small, and a peg asked for goes in the way the part comes off.
    const seats = one && (clean.kind === 'auto' || (clean.kind === 'plug' && pullsIn(clean.cleanup))), mark = seats && straight ? await wholeOf(mesh, unpackChoice(mesh, object), clean.cleanup) : null;
    const chosen = (): Uint8Array => mark?.on ?? unpackChoice(mesh, object as string), even = fix && !clean?.stand && !Array.isArray(object) ? await evened(mesh, chosen(), clean?.end, lineSizes(fix || 0, mark ? splitterDefaults.wholeMark.line : undefined), clean?.line) : null;
    // The connectors of a large part grow with it.
    const grow = straight && flatsIn(clean.cleanup) ? growth(coverOf({ mesh, on: chosen() }, null).acrossMm, splitterDefaults.heldBy) : 1;
    // From cleanup 27 that back leans when asked to, and only then.
    // From cleanup 27 with a deep flat back, on which it prints with nothing beginning in the air; not where its plug was set by hand.
    const deep = !!clean && flatsIn(clean.cleanup) && !clean.plug && (leansIn(clean.cleanup) && clean.slant ? 'lean' : 'flat');
    const marked = seats && inlaysIn(clean.cleanup) && mark && inlayOf(engine, mesh, mark.on, clean.gapMm, plugSizes(clean.cleanup, clean.plug), clean.cleanup, undefined, undefined, true, 1, deep);
    const cutIn = seats && inlaysIn(clean.cleanup) ? marked || inlayOf(engine, even?.mesh ?? mesh, even?.on ?? chosen(), clean.gapMm, plugsIn(clean.cleanup) ? plugSizes(clean.cleanup, clean.plug) : null, clean.cleanup, clean.stand, clean.end, false, grow, deep) : null;
    // An eye keeps its own seat. Anything else that is small gets a flat back, where that prints better: also a flower whose colour ends where
    // an eye's would, for which there is no such seat.
    const inlay: ReturnType<typeof flatOf> = straight && clean.kind === 'auto' && (!mark || !cutIn) && flatsIn(clean.cleanup) ? flatOf(engine, mesh, [...(even?.even ? [even] : []), { mesh, on: chosen() }], clean.gapMm, cutIn, clean.cleanup, onStage) : cutIn;
    // The ways from before cut what was chosen as it is: only the new ones give the margin round all of an eye its colour.
    const before = async (): Promise<{ mesh: Mesh; line: { mesh: Mesh; on: Uint8Array; smoothed?: boolean } | null }> => { const line = mark ? await evened(mesh, unpackChoice(mesh, object as string), undefined, lineSizes(fix || 0), clean?.line) : even; return { mesh, line: line?.even ? line : null }; };
    // From cleanup 16 a natural part comes straight off, with a peg that way; from 24 on flat, with none, so also when none was asked for.
    const pull = async (): Promise<ReturnType<typeof pullOf>> => pullOf(engine, mesh, [...(even?.even ? [even] : []), { mesh, on: chosen() }], clean!.gapMm, clean!.cleanup, mayWait, onStage, grow, clean!.kind === 'peg', clean!.whole, clean!.whole === 2 ? await paintOn(even?.even ? even.mesh : mesh) : null, clean!.kind === 'none');
    // A part of a plan is asked for with a connector first and then without one: how it comes off is the same both times, and on a large part that takes minutes.
    const again = !mark && !!clean && !clean.whole && (clean.kind === 'auto' || clean.kind === 'none') ? JSON.stringify([object, clean.gapMm, clean.cleanup, clean.line ?? null, mayWait, fix]) : null, had = pulledLast;
    pulledLast = null;
    const off = !inlay && straight && (clean.kind === 'auto' || clean.kind === 'peg' || (clean.kind === 'none' && flatJointIn(clean.cleanup))) ? (again && clean.kind === 'none' && had?.mesh === mesh && had.asked === again ? had.off : await pull()) : null;
    if (again && clean!.kind === 'auto' && off) pulledLast = { mesh, asked: again, off };
    // With no flat face it comes with a peg built on, which nobody asked for with none: then it is cut as before.
    const pulled = off && clean!.kind === 'none' && off.clean.why !== 'apart' ? null : off, whole = inlay ? bareInlay(inlay, clean!.cleanup) : pulled;
    // Without room for a peg that way, the cut along its own edge as before, when that one gets a connector.
    if (pulled && !pulled.clean.connectors.length && pulled.clean.why !== 'apart') {
      const was = await splitPart(engine, key, await before(), object, deeper, limit, clean, smoothSeam, onStage, fix).catch((e: unknown) => { if (isFatal(e)) throw e; return null; });
      // Not for a connector when it leaves more behind that hangs on nothing.
      const stray = (list: readonly { chosen: boolean; volumeMm3: number }[]): number => strayOf(list).reduce((s, i) => s + list[i]!.volumeMm3, 0);
      const worse = !!was && joinsIn(clean!.cleanup) && stray(was.parts) > stray(pulled.parts.map((p) => ({ chosen: p.chosen, volumeMm3: volume(p.mesh) })));
      if (!worse && was?.parts.some((p) => p.chosen && p.clean?.connectors.length)) return was.finish();
      for (const p of was?.parts ?? []) parts.delete(p.key);
    }
    if (whole) {
      if (inlay) onStage?.('checking', 1);
      const from = pulled?.from ?? even ?? { mesh, on: chosen() }, skins = whole.parts.map((p) => p.mesh as Mesh), own = fix ? await ownSides(row ? await Promise.all(skins.map((m, i) => (whole.parts[i]!.chosen ? clawColoured(m, from) : m))) : skins, fix, { mesh: from.mesh, on: from.on, rest: whole.parts.map((p) => !p.chosen) }) : null;
      const made = whole.parts.map((p, i) => {
        const name = `${key}.${i + 1}`;
        const done = own?.list[i] ?? p.mesh as Mesh;
        parts.set(name, mark ? { ...done, source: marginColoured(done, p.chosen ? mark.isMargin : mark.isStray, splitterDefaults.wholeMark.colourMm) } : done);
        return { ...dataOf(name), chosen: p.chosen, out: p.chosen ? whole.way : wayOut(p.mesh), ...(p.chosen && { clean: whole.clean }) };
      });
      // Something small that is pressed in keeps its room all over, as it was; a large one, and all that comes straight off, gets it behind the seam.
      const seats = seatsOf(key, made.map((p) => ({ key: p.key, goes: p.chosen })), inlay && (smallOn(from.mesh, from.on) || clean!.stand) ? 0 : clean!.cleanup, { way: whole.way, keep: pulled?.keep ?? [], ...(pulled?.flat && { flat: true as const }) });
      const flat = inlay?.cutOf, edge = pulled?.from ?? flat, smoothed = !!even?.smoothed && !marked && (!edge || edge.mesh === even.mesh);
      const fallbacks = [...(whole.fallbacks ?? [])];
      if (even && !marked && !smoothed) fallbacks.push(edge && even.even && edge.mesh !== even.mesh ? 'The smooth edge caught. The original edge was used.' : 'The edge kept its original steps.');
      // An eye is cut along all that is seen of it from in front, with its rim and its lashes: held against that outline, seen the same way.
      // What came out under a lip was cut along what can be seen of it that way: the rest stays behind the lip on purpose.
      // A flat back fills the hollow under petals and lashes: what the part itself hides on that way is no fault of the cut.
      const outline = inlay?.outline, seenAs = outline && { outline, way: whole.way }, asked = marked ? { mesh, on: mark!.on, ...(seenAs && { within: seenAs }) } : { mesh: (flat ?? from).mesh, on: (flat ?? from).on, ...(seenAs && { under: seenAs }) };
      const cutCheck = measured(mesh, made, whole.parts, { areas: [{ ...asked, group: 1 }], ...(outline && { along: whole.way, line: outline }), ...(inlay?.clean.connectors.some((c) => c.flat) && { filled: whole.way }), ...(inlay?.covers && { covered: true }), ...(clean && { gapMm: clean.gapMm }), smoothed, fallbacks });
      return Comlink.transfer({ cutCheck, seats, parts: made, blocked: false, unfilled: 0, failed: null, ...(own && { seams: { even: smoothed, fixedMm2: own.fixedMm2 } }) }, made.flatMap(buffersOf));
    }
    return (await splitPart(engine, key, await before(), object, deeper, limit, clean, smoothSeam, onStage, fix)).finish();
  },

  /**
   * One part in two pieces along a line drawn across it (CX-36): the cut goes straight in along `along`, the way it was looked at. The
   * smaller piece is the one chosen and gets the connectors across the new face. Called like the parts of a split.
   */
  /** `sizes`: those of a saved step, so it is made again the same; without them the ones of now, given back with the parts. */
  async divide(key: string, line: Vec3[], along: Vec3, kind: ConnectorKind, gapMm: number, sizes?: DivideSizes, fix = 0): Promise<ObjectCutData & { sizes: DivideSizes }> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    roomFor(engineBytes(engine), mesh.indices.length / 3, 'divide');
    const { repair: { aroundMm }, pegs: { widthsMm, endGapMm }, wayUp: { overhangDeg } } = splitterDefaults;
    const used: DivideSizes = sizes ?? { endGapMm, aroundMm, widthsMm: [...widthsMm], overhangDeg, ...splitterDefaults.clean.sizes, insetsMm: [...splitterDefaults.clean.sizes.insetsMm] };
    // The kind and the room around it as chosen, whatever else the sizes say.
    const c = dividePart(engine, mesh, line, along, { fill: false, ...used, countDeg: splitterDefaults.layWay.overhangDeg, kind, gapMm });
    if (c.parts.some((p) => !checkMesh(engine, p.mesh).ready)) throw new Error('Divided there, a piece would not be a closed solid, so nothing was cut. Draw the line a little elsewhere.');
    const { list, physical, seams } = await sidesOf(c.parts as (typeof c.parts[number] & { mesh: Mesh })[], fix), made = handOn(key, list, c), seats = seatsOf(key, made.map((p) => ({ ...p, goes: p.chosen })), fix, { withinMm: TOUCHING_MM });
    return Comlink.transfer({ cutCheck: measured(mesh, made, physical, { line, open: true, along, gapMm }), seams, seats, parts: made, blocked: false, unfilled: c.unfilled, failed: c.failed, sizes: used }, made.flatMap(buffersOf));
  },

  /** Enhance (CX-36): finer triangles and a smooth surface, sharp edges and colours kept. Called like the first part of a cut. */
  /** `others`: the other parts, which it may not grow into. */
  async enhance(key: string, sizes: { creaseDeg: number; smoothDeg: number; maxLevels: number; fits: number; levels?: number }, others: string[]): Promise<{ part: PartData; before: number; after: number; levels: number }> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    roomFor(engineBytes(engine), mesh.indices.length / 3, 'enhance');
    const r = enhance(mesh, { ...sizes, maxTriangles: splitterDefaults.enhance.maxTriangles });
    if (!r.mesh && r.reason === 'unsafe') throw new Error('This part could not be enhanced without its surface folding or passing through itself, so nothing was changed. It may already be smooth enough, or have very thin places.');
    if (!r.mesh) throw new Error(`Enhancing would give this part ${r.after.toLocaleString('en')} triangles, more than the ${splitterDefaults.enhance.maxTriangles.toLocaleString('en')} it may have. Cut it into smaller parts first, then enhance each.`);
    // Sound means no fault that the part did not have before, not only that it can be cut.
    const was = new Set(checkMesh(engine, mesh).issues.map((i) => i.kind)), health = checkMesh(engine, r.mesh);
    // A file keeps only where each corner is: two points at one place become one. The part must stay closed when saved, as it was.
    if (!health.ready || health.issues.some((i) => !was.has(i.kind)) || (sealed(mesh) && !sealed(r.mesh))) throw new Error('Enhancing did not give a sound part, so nothing was changed.');
    if (others.length && growsInto(engine, mesh, r.mesh, others.map(part))) throw new Error('Enhanced, this part would grow into a part next to it, so nothing was changed. Enhance the model before cutting it, or this part alone after splitting it off.');
    if (!keptDesk.holds(mesh, r.mesh as Mesh)) throw new Error(KEPT_WOULD_CHANGE);
    parts.set(`${key}.1`, r.mesh as Mesh);
    const d = dataOf(`${key}.1`);
    return Comlink.transfer({ part: d, before: r.before, after: r.after, levels: r.levels }, buffersOf(d));
  },

  /**
   * Make lighter (CX-45d): fewer triangles for the whole model before any cut, its shape and colours kept. Called like the first part of a cut.
   * `done`: of a saved step, which must come out exactly as it did.
   */
  async lighten(key: string, { moveMm, colour, done }: LightenStep['lighten'], onStage?: (pass: number, stage: LightenStage) => void): Promise<{ part: PartData; done: NonNullable<LightenStep['lighten']['done']> } | null> {
    lightening?.end();
    let worker: Worker | null = null, end!: () => void, fails!: (e: Error) => void;
    const stopped = new Promise<null>((resolve, reject) => {
      end = () => resolve(null);
      fails = reject;
    }), mine = (lightening = { end });
    try {
      const engine = await ready(), mesh = part(key);
      if (mesh.source.includes(-1)) throw new Error('Only the whole model can be made lighter, before it is cut.');
      dropCutter(); // its memory is needed
      roomFor(engineBytes(engine), mesh.indices.length / 3, 'lighten');
      const rgb = await (triangleColours ??= coloursByTriangle());
      // Colours that cannot be read cannot be kept, and a saved step would come out otherwise without them.
      if (missing || (look && !rgb)) throw new Error('The colors of this model could not be read, so they could not be kept. Nothing was changed.');
      const like = (s: number): number => Math.max(s, likeOf(s)), mixed = mixedTriangles;
      worker = new Worker(new URL('./lighten.worker.ts', import.meta.url), { type: 'module', name: 'lighter' });
      worker.onerror = () => fails(new Error(LIGHTER_STOPPED));
      const r = await Promise.race([Comlink.wrap<LightenWorkerApi>(worker).make({
        mesh, paint: rgb && { rgb: localColours(mesh, rgb), keep: Uint8Array.from(mesh.source, (s) => (mixed && s >= 0 ? mixed[like(s)]! : 0)) },
        // A step saved before places were left alone has none.
        sizes: { moveMm, colour, mostLeft: splitterDefaults.lighten.mostLeft, crests: splitterDefaults.lighten.crests, ...(done && { again: { ...done, frozen: done.frozen ?? '' } }) },
        ...(checked.has(mesh) && { health: checked.get(mesh)! }),
      }, onStage && Comlink.proxy((pass: number, stage: LightenStage) => { if (lightening === mine) onStage(pass, stage); })), stopped])
        // A crash of the library in that worker is not one of the library here: the model stays open.
        .catch((e: unknown) => { throw isFatal(e) ? new Error(LIGHTER_STOPPED) : e; });
      if (!r || lightening !== mine) return null;
      if (r.reason === 'other') throw new Error('Made lighter again, the model did not come out exactly as it was saved, so the steps after it would land in other places.');
      if (!r.mesh && r.reason === 'nothing') throw new Error('This model has hardly any triangles to spare, so nothing was changed.');
      if (!r.mesh) throw new Error('This model could not be made lighter and stay a sound, closed model with all its colors, so nothing was changed.');
      if (!keptDesk.holds(mesh, r.mesh as Mesh)) throw new Error(KEPT_WOULD_CHANGE);
      putUnder(`${key}.1`, r.mesh as Mesh);
      const d = dataOf(`${key}.1`), { toleranceMm, print, frozen, before, after, movedMm } = r;
      return Comlink.transfer({ part: d, done: { toleranceMm, print, frozen, before, after, movedMm } }, buffersOf(d));
    } finally {
      worker?.terminate();
      if (lightening === mine) lightening = null;
    }
  },
  /** Stops it: nothing is made, and the model stays as it is. */
  noLighten(): void {
    lightening?.end();
    lightening = null;
  },

  /* Get your model ready (CX-62): the work is in readyJob.ts, in a worker of its own. */
  async readyLook(key: string, sizes: ReadyStep['ready']['sizes']): Promise<Found | null> {
    const mesh = part(key), { paint } = await paintOf(), { check: { aroundMm }, ready: { touchMm } } = splitterDefaults;
    return readyDesk.look({ mesh, paint, sizes, ...(checked.has(mesh) && { health: checked.get(mesh)! }), aroundMm, touchMm });
  },
  /** Does the jobs that are needed, for the whole model before any cut. Called like the first part of a cut. `done`: of a saved step, which is made again the same. Null when it was stopped; no part when nothing changed. */
  async makeReady(key: string, { jobs, sizes, done, protect }: ReadyStep['ready'], onStage?: (job: ReadyJob, pass?: number, stage?: LightenStage | ThroughStage) => void): Promise<{ part: PartData | null; done: ReadyDone; health: Health } | null> {
    const mesh = part(key), { paint, lost } = await paintOf(), left: ReadyJob[] = [];
    if (mesh.source.includes(-1)) throw new Error('Only the whole model can be made ready, before it is cut.');
    dropCutter(); // its memory is needed
    const goes = jobs.filter((j) => {
      // Colours that cannot be read cannot be kept, and a model too large for this browser is left as heavy as it is: the other jobs are done.
      const ok = done || !((lost && (j === 'colours' || j === 'simplify')) || (j === 'simplify' && splitterDefaults.memory.bytesPerTriangle.lighten * mesh.source.length > splitterDefaults.memory.mostBytes));
      if (!ok) left.push(j);
      return ok;
    });
    const lent = planned.lent(mesh), r = await readyDesk.make({ mesh, ...(lent && { lent }), paint, jobs: goes, sizes, ...(protect && { protect }), ...(checked.has(mesh) && { health: checked.get(mesh)! }), ...(done && { again: done }) }, onStage);
    if (!r) return null;
    if (r.other || (done && !r.mesh)) throw new Error('Made ready again, the model did not come out exactly as it was saved, so the steps after it would land in other places.');
    const all = [...left, ...(r.done.left ?? [])], said = { ...r.done, ...(all.length && { left: all }) }, h = r.health, health = { ready: h.ready, bodies: h.shells, issues: h.issues.map(({ kind, count }) => ({ kind, count, shown: 0 })) };
    if (!r.mesh) return { part: null, done: said, health };
    checked.set(r.mesh as Mesh, r.health); // it need not be looked at again
    if (r.done.colours || fixed.has(mesh)) fixed.add(r.mesh as Mesh);
    if (r.before && fixed.has(mesh)) fixed.add(r.before as Mesh);
    if (r.done.colours || r.done.simplify) planned.set(r.mesh as Mesh, (r.before as Mesh | undefined) ?? planned.get(mesh) ?? mesh, r.lent);
    putUnder(`${key}.1`, r.mesh as Mesh);
    const d = dataOf(`${key}.1`);
    return Comlink.transfer({ part: d, done: said, health }, buffersOf(d));
  },
  noReady: (): void => readyDesk.stop(),

  /* Colours touched up by hand (CX-66). */
  /** The colours to choose from, by a triangle that has each. Null when the model has none. Also gets all ready, so that the first click is quick. */
  async touchColours(key: string, sizes: HealSizes): Promise<{ hex: string; triangle: number }[] | null> {
    const paint = await paintToTouch(sizes);
    touchTree(part(key));
    return paint && paint.colours.map(({ rgb, triangle }) => ({ hex: `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`, triangle }));
  },
  /** A click (one way, no `radiusMm`) or a stroke, as places on the model. Null when it does not meet it. What is `cut` away of the view is not met. */
  touchMark(key: string, eye: Vec3, ways: Vec3[], radiusMm: number | null, to: number | null, cut?: CutAway): HealMark | null {
    const tree = touchTree(part(key)), lines: Vec3[][] = [], apart = Math.max(2, 1.5 * (radiusMm ?? 0));
    let last: Vec3 | null = null;
    for (const w of ways) {
      const from = seenPast(tree, eye, w, cut), p = from && touches(tree, from, w);
      // Over the edge to something further behind: another stretch.
      if (p && last && Math.hypot(...p.map((v, k) => v - last![k]!)) <= apart) lines.at(-1)!.push(p);
      else if (p) lines.push([p]);
      last = p;
    }
    return lines.length ? { lines, ...(radiusMm !== null && { radiusMm, eye: eye.map((v) => Math.round(1000 * v) / 1000) as Vec3 }), ...(to !== null && { to }) } : null;
  },
  /**
   * Places whose colour looks wrong (packages/mesh/src/faults.ts and strays.ts), worst first, each with the mark that puts it right: just the triangles
   * that are shown, in the colour that is shown.
   */
  async touchStrays(key: string, sizes: TouchSizes, by: StraySizes, faults: FaultSizes, one: OneColourSizes, shade?: { sizes: ShadowSizes; leastMm2: number; most: number }, spots?: SpotSizes): Promise<StrayPlace[]> {
    const mesh = part(key), paint = await paintToTouch(sizes), tree = touchTree(mesh);
    named = [];
    if (!paint) return [];
    const near = neighboursOf(mesh.indices, mesh.positions.length / 3), grooves = groovesOf(mesh, faults), parts = findOneColour(mesh, paint, grooves, one), whole = new Set(parts.flatMap((f) => f.triangles)), found = findFaults(mesh, paint, faults, splitterDefaults.fill.depthsMm[splitterDefaults.fill.usual]!, grooves).filter((f) => !f.triangles.some((t) => whole.has(t))), taken = new Set([...whole, ...found.flatMap((f) => f.triangles)]), out: StrayPlace[] = [];
    const add = (f: Omit<Fault, 'kind' | 'weight' | 'areaMm2'>): void => {
      const on = new Uint8Array(mesh.source.length), round = new Set(f.triangles);
      for (const t of f.triangles) on[t] = 1;
      // What it was judged by: itself and the skin right beside it.
      for (const t of f.triangles) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0) round.add(o); }
      const all = [...round];
      named.push({ places: all.map((t) => middleAt(mesh, t)), source: all.map((t) => mesh.source[t]!) });
      out.push({ id: named.length - 1, at: f.at, way: f.way, hex: hexOf(f.rgb), to: hexOf(f.to), mm2: f.mm2, shape: choiceShape(mesh, near, on), mark: faultMark(mesh, f) });
    };
    // A part that would be one colour stands for all patches on it.
    for (const f of parts) { add(f); out.at(-1)!.part = beforeAfter(mesh, paint, f, near); }
    found.forEach(add);
    for (const s of strayPatches(mesh, paint, by)) if (!s.triangles.some((t) => taken.has(t))) { add({ ...s, way: pastCut(tree, s.at, s.way), ...asFixed(mesh, paint, near, s.triangles, faults.fix) }); for (const t of s.triangles) taken.add(t); }
    // A dark line in a fold may be shadow, or painted there: with a picture of both, as nothing else tells them apart.
    if (shade) for (const f of foldShadows(mesh, paint, grooves, shade.sizes, faults.fix, shade.leastMm2, shade.most)) if (!f.triangles.some((t) => taken.has(t))) { add(f); Object.assign(out.at(-1)!, { is: 'shadow', part: beforeAfter(mesh, paint, f, near) }); for (const t of f.triangles) taken.add(t); }
    // Small ones that may be meant: with a picture, as nobody finds a dot of half a mm on the model.
    if (spots) for (const f of smallSpots(mesh, paint, tree, spots, faults.fix)) if (!f.triangles.some((t) => taken.has(t))) { add(f); Object.assign(out.at(-1)!, { is: 'small', part: beforeAfter(mesh, paint, f, near) }); }
    return out;
  },
  /** Shadows that Fix colours took away and that are still away, each with the mark that puts it back. To be asked for after `touchStrays`. */
  async touchTaken(key: string, shadows: TakenShadow[], sizes: TouchSizes): Promise<StrayPlace[]> {
    const mesh = part(key), paint = await paintToTouch(sizes);
    if (!paint || !placed || !shadows.length) return [];
    const near = neighboursOf(mesh.indices, mesh.positions.length / 3), tree = touchTree(mesh), first = new TriTree(placed.positions, placed.indices), area = Float64Array.from({ length: mesh.source.length }, (_, t) => triangleArea(mesh.positions, mesh.indices, t)), out: StrayPlace[] = [];
    for (const s of shadows) {
      const triangles = takenSkin(mesh, placed, first, s), seen = triangles.length > 0 && seenFromOutside(mesh, tree, triangles, area), on = new Uint8Array(mesh.source.length);
      // Of one that nobody can see nothing is told.
      if (!seen) continue;
      const now = Math.max(mesh.source[triangles[0]!]!, likeOf(mesh.source[triangles[0]!]!)), rgbOf = (t: number): Vec3 => Array.from(paint.rgb.subarray(3 * t, 3 * t + 3)) as unknown as Vec3, to = rgbOf(s.like);
      for (const t of triangles) on[t] = 1;
      named.push({ places: triangles.map((t) => middleAt(mesh, t)), source: triangles.map((t) => mesh.source[t]!) });
      out.push({ id: named.length - 1, ...seen, hex: hexOf(rgbOf(now)), to: hexOf(to), mm2: triangles.reduce((q, t) => q + area[t]!, 0), shape: choiceShape(mesh, near, on), mark: faultMark(mesh, { like: s.like, triangles }), part: beforeAfter(mesh, paint, { triangles, to, way: seen.way }, near), is: 'taken' });
    }
    return out;
  },
  /** Which of these places are still as they were found: none that a click, a brush or another Fix has changed since, or the skin right beside it. */
  touchStill: (key: string, ids: number[]): number[] => {
    const mesh = part(key);
    return ids.filter((id) => { const f = named[id]; return !!f && trianglesAt(mesh, f.places).every((t, i) => t >= 0 && mesh.source[t] === f.source[i]); });
  },
  /** Gets ready to fill areas between grooves this deep: some seconds the first time. */
  touchGrooves: (key: string, leastMm: number, sizes: TouchSizes): void => void platesFor(part(key), leastMm, sizes),
  /** The mark as it is to be made and kept. `stays`: a stroke stays inside the shapes it goes along. */
  async touchFit(key: string, mark: HealMark, sizes: TouchSizes, stays: boolean): Promise<HealMark> {
    const paint = await paintToTouch(sizes);
    return paint ? fitMark(part(key), paint, mark, sizes, stays) : mark;
  },
  /** What a click would take. */
  async touchFind(key: string, mark: HealMark, sizes: TouchSizes): Promise<HealFound['shape'] | null> {
    const mesh = part(key), paint = await paintToTouch(sizes);
    if (!paint) return null;
    const m = fitMark(mesh, paint, mark, sizes, false), r = m.fill !== undefined ? fillFind(mesh, m, platesFor(mesh, m.fill, sizes, m.fine, !!m.raised), sizesFor(sizes.fill, m)) : healFind(mesh, paint, m, sizes);
    return r?.ok ? r.shape : null;
  },
  /**
   * Gives places of the whole model another colour, one mark after the other. `key`: the part before the first of them. `on`: the part as all but
   * the last left it. The result is called by how many marks there are. No part when the last one changes nothing. `fresh`: the last was just made by
   * hand, and is none when nobody could see it; one that was kept is made again as it was.
   */
  async touch(key: string, marks: HealMark[], sizes: TouchSizes, on?: string, protect?: Spared, fresh = false): Promise<{ part: PartData | null; why?: HealWhy; cutCheck?: CutReport }> {
    const from = part(key), paint = await paintToTouch(sizes);
    if (!paint) throw new Error('The colors of this model could not be read, so nothing was changed.');
    if (from.source.includes(-1)) throw new Error('Only the colors of the whole model can be touched up, before it is cut.');
    const all = on === undefined ? marks : marks.slice(-1), kept = keptDesk.of(from, protect), before = on === undefined ? from : part(on), start = roomForKept(before, kept);
    let mesh = start, why: HealWhy | undefined;
    all.forEach((m, i) => { ({ mesh, why } = { why: undefined, ...touchUp(mesh, paint, m, sizes, kept, fresh && i === all.length - 1) }); });
    if (why || mesh === start) return { part: null, why: why ?? 'same' };
    wasTouched(mesh, before, paint, all, sizes, kept);
    const health = checked.get(before), name = `${key}.${marks.length}`;
    if (health) checked.set(mesh, { ...health, triangles: mesh.source.length });
    parts.set(name, mesh);
    const d = dataOf(name);
    // A touch changes paint intentionally. Compare the physical skin independently of its new colour IDs.
    const cutCheck = unlessItFails(() => {
      const original = { ...before, source: Int32Array.from(before.source.keys()) };
      let tree: TriTree | undefined;
      const source = mesh.indices === before.indices ? original.source : mesh.source.map((_, t) => {
        const e = 3 * t;
        if (before.positions === mesh.positions && before.indices[e] === mesh.indices[e] && before.indices[e + 1] === mesh.indices[e + 1] && before.indices[e + 2] === mesh.indices[e + 2]) return t;
        tree ??= new TriTree(before.positions, before.indices);
        return tree.nearestTriangle(...middleAt(mesh, t));
      });
      return measured(original, [d], [{ mesh: { ...mesh, source } }], {});
    });
    return Comlink.transfer({ part: d, cutCheck }, buffersOf(d));
  },

  /**
   * Check before printing (CX-49): what would go wrong with the parts as they are printed, with the holes for their pegs and their rooms
   * when `pegs`. `ways`: the ways out their cuts were planned with. `down`: how the part is printed, as it stands when missing. Changes nothing. Null when it was stopped by `noCheck`.
   */
  async checkParts(list: { key: string; ways: Vec3[]; down?: Vec3 }[], pegs: boolean, onStage?: (stage: PartsCheckStage | RoomStage) => void, seats: Seat[] = [], gapMm: number | null = null, turned = false, colors: CheckColors = { clean: null, print: null }): Promise<PartsFault[] | null> {
    const mine = (checking = {});
    // As they are printed: with the room behind their seams.
    if (!(await api.rooms(list.map(({ key, down }) => ({ key, turned, ...(down && { down }) })), seats, gapMm, pegs, onStage)) || checking !== mine) return null;
    const was = (key: string): Was => { const mesh = shapeOf(key, pegs), r = roomyOf(key, undefined, mesh); return r ? { mesh: r.mesh, base: mesh } : { mesh }; }, lies = (key: string): Mesh => was(key).mesh, made = pegs ? pegged : null, keys = made ? [...made.parts.keys()] : [];
    const at = (i: number): number => list.findIndex((l) => l.key === keys[i]);
    const joints = (made?.joints ?? []).map((j) => ({ parts: [at(j.parts[0]), at(j.parts[1])] as const, pegs: heldAlong(j) })).filter((j) => !j.parts.includes(-1));
    const print = colors?.print, palette = colors && (await paletteNow(print?.most ?? splitterDefaults.filaments.most, !!print)), shown = await partPaint.over(palette && colors?.clean), inks = palette && print && (await inksIn(print.most, print.to, print.colours, print.hand));
    if (checking !== mine) return null;
    // Tiny patches stay: the cleanup of a saved project (`filamentsOn`) would erase the evidence.
    const inkOf = (key: string): Uint8Array | null => { if (!palette) return null; const w = was(key), saved = shown(key, w.mesh); return inkOn(saved, inks ? inks(key, shapeOf(key, pegs), w) : { palette, filamentOf: palette.colours.map((_, i) => i + 1) }); };
    const work = checkParts(list.map(({ key, ways }) => { const printed = inkOf(key), out = pegs ? ballWay(key) : undefined; return { mesh: lies(key), ways: out ? [out] : ways, ...(printed && { printed }) }; }), joints, checkSizes());
    for (let r = work.next(), since = performance.now(); ; r = work.next()) {
      if (r.done) {
        // Then the pockets for magnets: what is round and over them, on the finished parts.
        const deeper = made?.magnets.length ? checkPockets(keys.map((k, i) => ({ mesh: made.parts.get(k)!, down: list[at(i)]?.down ?? [0, 0, -1] })), made.magnets, magnetDefaults).filter((f) => at(f.part) >= 0 && at(f.other) >= 0) : [];
        // Then whether each seam closes before what lies behind it touches.
        const ahead = insideFirst(list.map(({ key }) => ({ mesh: lies(key) })), wayBetween(pairsHere(list.map(({ key }) => key), seats)), splitterDefaults.jointRoom);
        let first = ahead.next();
        for (; !first.done; first = ahead.next()) {
          if (performance.now() - since < CHECK_TURN_MS) continue;
          await new Promise((go) => setTimeout(go));
          if (checking !== mine) return null;
          since = performance.now();
        }
        return [...[...r.value, ...first.value.map((f) => ({ ...f, blocker: undefined, pegs: undefined, flake: undefined, flat: undefined }))].map(({ kind, part: p, on, other, blocker, pegs: held, flake, flat, mm, look, areaMm2, centre, face }, id) => ({
          kind, part: list[p]!.key, on: list[on]!.key, ...(other !== undefined && { other: list[other]!.key }), ...(blocker !== undefined && { blocker: list[blocker]!.key }), ...(held && { pegs: held }), ...(flake && { flake }), ...(flat && { flat }), mm, look, place: placeOf({ id, areaMm2, centre, face }),
        })), ...deeper.map(({ kind, part: p, other, magnet, mm, look, areaMm2, centre, face }, i): PartsFault => ({ kind, part: keys[p]!, on: keys[p]!, other: keys[other]!, magnet, mm, look, place: placeOf({ id: r.value.length + first.value.length + i, areaMm2, centre, face }) }))];
      }
      if (performance.now() - since < CHECK_TURN_MS) continue;
      onStage?.(r.value);
      await new Promise((go) => setTimeout(go));
      if (checking !== mine) return null;
      since = performance.now();
    }
  },
  /** Whether the first of these parts cannot be taken off the others. */
  locked(list: { key: string; ways: Vec3[] }[]): boolean { return lockedIn(list.map(({ key, ways }) => ({ mesh: part(key), ways })), 0, checkSizes()); },
  /** Stops `checkParts`. */
  noCheck(): void {
    checking = null;
    rooming?.end();
  },
  /**
   * Room behind the seams of the parts as they are printed now, made anew where one lies another way than when it was made last: for the check
   * before printing, and for saving. `gapMm`: of the pegs. It works beside this worker. Null when it was stopped by `noRooms` or asked for again.
   */
  async rooms(list: ToRoom[], seats: Seat[], gapMm: number | null, finished: boolean, onStage?: (stage: RoomStage) => void): Promise<Rooms | null> {
    rooming?.end();
    const keys = list.map((l) => l.key), pairs = pairsHere(keys, seats).filter((p) => p.seat.room);
    if (!pairs.length) { roomed = new Map(); return noRooms(); }
    let stop!: () => void, fails!: (e: Error) => void;
    const workers: Worker[] = [], stopped = new Promise<null>((resolve, reject) => { stop = () => resolve(null); fails = reject; }), mine = (rooming = { end: () => { stop(); workers.forEach((w) => w.terminate()); } });
    stopped.catch(() => undefined);
    const beside = (): Comlink.Remote<PegWorkerApi> => {
      const worker = new Worker(new URL('./pegs.worker.ts', import.meta.url), { type: 'module', name: 'rooms' });
      worker.onerror = () => fails(new Error('The room behind the seams could not be made, perhaps because that needs more memory than this browser gives.'));
      workers.push(worker);
      return Comlink.wrap<PegWorkerApi>(worker);
    };
    try {
      const joints = finished ? [...(pegged?.joints ?? [])] : [], at = [...(pegged?.parts.keys() ?? [])];
      const owns = list.map(({ key, turned, down, held, lay, support, loose }): RoomPart & { joined?: RoomPart['held'] } => {
        const mesh = shapeOf(key, finished), whole = held && heldOf.get(mesh)?.[held];
        return { key, plain: part(key), mesh, down: down ?? (turned ? api.ways([key], finished)[0]!.best.down : [0, 0, -1]), ...(support && { support }), ...(whole && lay && { [loose ? 'joined' : 'held']: { mesh: whole, lay: layHeld(whole, lay) } }) };
      }), first = beside(), plan = await Promise.race([first.gives(owns, pairs), stopped]);
      if (!plan || rooming !== mine) return null;
      const next = new Map<string, Roomy[]>(), waits = [...plan.gives];
      let sum = { ...noRooms(), lies: plan.lies }, done = 0;
      onStage?.({ what: 'room', done, of: plan.gives.length });
      const lane = async (worker: Comlink.Remote<PegWorkerApi>): Promise<void> => {
        for (let g = waits.shift(); g; g = waits.shift()) {
          const { joined, ...bare } = owns[g.from]!, { held, lay, support } = list[g.from]!, { key } = bare, others = [bare.plain, ...g.to.map((t) => owns[t.part]!.plain)];
          const roomy = async (own: RoomPart, held: Held | undefined): Promise<Roomy> => {
            const base = own.held?.mesh ?? own.mesh, was = roomyOf(key, held, base), asked = JSON.stringify([held, own.held?.lay, own.down, gapMm, g.foot, g.to.map(({ part: i, ...t }) => ({ ...t, part: keys[i] }))]);
            if (was && was.asked === asked && was.others.length === others.length && others.every((m, i) => m === was.others[i])) return was;
            const before = Object.fromEntries([...new Set(g.to.map((t) => t.before))].flatMap((k): [string, Mesh][] => { const m = parts.get(k); return m ? [[k, m]] : []; }));
            const r = await worker.room(own, g.to, Object.fromEntries(g.to.map((t) => [t.part, owns[t.part]!.plain])), before, joints.filter((j) => j.parts.some((i) => at[i] === key)), at.indexOf(key), gapMm, g.foot);
            return { held, plain: bare.plain, base, mesh: r.mesh, rooms: r.rooms, asked, others };
          };
          const one = await roomy(bare, joined ? undefined : held), all = [one];
          // Support that was to touch it only, and cannot: the part is saved in one with it after all, and has the room there as well.
          if (joined && support && !looseOf(await ready(), closed(lay ? { ...one.mesh, positions: laid(one.mesh.positions, lay) } : one.mesh, { mesh: one.mesh }), support, lay)) all.push(await roomy({ ...bare, held: joined }, held));
          next.set(key, all);
          sum = addRooms(sum, all.at(-1)!.rooms);
          onStage?.({ what: 'room', done: ++done, of: plan.gives.length });
        }
      };
      const all = await Promise.race([Promise.all([first, ...Array.from({ length: Math.min(ROOM_LANES, plan.gives.length) - 1 }, beside)].map(lane)), stopped]);
      if (!all || rooming !== mine) return null;
      roomed = next;
      return sum;
    } finally {
      workers.forEach((w) => w.terminate());
      if (rooming === mine) rooming = null;
    }
  },
  noRooms(): void { rooming?.end(); },

  /** The few colours of the model, and how much of each part has them. One plain colour for a file without any, and null while its picture is missing. What was put on by hand comes last, by its own names (`handInks`). */
  async inks(keys: string[], most: number, hand: HandNow = {}, clean: ColourAsk | null = null): Promise<Ink[] | null> {
    const shown = await partPaint.over(clean), put = Object.keys(hand).length ? handInks(hand) : [];
    if (put.length) {
      const palette = await paletteNow(most, true);
      if (!palette) return null;
      const of = keys.map((k) => { const c = coated(k, hand); return sharesOf(shown(k, part(k)), palette, c && { of: c.of, to: placesOf(c.coats, put) }, put.length); }), all = of.reduce((n, o) => n + o.all, 0) || 1, wears = keys.map((k, j) => coloursWorn(shown(k, part(k)), palette, of[j]!.shares, coated(k, hand)?.of ?? null, splitterDefaults.heal.goneShare));
      return [...palette.colours.map((c) => hexOf(c.rgb)), ...put.map((i) => i.id)].map((hex, i) => ({ hex, share: of.reduce((n, o) => n + o.mm2[i]!, 0) / all, parts: Object.fromEntries(keys.map((k, j) => [k, of[j]!.shares[i]!])) }))
        .filter((ink, i) => (i < palette.colours.length ? wears.some((w) => w.has(i)) : Object.values(ink.parts).some((v) => v > 0)));
    }
    const p = await paletteNow(most);
    if (!p) return null;
    const of = keys.map((k) => { const m = shown(k, part(k)); return coloursOfPart(m, (t) => Math.max(m.source[t]!, likeOf(m.source[t]!)), p); }), wears = keys.map((k, j) => coloursWorn(shown(k, part(k)), p, of[j]!, null, splitterDefaults.heal.goneShare));
    return p.colours.map((c, i) => ({ hex: hexOf(c.rgb), share: c.share, parts: Object.fromEntries(keys.map((k, j) => [k, of[j]![i]!])) }))
      // A colour that was touched up everywhere is on no part any more: nobody has to buy it.
      .filter((_, i) => wears.some((w) => w.has(i)));
  },

  /** Which of the colours of `inks` meet on the figure, and which parts sit against each other: see `nearColours.ts`. With the colours as they are printed: clean, and what was put on by hand over them. Null when the file has no colours. */
  async meeting(keys: string[], most: number, hand: HandNow = {}, clean: ColourAsk | null = null): Promise<{ colours: [string, string][]; parts: [string, string][] } | null> {
    const palette = await paletteNow(most, Object.keys(hand).length > 0);
    if (!palette) return null;
    const shown = await partPaint.over(clean), put = handInks(hand), own = palette.colours.length, hexes = [...palette.colours.map((c) => hexOf(c.rgb)), ...put.map((i) => i.id)];
    const met = coloursThatMeet(keys.map((k) => {
      const m = shown(k, part(k)), c = coated(k, hand), to = c && placesOf(c.coats, put);
      return { positions: m.positions, indices: m.indices, of: Int32Array.from(m.source, (s, t) => { const q = Math.max(s, likeOf(s)), by = c && to && c.of[t] ? to[c.of[t]! - 1] ?? -1 : -1; return q < 0 ? -1 : by >= 0 ? own + by : palette.of[q]!; }) };
    }), splitterDefaults.filaments.alike);
    return { colours: met.colours.map(([a, b]) => [hexes[a]!, hexes[b]!]), parts: met.parts.map(([a, b]) => [keys[a]!, keys[b]!]) };
  },

  /** The parts with their colours clean: what is known of each, and pictures of those that then look otherwise. `holed`: parts to be shown with their holes. Null without colours. */
  async cleanParts(ask: ColourAsk, holed: string[]): Promise<{ shapes: Record<string, PartData['picture']>; about: Record<string, PartColours> } | null> {
    const about = await partPaint.about(ask);
    if (!about || !placed) return null;
    const shown = await partPaint.over(ask);
    const order = pegged ? [...pegged.parts.keys()] : [], made = ask.keys.flatMap((k) => { const i = holed.includes(k) ? order.indexOf(k) : -1, m = i < 0 ? part(k) : pegged!.holed[i]!, as = shown(k, m); return as === m ? [] : [dataOf(k, as)]; });
    return Comlink.transfer({ shapes: Object.fromEntries(made.map((d) => [d.key, d.picture])), about }, made.flatMap(buffersOf));
  },

  /** The colours that are being cleaned are not wanted any more. */
  noClean(): void { partPaint.stop(); },

  /** Which parts were joined, and where: also one that sits in a seat or on a plug with room cut all round it (up to the end gap). */
  links(keys: string[]): { between: [string, string]; at: Vec3 }[] {
    const P = splitterDefaults.pegs;
    return joinsOf(keys.map(part), Math.max(P.gapMm, P.endGapMm) + 0.05).map((j) => ({ between: j.parts.map((i) => keys[i]!) as [string, string], at: j.centre }));
  },

  /** In how many loose pieces each part is. */
  pieces: (keys: string[]): number[] => keys.map((k) => piecesOf(part(k))),

  /** Where a flat base probably goes: above the feet, at the edge of the dress. */
  baseOf(key: string): BaseHeights {
    return guessBase(part(key));
  },

  /** Gives a part a flat, solid base. It is called like the first part of a cut. */
  async base(key: string, heights: BaseHeights): Promise<BaseData> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    const r = flatBase(engine, mesh, heights), name = `${key}.1`;
    parts.set(name, r.mesh);
    const d = dataOf(name);
    return Comlink.transfer({ part: d, addedMm3: r.addedMm3, removedMm3: r.removedMm3 }, buffersOf(d));
  },

  /** Where something was cut off a part, the largest place first. `floors`: the part stands on them. `kept`: those and what rises from them. */
  scars(key: string): { places: PlaceData[]; floors: number[]; kept: number[] } {
    const list = findScars(part(key));
    return { places: list.map((s, id) => placeOf({ ...s, id })), floors: list.flatMap((s, id) => (s.floor ? [id] : [])), kept: list.flatMap((s, id) => (s.base ? [id] : [])) };
  },

  /** The spots to be made smooth, as they lie on the part, with one more where a ray meets it. */
  /** `stops`: only the panel each spot lies in, up to the folds and colour lines around it. */
  async spots(key: string, before: SmoothSpot[], click: { from: Vec3; way: Vec3; radiusMm: number } | null, stops?: FoldSizes): Promise<{ spots: SmoothSpot[]; places: PlaceData[] }> {
    const mesh = part(key), spots = before.map(({ triangle, radiusMm }) => ({ triangle, radiusMm }));
    if (click) {
      const triangle = rayHit(mesh, click.from, click.way);
      if (triangle >= 0 && mesh.source[triangle] === -1) throw new Error('That is a face made by a cut. Click on the surface of the model itself.');
      if (triangle >= 0) spots.push({ triangle, radiusMm: click.radiusMm });
    }
    const paint = stops ? await paintToTouch(touchSizes()) : null, { guard } = keptDesk;
    return { spots, places: spots.map((s, id) => {
      const { centre, triangles: all } = spotAround(mesh, s), stay = stops && staysFor(mesh, paint, stops, [s]), free = stay ? all.filter((t) => !stay[t]) : all, { on, triangles } = guard ? besideKept(mesh, free, guard) : { on: mesh, triangles: free }, positions = new Float32Array(9 * triangles.length);
      triangles.forEach((t, i) => { for (let c = 0; c < 3; c++) positions.set(on.positions.subarray(3 * on.indices[3 * t + c]!, 3 * on.indices[3 * t + c]! + 3), 9 * i + 3 * c); });
      return placeOf({ id, centre, areaMm2: triangles.reduce((n, t) => n + triangleArea(on.positions, on.indices, t), 0), face: { positions, indices: Uint32Array.from({ length: 3 * triangles.length }, (_, i) => i) } });
    }) };
  },
  /** What a loop drawn on a part goes around, as one place. */
  /** `fresh`: for a place that is rebuilt, folds in it and all. */
  async area(key: string, { eye, ways }: DrawnArea, stops?: FoldSizes, fresh = false): Promise<{ places: PlaceData[]; /** Folds that end in a place that is rebuilt. */ foldsIn: number }> {
    // The same choice as the smoothing makes, on the finer surface: what is shown is what is made smooth.
    const mesh = part(key), stay = stops && staysFor(mesh, await paintToTouch(touchSizes()), stops, null), { guard } = keptDesk, spare = guard ? guard.within(mesh).map((v, t) => (v >= 0 || stay?.[t] ? 1 : 0)) : stay;
    const shown = loopArea(mesh, { eye, ways }, spare, fresh ? splitterDefaults.rebuild : undefined, guard ? (m) => guard.faces(m) : undefined);
    if (!shown) throw new Error('The loop goes around nothing of the model. Draw it around a place on the surface.');
    return { places: [placeOf({ id: 0, centre: shown.centre, areaMm2: shown.areaMm2, face: { positions: shown.positions, indices: shown.indices } })], foldsIn: shown.foldsIn ?? 0 };
  },
  /** Gets a part ready for lines on its edges before the first dot, in short pieces: what is asked meanwhile comes first. A later call for another part ends it. */
  async readyEdges(key: string): Promise<void> {
    const mine = ++readying, { skin, marks } = await edgesOf(key);
    let since = performance.now();
    for (const _ of edgesAhead(skin, marks, splitterDefaults.snap)) {
      if (performance.now() - since < READY_MS) continue;
      await new Promise((r) => setTimeout(r));
      if (mine !== readying || !parts.has(key)) return;
      since = performance.now();
    }
  },
  /** A dot of a seam drawn by hand: where a click meets the part. */
  seamDot(key: string, from: Vec3, way: Vec3, groove: boolean, front = false): Vec3 | null {
    return hitOn(seamSkinOf(key, groove).tree, from, way, front);
  },
  /**
   * A dot of an open line while Snap to edges is on: where the click meets the part (`at`), and where the dot lies on the line then (`on`). `beside`: the dots
   * before and after it, each with where it lies, null where it is not known yet or there is none.
   */
  async snappedDot(key: string, from: Vec3, way: Vec3, beside: readonly [DotPlace | null, DotPlace | null], front = false): Promise<{ at: Vec3; on: Vec3 } | null> {
    const { skin, marks } = await edgesOf(key), at = hitOn(skin.tree, from, way, front);
    if (!at) return null;
    const all = [beside[0], { dot: at, on: null }, beside[1]].filter((d) => d !== null), own = beside[0] ? 1 : 0;
    return { at, on: putDots(skin, marks, all.map((d) => d.dot), splitterDefaults.snap, wayOn(skin, marks), (i) => all[i]!.on)[own]! };
  },
  /** Places near the skin of a part, each moved onto it: a line that is shown while a dot is dragged goes round a belly, not through it. */
  ontoSkin(key: string, line: Float32Array): Float32Array {
    const skin = seamSkinOf(key, false);
    return Float32Array.from(Array.from({ length: line.length / 3 }, (_, i) => placeOnSkin(skin, [line[3 * i]!, line[3 * i + 1]!, line[3 * i + 2]!]).at).flat());
  },
  /** The smooth seam through the dots of a part, along its grooves when `groove`; a closed one with the plane to cut it flat along. */
  seam(key: string, dots: Vec3[], closed: boolean, groove: boolean, behind: number[] = []): SeamData {
    const sizes = { ...SEAM_SIZES, ...splitterDefaults.seam, ...(groove ? {} : { groove: 0 }) }, skin = seamSkinOf(key, groove), seam = seamThrough(skin, dots, closed, sizes, threadsOf(skin));
    const past = pastFront(skin, seam.points, dotPlaces(seam.points, dots), seam.closed, behind);
    return { line: Float32Array.from(past.line.flat()), over: past.over, closed: seam.closed, flat: seam.flat, plane: seam.plane, unevenMm: seam.unevenMm, lengthMm: seam.lengthMm, unsure: raggedOf(seam.points, seam.closed).map(({ from, to }) => ({ from: past.now(from), to: past.now(to), ragged: true })).filter((u) => !past.over.some((o) => o.on && u.from < o.to && u.to > o.from)) };
  },
  /** The closed line of a seam that is dragged: beside the points that were moved it goes along the grooves and the borders of colours near it. */
  async followed(key: string, dots: Vec3[], moved: ('no' | 'yes' | 'free')[], from?: (Vec3 | null)[]): Promise<SeamData> {
    const sizes = { ...SEAM_SIZES, ...splitterDefaults.seam, groove: 0 }, edges = moved.includes('yes') ? await edgesOf(key) : null, skin = edges?.skin ?? seamSkinOf(key, false), even = seamThrough(skin, dots, true, sizes, threadsOf(skin));
    const seam = !even.closed || !moved.some((m) => m !== 'no') ? even : closedSeam(followedLine(even.points, dots, moved, (...leg) => { const { marks } = edges!, { points } = snapLine(skin, marks, leg, false, splitterDefaults.snap, legsOf(skin, marks, leg)); return { points, on: points.map((q) => liesOnEdge(skin, marks, q, splitterDefaults.snap)) }; }, (p) => placeOnSkin(skin, p).at, facing(skin), splitterDefaults.seamDrag, from), sizes);
    return { line: Float32Array.from(seam.points.flat()), closed: seam.closed, flat: seam.flat, plane: seam.plane, unevenMm: seam.unevenMm, lengthMm: seam.lengthMm };
  },
  /** The open line through the dots while it is drawn with Snap to edges: on the grooves and the borders of colours near it. `places`: where each dot was shown on it before; it stays there. */
  async snapped(key: string, dots: Vec3[], held: number[] = [], behind: number[] = [], places: (Vec3 | null)[] = []): Promise<SeamData> {
    const { skin, marks } = await edgesOf(key), D = splitterDefaults.snap, s = snapOpen(skin, marks, dots, D, wayOn(skin, marks), { held: (i) => held.includes(i), put: (i) => places[i], drawn: wayOn(skin, marks, 'drawn') });
    // A dot right at an end of the other edge goes too, or the line would come back to it: so many points of the line, half a millimetre each.
    const NEXT = 4, others = s.others.map((o): OtherEdge => {
      const far = [0];
      for (let i = 1; i < o.points.length; i++) far.push(far[i - 1]! + Math.hypot(...o.points[i]!.map((v, k) => v - o.points[i - 1]![k]!)));
      const long = far.at(-1)!, n = Math.max(1, Math.round(long / D.takenMm)), at = s.at.map((k) => k >= o.from - NEXT && k <= o.to + NEXT), from = at.indexOf(true);
      return { line: Float32Array.from(o.points.flat()), dots: Array.from({ length: n + 1 }, (_, i) => o.points[far.findIndex((v) => v >= (i * long) / n - 1e-6)]!), from: from < 0 ? s.at.filter((k) => k < o.from).length : from, to: from < 0 ? s.at.filter((k) => k < o.from).length : at.lastIndexOf(true) + 1 };
    });
    const past = pastFront(skin, s.points, s.at, false, behind), unsure = [...s.others.map(({ from, to }) => ({ from, to, ragged: false })), ...s.ragged.map((r) => ({ ...r, ragged: true }))].map((u) => ({ ...u, from: past.now(u.from), to: past.now(u.to) }));
    return { others, over: past.over, unsure: unsure.filter((u) => !past.over.some((o) => o.on && u.from < o.to && u.to > o.from)), line: Float32Array.from(past.line.flat()), closed: false, flat: false, plane: null, unevenMm: 0, lengthMm: s.points.reduce((a, q, i) => (i ? a + Math.hypot(...q.map((v, k) => v - s.points[i - 1]![k]!)) : 0), 0), at: Float32Array.from(s.at.flatMap((i) => s.points[i]!)) };
  },
  /** The line from the last dot to where the pointer is, x, y, z one after the other, as a dot there would draw it; null off the part. */
  async aimed(key: string, dots: Vec3[], from: Vec3, way: Vec3, snap: boolean, groove: boolean, places: (Vec3 | null)[] = [], front = false, /** It ends where the pointer is, not on an edge beside that. */ there = false): Promise<Float32Array | null> {
    const own = snap ? await edgesOf(key) : null, skin = own?.skin ?? seamSkinOf(key, groove), at = hitOn(skin.tree, from, way, front), last = dots.at(-1);
    if (!at || !last || Math.hypot(...at.map((v, k) => v - last[k]!)) < splitterDefaults.snap.sameMm) return null;
    if (!own) return Float32Array.from(seamThrough(skin, [last, at], false, { ...SEAM_SIZES, ...splitterDefaults.seam, ...(groove ? {} : { groove: 0 }) }).points.flat());
    // Only the new leg: those before it do not change.
    const was = places[dots.length - 1], put = was ? [was, there ? at : null] : [...dots.map((_, i) => places[i]), there ? at : null], led = wayOn(skin, own.marks), [a, b] = putDots(skin, own.marks, was ? [last, at] : [...dots, at], splitterDefaults.snap, led, (i) => put[i]).slice(-2);
    return Float32Array.from(lineBetween(skin, own.marks, a!, b!, splitterDefaults.snap, led).points.flat());
  },
  /** One stroke across a limb (`knife.ts`): dots on the whole closed line round it, and how many other places the stroke crossed. `snap`: along the groove or the border of colours beside it. */
  async knife(key: string, eye: Vec3, ways: Vec3[], snap: boolean): Promise<{ dots: Vec3[]; others: number }> {
    const { skin, marks } = snap ? await edgesOf(key) : { skin: seamSkinOf(key, false), marks: null }, D = splitterDefaults, sizes = { ...SEAM_SIZES, ...D.seam };
    const { points, onEdge, others } = knifeLine(part(key), skin, eye, ways, D.knife, marks && ((q) => liesOnEdge(skin, marks, q, D.snap))), { dots } = placeDots(skin, points, D.snap.dots, sizes);
    // Near an edge all the way it is led along that as any line drawn by hand; with none there it stays as straight as it was drawn.
    return { dots: onEdge >= D.knife.leastShare ? (await api.tidyLoop(key, dots)).dots : dots, others };
  },
  /** A closed loop made tidy: slips of the hand out, the line on the edges near it and even, with dots of its own that lie on it. */
  async tidyLoop(key: string, drawn: Vec3[], held: number[] = [], behind: number[] = [], places: (Vec3 | null)[] = []): Promise<TidyLoop> {
    const { skin, marks } = await edgesOf(key), D = splitterDefaults, dots = withoutSlips(drawn, D.snap.sameMm, facing(skin)), chosen = new Set(held.flatMap((i) => [drawn[i]!, drawn[(i + 1) % drawn.length]!])), on = dots.map((q) => places[drawn.indexOf(q)] ?? q), s = snapLine(skin, marks, on, true, D.snap, legsOf(skin, marks, on), { held: (i) => chosen.has(dots[i]!) && chosen.has(dots[(i + 1) % dots.length]!), drawn: legsOf(skin, marks, dots, 'drawn') });
    const placed = placeDots(skin, s.points, D.snap.dots, { ...SEAM_SIZES, ...D.seam }).dots, legs = behind.flatMap((i) => { const a = dots.indexOf(drawn[i]!), b = dots.indexOf(drawn[(i + 1) % drawn.length]!); return a < 0 || b < 0 ? [] : [[s.at[a]!, s.at[b]!] as const]; });
    if (!legs.length) return { dots: placed, onEdge: s.onEdge, behind: [] };
    // Both ends of what goes behind something stay dots, with none between them.
    const n = s.points.length, tidy = placed.map((q) => ({ q, i: s.points.reduce((x, p, i) => (Math.hypot(...p.map((v, k) => v - q[k]!)) < Math.hypot(...s.points[x]!.map((v, k) => v - q[k]!)) ? i : x), 0) }));
    const within = (i: number, [a, b]: readonly [number, number]): boolean => (i - a + n) % n <= (b - a + n) % n, ends = [...new Set(legs.flat())].map((i) => ({ q: s.points[i]!, i }));
    const all = [...tidy.filter((o) => !legs.some((l) => within(o.i, l)) && !ends.some((e) => Math.hypot(...e.q.map((v, k) => v - o.q[k]!)) < D.snap.dots.apartMm / 2)), ...ends].sort((a, b) => a.i - b.i);
    return { dots: all.map((o) => o.q), onEdge: s.onEdge, behind: legs.map(([a]) => all.findIndex((o) => o.i === a)) };
  },
  /** Where a click meets the part, moved onto an edge right beside it. */
  async edgeDot(key: string, from: Vec3, way: Vec3, front = false): Promise<Vec3 | null> {
    const { skin, marks } = await edgesOf(key), at = hitOn(skin.tree, from, way, front);
    return at && snapPlace(skin, marks, at, splitterDefaults.snap.dotMm, splitterDefaults.snap);
  },
  /**
   * Cuts a part along a closed seam drawn by hand that does not lie flat: the piece inside the seam comes off with a flat floor behind it
   * to stand on. `corners`: sharp turns at the dots are kept; not for a cut from before 2026-12-22, which is made again along the line of
   * then. `toward`: the side that comes off, when not the one the skin at the seam faces. The new parts are named as after any cut.
   */
  async seamCut(key: string, dots: Vec3[], groove: boolean, corners: boolean, toward?: Vec3, fix = 0): Promise<SeamCutData> {
    const engine = await ready(), sizes = { ...SEAM_SIZES, ...splitterDefaults.seam, ...(groove ? {} : { groove: 0 }), ...(corners ? {} : { cornerDeg: 0 }) }, seam = seamThrough(seamSkinOf(key, groove), dots, true, sizes);
    if (!seam.closed) throw new Error('Close the loop first: it needs at least three dots.');
    const r = cutAlongLoop(engine, part(key), seam.points, loopSizes(fix), toward, false, null, null, null, corners && seam.plane ? { corners: seam.corners, across: seam.plane.normal } : null);
    dropCutter();
    const { list, physical, seams } = await sidesOf([...r.parts].sort((a, b) => b.volumeMm3 - a.volumeMm3) as (typeof r.parts[number] & { mesh: Mesh })[], fix), made = list.map((p, i) => {
      const name = `${key}.${i + 1}`;
      parts.set(name, p.mesh as Mesh);
      return { ...dataOf(name), side: p.side };
    });
    const seats = seatsOf(key, made.map((p) => ({ key: p.key, goes: p.side === 1 })), fix, { way: r.plane.normal });
    return Comlink.transfer({ cutCheck: measured(part(key), made, physical, { line: seam.points, fallbacks: r.fallbacks }), seams, seats, parts: made, places: [], at: null, movedMm: 0, piece: made.find((p) => p.side === 1)!.key, plane: r.plane, down: r.down, floorMm2: r.floorMm2, depthMm: r.depthMm, seamOffMm: r.seamOffMm }, made.flatMap(buffersOf));
  },
  /**
   * Cuts a part along a closed line that lies on its skin, as it was worked out for a limb or a shell (Split it for me): the piece comes
   * off toward `way`, with a flat floor across it behind the line. `rim`: the line is the rim of a shell, and the cut goes on outward
   * through the groove it lies in; a limb in a groove has it too, and only that of a `shell` is left thicker. `foot`: what the part has inside these points and joined to the piece, the root of a tail, comes off
   * with the piece. The new parts are named as after any cut.
   */
  async loopCut(key: string, points: Vec3[], way: Vec3, rim = false, foot: Vec3[] | null = null, footStop: Plane | null = null, fix = 0, shell = false): Promise<SeamCutData> {
    // A new cut of the splitting tools was tried just before (`cutTry`): it is not worked out twice.
    const engine = await ready(), along = (groove: Parameters<typeof cutAlongLoop>[6]) => cutAlongLoop(engine, part(key), points, loopSizes(fix), way, true, groove, foot, footStop);
    // Some shells have no room for the clean cut through the groove: then the cut that was made before it, not none.
    const reasons: string[] = [];
    const alongLoop: typeof along = (groove) => {
      if (!rim || !cleanIn(fix)) return along(groove);
      // The rim of a shell thick beside a neck, where that can be cut. Not a limb: it stands on its flat face, and the wall further in takes from that.
      if (shell && rimsIn(fix)) try { return along({ ...groove!, shallow: splitterDefaults.edgeCut.shallow }); } catch (e) { if (isFatal(e) || !(e instanceof MeshError)) throw e; }
      try {
        return along(groove);
      } catch (e) {
        if (isFatal(e) || !(e instanceof MeshError)) throw e;
        reasons.push('The closer groove cut failed. The earlier clearance was used.');
        return along({ ...splitterDefaults.edgeCut.groove });
      }
    };
    const r = (fix === CLEANUP && !rim && !foot && !footStop && loopTried(part(key), points, way)) || alongLoop(rim ? { ...splitterDefaults.edgeCut.groove, ...(cleanIn(fix) && splitterDefaults.edgeCut.clean) } : null);
    dropCutter();
    const whole = (mesh: Mesh): Mesh => withoutFlakes(engine, mesh, checkSizes(), splitterDefaults.flakes);
    const sides = r.parts.map((p) => { const mesh = rim && cleanIn(fix) ? whole(p.mesh as Mesh) : p.mesh; return mesh === p.mesh ? p : { ...p, mesh, volumeMm3: volume(mesh) }; });
    const { list, physical, seams } = await sidesOf(sides.sort((a, b) => b.volumeMm3 - a.volumeMm3) as (typeof r.parts[number] & { mesh: Mesh })[], fix), made = list.map((p, i) => {
      const name = `${key}.${i + 1}`;
      parts.set(name, p.mesh as Mesh);
      return { ...dataOf(name), side: p.side };
    });
    const seats = seatsOf(key, made.map((p) => ({ key: p.key, goes: p.side === 1 })), fix, { way: r.plane.normal });
    return Comlink.transfer({ cutCheck: measured(part(key), made, physical, { line: points, fallbacks: [...reasons, ...(r.fallbacks ?? [])] }), seams, seats, parts: made, places: [], at: null, movedMm: 0, piece: made.find((p) => p.side === 1)!.key, plane: r.plane, down: r.down, floorMm2: r.floorMm2, depthMm: r.depthMm, seamOffMm: r.seamOffMm }, made.flatMap(buffersOf));
  },
  /**
   * Cuts the band outside a closed line on the skin of a part off as a ring of its own, the bead of another colour round a shell (CX-64):
   * the middle keeps a plug that goes through the ring (`cutBand`). `way`: the way the middle looks. The new parts are named as after any cut.
   */
  async bandCut(key: string, points: Vec3[], way: Vec3, fix = 0): Promise<SeamCutData> {
    const engine = await ready(), r = cutBand(engine, part(key), points, way, { ...BAND_CUT_SIZES, ...splitterDefaults.bandCut });
    dropCutter();
    const { list, physical, seams } = await sidesOf([...r.parts].sort((a, b) => b.volumeMm3 - a.volumeMm3) as (typeof r.parts[number] & { mesh: Mesh })[], fix), made = list.map((p, i) => {
      const name = `${key}.${i + 1}`;
      parts.set(name, p.mesh as Mesh);
      return { ...dataOf(name), side: p.side };
    });
    // `way` is how the middle looks: the ring comes off the other way.
    const seats = seatsOf(key, made.map((p) => ({ key: p.key, goes: p.side === 1 })), fix, { way: r.way.map((q) => -q) as Vec3 });
    return Comlink.transfer({ cutCheck: measured(part(key), made, physical, { line: points }), seams, seats, parts: made, places: [], at: null, movedMm: 0, piece: made.find((p) => p.side === 1)!.key, plane: { normal: r.way, point: points[0]! }, down: r.way.map((q) => -q) as Vec3, floorMm2: 0, depthMm: 0, seamOffMm: r.seamOffMm }, made.flatMap(buffersOf));
  },
  /** Where the cuts of a grid show least (`chooseCuts` in packages/mesh), and how the part reaches at each height. `want`: null for as few pieces as the printer needs. */
  async gridChoose(key: string, want: GridCounts | null, room: Vec3, most: number, sizes: GridPlaceSizes): Promise<{ cuts: GridCuts; span: GridSpan }> {
    const mesh = part(key), look = await gridLook(mesh, sizes), box = boxOf(mesh), many = want ?? (box.max.map((v, k) => Math.min(most, Math.max(1, Math.ceil((v - box.min[k]!) / room[k]! - 1e-6)))) as GridCounts);
    return { cuts: chooseCuts(mesh, look, want, room, most, sizes) ?? chooseCuts(mesh, look, many, room, most, sizes) ?? evenCuts(many), span: spanOf(mesh) };
  },
  /** Where those cuts pass through the part, to look at: each is one place with its number in `planesOf`. `face`: those through the face. */
  async gridPlaces(key: string, cuts: GridCuts, sizes: GridPlaceSizes): Promise<{ places: PlaceData[]; face: number[] }> {
    const mesh = part(key), look = await gridLook(mesh, sizes), { min, max } = boxOf(mesh), at = (k: number, share: number): number => min[k]! + share * (max[k]! - min[k]!), graze = (sizes.grazeMm * (max[2] - min[2])) / 100, places: PlaceData[] = [], face: number[] = [];
    planesOf(cuts).forEach(({ k, layer, share }, id) => {
      const ends = k === 2 ? [-Infinity, Infinity] as const : [at(2, cuts.up[layer - 1] ?? 0), at(2, cuts.up[layer] ?? 1)] as const, p = faceBetween(mesh, k, at(k, share), ends);
      if (p) places.push(placeOf({ ...p, id }));
      if (throughFace(mesh, look, k, at(k, share), ends).some((mm) => mm > graze)) face.push(id);
    });
    return Comlink.transfer({ places, face }, places.flatMap((p) => [p.positions.buffer, p.indices.buffer]));
  },
  /**
   * Cuts a part larger than the plate into a grid of pieces that slide into each other (`gridCut` in packages/mesh). The new parts are named
   * as after any cut, in the order in which they are put together: from the bottom up, each down onto the ones before it.
   */
  async gridCut(key: string, { sizes, ...asks }: GridStep['grid'], fix = 0): Promise<GridCutData> {
    const engine = await ready(), r = gridCut(engine, part(key), asks, sizes);
    dropCutter();
    const { list, seams } = await sidesOf(r.parts as (typeof r.parts[number] & { mesh: Mesh })[], fix), made = list.map((p, i) => {
      const name = `${key}.${i + 1}`;
      parts.set(name, p.railRoots ? { ...p.mesh, railRoots: [...(part(key).railRoots ?? []), ...p.railRoots] } : p.mesh);
      return { ...dataOf(name), side: 0 as const, cell: p.cell };
    });
    return Comlink.transfer({ seams, parts: made, places: [], at: null, movedMm: 0, joined: r.joined, caught: r.caught.map((pair) => pair.map((i) => made[i]!.key) as [string, string]), joints: r.joints.map((j) => ({ ...j, parts: j.parts.map((i) => made[i]!.key) as [string, string] })) }, made.flatMap(buffersOf));
  },
  /** Makes spots of a part smooth, or the place a loop was drawn around. It is called like the first part of a cut. */
  /** `movedMm`: how far the surface moved at most, so that the person reads it: this step is meant to change the shape. */
  /** `fresh`: the place is taken out and grown again. */
  async smooth(key: string, spots: SmoothSpot[], keepColours: boolean, area?: DrawnArea, triangles?: number[], stops?: FoldSizes, fresh?: RebuildSizes, protect?: Spared, limit?: EvenLimit): Promise<{ part: PartData; addedMm3: number; movedMm: number }> {
    const engine = await ready(), mesh = part(key), colours = await (triangleColours ??= coloursByTriangle());
    dropCutter(); // its memory is needed
    // A saved step that names triangles the part does not have was saved for another part: nothing is changed.
    if (triangles?.some((t) => t >= mesh.source.length)) throw new Error('This step does not fit the part any more, so nothing was made smooth.');
    const chosen = triangles && new Uint8Array(mesh.source.length);
    for (const t of triangles ?? []) chosen![t] = 1;
    const paint = (stops && !chosen) || fresh ? await paintToTouch(touchSizes()) : null, stay = stops && !chosen ? staysFor(mesh, paint, stops, area ? null : spots) : undefined;
    const guard = keptDesk.of(mesh, protect), spare = guard ? guard.within(mesh).map((v, t) => (v >= 0 || stay?.[t] ? 1 : 0)) : stay;
    // A large triangle with something protected on it is divided, and only what is protected stays.
    const kept = guard && ((m: TriMesh) => guard.faces(m));
    if (guard && chosen) guard.faces(mesh).forEach((v, t) => { if (v) chosen[t] = 0; });
    // A drawn loop is given as it is: the surface is made finer first and chosen again under the loop, so it stays inside it.
    const had = keepColours && lastEven?.mesh === mesh && lastEven.triangles.length === triangles?.length && lastEven.triangles.every((t, i) => t === triangles[i]) ? lastEven.made : null;
    lastEven = null;
    // Nothing was rough at this size: the part is as it was, under the name that the steps after it know (`resizeSplit`).
    const r = had ?? (triangles && !triangles.length ? { mesh: { ...mesh }, addedMm3: 0 } : fresh && area ? rebuildArea(engine, mesh, { loop: area, sizes: fresh, stay: spare, ...(kept && { kept }), ...(stops && { folded: foldedFor(mesh, paint, stops) }) }, colours, paint && kindOf(paint)) : chosen ? smoothArea(engine, mesh, { chosen, keepColours, ...(limit && guard && { stay: guard.faces(mesh) }) }, colours) : area ? smoothArea(engine, mesh, { loop: area, keepColours, stay: spare, ...(kept && { kept }) }, colours) : smoothSpots(engine, mesh, { spots, keepColours, stay: spare, ...(kept && { kept }) }, colours));
    if (fixed.has(mesh)) fixed.add(r.mesh);
    // Rough places made smooth before a plan: on what it is planned on as well.
    const under = triangles && !mesh.source.includes(-1) ? planned.get(mesh) : undefined;
    if (under) {
      const places = roughIn(under), rough = new Uint8Array(under.source.length);
      for (const q of places) for (const t of q.triangles) rough[t] = 1;
      planned.set(r.mesh, under, planned.lent(mesh));
      try {
        // With the limit there as well, so that what is planned on has the same knobs.
        if (limit) planned.set(r.mesh, evenOut(engine, under, places, limit, colours, guard?.faces(under)).made?.mesh ?? under);
        else if (rough.includes(1)) planned.set(r.mesh, smoothArea(engine, under, { chosen: rough, keepColours }, colours).mesh);
      } catch (e) {
        if (isFatal(e)) throw e;
      }
    }
    parts.set(`${key}.1`, r.mesh);
    const d = dataOf(`${key}.1`);
    return Comlink.transfer({ part: d, addedMm3: r.addedMm3, movedMm: Math.max(furthestMoved(mesh, r.mesh), furthestMoved(r.mesh, mesh)) }, buffersOf(d));
  },

  /** Makes a part whole where something was cut off it. `others`: the parts that make room for it. All are called like the first part of a cut. */
  async repair(key: string, places: number[], aroundMm: number, others: string[]): Promise<RepairData> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    const r = repairPart(engine, mesh, { aroundMm, places }, await (triangleColours ??= coloursByTriangle()));
    // All of it is worked out before any part is changed.
    const room = others.flatMap((k) => {
      const made = makeRoom(engine, part(k), r.mesh);
      return made ? [{ from: k, ...made }] : [];
    });
    if (room.some((m) => m.lost > 0)) throw new Error('A whole piece of another part lies inside the new surface. Turn off “Make room in the other parts” to repair only this one.');
    if (room.some((m) => m.loose > 0)) throw new Error('Making room would cut another part into loose pieces. Turn off “Make room in the other parts” to repair only this one.');
    parts.set(`${key}.1`, r.mesh);
    for (const m of room) parts.set(`${m.from}.1`, m.mesh);
    const d = dataOf(`${key}.1`), changed = room.map((m) => ({ from: m.from, part: dataOf(`${m.from}.1`), removedMm3: m.removedMm3 }));
    return Comlink.transfer({ part: d, addedMm3: r.addedMm3, room: changed }, [...buffersOf(d), ...changed.flatMap((m) => buffersOf(m.part))]);
  },

  /** The body as it was before the cuts that change, for them to be made again (`rejoin.ts`). It is called as a part made of `key`. */
  async rejoin(key: string, whole: string, gaps: string[][], sizes: RejoinSizes): Promise<{ part: PartData | null; why?: 'loose' | 'unsound' }> {
    const begun = sameAhead(joinedOf(whole, gaps), asJoined(gaps, sizes)) ? await ahead!.made : null;
    dropAhead();
    const r = begun ?? rejoin(await ready(), part(whole), gapsOf(gaps), sizes);
    if (!r.mesh) return { part: null, why: r.why };
    dropCutter();
    parts.set(`${key}.1`, r.mesh);
    const d = dataOf(`${key}.1`);
    return Comlink.transfer({ part: d }, buffersOf(d));
  },

  /**
   * Begins the same joining in a worker of its own while a seam is still dragged, so that it is told early when it cannot be made, and is there when it is
   * cut. Null: it can be made, or that could not be found out here; then `rejoin` finds out.
   */
  async rejoinAhead(whole: string, gaps: string[][], sizes: RejoinSizes): Promise<'loose' | 'unsound' | null> {
    if (!gaps.length) return null;
    const of = joinedOf(whole, gaps), asked = asJoined(gaps, sizes);
    if (!sameAhead(of, asked)) {
      dropAhead();
      let end = (): void => undefined;
      const made = (async () => {
        try {
          const worker = new Worker(new URL('./pegs.worker.ts', import.meta.url), { type: 'module', name: 'joining' });
          try { return await Promise.race([Comlink.wrap<PegWorkerApi>(worker).rejoined(part(whole), gapsOf(gaps), sizes), new Promise<null>((done) => { end = () => done(null); worker.onerror = end; })]); } finally { worker.terminate(); }
        } catch { return null; }
      })();
      ahead = { of, sizes: asked, made, end: () => end() };
    }
    const r = await ahead!.made;
    return r && !r.mesh ? r.why : null;
  },
  /** The seam is left: nothing is joined for it. */
  noAhead: dropAhead,

  /** How many bytes the cutting library holds now: it only gets less when a large one is let go after a step (`restEngine.ts`). */
  async memory(): Promise<number> {
    return engineBytes(await ready());
  },

  /** A print of each part as it is saved, with its holes and pegs: the same only for the very same shape. */
  prints(keys: string[]): Record<string, string> {
    return Object.fromEntries(keys.map((k) => { const { positions, indices } = pegged?.parts.get(k) ?? part(k); return [k, sumOf([positions, indices])]; }));
  },

  /** A part from before a cut, to be looked at: it is still held for Undo. */
  again(key: string): PartData {
    const d = dataOf(key);
    return Comlink.transfer(d, buffersOf(d));
  },
  forget(keys: string[]): void {
    stoodThere = null;
    for (const k of keys) parts.delete(k);
  },
  /** What was just made ready or lighter is not wanted after all: its name has again what it had before. */
  takeBack(key: string): void {
    if (stoodThere?.key === key && stoodThere.mesh) parts.set(key, stoodThere.mesh);
    else parts.delete(key);
    stoodThere = null;
  },
  /** What there is now stays, whatever takes its names, until `letParts`: `back` makes it the parts again, and what was made since goes. */
  holdParts(): void { heldParts = new Map(parts); },
  letParts(back: boolean): void {
    if (back && heldParts) { parts.clear(); for (const [k, m] of heldParts) parts.set(k, m); }
    heldParts = null;
  },
  /** Other splits of the model (`splitsKept.ts`): the parts there are now are put by under this name, */
  putBy(id: string): void { byName.set(id, new Map(parts)); },
  /** or those that were become the parts again. */
  takeUp(id: string): void {
    const to = byName.get(id);
    if (!to) throw new Error('This split is no longer there.');
    parts.clear();
    for (const [k, m] of to) parts.set(k, m);
  },
  /** Only these are still wanted. */
  dropBy(still: string[]): void { for (const id of [...byName.keys()]) if (!still.includes(id)) byName.delete(id); },
  /** Which of these pieces have the very same shape in the split that was put by. */
  sameIn(id: string, keys: string[]): string[] {
    const to = byName.get(id), like = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
    return keys.filter((k) => { const a = parts.get(k), b = to?.get(k); return !!a && !!b && (a === b || (like(a.positions, b.positions) && like(a.indices, b.indices) && like(a.source, b.source))); });
  },
  /**
   * The piece `node` as it was cut in the split that was put by, in the place of how it is cut now. `before`, `after`: its parts now and then.
   * Nothing is changed when that goes through a connector of a locked part: the names of those are given.
   */
  async mixUp(id: string, node: string, before: string[], after: string[], locks: Record<string, KeptJoints>, gapMm: number): Promise<string[]> {
    dropCutter();
    const to = byName.get(id), keys = Object.keys(locks), new_ = after.map((k) => to?.get(k));
    if (!to || new_.includes(undefined)) throw new Error('This split is no longer there.');
    const found = keys.length ? hurtJoints(await ready(), before.map(part), new_ as Mesh[], { ...splitterDefaults.pegs, gapMm }, keys.map((k) => locks[k]!)) : [];
    if (found.length) return [...new Set(found.map((h) => keys[h.part]!))];
    for (const k of [...parts.keys()]) if (k.startsWith(`${node}.`)) parts.delete(k);
    for (const [k, m] of to) if (k.startsWith(`${node}.`)) parts.set(k, m);
    return [];
  },
  /** One thing that is told of a split, of the parts there are (null) or of one that was put by, without its connectors: estimates from the shape. Null when it was stopped by `noFacts`. */
  async splitFact(id: string | null, keys: string[], what: Fact): Promise<number | null> {
    const mine = (telling = {}), from = id === null ? parts : byName.get(id), list = keys.map((k) => from?.get(k)), stopped = async (): Promise<boolean> => { await new Promise((go) => setTimeout(go)); return telling !== mine; };
    if (list.includes(undefined)) return null;
    const meshes = list as Mesh[];
    if (what === 'plain') {
      const p = await paletteNow(PLAIN_COLOURS);
      if (telling !== mine) return null;
      return plainSeams(meshes, (i, t) => {
        const source = meshes[i]!.source[t]!;
        return p?.of[Math.max(source, likeOf(source))] ?? 0;
      }, splitterDefaults.splits.plain).plainMm;
    }
    let n = 0;
    for (const m of meshes) {
      if (await stopped()) return null;
      if (what === 'support') {
        // As a part is laid by itself: hardly any support counts as none.
        if (wayUpOf(m, flatFirst).best.supportMm3 < splitterDefaults.wayUp.leastMm3) n++;
        continue;
      }
      let known = thinOf.get(m);
      if (known === undefined) {
        const work = checkParts([{ mesh: m, ways: [] }], [], checkSizes());
        let r = work.next();
        for (let since = performance.now(); !r.done; r = work.next()) {
          if (performance.now() - since < CHECK_TURN_MS) continue;
          if (await stopped()) return null;
          since = performance.now();
        }
        thinOf.set(m, (known = r.value.filter((f) => f.kind === 'thin' && !f.flake).length));
      }
      n += known;
    }
    return n;
  },
  noFacts(): void { telling = null; },
  /** The names of the parts there are, for tests. */
  partKeys: (): string[] => [...parts.keys()],

  /** Free what touches, before any cut. */
  ...freeDesk({ part, dataOf, buffersOf, colours: async (mesh) => { const rgb = await (triangleColours ??= coloursByTriangle()); return rgb && localColours(mesh, rgb); }, against: (from, made) => (keptDesk.holds(from, made) ? null : KEPT_WOULD_CHANGE), keep: (key, mesh, health, from) => { checked.set(mesh, health); if (fixed.has(from)) fixed.add(mesh); parts.set(key, mesh); } }),

  /** Brushes on the shape. */
  ...sculptDesk({
    part, paint: () => paintToTouch(touchSizes()), picture: (mesh, key) => partPicture(mesh, placed!, look, lookPlaces(key)), buffers: buffersOf, kept: keptDesk,
    keep: (key, mesh, was) => { if (fixed.has(part(key))) fixed.add(mesh); setBrushed(key, mesh, was); parts.set(`${key}.1`, mesh); return dataOf(`${key}.1`); },
    sound: async (made, before) => { dropCutter(); return soundAs(await ready(), made, before); },
  }),
  /** Part of the model moved with a soft edge. */
  ...shiftDesk({
    part, picture: (mesh, key) => partPicture(mesh, placed!, look, lookPlaces(key)), buffers: buffersOf, against: (from, made) => (keptDesk.holds(from, made) ? null : KEPT_WOULD_CHANGE),
    keep: (key, mesh, was) => { if (fixed.has(part(key))) fixed.add(mesh); setBrushed(key, mesh, was); parts.set(`${key}.1`, mesh); return dataOf(`${key}.1`); },
    sound: async (made, before) => { dropCutter(); return soundAs(await ready(), made, before); },
  }),
  /** Wide surfaces made even. */
  ...evenDesk({
    part, paint: () => paintToTouch(touchSizes()), picture: (mesh, key) => partPicture(mesh, placed!, look, lookPlaces(key)), buffers: buffersOf, kept: keptDesk,
    keep: (key, mesh, was) => { if (fixed.has(part(key))) fixed.add(mesh); setBrushed(key, mesh, was); parts.set(`${key}.1`, mesh); return dataOf(`${key}.1`); },
    sound: async (made, before) => { dropCutter(); return soundAs(await ready(), made, before); },
  }),
  /** The splitting tools (CX-56). */
  ...forPage,

  /** Finds and makes the pegs between parts (with a gap) and the rooms inside, beside this worker. Null when they were asked for again, or turned off, before they were ready. */
  async pegs(keys: string[], gapMm: number | null, hollow: ({ wallMm: number; solidMm: number; behindMm?: number } | null)[], seated: string[] = [], hand: ChosenJoints = {}): Promise<PegData | null> {
    dropPegs();
    const list = keys.map(part), worker = new Worker(new URL('./pegs.worker.ts', import.meta.url), { type: 'module', name: 'pegs' });
    let end!: () => void, fails!: (e: Error) => void;
    const stopped = new Promise<null>((resolve, reject) => {
      end = () => resolve(null);
      fails = reject;
    }), mine = (pegging = { end });
    worker.onerror = () => fails(new Error('The parts could not be finished, perhaps because that needs more memory than this browser gives.'));
    try {
      const r = await Promise.race([Comlink.wrap<PegWorkerApi>(worker)
        .make(list, gapMm === null ? null : { ...splitterDefaults.pegs, gapMm }, hollow.map((h, i) => h && { ...splitterDefaults.hollow, ...h, railRoots: list[i]!.railRoots }), seated.map((k) => keys.indexOf(k)).filter((i) => i >= 0), byIndex(keys, hand)), stopped]);
      if (!r || pegging !== mine) return null;
      pegged = { parts: new Map(keys.map((k, i) => [k, r.parts[i]!])), joints: r.joints, magnets: r.magnets, eyes: r.eyes, holed: r.holed };
      const changed = new Set([...r.joints.filter((j) => j.pegs.length || j.posts || j.pins || j.taper), ...r.magnets.filter((m) => m.pairs.length), ...r.eyes.filter((e) => e.made)].flatMap((j) => j.parts)), made = [...changed].map((i) => dataOf(keys[i]!, r.holed[i]!));
      return Comlink.transfer({ parts: made, joints: r.joints, shapes: r.shapes, built: r.built, holes: r.holes, made: r.made, roomsMm3: r.roomsMm3, magnets: r.magnets, discs: r.discs, pulls: r.pulls, walls: r.walls, eyes: r.eyes }, [...made.flatMap(buffersOf), ...[...r.shapes, ...[...r.built, ...r.holes].map((b) => b.shape), ...r.discs.flatMap((d) => (d.mark ? [d.shape, d.mark] : [d.shape]))].flatMap((s) => [s.positions.buffer as ArrayBuffer, s.indices.buffer as ArrayBuffer])]);
    } finally {
      worker.terminate();
      if (pegging === mine) pegging = null;
    }
  },
  noPegs: dropPegs,
  /** What a part keeps when it is locked: its connectors as they are, and the colors it shows (`lockParts.ts`). */
  async lockOf(key: string, gapMm: number, clean: ColourAsk | null): Promise<PartLock> {
    const i = pegged ? [...pegged.parts.keys()].indexOf(key) : -1, look = await partPaint.lookNow(clean, key);
    return { ...(i < 0 ? { joints: [] } : keepJoints(pegged!.joints, pegged!.magnets, i, gapMm, pegged!.eyes)), ...(look && { look }) };
  },
  /** The locked parts with a connector that this step goes through: `before`, the parts that it changed, had the material round it, and none of `after` has all of it. */
  async hurts(before: string[], after: string[], locks: Record<string, KeptJoints>, gapMm: number): Promise<string[]> {
    dropCutter();
    const keys = Object.keys(locks), found = hurtJoints(await ready(), before.map(part), after.map(part), { ...splitterDefaults.pegs, gapMm }, keys.map((k) => locks[k]!));
    return [...new Set(found.map((h) => keys[h.part]!))];
  },
  /** How many magnets of each common size fit where two parts meet: 0, 1 or 2. */
  magnetFits: (a: string, b: string, gapMm: number, roomMm: number): Promise<{ magnet: Magnet; fit: 0 | 1 | 2 }[]> => aside((w) => w.fits([part(a), part(b)], { ...splitterDefaults.pegs, gapMm }, roomMm)),
  /** Whether a piece of filament fits between two parts, and else whether a taper does. */
  filamentFits: (a: string, b: string, gapMm: number, { places, ways }: { places?: PegPlace[]; ways?: Record<string, Vec3> }): Promise<{ why: NoPeg | null; taper: boolean }> => aside((w) => w.filament([part(a), part(b)], { ...splitterDefaults.pegs, gapMm }, { ...(places?.length && { places }), ...(ways && { apart: apartBy([a, b], ways) }) })),
  /** What these joints would get of the magnets asked for, by `jointKey`; nothing is made. */
  async magnetTries(keys: string[], asks: Record<string, MagnetAsk>, gapMm: number, roomMm: number): Promise<Record<string, MagnetJoint>> {
    const list = keys.flatMap((a, i) => keys.slice(i + 1).flatMap((b, k): [number, number, MagnetAsk][] => { const o = asks[jointKey(a, b)]; return o ? [[i, i + 1 + k, o]] : []; }));
    return Object.fromEntries((await aside((w) => w.tries(keys.map(part), { ...splitterDefaults.pegs, gapMm }, roomMm, list))).map((j) => [jointKey(keys[j.parts[0]]!, keys[j.parts[1]]!), j]));
  },
  /** A block with a pocket for each room round a magnet of this size. */
  async magnetTest(magnet: Magnet): Promise<{ name: string; bytes: Uint8Array }> {
    const bytes = writeBinaryStl([magnetTestPiece(await ready(), magnet, magnetDefaults.testRoomsMm, magnetDefaults)]);
    return Comlink.transfer({ name: `Magnet test piece ${magnetName(magnet).replace('×', 'x')}.stl`, bytes }, [bytes.buffer as ArrayBuffer]);
  },
  /** A plate with a socket for each tightness of a ball eye, and its balls. */
  async eyeTest(ballMm: number, eye: 'fixed' | 'turn'): Promise<{ name: string; bytes: Uint8Array }> {
    const bytes = writeBinaryStl([eyeTestPiece(await ready(), ballMm, eye, eyeDefaults).mesh]);
    return Comlink.transfer({ name: `Eye test plate ${ballMm.toFixed(1)} mm ${eye === 'fixed' ? 'fixed' : 'can be turned'}.stl`, bytes }, [bytes.buffer as ArrayBuffer]);
  },
  /** The fit test piece (W-70b): the block with the holes, then what goes into them, in the order of `FIT_KINDS`. */
  async fitPiece(lying = false): Promise<{ positions: Float32Array; indices: Uint32Array }[]> {
    const D = splitterDefaults, engine = await ready();
    const make = () => {
      if (lying) {
        const { block, filament, peg, pin } = lyingFitPiece(engine, D.pegs.testGapsMm, D.pegs, D.fitTest);
        return [block, filament, peg, pin];
      }
      const { block, plugs } = fitPiece(engine, D.pegs.testGapsMm, D.pegs, D.fitTest);
      return [block, ...FIT_KINDS.map((k) => plugs[k])];
    };
    const parts = make().map(({ positions, indices }) => ({ positions, indices }));
    return Comlink.transfer(parts, parts.flatMap((m) => [m.positions.buffer as ArrayBuffer, m.indices.buffer as ArrayBuffer]));
  },
  /** The samples of the test of supports that let go. */
  async letGoPiece(): Promise<LetGoSample[]> {
    const all = letGoPiece(await ready(), letGoDefaults);
    return Comlink.transfer(all, all.flatMap((s) => [s.positions.buffer as ArrayBuffer, s.indices.buffer as ArrayBuffer, s.hidden.buffer as ArrayBuffer]));
  },
  /** The samples of the test of the limits of the check before saving. */
  async rulePiece(): Promise<RulePiece> {
    const all = rulePiece(await ready());
    return Comlink.transfer(all, [...all.samples, all.rack].flatMap((s) => [s.positions.buffer as ArrayBuffer, s.indices.buffer as ArrayBuffer]));
  },
  /** The test piece for how our own support holds (W-65): blocks with a letter, each held in another way. */
  async contactPiece(): Promise<{ letter: string; part: TriMesh; support: TriMesh | null }[]> {
    const blocks = contactPiece(await ready(), { ...propDefaults.sizes, ...propDefaults.filaments.PLA }, { ...contactTestDefaults, wallMm: shellWayDefaults.wallMm, crestMm: shellWayDefaults.crestMm }).map(({ letter, part, support }) => ({ letter, part: { positions: part.positions.slice(), indices: part.indices.slice() }, support: support && { positions: support.positions.slice(), indices: support.indices.slice() } }));
    return Comlink.transfer(blocks, blocks.flatMap((b) => [b.part, ...(b.support ? [b.support] : [])]).flatMap((m) => [m.positions.buffer as ArrayBuffer, m.indices.buffer as ArrayBuffer]));
  },
  /** A block with a hole for each gap round the one a joint has, and two pegs as thick as its own to try in them. */
  /** For round pins of one width: `gapMm` and two steps tighter; for one that a part turns on, one step. */
  async roundPinTest({ widthMm, gapMm, pivot }: { widthMm: number; gapMm: number; pivot?: boolean }): Promise<{ name: string; bytes: Uint8Array }> {
    const { round } = splitterDefaults.pegs.loose, rooms = (pivot ? round.pivot : round).testStepsMm.map((s) => gapMm + s);
    const bytes = writeBinaryStl([roundPinTest(await ready(), pivot ? [] : [widthMm], rooms, splitterDefaults.pegs, pivot ? { pivot: { widthMm, roomsMm: rooms } } : {})]);
    return Comlink.transfer({ name: `${pivot ? 'Turning pin' : 'Round pin'} test ${+widthMm.toFixed(2)} mm.stl`, bytes }, [bytes.buffer as ArrayBuffer]);
  },
  async testPiece(like: JointTest): Promise<{ name: string; bytes: Uint8Array }> {
    const bytes = writeBinaryStl([pegTestPiece(await ready(), testGapsFor(like.gapMm), splitterDefaults.pegs, like)]);
    return Comlink.transfer({ name: `${like.kind === 'pin' ? 'Pin' : 'Peg'} test piece ${+like.widthMm.toFixed(2)} mm.stl`, bytes }, [bytes.buffer as ArrayBuffer]);
  },

  /**
   * The parts that are worth cutting off a part for printing, in the order they are to be cut: areas of colours such as eyes first, then
   * large areas such as a shell, then limbs at their joints. Each with why, and all of them coloured on the part.
   */
  async plan(key: string, plate: PlateBox, most: number, every = false): Promise<PlanData> {
    const engine = await ready(), shown = part(key), mesh = planned.get(shown) ?? shown, rgb = await (triangleColours ??= coloursByTriangle());
    dropCutter(); // its memory is needed
    let on: Int32Array | null = null;
    const pack = (chosen: Uint8Array): string => (mesh === shown ? packChoice(mesh, chosen) : packChoice(shown, carryChoice(mesh, chosen, shown, (on ??= liesOn(shown, mesh)), splitterDefaults.carriedMm, planned.lent(shown))));
    const D = splitterDefaults, n = mesh.indices.length / 3, from = await figureOf(key), onCut = cutFrom(mesh, from, D.pick.cut);
    /** The way the figure faces. A part that was cut from it does not tell. */
    const frontBy = (areas: readonly { triangles: Uint8Array }[]): Vec3 | undefined => { const front = from?.front ?? frontFromEyes(mesh, areas, total); if (!from && front) faces(shown, front); return front; };
    let paint: Uint8Array | null = null, colours: [number, number, number][] = [];
    const lies = placed && fixed.has(mesh) ? liesUpon(mesh, placed) : mesh.source;
    if (rgb && placed) {
      const { of, colours: c } = paletteOf(placed, rgb, D.filaments.most);
      colours = c.map((q) => q.rgb);
      paint = Uint8Array.from(lies, (s) => { const f = Math.max(s, likeOf(s)); return f < 0 ? 255 : of[f]!; });
      // As the saved project has them: patches too small to print take the colour around them.
      paint = withoutSpecks(mesh, paint, D.project.leastPatchMm2);
    }
    let total = 0;
    for (let t = 0; t < n; t++) total += triangleArea(mesh.positions, mesh.indices, t);
    const candidates: PartCandidate[] = [];
    const sizes = { ...D.wayUp, ...D.autoSplit, ...D.partPlan, leastPatchMm2: D.project.leastPatchMm2 };
    // The colour of each triangle as in the file, for the rim of small areas such as the silver edge of an eye.
    const own = (t: number): [number, number, number] | null => { const s = lies[t]!, f = Math.max(s, likeOf(s)); return rgb && f >= 0 ? [rgb[3 * f]!, rgb[3 * f + 1]!, rgb[3 * f + 2]!] : null; };
    // A figure of several large colours, hair, skin and a dress, has no body colour to take the others off: each thing on it is a part.
    let many: ColourPart[] | null = null;
    if (paint && rgb && placed) {
      const { of, colours: c } = paletteOf(placed, rgb, D.filaments.most, D.manyColours.paletteOne), beside = neighboursOf(mesh.indices, mesh.positions.length / 3);
      const fine = figureParts(mesh, withoutSpecks(mesh, Uint8Array.from(lies, (s) => { const f = Math.max(s, likeOf(s)); return f < 0 ? 255 : of[f]!; }), D.project.leastPatchMm2), c.map((q) => q.rgb), own, D.manyColours, beside, CLEANUP);
      // By shape and colour together (owner, 2026-12-27), where the figure fits the printer as it stands.
      if (fine && D.shapeParts.on && fitsStanding(mesh.positions, plate)) {
        const rgbs = c.map((q) => q.rgb), close = Int32Array.from(beside), plain = shapeFigure(mesh, close, fine, rgbs, own, frontBy(fine.parts.slice(1)) ?? [0, -1, 0], D.shapeParts, D.manyColours, onCut), figure: ShapeFigure = every ? everyColour(mesh, close, plain, rgbs, D.shapeParts.every, D.shapeParts, D.manyColours) : plain;
        shaped = { key, plan: { figure, mesh, shown, shownOf: () => (mesh === shown ? figure.of : Int32Array.from((on ??= liesOn(shown, mesh)), (t) => (t < 0 ? -1 : figure.of[t]!))), colours: rgbs, pack, connector: (q) => (smallOn(mesh, q) ? 'seat' : connectorFor(mesh, q)), under: (q) => undersideWith(mesh, q, { ...D.pull, pegGapMm: D.pegs.gapMm }, D.unseen, D.shapeParts.under), sizes: D.shapeParts, groove: D.manyColours.groove, many: D.manyColours, made: new Map(), pieces: new Map() } };
        // Every colour: as many as there are, whatever the most parts of a usual plan.
        const { items, levels } = planAt(shaped.plan, every ? figure.natural : Math.min(figure.natural, most));
        return { ...planShape(shown, items.map((i) => i.object), PLAN_TINTS), items, levels, fits: true, straight: false };
      }
      if (fine) {
        many = fine.parts;
        paint = fine.paint;
        colours = c.map((q) => q.rgb);
        // Without the body, the largest. What lies on a part goes with it unless it comes off by itself, as an eye on a face.
        many.forEach((q, i) => {
          if (!i) return;
          const on = q.triangles.slice(), around = [...q.beside.values()].reduce((a, b) => a + b, 0);
          for (const [j, l] of q.beside) {
            const o = many![j]!, sides = [...o.beside.values()], whole = sides.reduce((x, y) => x + y, 0);
            // A small one that lies on two parts goes with the one it has most of its edge with: else it falls out when both come off.
            const lies = o.kind === 'small' ? l > 0.9 * whole || (q.kind !== 'small' && l >= Math.max(...sides)) : o.areaMm2 < D.manyColours.onShare * q.areaMm2 && l > 0.9 * whole;
            if (j && lies && l < 0.9 * around) o.triangles.forEach((v, t) => { if (v) on[t] = 1; });
          }
          candidates.push({ kind: 'colour', name: '', triangles: on, ...(q.kind !== 'small' && { own: true }) });
        });
      }
    }
    // Click a part looks the same part over meanwhile: one name for one thing.
    const clicked = onCut && !many ? tools.pickNames(key) : null;
    if (paint && !many) candidates.push(...colourCandidates(mesh, paint, sizes, own));
    // Which way the figure faces: from its eyes where there is a pair, else from its shape (lead review of CX-37, finding 4).
    const eyesFront = paint || onCut ? frontBy(candidates.filter((c) => c.kind === 'colour')) : undefined;
    const limbs = findLimbs(mesh, { ...D.limbs, ...(eyesFront && { front: eyesFront }) }), skin = skinFor(mesh), flat = { ...D.flatCut, overhangDeg: D.wayUp.overhangDeg, countDeg: D.layWay.overhangDeg, supportShare: D.partPlan.supportShare, visibleTimes: D.partPlan.visibleTimes };
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < mesh.positions.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k]!, mesh.positions[i]!); hi[k] = Math.max(hi[k]!, mesh.positions[i]!); }
    // Without limbs: facing -y, from the middle of its box, as before.
    const frame: Frame = { front: eyesFront ?? limbs[0]?.front ?? [0, -1, 0], centre: onCut?.centre ?? limbs[0]?.centre ?? (lo.map((v, k) => (v + hi[k]!) / 2) as Vec3) };
    // Limbs of the colour of the body stay on it, and what has a colour of its own comes off instead (owner, 2026-12-22): eyes, a mouth,
    // a belly, the claws in front of a foot, the flame a tail ends in. Light and shade painted into the colour of the body are no colour.
    const near = paint ? neighboursOf(mesh.indices, mesh.positions.length / 3) : null, stand = new Map<Uint8Array, Stand>(), ends = new Map<Uint8Array, Plane>(), strips = new Set<Uint8Array>();
    const one = paint && !many ? oneBody(mesh, paint, colours, limbs, D.oneBody) : null, madeFace = onCut && mesh.source.map((s) => (s === -1 ? 1 : 0)), kindOf = (l: Limb): string => (onCut ? sureKind(l, onCut, frame.front, D.pick.cut, nearFace(mesh, madeFace, l.tip, D.pick.cut.nearCut * (onCut.high[2] - onCut.low[2]))) : l.kind), joints: PlanJoint[] = many ? [] : limbs.map((l, i) => ({ ...l, name: limbName(kindOf(l), l.tip, frame), stays: !!one?.stays[i] }));
    if (paint && near && one && one.body >= 0) {
      paint = one.paint;
      // The flame a tail ends in: by its colour on that limb, else by an area of several colours.
      const areas = colourCandidates(mesh, paint, sizes, own), tips: Uint8Array[] = [], tipEnds = one.ends.slice();
      areas.forEach((c) => limbs.forEach((l, i) => { if (one.stays[i] && !tipEnds[i] && !offSole(mesh, c.triangles, D.oneBody, near)) tipEnds[i] = endOf(mesh, l, c.triangles, D.oneBody); }));
      tipEnds.forEach((end, i) => {
        if (!end) return;
        joints.push({ ...limbs[i]!, ...end, kind: 'other', name: `${joints[i]!.name} tip`, stays: false, neck: true });
        tips.push(end.triangles);
      });
      // A belly and the strip that goes on from it under the body part where that is not seen from the front.
      for (const [i, a] of areas.entries()) {
        const j = areas.findIndex((c, k) => k > i && a.whole !== undefined && c.whole === a.whole), hidden: HiddenSeam | null = j < 0 ? null : hideSeam(mesh, a.triangles, areas[j]!.triangles, frame.front, D.hideSeam);
        if (!hidden) continue;
        const { normal, point } = hidden.plane;
        areas[i] = { ...a, triangles: hidden.front };
        areas[j] = { ...areas[j]!, triangles: hidden.behind };
        ends.set(hidden.front, { normal, point });
        strips.add(hidden.behind);
        ends.set(hidden.behind, { normal: normal.map((v) => -v) as Vec3, point });
      }
      candidates.length = 0;
      for (const c of areas) {
        // Without what a small area takes in of the body around it, its rim: that would join the claws of a foot.
        const foot = offSole(mesh, Uint8Array.from(c.triangles, (v, t) => (v && paint![t] !== one.body ? 1 : 0)), D.oneBody, near);
        if (foot) {
          foot.sole.forEach((v, t) => { if (v) paint![t] = one.body; });
          for (const claw of foot.claws) {
            stand.set(claw.triangles, claw.stand);
            candidates.push({ kind: 'colour', name: `${sideOf(claw.mid, frame.centre, frame.front)} claw`, triangles: claw.triangles, own: true, pair: 'claws' });
          }
          continue;
        }
        candidates.push({ ...c, own: true });
      }
      // What lies on such an end comes off with it; what lies on a limb that comes off is judged as on any other figure.
      const on = [...tips, ...limbs.filter((_, i) => !one.stays[i]).map((l) => l.triangles)];
      for (let k = candidates.length - 1; k >= 0; k--) {
        const c = candidates[k]!, all = c.triangles.reduce((s, v, t) => s + (v ? skin.area[t]! : 0), 0), over = on.findIndex((o) => c.triangles.reduce((s, v, t) => s + (v && o[t] ? skin.area[t]! : 0), 0) > 0.9 * all);
        if (over >= 0 && over < tips.length) candidates.splice(k, 1);
        else if (over >= 0 && !stand.has(c.triangles)) delete c.own;
      }
      // The claws of one foot come off as one piece (owner, 2026-12-23), where that can be cut; else each by itself.
      const rows: PartCandidate[] = [], loose = candidates.filter((c) => stand.has(c.triangles)).map((c) => ({ c, triangles: c.triangles, stand: stand.get(c.triangles)!, mid: areaFacts(mesh, [c])[0]!.mid }));
      for (const row of inRows(mesh, loose, D.clawRow).filter((r) => r.length > 1).map((r) => r.map((i) => loose[i]!))) {
        const all = Uint8Array.from(mesh.source, (_, t) => (row.some((q) => q.triangles[t]) ? 1 : 0)), at = rowStand(row[0]!.stand.at);
        try {
          cutRow(engine, mesh, all, { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm, mostAstray: D.inlayAstray }, D.clawRow, at.at);
        } catch (e) {
          if (isFatal(e)) throw e;
          continue;
        }
        const mid = row[0]!.mid.map((_, k) => row.reduce((s, q) => s + q.mid[k]! / row.length, 0)) as Vec3;
        stand.set(all, at);
        rows.push({ kind: 'colour', name: `Claws, ${sideOf(mid, frame.centre, frame.front).toLowerCase()} foot`, triangles: all, own: true, pair: 'claws' });
        for (const q of row) candidates.splice(candidates.indexOf(q.c), 1);
      }
      // Counted from the figure's right to its left.
      const left: Vec3 = [-frame.front[1], frame.front[0], 0], across = new Map(candidates.filter((c) => stand.has(c.triangles)).map((c) => [c, areaFacts(mesh, [c])[0]!.mid]));
      const count = new Map<string, number>();
      for (const [c] of [...across].sort((a, b) => a[1][0] * left[0] + a[1][1] * left[1] - b[1][0] * left[0] - b[1][1] * left[1])) {
        const i = (count.get(c.name) ?? 0) + 1;
        count.set(c.name, i);
        c.name = `${c.name} ${i}`;
      }
      const named = rows.map((c) => c.name);
      rows.forEach((c, i) => { if (named.filter((n) => n === c.name).length > 1) c.name = `${c.name} ${named.slice(0, i + 1).filter((n) => n === named[i]).length}`; });
      candidates.push(...rows);
    }
    const areaOf = (on: Uint8Array | undefined): number => { let a = 0; on?.forEach((v, t) => { if (v) a += skin.area[t]!; }); return a; };
    const small = (c: { kind: string; triangles?: Uint8Array; flat?: boolean }): boolean => c.kind === 'colour' && !c.flat && !ends.has(c.triangles!) && areaOf(c.triangles) < D.partPlan.smallShare * total;
    // An area on a limb: a hand in the colour of its arm goes with the arm; a glove, a boot or the end of a tail in another colour is offered,
    // and comes off where that pays. Compared with the limb without that area: a boot can cover more than half of a leg.
    const onLimb = new Set<Uint8Array>(), midLimb = new Set<Uint8Array>(), hueOf = (on: (t: number) => boolean): number => { const by = new Map<number, number>(); for (let t = 0; t < n; t++) if (on(t) && paint![t] !== 255) by.set(paint![t]!, (by.get(paint![t]!) ?? 0) + skin.area[t]!); return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1; };
    // Two socks that meet under the body are one area on two legs: each leg has its own. Not one that lies on an arm and a leg, as a long glove that touches the hip.
    if (paint && !many) for (let k = candidates.length - 1; k >= 0; k--) {
      const c = candidates[k]!;
      if (c.own || c.flat) continue;
      const own = c.triangles.map((v, t) => (v && paint[t] === c.slivers?.colour ? 1 : 0)), pair = (['leg', 'arm'] as const).map((kind) => joints.filter((o) => !o.stays && o.kind === kind).map((o) => own.map((v, t) => (v && o.triangles[t] ? 1 : 0))).filter((q) => areaOf(q) >= D.partPlan.leastAreaMm2))
        .find((on) => on.length > 1 && on.reduce((sum, q) => sum + areaOf(q), 0) >= D.partNames.limbSame * areaOf(own));
      if (pair) candidates.splice(k, 1, ...pair.map((triangles): PartCandidate => ({ kind: 'colour', name: '', triangles })));
    }
    if (paint && !many) for (let k = candidates.length - 1; k >= 0; k--) {
      const c = candidates[k]!, mm2 = areaOf(c.triangles);
      if (c.own || c.flat) continue;
      const lying = (o: PlanJoint): number => c.triangles.reduce((s, v, t) => s + (v && o.triangles[t] ? skin.area[t]! : 0), 0), leaves = (o: PlanJoint): number => areaOf(o.triangles) - lying(o), N = D.partNames;
      const l = joints.find((o) => !o.stays && (lying(o) >= D.partPlan.inlayShare * mm2 || (lying(o) >= N.limbSame * mm2 && leaves(o) < N.limbRest * areaOf(o.triangles))));
      if (!l) continue;
      const rest = hueOf((t) => !!l.triangles[t] && !c.triangles[t]);
      if (rest === hueOf((t) => !!c.triangles[t]) || leaves(l) < N.limbRest * areaOf(l.triangles)) { candidates.splice(k, 1); continue; }
      // It is the end of the limb when it comes near where that ends: within `endShare` of the way there from the joint.
      let far = Infinity;
      for (let t = 0; t < n; t++) if (c.triangles[t]) far = Math.min(far, Math.hypot(...[0, 1, 2].map((q) => [0, 1, 2].reduce((m, w) => m + mesh.positions[3 * mesh.indices[3 * t + w]! + q]! / 3, 0) - l.tip[q]!)));
      const what = { arm: 'hand', leg: 'foot', tail: 'tip' }[l.kind as string];
      if (!what) continue;
      onLimb.add(c.triangles);
      // Further up it is a sock or a sleeve: only offered, by the limb it is on and its colour, as the ring it leaves in the limb is for the person to choose.
      if (far > N.endShare * Math.hypot(...l.tip.map((v, q) => v - l.plane.point[q]!))) { Object.assign(c, { name: `${l.name}, ${colourWord(colours[hueOf((t) => !!c.triangles[t])] ?? [200, 200, 200]).toLowerCase()}`, pays: true }); midLimb.add(c.triangles); continue; }
      Object.assign(c, { name: l.kind === 'tail' ? 'Tail tip' : l.name.replace(/ (arm|leg)$/, ` ${what}`), pays: true, ...(what !== 'tip' && { pair: what }) });
    }
    // No flat cut goes through a small area that is a part of its own, an eye or a mouth on a head: those come off whole.
    const whole = new Uint8Array(n), gone = new Uint8Array(n), stands = new Map<Uint8Array, { standsMm3?: number; touchesMm2?: number; turned?: boolean; line?: NonNullable<PlanItemData['line']>; lies?: NonNullable<PlanItemData['lies']>; shell?: NonNullable<PlanItemData['shell']>; notFlat?: NonNullable<PlanItemData['notFlat']> }>();
    if (paint) {
      const first = [...candidates, ...joints.map((l): PartCandidate => ({ kind: 'limb', name: '', triangles: l.triangles, ...(l.stays && { stays: true }) }))];
      for (const k of naturalParts(mesh, first, paint, D.partPlan)) if (small(first[k]!)) first[k]!.triangles.forEach((v, t) => { if (v) whole[t] = 1; });
      for (const on of onLimb) on.forEach((v, t) => { if (v) whole[t] = 1; });
    }
    // A limb that goes into another colour, an arm into a shell, is cut along the edge of that colour (owner, 2026-12-21): the seam lies
    // where the figure has a line anyway, and behind it the cut runs inward to a flat floor for one large peg. The flat cut is kept
    // for when that cut cannot be made.
    const E = D.edgeCut, edges = new Map<Uint8Array, NonNullable<PlanItemData['edge']>>(), rims = new Map<Uint8Array, { on: Uint8Array; widest?: { loop: Vec3[]; way: Vec3; offMm: number; on: Uint8Array; marksMm2: [number, number] } }>();
    const bands = new Map<Uint8Array, { on: Uint8Array; loop: Vec3[]; way: Vec3 }>();
    const hollow = new Uint8Array(n), flatLimbs: { triangles: Uint8Array; areaMm2: number }[] = [];
    // The line of a shell in its groove also beside a neck and over what a limb covers; all else of it stays. `others`: what is tried when a cut along it strays, first with fewer places moved, then as it was.
    const inGroove = (loop: EdgeLoop, way: Vec3): { loop: Vec3[]; others?: Vec3[][] } => {
      const moved = [E.hang, { ...E.hang, leastMm: E.hang.nextLeastMm }, { ...E.hang, leastMm: E.hang.hangMm }].flatMap((sizes) => { const r = rimInGroove(seamSkinOf(key, false), loop, way, grooveCut(), D.snap, sizes); return r ? [r.points] : []; }), lines = [...moved, loop.points].filter((l, i, all) => all.findIndex((o) => JSON.stringify(o) === JSON.stringify(l)) === i);
      return { loop: lines[0]!, ...(lines.length > 1 && { others: lines.slice(1) }) };
    };
    const across = (points: Vec3[], way: Vec3): Plane => ({ normal: way, point: points.reduce((m, q) => m.map((v, k) => v + q[k]! / points.length) as Vec3, [0, 0, 0] as Vec3) });
    for (const l of joints) {
      // Two of a kind on opposite sides, two arms or two legs, are a pair.
      const like = limbs.filter((o) => o.kind === l.kind && o.kind !== 'other');
      const pair = like.length === 2 && Math.sign(like[0]!.tip[0]) !== Math.sign(like[1]!.tip[0]) ? `limb ${l.kind}` : undefined;
      // Always flat (owner, 2026-12-21): the plane of the joint, turned and moved until the limb stands on its cut face without support,
      // and of such planes the one whose seam lies in a line the model already has there. A limb that needs support on a face in
      // that line but none lying another way, a leg on its sole, is cut in the line and said to lie that way.
      const turned = l.neck ? null : printablePlane(mesh, l, flat, paint, whole, skin);
      // Not one that takes a piece of the body along, the underside with a leg: then flat at the joint. Nor along an edge of colour that does.
      const cut = turned && areaOf(turned.triangles) <= D.partNames.limbTimes * l.areaMm2 ? turned : null, triangles = cut ? cut.triangles : l.triangles;
      if (cut) stands.set(triangles, {
        standsMm3: cut.lies ? cut.lies.supportMm3 : cut.supportMm3, touchesMm2: cut.lies ? cut.lies.touchedMm2 : cut.touchedMm2, turned: cut.turnDeg > 0 || Math.abs(cut.moveMm) > 1e-6,
        ...(cut.ring && { line: { offMm: cut.ring.offMm, farMm: cut.ring.farMm, beforeMm: cut.ring.offBefore } }), ...(cut.lies && { lies: { onFaceMm3: cut.supportMm3 } }),
      });
      // A tail too (owner, 2026-12-21): where it goes in under the rim of a shell, so that it is a part of its own and the shell does
      // not keep its root. One that lies against the shell has its edge in a groove, and is cut on outward through it as a rim is.
      // What its colour goes on for beyond the line, the end of its root under the rim, comes off with it as a foot.
      const flatPlane = cut ? cut.plane : l.plane, found = paint && near && !l.stays && E.kinds.includes(l.kind) ? limbLoop(mesh, paint, l, { ...D.limbEdge, outlineMm: D.partPlan.outlineMm, loop: E, grooveShare: E.grooveShare }, near) : null;
      const all = found && (found.root && found.foot ? Uint8Array.from(found.edge.triangles, (v, t) => (v || found.root![t] ? 1 : 0)) : found.edge.triangles);
      if (found && all && areaOf(all) <= D.partNames.limbTimes * l.areaMm2) {
        const { loop, way, root, foot } = found;
        stands.delete(triangles);
        edges.set(all, { loop: loop.points, way, offMm: loop.offMm, flat: flatPlane, ...(found.groove && { rim: true as const }), ...(root && foot && { foot }) });
        all.forEach((v, t) => { if (v) gone[t] = hollow[t] = 1; });
        candidates.push({ kind: 'limb', name: l.name, triangles: all, plane: across(loop.points, way), ...(pair && { pair }) });
        continue;
      }
      candidates.push({ kind: 'limb', name: l.name, triangles, plane: flatPlane, ...(pair && { pair }), ...(l.stays && { stays: true }) });
      if (l.stays) continue;
      flatLimbs.push({ triangles, areaMm2: l.areaMm2 });
      triangles.forEach((v, t) => { if (v) gone[t] = 1; });
    }
    // A shell is found by one flat plane, after the limbs: fitted to its edge and moved in until the whole edge is on its side. An
    // area that no plane takes off, or only with too much of the body (a belly painted on a round body is no shell), stays an area
    // cut along its own edge, and says so. A shell is then cut along its rim (owner, 2026-12-21: "tapered inward then flat, then
    // connect using pegs"); the plane is kept for when that cut cannot be made. The plan shows what comes off along the rim.
    const shells: Uint8Array[] = [];
    if (paint && !many) for (const k of naturalParts(mesh, candidates, paint, D.partPlan)) {
      const c = candidates[k]!, cut = c.kind === 'colour' && !small(c) && !(c.round && !c.own && areaOf(c.triangles) < D.partNames.shellShare * total) ? shellPlane(mesh, c.triangles, flat, gone, whole, skin) : null;
      if (!cut) continue;
      if (cut.biteMm2 > D.flatCut.shellMostBite * areaOf(c.triangles)) {
        stands.set(c.triangles, { notFlat: { biteMm2: cut.biteMm2, unevenMm: cut.unevenMm } });
        continue;
      }
      // Along its rim, when the body can come off so: out of the shell toward the side the shell does not face, with a flat floor
      // inside the shell. The rim is the edge of the shell with what goes with it: large areas that lie on its side of the flat cut
      // (its white rim), and what is left of a limb cut flat, in the limb's own colours (the root of a tail under the shell).
      if (E.shell && near && paint) {
        const rim = c.triangles.slice(), band = new Uint8Array(n);
        for (const o of candidates) {
          if (o === c || o.kind !== 'colour' || o.flat || small(o)) continue;
          let both = 0;
          o.triangles.forEach((v, t) => { if (v && cut.triangles[t]) both += skin.area[t]!; });
          if (both > E.rimShare * areaOf(o.triangles)) o.triangles.forEach((v, t) => { if (v) rim[t] = band[t] = 1; });
        }
        for (const limb of flatLimbs) {
          const share = new Map<number, number>(), left = new Uint8Array(n), todo: number[] = [];
          let all = 0, leftMm2 = 0, touches = false;
          limb.triangles.forEach((v, t) => { if (v) { share.set(paint![t]!, (share.get(paint![t]!) ?? 0) + skin.area[t]!); all += skin.area[t]!; } });
          const own = (t: number): boolean => (share.get(paint![t]!) ?? 0) >= E.leastLeft * all;
          const take = (o: number): void => {
            if (o < 0 || gone[o] || left[o]) return;
            if (rim[o]) touches = true;
            else if (own(o)) { left[o] = 1; todo.push(o); }
          };
          for (let t = 0; t < n; t++) if (limb.triangles[t]) for (let k = 0; k < 3; k++) take(near[3 * t + k]!);
          for (let i = 0; i < todo.length; i++) { leftMm2 += skin.area[todo[i]!]!; for (let k = 0; k < 3; k++) take(near[3 * todo[i]! + k]!); }
          if (touches && leftMm2 > E.leastLeft * limb.areaMm2 && leftMm2 <= D.limbEdge.mostStub * limb.areaMm2) left.forEach((v, t) => { if (v) rim[t] = 1; });
        }
        // Its outline smoothed, with what is cut off before left out of it.
        const even = smoothOutline(mesh, Uint8Array.from(rim, (v, t) => (v || gone[t] ? 1 : 0)), E.smoothMm, near);
        even.forEach((v, t) => { rim[t] = v && !gone[t] ? 1 : 0; });
        const loop = edgeLoop(mesh, rim, { ...E, outMm: -E.outMm }, gone, hollow, near);
        if (loop) {
          // The body leans out over a part of the rim and the bead of the shell over the rest, so the cut goes on outward through the groove.
          const body = Uint8Array.from(rim, (v, t) => (v || gone[t] ? 0 : 1)), off = wayOffLoop(mesh, loop, body, cut.plane.normal.map((v) => -v) as Vec3, E);
          edges.set(cut.triangles, { ...inGroove(loop, off.way), way: off.way, offMm: loop.offMm, flat: cut.plane, rim: true, shell: true });
          // What of the rim curls under rests on support: the seam can go to the line where the rim is widest instead, and that strip stays
          // on the body. It is offered beside the groove (lead, 2026-12-22: a seam in a groove is harder to see).
          const clear = clearRim(mesh, rim, off.way, { ...D.wayUp, ...D.layWay }, { ...E.clear, smoothMm: E.smoothMm }, gone, near), widest = clear && edgeLoop(mesh, clear.on, { ...E, outMm: 0 }, gone, hollow, near);
          // Its band of another colour can come off as a ring of its own (CX-64): large enough, and its line with the rest goes most of the way round.
          const B = D.bandCut, ringMm2 = areaOf(Uint8Array.from(band, (v, t) => (v && rim[t] ? 1 : 0)));
          if (ringMm2 >= B.leastArea * areaOf(rim) && ringMm2 <= B.mostArea * areaOf(rim)) {
            const inner = edgeLoop(mesh, Uint8Array.from(rim, (v, t) => (v && !band[t] ? 1 : 0)), { ...E, outMm: 0 }, gone, hollow, near), long = (q: Vec3[]): number => q.reduce((s, a, i) => s + Math.hypot(...a.map((v, k) => v - q[(i + 1) % q.length]![k]!)), 0);
            if (inner && long(inner.points) >= B.leastRound * long(loop.points)) bands.set(cut.triangles, { on: Uint8Array.from(band, (v, t) => (v && rim[t] ? 1 : 0)), loop: inner.points, way: off.way.map((v) => -v) as Vec3 });
          }
          rims.set(cut.triangles, { on: rim, ...(clear && widest && { widest: { loop: widest.points, way: off.way, offMm: widest.offMm, on: clear.on, marksMm2: [clear.beforeMm2, clear.afterMm2] as [number, number] } }) });
        }
      }
      stands.set(cut.triangles, { standsMm3: cut.supportMm3, touchesMm2: cut.touchedMm2, turned: true, shell: { leftMm2: cut.leftMm2, biteMm2: cut.biteMm2, unevenMm: cut.unevenMm, offMm: cut.offMm, farMm: cut.farMm } });
      const { slivers: _, whole: __, ...rest } = c;
      // On a body in one piece it is named by where it is, as a belly.
      candidates[k] = { ...rest, triangles: cut.triangles, plane: cut.plane, flat: true, name: c.own || shells.length ? '' : 'Shell' };
      cut.triangles.forEach((v, t) => { if (v) gone[t] = 1; });
      shells.push(cut.triangles);
    }
    // A large area that lies on a shell cut flat is a piece of that shell, its rim: it is not offered again by itself.
    for (const on of shells) {
      for (let k = candidates.length - 1; k >= 0; k--) {
        const c = candidates[k]!;
        if (c.kind !== 'colour' || c.flat || small(c)) continue;
        let both = 0;
        c.triangles.forEach((v, t) => { if (v && on[t]) both += skin.area[t]!; });
        if (both > D.flatCut.shellSame * areaOf(c.triangles)) candidates.splice(k, 1);
      }
    }
    // What goes on from a belly comes off after it, and ends at its hole.
    // The order of cutting, which is also the order the plan gives a triangle in two of them to the first: small areas of colour, limbs,
    // large areas such as a shell, and last a straight cut through what is left. Limbs come off before a shell (owner, 2026-12-21): a
    // tail that comes out from under a shell is then a part of its own, and the shell's plane cuts only what is left.
    const rank = (i: { kind: string; triangles?: Uint8Array; flat?: boolean }): number => (i.kind === 'plane' ? 3 : small(i) || onLimb.has(i.triangles!) ? 0 : i.kind === 'limb' ? 1 : strips.has(i.triangles!) ? 2.5 : 2);
    const arms = new Set<Uint8Array>(), sleeves = new Set<Uint8Array>();
    if (many) nameParts(mesh, many, colours, { ...frame, cut: onCut }).forEach((name, i) => {
      if (!i) return;
      const candidate = candidates[i - 1]!;
      candidate.name = name;
      if (name.endsWith(' eye')) Object.assign(candidate, { own: true, pair: 'eyes' });
      const part = many![i]!;
      if (part.openings) {
        arms.add(candidate.triangles!);
        for (const j of part.beside.keys()) if (j && many![j]!.kind !== 'small') sleeves.add(candidates[j - 1]!.triangles!);
        if (name.endsWith(' arm')) Object.assign(candidate, { own: true, pair: 'arms' });
      }
    });
    else {
      nameAreas(mesh, candidates.filter((c) => c.kind === 'colour'), frame, onCut);
      if (onCut) nameOnCut(mesh, candidates, frame.front, onCut, neighboursOf(mesh.indices, mesh.positions.length / 3), own);
      // No name twice: a second left arm is "Left arm 2".
      const had = new Set<string>();
      for (const c of candidates) {
        let name = c.name;
        for (let k = 2; had.has(name); k++) name = `${c.name} ${k}`;
        had.add(c.name = name);
      }
    }
    const ranks = new Map(candidates.map((c) => [c, rank(c)]));
    // What lies on a thing, a flower on hair, comes off before it.
    candidates.sort((a, b) => ranks.get(a)! - ranks.get(b)! || (many ? areaOf(a.triangles) - areaOf(b.triangles) : 0));
    // The colours of the file as they are, by the triangles of the file: what a seam is measured in.
    const { ideas, fits } = planCuts(engine, mesh, plate, sizes, paint, candidates, rgb);
    // A boot or a glove is in the plan when it clearly pays, as any cut has to; else it is only offered.
    for (const i of ideas) if (i.chosen && onLimb.has(i.triangles!) && (midLimb.has(i.triangles!) || i.gainMm3 < D.autoSplit.leastSavedMm3)) i.chosen = false;
    // The ones that pay, at most as many as allowed: limbs first, then the eyes and the mouth, then the ones that save most, a mirrored pair both or neither.
    const face = (i: PartIdea): boolean => /(^| )eye$|^Mouth$/.test(i.name) || ((!!many || (!!one && one.body >= 0)) && i.why === 'natural');
    // Of the things on a figure of several colours the largest first: with few parts allowed, hair and a dress before a flower.
    const bySize = ideas.map((i) => (many ? { ...i, gainMm3: areaOf(i.triangles) } : i)), room = withinRoom(bySize, Math.max(0, most - 1), face), taken = new Set(ideas.filter((_, k) => room.has(bySize[k]!)));
    if (many && near) {
      const rest = ideas.filter((i) => !taken.has(i) && i.kind === 'colour' && i.triangles);
      for (const k of leftLoose(near, skin.area, many[0]!.triangles, [...taken].flatMap((i) => (i.triangles ? [i.triangles] : [])), rest.map((i) => i.triangles!), D.manyColours.leastMm2)) taken.add(rest[k]!);
      // Flowers of one colour and size, or two cuffs, come off all of them, or none.
      const mainOf = (i: PartIdea): number => { const by = new Map<number, number>(); i.triangles!.forEach((v, t) => { if (v) by.set(paint![t]!, (by.get(paint![t]!) ?? 0) + skin.area[t]!); }); return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1; };
      const things = [...taken].filter((i) => i.kind === 'colour' && small(i as { kind: string; triangles?: Uint8Array })).map((i) => ({ colour: mainOf(i), mm2: areaOf(i.triangles) }));
      for (const i of rest) { const mm2 = areaOf(i.triangles), colour = mainOf(i); if (taken.size < most - 1 && !taken.has(i) && things.some((q) => q.colour === colour && Math.max(q.mm2, mm2) <= D.manyColours.twinTimes * Math.min(q.mm2, mm2))) taken.add(i); }
    }
    const order = new Map(ideas.map((i, k) => [i, k]));
    // What is not in the plan and lies for the most part on what is, is not offered: the list stays short. Nor is one of which the parts that
    // are cut before it leave next to nothing: a glove as long as the arm.
    const inPlan = new Uint8Array(n), free = (i: PartIdea): number => i.triangles!.reduce((s, v, t) => s + (v && !inPlan[t] ? skin.area[t]! : 0), 0) / (areaOf(i.triangles) || 1);
    if (!many) for (const i of [...taken].filter((q) => q.triangles).sort((a, b) => rank(a) - rank(b) || order.get(a)! - order.get(b)!)) {
      if (i.kind === 'colour' && free(i) < D.partNames.limbRest) { taken.delete(i); i.chosen = false; } else i.triangles!.forEach((v, t) => { if (v) inPlan[t] = 1; });
    }
    // One left out only because there would be too many parts stays in the list without a tick, an eye above all; but not a second row for the same.
    const both = (i: PartIdea, o: PartIdea): number => i.triangles!.reduce((s, v, t) => s + (v && o.triangles![t] ? skin.area[t]! : 0), 0);
    const same = (i: PartIdea): boolean => [...taken].some((o) => o.triangles && both(i, o) >= Math.max(D.partNames.limbSame * areaOf(o.triangles), (1 - D.partNames.limbRest) * areaOf(i.triangles)));
    const again = (i: PartIdea): boolean => !many && i.kind === 'colour' && !taken.has(i) && !onLimb.has(i.triangles!) && (i.chosen ? same(i) : free(i) < 1 - D.partNames.sameShare);
    const list = ideas.filter((i) => !again(i)).sort((a, b) => rank(a) - rank(b) || order.get(a)! - order.get(b)!);
    if (many && near) {
      // The band under a bun waits until the bun is off, so that nothing comes loose on the way.
      const at = list.flatMap((i, k) => (taken.has(i) && i.kind === 'colour' && i.triangles ? [k] : [])), its = at.map((k) => list[k]!);
      // Pulling a sleeve first can take a strip of bare arm past the hem. Give the
      // arms priority over their sleeves, subject to the usual check for loose parts.
      const slots = its.flatMap((q, i) => arms.has(q.triangles!) || sleeves.has(q.triangles!) ? [i] : []);
      const ordered = slots.map((i) => its[i]!).sort((a, b) => Number(arms.has(b.triangles!)) - Number(arms.has(a.triangles!)));
      slots.forEach((i, k) => { its[i] = ordered[k]!; });
      const lies = (a: Uint8Array, b: Uint8Array): boolean => a.some((yes, t) => !!yes && [0, 1, 2].some((k) => { const o = near![3 * t + k]!; return o >= 0 && !!b[o]; }));
      // Eyes and flowers are off before anything large, so they hold nothing.
      const first = new Uint8Array(n);
      for (const i of its) if (/ eye$/.test(i.name) || small(i as { kind: string; triangles?: Uint8Array }) && !its.some((q) => /^Face/.test(q.name) && lies(i.triangles!, q.triangles!))) i.triangles!.forEach((yes, t) => { if (yes) first[t] = 1; });
      // What locks and arms hide of the whole figure does not count.
      const { pull: coarse, ...look } = D.pullOrder, shows = inSight(mesh, D.pull.sight);
      const wanted = cleanOrder(its, { sum: pullOrders(mesh, near, first, { ...D.pull, ...D.loosePull, ...coarse, pegGapMm: D.pegs.gapMm }, look, shows), touch: lies, areaOf, halves: (top, gone) => frontAndBack(mesh, near!, top, gone, frame.front, look, shows), sizes: look, room: taken.size < most - 1 });
      for (const i of its) if (!wanted.includes(i)) taken.delete(i);
      for (const i of wanted) taken.add(i);
      const held = heldOrder(near, skin.area, many[0]!.triangles, wanted.map((i) => i.triangles!), D.manyColours.leastMm2).map((i) => wanted[i]!);
      at.forEach((k, i) => { list[k] = held[i]!; });
      // One in two halves is one more.
      if (held.length > at.length) list.splice(at.at(-1)! + 1, 0, ...held.slice(at.length));
    }
    // How many main colours the body has once the parts of the plan are off, with what else stays on it.
    const colourful = (stays: (t: number) => boolean): number => {
      const area = new Map<number, number>();
      if (paint) for (let t = 0; t < n; t++) if (paint[t] !== 255 && stays(t)) area.set(paint[t]!, (area.get(paint[t]!) ?? 0) + skin.area[t]!);
      const all = [...area.values()], sum = all.reduce((a, b) => a + b, 0);
      return all.filter((a) => a >= E.clear.colourShare * sum).length;
    };
    const widestOf = (on: Uint8Array): PlanItemData['widest'] => {
      const r = rims.get(on), w = r?.widest;
      if (!r || !w) return undefined;
      const off = list.filter((i) => i.triangles && i.triangles !== on && taken.has(i)).map((i) => i.triangles!), stays = (t: number): boolean => mesh.source[t] !== -1 && !off.some((o) => o[t]);
      return { loop: w.loop, way: w.way, offMm: w.offMm, object: pack(w.on), marksMm2: w.marksMm2, bodyColours: [colourful((t) => stays(t) && !r.on[t]), colourful((t) => stays(t) && !w.on[t])] };
    };
    /** The colour most of an area has. */
    const mainRgb = (on: Uint8Array | undefined): [number, number, number] => {
      let best = -1, most = 0;
      if (paint && on) {
        const area = new Map<number, number>();
        on.forEach((v, t) => { if (v && paint![t] !== 255) area.set(paint![t]!, (area.get(paint![t]!) ?? 0) + triangleArea(mesh.positions, mesh.indices, t)); });
        for (const [c, a] of area) if (a > most) [best, most] = [c, a];
      }
      return best >= 0 ? colours[best]! : [200, 200, 200];
    };
    const known = clicked && await clicked.of(list.map((i) => (i.triangles ? pack(rims.get(i.triangles)?.on ?? i.triangles) : '')));
    clicked?.end();
    if (known) nameAsClicked(mesh, list, known, frame.front, own);
    const items = list.flatMap((i): PlanItemData[] => {
      const base = { chosen: taken.has(i), ...(i.chosen && !taken.has(i) && { limited: true }), why: i.why, supportSavedMm3: i.supportBeforeMm3 - i.supportAfterMm3, changesSaved: i.changesBefore - i.changesAfter, gainMm3: i.gainMm3, rgb: mainRgb(i.triangles) };
      if (i.kind === 'plane') return [{ ...base, name: 'The body, cut in two', kind: 'plane', object: '', plane: i.plane!, suggested: 'peg' }];
      const cutFlat = !!i.plane && (i.kind === 'limb' || !!i.flat);
      const edge = edges.get(i.triangles!), widest = widestOf(i.triangles!), band = bands.get(i.triangles!), round = pack(rims.get(i.triangles!)?.on ?? i.triangles!);
      // Not in the plan to begin with (owner, 2026-12-24: to try).
      const ring: PlanItemData[] = band ? [{ chosen: false, why: 'band', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, rgb: mainRgb(band.on), name: `${i.name || 'Shell'} rim`, kind: 'colour', object: pack(band.on), band: { loop: band.loop, way: band.way, round }, suggested: 'seat' }] : [];
      return [{ ...base, name: i.name, kind: i.kind, object: pack(rims.get(i.triangles!)?.on ?? i.triangles!), ...(cutFlat && { plane: i.plane!, seam: edge ? 'edge' as const : 'flat' as const }), ...(edge && { edge }), ...(widest && { widest }), ...stands.get(i.triangles!), ...(stand.has(i.triangles!) && { stand: stand.get(i.triangles!)! }), ...(ends.has(i.triangles!) && { end: ends.get(i.triangles!)! }), suggested: cutFlat ? 'peg' : i.kind === 'colour' && (ends.has(i.triangles!) || smallOn(mesh, i.triangles!)) ? 'seat' : connectorFor(mesh, i.triangles!, i.plane?.normal) }, ...ring];
    });
    return { ...planShape(shown, items.filter((i) => i.chosen && i.object).map((i) => i.object), PLAN_TINTS), items, fits, straight: !fits };
  },
  /** The last plan by shape and colour with another number of parts; what was changed by hand stays. */
  planLevel(key: string, count: number, had: HadPart[]): { items: ShapeItem[]; levels: Levels; shown: PlanShown } {
    if (shaped?.key !== key) throw new Error('Plan the parts again first.');
    const { items, levels } = planAt(shaped.plan, count, had);
    return { items, levels, shown: planShape(part(key), items.map((i) => (i.had !== undefined && had[i.had]!.off ? '' : i.object)), PLAN_TINTS, undefined, false, items.flatMap((i, k) => (i.had !== undefined && had[i.had]!.lined ? [k] : []))) };
  },
  /** One part of it split in two along its most natural line, or null when there is none (`planFurther`). */
  planFurther(key: string, had: HadPart[], index: number): ShapeItem[] | null {
    if (shaped?.key !== key) throw new Error('Plan the parts again first.');
    return planFurther(shaped.plan, had, index);
  },
  /** Where more than one colour is left on a part, and why, with every colour its own part; none when the plan is another one by now. */
  planMixed: (key: string, had: { object: string; off: boolean }[]): MixedArea[] => (shaped?.key === key ? mixedIn(shaped.plan, had) : []),
  /** An area of another colour that would stay on its part, as a part all the same (`MixedArea`). */
  planTake(key: string, pieces: number[], had: HadPart[], on: number): ShapeItem | null {
    if (shaped?.key !== key) throw new Error('Plan the parts again first.');
    return planTake(shaped.plan, pieces, had, on);
  },
  /** A list that was kept with the model, for the plan that was just made again (`knowRows`). */
  planKnow(key: string, objects: string[]): void { if (shaped?.key === key) knowRows(shaped.plan, objects); },
  /** The planned parts with one of them lit up, the others faint: what a person points at in the list. */
  planLit: (key: string, objects: string[], lit: number | number[], lined: number[] = []): PlanShown => planShape(part(key), objects, PLAN_TINTS, lit, true, lined),
  /** The planned parts coloured on a part, or one of them changed by clicks: `base` with each change in turn. */
  async planShow(key: string, objects: string[], edit?: { index: number; ops: PlanOp[]; ray?: { from: Vec3; way: Vec3 }; grow?: number }, lined: number[] = []): Promise<PlanShown> {
    const mesh = part(key);
    if (!edit) return planShape(mesh, objects, PLAN_TINTS, undefined, false, lined);
    const known = await objectsOf(key), { tree } = known, ops = edit.ops.map((o) => ({ ...o }));
    const apply = (): Uint8Array => {
      const on = unpackChoice(mesh, objects[edit.index]!);
      for (const o of ops) inRegion(tree, regionOf(tree, o)).forEach((v, t) => { if (v) on[t] = o.add ? 1 : 0; });
      return on;
    };
    // Each step of the edit is laid on the choice once: a click adds one more to what was there.
    let on: Uint8Array | null = null;
    if (edit.ray) {
      const t = rayHit(mesh, edit.ray.from, edit.ray.way);
      if (t >= 0 && mesh.source[t] === -1) throw new Error('That is a face made by a cut. Click on the surface of the model itself.');
      if (t >= 0) {
        on = apply();
        const o = { triangle: t, step: regionsAt(tree, t).best, add: !on[t] };
        ops.push(o);
        inRegion(tree, regionOf(tree, o)).forEach((v, k) => { if (v) on![k] = o.add ? 1 : 0; });
      }
    }
    if (edit.grow && ops.length) {
      const o = ops.at(-1)!;
      o.step = Math.max(0, Math.min(regionsAt(tree, o.triangle).regions.length - 1, o.step + edit.grow));
      on = null;
    }
    on ??= apply();
    if (!on.includes(1)) throw new Error('Nothing would be left of this part. Undo the last click, or take the part out of the plan.');
    const list = objects.slice();
    list[edit.index] = packChoice(mesh, on);
    const last = ops.at(-1);
    return { ...planShape(mesh, list, PLAN_TINTS, edit.index), objects: list, ops, steps: last ? regionsAt(tree, last.triangle).regions.length : 0 };
  },
  /**
   * The quick preview: the parts of the plan as pieces, nothing cut (`quickPieces.ts`). `ids`: what each object is called, so that only the
   * pieces that differ from those given out before are made again; `fresh`: none was.
   */
  planPieces(key: string, objects: string[], ids: string[], fresh: boolean): { pieces: QuickData[]; ids: string[] } {
    const mesh = part(key), r = quickPieces(mesh, objects, ids, fresh || quickHeld?.mesh !== mesh ? null : quickHeld);
    quickHeld = r.held;
    const pieces = r.pieces.map(({ id, mesh: m, out, open }): QuickData => ({ ...dataOf(id, m), out, open }));
    return Comlink.transfer({ pieces, ids: r.ids }, pieces.flatMap(buffersOf));
  },
  planPiecesDone(): void { quickHeld = null; },
  /** The plan with one part to look at, the others faint. */
  planOnly: (key: string, objects: string[], only: number, lined: number[] = []): PlanShown => planShape(part(key), objects, PLAN_TINTS, only, false, lined),
  /** A correction to the plan (Go over the parts): the objects as they are then. `locked`: parts that stay exactly as they are. `suggested`: the connectors of those that changed. */
  async planFix(key: string, objects: string[], fix: PlanFix, locked: number[] = []): Promise<PlanFixed & { suggested: Record<number, PlanItemData['suggested']> }> {
    const mesh = part(key), paint = await paintOn(mesh), tree = fix.kind === 'click' || (fix.kind === 'brush' && fix.settle) ? (await objectsOf(key)).tree : null;
    const only = 'on' in fix && fix.on && quickHeld?.mesh === mesh ? skinOfPiece(quickHeld, fix.on) : undefined, r = planFix(mesh, objects, fix, paint, () => tree!, locked, only), was = r.at === undefined ? objects : [...objects.slice(0, r.at), '', ...objects.slice(r.at)];
    return { ...r, suggested: Object.fromEntries(r.objects.flatMap((o, i) => { if (!o || o === was[i]) return []; const on = unpackChoice(mesh, o); return [[i, smallOn(mesh, on) ? 'seat' as const : connectorFor(mesh, on)]]; })) };
  },
  /** Parts of the plan made one: `object` in the place `at` of the list. Or which of them do not touch the others, and the parts that lie between. */
  async planGroup(key: string, objects: string[], members: number[]): Promise<{ objects: string[]; at: number; mm2: number[]; suggested: PlanItemData['suggested']; apart: number[]; between: number[] }> {
    const mesh = part(key);
    try {
      const r = groupObjects(mesh, objects, members, splitterDefaults.planGroup), on = unpackChoice(mesh, r.objects[r.at]!);
      if (shaped?.key === key) knowRows(shaped.plan, r.objects);
      return { ...r, suggested: smallOn(mesh, on) ? 'seat' : connectorFor(mesh, on), apart: [], between: [] };
    } catch (e) {
      if (e instanceof Apart) return { objects, at: -1, mm2: [], suggested: 'peg', apart: e.apart, between: e.between };
      throw e;
    }
  },
  planUngroup: (key: string, objects: string[], at: number, order: number[], texts: string[]): string[] => ungroupObjects(part(key), objects, at, order, texts),
  /** One part of the plan along a line drawn across it on the screen (`eye` and the ways through its points): what comes in its place, the smaller first; for the body (-1) only that one. */
  planAcross(key: string, objects: string[], index: number, eye: Vec3, ways: Vec3[]): { object: string; suggested: PlanItemData['suggested'] }[] | null {
    const mesh = part(key), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], owner = ownersOf(objects.map((o) => (o ? maskOf(mesh, o) : null)), mesh.source.length);
    owner.forEach((o, t) => { if (o === index) for (let k = 0; k < 9; k++) { const v = mesh.positions[3 * mesh.indices[3 * t + Math.floor(k / 3)]! + (k % 3)]!, a = k % 3; lo[a] = Math.min(lo[a]!, v); hi[a] = Math.max(hi[a]!, v); } });
    if (!(hi[0]! >= lo[0]!) || ways.length < 2) return null;
    // The points of the line where the rays through it pass the middle of the part, as in dividing a part that is cut already (`divideAlong`).
    const unit = (w: readonly number[]): Vec3 => w.map((v) => v / (Math.hypot(...w) || 1)) as Vec3, along = unit(ways.map(unit).reduce((a, w) => a.map((v, k) => v + w[k]!) as Vec3, [0, 0, 0] as Vec3)), far = lo.reduce((s, v, k) => s + ((v + hi[k]!) / 2 - eye[k]!) * along[k]!, 0);
    const line = ways.map((w): Vec3 => { const u = unit(w), t = far / Math.max(1e-6, u.reduce((s, v, k) => s + v * along[k]!, 0)); return eye.map((v, k) => v + t * u[k]!) as Vec3; });
    return acrossObjects(mesh, objects, index, line, along, splitterDefaults.planGroup)?.map((object) => { const on = unpackChoice(mesh, object); return { object, suggested: smallOn(mesh, on) ? 'seat' : connectorFor(mesh, on) }; }) ?? null;
  },
  /** One part of the plan with every colour its own part, and what stays on. */
  planByColour(key: string, had: HadPart[], index: number): ByColour {
    if (shaped?.key !== key) throw new Error('Plan the parts again first.');
    return byColour(everyPlan(), had, index, splitterDefaults.planGroup);
  },
  /** Which part of the plan is seen there: -1 for the body, null for nothing or the face of a cut. */
  planHit(key: string, objects: string[], from: Vec3, way: Vec3): number | null {
    const mesh = part(key), t = rayHit(mesh, from, way);
    return t < 0 || mesh.source[t] === -1 ? null : objects.findIndex((o) => !!o && !!maskOf(mesh, o)[t]);
  },
  /** For AI assist (`assistJob.ts`): what each ray meets, and how much of the edges runs across plain skin. */
  assistSeen(key: string, objects: string[], rays: { from: Vec3; way: Vec3 }[]): ({ triangle: number; part: number } | null)[] { const mesh = part(key); return assistSeen(mesh, objects, rays); },
  async assistBody(key: string, objects: string[]): Promise<number[] | null> { const mesh = part(key), rgb = await (triangleColours ??= coloursByTriangle()); return rgb && assistBody(mesh, objects, await paintOn(mesh), (t) => { const s = Math.max(mesh.source[t]!, likeOf(mesh.source[t]!)); return s < 0 ? null : [rgb[3 * s]!, rgb[3 * s + 1]!, rgb[3 * s + 2]!]; }); },
  async assistSeams(key: string, objects: string[]): Promise<number[]> { const mesh = part(key); return assistSeams(mesh, objects, await paintOn(mesh), assistDefaults.seam); },
  /** Where each part of the plan is, and what may be wrong with it. */
  async planLook(key: string, objects: string[]): Promise<PlanLook> {
    const mesh = part(key), { bits, thinMm } = splitterDefaults.planFix;
    return planLook(mesh, objects, await paintOn(mesh), { ...bits, thinMm });
  },
  /** How much of each part of the plan would catch, so that a bad cut is told of before it is made. */
  planHard: (key: string, objects: string[]): Promise<(number | null)[]> => planHard(part(key), objects, splitterDefaults.hardParts, () => new Promise((go) => { setTimeout(go); })),
  /** How large each part of the plan is, by its skin. */
  planSizes: (key: string, parts: { object: string; on: boolean }[]): (Box | null)[] => skinBoxes(part(key), parts),
  /** Gets ready what the first click needs, some seconds on a large model. */
  async planReady(key: string): Promise<void> { await objectsOf(key); await paintOn(part(key)); },
  /** The dots on an edge of a part of the plan that is an area, the longest edge first, and how many edges it has. */
  planEdgeDots(key: string, object: string, edge: number): PlacedDots & { edges: number } {
    const lines = planEdges(part(key), object), line = lines[edge];
    if (!line) throw new Error('This part has no edge to move.');
    return { ...placeDots(seamSkinOf(key, false), line, splitterDefaults.placeDots, { ...SEAM_SIZES, ...splitterDefaults.seam }), edges: lines.length };
  },
  planChanged: (key: string, was: string[], now: string[]): number[] => planChanged(part(key), was, now),
  planMerge: (key: string, locked: string[], objects: string[]): ReturnType<typeof planMerge> => planMerge(part(key), locked, objects),
  /** Where a flat cut goes through a part: of the places it makes there, the one at `plane.point`, and how many there are. */
  async limbPlace(key: string, plane: Plane): Promise<{ at: Spot; of: number } | null> {
    const exact = (await cutterOf(key)).places(plane), spots = exact.map(spotOf);
    if (!spots.length) return null;
    const far = spots.map((q) => Math.hypot(...q.centre.map((v, k) => v - plane.point[k]!)));
    return { at: spots[far.indexOf(Math.min(...far))]!, of: spots.length };
  },
  /** The face of a planned cut, for the taper on it: `body`: the taper is on the body, else on the part that comes off. */
  planFace(key: string, cut: { plane: Plane; edge?: { loop: Vec3[] } }, body: boolean): FaceShown {
    const { normal, point } = cut.plane, line = lineOf(key, cut);
    if (!line) throw new Error('This cut has no face to show.');
    return faceShown(withMiddle(taperFace(line, point, body ? normal : normal.map((v) => -v) as Vec3)));
  },
  /** The faces where two parts meet, and one as an outline for a connector on the first of them (CX-57). `far`: how far apart they may lie. */
  async joinFace(on: string, into: string, far: number, given: { way?: Vec3; middle?: Vec3 }): Promise<{ faces: [TriMesh, TriMesh]; shown: FaceShown | null }> {
    const { faces, face } = joinFace(await ready(), part(on), part(into), far, given);
    return { faces, shown: face && faceShown(face) };
  },
  /** The connector on it as it will be, for the numbers of its sliders. `known`: numbers it was made with. */
  async joinShown(face: JoinFace, ask: JoinAsk, apartMm: number, known: JoinAsk | null): Promise<JoinShown> {
    return joinShow(await ready(), face, ask, splitterDefaults.pegs, apartMm, known);
  },
  /** About what a connector of this kind gets there by itself. */
  async joinStart(face: JoinFace, kind: JoinAsk['kind'] | 'dowel', gapMm: number): Promise<JoinAsk> {
    return joinStart(await ready(), face, kind, { ...splitterDefaults.pegs, gapMm });
  },
  /** Dots on the line of a planned cut, to change it by (CX-45b): along the edge it follows, or round the place its plane goes through. */
  planDots(key: string, cut: { plane?: Plane; edge?: { loop: Vec3[] } }): PlacedDots {
    const loop = lineOf(key, cut);
    if (!loop) throw new Error('This cut has no line to put dots on.');
    return placeDots(seamSkinOf(key, false), loop, splitterDefaults.placeDots, { ...SEAM_SIZES, ...splitterDefaults.seam });
  },
  /** Whether a part is all there is of what `object` chose: it came loose by a cut beside it, as arms do from between two sleeves. `last`: nothing else of the plan is on it, so most of its skin is enough. */
  isAll(object: string, key: string, last = false): boolean {
    const mesh = part(key), { chosen, all } = chosenSkin(mesh, unpackChoice(mesh, object));
    return chosen >= (last ? splitterDefaults.strayPiece.lastShare : splitterDefaults.manyColours.allShare) * all;
  },
  /** The joints this part comes apart at, the flattest first, by the things of the plan that are on it (`naturalJoints`); `members` and `on`: places in `objects`. What none of them has is the body. */
  joints(key: string, objects: readonly string[], whole: JointThings | null = null): { joints: NaturalJoint[]; on: number[]; things: JointThings } {
    const mesh = part(key), sizes = splitterDefaults.naturalJoints, body = objects.length, near = Int32Array.from(neighboursOf(mesh.indices, mesh.positions.length / 3)), of = Int32Array.from(mesh.source, (s) => (s === -1 ? -1 : body));
    for (let i = body - 1; i >= 0; i--) unpackChoice(mesh, objects[i]!).forEach((v, t) => { if (v && of[t]! >= 0) of[t] = i; });
    withoutCrumbs(mesh, near, of, sizes.crumbMm2);
    const mm2 = Array.from({ length: body + 1 }, () => 0);
    of.forEach((i, t) => { if (i >= 0) mm2[i]! += triangleArea(mesh.positions, mesh.indices, t); });
    const few = sizes.smallShare * mm2.reduce((a, v) => a + v, 0), things = whole ?? { small: mm2.flatMap((v, i) => (i < body && v > 0 && v < few ? [i] : [])), mm2 };
    // What an earlier cut left of a thing that is elsewhere, along its seam, is none of this part.
    const left = mm2.map((v, i) => !!whole && v < few && v < sizes.leftShare * whole.mm2[i]!);
    const each = byPlace(mesh, near, of, body + 1, sizes.placeMm2);
    return { joints: naturalJoints(mesh, near, each.of, each.thing.map((i) => left[i]! || things.small.includes(i)), sizes), on: mm2.flatMap((v, i) => (v > 0 && !left[i] ? [i] : [])), things };
  },
  /** Which of these parts has the most skin of what `object` chose: a small part in fine triangles can have more of them than a large one. */
  home(object: string, keys: string[]): string | null {
    let best: string | null = null, most = 0;
    for (const key of keys) {
      const mesh = part(key), { chosen: area } = chosenSkin(mesh, unpackChoice(mesh, object));
      if (area > most) [best, most] = [key, area];
    }
    return best;
  },
  /** Which of these parts has most of what `object` chose, or null when none has any of it. */
  locate(object: string, keys: string[]): string | null {
    let best: string | null = null, most = 0;
    for (const key of keys) {
      const n = unpackChoice(part(key), object).reduce((a, v) => a + v, 0);
      if (n > most) [best, most] = [key, n];
    }
    return best;
  },

  /** The cut that would help a part most, or null. */
  async suggest(key: string, plate: PlateBox): Promise<{ idea: SplitIdea | null; fits: boolean }> {
    const engine = await ready(), mesh = part(key);
    dropCutter(); // its memory is needed
    return suggestCut(engine, mesh, plate, { ...splitterDefaults.wayUp, ...splitterDefaults.autoSplit }, await (triangleColours ??= coloursByTriangle()));
  },
  /** The way each part is laid (`LAY`), beside the way it stands. `finished`: with its holes and rooms. `flat`: on a flat side first, by which rule, and `sides`: parts with a side down that was chosen by hand; missing: as asked before. `backs`: the way down of those made with a flat back. */
  ways(keys: string[], finished: boolean, flat = flatFirst, sides = downs, backs?: (Vec3 | null)[]): PartWay[] {
    flatFirst = flat;
    downs = sides;
    return keys.map((key, i) => {
      const down = downs[key], mesh = shapeOf(key, finished), way = wayUpOf(mesh, flat, backs?.[i]);
      if (!down) return way;
      const known = downOf.get(mesh) ?? new Map<string, PartWay>(), name = `${flat} ${down.join()}`, had = known.get(name);
      if (had) return had;
      const made: PartWay = { ...way, best: wayOf(mesh, down, LAY, 1, Uint8Array.from(mesh.source, (s) => Number(s === -1))), turned: layDown(mesh.positions, down) };
      downOf.set(mesh, known.set(name, made));
      return made;
    });
  },
  /** A dome tilted, with its own support, or why that is not worth it (CX-58). Takes seconds, beside this worker. `usual`: what points down else. Null when it was stopped. */
  async tilt(key: string, finished: boolean, usual: Vec3): Promise<Tilted | null> {
    const mesh = shapeOf(key, finished), r = await holding((h) => h.tilt(mesh, plainOf(key, mesh), usual));
    if (r?.mesh) keepHeld(mesh, { tilt: r.mesh });
    return r && r.data;
  },
  /** The same dome standing on its edge, held by a brace. As `tilt`. */
  async brace(key: string, finished: boolean, usual: Vec3): Promise<Tilted | null> {
    const mesh = shapeOf(key, finished), r = await holding((h) => h.brace(mesh, plainOf(key, mesh), usual));
    if (r?.mesh) keepHeld(mesh, { brace: r.mesh });
    return r && r.data;
  },
  /** Whether a part stands while it prints as it is laid, or `stays` as it stands, and what holds it when not (CX-51). One with a side chosen for it is not turned off that. As `tilt`. */
  async steady(key: string, finished: boolean, stays: boolean): Promise<Steady | null> {
    const mesh = shapeOf(key, finished), [way] = api.ways([key], finished), r = await holding((h) => h.steady(mesh, plainOf(key, mesh), stays ? way!.stands : way!.turned, !stays && !downs[key]));
    if (r?.mesh) keepHeld(mesh, { [stays ? 'stays' : 'turned']: r.mesh });
    return r && r.data;
  },
  /** A part as it was cut, and which of its faces are hidden, to look for a way up on which it stands (print/turnSafely.ts). */
  plainPart(key: string): TriMesh & { hidden: Uint8Array } {
    const { positions, indices, source } = part(key);
    return { positions: positions.slice(), indices: indices.slice(), hidden: Uint8Array.from(source, (s) => Number(s === -1)) };
  },
  /** The same for Position for me. `finished`: with its holes and pins, as a pin on a face keeps it from lying on that. */
  laidPart(key: string, finished: boolean): { positions: Float32Array; indices: Uint32Array; hidden: Uint8Array } {
    const { positions, indices, source } = shapeOf(key, finished);
    return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), hidden: Uint8Array.from(source, (s) => Number(s === -1)) };
  },
  /** Parts that are each other's mirror image, side by side, such as two eyes or two legs: they are to be laid alike. Not one above the other, as of these people see other sides. */
  twins(keys: string[], finished: boolean): [string, string][] {
    return pairsOf(keys.map((k) => shapeOf(k, finished))).map(([a, b]) => [keys[a]!, keys[b]!]);
  },
  /** How a part, or two that belong together, lie to look best, to be simple and to be strong. `dome`: what its brace or tilt costs. `tableMm`: the lowest place of the whole figure. As `tilt`. */
  async goals(list: { key: string; now: Steady | null; dome: GoalCost | null }[], finished: boolean, tableMm: number): Promise<Goals[] | null> {
    const meshes = list.map(({ key }) => shapeOf(key, finished)), ways = api.ways(list.map(({ key }) => key), finished), mirror = meshes.length > 1 ? mirrored(meshes[0]!, meshes[1]!) : null;
    const r = await holding((h) => h.goals(list.map(({ key, now, dome }, i) => ({ part: meshes[i]!, plain: plainOf(key, meshes[i]!), usual: { down: ways[i]!.best.down, lay: ways[i]!.turned }, now: now && { what: now.what, grams: now.grams, ...(now.down && { down: now.down }) }, dome })), mirror, tableMm));
    r?.forEach(({ meshes: made }, i) => keepHeld(meshes[i]!, made));
    return r && r.map(({ data }) => data);
  },
  /** The support of a part that leans for a purpose. 'none': it cannot be made after all; null: it was stopped. */
  async lean(key: string, finished: boolean, goal: Goal, laid: GoalLaid, tableMm: number): Promise<GoalLaid | 'none' | null> {
    const mesh = shapeOf(key, finished);
    let none = false;
    const r = await holding(async (h) => { const got = await h.lean(mesh, plainOf(key, mesh), laid, tableMm); none = !got; return got; });
    if (r) keepHeld(mesh, { [goal]: r.mesh });
    return r ? r.data : none ? 'none' : null;
  },
  /** Stops working out what holds the parts, and gives the memory back. */
  noHolding(): void { for (const h of [...holders]) h.end(); },
  /** Of parts with support of ours that somebody painted on: whether the painting still fits, and whether some of that support stands below red. */
  async heldPaints(list: { key: string; lay: Lay; support: TriMesh; paint: PartMarks }[], finished: boolean): Promise<{ fit: MarksFit; below: boolean }[]> {
    const e = await ready();
    return list.map(({ key, lay, support, paint }) => { const bare = bareOf(key, finished, support, lay), fit = fitOf(paint.of, bare.mesh); return { fit, below: fit !== 'other' && clearedOf(e, bare, paint.marks) !== bare.support }; });
  },
  /**
   * The parts with a filament each, and for `painted` also one for every triangle. `to`: the filament of each of the `colours` that `inks` gives for
   * `most`, counted from 1. Faces made by a cut get the part's own, and so does what is left of a colour that `inks` does not name any more.
   */
  async painted(list: ToSave[], finished: boolean, most: number, to: number[], colours: readonly string[], painted: boolean, hand: HandNow = {}, clean: ColourAsk | null = null): Promise<PaintedPart[]> {
    if (finished && !list.every(({ key }) => pegged?.parts.has(key))) throw new Error('The parts are not finished yet. Try again.');
    const by = await printsIn(most, to, colours, hand), shown = await partPaint.over(clean);
    const withLoose = list.some((l) => l.loose || l.onBare) ? await ready() : null, solid = file?.solid && placed ? placesNow(file.solid, file, placed) : [];
    let largest = { area: -1, filament: 1 };
    const out = list.map((one): PaintedPart => {
      const { name, brimMm, onBare } = one, bare = one.added && one.lay ? bareOf(one.key, finished, one.added, one.lay) : null;
      // Below red nothing of ours is left. What held the part there is gone, so the slicer may support it again.
      const cleared = withLoose && one.loose && bare && onBare ? clearedOf(withLoose, bare, onBare) : undefined, gone = cleared !== undefined && cleared !== bare?.support, plain = (): Saved => toSave({ ...one, held: undefined }, finished, shown);
      const loose = withLoose && one.loose && cleared !== null ? (gone ? looseOf(withLoose, plain(), cleared!) : looseOf(withLoose, plain(), one.loose, one.lay)) : null, made = loose ?? (gone ? plain() : toSave(one, finished, shown)), support = gone ? undefined : one.support, lost: PaintedPart['lost'] = gone ? (loose ? 'some' : 'all') : undefined, { mesh, positions } = made, hidden = Uint8Array.from(mesh.source, (s) => (s === -1 ? 1 : 0)), { filament, mm2, paint } = by(one.key, shapeOf(one.key, finished), mesh, painted, made.was);
      if (mm2 > largest.area) largest = { area: mm2, filament };
      paint?.forEach((f, t) => { if (f === filament) paint[t] = 0; });
      return { name, filament, ...(withLoose && one.loose && !loose && !gone && { stuck: true as const }), ...(paint?.some(Boolean) && { paint }), ...(support === false && { support }), ...(brimMm && { brimMm }), ...(loose && { beside: loose.beside }), ...(solid.length && { solid: placesLaid(solid, one.lay && (one.held && !loose && !gone ? layHeld(mesh, one.lay) : one.lay)) }), hidden, positions: positions.slice(), indices: mesh.indices.slice(),
        ...(bare && { bare: { positions: bare.mesh.positions.slice(), indices: bare.mesh.indices.slice(), hidden: Uint8Array.from(bare.mesh.source, (s) => (s === -1 ? 1 : 0)), beside: { positions: bare.support.positions.slice(), indices: bare.support.indices.slice() } } }),
        ...(bare && onBare && { onBare, painted: marksOnto(loose || gone ? bare.mesh : { ...bare.mesh, positions: laid(shapeOf(one.key, finished).positions, layHeld(heldOf.get(shapeOf(one.key, finished))![one.held!]!, one.lay!)) }, onBare, { positions, indices: mesh.indices }) }), ...(lost && { lost }) };
    });
    const pegs = finished && list.length > 1 ? printedOf(pegged!.joints.flatMap((j) => j.pegs)) : [];
    if (pegs.length) {
      const all = withSpares(pegs), m = pegsToPrint(await ready(), all, splitterDefaults.pegs);
      out.push({ name: pegsName(pegs), filament: largest.filament, hidden: new Uint8Array(m.indices.length / 3).fill(1), positions: m.positions, indices: m.indices });
    }
    return Comlink.transfer(out, out.flatMap((p) => [p.positions, p.indices, p.hidden, ...(p.paint ? [p.paint] : []), ...(p.beside ? [p.beside.positions, p.beside.indices] : [])].map((a) => a.buffer as ArrayBuffer)));
  },
  /**
   * The same for the view: the filament of each triangle of the skin, in the order it is shown in, and the one of the faces of cuts (`main`).
   * Exactly what `painted` puts into the file.
   */
  async paintLook(keys: string[], finished: boolean, most: number, to: number[], colours: readonly string[], painted: boolean, hand: HandNow, clean: ColourAsk | null = null): Promise<{ parts: PaintLook[]; pegs: number; lost: string[]; /** How wide each small detail is, mm. */ fine: number[]; /** Details whose colour found no place among `most`: they print in the nearest one. */ rare: number }> {
    const by = await printsIn(most, to, colours, hand), shown = await partPaint.over(clean);
    let largest = { area: -1, filament: 1 };
    const small: number[] = [], parts = keys.map((key): PaintLook => {
      const mesh = shapeOf(key, finished), { filament, mm2, paint, fine } = by(key, mesh, shown(key, mesh), painted, { mesh }), of = new Uint8Array(mesh.source.reduce((n, s) => n + (s === -1 ? 0 : 1), 0));
      if (mm2 > largest.area) largest = { area: mm2, filament };
      small.push(...fine);
      let i = 0;
      mesh.source.forEach((s, t) => { if (s !== -1) of[i++] = paint?.[t] || filament; });
      return { key, of, main: filament };
    });
    return Comlink.transfer({ parts, pegs: largest.filament, lost: keys.filter((k) => coated(k, hand)?.lost), fine: small, rare: palettes?.by.get(most)?.rare?.length ?? 0 }, parts.map((p) => p.of.buffer as ArrayBuffer));
  },
  /** What was put on by hand, on the part as it is now. Null when there is nothing. */
  handOn(key: string, from: HandNow[string]): HandPaint | null {
    const c = coated(key, { [key]: from });
    return c && packCoats<FilamentCoat>(c.of, c.coats);
  },
  /** A model just opened, in coats by the triangles of its file: `of` is the place of each in `hexes` and `coats`. Null when these are not its colours. */
  async coatFile(of: Uint16Array, hexes: string[], coats: (Omit<FilamentCoat, 'on'> | null)[]): Promise<HandPaint | null> {
    const rgb = await (triangleColours ??= coloursByTriangle()), mesh = part('0'), want = hexes.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
    if (rgb?.length !== 3 * of.length || !of.every((f, t) => want[f]!.every((v, k) => Math.abs(v - rgb[3 * t + k]!) < 3))) return null;
    const list = coats.filter((c) => c !== null), at = coats.map((c) => (c ? list.indexOf(c) + 1 : 0));
    return packCoats<FilamentCoat>(Uint8Array.from(mesh.source, (s) => (s < 0 ? 0 : at[of[s]!]!)), list);
  },
  /** The same on the parts `keys` that were made of the parts `from`, one for each. */
  handOnto(keys: string[], from: string[], hand: HandNow): HandPaint[] {
    return coatsOnto(keys.map(part), from.map((k) => ({ mesh: part(k), coated: coated(k, hand) })));
  },
  /** The skin that a click or a stroke would paint. Null when it does not meet the part. */
  async paintFind(key: string, ask: PaintAsk, hand: HandNow): Promise<HealFound['shape'] | null> {
    const mesh = part(key), on = await skinFound(key, ask, hand);
    return on && choiceShape(mesh, neighboursOf(mesh.indices, mesh.positions.length / 3), on);
  },
  /** Paints it with a filament, or with null takes off what was put there. What the part has by hand then; `same` when nothing changes, `missed` when it does not meet the part. */
  async paintPut(key: string, ask: PaintAsk, spool: Omit<FilamentCoat, 'on'> | null, hand: HandNow): Promise<HandPaint | 'same' | 'missed'> {
    const on = await skinFound(key, ask, hand);
    return on?.some(Boolean) ? putOn(part(key), coated(key, hand), on, spool) ?? 'same' : 'missed';
  },
  /** Every area between grooves in a filament of its own (`groovePaint.ts`). Null when the part has no such areas. */
  grooveColours: (key: string, ask: GrooveAsk): GroovePaint | null => groovePaint(part(key), ask),
  /** One STL for one part, else a ZIP with an STL for each, and one with all pegs. In millimetres, at the size shown. */
  async save(list: ToSave[], title: string, finished: boolean, /** What to cut of filament, joint by joint. */ toCut: string | null = null): Promise<{ name: string; bytes: Uint8Array }> {
    if (finished && !list.every(({ key }) => pegged?.parts.has(key))) throw new Error('The parts are not finished yet. Try again.');
    const pegs = finished && list.length > 1 ? printedOf(pegged!.joints.flatMap((j) => j.pegs)) : [];
    const used = new Set<string>(), freeName = (base: string): string => {
      let free = `${base}.stl`;
      for (let i = 2; used.has(free.toLowerCase()); i++) free = `${base} ${i}.stl`;
      used.add(free.toLowerCase());
      return free;
    };
    const files = list.map((one) => {
      const { mesh, positions } = toSave(one, finished);
      return { name: freeName(safeFileName(one.support === false ? `${one.name} (own support)` : one.name, '')), bytes: writeBinaryStl([{ ...mesh, positions }]) };
    });
    if (pegs.length) files.push({ name: freeName(pegsName(pegs)), bytes: writeBinaryStl([pegsToPrint(await ready(), withSpares(pegs), splitterDefaults.pegs)]) });
    if (toCut && files.length > 1) files.push({ name: 'Filament to cut.txt', bytes: new TextEncoder().encode(toCut) });
    const out = files.length === 1 ? files[0]! : { name: safeFileName(`${title} parts`, '.zip'), bytes: zipSync(Object.fromEntries(files.map((f) => [f.name, f.bytes])), { level: 1 }) };
    return Comlink.transfer(out, [out.bytes.buffer as ArrayBuffer]);
  },
};

export type ModelWorkerApi = typeof api;
/** What was worked out before comes from what is kept in this browser (W-12). */
Comlink.expose(resting(keptResults(api, {
  parts, dataOf, buffersOf, checked, fixed, brushed: { was: (mesh) => brushed.get(mesh)?.was, set: setBrushed }, planned, held: heldOf, ways: waysOf,
  finished: () => pegged,
  finish: (f) => { pegged = f; },
  touched: async (mesh, from, marks, sizes, protect) => { const paint = await paintToTouch(sizes); if (paint) wasTouched(mesh, from, paint, marks, sizes, keptDesk.of(from, protect)); },
  setHealth: (mesh, h) => { checked.set(mesh, h); found = new Map(h.issues.map((i) => [i.kind, i.at])); },
  coloursRead: async () => !missing && (!look || !triangleColours || !!(await triangleColours)),
}, codeVersion), () => {
  if (!loaded || engineBytes(loaded) <= splitterDefaults.memory.restBytes) return;
  dropCutter();
  engine = loaded = null;
}));

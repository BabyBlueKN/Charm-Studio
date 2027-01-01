/**
 * Pegs for parts that were cut apart: a hole in both parts, and a loose peg that fills it. Found from the finished parts alone, whatever
 * cuts made them, so pegs can be switched on and off at any time without touching the cuts.
 */
import type { Manifold } from 'manifold-3d';
import { cosOf, highestLeaning, footOf, furthestOut, leaned, pinsIn, pinSolids, plugSolids, taperIn, taperShow, withSections, type NoTaper, type Pin, type PinSizes, type Taper, type TaperShape, type TaperSizes } from './builtIn';
import { turned } from './bendPose';
import { checkMesh } from './check';
import { growth, howHeld, sizeAlong, type Held, type HoldSizes, type PartSize } from './howHeld';
import { concat, prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { acrossOf, axisOf, placeFrom, roundOf, seenBefore, sideOf, SKIN_MM, type Tilt } from './jointFace';
import type { Pocket } from './magnets';
import { jointRooms, type Flat, type JointRoom } from './pegSpot';
import { drillAt, halfPin, nextDrill, type RoundPinSizes } from './roundPin';
import { snugPlace, type SnugPlace, type SnugSizes } from './snugPeg';
import { holesBetween, wallRound, type Beneath } from './tiltRoom';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface PegSizes {
  widthsMm: readonly number[];
  deep: readonly number[];
  gapMm: number;
  endGapMm: number;
  wallMm: number;
  /** Between two holes in one part, where a connector leans (layout 16). Missing: `wallMm`. */
  betweenMm?: number;
  mouthMm: number;
  edge: number;
  /**
   * A flat joint, where one plane cut two parts apart, gets one large peg in the middle of its face instead (owner, 2026-12-21, as the
   * KitCut add-on for Blender does): the widest square from `mostMm` down to `leastMm` in steps of `stepMm` that leaves the wall, as
   * near the middle of the face as it fits. It goes `deep` times its width into each part, the deepest that fits first, at most
   * `mostDeepMm`. Its ends, and the ends of its holes, are slanted at 45 degrees over `roof` times its width (0.5: to a point), as
   * far as `straightMm` of it stays straight in each part: a part that stands on its cut face to print has the hole open to the
   * plate, and its roof is then built without support. `flat`: a face counts as flat
   * when its pieces face the same way to within this (1: exactly). Missing: small pegs everywhere, as before.
   */
  big?: { mostMm: number; leastMm: number; stepMm: number; deep: readonly number[]; mostDeepMm: number; roof: number; straightMm: number; flat: number };
  /** Two parts that other pegs hold together already still get a peg of their own when they meet in at least this, mm² (a head on a body). Missing: never. */
  heldMm2?: number;
  /**
   * From layout 5 on (owner, 2026-12-23: "It should be a simple peg"): a plain square peg, straight to its ends, no wider than `share` of the
   * narrow way across the joint and never than `mostMm`, and `deep` times its width into each part, at most `mostDeepMm`. In place of
   * the numbers of `big`, whose pegs came to a point at both ends and filled most of a joint. A width chosen by hand is not held to it.
   */
  plain?: { share: number; mostMm: number; deep: readonly number[]; mostDeepMm: number };
  /**
   * The plain peg made onto one of the two parts (layout 5), see `Post`. It starts `rootMm` inside its own part. A face that looks up by at least
   * `up` (the cosine) on the plate takes it first, one that looks down by more than `down` never. On a face that looks to the side it is turned
   * onto an edge, so that its undersides slope, where one down to `turned` times as wide fits so. `small`: where there is no room for it with a wall round it in both parts.
   */
  post?: { rootMm: number; up: number; down: number; turned: number; small: { widthsMm: readonly number[]; longMm: readonly number[]; shortMm: readonly number[]; wallMm: number; /** Layout 8, see `snugPeg.ts`. */ snug?: SnugSizes } };
  /**
   * When a peg may be part of a part by itself, and the loose ones otherwise (layout 13). Built in: only on the largest part, at least `leastMm` thick, and no
   * more than `uprightDeg` from straight up as that part lies on a flat face. Loose: the first of `sizes` (width and whole length, mm) that fits with
   * `wallMm` round its hole, at least `leastDeepMm` into each part, in the middle of the joint. `skinMm`: so near to the faces of a cut its hole is not looked at, they need not be flat.
   */
  /**
   * `fit`: the room round a loose peg in its holes, on each side, in place of the usual gap `instead`; a gap chosen by hand comes before it. `smallerMm`: so
   * much smaller than drawn a peg comes out of the printer, on each side: it is made larger by it, its holes stay.
   */
  loose?: { fit?: { roomMm: number; smallerMm: number; instead: number }; leastMm: number; uprightDeg: number; sizes: readonly (readonly [number, number])[]; leastDeepMm: number; wallMm: number; skinMm: number; /** Two parts that share no more than this on their way apart still come apart, mm³: a rim that gives. */ clearMm3: number; /** Pieces of a joint smaller than this get no peg of their own. */ leastFaceMm2: number; /** Where none of `sizes` fits: a cut piece of filament so thick in two round holes, the deepest that fits first; it is shorter than both together. Two of them so far apart where one alone would let the part turn. */ filament: { widthMm: number; holeMm: number; deepMm: readonly number[]; shorterMm: number; leastApartMm: number; mostApartMm: number }; /** Round pins in holes of drill sizes, only where they are asked for. */ round?: RoundPinSizes };
  /** What counts as a small part (layout 12). Missing: none does. */
  glued?: HoldSizes;
  /** Connectors that are part of one of the two parts (layout 5). */
  pin?: PinSizes;
  taper?: TaperSizes;
}
export interface Peg {
  /** On the cut face, in the middle of the peg. */
  at: Vec3;
  /** Along the peg, from the first part into the second. */
  way: Vec3;
  /** Along one of its flat sides. */
  side: Vec3;
  widthMm: number;
  lengthMm: number;
  /** Its ends are slanted over this length, and so are the ends of its holes, mm. Missing: a tenth of its width, and holes with flat ends. */
  roofMm?: number;
  /** A plain peg, whose holes go on to a point past its ends at 45 degrees: their roof then prints without support. */
  pointed?: true;
  /** Missing: square. */
  shape?: PegShape;
  /**
   * The two parts lie this far apart where the peg crosses from one into the other, mm: the floor of a recess under the piece that
   * sits in it. `at` is then half way between them, and `lengthMm` is longer by it, so the peg goes as deep into each part, from
   * that part's own face, as one between parts that touch: (lengthMm - apartMm) / 2. Missing: they touch.
   */
  apartMm?: number;
  /** How far the two parts lie apart along the peg there, where the face also rises under it (layout 13). */
  openMm?: number;
  /** The room round it in its holes on each side, where that is its own (`PegSizes.loose.fit`). */
  roomMm?: number;
  /** It is printed this much larger than drawn on each side, as it comes out smaller. */
  growMm?: number;
  /** One of the few sizes of loose pegs (layout 13): printed with one spare of each. */
  sized?: true;
  /** A piece of filament to cut to this length, not printed: how wide its holes are. */
  filament?: { holeMm: number };
  /** A round pin in a hole that a drill bit of `widthMm` cleans: `widthMm` is that of the hole, the pin is two halves. `nextMm`: the bit after it; `endMm`: the hole is longer at each end. */
  drill?: { nextMm: number; endMm: number };
  /** With `drill`: the smaller part turns on it. It is glued into that one only, and its hole is not made wider later: `nextMm` is its own width. */
  pivot?: true;
}
/**
 * The shape of a peg across (owner, 2026-12-21: chosen by hand, as in the KitCut add-on). `widthMm` is the width across its flat sides
 * (square, hexagon) or its diameter (round, D). Square and round are the usual ones; a hexagon holds well and lies on a flat side;
 * the D is round with a quarter of its width cut flat, so it cannot turn in its hole and lies on that flat side to print: the
 * round side then leans at no more than 30 degrees from upright, so it needs no support (a cross would have arms that stick out
 * sideways when it lies, and those would need support). A round peg gets a small flat too where it lies on the plate, at 0.7 of
 * its radius, so its lowest side leans at 45 degrees; it is smaller there than its hole, and still turns in it.
 * 'half' (2026-12-29): the upper half of a round one. It lies on its flat side, nothing on it leans out, and it cannot turn.
 */
export type PegShape = 'square' | 'round' | 'hex' | 'd' | 'half';
/** All that a kept split may have. */
export const PEG_SHAPES: readonly PegShape[] = ['square', 'round', 'hex', 'd', 'half'];
/** Those to choose from (owner, 2026-12-28: "all pegs type should be either half round or square"). */
export const NEW_PEG_SHAPES = ['square', 'half'] as const satisfies readonly PegShape[];
/**
 * What the user chose for one joint, by hand. `mode`: 'off' for no peg here, 'on' for a peg also where none is needed (the parts are held
 * by others already, or one sits in a tapered seat). `widthMm` and `depthMm` (into each part) are kept when they fit; else the largest that
 * fits, and the joint says what could not be had. 'pin': round pins that are part of part `on`, with holes in the other; 'taper': the outline
 * of the cut, narrower and leaning in, on part `on` (missing: the larger part, so that the smaller one lies flat on its cut face), with the numbers in `taper`.
 * 'filament' (from layout 13): only cut pieces of filament in holes of both parts, however small they are; it takes none of the numbers.
 * 'dowel' (from layout 14): round pins of their own in holes of drill sizes, two where there is room.
 *
 * From layout 6 on (owner, 2026-12-23: "adjustments using sliders"): `gapMm`: the room round a peg or pins of this joint; `turnDeg`: a square peg turned
 * round its own axis, 0 for level; `count`: one pin or two, or one to three loose pegs; `betweenMm`: from the middle of the one pin to that of the other; `at`: the middle of the
 * connector, to the right of the middle of the joint and up (`acrossOf`), mm. What does not fit is taken back as far as needed, sizes first.
 */
export interface PegOverride {
  /** Loose connectors before a later cut divided this face. */
  shared?: readonly Peg[];
  mode?: 'off' | 'on' | 'pin' | 'taper' | 'filament' | 'dowel'; /** A peg of its own, or part of one of the two (layout 13); missing: whichever prints better. */ loose?: boolean; shape?: PegShape; widthMm?: number; depthMm?: number; on?: number; taper?: Partial<TaperShape>; gapMm?: number; turnDeg?: number; count?: 1 | 2 | 3; /** With 'dowel': one pin that the part turns on, for an arm. */ pivot?: boolean; betweenMm?: number; at?: readonly [number, number]; /** Leaning, all connectors of the joint alike (`Tilt`). */ tiltDeg?: number; towardDeg?: number }
/** `shape`: for every peg not chosen by hand. `joints`: the choices by hand, by the two parts of a joint. */
/**
 * How pegs are laid out, by number, kept with a model so that its pegs are made again the same. 2 (2026-12-21): one large peg on a flat
 * face (`PegSizes.big`), a joint in a ring pegged where the parts meet in a large face (`heldMm2`), and a part that slides off all its
 * pegs one way counts as coming apart. 3 (2026-12-22, CX-41): where two parts lie apart in a flat
 * floor (cut along a loop), pegs stand square to it (`FLOORED`), seen from the smaller of the two, whatever their order. 4 (2026-12-22):
 * a part on its own plug or in its own seat is held by it, so it gets no loose peg to a third part that is joined to the same one: that
 * peg would go in another way than the plug, and lock both. 5 (2026-12-23, CX-57): plain pegs (`PegSizes.plain`) that are part of one of the two parts (`Post`), round pins and tapers. 6 (2026-12-23, CX-57):
 * the numbers of the sliders (`PegOverride`), and a width chosen by hand also where only a small peg has room; what nothing was chosen for is as in 5. 7 (2026-12-23): skin that was repainted,
 * simplified or repaired is skin, and not the face of a cut (`seenBefore`), for pegs and for magnets. 8 (2026-12-24):
 * on a small flat face the largest square peg measured as the square it is (`snugPeg.ts`), and round pins make way for the peg of a joint beside them. 11 (2026-12-27; 9 and 10 are taken by work that is not in yet):
 * a seat holds its part on what it was cut out of, not everything that lies against that part (`PegOptions.seats`), so a sleeve with a peg of its own no longer
 * leaves the arm in it without one. 12 (2026-12-27): a small part takes no peg or pin unless one is chosen by hand, and each joint says how its
 * connector prints (`Prints`). 13 (2026-12-27,
 * owner: "small integrated connectors tend to get messed up"): by itself a peg is part of a part only where it stands upright on one that lies flat, and
 * is thick enough (`PegSizes.loose`), and only on the largest part, else a loose one of a few sizes in the middle of the joint, or a piece of filament where it is thin; and the cut says where one fits (`PegPlace`). 14 (2026-12-29): round
 * pins of their own in drilled holes (`dowel`), and pockets for magnets that keep clear of them. 15 (2026-12-29): the walls of a taper all lean in alike,
 * those of an opening too, so that it always comes out again, and its gap is square to them (`leanIn.ts`). 16 (2026-12-29): one that leans keeps its wall to
 * the skin and to every other hole, measured on the hole as it leans (`tiltRoom.ts`). 17 keeps the full wall around loose peg openings, tapers and shared magnet pockets. 1: none of these, the pegs of before.
 */
export const PEG_LAYOUT = 17;
/** The layout from which a joint goes by the real size of its smaller part. */
const SIZED_FROM = 12;
/** Which way to look for the skin round a point: along no edge of anything. */
const LOOK: Vec3 = [0.2672, 0.5345, 0.8018];
/** The layout from which a peg is loose unless it prints well as part of a part. */
const LOOSE_FROM = 13;
/** The layout with round pins in holes of drill sizes. */
const DRILLED_FROM = 14;
/** Whether made skin counts as skin with this layout; see `PEG_LAYOUT`. */
export const madeIsSkin = (layout: number | undefined): boolean => (layout ?? PEG_LAYOUT) >= 7;
/**
 * `layout`: as `PEG_LAYOUT`, the newest when missing. `held`: pairs of parts that something else than a peg holds, as magnets do. A small
 * joint beside them needs no peg for that, as if they were pegged; they lock nothing. `kind`: what joints not chosen by hand get, where they
 * need something: missing is a peg.
 */
export interface PegOptions { /** The way the second part went off the first in the cut that parted them (layout 13): connectors between them go that way, so all go together again in the order of the cuts, backwards. */ apart?: (a: number, b: number) => Vec3 | undefined; /** All that hung on each of the two in the cut that parted them, itself too: a connector that does not go the way of the cut is tried with these. */ sides?: (a: number, b: number) => readonly [readonly number[], readonly number[]]; /** Where the cuts found room for a peg. */ places?: readonly PegPlace[]; /** Whether a part lies on a flat face as it is printed; missing: not known. */ flat?: (part: number) => boolean; /** The way down of a part as it is printed; missing: not known, and the larger part gets a peg. */ down?: (part: number) => Vec3; kind?: 'peg' | 'pin' | 'taper' | 'filament' | 'dowel'; shape?: PegShape; joints?: (a: number, b: number) => PegOverride | undefined; layout?: number; held?: readonly (readonly [number, number])[]; /** Joints with a flat face to print on: nothing is built on it. They get loose pegs, and only when a connector was asked for, here or for all (`kind`). Where it is known, the way one of the two comes off, either way round: the pegs go along it where they cannot stand square to the face. */ loose?: (a: number, b: number) => boolean | Vec3; /** Of those, the way it comes off where that one catches: pegs go along this one when the joint opens along it everywhere and they find room, else as without it. */ aside?: (a: number, b: number) => Vec3 | undefined; /** Which of those were cut from cleanup 26 on: their pegs go the way the part comes off, also where the face leans far from it, and what sits in a seat goes with the part it sits in. */ pulled?: (a: number, b: number) => boolean; /** Connectors that stay as they are, of parts that are locked (`keptJoints.ts`). */ kept?: readonly PegJoint[]; /** Parts that take no connector but those. */ closed?: readonly number[]; /** Pockets for magnets, which are in the parts already. */ pockets?: readonly Pick<Pocket, 'part' | 'at' | 'way' | 'diameterMm' | 'depthMm'>[]; /** The joints that a seat holds (layout 11); missing: all those of the parts in `seated`. */ seats?: readonly (readonly [number, number])[]; /** Joints from before newer cuts were made beside them (`is`): laid out as they were, by the layout they had, or with nothing where the parts had no pegs. */ older?: { older?: PegOptions['older']; layout?: number; is(a: number, b: number): boolean }; /** Only what the joints get is asked for: the parts come back without holes. */ dry?: true }
/**
 * Why two parts get no peg: no room inside the walls, one lies around the other, other pegs hold them already, they could not be put
 * together any more, one sits in a tapered seat (an eye or a mouth, which needs no peg: owner, 2026-12-21), or one is locked and had none here.
 * 'sharp': a taper whose walls lean in so much that they meet too soon. 'caught': one that would catch on the other part on its way out.
 * 'plain': a flat face, where nothing was asked for (`PegOptions.loose`).
 */
export type NoPeg = 'no-room' | 'around' | 'held' | 'lock' | 'seated' | 'off' | 'small' | 'plain' | 'locked' | NoTaper;
/**
 * What a connector does to the printing of the two parts (layout 12), as each lies on the plate: `flat`: none, and the small part lies on its flat
 * cut face; `up`: it points up, or to the side by so little that it needs nothing under it; `side`: it sticks out to the side; `loose`: a peg of its
 * own, as it would be under either part; `lifts`: it is on the side that its part lies on, which then stands on it and needs support.
 */
export type Prints = 'flat' | 'up' | 'side' | 'loose' | 'lifts';
/** `smaller`: the width or depth asked for by hand that did not fit, so the pegs are smaller. */
export interface PegJoint { parts: [number, number]; centre: Vec3; areaMm2: number; pegs: Peg[]; /** Built in, in place of loose pegs. */ posts?: Post[]; pins?: Pin[]; taper?: Taper; why: NoPeg | null; /** Held by one round piece on a level face, and nothing else keeps the part from turning. */ turns?: true; blockedBy?: number; prints?: Prints; /** Filament was chosen, and a printed peg has room too. */ roomy?: true; /** The smaller part of the two, as it comes off, and what that asks for (layout 12). */ size?: PartSize & Held & { part: number }; /** The room round its connector, where that was chosen for this joint. */ gapMm?: number; smaller?: Smaller; /** Where its connector is, as `PegOverride` has it. Missing where there are several pegs, or none. */ place?: { at: [number, number]; turnDeg?: number; betweenMm?: number }; /** How its connectors lean, and the way out of the first part square to the face; the parts go together along `axisOf` of the two. */ tilt?: Tilt; square?: Vec3 }
/** What was asked for by hand and could not be had. */
export interface Smaller { widthMm?: number; depthMm?: number; coverShare?: number; count?: 2 | 3; betweenMm?: number; at?: [number, number]; turnDeg?: number; tiltDeg?: number }

/**
 * A square peg that is part of part `on`, with its hole in `into` (owner, 2026-12-23: "there could easily be a peg from the tail's end and a
 * recessed on the fire instead of printing a separate piece of connector"). `at`: on the face of its own part; `way`: out of it;
 * `lengthMm`: how far it goes into the other part. `Peg`, loose, is what is left where neither part can carry one.
 */
export interface Post { on: number; into: number; at: Vec3; way: Vec3; side: Vec3; widthMm: number; lengthMm: number; apartMm: number; /** Its hole goes on to a point, as that of a `Peg`. */ pointed?: true; tilt?: Tilt }

/**
 * Where a cut found room for a square peg between a part and what it was cut off (layout 13). `at`: in the middle of the peg on the face, which rises by
 * `riseMm` across it; `way`: out of the rest into the part, the way that comes off. `asked`: a peg was chosen by hand, so a small part gets it too.
 */
export interface PegPlace { at: Vec3; way: Vec3; side: Vec3; widthMm: number; deepMm: number; riseMm: number; asked?: true }

/** Faces of two parts this close together were one face of the cut. */
const TOUCH_MM = 0.01;
/** Pegs (layout 2) look this much further than the widest room a cut leaves between two parts, the gap or the end gap. */
const ACROSS_MM = 0.05;
/**
 * How far a point on a cut face of one part is from the cut faces of another, when the two meet there: they touch (0), or the other
 * lies across from it, out along `normal`, nearer than `touchMm` (a recess that is deeper and wider than what goes into it). -1:
 * they do not meet. A face that only ends near the other part, beside it and not across from it, does not meet it.
 */
function across(other: TriTree, at: Vec3, normal: Vec3, touchMm: number): number {
  const d = other.nearest(at[0], at[1], at[2], touchMm);
  if (d < TOUCH_MM) return 0;
  if (!(d < touchMm)) return -1;
  const q = along(at, normal, d);
  return other.nearest(q[0], q[1], q[2], d) < 0.5 * d ? d : -1;
}
/** As flat as this counts as one plane, for a peg in a small face (layout 8). */
const SNUG_FLAT = 0.995;
/** A face that rises by less than this across a peg is level, and lets a part turn on it, mm. */
const LEVEL_MM = 0.3;
/** So much of a hole at least lies where its whole wall was looked at, mm. */
const LEAST_IN_MM = 1;
/** The room in a joint may be wider by this round a hole than at the hole: less than one printed layer. More is a step, and no wall. */
const UNEVEN_MM = 0.15;
/** Two pieces of filament that do not fit as far apart as they could are tried so much nearer to each other. */
const NEARER_PAIR_MM = 0.5;
/** Two ways are the same when they lean apart by no more than this, the cosine. */
const ALIKE = 0.999;
/** So far two parts are moved apart to see whether they run into each other, mm. Close together at first, where they still lie in each other. */
const SWEEP_MM = [0.5, 1, 2, 3, 5, 8, 12, 18, 26, 40, 60];
/** Wide enough apart, in widths, for a second peg to be worth it. */
const APART = 2.5;
/** Parts that touch in less than this only meet along an edge. */
const LEAST_MM2 = 3;
/** Two parts come apart one way when next to nothing of their common face stands against it: its share, and how steeply; `leaning`: when their connector leans; `cut`: its share along the way that the cut between them took the one off the other. */
export const AGAINST = { share: 0.02, cut: 0.12, steep: -0.1, leaning: -0.01 };
/** Walls beside a connector that leans, where a whole one was not there without the lean, mm: the last is two printed lines. */
const LEAN_WALLS_MM = [1, 0.84];
/** The same from layout 16 on, in finer steps, as it is measured exactly. */
const LESS_WALL_MM = [1.18, 1.1, 1, 0.9, 0.84, 0.7, 0.55, 0.4, 0.2];
/** Less than this of a wall outside of its part is no more than how numbers are kept, mm3. */
const OUT_MM3 = 0.003;
/** Pins further than this from a peg are not in its way, mm. */
const NEAR_PINS_MM = 25;
/** What a bit may still meet in front of its hole, mm³: the edge of the hole itself. */
const BIT_MM3 = 0.5;
/** So much of a part is kept round a tool, for the next tools there. */
const ROUND_MM = 6;
/** How often another place is tried when the exact check refuses one. */
const TRIES = 6;
/** Several loose pegs that do not fit where they are furthest apart are tried this much further from the edge each time, mm. */
const INWARD_MM = 0.75;
/** A face that lies across from another part with room between, and looks along the joint by less than this, is a wall the piece only passes. */
const BESIDE = 0.3;
/**
 * A piece with upright walls in a hole that is wider than it, of at least this share of the face they meet in, is an inlay in its
 * seat (an eye, a mouth: `cutInlay`), and takes no peg (owner, 2026-12-21). A limb or a shell cut along a loop has a slanted wall.
 */
const WALLED = 0.2;

/**
 * A piece cut along a loop has a flat floor that lies apart from the other part, and slanted walls round it. The walls lean the way the
 * whole face looks to one side where they are not the same all round: behind a slanted edge (one figure's left arm 14 degrees, its legs 10),
 * or open where a root leaves the plug beside it. So pegs stand square to the flat floor: the way the piece comes off. A floor is what
 * looks the way of the whole face to within `flat`, and it is at least `floor` of the face. Joints of less than `leastMm2`, where three
 * parts meet in a corner, are as they were, and so are those without such a floor.
 */
const FLOORED = { flat: 0.95, exact: 0.9999, floor: 0.1, leastMm2: 40 };

interface Spot { at: Vec3; normal: Vec3; area: number; /** How much of it lies across from the other part with room between. */ far?: number }
interface Face { spots: Spot[]; area: number; way: Vec3; /** The way its flat floor looks, where it lies apart from the other part; null without one of some size. */ floor: Vec3 | null; centre: Vec3; /** 1 when all of it faces one way. */ flat: number; /** Upright walls of a recess beside it, with room between, that are no part of it, mm². */ walls: number }

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const back = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]];
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

interface Contact { parts: [number, number]; faces: Face[]; area: number; /** The way the cut between them took the second off the first (`PegOptions.apart`). */ out?: Vec3 }
interface Placed { contact: Contact; way: Vec3; pegs: Peg[] }

/** Where parts were one before they were cut, the largest first. */
/** `touchMm`: how near the cut faces of two parts must be to count as meeting there. */
/** Whether the parts of a joint, as seen from one of them, lie apart in a flat floor (see `FLOORED`). */
const floored = ({ faces, area }: Pick<Contact, 'faces' | 'area'>): boolean => area >= FLOORED.leastMm2 && !!faces[0]?.floor;
/** `small`: a joint with a flat floor is seen from the smaller of its two parts, so that it comes out the same in whatever order they are given. */
function contactsOf(parts: readonly Local[], touchMm = TOUCH_MM, small = false): { contacts: Contact[]; tree: (i: number) => TriTree } {
  const cut = parts.map((p) => only(p, (t) => p.source[t] === -1)), trees: (TriTree | undefined)[] = [], box = parts.map((p, i) => boxOf(p, cut[i]!));
  const tree = (i: number): TriTree => (trees[i] ??= new TriTree(parts[i]!.positions, cut[i]!));
  const contacts: Contact[] = [];
  const size = small ? parts.map(volumeOf) : null;
  const seen = (a: number, b: number): Contact => {
    const faces = facesOf(parts[a]!, cut[a]!, tree(b), box[b]!, touchMm);
    return { parts: [a, b], faces, area: faces.reduce((s, f) => s + f.area, 0) };
  };
  for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
    if (!cut[a]!.length || !cut[b]!.length || [0, 1, 2].some((k) => box[a]![k]! > box[b]![k + 3]! + touchMm || box[b]![k]! > box[a]![k + 3]! + touchMm)) continue;
    const other = size && size[b]! < size[a]! ? seen(b, a) : null, contact = other && floored(other) ? other : seen(a, b);
    if (contact.area >= LEAST_MM2) contacts.push(contact);
  }
  contacts.sort((a, b) => b.area - a.area);
  return { contacts, tree };
}
/**
 * Which parts were joined, and the middle of their largest common face. `touchMm`: parts whose cut faces lie this near count as joined,
 * so that one in a seat or on a plug cut with room all round (up to the end gap) is joined to what it sits in.
 */
export const joinsOf = (parts: readonly Local[], touchMm = TOUCH_MM): { parts: [number, number]; centre: Vec3 }[] => contactsOf(parts, touchMm).contacts.map((c) => ({ parts: c.parts, centre: c.faces[0]!.centre }));

/**
 * Places the pegs and makes their holes, the largest joint first. Every peg is checked against the exact parts and the holes already there
 * before it counts, so what comes later knows what is taken.
 */
const holdsBy = (j: PegJoint): boolean => !!(j.pegs.length || j.posts || j.pins || j.taper);
export function pegParts(engine: Engine, asGiven: readonly Local[], given: PegSizes, seated: readonly number[] = [], options: PegOptions = {}): { parts: Local[]; joints: PegJoint[] } {
  // The joints from before come first, by themselves, with what was cut apart since still held together; the new ones find their place beside them.
  const { older: beside, ...others } = options, all = asGiven.map((_, i) => i);
  const were = beside?.layout === undefined ? [] : pegParts(engine, asGiven, given, seated, {
    ...others, ...(beside.older && { older: beside.older }), layout: beside.layout, dry: true, joints: (a, b) => (beside.is(a, b) ? options.joints?.(a, b) : { mode: 'off' }),
    held: [...(options.held ?? []), ...all.flatMap((a) => all.slice(a + 1).flatMap((b): [number, number][] => (beside.is(a, b) ? [] : [[a, b]])))],
  }).joints.filter((j) => beside.is(...j.parts));
  const samePair = (p: PegJoint, q: PegJoint): boolean => p.parts.includes(q.parts[0]) && p.parts.includes(q.parts[1]), stays = [...(options.kept ?? []), ...were.filter((j) => holdsBy(j) && !options.kept?.some((k) => samePair(k, j)))];
  // Never less room at the end than at the sides. Pegs laid out before layout 2 are made again as they were.
  const layout = options.layout ?? PEG_LAYOUT, fullWall = layout >= 17, newer = layout >= 2, sliding = layout >= LOOSE_FROM ? 'together' as const : newer, parts = madeIsSkin(layout) ? asGiven : seenBefore(asGiven), { big: _big, heldMm2: _held, ...older } = given;
  const sizes = { ...(newer ? given : older), endGapMm: Math.max(given.endGapMm, given.gapMm) } as PegSizes;
  // Across the room a cut left between a piece and its recess, the faces still count as one joint.
  const touchMm = newer ? Math.max(sizes.gapMm, sizes.endGapMm) + ACROSS_MM : TOUCH_MM;
  const { contacts, tree } = contactsOf(parts, touchMm, layout >= 3);
  if (layout >= LOOSE_FROM && options.apart) for (const c of contacts) { const out = options.apart(...c.parts); if (out) c.out = out; }
  // One that sits in the other by its own shape, as a plug does: see `WALLED`.
  const walled = ({ faces, area }: Contact): boolean => faces.reduce((s, f) => s + f.walls, 0) > WALLED * area;
  // Those that sit so are held first, and what they have in common with a third part is looked at last (layout 4).
  const sits = new Set<number>();
  if (layout >= 4) for (const c of contacts) if (walled(c)) sits.add(volumeOf(parts[c.parts[0]]!) < volumeOf(parts[c.parts[1]]!) ? c.parts[0] : c.parts[1]);
  const pulled = (a: number, b: number): boolean => !!options.pulled?.(a, b) && typeof options.loose?.(a, b) === 'object';
  /** What sits in a seat, the largest first: without it an eye would be left behind in the air when the face it sits in comes off, and lock it. */
  const seats = contacts.some((c) => pulled(...c.parts)) ? contacts.filter(walled).map((c) => c.parts) : [];
  const rank = (c: Contact): number => (walled(c) ? 0 : c.parts.some((i) => sits.has(i)) ? 2 : 1);
  const order = layout >= 4 ? contacts.map((c) => ({ c, r: rank(c) })).sort((a, b) => a.r - b.r).map(({ c }) => c) : contacts;

  return withSolids((own) => {
    const ready = new Map<number, ReturnType<typeof prepare>>();
    const bodies = (i: number): ReturnType<typeof prepare> => {
      let r = ready.get(i);
      if (!r) ready.set(i, (r = prepare(engine, parts[i]!, own)));
      return r;
    };
    const both = (a: Manifold, b: Manifold): number => {
      const m = a.intersect(b), v = m.volume();
      m.delete();
      return v;
    };
    /**
     * A body where a tool is: only what lies round the tool, kept for the next ones there. Many places and sizes are tried in one joint, and
     * against the whole of a large part each took a quarter of a second. What a tool has in common with the body is the same either way.
     */
    const pieces = new Map<object, { box: readonly number[]; solid: Manifold }[]>();
    const round = (q: { solid: () => Manifold }, tool: Manifold): Manifold => {
      if (layout < LOOSE_FROM) return q.solid();
      const { min, max } = tool.boundingBox(), list = pieces.get(q) ?? [], has = list.find(({ box: b }) => [0, 1, 2].every((k) => b[k]! < min[k]! && b[k + 3]! > max[k]!));
      if (has) return has.solid;
      const low = min.map((v) => v - ROUND_MM), size = max.map((v, k) => v + ROUND_MM - low[k]!), solid = own(q.solid().intersect(own(own(engine.Manifold.cube(size as Vec3)).translate(low as Vec3))));
      pieces.set(q, [{ box: [...low, ...low.map((v, k) => v + size[k]!)], solid }, ...list].slice(0, 8));
      return solid;
    };
    const holes = parts.map((): { peg: Peg; solid: Manifold; /** What other holes keep their wall from, where that is more than the hole: what the next bit takes. */ block?: Manifold; /** Not a hole: a pin or a taper, made onto the part. */ add?: true }[] => []), placed: Placed[] = [], group = parts.map((_, i) => i), tied = [...group];
    const unite = (all: number[], a: number, b: number): void => { const from = all[b]!, to = all[a]!; all.forEach((g, i) => { if (g === from) all[i] = to; }); };
    // `group`: joined by pegs. `tied`: that, and what else holds parts together.
    const join = (a: number, b: number): void => { unite(group, a, b); unite(tied, a, b); };
    for (const [a, b] of options.held ?? []) unite(tied, a, b);
    // What locked parts have already goes first, so that all else finds its place round it.
    const shut = new Set(options.closed), fast = new Map<Contact, PegJoint>(), beyond: PegJoint[] = [];
    for (const joint of stays) {
      const [a, b] = joint.parts;
      for (const { peg, add, holes: into } of keptSolids(engine, own, joint, given, 0)) {
        const block = drilledOut(engine, own, peg, given);
        if (add && add.on >= 0) holes[add.on]!.push({ peg, solid: add.solid, add: true });
        for (const h of into) if (h.into >= 0) holes[h.into]!.push({ peg, solid: h.solid, ...(block && { block }) });
      }
      if (a < 0 || b < 0) continue;
      const contact = contacts.find(({ parts: p }) => p.includes(a) && p.includes(b)), whole: PegJoint = { ...joint, ...(contact && { centre: joint.centre, areaMm2: contact.area }) };
      if (contact) fast.set(contact, whole); else beyond.push(whole);
      placed.push({ contact: contact ?? { parts: [a, b], faces: [], area: 0 }, way: outOf(joint, contact?.parts[0] ?? a), pegs: [] });
      join(a, b);
    }
    if (beside) for (const c of contacts) if (!fast.has(c) && beside.is(...c.parts)) {
      const was = were.find((j) => c.parts.every((i) => j.parts.includes(i)));
      fast.set(c, was ?? { parts: c.parts, centre: c.faces[0]!.centre, areaMm2: c.area, pegs: [], why: 'off' });
      if (walled(c)) join(...c.parts);
      else if (was?.why === 'small') unite(tied, ...c.parts);
    }
    /** All of a solid lies in a part, clear of what was made in it before. */
    const inside = (i: number, solid: Manifold, limit?: number): boolean => !holes[i]!.some(({ solid: s, block = s }) => meet(solid, block) && both(solid, block) > 1e-6)
      && bodies(i).bodies.reduce((s, q) => s + (near(q.part, solid) ? both(round(q, solid), solid) : 0), 0) >= (limit === undefined ? solid.volume() * (1 - 1e-4) : solid.volume() - limit);
    /** Whether two parts, with all that hung on them in the cut, move apart along `way` and run into nothing, also further on where no faces touch. */
    const clears = (a: number, b: number, way: Vec3): boolean => {
      const [stay, go] = options.sides?.(a, b) ?? [[a], [b]], solids = (l: readonly number[]): Manifold[] => l.flatMap((i) => bodies(i).bodies.map((q) => q.solid())), rest = solids(stay), off = solids(go);
      return SWEEP_MM.every((mm) => {
        let most = sizes.loose?.clearMm3 ?? 0;
        return off.every((s) => {
          const moved = s.translate(way.map((v) => v * mm) as Vec3);
          for (const r of rest) if (most >= 0 && meet(moved, r)) most -= both(moved, r);
          moved.delete();
          return most >= 0;
        });
      });
    };
    /** Whether two parts together fill all of `room`. Where they lie `apartMm` apart along `floor`, what lies between them counts as filled. */
    const filled = ([a, b]: readonly [number, number], room: Manifold, floor: Vec3, apartMm: number): boolean => {
      if (apartMm) {
        // The room between the two is empty and stays so: where the first part moved on by what they lie apart and the second moved back by it
        // lie over each other. That is the room under a floor and beside a slanted wall, not that beside an upright one, and nothing outside the skin of either.
        const by = apartMm + TOUCH_MM, on = floor.map((n) => n * by) as Vec3, back = floor.map((n) => -n * by) as Vec3;
        const [there, here] = [on, back].map((t) => room.translate(t)), reach = engine.Manifold.hull([there!, here!]);
        const [first, second] = [a, b].map((i) => {
          const pieces = bodies(i).bodies.filter((q) => near(q.part, reach)).map((q) => round(q, reach).intersect(reach)), all = engine.Manifold.union(pieces);
          pieces.forEach((q) => q.delete());
          return all;
        });
        const moved = [first!.translate(on), second!.translate(back)], between = moved[0]!.intersect(moved[1]!), all = engine.Manifold.union([first!, second!, between]), filled = both(all, room);
        for (const m of [there!, here!, reach, first!, second!, ...moved, between, all]) m.delete();
        return filled >= room.volume() * (1 - 1e-4);
      }
      const inside = [a, b].reduce((sum, i) => bodies(i).bodies.reduce((s, q) => s + (near(q.part, room) ? both(round(q, room), room) : 0), sum), 0);
      return inside >= room.volume() * (1 - 1e-4);
    };
    /** Next to nothing of a solid lies in a part. */
    const clear = (i: number, solid: Manifold): boolean => bodies(i).bodies.reduce((s, q) => s + (near(q.part, solid) ? both(round(q, solid), solid) : 0), 0) <= 1e-3 * solid.volume();
    const sizesFor = (gapMm: number | undefined): PegSizes => (gapMm === undefined ? sizes : { ...sizes, gapMm, endGapMm: Math.max(given.endGapMm, gapMm) });
    /** Round pins or a taper on part `on`, with their holes in the other; null where there is no room. */
    const builtIn = ({ parts: pair, faces }: Contact, main: Face, kind: 'pin' | 'taper', on: number, hand: PegOverride, sizes: PegSizes, middle: Vec3): { way: Vec3; pins?: Pin[]; taper?: Taper } | NoTaper | null => {
      const { pin, taper, gapMm, endGapMm, mouthMm } = sizes, into = pair[0] === on ? pair[1] : pair[0], out = (w: Vec3): Vec3 => (on === pair[0] ? w : [-w[0], -w[1], -w[2]]);
      const room = { parts, pair, trees: tree, taken: parts.map((_, i) => (pair.includes(i) ? holes[i]!.map((h) => meshOf(h.block ?? h.solid)) : [])), inside, clear, gapMm, endGapMm, mouthMm };
      // Later pegs keep away from it as from a hole of a peg.
      const put = (add: Manifold, hole: Manifold, at: Vec3, way: Vec3, widthMm: number, lengthMm: number): void => {
        const peg: Peg = { at: along(at, way, lengthMm / 2), way, side: unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), widthMm, lengthMm, shape: 'round' };
        holes[on]!.push({ peg, solid: add, add: true });
        holes[into]!.push({ peg, solid: hole });
      };
      if (kind === 'pin' && pin) {
        const pins = pinsIn(engine, own, room, on, pin, { ...(hand.widthMm !== undefined && { widthMm: hand.widthMm }), ...(hand.depthMm !== undefined && { lengthMm: hand.depthMm }), ...(hand.count && { count: hand.count === 1 ? 1 : 2 }), ...(hand.betweenMm !== undefined && { betweenMm: hand.betweenMm }), place: { middle, ...(hand.at && { at: hand.at }) } });
        if (!pins.length || against(faces, out(pins[0]!.way))) return null;
        for (const p of pins) { const { add, hole } = pinSolids(engine, own, p, pin, room); put(add, hole, p.at, p.way, p.widthMm, p.apartMm + p.lengthMm); }
        return { way: out(pins[0]!.way), pins };
      }
      // The level part of the face, as seen from the first part, and how far the other lies from it: the floor behind a cut along a line lies apart.
      const level = main.spots.filter((q) => dot(q.normal, main.way) > 0.999), areaMm2 = level.reduce((s, q) => s + q.area, 0), first = level.reduce<Spot | undefined>((m, q) => (!m || q.area > m.area ? q : m), undefined);
      const apartMm = first ? Math.max(0, across(tree(pair[1]), first.at, main.way, touchMm)) : 0;
      if (kind !== 'taper' || !taper || !first || areaMm2 <= 0.2 * main.area) return null;
      const make = (strict: boolean) => taperIn(engine, own, strict ? { ...room, inside: (i, solid) => inside(i, solid, OUT_MM3) } : room, on, taper, (i) => bodies(i).bodies.map((q) => q.solid()), { at: first.at, way: main.way, areaMm2, apartMm }, hand.taper, { middle, ...(hand.at && { at: hand.at }) }, layout >= 15);
      let t = make(fullWall);
      // Keep an older thin wall unless the actual recess breaks through it.
      if (!fullWall && t && typeof t !== 'string') {
        const recess = own(t.hole.trimByPlane(t.way, dot(t.face.at, t.way) + apartMm + 0.05));
        if (!inside(into, recess, OUT_MM3)) t = make(true);
      }
      if (!t || typeof t === 'string') return t;
      const { add, hole, ...made } = t;
      put(add, hole, main.centre, out(main.way), 2 * Math.sqrt(t.areaMm2 / Math.PI), t.shape.heightMm);
      return { way: main.way, taper: made };
    };
    const downs = new Map<number, Vec3 | undefined>(), downOf = (i: number): Vec3 | undefined => { if (!downs.has(i)) downs.set(i, options.down?.(i)); return downs.get(i); };
    /** The part that a peg or pin on it prints best on: `way` leads out of `a` into `b`. Null when it would be in the way of the plate on both. */
    const carrier = (a: number, b: number, way: Vec3): number | null => {
      const { up, down } = sizes.post!, big = volumeOf(parts[a]!) >= volumeOf(parts[b]!) ? a : b;
      const rate = (i: number): number => { const d = downOf(i), c = d ? -dot(i === a ? way : back(way), d) : 0; return c < -down ? -1 : c > up ? 1 : 0; };
      const [p, q] = [big, big === a ? b : a], [x, y] = [rate(p), rate(q)];
      return Math.max(x, y) < 0 ? null : y > x ? q : p;
    };
    /** The part that a peg may be part of by itself (layout 13): it points straight up on it as it lies on a flat face. Only the largest, so no arm, hair or flower carries one. */
    const stands = (a: number, b: number, way: Vec3): number | null => {
      const least = Math.cos((sizes.loose!.uprightDeg * Math.PI) / 180), all = parts.map(volumeOf), most = Math.max(...all), i = [a, b].find((q) => all[q] === most), d = i === undefined ? undefined : downOf(i);
      return d && options.flat?.(i!) && -dot(i === a ? way : back(way), d) >= least ? i! : null;
    };
    let whole = 0;
    /** The smaller part of a joint, as it comes off, and how it is held: small ones are glued on flat (`howHeld.ts`). */
    const heldOf = ({ parts: [a, b], area }: Contact, way: Vec3): PegJoint['size'] => {
      if (!sizes.glued || layout < SIZED_FROM) return undefined;
      whole ||= parts.reduce((s, p) => s + volumeOf(p), 0);
      const part = volumeOf(parts[a]!) <= volumeOf(parts[b]!) ? a : b, mm3 = volumeOf(parts[part]!), size = { ...sizeAlong(parts[part]!, way, mm3, mm3 / whole), faceMm2: area };
      return { part, ...size, ...howHeld(size, sizes.glued) };
    };
    /** What the connector of a joint does to the printing of the part it is on. */
    const printsOf = (j: PegJoint): Prints | undefined => {
      const c = j.posts?.[0] ?? j.pins?.[0] ?? j.taper;
      if (!c) return j.pegs.length ? 'loose' : j.prints;
      const d = downOf(c.on), up = d && -dot(axisOf(c), d);
      return up === undefined || !sizes.post ? undefined : up < -sizes.post.down ? 'lifts' : up > sizes.post.up ? 'up' : 'side';
    };
    /** Makes the loose pegs of a joint part of one of its two parts. */
    const fuse = (pegs: readonly Peg[], a: number, b: number, on: number, fits: (p: Peg) => boolean, drop: (p: Peg) => void, tune: ((p: Peg) => Peg) | null, byHand: boolean): Post[] => pegs.map((peg) => {
      const into = on === a ? b : a, way = on === a ? peg.way : back(peg.way), d = downOf(on), { rootMm, turned } = sizes.post!, apartMm = peg.apartMm ?? 0;
      // On a face that looks to the side: an edge down, not a side.
      const rise = d ? along(d, way, -dot(d, way)) : way;
      if (!byHand && d && Math.hypot(...rise) > 0.6 && Math.abs(dot(d, way)) < sizes.post!.up) {
        const side = unit(along(unit(rise), unit(cross(way, rise)), 1)), was = [a, b].map((i) => [i, holes[i]!.filter((h) => h.peg === peg)] as const);
        drop(peg);
        const all = down(peg.widthMm, turned * peg.widthMm).map((widthMm): Peg => ({ ...peg, side, widthMm })), found = all.find(fits);
        if (found) peg = found;
        // It stays as it was, with its holes: a small one was found with less wall than `fits` asks for.
        else for (const [i, list] of was) holes[i]!.push(...list);
      }
      if (tune) peg = tune(peg);
      const post: Post = { on, into, at: along(peg.at, way, -apartMm / 2), way, side: peg.side, widthMm: peg.widthMm, lengthMm: (peg.lengthMm - apartMm) / 2, apartMm, ...(peg.pointed && { pointed: true as const }) };
      holes[on] = holes[on]!.filter((h) => h.peg !== peg);
      holes[on]!.push({ peg, solid: own(postSolid(engine, post, rootMm, sizes.edge)), add: true });
      return post;
    });
    const pockets = (options.pockets ?? []).map((p) => ({ part: p.part, solid: own(roundOf(engine, p.at, p.way, sideOf(p.way), p.diameterMm / 2, 0, p.depthMm)) }));
    /**
     * Leans the connectors of a joint that were made upright (`had`: what was in the parts before them), all alike, as far as asked or as
     * it goes: with a wall round them in both parts and between them (from layout 16 on measured as they lean), the way together free, and no other joint of the parts in the way of it.
     */
    const lean = (contact: Contact, joint: PegJoint, was: typeof holes, { tiltDeg = 0, towardDeg = 0 }: PegOverride, sizes: PegSizes): PegJoint => {
      const list = [...(joint.posts ?? []), ...(joint.pins ?? []), ...joint.pegs, ...(joint.taper ? [joint.taper] : [])], mine = placed.find((p) => p.contact === contact);
      if (!(tiltDeg > 0) || !list.length || !mine) return joint;
      const { parts: [a, b], faces } = contact, marks = was.map((w) => w[0]?.peg), exact = layout >= 16 && !joint.taper, wall = Math.min(sizes.wallMm, sizes.post?.small.wallMm ?? sizes.wallMm);
      const members = parts.map((_, i) => i).filter((i) => group[i] === group[a]), upright = mine.way;
      // A wall that only just let them past upright does not when they lean: hardly any may stand in the way, if none does without the lean.
      const steep = [AGAINST.leaning, AGAINST.steep].find((s) => !against(faces, upright, s) && comesApart(members, placed, contacts, sliding, s, seats)) ?? AGAINST.steep;
      for (const i of [a, b]) holes[i] = holes[i]!.filter((h) => !was[i]!.includes(h));
      // Only what is near them of the two parts, once.
      const reach = 30 + sizes.wallMm, spots = list.map((c) => ('face' in c ? c.face.at : c.at)), about = Math.max(reach, ...list.map((c) => ('face' in c ? Math.max(...c.face.outline.flat(2).map(Math.abs)) : 0) + reach));
      const min = [0, 1, 2].map((k) => Math.min(...spots.map((p) => p[k]!)) - about) as Vec3, max = [0, 1, 2].map((k) => Math.max(...spots.map((p) => p[k]!)) + about) as Vec3, block = own(own(engine.Manifold.cube([0, 1, 2].map((k) => max[k]! - min[k]!) as Vec3)).translate(min));
      const nearby = new Map([a, b].map((i) => [i, bodies(i).bodies.flatMap((q) => (near(q.part, block) ? [own(q.solid().intersect(block))] : []))]));
      const inside = (i: number, solid: Manifold): boolean => !holes[i]!.some(({ solid: s, block = s }) => meet(solid, block) && both(solid, block) > 1e-6) && nearby.get(i)!.reduce((s, q) => s + (meet(q, solid) ? both(q, solid) : 0), 0) >= solid.volume() * (1 - 1e-4);
      const solids = (tilt: Tilt | undefined, wallMm: number): (Leaning | null)[] => list.map((c) => ('on' in c ? connectorSolids(engine, own, { ...c, tilt }, sizes, wallMm) : looseSolids(engine, own, tilt ? swung(c, tilt) : c, sizes, [a, b], wallMm, tilt)));
      const free = (made: readonly (Leaning | null)[]): made is Leaning[] => made.every((m) => m && m.free.every((f) => inside(f.part, f.solid)));
      // Where it was made with less than a whole wall beside it upright, it keeps as much as it had.
      const wallMm = exact ? 0 : [wall, ...LEAN_WALLS_MM.filter((w) => w < wall)].find((w) => free(solids(undefined, w)));
      /** What is in each part of the connectors, from its face on: their holes, and the feet of what is made onto it. */
      const beneath = (tilt: Tilt | undefined, wallMm: number): Beneath[] => list.flatMap((c) => {
        const [bare, whole] = [{ ...sizes, mouthMm: 0 }, sizes].map((s) => ('on' in c ? connectorSolids(engine, own, { ...c, tilt }, s, 0) : looseSolids(engine, own, tilt ? swung(c, tilt) : c, s, [a, b], 0, tilt))), way = (i: number): Vec3 => (i === b ? upright : back(upright)), at = 'face' in c ? c.face.at : c.at;
        const cut = (i: number, solid: Manifold, from: number): Manifold => own(solid.trimByPlane(way(i), dot(at, way(i)) + from)), far = 'on' in c ? c.apartMm : (c.apartMm ?? 0) / 2;
        // Where the face of the joint rises across a loose peg, it rises further across the wall round it: up to there the two parts make the wall together.
        const half = 'on' in c ? 1 : c.widthMm / 2 + sizes.gapMm, high = 'on' in c ? far : (far * (half + wallMm)) / half, rim = 'face' in c || !bare ? undefined : { solid: bare.holes[0]!.solid, at: dot(at, upright), high, openMm: 'on' in c ? c.apartMm : c.openMm ?? 0 };
        return [...(bare?.holes ?? []).map(({ into, solid }, k): Beneath => ({ part: into, way: way(into), from: dot(at, way(into)) + high, bare: cut(into, solid, far), whole: cut(into, whole!.holes[k]!.solid, far), ...(rim && !k && { rim }) })), ...(bare?.add ? [bare.add] : []).map(({ on, solid }): Beneath => ({ part: on, way: way(on), from: dot(at, way(on)), bare: cut(on, solid, 0) }))];
      });
      const others = (i: number): Manifold[] => [...holes[i]!.filter((h) => !h.add).map((h) => h.block ?? h.solid), ...pockets.filter((p) => p.part === i).map((p) => p.solid)], betweenMm = sizes.betweenMm ?? sizes.wallMm, offMm = (sizes.pin?.flatMm ?? 0) + SKIN_MM;
      /** How much of the wall round each is not in its part, mm3: none may be, whatever its size. */
      const missing = (made: readonly Beneath[], wallMm: number): number[] => made.map((h) => {
        const all = own(wallRound(engine, own, h.bare, wallMm).trimByPlane(h.way, h.from + offMm));
        return holes[h.part]!.some(({ solid: s, block = s }) => meet(all, block) && both(all, block) > 1e-6) ? Infinity : all.volume() - nearby.get(h.part)!.reduce((v, q) => v + (meet(q, all) ? both(q, all) : 0), 0);
      });
      /** Whether the two parts together make the wall of each hole where it goes through the face: also under the skin beside it, where one part is wider than the other. */
      const rims = (made: readonly Beneath[], wallMm: number): boolean => made.every(({ rim: r }) => {
        const high = r && r.high + offMm + TOUCH_MM;
        return !r || !high || filled([a, b], own(own(wallRound(engine, own, r.solid, wallMm).trimByPlane(upright, r.at - high)).trimByPlane(back(upright), -r.at - high)), upright, r.openMm);
      });
      // What had less beside it upright keeps as much as it had.
      let wide: { wallMm: number; out: number[]; rims: boolean; had: number[] } | null = null;
      for (const wallMm of exact ? [wall, ...LESS_WALL_MM.filter((w) => w < wall)] : []) {
        const stood = beneath(undefined, wallMm), out = missing(stood, wallMm);
        if (out.every((v, k) => v <= Math.max(OUT_MM3, 1e-4 * stood[k]!.bare.volume()))) { wide = { wallMm, out, rims: rims(stood, wallMm), had: holesBetween(stood, others, betweenMm) }; break; }
      }
      const roomAt = (tilt: Tilt): boolean => {
        const w = wide, made = w ? beneath(tilt, w.wallMm) : [];
        return !!w && holesBetween(made, others, betweenMm).every((v, i) => v > w.had[i]! - 0.005) && missing(made, w.wallMm).every((v, i) => v <= OUT_MM3 + Math.max(0, w.out[i]!)) && (!w.rims || rims(made, w.wallMm));
      };
      const at = (tilt: Tilt): { add?: { on: number; solid: Manifold }; holes: { into: number; solid: Manifold }[] }[] | null => {
        // Out of the first part, as the joint is seen from there.
        const one = list[0]!, w = axisOf({ way: one.way, tilt }), out = 'on' in one && one.on !== a ? back(w) : w;
        if (against(faces, out, steep) || !comesApart(members, placed.map((p) => (p === mine ? { ...p, way: out } : p)), contacts, sliding, steep, seats)) return null;
        const made = !exact && wallMm === undefined ? [null] : solids(tilt, wallMm ?? 0);
        if (exact) return roomAt(tilt) && made.every((m) => m) ? (made as Leaning[]).map(({ add, holes }) => ({ ...(add && { add }), holes })) : null;
        // A loose one goes through both rims of the joint, which its wall there takes in too.
        if (free(made) && layout >= LOOSE_FROM && sizes.loose && joint.pegs.map((p) => swung(p, tilt)).some((p) => !rimHolds(p, [a, b], sizes, rimOf(p, roomOf(p, sizes).gapMm, sizes.loose!.wallMm, sizes.edge, tilt) + TOUCH_MM, upright))) return null;
        return free(made) ? made.map(({ add, holes }) => ({ ...(add && { add }), holes })) : null;
      };
      let deg = tiltDeg, made = at({ deg, toward: towardDeg });
      // Not as far as asked: as far as it goes, to one degree.
      for (let low = 0, high = Math.ceil(tiltDeg); !made || high - low > 1;) {
        if (made && deg === tiltDeg) break;
        const mid = Math.floor((low + high) / 2);
        if (mid <= low) break;
        const found = at({ deg: mid, toward: towardDeg });
        if (found) { low = deg = mid; made = found; } else high = mid;
      }
      if (made) {
        const tilt: Tilt = { deg, toward: towardDeg };
        const one = list[0]!, w = axisOf({ way: one.way, tilt }), peg = marks[a] ?? marks[b]!;
        mine.way = 'on' in one && one.on !== a ? back(w) : w;
        for (const m of made) {
          if (m.add) holes[m.add.on]!.push({ peg: { ...peg, way: w }, solid: m.add.solid, add: true });
          for (const h of m.holes) holes[h.into]!.push({ peg: { ...peg, way: w }, solid: h.solid });
        }
        const leans = <T extends object>(l: readonly T[]): T[] => l.map((c) => ({ ...c, tilt }));
        return { ...joint, tilt, square: upright, pegs: joint.pegs.map((p) => swung(p, tilt)), ...(joint.posts && { posts: leans(joint.posts) }), ...(joint.pins && { pins: leans(joint.pins) }), ...(joint.taper && { taper: { ...joint.taper, tilt } }), ...(deg < tiltDeg - 0.5 && { smaller: { ...joint.smaller, tiltDeg } }) };
      }
      for (const i of [a, b]) holes[i]!.push(...was[i]!);
      mine.way = upright;
      return { ...joint, smaller: { ...joint.smaller, tiltDeg } };
    };
    /** All of a part, its cut faces too. */
    const skins = new Map<number, TriTree>(), skinOf = (i: number): TriTree => { let t = skins.get(i); if (!t) skins.set(i, (t = new TriTree(parts[i]!.positions, parts[i]!.indices))); return t; };
    /** The places that the cuts found for a peg in this joint, each seen from its first part. */
    const placesOf = (contact: Contact): PegPlace[] => (layout < LOOSE_FROM || !sizes.loose ? [] : (options.places ?? []).flatMap((q) => {
      const { parts: [a, b] } = contact, reach = q.riseMm / 2 + sizes.loose!.skinMm, off = (s: 1 | -1): Vec3 => along(q.at, q.way, s * (reach + 0.5));
      const in_ = (i: number, p: Vec3): boolean => { let near = Infinity, leaves = false; skinOf(i).ray(p, LOOK, (_, far, side) => { if (far < near) [near, leaves] = [far, side > 0]; }); return leaves; };
      return in_(b, off(1)) && in_(a, off(-1)) ? [q] : in_(a, off(1)) && in_(b, off(-1)) ? [{ ...q, way: back(q.way) }] : [];
    }));
    /**
     * Whether a peg with its wall has room in both parts, whatever the shape of the face between them; its holes are kept then (layout 13). `faceMm`: so far
     * from its middle the face may still lie. Nearer than that the wall is made by both parts together.
     */
    /** The hole of a loose peg with its wall, where it goes from one part into the other: all of it lies in the two parts together. Follow the flare at the opening as well as the straight shaft. */
    const rimHolds = (p: Peg, pair: readonly [number, number], sizes: PegSizes, highMm: number, way = p.way, checked?: Manifold): boolean => {
      const wall = wallOf(p, sizes.loose!) + drillOut(p), { gapMm: g, endGapMm: e, mouthMm: m } = roomOf(p, sizes), { roofMm: _, pointed: __, ...bare } = p, at = dot(p.at, way);
      const room = checked ?? own(prism(engine, bare, g + wall, e + wall, fullWall ? m : 0, sizes.edge, wall));
      return filled(pair, own(own(room.trimByPlane(way, at - highMm)).trimByPlane(back(way), -at - highMm)), way, p.openMm ?? 0);
    };
    /** So far apart a peg and a pocket for a magnet stay (layout 16): 0 when there is no room for that, and the wall round the peg is all there is. Set by `jointOf` for its joint, also for one made again. */
    let clearOf = 0;
    /** The joints that had no room for that. */
    const nearer = new Set<Contact>(), clearFor = (c: Contact): number => (layout >= 16 && !nearer.has(c) && pockets.some((q) => c.parts.includes(q.part)) ? sizes.betweenMm ?? 0 : 0);
    // A closed part fills its side of a box if the only surface in the box
    // is the cut plane through the center. Any other face needs the solid check.
    const flatSide = (i: number, p: Peg, outward: Vec3, { min, max }: ReturnType<Manifold['boundingBox']>): boolean => {
      if (holes[i]!.some(({ solid, block = solid }) => {
        const box = block.boundingBox();
        return min.every((v, k) => v <= box.max[k]! && box.min[k]! <= max[k]!);
      })) return false;
      const skin = skinOf(i), { pos, idx } = skin;
      if (skin.nearest(...p.at, 1e-5) > 1e-6) return false;
      let flat = true;
      skin.query(...min, ...max, (t) => {
        if (!flat) return;
        const a = idx[3 * t]! * 3, b = idx[3 * t + 1]! * 3, c = idx[3 * t + 2]! * 3;
        for (let k = 0; k < 3; k++) {
          if (Math.max(pos[a + k]!, pos[b + k]!, pos[c + k]!) < min[k]! || Math.min(pos[a + k]!, pos[b + k]!, pos[c + k]!) > max[k]!) return;
        }
        const point = (j: number): Vec3 => [pos[j]!, pos[j + 1]!, pos[j + 2]!];
        const x = point(a), y = point(b), z = point(c);
        flat = [x, y, z].every((v) => Math.abs(dot(v, outward) - dot(p.at, outward)) < 1e-6)
          && dot(cross(along(y, x, -1), along(z, x, -1)), outward) > 0;
      });
      return flat;
    };
    const fitsAcross = (p: Peg, [a, b]: readonly [number, number], sizes: PegSizes, faceMm = (p.apartMm ?? 0) / 2, shaftOnly = false): boolean => {
      const L = sizes.loose!, { gapMm: g, endGapMm: e, mouthMm: m } = roomOf(p, sizes), from = Math.max(faceMm, (p.apartMm ?? 0) / 2) + L.skinMm, { roofMm: _, ...bare } = p;
      if (p.lengthMm / 2 + e < from + LEAST_IN_MM) return false;
      const wall = wallOf(p, L) + drillOut(p), flare = fullWall && !shaftOnly ? m : 0;
      // Reject an opening outside both parts before building solids for nearby tries.
      if (fullWall && !p.shape) {
        const left = boundsOf(parts[a]!), right = boundsOf(parts[b]!), half = p.widthMm / 2 + g + wall + flare;
        const third = cross(p.way, p.side);
        for (let k = 0; k < 3; k++) {
          const reach = half * Math.max(Math.abs(p.side[k]!), Math.abs(third[k]!));
          if (p.at[k]! - reach < Math.min(left[k]!, right[k]!) - 0.01 || p.at[k]! + reach > Math.max(left[k + 3]!, right[k + 3]!) + 0.01) return false;
        }
      }
      let tool: Manifold | undefined;
      const room = (): Manifold => tool ??= own(prism(engine, bare, g + wall, e + wall, flare, sizes.edge, wall));
      const over = (way: Vec3): Manifold => own(room().trimByPlane(way, dot(p.at, way) + from));
      let flat = false;
      if (fullWall && !p.openMm && !p.apartMm) {
        // Bound the round filament hole without constructing a second hull.
        const box = () => {
          if (!p.filament) return room().boundingBox();
          const radius = (p.widthMm / 2 + g + wall) / Math.cos(Math.PI / ROUND_SIDES);
          const reach = p.way.map((v) => Math.abs(v) * (p.lengthMm / 2 + e + wall) + radius);
          return { min: p.at.map((v, k) => v - reach[k]!) as Vec3, max: p.at.map((v, k) => v + reach[k]!) as Vec3 };
        };
        const bounds = box();
        flat = flatSide(a, p, p.way, bounds) && flatSide(b, p, back(p.way), bounds);
      }
      if (!flat && (!inside(b, over(p.way)) || !inside(a, over(back(p.way))) || !rimHolds(p, [a, b], sizes, from + TOUCH_MM, p.way, fullWall ? room() : undefined))) return false;
      if (p.drill && !bitReaches(p, [a, b], L.round!)) return false;
      const solid = own(prism(engine, p, g, e, m, sizes.edge)), block = drilledOut(engine, own, p, sizes);
      // Not at any price: rather nearer to the magnet than thinner than those that are chosen by themselves.
      if (clearOf && !p.filament && p.widthMm < Math.min(...(p.drill ? L.round!.ownMm : sizes.widthsMm)) - 1e-6) return false;
      if (clearOf && pockets.some((q) => (q.part === a || q.part === b) && (block ?? solid).minGap(q.solid, clearOf) < clearOf - 0.005)) return false;
      if (shaftOnly) return true; // A search hint only. Never cut this hole.
      for (const i of [a, b]) holes[i]!.push({ peg: p, solid, ...(block && { block }) });
      return true;
    };
    /** Straight out of its hole nothing of either part is in the way of the bit. */
    const bitReaches = (p: Peg, pair: readonly [number, number], { reachMm, asideMm }: RoundPinSizes): boolean => pair.every((i) => {
      const out = i === pair[0] ? p.way : back(p.way), from = (p.apartMm ?? 0) / 2 + TOUCH_MM;
      const bit = own(roundOf(engine, p.at, out, p.side, p.widthMm / 2 + asideMm, from, from + reachMm));
      // Beside a hole in a face that slopes the bit meets the higher edge, which it cuts.
      return bodies(i).bodies.reduce((s, q) => s + (near(q.part, bit) ? both(round(q, bit), bit) : 0), 0) <= BIT_MM3;
    });
    /**
     * The peg of a joint, one for each piece of it (layout 13): in the middle, else as near to it as there is room, else where the cut found
     * some. `on`: the part it may be part of, `byHand` when that was asked for. A loose one is of the few sizes, or a piece of filament; `thinOnly`: only that.
     */
    const inMiddle = (contact: Contact, way: Vec3, places: readonly PegPlace[], want: Want, on: number | null, byHand: boolean, k: number, sizes: PegSizes, thinOnly = false): { pegs: Peg[]; built: boolean; turns: boolean; middle?: Flat } => {
      const { parts: [a, b], faces } = contact, L = sizes.loose!, F = L.filament, { right, up } = acrossOf(way), savedSide = places[0]?.side ?? right, side = pegSide(way, savedSide, right), hand = want.widthMm !== undefined || want.depthMm !== undefined, wallMm = want.pivot && L.round ? L.round.pivot.wallMm : L.wallMm;
      const rooms = jointRooms(tree(a), faces.flatMap((f) => f.spots.map((q) => q.at)), way, { right, up }, (at, n) => across(tree(b), at, n, touchMm), L.leastFaceMm2).slice(0, 3), middle = rooms[0]?.middle;
      const flat = (q: Vec3): Flat => [dot(q, right), dot(q, up)], own_ = places.map((q) => flat(q.at));
      type Kinds = readonly { r: number; make: (at: Vec3, riseMm: number) => Peg | null }[];
      // An older skewed hole can still take the printed peg. Keep it if the
      // full peg fits, including both ends. Otherwise repair the frame.
      const replay = (p: Peg): Peg => {
        if (fullWall || side === savedSide) return p;
        const old = { ...p, side: savedSide }, { gapMm, endGapMm, mouthMm } = roomOf(p, sizes);
        const hole = own(prism(engine, old, gapMm, endGapMm, mouthMm, sizes.edge));
        const pins = p.drill && L.round ? [own(pinHalf(engine, p, L.round, 1)), own(pinHalf(engine, p, L.round, -1))]
          : [own(looseSolid(engine, p, sizes))];
        return pins.every((pin) => pin.volume() - both(hole, pin) <= 1e-6) ? old : p;
      };
      /** This one there, if it fits. A face that is steeper than 45 degrees is no place for one. */
      const tried = (room: JointRoom, { r, make }: Kinds[number], p: Flat, shaftOnly = false): Peg | null => {
        const face = room.face(p, r), wide = room.face(p, r + wallMm), plain = face && face.riseMm <= 2 * r + TOUCH_MM && make(face.at, face.riseMm > TOUCH_MM ? face.riseMm : 0), peg = plain && { ...plain, ...(face!.openMm > TOUCH_MM && { openMm: Math.max(face!.openMm, Math.min(wide?.openMm ?? 0, face!.openMm + UNEVEN_MM)) }) };
        return (peg && pointedFirst(peg).map(replay).find((q) => fitsAcross(q, [a, b], sizes, wide ? Math.abs(dot(wide.at, way) - dot(q.at, way)) + wide.riseMm / 2 : undefined, shaftOnly))) || null;
      };
      /** In the middle, the first size that fits; else as near to it as any of them does. */
      const first = (room: JointRoom, kinds: Kinds, own: readonly Flat[]): Peg | null => {
        for (const k of kinds) for (const p of room.spots(k.r, wallMm)) { const made = tried(room, k, p); if (made) return made; }
        const off = (p: Flat): number => Math.hypot(p[0] - room.middle[0], p[1] - room.middle[1]);
        const beside = kinds.flatMap((k, n) => [...own, ...room.beside(k.r, wallMm)].map((p) => ({ k, n, p, off: off(p) }))).sort((x, y) => x.off - y.off || x.n - y.n);
        for (const { k, p } of beside) { const made = tried(room, k, p); if (made) return made; }
        // If the shaft fit but its opening did not, search around the original
        // spot before falling back to filament or reducing magnet clearance.
        if (fullWall && (kinds === standard || (clearOf && !want.drill && !thinOnly))) {
          const candidates = [...kinds.flatMap((k) => room.spots(k.r, wallMm).map((p) => ({ k, p }))), ...beside];
          for (const { k, p } of candidates) {
            if (kinds === standard && !half) {
              const low = boundsOf(parts[a]!), high = boundsOf(parts[b]!), third = cross(way, side);
              const diameter = 2 * (k.r - Math.max(sizes.gapMm, roomMm) + roomMm + wallMm + sizes.mouthMm);
              if (side.some((v, i) => diameter * Math.max(Math.abs(v), Math.abs(third[i]!)) > Math.max(low[i + 3]!, high[i + 3]!) - Math.min(low[i]!, high[i]!) + 0.02)) continue;
            }
            if (!tried(room, k, p, true)) continue;
            for (const step of [sizes.mouthMm / 2, sizes.mouthMm, 2 * sizes.mouthMm]) {
              for (const x of [0, -step, step]) for (const y of [0, -step, step]) {
                if (!x && !y) continue;
                const made = tried(room, k, [p[0] + x, p[1] + y]);
                if (made) return made;
              }
            }
            break;
          }
        }
        return null;
      };
      const asked = options.joints?.(a, b)?.gapMm, usual = asked === undefined && sizes.gapMm === L.fit?.instead, roomMm = usual ? L.fit!.roomMm : sizes.gapMm, growMm = L.fit?.smallerMm ?? 0, half = want.shape === 'half';
      const base = (at: Vec3, riseMm: number, widthMm: number, lengthMm: number): Peg => ({ at, way, side, widthMm, lengthMm, ...(riseMm && { apartMm: riseMm }) }), radius = (w: number): number => w / 2 + Math.max(sizes.gapMm, roomMm);
      /** A peg by itself: with the room and the shape of one. */
      const single = (p: Peg): Peg => ({ ...p, ...(L.fit && { roomMm }), ...(growMm && { growMm }), ...(half && { shape: 'half' as const, roofMm: HALF_TIP * p.widthMm }) });
      const deeps = (w: number): number[] => (want.depthMm !== undefined ? down(want.depthMm, Math.min(LEAST_DEEP_MM, want.depthMm)) : [w, 0.75 * w, 0.5 * w].filter((d) => d >= L.leastDeepMm - 1e-6));
      const free = (widths: readonly number[], of: (p: Peg) => Peg = single) => widths.flatMap((w) => deeps(w).map((d) => ({ r: radius(w), make: (at: Vec3, rise: number): Peg => of(base(at, rise, w, 2 * d + rise)) })));
      const thick = (room: JointRoom, least: number): number[] => { const most = want.widthMm ?? Math.floor((2 * room.circleMm) / 3) / 2; return most >= least ? down(Math.min(most, want.widthMm ?? sizes.plain!.mostMm * k), least) : []; };
      const standard = [...(k > 1 ? L.sizes.map(([w, l]): [number, number] => [w * k, l * k]) : []), ...L.sizes].map(([w, l]) => ({ r: radius(w), make: (at: Vec3, rise: number): Peg | null => ((l - rise) / 2 < L.leastDeepMm - 1e-6 ? null : { ...(half ? {} : { roofMm: bevelOf(w) }), ...single(base(at, rise, w, l)), sized: true }) }));
      // The hole has to keep its wall after the next bit too.
      const R = L.round, drills = !want.drill || !R ? [] : (want.widthMm !== undefined ? R.drillsMm.filter((d) => d <= drillAt(want.widthMm!, R) + 1e-6) : R.drillsMm.filter((d) => (want.pivot ? R.pivot.ownMm : R.ownMm).includes(d) || (d > R.ownMm[0]! && d <= R.ownMm[0]! * k + 1e-6))).slice().reverse(), after = (w: number): number => (want.pivot || !R ? w : nextDrill(w, R));
      const dowels = !R ? [] : drills.flatMap((w) => (want.depthMm !== undefined ? down(want.depthMm, Math.min(R.leastDeepMm, want.depthMm)) : R.deep.map((t) => Math.min(R.mostDeepMm, t * w)).filter((d, i, all) => d >= R.leastDeepMm - 1e-6 && all.indexOf(d) === i)).map((d) => ({ r: after(w) / 2, make: (at: Vec3, rise: number): Peg => ({ ...base(at, rise, w, 2 * d + rise), shape: 'round', drill: { nextMm: after(w), endMm: R.endMm }, ...(want.pivot && { pivot: true as const }), roomMm: asked ?? (want.pivot ? R.pivot : R.fit).roomMm, ...(R.fit.smallerMm && { growMm: R.fit.smallerMm }), sized: true }) })));
      const thin = F.deepMm.map((d) => ({ r: F.holeMm / 2, make: (at: Vec3, rise: number): Peg => ({ ...base(at, rise, F.widthMm, Math.floor(2 * (2 * d + rise - F.shorterMm)) / 2), shape: 'round', filament: { holeMm: F.holeMm } }) }));
      // The thinner ones only where none of the others fits anywhere.
      const each = (...kinds: ((room: JointRoom) => Kinds)[]): Peg[] => rooms.flatMap((room, i) => {
        for (const of of kinds) { const made = first(room, of(room), i ? [] : own_); if (made) return made; }
        return [];
      });
      const drop = (list: readonly Peg[]): void => { for (const i of [a, b]) holes[i] = holes[i]!.filter((h) => !list.includes(h.peg)); };
      if (on !== null) {
        const pegs = each((room) => free(thick(room, byHand ? Math.min(want.widthMm ?? Infinity, L.sizes.at(-1)![0]) : L.leastMm), (p) => p));
        if (pegs.length && (byHand || pegs.length === rooms.length)) return { pegs, built: true, turns: false, middle };
        drop(pegs);
        if (byHand) return { pegs: [], built: true, turns: false, middle };
      }
      const loose: Kinds = want.drill ? dowels : hand ? free(want.widthMm !== undefined ? down(want.widthMm, Math.min(want.widthMm, LEAST_DEEP_MM)) : L.sizes.map(([w]) => w)) : standard;
      // Two or three, as far from each other as they fit, all of one size: fewer where there is no room for all.
      // One round pin as wide as was asked for comes before two that are not.
      const several = want.drill && want.widthMm !== undefined && !want.count ? dowels.filter((_, i) => dowels[i]!.r === dowels[0]!.r) : loose;
      if (!thinOnly && rooms[0]) for (let many = want.count ?? (want.drill ? 2 : 1); many > 1; many--) for (const kind of several) for (let inMm = 0; ; inMm += INWARD_MM) {
        // Near the edge a rounded part may be too thin behind the joint: then all of them further in.
        const spots = rooms[0].spread(kind.r, L.wallMm + inMm, many, APART * 2 * kind.r);
        if (!spots) break;
        const made = spots.map((p) => tried(rooms[0]!, kind, p));
        if (made.every((p) => p !== null)) return { pegs: made, built: false, turns: false, middle };
        drop(made.flatMap((p) => p ?? []));
      }
      // One that was asked for is one, also where the parts meet in several places.
      if (want.count) rooms.splice(1);
      if (want.drill) {
        // One round pin on a level face lets the part turn.
        const pegs = each(() => loose);
        return { pegs, built: false, turns: pegs.length === 1 && (pegs[0]!.apartMm ?? 0) <= LEVEL_MM, middle };
      }
      if (hand) return { pegs: each(() => loose), built: false, turns: false, middle };
      const pegs = each(...(thinOnly ? [] : [() => standard]), () => thin), only = pegs.length === 1 ? pegs[0]! : null;
      // One round piece on a level face lets the part turn: two, where there is room for them.
      if (!only?.filament || (only.apartMm ?? 0) > LEVEL_MM) return { pegs, built: false, turns: false, middle };
      const saved = [a, b].map((i) => holes[i]!.filter((h) => h.peg === only));
      drop(pegs);
      // As deep as they go, and then as far apart: a short piece holds less than two that stand a little nearer to each other.
      const pairs: [Flat, Flat][] = [];
      for (let most = F.mostApartMm; most >= F.leastApartMm;) {
        const pair = rooms[0]!.pair(F.holeMm / 2, L.wallMm, F.leastApartMm, most);
        if (!pair) break;
        pairs.push(pair);
        most = Math.hypot(pair[0][0] - pair[1][0], pair[0][1] - pair[1][1]) - NEARER_PAIR_MM;
      }
      for (const kind of thin) for (const pair of pairs) {
        const two = pair.map((p) => tried(rooms[0]!, kind, p)).flatMap((p) => p ?? []);
        if (two.length === 2) return { pegs: two, built: false, turns: false, middle };
        drop(two);
      }
      [a, b].forEach((i, k) => holes[i]!.push(...saved[k]!));
      return { pegs, built: false, turns: true, middle };
    };
    const leaning = (contact: Contact, make: () => PegJoint): PegJoint => {
      const over = layout >= 6 ? options.joints?.(...contact.parts) : undefined;
      // A bit goes straight in: round pins do not lean.
      if (!over?.tiltDeg || over.shared || over.mode === 'dowel') return make();
      const had = holes.map((h) => new Set<unknown>(h)), joint = make(), was = parts.map((_, i) => holes[i]!.filter((h) => !had[i]!.has(h)));
      leans.push(() => done.set(contact, lean(contact, joint, was, over, sizesFor(over.gapMm))));
      return joint;
    };
    /** What each joint put into the parts, so that it can be taken out again. */
    const put = new Map<Contact, Set<unknown>>();
    const noted = (make: () => PegJoint): { joint: PegJoint; made: Set<unknown> } => { const had = new Set<unknown>(holes.flat()), joint = make(); return { joint, made: new Set(holes.flat().filter((h) => !had.has(h))) }; };
    /**
     * Round pins are laid out first where theirs is the larger joint, and have room on most of it; a peg beside them has only its own small
     * face. So where the peg comes out larger without them, or nearer to the middle, it is made first and the pins after it, if they are as large as before.
     */
    const makeWay = (pinned: Contact, beside: Contact): void => {
      const pins = done.get(pinned)!.pins!, was = done.get(beside)!, post = was.posts?.[0];
      if (!post || was.posts!.length > 1 || !beside.parts.some((i) => pinned.parts.includes(i)) || [pinned, beside].some((c) => options.joints?.(...c.parts)?.tiltDeg)) return;
      if (!pins.some((p) => apart(p.at, post.at) < NEAR_PINS_MM)) return;
      const kept = holes.map((h) => [...h]), order_ = [...placed], both_ = [pinned, beside];
      parts.forEach((_, i) => { holes[i] = holes[i]!.filter((h) => !both_.some((c) => put.get(c)!.has(h))); });
      placed.splice(0, placed.length, ...order_.filter((p) => !both_.includes(p.contact)));
      const undo = (): void => { kept.forEach((h, i) => { holes[i] = h; }); placed.splice(0, placed.length, ...order_); };
      const now = noted(() => jointOf(beside, true)), next = now.joint.posts?.[0], size = (p: Post): number => p.widthMm ** 2 * p.lengthMm, off = (p: Post): number => apart(p.at, was.centre);
      if (!next || now.joint.posts!.length > 1 || !(size(next) > 1.01 * size(post) || (size(next) > 0.99 * size(post) && off(next) < off(post) - 1))) return undo();
      const together = parts.map((_, i) => i).filter((i) => group[i] === group[pinned.parts[0]]), then = noted(() => jointOf(pinned, true)), after = then.joint.pins ?? [], whole = (l: readonly Pin[]): number => l.reduce((s, p) => s + p.widthMm ** 2 * p.lengthMm, 0);
      if (after.length !== pins.length || whole(after) < 0.99 * whole(pins) || !comesApart(together, placed, contacts, sliding, undefined, seats)) return undo();
      for (const [c, m] of [[beside, now], [pinned, then]] as const) { done.set(c, m.joint); put.set(c, m.made); }
    };
    /** The way beside that of the cut (`aside`), where the joint opens along it as it has to along that. */
    const besides = ({ parts: [a, b], faces }: Contact): Vec3 | undefined => { const w = pulled(a, b) ? options.aside?.(a, b) : undefined; return w && [w, back(w)].find((v) => !against(faces, v)); };
    // Once all joints are made: how one leans must leave the others a way together too.
    const leans: (() => void)[] = [];
    // Only positions, with no choice by hand, means the joint was automatic.
    const automatic = (c: Contact): boolean => {
      const choice = options.joints?.(...c.parts);
      return !!choice?.shared && Object.keys(choice).length === 1;
    };
    const refill = new Set<Contact>();
    /** `again`: a joint that was made already and taken out. What holds its parts otherwise was looked at then. */
    const jointOf = (contact: Contact, again = false, straight = false): PegJoint => {
      clearOf = clearFor(contact);
      const { parts: [a, b], faces, area } = contact, top = faces[0]!, found = placesOf(contact), joint: PegJoint = { parts: [a, b], centre: top.centre, areaMm2: area, pegs: [], why: null };
      const over = refill.has(contact) ? undefined : options.joints?.(a, b), forced = over?.mode === 'on' || over?.mode === 'filament' || over?.mode === 'dowel', sizes = sizesFor(layout >= 6 ? over?.gapMm : undefined);
      if (layout >= 6 && over?.gapMm !== undefined) joint.gapMm = over.gapMm;
      if (over?.mode === 'off') return { ...joint, why: 'off' };
      // Where the parts lie apart in a flat floor, the way is that of the floor (see `FLOORED`).
      const lies = options.loose?.(a, b) ?? false, beside = besides(contact);
      // Where the part catches straight off, the way beside that is the one it is put on along. `straight`: there was no room for a peg that way.
      const cutWay = beside ? (straight && typeof lies === 'object' ? [lies, back(lies)].find((w) => !against(faces, w)) : beside) ?? contact.out : contact.out;
      const byFaces = found.length ? { ...top, way: found[0]!.way } : layout >= 3 && top.floor && floored(contact) ? { ...top, way: top.floor } : top;
      // A flat face may lean from the way its part comes off: the walls round it then stand in the way of pegs square to it.
      const comes = (!found.length || pulled(a, b)) && typeof lies === 'object' && (pulled(a, b) || Math.hypot(...byFaces.way) < 0.5 || against(faces, byFaces.way)) ? (straight ? undefined : beside) ?? [lies, back(lies)].find((w) => !against(faces, w)) : undefined;
      let main = cutWay && !against(faces, cutWay, AGAINST.steep, AGAINST.cut) ? { ...top, way: cutWay } : comes ? { ...byFaces, way: comes } : byFaces;
      if (cutWay && main.way !== cutWay && !clears(a, b, main.way)) main = { ...top, way: cutWay };
      const size = Math.hypot(...main.way) < 0.5 ? undefined : heldOf(contact, main.way);
      if (size) joint.size = size;
      const inSeat = layout >= 11 && options.seats ? options.seats.some(([p, q]) => (p === a && q === b) || (p === b && q === a)) : seated.includes(a) || seated.includes(b);
      if (!forced && (inSeat || walled(contact))) {
        if (layout >= 4 && walled(contact)) join(a, b);
        return { ...joint, why: 'seated' };
      }
      // A part on its own plug, and a third part joined to the same one: they are held already, however large the face between them.
      if (!forced && !again && tied[a] === tied[b] && (sits.has(a) || sits.has(b))) return { ...joint, why: 'held' };
      // In a ring, not every joint needs pegs: only one where the parts meet in a large face.
      if (!forced && !again && tied[a] === tied[b] && !(area >= (sizes.heldMm2 ?? Infinity))) return { ...joint, why: 'held' };
      if (!over && !options.kind && lies) return { ...joint, why: 'plain' };
      // The cut made sure that the part comes off this way.
      if (!found.length && (Math.hypot(...main.way) < 0.5 || (main.way !== cutWay && against(faces, main.way)))) return { ...joint, why: 'around' };
      // Small parts are glued on flat: a peg under one lifts it off the plate, and there is hardly room for one that holds.
      // What a person chooses, for this joint, for all or with the cut, is made all the same (owner, 2026-12-27); the app says that it often prints badly.
      if (layout >= SIZED_FROM && !over && ['peg', 'dowel'].includes(options.kind ?? 'peg') && (!options.shape || options.shape === 'half') && size?.flat && !(layout >= LOOSE_FROM && found.some((q) => q.asked))) {
        unite(tied, a, b);
        return { ...joint, why: 'small', ...(main.flat > SNUG_FLAT && { prints: 'flat' as const }) };
      }
      // Only cut pieces of filament, in both parts (owner, 2026-12-27: "so there's no need to print the pegs or pins").
      const thin = layout >= LOOSE_FROM && !!sizes.loose && (over ? over.mode : options.kind) === 'filament';
      const drill = layout >= DRILLED_FROM && !!sizes.loose?.round && (over ? over.mode : options.kind) === 'dowel';
      const kind = layout < 5 ? 'peg' : over?.mode === 'pin' || over?.mode === 'taper' ? over.mode : over || options.kind === 'filament' || options.kind === 'dowel' ? 'peg' : options.kind ?? 'peg';
      const mine = parts.map((_, i) => i).filter((i) => group[i] === group[a] || group[i] === group[b]);
      // One made again is looked at once all are back in (`makeWay`): with a joint out, what it held together would count as locked.
      if (!again && !found.length && !comesApart(mine, [...placed, { contact, way: main.way, pegs: [] }], contacts, sliding, undefined, seats)) return { ...joint, why: group[a] === group[b] && !forced ? 'held' : 'lock' };
      if (kind !== 'peg') {
        const made = builtIn(contact, main, kind, over?.on ?? (kind === 'pin' && carrier(a, b, main.way) ? carrier(a, b, main.way)! : volumeOf(parts[a]!) >= volumeOf(parts[b]!) ? a : b), over ?? {}, sizes, joint.centre);
        if (made && typeof made !== 'string') {
          placed.push({ contact, way: made.way, pegs: [] });
          join(a, b);
          const { widthMm, depthMm, taper: asked, count, betweenMm, at } = over ?? {}, got = made.pins?.[0], second = made.pins?.[1], t = made.taper?.shape;
          const mid = got && along(got.at, along(second?.at ?? got.at, got.at, -1), 0.5), place = made.taper?.place ?? (mid && placeFrom(joint.centre, mid, main.way)), far = got && second ? apart(got.at, second.at) : undefined;
          const smaller: Smaller = { ...(count && count > 1 && got && !second && { count: 2 as const }), ...(betweenMm !== undefined && far !== undefined && Math.abs(far - betweenMm) > NOT_THERE_MM && { betweenMm }), ...missed(at, place), ...(widthMm !== undefined && got && got.widthMm < widthMm - 1e-6 && { widthMm }), ...(depthMm !== undefined && got && got.lengthMm < depthMm - 1e-6 && { depthMm }), ...(t && asked?.heightMm !== undefined && t.heightMm < asked.heightMm - 1e-6 && { depthMm: asked.heightMm }), ...(t && asked?.coverShare !== undefined && t.coverShare < asked.coverShare - 1e-6 && { coverShare: asked.coverShare }) };
          return { ...joint, ...(made.pins && { pins: made.pins }), ...(made.taper && { taper: made.taper }), ...(Object.keys(smaller).length && { smaller }), ...(place && { place: { at: place, ...(far !== undefined && { betweenMm: far }) } }) };
        }
        return { ...joint, why: made ?? 'no-room' };
      }
      const want: Want = thin ? { shape: 'square' } : { shape: drill ? 'square' : over?.shape ?? options.shape ?? 'square', ...(drill && { drill, ...(over?.pivot && { pivot: true }) }), ...(over?.widthMm !== undefined && { widthMm: over.widthMm }), ...(over?.depthMm !== undefined && { depthMm: over.depthMm }), ...(drill && over?.pivot ? { count: 1 as const } : over?.count && { count: over.count }) };
      const fits = (peg: Peg, floor?: Vec3): boolean => {
        const { gapMm: g, endGapMm: e, wallMm: w, mouthMm: m } = sizes, room = own(prism(engine, peg, g + w, e + w, m, sizes.edge, w));
        for (const i of [a, b]) for (const { solid: s, block = s } of holes[i]!) if (meet(room, block) && both(room, block) > 1e-6) return false;
        // The two parts together have to fill the hole and the wall around it.
        if (!filled([a, b], room, floor ?? peg.way, floor ? peg.apartMm ?? 0 : 0)) return false;
        const solid = own(prism(engine, peg, g, e, m, sizes.edge));
        for (const i of [a, b]) holes[i]!.push({ peg, solid });
        return true;
      };
      if (over?.shared) {
        // A child may touch the same face elsewhere. Require material on both sides
        // here, then check the complete hole, end clearance and wall together.
        for (const original of over.shared) {
          const peg = dot(original.way, main.way) < 0 ? { ...original, way: back(original.way) } : original;
          if (sizes.loose && (peg.sized || peg.drill || peg.filament || peg.roomMm !== undefined)) {
            if (fitsAcross(peg, [a, b], sizes)) joint.pegs.push(peg);
            else if (fullWall && over.widthMm && !peg.sized && !peg.drill && !peg.filament && fitsAcross(peg, [a, b], sizes, undefined, true)) {
              // Keep the saved centers. Only compensate for the extra width at the mouth.
              const least = Math.max(LEAST_DEEP_MM, peg.widthMm - HAND_STEP_MM * Math.ceil(2 * sizes.mouthMm / HAND_STEP_MM));
              for (const widthMm of down(peg.widthMm, least).slice(1)) {
                const smaller = { ...peg, widthMm };
                if (!fitsAcross(smaller, [a, b], sizes)) continue;
                joint.pegs.push(smaller);
                joint.smaller = { widthMm: over.widthMm };
                break;
              }
            }
          } else if (fits(peg, main.way)) joint.pegs.push(peg);
        }
        if (!joint.pegs.length) return { ...joint, why: automatic(contact) ? 'no-room' : 'off' };
        placed.push({ contact, way: joint.pegs[0]!.way, pegs: joint.pegs });
        join(a, b);
        return joint;
      }
      const drop = (peg: Peg): void => { for (const i of [a, b]) holes[i] = holes[i]!.filter((h) => h.peg !== peg); };
      // A flat face, where a plane cut the two apart: one large peg in its middle. Else small ones, where the face has room. Two
      // parts that meet in several faces, the halves of a ring, get one for each.
      // The connectors of a large part grow with it.
      const k = size && sizes.glued ? growth(size.acrossMm, sizes.glued) : 1, big = sizes.big && k > 1 ? { ...sizes.big, mostMm: sizes.big.mostMm * k, stepMm: sizes.big.stepMm * k, mostDeepMm: sizes.big.mostDeepMm * k } : sizes.big;
      const plain = layout < 5 ? undefined : sizes.plain && k > 1 ? { ...sizes.plain, mostMm: sizes.plain.mostMm * k, mostDeepMm: sizes.plain.mostDeepMm * k } : sizes.plain, grown = k > 1 ? { ...sizes, big, widthsMm: sizes.widthsMm.map((w) => w * k) } : sizes;
      const placedHere = layout >= LOOSE_FROM && !!sizes.loose && (want.shape === 'square' || want.shape === 'half'), magnets = (options.held ?? []).some((h) => h.includes(a) && h.includes(b)), large = volumeOf(parts[a]!) >= volumeOf(parts[b]!) ? a : b;
      let carries: number | null = null;
      if (placedHere) {
        // Two parts that meet in several places go together one way: that between their faces, where none is in the way of it.
        const all = unit(faces.reduce((s, f) => along(s, f.way, f.area), [0, 0, 0] as Vec3));
        if (!found.length && main.way !== cutWay && faces.length > 1 && !(main.way === top.floor) && !against(faces, all) && (!cutWay || clears(a, b, all))) main = { ...main, way: all };
        const byHand = over?.loose === false || (over?.loose === undefined && over?.on !== undefined), onto = magnets || thin || drill || lies || want.shape === 'half' || (want.count ?? 1) > 1 || over?.loose ? null : byHand ? over?.on ?? carrier(a, b, main.way) ?? large : stands(a, b, main.way);
        // A joint with room for a printed peg says so, where filament was chosen: that one holds more.
        if (thin && !size?.flat) {
          const printed = inMiddle(contact, main.way, found, want, null, false, k, sizes).pegs;
          if (printed.some((p) => !p.filament)) joint.roomy = true;
          printed.forEach(drop);
        }
        let made = inMiddle(contact, main.way, found, want, onto, byHand, k, sizes, thin);
        // Another way out of the two that the faces leave open may have the room that the one of the cut has not.
        if (!made.pegs.length && main.way === cutWay) for (const way of [byFaces.way, ...found.map((q) => q.way), all]) {
          if (Math.hypot(...way) < 0.5 || dot(way, cutWay) > ALIKE || against(faces, way) || !comesApart(mine, [...placed, { contact, way, pegs: [] }], contacts, sliding) || !clears(a, b, way)) continue;
          const other = inMiddle(contact, way, found, want, onto === null || byHand || magnets ? onto : stands(a, b, way), byHand, k, sizes, thin);
          if (!other.pegs.length) continue;
          made = other;
          main = { ...main, way };
          break;
        }
        joint.pegs = made.pegs;
        // What is moved by hand is measured from that middle too.
        if (made.middle) { const { right, up } = acrossOf(main.way); joint.centre = along(along(joint.centre, right, made.middle[0] - dot(joint.centre, right)), up, made.middle[1] - dot(joint.centre, up)); }
        if (made.built) carries = onto;
        // Beside a magnet one pin is enough: the two keep the part from turning.
        if (made.turns && !(drill && magnets)) joint.turns = true;
      }
      if (!placedHere) for (const f of faces.slice(0, want.count ? 1 : 3)) joint.pegs.push(...pegsIn(f, main.way, [a, b].map((i) => ({ part: parts[i]!, other: tree(i === a ? b : a), taken: holes[i]!.map((h) => h.peg) })), grown, fits, drop, !!big && f.flat >= big.flat, want, touchMm, plain, !!comes && pulled(a, b)));
      // From layout 5 on a peg is part of one of the two, but beside a magnet, where the parts come apart again.
      const merge = layout >= 5 && !lies && !drill && !(over?.count && over.count > 1) && !!sizes.post && want.shape === 'square' && !magnets;
      const on = placedHere ? (sizes.post ? carries : null) : !merge ? null : over?.on ?? carrier(a, b, main.way);
      let tight = false, snug = false;
      /** The parts of the joint near its face, once. */
      let cropped: Map<number, Manifold> | null = null;
      const cropOf = (i: number): Manifold => {
        if (!cropped) {
          const from = main.spots.reduce((m, s) => m.map((v, k) => Math.min(v, s.at[k]!)) as Vec3, [Infinity, Infinity, Infinity] as Vec3).map((v) => v - 15) as Vec3, to = main.spots.reduce((m, s) => m.map((v, k) => Math.max(v, s.at[k]!)) as Vec3, [-Infinity, -Infinity, -Infinity] as Vec3).map((v) => v + 15) as Vec3;
          const block = own(own(engine.Manifold.cube([0, 1, 2].map((k) => to[k]! - from[k]!) as Vec3)).translate(from));
          cropped = new Map([a, b].map((q) => [q, own(engine.Manifold.union(bodies(q).bodies.filter((r) => near(r.part, block)).map((r) => own(r.solid().intersect(block)))))]));
        }
        return cropped.get(i)!;
      };
      /** Of one that `snugPlace` found: its hole with the wall along its own outline, and a shoulder round its foot. */
      const fitsSnug = (p: Peg): boolean => {
        const { small, rootMm } = sizes.post!, into = on === a ? b : a, way = on === a ? p.way : back(p.way), gap = p.apartMm ?? 0, foot = along(p.at, way, -gap / 2), long = (p.lengthMm - gap) / 2, { gapMm: g, endGapMm: e, mouthMm: m, edge } = sizes;
        const free = (i: number, solid: Manifold): boolean => !holes[i]!.some(({ solid: s, block = s }) => meet(solid, block) && both(solid, block) > 1e-6) && both(cropOf(i), solid) >= solid.volume() * (1 - 1e-4);
        const bar = (wider: number, from: number, to: number): Manifold => own(prism(engine, { at: along(foot, way, (from + to) / 2), way, side: p.side, widthMm: p.widthMm, lengthMm: to - from }, wider, 0, 0, edge));
        if (!free(on!, bar(small.snug!.footMm, -rootMm, -SKIN_MM)) || !free(into, bar(g + small.wallMm, gap + SKIN_MM, gap + long + e + small.wallMm))) return false;
        for (const i of [a, b]) holes[i]!.push({ peg: p, solid: own(prism(engine, p, g, e, m, edge)) });
        return true;
      };
      if (!placedHere && !joint.pegs.length && merge && sizes.pin && (!want.widthMm || layout >= 6)) {
        // A small face: only the hole needs a wall round it, and what carries the peg does not.
        const { small } = sizes.post!, onto = on ?? a, room = { parts, pair: [a, b] as const, trees: tree, taken: parts.map((_, i) => (i === a || i === b ? holes[i]!.map((h) => meshOf(h.block ?? h.solid)) : [])), inside, gapMm: sizes.gapMm, endGapMm: sizes.endGapMm, mouthMm: sizes.mouthMm };
        const smalls = want.widthMm ? down(Math.min(want.widthMm, small.widthsMm[0]!), Math.min(want.widthMm, small.widthsMm.at(-1)!)) : small.widthsMm, short = layout >= 6 && want.depthMm ? down(want.depthMm, Math.min(LEAST_DEEP_MM, want.depthMm)) : null;
        const pinOf = (longMm: readonly number[]): Pin | undefined => pinsIn(engine, own, room, onto, { ...sizes.pin!, widthsMm: smalls.map((w) => 2 * cornerOf(w, 0, sizes.edge)), longMm, wallMm: small.wallMm, spareMm: 0, apart: Infinity })[0];
        // Shorter only when it was asked for by hand, as in the back of a thin eye.
        const pin = on === null ? undefined : pinOf(short ?? small.longMm) ?? (forced ? pinOf(small.shortMm) : undefined);
        if (pin) {
          tight = true;
          const widthMm = smalls.find((w) => Math.abs(2 * cornerOf(w, 0, sizes.edge) - pin.widthMm) < 1e-6)!, way = onto === a ? pin.way : back(pin.way);
          const peg: Peg = { at: along(pin.at, pin.way, pin.apartMm / 2), way, side: unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), widthMm, lengthMm: 2 * pin.lengthMm + pin.apartMm, ...(pin.apartMm && { apartMm: pin.apartMm }) };
          for (const i of [a, b]) holes[i]!.push({ peg, solid: own(prism(engine, peg, sizes.gapMm, sizes.endGapMm, sizes.mouthMm, sizes.edge)) });
          joint.pegs.push(peg);
        }
      }
      // A small flat face once more by the outline of a square peg, also where the plain one is as narrow as they come. Not where it is to lean: that needs the round room.
      const snugly = !placedHere && layout >= 8 && merge && on !== null && main.flat > SNUG_FLAT && !over?.tiltDeg && (!joint.pegs.length || tight || (!want.widthMm && !want.depthMm && joint.pegs.length === 1 && joint.pegs[0]!.widthMm <= (big?.leastMm ?? 0))) ? sizes.post!.small : undefined;
      if (snugly?.snug) {
        const snugSizes = snugly.snug, widest = snugSizes.widthsMm[0]!, least = snugSizes.widthsMm.at(-1)!;
        const had = joint.pegs[0], first = main.spots.reduce((m, s) => (apart(s.at, main.centre) < apart(m.at, main.centre) ? s : m)).at, apartMm = Math.max(0, across(tree(b), first, main.way, touchMm)), out = on === a ? main.way : back(main.way), gap = apartMm < TOUCH_MM ? 0 : apartMm;
        const widthsMm = (want.widthMm ? down(Math.min(want.widthMm, widest), Math.min(want.widthMm, least)) : snugSizes.widthsMm).filter((w) => !had || w > had.widthMm);
        const was = [a, b].map((i) => [i, holes[i]!.filter((h) => h.peg === had)] as const);
        if (had) drop(had);
        const pegOf = (p: SnugPlace): Peg => ({ at: along(p.at, out, gap / 2), way: main.way, side: p.side, widthMm: p.widthMm, lengthMm: 2 * p.lengthMm + gap, ...(gap && { apartMm: gap }) });
        let peg: Peg | null = null;
        const found = widthsMm.length > 0 && snugPlace(own, { on: cropOf(on!), into: cropOf(on === a ? b : a), at: on === a ? first : along(first, main.way, gap), way: out, apartMm: gap, lengthsMm: want.depthMm ? down(want.depthMm, Math.min(LEAST_DEEP_MM, want.depthMm)) : snugly.longMm, rootMm: sizes.post!.rootMm, gapMm: sizes.gapMm, endGapMm: sizes.endGapMm, wallMm: snugly.wallMm, edge: sizes.edge }, { ...snugSizes, widthsMm }, (p) => fitsSnug((peg = pegOf(p))));
        if (found && peg) { joint.pegs = [peg]; tight = snug = true; }
        else for (const [i, list] of was) holes[i]!.push(...list);
      }
      if (!joint.pegs.length) return { ...joint, why: 'no-room' };
      placed.push({ contact, way: main.way, pegs: joint.pegs });
      join(a, b);
      /** Of a small one, as `pinsIn` found it: a wall round it on every side, whichever way it is turned. */
      const fitsTight = (p: Peg): boolean => {
        const into = on === a ? b : a, way = on === a ? p.way : back(p.way), gap = p.apartMm ?? 0, at = along(p.at, way, -gap / 2), r = cornerOf(p.widthMm, 0, sizes.edge) + sizes.post!.small.wallMm, from = sizes.pin!.flatMm + SKIN_MM, long = (p.lengthMm - gap) / 2, side = sideOf(way);
        if (!inside(on!, own(roundOf(engine, at, way, side, r, -sizes.post!.rootMm - sizes.post!.small.wallMm, -from))) || !inside(into, own(roundOf(engine, at, way, side, r + sizes.gapMm, gap + from, gap + long + sizes.endGapMm + sizes.post!.small.wallMm)))) return false;
        for (const i of [a, b]) holes[i]!.push({ peg: p, solid: own(prism(engine, p, sizes.gapMm, sizes.endGapMm, sizes.mouthMm, sizes.edge)) });
        return true;
      };
      const fitting = (p: Peg): boolean => (placedHere ? fitsAcross(p, [a, b], sizes) : snug ? fitsSnug(p) : tight ? fitsTight(p) : fits(p, p.apartMm ? main.way : undefined)), square = want.shape === 'square' && !want.drill, alone = joint.pegs.length === 1, hand = layout >= 6 ? over : undefined;
      /** Turned and moved as chosen by hand; as near as it fits. */
      const tune = (hand?.turnDeg !== undefined && square) || (hand?.at && alone) ? (peg: Peg): Peg => {
        const put = (find: () => Peg | null): void => {
          const was = [a, b].map((i) => [i, holes[i]!.filter((h) => h.peg === peg)] as const);
          drop(peg);
          const found = find();
          if (found && fitting(found)) peg = found;
          else for (const [i, list] of was) holes[i]!.push(...list);
        };
        const could = (p: Peg): Peg | null => { if (!fitting(p)) return null; drop(p); return p; }, { right, up } = acrossOf(peg.way);
        if (hand?.turnDeg !== undefined && square) {
          const turn = (hand.turnDeg * Math.PI) / 180, side = along(along([0, 0, 0], right, Math.cos(turn)), up, Math.sin(turn));
          put(() => down(peg.widthMm, 0.6 * peg.widthMm).reduce<Peg | null>((m, widthMm) => m ?? could({ ...peg, side, widthMm }), null));
        }
        if (hand?.at && alone) {
          const [x, y] = placeFrom(joint.centre, peg.at, peg.way), from = peg, dx = hand.at[0] - x, dy = hand.at[1] - y;
          // On a face that is not level it follows the face; off the face there is no place.
          const high = (p: Vec3): number | null => {
            let near = 1.5, h: number | null = null;
            for (const s of main.spots) { const d = along(s.at, p, -1), z = dot(d, peg.way), off = Math.hypot(...along(d, peg.way, -z)); if (off < near) { near = off; h = dot(s.at, peg.way); } }
            return h;
          };
          const level = main.flat > 0.999, start = level ? 0 : high(peg.at);
          put(() => (start === null ? null : furthestOut(Math.hypot(dx, dy), (t) => {
            const to = along(along(from.at, right, t * dx), up, t * dy), h = level ? 0 : high(to);
            return h === null ? null : could({ ...from, at: along(to, from.way, h - start) });
          })));
        }
        return peg;
      } : null;
      const posts = on === null ? undefined : fuse(joint.pegs, a, b, on, (p) => (placedHere ? fitsAcross(p, [a, b], sizes) : fits(p, p.apartMm ? main.way : undefined)), drop, tune, hand?.turnDeg !== undefined && square);
      if (!posts && tune) joint.pegs = joint.pegs.map(tune);
      // What was asked for by hand and could not be had.
      const loose = joint.pegs[0]!, first = posts?.[0] ?? { ...loose, lengthMm: (loose.lengthMm - (loose.apartMm ?? 0)) / 2 }, place = alone ? placeFrom(joint.centre, first.at, first.way) : undefined, turnDeg = square ? turnOf(first.side, first.way) : undefined;
      const off = hand?.turnDeg !== undefined && turnDeg !== undefined ? Math.abs(hand.turnDeg - turnDeg - 90 * Math.round((hand.turnDeg - turnDeg) / 90)) : 0;
      const smaller: Smaller = { ...(want.count && want.count > joint.pegs.length && { count: want.count as 2 | 3 }), ...(want.widthMm !== undefined && first.widthMm < want.widthMm - 1e-6 && { widthMm: want.widthMm }), ...(want.depthMm !== undefined && first.lengthMm < want.depthMm - 1e-6 && { depthMm: want.depthMm }), ...missed(alone ? hand?.at : undefined, place), ...(off > 0.5 && { turnDeg: hand!.turnDeg! }) };
      return { ...joint, ...(Object.keys(smaller).length && { smaller }), ...(place && { place: { at: place, ...(turnDeg !== undefined && { turnDeg }) } }), ...(posts && { posts, pegs: [] }) };
    };
    const free = order.filter((c) => !fast.has(c) && !c.parts.some((i) => shut.has(i)));
    // Reserve the old holes before looking for room on the new cut.
    const shared = (c: Contact): boolean => !!options.joints?.(...c.parts)?.shared;
    const inherited = free.filter(shared);
    for (const c of order) if (!fast.has(c) && c.parts.some((i) => shut.has(i)) && walled(c)) join(...c.parts);
    const makeJoint = (contact: Contact): PegJoint => {
      let { joint, made } = noted(() => leaning(contact, () => jointOf(contact)));
      if (clearFor(contact) && !holdsBy(joint)) {
        nearer.add(contact);
        ({ joint, made } = noted(() => leaning(contact, () => jointOf(contact))));
      }
      if ((joint.why === 'no-room' || joint.why === 'lock') && besides(contact)) ({ joint, made } = noted(() => leaning(contact, () => jointOf(contact, false, true))));
      put.set(contact, made);
      return joint;
    };
    const done = new Map<Contact, PegJoint>();
    // Reserve every inherited hole on both parts before filling an empty face.
    for (const c of inherited) {
      const joint = makeJoint(c);
      if (automatic(c) && !holdsBy(joint)) refill.add(c);
      else done.set(c, joint);
    }
    for (const c of refill) done.set(c, makeJoint(c));
    for (const c of free) if (!done.has(c)) done.set(c, makeJoint(c));
    if (layout >= 8) for (const pinned of free) if (done.get(pinned)!.pins) for (const beside of free) makeWay(pinned, beside);
    leans.forEach((f) => f());
    const lockedOut = (c: Contact): PegJoint => ({ parts: c.parts, centre: c.faces[0]!.centre, areaMm2: c.area, pegs: [], why: walled(c) ? 'seated' : tied[c.parts[0]] === tied[c.parts[1]] ? 'held' : 'locked' });
    const holds = (j: PegJoint): boolean => holdsBy(j) || j.why === 'seated';
    // Rotate the whole smaller part about the final pin, including off-center and tilted pins.
    const canTurn = (moving: number, fixed: number, { at, way }: Peg): boolean => {
      // Rotation cannot cross a separating plane normal to the pin.
      const axis = way.findIndex((v) => Math.abs(v) === 1);
      if (axis >= 0 && way.every((v, k) => k === axis || !v)) {
        const a = boundsOf(parts[moving]!), b = boundsOf(parts[fixed]!);
        if (a[axis]! >= b[axis + 3]! || b[axis]! >= a[axis + 3]!) return true;
      }
      const trials = [-0.1, 0.1].map((deg) => {
        const r = way.map((v) => v * deg * Math.PI / 180) as Vec3;
        const x = turned(r, [1, 0, 0]), y = turned(r, [0, 1, 0]), z = turned(r, [0, 0, 1]);
        const shift = along(at, turned(r, at), -1);
        let overlap = 0;
        for (const b of bodies(moving).bodies) {
          const moved = own(b.solid().transform([...x, 0, ...y, 0, ...z, 0, ...shift, 1]));
          for (const q of bodies(fixed).bodies) if (meet(moved, q.solid())) overlap += both(moved, q.solid());
        }
        return overlap <= OUT_MM3;
      });
      return trials.every(Boolean);
    };
    const joints = [...contacts.map((c): PegJoint => {
      const { turns, blockedBy: previousBlock, ...j } = fast.get(c) ?? done.get(c) ?? lockedOut(c), prints = layout >= SIZED_FROM && !beside?.is(...c.parts) ? printsOf(j) : undefined, less = volumeOf(parts[j.parts[0]]!) <= volumeOf(parts[j.parts[1]]!) ? j.parts[0] : j.parts[1];
      // Another joint of the same part keeps it from turning.
      const trial = (turns || previousBlock !== undefined) && j.pegs.length === 1;
      const other = trial && contacts.find((q) => q !== c && q.parts.includes(less) && holds(fast.get(q) ?? done.get(q) ?? lockedOut(q)));
      const fixed = j.parts[0] === less ? j.parts[1] : j.parts[0];
      const blockedBy = other ? other.parts.find((i) => i !== less) : trial && !canTurn(less, fixed, j.pegs[0]!) ? fixed : undefined;
      return { ...j, ...(blockedBy !== undefined ? { blockedBy } : trial && { turns: true as const }), ...(prints && { prints }) };
    }), ...beyond];
    const out = options.dry ? [...asGiven] : asGiven.map((p, i): Local => {
      if (!holes[i]!.length) return p;
      const { bodies: list, originalId } = bodies(i), tool = own(engine.Manifold.union(holes[i]!.filter((h) => !h.add).map((h) => h.solid))), adds = holes[i]!.filter((h) => h.add).map((h) => h.solid);
      // Each pin goes onto the body its foot is in.
      const home = adds.map((m) => list.reduce((best, b, k) => { const v = near(b.part, m) ? both(b.solid(), m) : 0; return v > best.v ? { k, v } : best; }, { k: 0, v: 0 }).k);
      const made = concat(list.map((b, k) => {
        const mine = adds.filter((_, n) => home[n] === k), holed = near(b.part, tool);
        if (!mine.length && !holed) return b.part;
        const less = holed ? own(b.solid().subtract(tool)) : b.solid();
        return read(mine.length ? own(less.add(own(engine.Manifold.union(mine)))) : less, originalId);
      }));
      const mesh = { ...made, source: made.source.map((s) => (s < 0 ? -1 : p.source[s]!)) };
      if (!checkMesh(engine, mesh).ready) throw new MeshError('cut-failed', 'The pegs and pins did not pass their checks. The parts are unchanged.');
      return mesh;
    });
    return { parts: out, joints };
  });
}

type Own = <T extends Manifold>(m: T) => T;
export interface Leaning { add?: { on: number; solid: Manifold }; holes: { into: number; solid: Manifold }[]; free: { part: number; solid: Manifold }[] }
/** A loose peg that leans: it has no foot, so the whole of it is turned about its middle. */
function swung(p: Peg, tilt: Tilt): Peg {
  const way = axisOf({ way: p.way, tilt }), axis = cross(p.way, way), l = Math.hypot(...axis);
  if (l < 1e-9) return p;
  const k = unit(axis), c = dot(p.way, way), s = p.side, side = along(along([s[0] * c, s[1] * c, s[2] * c], cross(k, s), l), k, dot(k, s) * (1 - c));
  return { ...p, way, side: unit(side), ...(p.apartMm && { apartMm: p.apartMm / c, lengthMm: p.lengthMm - p.apartMm + p.apartMm / c }) };
}
/** The room round a peg: round a piece of filament that of its own holes. */
function roomOf(p: Peg, { gapMm, endGapMm, mouthMm }: Pick<PegSizes, 'gapMm' | 'endGapMm' | 'mouthMm'>): Pick<PegSizes, 'gapMm' | 'endGapMm' | 'mouthMm'> {
  if (p.drill) return { gapMm: 0, endGapMm: p.drill.endMm, mouthMm: 0 };
  if (p.filament) return { gapMm: (p.filament.holeMm - p.widthMm) / 2, endGapMm: 0.25, mouthMm: 0 };
  return p.roomMm === undefined ? { gapMm, endGapMm, mouthMm } : { gapMm: p.roomMm, endGapMm: Math.max(endGapMm, p.roomMm), mouthMm };
}
/** What the next bit takes off the wall round the hole of a round pin, mm. */
const drillOut = (p: Peg): number => (p.drill ? (p.drill.nextMm - p.widthMm) / 2 : 0);
/** The wall round the hole of a loose peg, mm. */
const wallOf = (p: Peg, L: NonNullable<PegSizes['loose']>): number => (p.pivot && L.round ? L.round.pivot.wallMm : L.wallMm);
/** The hole of a round pin once the next bit went through it; null for all that is not drilled. */
const drilledOut = (engine: Engine, own: Own, p: Peg, sizes: PegSizes): Manifold | null => (drillOut(p) > 0 ? own(prism(engine, { ...p, widthMm: p.drill!.nextMm }, 0, p.drill!.endMm, 0, sizes.edge)) : null);
/** What pockets for magnets keep their wall from (`magnetParts`): the holes of connectors that are there already, those of round pins as wide as the next bit makes them. */
export const keptBlocks = (engine: Engine, own: Own, joints: readonly PegJoint[], sizes: PegSizes): { into: number; solid: Manifold }[] => joints.flatMap((j) => keptSolids(engine, own, j, sizes, 0)).flatMap(({ peg, holes }) => { const wide = drilledOut(engine, own, peg, sizes); return holes.map((h) => ({ into: h.into, solid: wide ?? h.solid })); });
/** So far from its middle a loose peg that leans, with its wall, is not in one part alone. */
const rimOf = (p: Peg, gapMm: number, wall: number, edge: number, tilt: Tilt | undefined): number => (p.apartMm ?? 0) / 2 + SKIN_MM + (cornerOf(p.widthMm, gapMm + wall, edge) + wall) * Math.tan(((tilt?.deg ?? 0) * Math.PI) / 180);
function looseSolids(engine: Engine, own: Own, p: Peg, sizes: PegSizes, [a, b]: readonly [number, number], wall: number, tilt: Tilt | undefined): Leaning {
  wall += drillOut(p);
  const { edge } = sizes, { gapMm, endGapMm, mouthMm } = roomOf(p, sizes), solid = own(prism(engine, p, gapMm, endGapMm, mouthMm, edge)), { pointed: _, ...flat } = p, room = own(prism(engine, flat, gapMm + wall, endGapMm + wall, 0, edge));
  // Beside the slanted face there is less than all of it on either side.
  const from = rimOf(p, gapMm, wall, edge, tilt), over = (part: number, way: Vec3) => ({ part, solid: own(room.trimByPlane(way, dot(p.at, way) + from)) });
  return { holes: [a, b].map((into) => ({ into, solid })), free: [over(b, p.way), over(a, back(p.way))].filter((f) => f.solid.volume() > 1e-6) };
}
/** How a connector that leans is made: what is put on its own part, its holes, and what has to be free for them with the wall round it. */
function connectorSolids(engine: Engine, own: Own, c: Post | Pin | Taper, sizes: PegSizes, wall: number): Leaning | null {
  const { gapMm, endGapMm, edge } = sizes, tilt = c.tilt, cos = cosOf(tilt), off = (sizes.pin?.flatMm ?? 0) + SKIN_MM;
  if ('face' in c) return withSections((keep) => {
    const foot = sizes.taper && footOf(engine, c, sizes.taper, keep), T = sizes.taper!;
    // Leaning over it is narrower across its axis, and its walls may meet sooner.
    if (foot && c.even && tilt?.deg && highestLeaning(foot, c.face, c.shape.taperDeg, c.apartMm, tilt, T, keep) < c.shape.heightMm - 1e-6) return null;
    const s = foot && plugSolids(engine, own, foot, c.face, c.shape, c.apartMm, endGapMm, T, tilt, !!c.even, keep);
    return s ? { add: { on: c.on, solid: s.add }, holes: [{ into: c.into, solid: s.hole }], free: [{ part: c.on, solid: s.foot }, { part: c.into, solid: s.room }] } : null;
  });
  const lies = (m: Manifold, at: Vec3): Manifold => leaned(own, m, at, c.way, tilt);
  /** What is over a height above the face, or under it. */
  const over = (m: Manifold, at: Vec3, from: number, sign: 1 | -1 = 1): Manifold => own(m.trimByPlane(sign > 0 ? c.way : back(c.way), sign * dot(at, c.way) + from));
  const far = c.apartMm / cos;
  if (!('side' in c)) {
    // A round pin.
    const pin = { ...sizes.pin!, rootMm: sizes.pin!.rootMm / cos }, p: Pin = { ...c, apartMm: far }, s = pinSolids(engine, own, p, pin, sizes), side = sideOf(c.way), r = c.widthMm / 2 + pin.wallMm;
    return { add: { on: c.on, solid: lies(s.add, c.at) }, holes: [{ into: c.into, solid: lies(s.hole, c.at) }], free: [{ part: c.on, solid: lies(own(roundOf(engine, c.at, c.way, side, r, -pin.rootMm - pin.wallMm, -off)), c.at) }, { part: c.into, solid: lies(own(roundOf(engine, c.at, c.way, side, r + gapMm, far + off, far + c.lengthMm + endGapMm + pin.wallMm)), c.at) }] };
  }
  const p: Post = { ...c, apartMm: far }, root = sizes.post!.rootMm / cos;
  // A wall as thick at its edges as at its sides, and no thicker.
  const round = (m: Manifold, r: number): Manifold => own(m.intersect(own(roundOf(engine, c.at, c.way, sideOf(c.way), cornerOf(c.widthMm, 0, edge) + r, -root - wall - 1, far + c.lengthMm + endGapMm + wall + 1))));
  const foot = own(prism(engine, { at: along(c.at, c.way, -root / 2), way: c.way, side: c.side, widthMm: c.widthMm, lengthMm: root }, wall, wall, 0, edge)), room = own(prism(engine, { at: along(c.at, c.way, far / 2), way: c.way, side: c.side, widthMm: c.widthMm, lengthMm: 2 * c.lengthMm + far }, gapMm + wall, endGapMm + wall, 0, edge));
  return { add: { on: c.on, solid: lies(own(postSolid(engine, p, root, edge)), c.at) }, holes: [{ into: c.into, solid: lies(over(own(postHole(engine, p, sizes)), c.at, -0.5), c.at) }], free: [{ part: c.on, solid: lies(over(round(foot, wall), c.at, off, -1), c.at) }, { part: c.into, solid: lies(over(round(room, wall + gapMm), c.at, far + off), c.at) }] };
}

/**
 * The pointed end of the hole of a square peg with `wall` round it, which `free` leaves out: `whole`, and its `tip` by itself, where a thin wall is
 * hardly anything beside all of it. `mid`: half way between the ends of the hole. Null: it has none.
 */
function pointOf(engine: Engine, own: Own, mid: Peg, { gapMm, endGapMm, edge }: PegSizes, wall: number): ((sign: 1 | -1) => { whole: Manifold; tip: Manifold }) | null {
  if (!mid.pointed || (mid.shape && mid.shape !== 'square')) return null;
  // Its sides lean at 45 degrees: with a wall as thick, they end this much further along.
  const { widthMm, lengthMm, at, way } = mid, all = own(prism(engine, mid, gapMm + wall, endGapMm + wall * (Math.SQRT2 - 1), 0, edge)), end = lengthMm / 2 + endGapMm + widthMm / 2 + gapMm - 0.01;
  return (sign) => {
    const w = sign > 0 ? way : back(way), from = dot(at, w), whole = own(own(all.trimByPlane(w, from + lengthMm / 2)).trimByPlane(back(w), -(from + end + wall)));
    return { whole, tip: own(whole.trimByPlane(w, from + end - Math.max(wall, 0.5))) };
  };
}
/**
 * Every connector of a joint by itself, as it is made, with what has to be free for it and `wallMm` round it. `peg`: about where it is, for what is laid out beside it.
 * `round`: what has to be material round it once it is made, in groups that each count by themselves: from the face of the joint on, also where it leans so far that `free` has
 * nothing, and with the pointed end of its hole. `free` stays what it was, as new connectors are laid out by it.
 */
export interface KeptSolid extends Leaning { peg: Peg; round: { part: number; solid: Manifold }[][] }
export function keptSolids(engine: Engine, own: Own, { parts, pegs, posts = [], pins = [], taper, gapMm, tilt, square }: PegJoint, given: PegSizes, wallMm: number): KeptSolid[] {
  const gap = gapMm ?? given.gapMm, sizes = { ...given, gapMm: gap, endGapMm: Math.max(given.endGapMm, gap) };
  const about = (c: { at: Vec3; way: Vec3; widthMm: number; lengthMm: number }): Peg => ({ at: along(c.at, c.way, c.lengthMm / 2), way: c.way, side: sideOf(c.way), widthMm: c.widthMm, lengthMm: c.lengthMm, shape: 'round' });
  /** One that stands upright is made just as it was the first time; `connectorSolids` cuts the foot of its hole off, which is for one that leans. */
  const plain = (c: Post | Pin, made: Leaning): Leaning => {
    if (c.tilt) return made;
    const { add, hole } = 'side' in c ? { add: own(postSolid(engine, c, sizes.post!.rootMm, sizes.edge)), hole: own(postHole(engine, c, sizes)) } : pinSolids(engine, own, c, sizes.pin!, sizes);
    return { ...made, add: { on: c.on, solid: add }, holes: [{ into: c.into, solid: hole }] };
  };
  const pointed = (part: number, ends: { whole: Manifold; tip: Manifold } | undefined, lies = (m: Manifold): Manifold => m): KeptSolid['round'] => (ends ? [[{ part, solid: lies(ends.whole) }], [{ part, solid: lies(ends.tip) }]] : []);
  const roundPost = (c: Post): KeptSolid['round'] => { const far = c.apartMm / cosOf(c.tilt); return pointed(c.into, pointOf(engine, own, { at: along(c.at, c.way, far / 2), way: c.way, side: c.side, widthMm: c.widthMm, lengthMm: 2 * c.lengthMm + far, ...(c.pointed && { pointed: true as const }) }, sizes, wallMm)?.(1), (m) => leaned(own, m, c.at, c.way, c.tilt)); };
  /** Of a loose peg, on both sides of the face, whichever way it goes through that. */
  const roundLoose = (p: Peg): KeptSolid['round'] => {
    const n = tilt?.deg && square ? square : p.way, from = ((p.apartMm ?? 0) / 2) * dot(n, p.way) + SKIN_MM, of = { ...sizes, ...roomOf(p, sizes) }, wall = wallMm + drillOut(p), { pointed: _, ...flat } = p, room = own(prism(engine, flat, of.gapMm + wall, of.endGapMm + wall, 0, sizes.edge)), ends = pointOf(engine, own, p, of, wall);
    const beyond = (m: Manifold, way: Vec3): Manifold => own(m.trimByPlane(way, dot(p.at, way) + from));
    return ([[parts[1], n, 1], [parts[0], back(n), -1]] as const).flatMap(([part, way, sign]) => [[{ part, solid: beyond(room, way) }], ...pointed(part, ends?.(sign), (m) => beyond(m, way))]);
  };
  return [
    ...[...posts.map((c) => ({ c, more: roundPost(c) })), ...pins.map((c) => ({ c, more: [] }))].map(({ c, more }: { c: Post | Pin; more: KeptSolid['round'] }): KeptSolid => { const made = plain(c, connectorSolids(engine, own, c, sizes, wallMm)!); return { ...made, round: [made.free, ...more], peg: about({ ...c, lengthMm: c.apartMm + c.lengthMm }) }; }),
    ...(taper ? [connectorSolids(engine, own, taper, sizes, wallMm)].flatMap((made): KeptSolid[] => (made ? [{ ...made, round: [made.free], peg: about({ at: taper.face.at, way: taper.way, widthMm: 2 * Math.sqrt(taper.areaMm2 / Math.PI), lengthMm: taper.shape.heightMm }) }] : [])) : []),
    ...pegs.map((p): KeptSolid => ({ ...looseSolids(engine, own, p, sizes, parts, wallMm, tilt), round: roundLoose(p), peg: p })),
  ];
}
/** The way a joint comes off part `from`, by any of its connectors. */
function outOf({ parts, pegs, posts = [], pins = [], taper }: PegJoint, from: number): Vec3 {
  const built = posts[0] ?? pins[0] ?? taper;
  if (built) return built.on === from ? axisOf(built) : back(axisOf(built));
  return parts[0] === from ? pegs[0]!.way : back(pegs[0]!.way);
}

/** A place or a distance this near to the one asked for counts as that, mm. */
const NOT_THERE_MM = 0.3;
const missed = (asked: readonly [number, number] | undefined, place: readonly [number, number] | undefined): Pick<Smaller, 'at'> => (asked && place && Math.hypot(asked[0] - place[0], asked[1] - place[1]) > NOT_THERE_MM ? { at: [asked[0], asked[1]] } : {});
/** How far a square peg is turned round its own axis, over -45 and up to 45 degrees: 0 when it stands level. */
export function turnOf(side: Vec3, way: Vec3): number {
  const { right, up } = acrossOf(way), deg = (Math.atan2(dot(side, up), dot(side, right)) * 180) / Math.PI, turn = deg - 90 * Math.round(deg / 90);
  return turn <= -45 + 1e-6 ? turn + 90 : turn;
}

/** Whether a part of the common face stands in the way when the second part moves along `way`. The faces are seen from the first one. */
function against(faces: readonly Face[], way: Vec3, steep: number = AGAINST.steep, share: number = AGAINST.share): boolean {
  let bad = 0, all = 0;
  for (const f of faces) for (const s of f.spots) {
    all += s.area;
    if (dot(s.normal, way) < steep) bad += s.area;
  }
  return bad > share * all;
}
/**
 * Whether parts held by pegs come apart again, and so go together: there is a joint that can be pulled, with all that hangs on each side,
 * and the same is true for both halves. Faces without pegs count too.
 */
/** `slides`: also a part that slides off all its pegs one way (layout 2); 'together': several parts go at once, with all that they carry (layout 13). `seats`: two that sit in each other with no peg, and go together unless that would hold the joint itself. */
function comesApart(parts: readonly number[], placed: readonly Placed[], contacts: readonly Contact[], slides: boolean | 'together' = true, steep: number = AGAINST.steep, seats: readonly (readonly [number, number])[] = []): boolean {
  const mine = placed.filter((j) => j.contact.parts.every((i) => parts.includes(i)));
  if (!mine.length) return true;
  if (slides === 'together') {
    // One part is pulled off another, the way a connector between them goes or the cut took it, and whatever stands in the way or is held by a
    // connector that goes another way comes along. What came off never makes the rest harder, so the first that goes is as good as any.
    const inside = contacts.filter((c) => c.parts.every((i) => parts.includes(i))), pulls = [...mine.map((j) => ({ on: j.contact.parts, way: j.way })), ...inside.flatMap((c) => (c.out ? [{ on: c.parts, way: c.out }] : []))];
    for (const pull of pulls) for (const s of [1, -1]) {
      const w = s === 1 ? pull.way : back(pull.way), moves = new Set([pull.on[s === 1 ? 1 : 0]]), stays = pull.on[s === 1 ? 0 : 1];
      for (let grew = true; grew && !moves.has(stays);) {
        grew = false;
        const onward = ([a, b]: readonly [number, number], free: (out: Vec3) => boolean): void => {
          if (moves.has(a) === moves.has(b) || free(moves.has(b) ? w : back(w))) return;
          moves.add(a).add(b);
          grew = true;
        };
        for (const j of mine) onward(j.contact.parts, (out) => dot(j.way, out) > ALIKE);
        for (const c of inside) onward(c.parts, (out) => (!!c.out && dot(c.out, out) > ALIKE) || !against(c.faces, out, steep));
      }
      if (!moves.has(stays)) return comesApart(parts.filter((i) => moves.has(i)), mine, contacts, slides, steep) && comesApart(parts.filter((i) => !moves.has(i)), mine, contacts, slides, steep);
    }
    return false;
  }
  return mine.some((pull) => {
    const side = new Set([pull.contact.parts[1]]);
    for (let grew = true; grew;) {
      grew = false;
      for (const j of mine) if (j !== pull && side.has(j.contact.parts[0]) !== side.has(j.contact.parts[1])) {
        j.contact.parts.forEach((i) => side.add(i));
        grew = true;
      }
    }
    if (seats.length) {
      // The other side in the same way; what neither pegs nor seats hold stays there as well.
      const rest = new Set([pull.contact.parts[0]]), both = [side, rest], links = [...mine.filter((j) => j !== pull).map((j) => j.contact.parts), ...seats.filter((two) => two.every((i) => parts.includes(i)))];
      for (let grew = !side.has(pull.contact.parts[0]); grew;) {
        grew = false;
        for (const two of links) for (const [n, on] of both.entries()) if (!grew && on.has(two[0]) !== on.has(two[1]) && !two.some((i) => both[1 - n]!.has(i))) { two.forEach((i) => on.add(i)); grew = true; }
      }
    }
    // Pegs all round a ring hold every part on one side: this joint does not come apart by itself.
    if (parts.every((i) => side.has(i))) return false;
    const back: Vec3 = [-pull.way[0], -pull.way[1], -pull.way[2]];
    const free = contacts.every(({ parts: [a, b], faces }) => !parts.includes(a) || !parts.includes(b) || side.has(a) === side.has(b) || !against(faces, side.has(b) ? pull.way : back, steep));
    return free && comesApart(parts.filter((i) => side.has(i)), mine, contacts, slides, steep, seats) && comesApart(parts.filter((i) => !side.has(i)), mine, contacts, slides, steep, seats);
  }) || (slides && parts.some((i) => {
    // Or one part, the last one put on, slides off all its pegs at once: they all point the same way out of it.
    const out = mine.filter((j) => j.contact.parts.includes(i)).map((j): Vec3 => (j.contact.parts[1] === i ? j.way : [-j.way[0], -j.way[1], -j.way[2]]));
    if (!out.length || out.some((w) => dot(w, out[0]!) < 0.999)) return false;
    const w = out[0]!, back: Vec3 = [-w[0], -w[1], -w[2]];
    const free = contacts.every(({ parts: [a, b], faces }) => (a !== i && b !== i) || !parts.includes(a) || !parts.includes(b) || !against(faces, b === i ? w : back, steep));
    return free && comesApart(parts.filter((k) => k !== i), mine, contacts, slides, steep, seats);
  }));
}

function looseSolid(engine: Engine, peg: Peg, sizes: PegSizes): Manifold {
  const { growMm = 0, pointed: _, ...plain } = peg;
  return growMm ? prism(engine, { ...plain, roofMm: peg.roofMm ?? 0.1 * peg.widthMm }, growMm, 0, 0, sizes.edge) : prism(engine, peg, 0, 0, 0, sizes.edge);
}

/** A peg as a solid, where it sits in the parts. */
export function pegMesh(engine: Engine, peg: Peg, sizes: PegSizes): TriMesh {
  // As it is put together: both halves, flat on flat.
  if (peg.drill && sizes.loose?.round) return withSolids((own) => concat([1, -1].map((s): Local => { const m = meshOf(own(pinHalf(engine, peg, sizes.loose!.round!, s as 1 | -1))); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; })));
  return withSolids((own) => meshOf(own(looseSolid(engine, peg, sizes))));
}
/** One half of a round pin where it belongs, its flat side `glueMm` / 2 off the middle on one side or the other. Both ends are slanted, its flat side goes on to them. */
export function pinHalf(engine: Engine, { at, way, side, widthMm, lengthMm, roomMm = 0, growMm = 0 }: Peg, sizes: RoundPinSizes, up: 1 | -1): Manifold {
  const third = cross(way, side), h = lengthMm / 2, tip = sizes.tip * widthMm, off = roomMm - growMm;
  const ring = (offMm: number, z: number): Vec3[] => halfPin(widthMm, offMm, sizes).map(([u, v]) => along(along(along(at, way, z), side, u), third, up * (v + sizes.glueMm / 2)));
  return engine.Manifold.hull([...ring(off + tip, -h), ...ring(off, tip - h), ...ring(off, h - tip), ...ring(off + tip, h)]);
}
/** The holes of the pegs, pins or taper of a joint, each from the face of the part it is in, to be drawn through that part. */
export function holeMeshes(engine: Engine, { parts, pegs, posts = [], pins = [], taper, gapMm, tilt }: PegJoint, given: PegSizes): { into: number; shape: TriMesh }[] {
  const gap = gapMm ?? given.gapMm, sizes = { ...given, gapMm: gap, endGapMm: Math.max(given.endGapMm, gap) };
  return withSolids((own) => {
    const cut = (s: Manifold, at: Vec3, way: Vec3, from: number): TriMesh => meshOf(own(s.trimByPlane(way, dot(at, way) + from)));
    if (tilt && !pegs.length) return [...posts, ...pins, ...(taper ? [taper] : [])].flatMap((c) => (connectorSolids(engine, own, c, sizes, 0)?.holes ?? []).map(({ into, solid }) => ({ into, shape: cut(solid, 'face' in c ? c.face.at : c.at, c.way, c.apartMm) })));
    return [
      ...posts.map((p) => ({ into: p.into, shape: cut(own(postHole(engine, p, sizes)), p.at, p.way, p.apartMm) })),
      ...pegs.flatMap((p) => { const room = roomOf(p, sizes), s = own(prism(engine, p, room.gapMm, room.endGapMm, room.mouthMm, sizes.edge)), half = (p.apartMm ?? 0) / 2; return [{ into: parts[1], shape: cut(s, p.at, p.way, half) }, { into: parts[0], shape: cut(s, p.at, back(p.way), half) }]; }),
      ...(sizes.pin ? pins.map((p) => ({ into: p.into, shape: cut(pinSolids(engine, own, p, sizes.pin!, sizes).hole, p.at, p.way, p.apartMm) })) : []),
      ...(taper && sizes.taper ? [taperShow(engine, taper.face, taper.shape, sizes.taper, taper.apartMm, sizes.endGapMm, taper.shift, undefined, taper.even)?.hole].flatMap((shape) => (shape ? [{ into: taper.into, shape }] : [])) : []),
    ];
  });
}
/** The pegs, pins or taper of a joint that are part of one of its parts, each by itself, to be drawn through that part. */
export function builtMeshes(engine: Engine, { posts = [], pins = [], taper, tilt }: PegJoint, sizes: PegSizes): { on: number; shape: TriMesh }[] {
  if (tilt) return withSolids((own) => [...posts, ...pins, ...(taper ? [taper] : [])].flatMap((c) => { const add = connectorSolids(engine, own, c, sizes, 0)?.add; return add ? [{ on: add.on, shape: meshOf(add.solid) }] : []; }));
  return withSolids((own) => [
    ...posts.map((p) => ({ on: p.on, shape: meshOf(own(postSolid(engine, p, sizes.post?.rootMm ?? 0, sizes.edge))) })),
    ...(sizes.pin ? pins.map((p) => ({ on: p.on, shape: meshOf(pinSolids(engine, own, p, sizes.pin!, sizes).add) })) : []),
    ...(taper && sizes.taper ? [taperShow(engine, taper.face, taper.shape, sizes.taper, taper.apartMm, sizes.endGapMm, taper.shift, undefined, taper.even)?.plug].flatMap((shape) => (shape ? [{ on: taper.on, shape }] : [])) : []),
  ]);
}
/** The roof of its hole prints without support where that goes on to a point; where there is no room for that, it is flat. */
const pointedFirst = ({ pointed: _, ...p }: Peg): Peg[] => (p.filament || p.drill || p.shape === 'half' ? [p] : [{ ...p, pointed: true }, p]);
/** How far the ends of a loose peg are slanted, so that it finds its hole: a fifth of its width, mm. */
const bevelOf = (widthMm: number): number => 0.2 * widthMm;
/** So much thinner than its hole a round pin is printed, on each side: two of one width with other room are two kinds. */
type PegKind = Pick<Peg, 'shape' | 'widthMm' | 'lengthMm' | 'roomMm' | 'growMm' | 'sized' | 'pivot'> & { drill?: unknown; filament?: unknown };
const offOf = (p: PegKind): number => (p.roomMm ?? 0) - (p.growMm ?? 0);
/** A standard size gets one spare. Keep manual sizes and cut filament separate on the sheet too. */
export const samePegKind = (q: PegKind, p: PegKind): boolean => !!q.filament === !!p.filament && (q.shape ?? 'square') === (p.shape ?? 'square') && !!q.drill === !!p.drill && !!q.pivot === !!p.pivot && (!p.drill || Math.abs(offOf(q) - offOf(p)) < 0.005) && !!q.sized === !!p.sized && Math.abs(q.widthMm - p.widthMm) < 0.06 && Math.abs(q.lengthMm - p.lengthMm) < 0.06;
/** The pegs of one size together, but the pieces of filament, the largest first, and how many of each to print: of the few sizes one more than needed. */
export function pegKinds(pegs: readonly Peg[]): { peg: Peg; needed: number; print: number }[] {
  const out: { peg: Peg; needed: number }[] = [];
  for (const p of pegs) {
    if (p.filament) continue;
    const same = out.find(({ peg }) => samePegKind(peg, p));
    if (same) same.needed++;
    else out.push({ peg: p, needed: 1 });
  }
  return out.map((k) => ({ ...k, print: k.needed + Number(!!k.peg.sized) })).sort((a, b) => b.peg.widthMm ** 2 * b.peg.lengthMm - a.peg.widthMm ** 2 * a.peg.lengthMm);
}
/** The pegs to print, with the spares. Pegs laid out before there were any come as they are, one by one. */
export const withSpares = (pegs: readonly Peg[]): Peg[] => (pegs.some((p) => p.sized || p.filament) ? pegKinds(pegs).flatMap(({ peg, print }) => Array.from({ length: print }, () => peg)) : [...pegs]);
/** Pegs side by side, lying on one of their flat sides, ready to print. */
export function pegsToPrint(engine: Engine, pegs: readonly Peg[], sizes: PegSizes): TriMesh {
  const items = pegs.flatMap((peg) => (peg.drill && sizes.loose?.round ? [{ peg, half: true }, { peg, half: true }] : [{ peg, half: false }]));
  const space = 4, wide = Math.max(1, Math.ceil(Math.sqrt(items.length / 2)));
  let x = 0, y = 0, high = 0;
  // Each round pin as its two halves.
  return concat(items.map(({ peg: p, half }, i): Local => {
    if (i && i % wide === 0) {
      x = 0;
      y += high + space;
      high = 0;
    }
    if (half) {
      const R = sizes.loose!.round!, across = p.widthMm - 2 * ((p.roomMm ?? 0) - (p.growMm ?? 0));
      const m = withSolids((own) => meshOf(own(pinHalf(engine, { ...p, at: [x + p.lengthMm / 2, y + across / 2, -R.glueMm / 2], way: [1, 0, 0], side: [0, 1, 0] }, R, 1))));
      x += p.lengthMm + space;
      high = Math.max(high, across);
      return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) };
    }
    // On its flat side, which is the lowest: see `outline`. Across, it reaches as far as its corners.
    const box = shapeBox(p.shape ?? 'square', p.widthMm), grow = p.growMm ?? 0, across = box.across + 2 * grow, low = box.low - grow, top = box.top + grow;
    const flat: Peg = { at: [x + p.lengthMm / 2, y + across / 2, -low], way: [1, 0, 0], side: [0, 1, 0], widthMm: p.widthMm, lengthMm: p.lengthMm, ...(p.roofMm !== undefined && { roofMm: p.roofMm }), ...(p.shape && { shape: p.shape }), ...(grow && { growMm: grow }) }, m = pegMesh(engine, flat, sizes);
    x += p.lengthMm + space;
    high = Math.max(high, across, top - low);
    return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) };
  }));
}

/**
 * A small block with a hole for each gap, marked with one dot more each time, to find out by printing which gap fits. It comes with two pegs
 * that lie beside it. `like`: for pegs or round pins of this thickness, as a joint has them.
 */
export function pegTestPiece(engine: Engine, gapsMm: readonly number[], sizes: PegSizes, like: { kind: 'peg' | 'pin'; widthMm: number } = { kind: 'peg', widthMm: 5 }): TriMesh {
  const { widthMm } = like, more = widthMm - 5, high = 12, apartMm = 14 + more, deepMm = 18 + more, long = apartMm * gapsMm.length, round = like.kind === 'pin' && { shape: 'round' as const };
  return withSolids((own) => {
    const tools = gapsMm.flatMap((gap, i) => {
      const x = (i + 0.5) * apartMm, hole: Peg = { at: [x, 7 + more / 2, 0], way: [0, 0, 1], side: [1, 0, 0], widthMm, lengthMm: 2 * high, ...round };
      const dots = Array.from({ length: i + 1 }, (_, d) => own(own(engine.Manifold.cylinder(2, 0.6, 0.6, 24)).translate([x + (d - i / 2) * 2, deepMm - 3, high - 0.6])));
      return [own(prism(engine, hole, gap, 1, sizes.mouthMm, sizes.edge)), ...dots];
    });
    const block = meshOf(own(own(engine.Manifold.cube([long, deepMm, high])).subtract(own(engine.Manifold.union(tools)))));
    const pegs = pegsToPrint(engine, [0, 1].map((): Peg => ({ at: [0, 0, 0], way: [1, 0, 0], side: [0, 1, 0], widthMm, lengthMm: 20, ...round })), sizes);
    const back = boxOf(pegs, pegs.indices)[4]! + 5, aside = { positions: pegs.positions.map((v, i) => (i % 3 === 1 ? v - back : v)), indices: pegs.indices };
    return concat([block, aside].map((m) => ({ ...m, source: new Int32Array(m.indices.length / 3).fill(-1) })));
  });
}

/** The hole for a peg that is part of its part, as it is made: on both sides of the face. */
export const postHole = (engine: Engine, { at, way, side, widthMm, lengthMm, apartMm, pointed }: Post, { gapMm, endGapMm, mouthMm, edge }: PegSizes): Manifold =>
  prism(engine, { at: along(at, way, apartMm / 2), way, side, widthMm, lengthMm: 2 * lengthMm + apartMm, ...(pointed && { pointed }), ...(apartMm && { apartMm }) }, gapMm, endGapMm, mouthMm, edge);

function meshOf(s: Manifold): TriMesh {
  const m = s.getMesh();
  return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) };
}

/** A half round peg as it is shown before it is made, and its hole in both parts. `at`: its middle. */
export const halfSolids = (engine: Engine, own: <T extends Manifold>(m: T) => T, p: Pick<Peg, 'at' | 'way' | 'side' | 'widthMm' | 'lengthMm' | 'apartMm'>, { gapMm, endGapMm, mouthMm, edge }: PegSizes): { add: Manifold; hole: Manifold } => {
  const peg: Peg = { ...p, shape: 'half', roofMm: HALF_TIP * p.widthMm };
  return { add: own(prism(engine, peg, 0, 0, 0, edge)), hole: own(prism(engine, peg, gapMm, endGapMm, mouthMm, edge)) };
};
/** A round pin as it is shown before it is made, both halves, and its hole in both parts. */
export const drillSolids = (engine: Engine, own: <T extends Manifold>(m: T) => T, p: Pick<Peg, 'at' | 'way' | 'side' | 'widthMm' | 'lengthMm' | 'apartMm' | 'roomMm'>, sizes: PegSizes): { add: Manifold; hole: Manifold } => {
  const R = sizes.loose!.round!, peg: Peg = { ...p, shape: 'round', drill: { nextMm: nextDrill(p.widthMm, R), endMm: R.endMm } };
  return { add: own(engine.Manifold.union(([1, -1] as const).map((up) => own(pinHalf(engine, peg, R, up))))), hole: own(prism(engine, peg, 0, R.endMm, 0, sizes.edge)) };
};
/** A half round one seen from its end, its flat side down. */
export const halfOutline = (widthMm: number): [number, number][] => outline('half', widthMm, 0, false);
/** A square peg with its foot in its own part. */
export const postSolid = (engine: Engine, { at, way, side, widthMm, lengthMm, apartMm }: Post, rootMm: number, edge: number): Manifold =>
  prism(engine, { at: along(at, way, (apartMm + lengthMm - rootMm) / 2), way, side, widthMm, lengthMm: apartMm + lengthMm + rootMm }, 0, 0, 0, edge);

/** The shape of a peg, wider on every side and longer at both ends. `mouth`: wider still around the cut face. A bare peg has slanted ends. */
function prism(engine: Engine, peg: Peg, wider: number, longer: number, mouth: number, edge: number, wall = 0): Manifold {
  if (peg.shape && peg.shape !== 'square') return shaped(engine, peg, wider, longer, mouth, wall);
  const { at, way, side, widthMm, lengthMm, roofMm, apartMm = 0 } = peg, third = cross(way, side), half = widthMm / 2 + wider, hole = wider > 0 || longer > 0;
  // The hole of a plain peg goes on past its end to a point.
  const past = hole && peg.pointed ? half - 0.01 : 0, h = lengthMm / 2 + longer + past, tip = past || (roofMm ?? (hole ? 0 : 0.1 * widthMm));
  const ring = (half: number, z: number): Vec3[] => {
    const c = Math.max(0, Math.min(half, edge * widthMm + (half - widthMm / 2) * 0.586));
    return [[half, half - c], [half - c, half], [c - half, half], [-half, half - c], [-half, c - half], [c - half, -half], [half - c, -half], [half, c - half]].map(([u, v]) => along(along(along(at, way, z), side, u!), third, v!));
  };
  const hull = (points: Vec3[]): Manifold => engine.Manifold.hull(points);
  // A slanted end leans at 45 degrees on every side, also where its corners are cut: the corners get narrower by 0.586 of what the
  // sides come in, so past `square` it is a square, and that goes on to the end.
  const square = Math.min(tip, (edge * widthMm + (half - widthMm / 2) * 0.586) / 0.586), between = square < tip - 1e-9 ? [...ring(half - square, tip - square - h), ...ring(half - square, h - tip + square)] : [];
  const body = hull(tip ? [...ring(half - tip, -h), ...between, ...ring(half, tip - h), ...ring(half, h - tip), ...ring(half - tip, h)] : [...ring(half, -h), ...ring(half, h)]);
  if (!mouth) return body;
  // A wall around a slope of 45 degrees reaches further along the peg as well. Where the parts lie apart, the mouth is that of each.
  const up = 0.1 + wall * Math.tan(Math.PI / 8) + apartMm / 2;
  const wide = hull([...ring(half, -mouth - up), ...ring(half + mouth, -up), ...ring(half + mouth, up), ...ring(half, mouth + up)]), both = body.add(wide);
  body.delete();
  wide.delete();
  return both;
}

/** Sides of a round peg. Even and a multiple of four, so it has flat sides along both ways across. */
const ROUND_SIDES = 32;
/** Where the flat of a D lies from its middle, and the flat a round peg lies on to print, times its radius. */
const D_FLAT = 0.5, ROUND_FLAT = 0.7;
/** The corners beside the flat of a half round one, and how far the ends of a loose one are slanted, times its width. */
const HALF_EDGE = 0.15, HALF_TIP = 0.1;

/**
 * The section of a peg that is not square, `off` wider on every side (less than 0: narrower), as points around it. Its sides lie at
 * `off` from those of the peg, so a hole of the same shape `off` wider leaves exactly `off` all round along each side; round is a
 * polygon of `ROUND_SIDES` sides. One flat side always faces down (v < 0): that of a hexagon, the flat of a D, and, for a bare peg (`bare`)
 * that is round, the flat it lies on to print.
 */
function outline(shape: PegShape, widthMm: number, off: number, bare: boolean): [number, number][] {
  const r0 = widthMm / 2, r = r0 + off, n = shape === 'hex' ? 6 : ROUND_SIDES, step = (2 * Math.PI) / n;
  if (r <= 1e-6) return [[0, 0]];
  if (shape === 'half') {
    // Its flat lies a quarter of its width under its middle, so that it reaches as far up as down.
    const low = -widthMm / 4, far = r / Math.cos(step / 2), corner = r0 - HALF_EDGE * widthMm - low + off * Math.SQRT2;
    const round = clipBelow(Array.from({ length: n }, (_, i): [number, number] => [far * Math.cos((i + 0.5) * step), low + far * Math.sin((i + 0.5) * step)]), low - off);
    // The two corners, each turned down to where it can be cut level.
    const cut = [1, -1].reduce((list, s) => clipBelow(list.map(([u, v]): [number, number] => [v + s * u, v - s * u]), -corner).map(([p, q]): [number, number] => [(s * (p - q)) / 2, (p + q) / 2]), round);
    return cut.length ? cut : [[0, 0]];
  }
  // A flat side facing straight down: its middle at 270 degrees.
  const from = (1.5 * Math.PI) % step, far = r / Math.cos(step / 2);
  let points = Array.from({ length: n }, (_, i): [number, number] => [far * Math.cos(from + (i + 0.5) * step), far * Math.sin(from + (i + 0.5) * step)]);
  const flat = shape === 'd' ? D_FLAT : shape === 'round' && bare ? ROUND_FLAT : null;
  if (flat !== null) points = clipBelow(points, -(flat * r0 + off));
  return points.length ? points : [[0, (r - flat! * r0 - off) / 2]];
}
/** What of a convex outline lies at v ≥ `least`. */
function clipBelow(points: [number, number][], least: number): [number, number][] {
  const out: [number, number][] = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!, inP = p[1] >= least, inQ = q[1] >= least;
    if (inP) out.push(p);
    if (inP !== inQ) {
      const t = (least - p[1]) / (q[1] - p[1]);
      out.push([p[0] + t * (q[0] - p[0]), least]);
    }
  });
  return out;
}
/** A bare peg across: how wide it is along its flat side, and how low and high it reaches from its middle, lying on that side. */
function shapeBox(shape: PegShape, widthMm: number): { across: number; low: number; top: number } {
  if (shape === 'square') return { across: widthMm, low: -widthMm / 2, top: widthMm / 2 };
  const o = outline(shape, widthMm, 0, true);
  return { across: Math.max(...o.map((p) => p[0])) - Math.min(...o.map((p) => p[0])), low: Math.min(...o.map((p) => p[1])), top: Math.max(...o.map((p) => p[1])) };
}
/** A body along `way` with this section around it (counterclockwise, looking against `way`), both ends cut at 45 degrees along every side, from `from` off its middle on. */
function slanted(body: Manifold, section: Vec3[], at: Vec3, way: Vec3, from: number): Manifold {
  let out = body;
  section.forEach((p, i) => {
    const q = section[(i + 1) % section.length]!, off = cross(along(q, p, -1), way), size = Math.hypot(...off);
    if (size < 1e-6) return;
    for (const end of [1, -1]) {
      // Room is left on the inside: away from the side, and back from the end.
      const inward: Vec3 = [-off[0] / size - end * way[0], -off[1] / size - end * way[1], -off[2] / size - end * way[2]], next = out.trimByPlane(inward, (dot(inward, along(p, way, end * from))) / Math.SQRT2);
      out.delete();
      out = next;
    }
  });
  return out;
}
/**
 * As `prism`, for a peg that is not square. Its slanted ends lean at 45 degrees on every side, to a point. A D, and a bare round peg with
 * the flat it lies on, are a round one cut flat along its length: so the slant stays 45 degrees next to the flat too.
 */
function shaped(engine: Engine, { at, way, side, widthMm, lengthMm, roofMm, shape = 'square', apartMm = 0 }: Peg, wider: number, longer: number, mouth: number, wall: number): Manifold {
  const third = cross(way, side), h = lengthMm / 2 + longer, bare = !wider && !longer, half = shape === 'half', flat = shape === 'd' ? D_FLAT : shape === 'round' && bare ? ROUND_FLAT : null;
  // The same slant for the peg and its holes, so they stay apart by the same gap there too: never past the middle of the bare peg.
  // A half round one, slanted on all its sides, comes to its point after a quarter of its width.
  const most = half ? widthMm / 4 : widthMm / 2, tip = Math.max(0, Math.min(roofMm ?? (bare ? 0.1 * widthMm : 0), most - 0.02));
  const ring = (off: number, z: number, cut = true): Vec3[] => outline(cut || half ? shape : shape === 'hex' ? 'hex' : 'round', widthMm, off, cut && bare).map(([u, v]) => along(along(along(at, way, z), side, u), third, v));
  const hull = (points: Vec3[]): Manifold => engine.Manifold.hull(points);
  // Where the peg comes to a point, its holes do too: the same slant goes on a little further, so their roof has no flat top.
  const end = wider > 0 && tip >= most - 0.021 ? most + wider - 0.01 : tip;
  const far = h - tip + end, long = half && tip > HALF_TIP * widthMm + 1e-6;
  // The corners of a half round one move in faster than its sides do: a long slant is cut side by side, each at 45 degrees.
  const whole = long ? slanted(hull([...ring(wider, -far), ...ring(wider, far)]), ring(wider, 0), at, way, h - tip)
    : hull(tip ? [...ring(wider - end, -far, false), ...ring(wider, tip - h, false), ...ring(wider, h - tip, false), ...ring(wider - end, far, false)] : [...ring(wider, -h, false), ...ring(wider, h, false)]);
  let body = whole;
  if (flat !== null) {
    body = whole.trimByPlane(third, dot(at, third) - (flat * widthMm) / 2 - wider);
    whole.delete();
  }
  if (!mouth) return body;
  const up = 0.1 + wall * Math.tan(Math.PI / 8) + apartMm / 2;
  const wide = hull([...ring(wider, -mouth - up), ...ring(wider + mouth, -up), ...ring(wider + mouth, up), ...ring(wider, mouth + up)]), both = body.add(wide);
  body.delete();
  wide.delete();
  return both;
}

const meet = (a: Manifold, b: Manifold): boolean => {
  const p = a.boundingBox(), q = b.boundingBox();
  return [0, 1, 2].every((k) => p.min[k]! <= q.max[k]! && q.min[k]! <= p.max[k]!);
};
const boxes = new WeakMap<TriMesh, number[]>();
const boundsOf = (part: TriMesh): number[] => {
  const p = boxes.get(part) ?? boxOf(part, part.indices);
  boxes.set(part, p);
  return p;
};
const near = (part: TriMesh, tool: Manifold): boolean => {
  const b = tool.boundingBox(), p = boundsOf(part);
  return [0, 1, 2].every((k) => p[k]! <= b.max[k]! && b.min[k]! <= p[k + 3]!);
};

function only({ indices: x }: TriMesh, yes: (t: number) => boolean): Uint32Array {
  const out: number[] = [];
  for (let t = 0; t < x.length / 3; t++) if (yes(t)) out.push(x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!);
  return Uint32Array.from(out);
}
function volumeOf({ positions: p, indices: x }: TriMesh): number {
  let six = 0;
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => p[3 * x[t + k]! + j]!) as Vec3) as [Vec3, Vec3, Vec3];
    six += dot(a, cross(b, c));
  }
  return Math.abs(six) / 6;
}
function boxOf({ positions: p }: TriMesh, x: Uint32Array): number[] {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const v of x) for (let k = 0; k < 3; k++) {
    out[k] = Math.min(out[k]!, p[3 * v + k]!);
    out[k + 3] = Math.max(out[k + 3]!, p[3 * v + k]!);
  }
  return out;
}

/** Where a part lies against another one: points all over the faces they share, and which of them hang together. Largest first. */
function facesOf({ positions: p }: TriMesh, x: Uint32Array, other: TriTree, box: number[], touchMm = TOUCH_MM): Face[] {
  const corner = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  const tris: { a: Vec3; u: Vec3; v: Vec3; normal: Vec3; area: number }[] = [];
  let all = 0;
  for (let t = 0; t < x.length; t += 3) {
    const a = corner(x[t]!), b = corner(x[t + 1]!), c = corner(x[t + 2]!);
    if ([0, 1, 2].some((k) => Math.max(a[k]!, b[k]!, c[k]!) < box[k]! - touchMm || Math.min(a[k]!, b[k]!, c[k]!) > box[k + 3]! + touchMm)) continue;
    const u = along(b, a, -1), v = along(c, a, -1), n = cross(u, v), area = Math.hypot(...n) / 2;
    if (!(area > 0)) continue;
    tris.push({ a, u, v, normal: unit(n), area });
    all += area;
  }
  const step = Math.max(0.25, Math.sqrt(all / 1500)), cells = new Map<string, Spot & { cell: number[] }>();
  for (const { a, u, v, normal, area } of tris) {
    const n = Math.max(1, Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v), apart(u, v)) / step)), share = area / (n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < 2 * (n - i) - 1; j++) {
      // The middle of each of n × n equal pieces.
      const up = j & 1, at = along(along(a, u, (i + (up ? 2 : 1) / 3) / n), v, ((j >> 1) + (up ? 2 : 1) / 3) / n);
      const gap = across(other, at, normal, touchMm);
      if (gap < 0) continue;
      const cell = at.map((q) => Math.floor(q / step)), key = cell.join(), had = cells.get(key), far = gap > 0 ? share : 0;
      if (had) {
        had.area += share;
        had.far = (had.far ?? 0) + far;
        had.normal = along(had.normal, normal, share);
      } else cells.set(key, { at, normal: [normal[0] * share, normal[1] * share, normal[2] * share], area: share, cell, far });
    }
  }
  const faces: Face[] = [], seen = new Set<string>();
  for (const start of cells.keys()) {
    if (seen.has(start)) continue;
    const keys = [start];
    seen.add(start);
    for (let i = 0; i < keys.length; i++) {
      const [a, b, c] = cells.get(keys[i]!)!.cell as Vec3;
      for (let q = 0; q < 27; q++) {
        const k = `${a + (q % 3) - 1},${b + (Math.floor(q / 3) % 3) - 1},${c + Math.floor(q / 9) - 1}`;
        if (cells.has(k) && !seen.has(k)) {
          seen.add(k);
          keys.push(k);
        }
      }
    }
    let spots = keys.map((k) => cells.get(k)!);
    // The upright walls of a recess that is wider than what goes into it are no part of the joint: the piece only passes them.
    // (Walls that touch, and those that slant, are, as they were.)
    const whole = unit(spots.reduce<Vec3>((s, q) => along(s, q.normal, 1), [0, 0, 0])), kept = spots.filter((q) => !((q.far ?? 0) > 0.5 * q.area && Math.abs(dot(unit(q.normal), whole)) < BESIDE));
    const walls = kept.length ? spots.reduce((s, q) => s + q.area, 0) - kept.reduce((s, q) => s + q.area, 0) : 0;
    if (kept.length) spots = kept;
    const area = spots.reduce((s, q) => s + q.area, 0), sum = spots.reduce<Vec3>((s, q) => along(s, q.normal, 1), [0, 0, 0]), centre = spots.reduce<Vec3>((s, q) => along(s, q.at, q.area / area), [0, 0, 0]);
    const length = Math.hypot(...sum), facing = unit(sum), apartOnes = spots.filter((q) => (q.far ?? 0) > 0.5 * q.area);
    // The flat floor: what lies apart and looks the way of the whole face, about; then, of that, what looks its own way exactly (a
    // spot at its edge has a little of the wall in it). Flat enough for its summed length to be its area.
    const about = apartOnes.filter((q) => dot(unit(q.normal), facing) > FLOORED.flat).reduce<Vec3>((s, q) => along(s, q.normal, 1), [0, 0, 0]), roughly = unit(about);
    const exact = apartOnes.filter((q) => dot(unit(q.normal), roughly) > FLOORED.exact).reduce<Vec3>((s, q) => along(s, q.normal, 1), [0, 0, 0]), level = Math.hypot(...exact) > 0.5 * Math.hypot(...about) ? exact : about;
    // As long as the face is flat: 1 for a plane, 0 for a ball.
    faces.push({ area, centre, walls, flat: length / area, way: length > 0.5 * area ? unit(sum) : [0, 0, 0], floor: Math.hypot(...level) >= FLOORED.floor * area ? unit(level) : null, spots: spots.map(({ at, normal, area: s }) => ({ at, normal: unit(normal), area: s })) });
  }
  return faces.sort((a, b) => b.area - a.area);
}

/** The distance from the axis of a peg to its corners, when it is this much wider on every side. The same as in `prism`. */
const cornerOf = (widthMm: number, wider: number, edge: number, shape: PegShape = 'square'): number => {
  if (shape !== 'square') return Math.max(...outline(shape, widthMm, wider, false).map(([u, v]) => Math.hypot(u, v)));
  const half = widthMm / 2 + wider;
  return Math.hypot(half, half - edge * widthMm - wider * 0.586);
};
/** A saved edge can lean along the new insertion axis. Keep an already square frame exactly. */
function pegSide(way: Vec3, side: Vec3, fallback: Vec3): Vec3 {
  const lean = dot(side, way);
  if (Math.abs(lean) < 1e-10 && Math.abs(Math.hypot(...side) - 1) < 1e-10) return side;
  const across = along(side, way, -lean);
  return Math.hypot(...across) > 1e-9 ? unit(across) : fallback;
}

/** What a joint asks of its pegs: their shape, and a width and depth chosen by hand. */
interface Want { shape: PegShape; /** Round pins in holes of drill sizes. */ drill?: boolean; /** One of them, that the part turns on. */ pivot?: boolean; widthMm?: number; depthMm?: number; /** So many, as far apart as they fit. */ count?: 1 | 2 | 3 }
/** Sizes chosen by hand that do not fit are tried smaller by this, down to the least there is. */
const HAND_STEP_MM = 0.5, LEAST_DEEP_MM = 1.5;
/** Two or three pegs in one face are for keeping it from turning, and need not be thick, mm. */
const MANY_MM = 5;
const down = (from: number, least: number): number[] => Array.from({ length: Math.max(1, Math.floor((from - least) / HAND_STEP_MM + 1e-9) + 1) }, (_, i) => from - i * HAND_STEP_MM);

/** One or two pegs for one face, all the same way. `fits` has the last word on each, and keeps the place for it; `drop` gives it back. */
function pegsIn(face: Face, way: Vec3, sides: readonly { part: Local; other: TriTree; taken: readonly Peg[] }[], { widthsMm: small, deep: smallDeep, gapMm, endGapMm, wallMm, mouthMm, edge, big }: PegSizes, fits: (p: Peg, floor?: Vec3) => boolean, drop: (p: Peg) => void, large = false, want: Want = { shape: 'square' }, touchMm = TOUCH_MM, plain?: PegSizes['plain'], leans = false): Peg[] {
  // One large peg: every width from the widest down, and how deep each goes.
  const mostWide = plain ? Math.min(plain.mostMm, plain.share * narrowOf(face, way)) : Infinity;
  const one = large && big ? (plain ? { ...big, mostMm: Math.max(big.leastMm, Math.floor(2 * mostWide) / 2), deep: plain.deep, mostDeepMm: plain.mostDeepMm } : big) : null, deep = one ? one.deep : smallDeep, { shape } = want, shapeOf = shape === 'square' ? {} : { shape };
  const depthOf = (factor: number, widthMm: number): number => (one ? Math.min(factor * widthMm, one.mostDeepMm) : factor * widthMm);
  // A width or depth chosen by hand first, then smaller ones: the largest that fits, keeping the width before the depth.
  const hand = want.widthMm !== undefined || want.depthMm !== undefined;
  const widthsMm = want.widthMm !== undefined ? down(want.widthMm, Math.min(want.widthMm, one ? one.leastMm : Math.min(...small))) : one ? Array.from({ length: Math.max(1, Math.floor((one.mostMm - one.leastMm) / one.stepMm) + 1) }, (_, i) => one.mostMm - i * one.stepMm) : small.filter((w) => w <= Math.max(mostWide, Math.min(...small)));
  const depthsOf = (w: number): number[] => (want.depthMm !== undefined ? down(want.depthMm, Math.min(LEAST_DEEP_MM, want.depthMm)) : deep.map((f) => depthOf(f, w)));
  const tries = hand || one ? widthsMm.flatMap((w) => depthsOf(w).map((d) => ({ w, d }))) : deep.flatMap((f) => widthsMm.map((w) => ({ w, d: f * w })));
  // How far the hole of a plain peg goes on to its point.
  const pastEnd = (widthMm: number): number => (one && plain ? widthMm / 2 : 0);
  const most = Math.max(...tries.map((t) => t.d + pastEnd(t.w))) + endGapMm + wallMm, reach = most + Math.max(...widthsMm) * (shape === 'square' ? 1 : 1.2), step = 0.5;
  const lo = [0, 1, 2].map((k) => face.spots.reduce((m, s) => Math.min(m, s.at[k]!), Infinity) - reach), hi = [0, 1, 2].map((k) => face.spots.reduce((m, s) => Math.max(m, s.at[k]!), -Infinity) + reach);
  const fine = Math.max(0.7, Math.sqrt(face.area / 3000));
  // Everything a hole has to stay away from: the skin, and the faces of other cuts.
  const skin = sides.map(({ part: { positions: p, indices: x, source }, other }) => {
    const out: number[] = [];
    source.forEach((from, t) => {
      const [a, b, c] = [0, 1, 2].map((q) => [0, 1, 2].map((k) => p[3 * x[3 * t + q]! + k]!) as Vec3) as [Vec3, Vec3, Vec3];
      if ([0, 1, 2].some((k) => Math.max(a[k]!, b[k]!, c[k]!) < lo[k]! || Math.min(a[k]!, b[k]!, c[k]!) > hi[k]!)) return;
      if (from !== -1) return void out.push(...a, ...b, ...c);
      // A large triangle of a cut face can lie against several parts: piece by piece.
      // An upright wall of a recess, with room beside it, is to be stayed away from as the skin is.
      const open: [Vec3, Vec3, Vec3][] = [[a, b, c]], out_ = unit(cross(along(b, a, -1), along(c, a, -1))), beside = Math.abs(dot(out_, way)) < BESIDE;
      for (let one = open.pop(); one; one = open.pop()) {
        const [d, e, f] = one, sides = [apart(d, e), apart(e, f), apart(f, d)], long = Math.max(...sides);
        // What lies across from the other part, touching it or with the room of a recess between, is no skin.
        if (long > fine) {
          // Halved across the longest side, so that a thin triangle does not become thousands.
          const k = sides.indexOf(long), [g, h, o] = [[d, e, f], [e, f, d], [f, d, e]][k] as [Vec3, Vec3, Vec3], mid = along(g, along(h, g, -1), 0.5);
          open.push([g, mid, o], [mid, h, o]);
        } else {
          const gap = across(other, [(d[0] + e[0] + f[0]) / 3, (d[1] + e[1] + f[1]) / 3, (d[2] + e[2] + f[2]) / 3], out_, touchMm);
          if (gap < 0 || (beside && gap > 0)) out.push(...d, ...e, ...f);
        }
      }
    });
    return new TriTree(Float32Array.from(out), Uint32Array.from({ length: out.length / 3 }, (_, i) => i));
  });
  // Holes that are there already, as a line and how far their corners reach from it.
  const taken = sides.map((s) => s.taken.map((h) => ({ from: along(h.at, h.way, -h.lengthMm / 2 - endGapMm), to: along(h.at, h.way, h.lengthMm / 2 + endGapMm), wide: cornerOf(h.widthMm, gapMm, edge, h.shape) })));
  const steps = Math.ceil(most / step), tight = cornerOf(Math.min(...widthsMm), gapMm + wallMm, edge, shape), wide = (one ? 1 : 1.5) * cornerOf(Math.max(...widthsMm), gapMm + wallMm + mouthMm, edge, shape) + 0.1;
  // How wide the room around the axis of a peg is, down to each depth, in both parts. More than plenty, or too little for any peg, is not measured.
  // `gap`: how far the second part lies from the first there, across the room of a recess; its depths count from its own face.
  // `leans`: a flat face may lean further from the way its part comes off than others do (`mostLeanDeg`).
  const rooms = face.spots.filter((s) => dot(s.normal, way) > (leans ? 0.6 : 0.8)).map(({ at, normal }) => {
    const room = new Float32Array(steps + 1), gap = touchMm > TOUCH_MM ? Math.round(1e4 * Math.max(0, across(sides[0]!.other, at, normal, touchMm))) / 1e4 : 0;
    let least = wide;
    for (let i = 0; i <= steps && (one || least >= tight); i++) {
      // For one large peg: the room at each depth by itself, so that what lies beside the peg is told from what lies beyond its end.
      if (one) least = wide;
      for (const [h, t] of skin.entries()) {
        const q = along(at, way, h ? gap + i * step : -i * step);
        if (t.idx.length) least = Math.min(least, t.nearest(q[0], q[1], q[2], Math.max(1e-6, least)));
        for (const o of taken[h]!) least = Math.min(least, toLine(q, o.from, o.to) - o.wide);
      }
      room[i] = least;
    }
    return { at, normal, room, gap };
  });
  // A peg `depth` deep into each part from the face of each: in the middle between the two, and longer by what they lie apart.
  const floors = new Map<Peg, Vec3>(), try_ = (p: Peg): boolean => fits(p, floors.get(p));
  const pegAt = (r: (typeof rooms)[number], side: Vec3, widthMm: number, depth: number, roofMm?: number): Peg => {
    const p: Peg = { at: along(r.at, way, r.gap / 2), way, side, widthMm, lengthMm: 2 * depth + r.gap, ...(roofMm !== undefined && { roofMm }), ...shapeOf, ...(one && plain && shape === 'square' && { pointed: true as const }), ...(r.gap > 0 && { apartMm: r.gap }) };
    // The way the face of the first part looks where the peg leaves it.
    floors.set(p, r.normal);
    return p;
  };
  const any = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  /** Two or three of one size, as far from each other as they fit, no wider than `MANY_MM` unless that was asked for: fewer where there is no room for all. */
  const several = (count: number): Peg[] => {
    const sizes = tries.filter((t) => want.widthMm !== undefined || t.w <= Math.max(MANY_MM, Math.min(...widthsMm)));
    for (let many = count; many > 1; many--) for (const { w: widthMm, d: depth } of sizes) {
      const down = Math.min(steps, Math.ceil((depth + endGapMm + pastEnd(widthMm)) / step)), need = cornerOf(widthMm, gapMm + wallMm, edge, shape) + 0.05, mouth = cornerOf(widthMm, gapMm + wallMm + mouthMm, edge, shape) + 0.05;
      let fit = rooms.filter((r) => r.room[1]! >= mouth && r.room[down]! >= wallMm + gapMm && r.room.subarray(1, Math.floor(down / 2) + 1).every((v, i) => v >= Math.min(need, r.room[down]! + (down - i - 1) * step - 0.05)));
      const got: Peg[] = [], from: Vec3[] = [];
      for (let round = 0; round < 4 * TRIES && got.length < many && fit.length; round++) {
        // The first as far out as it fits, each next one as far as it can be from those that are there.
        const far = (r: (typeof rooms)[number]): number => (from.length ? Math.min(...from.map((q) => apart(r.at, q))) : apart(r.at, face.centre));
        const best = fit.reduce((m, r) => (far(r) > far(m) ? r : m));
        if (from.length && far(best) < APART * widthMm) break;
        const p = pegAt(best, any, widthMm, depth);
        if (try_(p)) { got.push(p); from.push(best.at); }
        fit = fit.filter((r) => apart(r.at, best.at) > 0.25 * widthMm);
      }
      if (got.length === many) return got;
      got.forEach(drop);
    }
    return [];
  };
  if (want.count && want.count > 1) {
    const made = several(want.count);
    if (made.length > 1) return made;
  }
  if (one) {
    // Its flat sides along the face where the face is longest, and as near the middle of the face as it fits.
    let xx = 0, xy = 0, yy = 0;
    const other = cross(way, any);
    for (const s of face.spots) {
      const d = along(s.at, face.centre, -1), a = dot(d, any), b = dot(d, other);
      xx += s.area * a * a; xy += s.area * a * b; yy += s.area * b * b;
    }
    const turn = Math.atan2(2 * xy, xx - yy) / 2, side = unit(along([any[0] * Math.cos(turn), any[1] * Math.cos(turn), any[2] * Math.cos(turn)], other, Math.sin(turn)));
    for (const { w: widthMm, d: depth } of tries) {
      const down = Math.min(steps, Math.ceil((depth + endGapMm + pastEnd(widthMm)) / step)), need = cornerOf(widthMm, gapMm + wallMm, edge, shape) + 0.05, mouth = cornerOf(widthMm, gapMm + wallMm + mouthMm, edge, shape) + 0.05;
      // Room on every side down to half its depth, where the part may get narrower, and a wall left beyond its end. The room is
      // measured all round each point, so near the end it is the skin beyond the end that is nearest: that may be as near as the
      // wall, and from there it gets further by what the point lies higher. `fits` has the exact word, also on the lower half.
      const roomy = (room: Float32Array): boolean => {
        if (room[down]! < wallMm + gapMm || room[1]! < mouth) return false;
        for (let i = 1; 2 * i <= down; i++) if (room[i]! < Math.min(need, room[down]! + (down - i) * step - 0.05)) return false;
        return true;
      };
      let fit = rooms.filter((r) => roomy(r.room));
      for (let round = 0; round < TRIES && fit.length; round++) {
        const best = fit.reduce((m, r) => (apart(r.at, face.centre) < apart(m.at, face.centre) ? r : m)), p = pegAt(best, side, widthMm, depth, plain ? undefined : Math.min(one.roof * widthMm, Math.max(0, depth - one.straightMm)));
        if (try_(p)) return [p];
        fit = fit.filter((r) => apart(r.at, best.at) > 0.25 * widthMm);
      }
    }
    return [];
  }
  let one_: Peg | null = null;
  for (const { w: widthMm, d: depth } of tries) {
    const down = Math.min(steps, Math.ceil((depth + endGapMm) / step)), need = cornerOf(widthMm, gapMm + wallMm, edge, shape) + 0.05, mouth = cornerOf(widthMm, gapMm + wallMm + mouthMm, edge, shape) + 0.05;
    let fit = rooms.filter((r) => r.room[down]! >= need && r.room[1]! >= mouth);
    const peg = (r: (typeof rooms)[number], side: Vec3): Peg => pegAt(r, side, widthMm, depth), without = (at: Vec3): void => { fit = fit.filter((r) => apart(r.at, at) > 0.25 * widthMm); };
    const all = fit;
    // Two, unless one_ alone can be much stouter. The one_ found before makes room while they are tried.
    const before: Peg | null = one_;
    if (before) drop(before);
    for (let round = 0; round < TRIES && widthMm >= 0.6 * (one_?.widthMm ?? 0) && fit.length > 1; round++) {
      let first = fit[0]!, second = fit[0]!, far = 0;
      for (let turn = 0; turn < 4; turn++) {
        const from = second;
        for (const r of fit) if (apart(r.at, from.at) > far) {
          far = apart(r.at, from.at);
          first = from;
          second = r;
        }
      }
      if (far < APART * widthMm) break;
      const between = along(second.at, first.at, -1), side = unit(along(between, way, -dot(between, way))), a = peg(first, side), b = peg(second, side);
      if (!try_(a)) without(first.at);
      else if (!try_(b)) {
        drop(a);
        without(second.at);
      } else return [a, b];
    }
    if (before) try_(before);
    fit = all;
    for (let round = 0; round < TRIES && !one_ && fit.length; round++) {
      const best = fit.reduce((m, r) => (r.room[down]! > m.room[down]! ? r : m)), p = peg(best, any);
      if (try_(p)) one_ = p;
      else without(best.at);
    }
  }
  return one_ ? [one_] : [];
}

/** How wide a face is, the narrow way across, seen along `way`. */
function narrowOf({ spots }: Face, way: Vec3): number {
  const u = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(way, u);
  let least = Infinity;
  for (let k = 0; k < 18; k++) {
    const d = along(along([0, 0, 0], u, Math.cos((k * Math.PI) / 18)), v, Math.sin((k * Math.PI) / 18)), on = spots.map((s) => dot(s.at, d));
    least = Math.min(least, on.reduce((m, q) => Math.max(m, q), -Infinity) - on.reduce((m, q) => Math.min(m, q), Infinity));
  }
  return least;
}

/** How far a point is from a line with two ends. */
function toLine(p: Vec3, a: Vec3, b: Vec3): number {
  const d = along(b, a, -1), t = Math.max(0, Math.min(1, dot(along(p, a, -1), d) / (dot(d, d) || 1)));
  return apart(p, along(a, d, t));
}

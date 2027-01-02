/** What is kept of a model beside its file: its size, the cuts as a list of steps, and names. Plain functions, without the app around them. */
import { isPose, type Pose } from './pose';
import { readTidy, type TidyColours } from './colourAsk';
import { readLocks, type Locks } from './lockParts';
import type { SavedSplit } from './splitsKept';
import type { Vec3 } from '@charm-studio/core';
import type { CleanSizes } from './freeColours';
import { eyeDefaults, magnetDefaults, slitDefaults, smallGapDefaults, splitterDefaults } from '@charm-studio/defaults';
import type { BrushSizes, BrushStroke, EyeAsk, EvenLimit, EvenSizes, FoldSizes, FillSizes, HealMark, HealSizes, RebuildSizes, RejoinSizes, SlitSizes, SmallGapSizes } from '@charm-studio/mesh';
import { BRUSHES, PEG_SHAPES, READY_JOBS, type LoopPlugSizes, type PlugShape, type ReadyDone, type ReadyJob, type ReadySizes, type MagnetAsk, type EdgeTaperShape, type EdgeTaperSizes, type Peg, type Pocket, type PegOverride, type PegShape, type Spot } from '@charm-studio/mesh';
import { GOALS, type Goal } from './goals';
import { LINES_MOST, LINE_POINTS_MOST } from './givenLine';
import { isBare, readPaint, tidyPaint, type Paint } from './handPaint';
import type { GridAsk, GridCuts, GridSizes, GrooveSizes, Pieces } from '@charm-studio/mesh';
import type { Spared } from './keptDesk';
import type { Opened } from './worker';
import type { Repaired } from './readyJob';
import { readySizes } from './readyWords';
import { readPlan, type SavedPlan } from './savedPlan';

export interface Plane { normal: Vec3; point: Vec3 }
export interface PlugChoice { share: number; deepMm: number }
/** One straight cut. `at`: the places that were cut, null for all of them. */
/** Places in the line of a moved seam at most, in a file that is read. */
const MOST_BEND = 20000;
/** `bend`: its seam was moved at one side: the closed line it goes along now, on the plane but near there. */
export interface StraightStep { part: string; plane: Plane; at: Spot[] | null; bend?: { line: Vec3[] } }
/** An object split off along its own edge: which triangles of the file were chosen, as text (`packChoice`), or a list for a colour split, one mask per colour after the largest. `deeper`: it takes more of the inside along, with room around that. */
export interface ObjectStep {
  part: string;
  object: string | string[];
  deeper?: { depthMm: number; gapMm: number };
  /** What was hidden is filled after the split (`cleanSplit`). Never together with `deeper`. Missing in recipes from before: not filled. */
  fill?: boolean;
  /** The connector each object gets, with the room around it. Missing: none. */
  connector?: { kind: ConnectorChoice; gapMm: number };
  /** Objects that lie in the surface get a flat seat, this thick at their thinnest edge (`cleanSplit`). Missing in recipes from before: none. */
  seat?: { thickMm: number };
  /** The plug behind an eye or a mouth as chosen by hand: how wide, as a share of its outline, and how deep. Missing: as the app chooses. Came with cleanup 6. */
  plug?: PlugChoice;
  /** The flat back of an eye leans, so that its face comes out smoother. Asked for by hand; missing: only where it would need support otherwise. Came with cleanup 27. */
  slant?: true;
  /**
   * Of a claw in front of a foot (2026-12-22): it comes off level, this way, and only what is above the height `at` (z in the part, mm); the foot keeps a shelf under it. Only with the automatic connector. Missing: as it faces, all of it.
   * Straight down (0, 0, -1), from cleanup 11: all claws of a foot as one piece, joined by a strip under the foot as high as `at`.
   */
  stand?: { way: Vec3; at: number };
  /** Of an area whose colour goes on beyond it, a belly and the strip under the tail: it ends at this plane, whose normal points out of it. From cleanup 12. */
  end?: Plane;
  /** Clicked or drawn by hand: all of it comes off. It goes straight off only where that keeps nearly all of its skin (`pull.handWrong`), else along its own edge. Missing: as a part of a plan.
   * 2 (2026-12-28): and where the rest holds it between two sides, hair round a head, it takes what nobody sees along and comes off too.
   */
  whole?: true | 2;
  /** What came loose with it is a part of its own: kept on it, it would not come off the others any more. From cleanup 25. Missing: it stays on. */
  apart?: true;
  /**
   * Of an object that a line drawn by hand goes round: that line, where it lies on the skin (`givenOf`). The cut divides the skin on it, and not in
   * the middle of the teeth of the triangles along the edge of the object (`evenSeam`). From cleanup 30. Missing: the edge gets an even line of its own.
   */
  line?: { points: readonly Vec3[]; closed: boolean }[];
  /**
   * Which cleanup filled and connected it (`CLEANUP` in packages/mesh): kept so that it is made again exactly so, and the steps after
   * it land on the same triangles. Missing in recipes from before 2026-12-20: 1, the cleanup of then. Only with `fill`, `connector` or `seat`.
   */
  cleanup?: number;
  /** Of a split by colour (a list in `object`): the seams follow a smooth line, not the steps of the triangles. Missing in recipes from before: not smooth. */
  smoothSeam?: boolean;
}
/** A cut from 2026-12-23 on: its seams are put right by themselves (`evenSeam` and `ownColours` in packages/mesh). A number: the cleanup whose way it was done; true: that of cleanup 12, before the number was kept. Missing: left as they were cut. */
export interface Seamed { seams?: true | number }
/** Whose way the seams of a cut are put right, by the number of the cleanup: 0 for not at all. */
export const seamsOf = (step: CutStep): number => ('seams' in step ? (step.seams === true ? 12 : (step.seams ?? 0)) : 0);
/** A new cut, kept so that its seams are put right. A split off with cleanup 12 has that with its number; steps that cut nothing stay as they are. */
export const withSeams = (step: CutStep): CutStep => (!(['plane', 'object', 'seam', 'loop', 'divide', 'outline', 'band', 'taper', 'grid'] as const).some((k) => k in step) || ('object' in step && !Array.isArray(step.object) && (step.cleanup ?? 0) >= END_CLEANUP) ? step : { ...step, seams: CLEANUP });

/** The cleanup a new split is made and kept with: `CLEANUP` of packages/mesh, named here so that the page does not load the geometry for a number (a test holds the two together). */
/**
 * Whether a cut may be left for later (`WAITS`, `HELD`): 'along' too, but tried with small pieces that hang on it going along. 'last': no
 * longer, and it is only to save changes of filament: what is tiny and held from all around, or has no clean way off, then stays on (`STAYS`).
 */
export type MayWait = boolean | 'along' | 'last';
/** What the worker says of a part that comes straight off only once something else is off: the rest would fall apart. The plan then cuts it later. */
export const WAITS = 'It waits until more is off.';
/** And the same for a part that has something in front of it, whichever way it would go. */
export const HELD = 'It waits until what lies in front of it is off.';
/** And of one that nothing can free: tiny, so that it could not be put in again, or cut so that a patch of what is seen would end on the wrong part. */
export const STAYS = 'It cannot come off cleanly, so it stays on.';
/** Of an area cut off only for its colour (`colourCut.ts`): made a part, it could not be put on, or a wall beside it would be too thin. */
export const ROUND = 'It lies round the part it is on, so it could not be put on.';
export const THIN = 'A wall beside it would be too thin to print.';
export const CLEANUP = 33;
/** What is said of a cut through a place where the surface passes through itself: `THROUGH_ITSELF` of packages/mesh, named here for the same reason. */
export const THROUGH_ITSELF = 'The surface of this model passes through itself, so this cut cannot be made.';
/** The cleanup a cut along a line with a foot came with (`footsIn` in packages/mesh): kept on such a step, and never less on one. */
export const FOOT_CLEANUP = 5;
/** The cleanup claws that come off together came with (`rowsIn` in packages/mesh). */
const ROW_CLEANUP = 11;
/** The cleanup an area that ends at a plane came with (`evenIn` in packages/mesh). */
const END_CLEANUP = 12;
/** From this one a natural part comes straight off (`pullsIn` in packages/mesh), and a taper asked for is one also on something small. */
const PULL_CLEANUP = 16;
/** The cleanup that a back that leans came with. */
const SLANT_CLEANUP = 27;
/** From this one what is held between two sides of the rest comes off with the skin that nobody sees (`lastTriesIn` in packages/mesh). */
const LAST_TRIES_CLEANUP = 17;
/** From it on what came loose with a part can be a part of its own (`ObjectStep.apart`): `JOIN_CLEANUP` of packages/mesh. */
const JOIN_CLEANUP = 25;
/** From it on a cut keeps the line it was drawn along (`ObjectStep.line`): `SEAM_CLEANUP` of packages/mesh. A number of its own that stays, so that a line kept with it still opens when the newest number goes up. */
export const LINE_CLEANUP = 30;
/** What a split asks of filling and connecting when it is made, new or again: null for the parts as they are cut. */
export function cleanAsk(step: ObjectStep): { fill: boolean; kind: ConnectorChoice; gapMm: number; cleanup: number; seatMm?: number; plug?: PlugChoice; slant?: true; stand?: ObjectStep['stand']; end?: Plane; whole?: true | 2; apart?: true; line?: ObjectStep['line'] } | null {
  if (step.fill === undefined && !step.connector && !step.seat) return null;
  return { fill: !!step.fill, kind: step.connector?.kind ?? 'none', gapMm: step.connector?.gapMm ?? splitterDefaults.pegs.gapMm, cleanup: step.cleanup ?? 1, ...(step.seat && { seatMm: step.seat.thickMm }), ...(step.plug && { plug: step.plug }), ...(step.slant && { slant: true as const }), ...(step.stand && { stand: step.stand }), ...(step.end && { end: step.end }), ...(step.whole && { whole: step.whole }), ...(step.apart && { apart: true }), ...(step.line && { line: step.line }) };
}
/** What a saved seat may be, whatever the settings are now, mm. */
const SEAT_RANGE_MM = [0.2, 20] as const;
/** The least and the most a plug may be, chosen or saved: as a share of the outline, and mm. */
export const PLUG_SHARE = [0.5, 0.9] as const, PLUG_DEEP_MM = [0.8, 4] as const;
export const CONNECTORS = ['auto', 'plug', 'bars', 'peg', 'none'] as const;
/** The most points a line drawn across a part may have: the drawing keeps no more, and a saved step with more is damaged. */
export const LINE_MOST = 2000;
/** A foot of a cut along a loop has at most this many points round it. */
export const FOOT_MOST = 1024;
export type ConnectorChoice = (typeof CONNECTORS)[number];
/** A part given a flat, solid base: flat at `at`, and filled under what is open to the side up to `upTo`, mm in the model. */
export interface BaseStep { part: string; base: { at: number; upTo: number } }
/** A part made whole where something was cut off it. `places`: which of the places that `findScars` gives. `fit`: the other parts make room for what it gained. */
export interface RepairStep { part: string; repair: { places: number[]; aroundMm: number; fit: boolean } }
/** A loop drawn around a place of a part: the eye and the ways from it through the loop, in the part's own place. */
export interface DrawnArea { eye: [number, number, number]; ways: [number, number, number][] }
/**
 * Spots of a part made smooth, each around the middle of one of its triangles, or the place a loop was drawn around (`area`, then no
 * spots). `keepColours`: what was painted there stays.
 */
export interface SmoothStep { part: string; smooth: { /** What was protected. */ protect?: Spared; spots: { triangle: number; radiusMm: number }[]; area?: DrawnArea; /** Found rough by the check: these triangles of the part. */ triangles?: number[]; keepColours: boolean; /** Stops at folds and colour lines, found with these sizes. Missing: goes over them, as before 2026-12-26. */ stops?: FoldSizes; /** The place in `area` is taken out and grown again from what is round it, with these sizes. */ fresh?: RebuildSizes; /** The limit it was made with (`evenOut`); missing in a step from before there was one. */ even?: EvenLimit } }
/**
 * Pegs that join the parts again. They are not a step: they follow from the parts. `shape`: of every peg not chosen by hand (missing:
 * square). `joints`: what was chosen by hand for the joint of two parts, by `jointKey` (owner, 2026-12-21: as in KitCut).
 */
/** `layout`: how the pegs are laid out (`PEG_LAYOUT` in packages/mesh); missing in recipes from before 2026-12-21: 1. */
/** `magnets`: how the pockets for magnets are laid out, and the room round a magnet on each side; there as soon as a joint has magnets. */
export interface PegChoice { on: boolean; gapMm: number; shape?: PegShape; joints?: Record<string, JointChoice>; layout?: number; /** Joints that keep the connectors they had when something new was cut beside them, so that parts that are printed still fit. */ older?: OlderJoints; magnets?: { layout: number; roomMm: number }; /** What joints not chosen by hand get (CX-57); missing: a peg, but none on a flat face made to print on, which has one only when pegs were asked for. */ all?: Exclude<JoinKind, 'none'> }
/** `layout`: the layout they had; missing: they had no pegs. `cuts`: the parts whose cuts made them. `but`: those chosen anew since, by their `jointKey`. */
export interface OlderJoints { older?: OlderJoints; layout?: number; cuts: readonly string[]; but?: readonly string[] }
/** Whether two parts were parted by one of those cuts, and what holds them was not chosen since. */
export const isOlder = (o: OlderJoints | undefined, a: string, b: string): boolean => !!o && o.cuts.includes(partedAt(a, b)) && !o.but?.some((k) => { const [p, q] = k.split('|') as [string, string], of = (x: string, y: string): boolean => x === y || x.startsWith(`${y}.`); return (of(a, p) && of(b, q)) || (of(a, q) && of(b, p)); });
/** The layout of the joint of these two. */
export function layoutOf(pegs: PegChoice, key: string): number {
  const [a, b] = key.split('|') as [string, string];
  let group: PegChoice | OlderJoints = pegs;
  while (group.older && isOlder(group.older, a, b)) group = group.older;
  return group.layout ?? 1;
}
/** All joints laid out one way again. */
export const oneLayout = ({ older: _, ...pegs }: PegChoice): PegChoice => pegs;
const readOlder = (o: unknown, before = PEG_LAYOUT): OlderJoints | null => {
  const { layout, cuts, but, older } = (o ?? {}) as Partial<OlderJoints>, keys = (l: unknown): boolean => Array.isArray(l) && l.length > 0 && l.every((k) => typeof k === 'string');
  if (!keys(cuts) || (but !== undefined && !keys(but)) || (layout !== undefined && !(Number.isInteger(layout) && layout >= 1 && layout < before))) return null;
  const previous = older && layout ? readOlder(older, layout) : null;
  if (older !== undefined && !previous) return null;
  return { ...(layout !== undefined && { layout }), cuts: [...cuts!], ...(but && { but: [...but] }), ...(previous && { older: previous }) };
};
/**
 * Magnets for a joint, not a peg (CX-47). Kept as a `mode` that no build before knows: `readOverride` there gives null for it, so the
 * recipe is refused as one of a newer version, never read as a joint with a peg.
 */
export interface MagnetChoice extends MagnetAsk { mode: 'magnet' }
/** What holds two parts, chosen by hand. `on`: the part that has the pins or the taper, by its key; what is cut from it later goes on with it. */
export interface HandChoice extends Omit<PegOverride, 'on'> { on?: string }
/** An eye other than as it was cut (packages/mesh/src/ballEye.ts): flat with a rounded edge, or a ball. A `mode` of its own, for the same reason as magnets. */
export interface EyeChoice extends EyeAsk { mode: 'eye' }
export type JointChoice = HandChoice | MagnetChoice | EyeChoice;
/** The connectors, the same everywhere (owner, 2026-12-23; filament: 2026-12-27; dowel, a round pin of its own in holes of drill sizes: 2026-12-29), and none. `pin`: round pins that are part of one part. */
export type JoinKind = 'peg' | 'pin' | 'taper' | 'filament' | 'dowel' | 'none';
/** Those with numbers of their own; a cut piece of filament has one size, and goes where the app finds room. */
export type TunedKind = Exclude<JoinKind, 'none' | 'filament'>;
/** The ends of the four sliders of a taper. A recipe with other numbers is refused. */
export const TAPER_RANGE = splitterDefaults.pegs.hand.taper;
/** The numbers of a connector, as its sliders set them. */
export type Tune = Omit<HandChoice, 'mode' | 'on' | 'shape'>;
/** The gaps of the test piece for a joint with this gap: from a little less to a little more, each once. */
export const testGapsFor = (gapMm: number): number[] => { const { hand, gapRangeMm: [least] } = splitterDefaults.pegs, first = Math.max(least, gapMm + hand.testStepsMm[0]); return hand.testStepsMm.map((s) => Math.round(100 * (first + s - hand.testStepsMm[0])) / 100); };
export const isMagnet = (o: JointChoice | null | undefined): o is MagnetChoice => o?.mode === 'magnet';
export const isEye = (o: JointChoice | null | undefined): o is EyeChoice => o?.mode === 'eye';
/** A peg, pins, a taper or none. */
export const isHand = (o: JointChoice | null | undefined): o is HandChoice => !!o && !isMagnet(o) && !isEye(o);
/** Something was chosen for this joint. Not where only the places of its pegs are kept, as after a cut through one of its parts: that is still the automatic choice. */
export const chosenHere = (o: JointChoice | null | undefined): boolean => !!o && Object.keys(o).some((k) => k !== 'shared');
/** The newest layout of the pockets: `MAGNET_LAYOUT` of packages/mesh, named here as `PEG_LAYOUT` is. */
export const MAGNET_LAYOUT = 1;
/** The newest peg layout: `PEG_LAYOUT` of packages/mesh, named here for the same reason as `CLEANUP` (a test holds the two together). */
export const PEG_LAYOUT = 17;
/** The layout from which pegs are loose unless one prints well as part of a part, and stand where the cuts found room. */
export const LOOSE_LAYOUT = 13;
/** Layouts of other work that is not in this version: a file with one of them is refused, as one from a newer version is, rather than given other pegs. */
export const NO_LAYOUTS: readonly number[] = [9, 10];
/** From this peg layout on a part's own connector holds only what it was cut out of (`ownSeats` in clean.ts). */
export const OWN_SEATS = 11;
/**
 * The version a recipe is kept with: 2 when its pegs hold what a recipe of version 1 cannot say (a shape or joints chosen by hand, or
 * pegs on in the newest layout), so that a version that does not know them refuses it rather than making other pegs. 3 when the model was
 * turned or stretched in the 3D Editor (`pose`): a version from before would leave that out and cut it at other places. 4 when a part is
 * locked: a version from before would lay its connectors out anew, and a part that is printed already would not fit any more. Else 1.
 */
export const recipeVersion = (pegs: PegChoice | undefined, pose?: Pose | null, locks?: Locks): Recipe['version'] => (locks && Object.keys(locks).length ? 4 : pose ? 3 : pegs && (pegs.shape || pegs.joints || pegs.all || (pegs.on && (pegs.layout ?? 1) >= 2)) ? 2 : 1);
/** The same for both ways round. */
export const jointKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** The part whose cut made the joint between these two: what their names have in common. */
export function partedAt(a: string, b: string): string {
  const p = a.split('.'), q = b.split('.');
  let k = 0;
  while (k < p.length && k < q.length && p[k] === q[k]) k++;
  return p.slice(0, k).join('.');
}
/** A cut that left a flat face with nothing on it: the part that was cut, and the way the piece came off; `aside`: the way it does where that one catches. */
export interface FlatCut { cut: string; way: Vec3 | null; cleanup?: number; aside?: Vec3 }
/** Whether these two meet in such a face: it was made by the cut that parted them. */
export const flatBetween = (parts: readonly { key: string; flats?: readonly FlatCut[] }[], between: readonly [string, string]): boolean => { const at = partedAt(...between); return parts.some((p) => between.includes(p.key) && p.flats?.some((f) => f.cut === at)); };
/** The most that can be stored of a connector set by hand: how far two pins stand apart, and how far one sits from the middle of its joint. */
export const TUNE_MOST = { betweenMm: 100, atMm: 200 } as const;
/** What was chosen by hand for a joint, if it can be understood. */
/**
 * A choice without the numbers that only another connector knows: a pin the part turns on, room of less than none and, but for loose pegs,
 * three of them. They stay behind when another connector is chosen after they were set. Any other number is left for `tuned` to judge.
 */
export function knownNumbers<T extends HandChoice>(o: T): T {
  const { gapRangeMm: [least], loose } = splitterDefaults.pegs, round = o.mode === 'dowel', three = round || o.mode === 'on';
  const turns = !round && typeof o.pivot === 'boolean', tight = !round && typeof o.gapMm === 'number' && o.gapMm < least && o.gapMm >= loose.round.roomRangeMm[0], many = !three && o.count === 3;
  if (!turns && !tight && !many) return o;
  const { pivot, gapMm, count, ...rest } = o;
  return { ...rest, ...(!turns && pivot !== undefined && { pivot }), ...(!tight && gapMm !== undefined && { gapMm }), ...(!many && count !== undefined && { count }) } as T;
}
/** How many joints a kept design has with such numbers: they are left out when it is read, and that is said. */
export const leftNumbers = (raw: unknown): number => Object.values((raw as Recipe | null)?.pegs?.joints ?? {}).filter((o) => isHand(o) && knownNumbers(o) !== o).length;
function sharedPeg(p: Peg): boolean {
  const vec = (v: Vec3): boolean => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const unit = (v: Vec3): boolean => vec(v) && Math.abs(Math.hypot(...v) - 1) < 1e-5;
  const size = (n: number): boolean => Number.isFinite(n) && n > 0 && n <= 2 * TUNE_MOST.betweenMm;
  return !!p && vec(p.at) && unit(p.way) && unit(p.side) && Math.abs(dot(p.way, p.side)) < 1e-5
    && size(p.widthMm) && size(p.lengthMm) && (p.shape === undefined || PEG_SHAPES.includes(p.shape))
    && [p.roomMm, p.openMm, p.growMm].every((v) => v === undefined || v === 0 || size(v))
    && (p.sized === undefined || p.sized === true) && (p.pivot === undefined || (p.pivot === true && !!p.drill))
    && (p.drill === undefined || (!!p.drill && size(p.drill.nextMm) && p.drill.nextMm >= p.widthMm && size(p.drill.endMm)))
    && (p.filament === undefined || (!!p.filament && !p.drill && size(p.filament.holeMm) && p.filament.holeMm >= p.widthMm))
    && (p.pointed === undefined || p.pointed === true)
    && (p.apartMm === undefined || (size(p.apartMm) && p.apartMm < p.lengthMm))
    && (p.roofMm === undefined || (Number.isFinite(p.roofMm) && p.roofMm >= 0 && p.roofMm <= p.lengthMm / 2));
}
export function readOverride(o: unknown): JointChoice | null {
  if ((o as JointChoice | null)?.mode === 'magnet') return readMagnet(o);
  if ((o as JointChoice | null)?.mode === 'eye') return readEye(o);
  const r = o && typeof o === 'object' ? knownNumbers(o as HandChoice) : null, size = (v: unknown): boolean => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= TUNE_MOST.betweenMm);
  if (!r || !(r.mode === undefined || MODES.includes(r.mode)) || !(r.on === undefined || typeof r.on === 'string') || !(r.loose === undefined || typeof r.loose === 'boolean') || !(r.taper === undefined || (!!r.taper && typeof r.taper === 'object' && TAPER_KEYS.every((k) => { const v = r.taper![k]; return v === undefined || (typeof v === 'number' && v >= TAPER_RANGE[k][0] && v <= TAPER_RANGE[k][1]); }))) || !(r.shape === undefined || PEG_SHAPES.includes(r.shape)) || !size(r.widthMm) || !size(r.depthMm) || !size(r.betweenMm) || !tuned(r)) return null;
  if (r.shared !== undefined && (!Array.isArray(r.shared) || !r.shared.every(sharedPeg))) return null;
  return { ...(r.shared && { shared: r.shared }), ...(r.mode && { mode: r.mode }), ...(typeof r.loose === 'boolean' && { loose: r.loose }), ...(r.shape && { shape: r.shape }), ...(r.widthMm !== undefined && { widthMm: r.widthMm }), ...(r.depthMm !== undefined && { depthMm: r.depthMm }), ...(r.on !== undefined && { on: r.on }), ...(r.gapMm !== undefined && { gapMm: r.gapMm }), ...(r.turnDeg !== undefined && { turnDeg: r.turnDeg }), ...(r.count !== undefined && { count: r.count }), ...(r.pivot && { pivot: true }), ...(r.betweenMm !== undefined && { betweenMm: r.betweenMm }), ...(r.at && { at: [r.at[0], r.at[1]] as const }), ...(r.tiltDeg !== undefined && { tiltDeg: r.tiltDeg }), ...(r.towardDeg !== undefined && { towardDeg: r.towardDeg }), ...(r.taper && { taper: Object.fromEntries(TAPER_KEYS.flatMap((k) => (r.taper![k] === undefined ? [] : [[k, r.taper![k]]]))) }) };
}
const MODES: readonly unknown[] = ['on', 'off', 'pin', 'taper', 'filament', 'dowel'], TAPER_KEYS = ['heightMm', 'taperDeg', 'coverShare', 'gapMm'] as const;
/** The gap, turn, count and place of a connector: each missing, or one its sliders can set. */
function tuned({ mode, gapMm, turnDeg, count, pivot, at, tiltDeg, towardDeg }: HandChoice): boolean {
  const { gapRangeMm, hand, loose } = splitterDefaults.pegs, within = (v: unknown, [least, most]: readonly [number, number]): boolean => v === undefined || (typeof v === 'number' && v >= least && v <= most);
  return within(gapMm, mode === 'dowel' ? loose.round.roomRangeMm : gapRangeMm) && within(turnDeg, hand.turnDeg) && within(tiltDeg, hand.tiltDeg) && within(towardDeg, hand.towardDeg) && (count === undefined || count === 1 || count === 2 || (count === 3 && (mode === 'on' || mode === 'dowel'))) && (pivot === undefined || (typeof pivot === 'boolean' && mode === 'dowel')) && (at === undefined || (Array.isArray(at) && at.length === 2 && at.every((v) => typeof v === 'number' && Math.abs(v) <= TUNE_MOST.atMm)));
}
const HOLDS = ['two', 'peg', 'pin', 'one'] as const;
/** A magnet of a size that can be made (`magnetDefaults.customMm`), and which hold. Nothing is guessed: one that cannot be understood is refused. */
function readMagnet(o: unknown): MagnetChoice | null {
  const { magnet, hold, sharedPairs, shared } = o as Partial<MagnetChoice>, { diameter, thick } = magnetDefaults.customMm, size = (v: unknown, [least, most]: readonly [number, number]): boolean => typeof v === 'number' && v >= least && v <= most;
  if (!magnet || typeof magnet !== 'object' || !size(magnet.diameterMm, diameter) || !size(magnet.thickMm, thick) || !(hold === undefined || HOLDS.includes(hold))) return null;
  if (shared !== undefined && (!Array.isArray(shared) || !shared.every(sharedPeg))) return null;
  const vector = (v: Vec3): boolean => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  if (sharedPairs !== undefined && (!Array.isArray(sharedPairs) || sharedPairs.length > 2 || !sharedPairs.every((pair) =>
    pair?.magnet?.diameterMm === magnet.diameterMm && pair.magnet.thickMm === magnet.thickMm && Number.isFinite(pair.gapMm)
    && Array.isArray(pair.pockets) && pair.pockets.length === 2 && pair.pockets.every((p: Pocket) =>
      p && vector(p.at) && vector(p.magnetAt) && vector(p.way) && Math.abs(Math.hypot(...p.way) - 1) < 1e-5
      && size(p.diameterMm, [magnet.diameterMm, 2 * diameter[1]]) && size(p.depthMm, [magnet.thickMm, 2 * thick[1]])
      && (p.mark === 'seen' || p.mark === 'hidden'))))) return null;
  return { mode: 'magnet', ...(sharedPairs && { sharedPairs }), ...(shared && { shared }), magnet: { diameterMm: magnet.diameterMm, thickMm: magnet.thickMm }, ...(hold && { hold }) };
}
const EYES = ['flat', 'fixed', 'turn'] as const;
/** An eye of a kind, and of a tightness, that can be made. */
function readEye(o: unknown): EyeChoice | null {
  const { eye, tight } = o as Partial<EyeChoice>;
  if (!EYES.includes(eye as never) || !(tight === undefined || (eye !== 'flat' && Number.isInteger(tight) && tight >= 0 && tight < eyeDefaults.gripShares.length))) return null;
  return { mode: 'eye', eye: eye!, ...(tight !== undefined && { tight }) };
}
/** Whether what a recipe says of its magnets as a whole can be made: a layout this version knows, and a room in the range the screen offers. Joints with magnets need it. */
function soundMagnets({ magnets, joints }: PegChoice): boolean {
  const [least, most] = magnetDefaults.roomRangeMm;
  if (magnets === undefined) return !Object.values(joints ?? {}).some(isMagnet);
  return !!magnets && Number.isInteger(magnets.layout) && magnets.layout >= 1 && magnets.layout <= MAGNET_LAYOUT && typeof magnets.roomMm === 'number' && magnets.roomMm >= least && magnets.roomMm <= most;
}
/** Parts made hollow inside, by part. Not a step either: cuts always go through solid parts, and the rooms are made at the end. */
export interface HollowChoice { on: boolean; wallMm: number; solidMm: number }
/**
 * Each part turned the way it needs least support when it is saved. Which way follows from its shape. `stay`: parts that are left as they stand.
 * `tilt`: domes, by part: printed tilted with their own support (true), or the usual way (false) (CX-58). A shell gets it when it is cut off by
 * a plan, so a split from before has none, and lies as it did. 'brace': standing on its edge with a brace instead; 'best': whichever of the two turns
 * out better, kept as that as soon as both are worked out, so that a split from before opens as it was. `props`: parts that would fall over are turned, or get a brim or props of their own
 * (CX-51); missing in a split from before, which lies as it did. 'steady', as soon as parts are laid anew: turned or with a brim, but nothing of ours is put under a part, as real prints
 * showed that it sticks and leaves the skin rough (owner, 2026-12-28). 'large': with that too, but not for small parts; only a person chooses it. true: for small parts as well, which only
 * splits from before that day have: nothing in the app chooses it any more.
 */
export type DomeWay = boolean | 'brace' | 'best';
export type Props = boolean | 'steady' | 'large';
/** Support of ours was asked for, for all parts that need it. */
export const withOurs = (props: Props | undefined): boolean => props === true || props === 'large';
/** `goal`: what all parts are laid for (W-65), and `hand`: what a part was laid for by hand instead, or 'own' for how it is laid by the rest of this. Both are missing until someone chooses; the parts lie as before then. */
export interface LayChoice { on: boolean; stay: string[]; tilt?: Record<string, DomeWay>; props?: Props; goal?: Goal; hand?: Record<string, ByHandWay>; /** Of a part laid by hand as 'own': the side of it that lies down, a direction of length 1 (since 2026-12-29). */ down?: Record<string, [number, number, number]>; /** Of those, the parts that Position for me laid and nobody by hand: it may lay them anew. */ posed?: string[]; /** Laid on a flat side first, and hollow parts with the hollow side down (`flatWayUp`). Missing: as before 2026-12-28, so that an older split comes out the same; true: by the first rule for it, 2: by the one since 2026-12-29 (`FlatRule`). */ flat?: FlatFirst; /** True: turned on by the Print page, not by a person, so it is not saved. False: turned off by hand. */ auto?: boolean; /** Support of ours holds by small necks that are one with the part, as a person chose. Missing: it only touches. */ necks?: true; /** Bambu Studio makes support, as a person chose while the model is open. Not saved: opened again, there is none. */ slicer?: true }
/** By which rule parts lie on a flat side first, as it is saved: true is the first one. */
export type FlatFirst = true | 2;
/** What a new split is laid by. */
export const FLAT_NOW: FlatFirst = 2;
export type ByHandWay = Goal | 'own';
const isGoal = (v: unknown): v is Goal => (GOALS as readonly unknown[]).includes(v);
/** Parts laid for printing, held where they need it unless that was switched off. */
export const laidAnew = (l: LayChoice): LayChoice => ({ ...l, on: true, props: l.props ?? 'steady' });
/** After Split it for me: laid the best way up, with the support of Bambu Studio. Holders of our own only when they are asked for (owner, 2026-12-28). */
export const laidFlat = (l: LayChoice): LayChoice => ({ ...l, on: true, ...(!l.on && { flat: FLAT_NOW }) });
/** Nobody chose how the parts lie. */
export const layOpen = (l: LayChoice): boolean => !l.stay.length && !l.tilt && l.props === undefined && !l.goal && !l.hand && !l.down;
/** What of it is saved: what a person chose. Laid by the Print page alone, only how our support holds, as the page lays the parts again. */
export function layKept({ auto, slicer: _, ...lay }: LayChoice): LayChoice | null {
  if (auto && layOpen(lay)) return lay.necks ? { on: false, stay: [], necks: true } : null;
  return lay.on || lay.stay.length > 0 || lay.tilt || lay.props !== undefined || lay.necks ? lay : null;
}
/** A part cut along a loop drawn on it dot by dot (Draw dots) that is not flat: the dots, in the part's own place, and whether the line followed grooves. */
export interface SeamStep {
  part: string;
  seam: { dots: [number, number, number][]; groove: boolean };
  /**
   * How the line through the dots was made: `DRAWN_CLEANUP`, with corners kept. Missing in recipes from before 2026-12-22: the line of then, so that it is
   * cut again exactly so. Versions from before refuse a step with it, instead of cutting along another line; that is why it is `cleanup` and not a field
   * of its own: they let any other field on this step pass, and would cut along the old line without a word.
   */
  cleanup?: number;
}
/** What a cut along drawn dots is made and kept with: turns of 55° or more at a dot stay corners. Its own number: `CLEANUP` is that of splits by object and colour. */
export const DRAWN_CLEANUP = 7;
/**
 * A part cut along a closed line on its skin that was worked out, not drawn (Split it for me: a limb where it goes into another colour, a
 * shell along its rim): the line, in the part's own place, and the way the piece comes off. Its flat floor lies across that way.
 * `rim`: the line lies in a groove, that of a shell or of a limb, and the cut goes on outward through that groove. `shell`: it is a shell's,
 * whose rim is left thicker from cleanup 31 on; a step without it is cut as before. `foot`: points round
 * the root of the limb beyond the line (a tail under the rim of a shell); what lies inside them comes off with the piece. A foot came
 * with cleanup 5, and a step with one is kept with its `cleanup` beside it: a version from before refuses a cleanup on such a step,
 * and so does not leave the foot out without a word. A step kept without a foot has no cleanup, and is cut as it was.
 */
export interface LoopStep { part: string; loop: { points: [number, number, number][]; way: [number, number, number]; rim?: boolean; shell?: boolean; foot?: [number, number, number][]; /** A plane the pocket round the foot ends at, on the side its normal points to: only with a foot. */ footStop?: { normal: [number, number, number]; point: [number, number, number] } }; cleanup?: number }
/** The step for a cut along a line that was worked out, kept with the cleanup of now when it has a foot. */
/** A band round a part cut off as a ring of its own, the bead of another colour round a shell (CX-64): `points` the line between the two, `way` the way the middle looks. Builds before it refuse a recipe with it. */
export interface BandStep { part: string; band: { points: [number, number, number][]; way: [number, number, number] } }
export const loopStep = (part: string, edge: { loop: [number, number, number][]; way: [number, number, number]; rim?: boolean; shell?: boolean; foot?: [number, number, number][]; footStop?: { normal: [number, number, number]; point: [number, number, number] } }): LoopStep =>
  ({ part, loop: { points: edge.loop, way: edge.way, ...(edge.rim && { rim: true }), ...(edge.shell && { shell: true }), ...(edge.foot && { foot: edge.foot }), ...(edge.foot && edge.footStop && { footStop: { normal: edge.footStop.normal, point: edge.footStop.point } }) }, ...(edge.foot && { cleanup: CLEANUP }) });
/**
 * A part cut along any closed line with the splitting tools (CX-56): the line in the part's own place, about the way the piece comes off, and the
 * plug that has the outline of the cut (`shape`; null: none), on the piece or on the body. With all numbers it was made with, so that it is made
 * again exactly so whatever they are then. Versions from before refuse a step they do not know.
 */
export interface OutlineStep { part: string; outline: { line: Vec3[]; way?: Vec3; shape: PlugShape | null; on: 'part' | 'body'; sizes: LoopPlugSizes } }
/** The numbers a cut along a line is planned and made with now. */
export const outlineSizes = (): LoopPlugSizes => ({ ...splitterDefaults.loopPlug, overhangDeg: splitterDefaults.wayUp.overhangDeg });
/**
 * A part cut along a closed line with a joint that tapers in from the line and then is flat (W-75): the line in the part's own place, the way the
 * part inside it comes off, and which of the two has the raised side. With all numbers it was made with. Versions from before refuse a step they do not know.
 */
export interface TaperStep { part: string; taper: { line: Vec3[]; way: Vec3; on: 'part' | 'body'; shape: EdgeTaperShape; sizes: EdgeTaperSizes } }
/** The numbers a new one is made with, but for what a person can set. */
export const taperSizes = (): EdgeTaperSizes => {
  const { deepMm: _, leanDeg: _1, gapMm: _2, range: _3, openMm2: _4, less, ...own } = splitterDefaults.taperCut;
  return { ...splitterDefaults.curveCut, ...own, less: [...less], madeIsSkin: true, beadMm: splitterDefaults.seamBeadMm, around: { ...splitterDefaults.edgeCut.groove, ...splitterDefaults.edgeCut.clean } };
};
/** For cuts by hand: nothing of the joint is seen from outside beside its seam either. The joints of a planned figure are as they were: three of 38 made-up ones lost a taper by it (2027-01-01). */
export const handSizes = (): EdgeTaperSizes => ({ ...taperSizes(), openMm2: splitterDefaults.taperCut.openMm2 });
/** For the joints of a planned figure, which nobody draws again: closer along the line, at twice the time. */
export const jointSizes = (): EdgeTaperSizes => {
  const sizes = taperSizes(), { stepMm, mostSteps, turnMm, awayMm } = splitterDefaults.naturalJoints.close;
  return { ...sizes, stepMm, mostSteps, around: { ...sizes.around!, clear: { ...sizes.around!.clear!, turnMm, awayMm } } };
};
export const taperShape = (): EdgeTaperShape => { const { deepMm, leanDeg, gapMm } = splitterDefaults.taperCut; return { deepMm, leanDeg, gapMm }; };
/** More dots than this are no line of ours. */
const OUTLINE_MOST = 4000;
/** The most a saved step of colours touched up by hand may have. */
const TOUCH_MOST = 5000;
/** So many triangles of one place at most (`HealMark.only`). */
const ONLY_MOST = 500_000;
/** A part enhanced (CX-36): finer triangles and a smooth surface, with the settings it was made with, so it is made again the same. */
export interface EnhanceStep { part: string; enhance: { creaseDeg: number; smoothDeg: number; maxLevels: number; fits: number; /** How many times four triangles for one it made: made again exactly so. */ levels?: number } }
/**
 * The whole model made lighter before any cut (CX-45d): what it was made with, what came of it, and its `print`, which tells the result
 * from any other. Made again it must give the same print, or it is refused: the steps after it are for exactly those triangles. (A
 * trial of this inside a split by colour was called `lighter`; a recipe with that is still refused.)
 */
export interface LightenStep { part: string; lighten: { moveMm: number; colour: number; /** Missing only before it is made. */ done?: { toleranceMm: number; print: string; /** Which triangles were left alone, as places near them failed; missing when it was made before there were any. */ frozen?: string; before: number; after: number; movedMm: number } } }
/**
 * The whole model made ready before any cut (CX-62): the jobs that were asked for, with the settings they were done with, and what each
 * did (`done`, missing only before it is made). Made again, only what was done is done. `all`: by the button for all of it. `from`: the
 * triangles it had.
 */
export interface ReadyStep { part: string; ready: { /** What was protected. */ protect?: Spared; jobs: ReadyJob[]; sizes: ReadySizes; all?: true; from?: number; done?: ReadyDone } }
/**
 * A part in two pieces along a line drawn across it (CX-36): points in the part's own place, in order, and the way the cut goes in
 * (the way it was looked at). The smaller piece gets the connector across the new face.
 */
/** The sizes a connector across a divided face was made with, kept with the step so it is made again the same. */
export interface DivideSizes { endGapMm: number; aroundMm: number; widthsMm: number[]; overhangDeg: number; ledgeMm: number; behindMm: number; deepMm: number; mostDeepMm: number; leastDeepMm: number; insetsMm: number[] }
export const DIVIDE_SIZE_KEYS = ['endGapMm', 'aroundMm', 'widthsMm', 'overhangDeg', 'ledgeMm', 'behindMm', 'deepMm', 'mostDeepMm', 'leastDeepMm', 'insetsMm'] as const satisfies readonly (keyof DivideSizes)[];
const DIVIDE_SIZE_LISTS = ['widthsMm', 'insetsMm'] as const;
/** What a saved size may be, whatever the settings are now: a damaged file is refused, a file from another version is still read. */
const DIVIDE_SIZE_RANGE: Record<(typeof DIVIDE_SIZE_KEYS)[number], [number, number]> = {
  endGapMm: [0, 5], aroundMm: [0, 50], widthsMm: [0.5, 100], overhangDeg: [0, 89], ledgeMm: [0, 10], behindMm: [0, 20], deepMm: [0.1, 50], mostDeepMm: [0.1, 50], leastDeepMm: [0.1, 50], insetsMm: [0, 50],
};
/** The most a saved Enhance may ask for, whatever the settings are now: the worker still refuses one with too many triangles. */
const ENHANCE_MOST = { levels: 6, fits: 20 };
export interface DivideStep { part: string; divide: { line: [number, number, number][]; along: [number, number, number]; connector: { kind: ConnectorChoice; gapMm: number }; sizes?: DivideSizes } }
/**
 * A part larger than the plate cut into a grid of pieces that slide into each other (`gridCut` in packages/mesh). Where the cuts lie is kept as
 * shares of the part's own box, so that they go with it when it is made larger; the sizes of the rails are kept, and stay.
 */
export interface GridStep { part: string; grid: GridAsk & { sizes: GridSizes } }
/** The largest piece a printer takes, clear of its edges. */
export const gridRoom = ({ widthMm, depthMm, heightMm }: { widthMm: number; depthMm: number; heightMm: number }): [number, number, number] => [widthMm, depthMm, heightMm].map((v) => v - 2 * splitterDefaults.gridCut.edgeMm) as [number, number, number];
/** A grid as it is cut now, for a printer of this size. */
export function gridAsk(cuts: GridCuts, { widthMm, depthMm, heightMm }: { widthMm: number; depthMm: number; heightMm: number }): GridStep['grid'] {
  const { gapMm, endGapMm, rails, places: _, ...sizes } = splitterDefaults.gridCut;
  return { cuts: structuredClone(cuts), gapMm, endGapMm, mostMm: gridRoom({ widthMm, depthMm, heightMm }), sizes: { ...sizes, rails: rails.map((q) => ({ ...q })) } };
}
/** Settings kept with a step: the same names as now, each a number near what it may be. A damaged one is refused, one from another version is read. */
function alike(v: unknown, like: object): boolean {
  if (!v || typeof v !== 'object') return false;
  return Object.entries(like).every(([k, l]) => {
    const x = (v as Record<string, unknown>)[k];
    return typeof l === 'object' ? alike(x, l as object) : typeof x === 'number' && Number.isFinite(x) && x >= 0 && (l === 0 || (x >= l / 50 && x <= 50 * l));
  });
}
/** Whether the model can still be made lighter after these steps: only when they left it whole and it was not made lighter yet. The button and the reader both go by this. */
export const uncutSteps = (cuts: readonly CutStep[]): boolean => cuts.every((c) => 'enhance' in c || 'smooth' in c || 'ready' in c || 'touch' in c || 'sculpt' in c || 'even' in c || 'free' in c || 'shift' in c || 'size' in c);
/**
 * Colours of the whole model touched up by hand (CX-66): what was clicked and brushed, in the order it was done, each on what the ones before
 * it left. One step for all that was done in a row; each can still be undone by itself.
 */
export interface TouchStep { part: string; touch: { marks: HealMark[]; sizes: TouchSizes; /** What was protected. */ protect?: Spared } }
/** The shape brushed by hand, stroke after stroke (`Sculptor` in packages/mesh). `fineMm`: its triangles were divided first, to sides no longer than this. */
export interface SculptStep { part: string; sculpt: { strokes: BrushStroke[]; folds: FoldSizes; sizes: BrushSizes; fineMm?: number; protect?: Spared } }
/** Wide surfaces made even (`evenWide` in packages/mesh, CX-82). `share`: how much of the way they went, 0 to 1. */
export interface EvenStep { part: string; even: { share: number; sizes: EvenWideSizes; folds: FoldSizes; protect?: Spared } }
export type EvenWideSizes = EvenSizes & { eyeMm: number; inMm2: number };
/** `fill`: of a click that fills an area between grooves (CX-67). */
export type TouchSizes = HealSizes & { fill: FillSizes };
/** Only for laying lines even: what `colourLines` does before that is not a touch-up. */
const lineSizes = (): TouchSizes['lines'] => { const { grooves: _g, softMm: _s, hueOff: _h, sameShade: _a, shadows: _w, ownShade: _o, details: _d, hold: _l, ...lines } = splitterDefaults.colourLines; return lines; };
export const touchSizes = (): TouchSizes => {
  const { reachMm, mostReachMm, mostMm2, smudgeMm, rimMm, roundMm, differs, mostDiffers, leastShare, holeMm2, light, alike, strokeTimes, crumbMm2, foldCos } = splitterDefaults.heal, { grooveMm, aroundMm, neck, middle, through, edgeMm, lowMm, islandShare, betweenMm, evenMm, mostMm, stripes } = splitterDefaults.fill;
  return { reachMm, mostReachMm, mostMm2, smudgeMm, rimMm, roundMm, differs, mostDiffers, leastShare, holeMm2, light, alike, strokeTimes, crumbMm2, foldCos, lines: lineSizes(), picture: { ...splitterDefaults.alongPicture }, mostColours: splitterDefaults.filaments.most, fill: { grooveMm, aroundMm, neck, middle, through, edgeMm, lowMm, islandShare, betweenMm, evenMm, mostMm, stripes: { ...stripes } } };
};
/** The sizes something is freed with; kept with the step, so that it is made again the same. What the printer needs is in mm; how far colours ran follows the size of the model. */
export type FreeSizes = SmallGapSizes & CleanSizes;
export const freeSizes = (gapMm: number, tallMm: number = splitterDefaults.free.cleanTallMm): FreeSizes => {
  const { clean, cleanTallMm } = splitterDefaults.free, f = tallMm / cleanTallMm;
  return { ...clean, bleedMm: f * clean.bleedMm, sharedMm: f * clean.sharedMm, ownMm2: f * f * clean.ownMm2, ...smallGapDefaults, gapMm };
};
/** One thing to free: its triangles and those beside it where it stays joined (`packChoice`), null where the engine is to choose. `slit`: it cannot be lifted off, so the gap was cut into what it lies on. */
export interface FreeThing { name: string; object: string; joined: string | null; slit?: true }
/** Part of the whole model was moved with a soft edge (`SoftMover`): `object` as `packChoice` gives it, and how far it went, mm. */
export interface ShiftStep { part: string; shift: { object: string; softMm: number; offset: Vec3 } }
/** The sizes a gap is cut with; how wide it is comes with the others. */
export type SlitCut = Omit<SlitSizes, 'gapMm'>;
/** Things of the whole model that touch something else were given a little air (`smallGaps`, or `slit`), one after the other: only those that came free. `slit`: the sizes for the second; a step from before it came has none, and does only the first. */
export interface FreeStep { part: string; free: { things: FreeThing[]; sizes: FreeSizes; slit?: SlitCut } }
/** Of what was tried only what came free, each with the way it did, so that it is made again the same. */
export function cameFree({ things, sizes, slit }: FreeStep['free'], results: readonly (string | null)[], slits: readonly (object | null)[]): FreeStep['free'] {
  const kept = things.flatMap(({ name, object, joined }, i): FreeThing[] => (results[i] === null ? [{ name, object, joined, ...(slits[i] && { slit: true as const }) }] : []));
  return { things: kept, sizes, ...(slit && kept.some((t) => t.slit) && { slit }) };
}
const REJOIN_SIZES = ['hairMm', 'onMm', 'filmRoundings', 'offMm3', 'offMm2', 'sampleMm', 'edgeMm'] as const satisfies readonly (keyof RejoinSizes)[];
/**
 * A correction after the cut: `part`, the body, and the parts in `gone` become one again, as `whole` was before the first cut that changes, less what each
 * cut that stays took out of it (`gaps`: the part it was made in, and what was left of that). `sizes`: what is too little to be a part of it (`rejoin.ts`). All other parts stay to the last bit.
 */
export interface RejoinStep { part: string; rejoin: { whole: string; gone: string[]; gaps: string[][]; sizes: RejoinSizes } }
/**
 * The whole model made another size after it was made ready at the one it had (`newSize.ts`). The part keeps its name. Without such steps before the cuts a new size is
 * only another `tallMm`. Builds from before refuse a recipe with it.
 */
export interface SizeStep { part: string; size: { factor: number } }
/** A part taken away for good, such as a lock of hair nobody wants to print: all others stay as they are (owner, 2026-12-28). Never the last one. */
export interface DropStep { part: string; drop: true }
/** The parts that were deleted, by their keys. */
export const deletedOf = (cuts: readonly { part: string }[]): string[] => cuts.flatMap((c) => ('drop' in c ? [c.part] : []));
export type CutStep = (SizeStep | DropStep | FreeStep | ShiftStep | TouchStep | SculptStep | EvenStep | RejoinStep | StraightStep | ObjectStep | BaseStep | RepairStep | SmoothStep | SeamStep | LoopStep | EnhanceStep | LightenStep | ReadyStep | DivideStep | OutlineStep | TaperStep | BandStep | GridStep) & Seamed & {
  /**
   * The volume of each part the step made, in their order, mm3: kept so that it shows when the step comes out otherwise when it is
   * made again (a newer version may cut otherwise). Then the steps after it, made for the parts as they were, are not made. Missing
   * in recipes from before 2026-12-21.
   */
  made?: number[];
  /** After the last step of a plan that was cut: the number and the colour of each part there is then. Missing in recipes from before 2026-12-27, whose parts are numbered in the order they were made. */
  looks?: PartLooks;
  /** One step for the person together with the one before it, as the cuts of a plan are: Undo takes back all of them. Missing in recipes from before 2026-12-28, where each cut of a plan is a step. */
  withLast?: true;
};
/** The numbers and colours of parts, by their names. `version`: how they are written, 1 since 2026-12-27. */
export interface PartLooks { version: 1; parts: Record<string, { number: number; tint?: string }> }
/** Numbers and colours as they were kept, or undefined when any of it cannot be understood: then the parts are numbered as they are made, as in older recipes. */
function readLooks(raw: unknown): PartLooks | undefined {
  const l = raw as PartLooks | null, rgb = /^rgb\(\d{1,3},\d{1,3},\d{1,3}\)$/;
  if (l?.version !== 1 || !l.parts || typeof l.parts !== 'object' || Array.isArray(l.parts)) return undefined;
  const all = Object.entries(l.parts);
  if (!all.length || all.length > 10000 || !all.every(([, p]) => Number.isInteger(p?.number) && p.number > 0 && (p.tint === undefined || (typeof p.tint === 'string' && rgb.test(p.tint)))) || new Set(all.map(([, p]) => p.number)).size !== all.length) return undefined;
  return { version: 1, parts: Object.fromEntries(all.map(([k, p]) => [k, { number: p.number, ...(p.tint && { tint: p.tint }) }])) };
}
/** The volumes of the parts a step made, as they are kept with it. */
export const madeOf = (volumesMm3: readonly number[]): number[] => volumesMm3.map((v) => Math.round(v * 1e4) / 1e4);
/** Whether a step made again gave the parts it gave when it was kept: as many, each of the same volume but for rounding. */
export const sameMade = (made: readonly number[], volumesMm3: readonly number[]): boolean => made.length === volumesMm3.length && made.every((v, i) => Math.abs(v - volumesMm3[i]!) <= 1e-3 + 1e-4 * v);
/**
 * Whether a kept step, made again, came out otherwise than when it was kept. With the volumes it was kept with: by those. Without
 * them, and only in a recipe that was never kept with any (`checked` missing: one from before 2026-12-21): when a check that is newer
 * than the step held something back (`CleanSplit.safer`), which it did not then. In a recipe that is `checked`, a step without volumes
 * says nothing: the checks were there when it was kept.
 */
export const madeOtherwise = (step: CutStep, volumesMm3: readonly number[], safer: boolean, checked: boolean): boolean => (step.made ? !sameMade(step.made, volumesMm3) : !checked && safer);
/**
 * The step of a split as it is kept. A split by colour (a list of masks) is never deeper: it is filled and connected, or as cut.
 * `clean`: fill, connector and flat seat as asked; `depthMm`: of one object, how much of the inside goes along.
 */
export function splitStep(part: string, object: string | string[], clean: { fill: boolean; connector: ConnectorChoice; seat?: boolean; slant?: boolean } | undefined, depthMm: number, gapMm: number, smoothSeam: boolean): ObjectStep {
  const colours = Array.isArray(object);
  return {
    part, object,
    ...(clean ? { fill: clean.fill, connector: { kind: clean.connector, gapMm }, cleanup: CLEANUP, ...(clean.seat && { seat: { thickMm: splitterDefaults.pegs.wallMm } }), ...(clean.slant && !colours && tapers(clean.connector) && { slant: true as const }) } : depthMm > 0 && !colours ? { deeper: { depthMm, gapMm } } : {}),
    ...(colours && { smoothSeam }),
  };
}
/** The connectors that can give an eye its tapered back: the automatic one, and from cleanup 16 a taper asked for. */
const tapers = (kind: unknown, cleanup: number = CLEANUP): boolean => kind === 'auto' || (kind === 'plug' && cleanup >= PULL_CLEANUP);
/**
 * The steps tried in turn for a part of a plan: filled and connected as chosen, then without a connector, then as it is cut. They are
 * steps like those of a split by hand, with the cleanup of now: without it an eye got no tapered back (found 2026-12-22).
 */
export function planTries(part: string, object: string, connector: ConnectorChoice | 'seat', gapMm: number, plug?: PlugChoice, stand?: ObjectStep['stand'], end?: Plane, slant = false): ObjectStep[] {
  const filled = (kind: ConnectorChoice): ObjectStep => ({ ...splitStep(part, object, { fill: true, connector: kind }, 0, gapMm, false), ...(plug && tapers(kind) && { plug }), ...(slant && tapers(kind) && { slant: true as const }), ...(stand && tapers(kind) && { stand }), ...(end && { end }) });
  return [...(connector === 'none' ? [] : [filled(connector === 'seat' ? 'plug' : connector)]), filled('none'), { part, object }];
}
/** A place that is not named again: a point on it at the size of the recipe, mm, and its colour. */
export interface LeftPlace { at: Vec3; hex: string }
/** More than these are not kept. */
export const LEFT_MOST = 500;
/** What of them can be read: one that cannot is only named once more. */
const readLeft = (raw: unknown): LeftPlace[] => (Array.isArray(raw) ? raw.slice(-LEFT_MOST).flatMap((q: Partial<LeftPlace> | null) => (Array.isArray(q?.at) && q.at.length === 3 && q.at.every(Number.isFinite) && typeof q.hex === 'string' && /^#[0-9a-f]{6}$/.test(q.hex) ? [{ at: [...q.at] as Vec3, hex: q.hex }] : [])) : []);
/** `checked`: 1 once its steps are kept with what they made (`CutStep.made`); missing in recipes from before 2026-12-21. */
/** `pose`: how the 3D Editor turned or stretched it, before `tallMm` and `turns`. */
export interface Recipe { /** Version 6 sizes an OBJ by its triangles. Earlier splits replay with the original point list. */ version: 1 | 2 | 3 | 4 | 5 | 6; /** Version 5 keeps the feet of tilted parts. Older recipes use the browser's print choices. */ tiltFeet?: string[]; /** Parts that are finished, with the connectors and colors they keep. */ locks?: Locks; checked?: number; tallMm: number; turns: number; pose?: Pose; cuts: CutStep[]; names: Record<string, string>; pegs?: PegChoice; hollow?: Record<string, HollowChoice>; lay?: LayChoice; /** Protected places: of the one part there is after so many cuts. No triangles: they could not be read. */ kept?: Spared & { cuts: number }; /** Places whose colour looked wrong and is right as it is. */ left?: LeftPlace[]; /** Which filaments its colours and its parts have. Missing: nothing was chosen. */ paint?: Paint; /** Missing for a model that was cut before 2026-12-27: its colours stay as they were. */ clean?: TidyColours; /** Other splits of the same model, kept to compare (`splitsKept.ts`). A version from before leaves them out. */ splits?: SavedSplit[]; /** The plan of its parts, not cut yet; missing in a model kept before 2026-12-28. */ plan?: SavedPlan; /** A list of parts that could not be shown when the model was read, as it was, so that it is not lost. `steps`: the model it belongs to (`stampOf`), when only its content could not be read. */ planAside?: { plan: unknown; steps?: string } }

/** What a model with these steps looks like, in a few letters: the same after a reload, and whatever its pegs, names and measured volumes are. How the colours of its parts are cleaned counts, and which filaments it is painted with: the 3D Editor shows them so. */
export function stampOf({ tallMm, turns, pose, cuts, clean, paint }: Pick<Recipe, 'tallMm' | 'turns' | 'pose' | 'cuts' | 'clean' | 'paint'>): string {
  const raw = JSON.parse(JSON.stringify({ version: recipeVersion(undefined, pose), tallMm, turns, pose, cuts, names: {} })) as Recipe, r = readRecipe(raw) ?? raw;
  const inOrder = (_: string, v: unknown): unknown => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'made' && k !== 'looks' && k !== 'withLast').sort(([x], [y]) => (x < y ? -1 : 1))) : v);
  const text = JSON.stringify([r.tallMm, r.turns, r.pose ?? null, r.cuts, ...(cuts.length && (clean?.on || clean?.one.length) ? [clean] : []), ...(paint?.on ? [{ paint: tidyPaint(paint) }] : [])], inOrder);
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

/** The cut that took this part off with a flat back, asked for once more with a slanted one: all cuts, or null where that cannot be. `key`: the part. */
export function slantedCuts(cuts: readonly CutStep[], key: string): CutStep[] | null {
  const at = cuts.findIndex((c) => 'object' in c && typeof c.object === 'string' && `${c.part}.1` === key && !c.slant && !c.plug && tapers(c.connector?.kind)), all = at < 0 ? null : madeAnew(cuts);
  return all && all.map((c, i) => (i === at ? { ...c, slant: true as const } as CutStep : c));
}

/** What is read of a file to give it a first size: here, and where the 3D Editor opens one. */
export type FileSize = Pick<Opened, 'size' | 'up' | 'unitMm' | 'trimmed'>;
const highOf = (o: FileSize): number => o.size[o.up === 'y' ? 1 : 2]!;
/** Millimetres for each unit of the file that give a size one can believe, or null. By the height; of something flat, such as a sign, by its longest side. */
function likelyUnit(o: FileSize): number | null {
  const { shortestMm, tallestMm, metresMostMm } = splitterDefaults.height, fits = (v: number): boolean => v >= shortestMm && v <= tallestMm;
  const high = highOf(o), long = Math.max(...o.size), flat = high > 0 ? long : 0;
  // Some programs write millimetres where the file kind says metres.
  const units = [o.unitMm, 1].filter((u) => u < 1000 || long * u <= metresMostMm);
  return units.find((u) => fits(high * u)) ?? units.find((u) => high * u < shortestMm && fits(flat * u)) ?? null;
}
/**
 * The one rule for the first size of an opened model, in the 3D Splitter and the 3D Editor. Sites that make models by AI write a figure
 * 1 to 2 units long whatever its size, which a GLB file means as metres: such a size says nothing, so the longest side gets the usual one.
 */
export const defaultRecipe = (o: FileSize): Recipe => {
  const unit = likelyUnit(o), high = highOf(o), { usualMm } = splitterDefaults.height;
  return { version: o.trimmed ? 6 : 1, tallMm: unit !== null ? high * unit : high > 0 ? (usualMm * high) / Math.max(...o.size) : usualMm, turns: o.up === 'y' ? 1 : 0, cuts: [], names: {} };
};
/**
 * Where the first size of a model comes from: the file as it is written; its numbers taken as millimetres though its kind says metres
 * (`as-mm`); or neither, and the model starts at the usual size. The last two are guesses, and the person is told when the model opens.
 */
export function sizeSource(o: FileSize): { from: 'file' | 'as-mm' | 'usual'; /** How tall the file says it is, mm. */ saysMm: number } {
  const unit = likelyUnit(o);
  return { from: unit === null ? 'usual' : unit === o.unitMm ? 'file' : 'as-mm', saysMm: highOf(o) * o.unitMm };
}
/** Where a file lies, in its own numbers, standing on Z. */
export interface FileBox { low: Vec3; high: Vec3 }
/**
 * Millimetres for each unit of files that do not say theirs (STL, OBJ) and were added together, for each that is too small to be judged alone; null for the others. The parts of one figure have one unit: a
 * mouth of 3 mm beside a head of 40 mm is 3 mm high. So they count in millimetres as soon as one of them, or all of them where they lie, has a size one can believe; else all of them together get the usual size.
 */
export function unitsTogether(files: readonly FileBox[]): (number | null)[] {
  if (files.length < 2) return files.map(() => null);
  const sizeOf = ({ low, high }: FileBox): Vec3 => high.map((v, i) => v - low[i]!) as Vec3, sure = (b: FileBox): boolean => likelyUnit({ size: sizeOf(b), up: 'z', unitMm: 1 }) !== null;
  const all: FileBox = { low: [0, 1, 2].map((i) => Math.min(...files.map((f) => f.low[i]!))) as Vec3, high: [0, 1, 2].map((i) => Math.max(...files.map((f) => f.high[i]!))) as Vec3 };
  const { shortestMm, usualMm } = splitterDefaults.height, unit = files.some(sure) || sure(all) ? 1 : usualMm / Math.max(...sizeOf(all));
  return files.map((f) => (!sure(f) && f.high[2] > f.low[2] && Math.max(...sizeOf(f)) < shortestMm ? unit : null));
}
/** Whether the height in a file can be the one it is to be printed at. If not, the person is asked before connectors are chosen. */
export const heightLikely = (o: FileSize): boolean => { const { from, saysMm } = sizeSource(o), [least, most] = splitterDefaults.likelyHeightMm; return from === 'file' && saysMm >= least && saysMm <= most; };
/** The steps of a split made anew at the size it has: connectors are chosen again. Null when one of them hangs on the triangles it was made on. */
export function madeAnew(cuts: readonly CutStep[]): CutStep[] | null {
  const out: CutStep[] = [];
  for (const { made: _made, seams: _seams, ...step } of cuts) {
    if ('object' in step && !step.deeper) out.push({ ...step, ...((step.connector || step.fill) && { cleanup: CLEANUP }) } as CutStep);
    else if ('plane' in step) out.push(step as CutStep);
    else return null;
  }
  return out;
}
/** The one short line about a size that is a guess, or null for one that is in the file. `tall`: a length in words. */
export const sizeGuessWords = (o: FileSize, tall: (mm: number) => string): string | null => (sizeSource(o).from === 'file' ? null : `Opened at ${tall(defaultRecipe(o).tallMm)} tall.`);
/** Whether the size comes from the file, or is only the usual one. */
export const sizeFromFile = (o: Opened, tallMm: number): boolean => Math.abs(tallMm - defaultRecipe(o).tallMm) < 1e-6 && sizeSource(o).from !== 'usual';

/** Kept beside it. One that cannot be read is left out: the split of the design is not lost for it. */
function readSplits(raw: unknown): SavedSplit[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = (raw as Partial<SavedSplit>[]).flatMap((q): SavedSplit[] => {
    if (!q || typeof q.id !== 'string' || typeof q.name !== 'string' || !q.recipe || typeof q.recipe !== 'object') return [];
    const { splits: _, ...alone } = q.recipe as Recipe, recipe = readRecipe(alone);
    return recipe ? [{ id: q.id, name: q.name, recipe }] : [];
  }).slice(0, splitterDefaults.splits.most);
  return list.length ? list : undefined;
}
/** A recipe as it was kept, or null when any of it cannot be understood: a newer version may have written it. Never a part of it without saying so. */
/**
 * The plain reason a recipe that can otherwise be read is refused, or null. Pegs laid out as from layout 2 came with cleanup 4: a split
 * kept with an older cleanup beside them was never made by any version, so the file was mixed or changed by hand (lead review of PR 177).
 */
export function recipeProblem(raw: unknown): string | null {
  const r = raw as { pegs?: { layout?: unknown; older?: unknown }; cuts?: unknown } | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.cuts)) return null;
  // A cleanup this version does not know: a newer one kept the model, and its cuts could not be made again the same here. A cut along drawn
  // dots counts by a number of its own (`DRAWN_CLEANUP`), all others by `CLEANUP`.
  const newer = (r.cuts as { seam?: unknown; cleanup?: unknown; seams?: unknown }[]).flatMap((c) => {
    // The seams of a cut without a cleanup count by the same numbers.
    if (c && typeof c === 'object' && typeof c.seams === 'number' && Number.isInteger(c.seams) && c.seams > CLEANUP) return [{ is: c.seams, known: CLEANUP }];
    if (!c || typeof c !== 'object' || typeof c.cleanup !== 'number' || !Number.isInteger(c.cleanup)) return [];
    const known = c.seam !== undefined ? DRAWN_CLEANUP : CLEANUP;
    return c.cleanup > known ? [{ is: c.cleanup, known }] : [];
  }).sort((p, q) => q.is - p.is)[0];
  if (newer) return `They are marked cleanup ${newer.is}, which a newer version of Charm Studio wrote: this version knows up to ${newer.known}, and would make them otherwise.`;
  // A foot came with cleanup 5: a cut along a line that has one beside an older cleanup, or none, was never made by any version.
  const feet = (r.cuts as { loop?: { foot?: unknown }; cleanup?: unknown }[]).filter((c) => c && typeof c === 'object' && c.loop && typeof c.loop === 'object' && c.loop.foot !== undefined && !(typeof c.cleanup === 'number' && c.cleanup >= FOOT_CLEANUP));
  if (feet.length) return `A limb is cut off with its root (a foot), which comes with cleanup ${FOOT_CLEANUP}, but that cut is marked ${typeof feet[0]!.cleanup === 'number' ? `cleanup ${feet[0]!.cleanup}` : 'with no cleanup'}. No version makes that mix, so the file was probably joined from two or changed by hand.`;
  // Joining parts to cut them again came with all its sizes: one without them is from a trial build, and today's joining would make it otherwise.
  if ((r.cuts as { rejoin?: { sizes?: Record<string, unknown> } }[]).some((c) => c && typeof c === 'object' && c.rejoin && !REJOIN_SIZES.every((k) => typeof c.rejoin!.sizes?.[k] === 'number'))) return 'Some of its parts were cut again by a trial version that was never released.';
  if (!(typeof r.pegs?.layout === 'number' && r.pegs.layout >= 2)) return null;
  // A split with no cleanup is let be: Split it for me kept its cuts so until 2026-12-22, beside pegs of layout 2, and it is made again as it was (cleanup 1).
  // Cuts whose joints kept what they had (`PegChoice.older`) are not laid out in the newer way.
  const stay = readOlder(r.pegs.older)?.cuts;
  const older = (r.cuts as { part?: unknown; fill?: unknown; connector?: unknown; seat?: unknown; cleanup?: unknown }[]).filter((c) => !stay?.some((k) => k === c?.part)).map((c) => (c && typeof c === 'object' && (c.fill !== undefined || c.connector !== undefined || c.seat !== undefined) ? (typeof c.cleanup === 'number' ? c.cleanup : null) : null)).filter((n): n is number => n !== null && n < 4);
  return older.length ? `Its pegs are laid out in the newer way (layout ${r.pegs.layout}), which comes with cleanup 4, but a part was split off with cleanup ${Math.min(...older)}. No version makes that mix, so the file was probably joined from two or changed by hand.` : null;
}

export function readRecipe(raw: unknown): Recipe | null {
  const r = raw as Recipe | null, vec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n));
  if (!r || (r.version !== 1 && r.version !== 2 && r.version !== 4 && r.version !== 5 && r.version !== 6 && !(r.version === 3 && r.pose)) || !(r.tallMm > 0) || !Number.isInteger(r.turns) || !Array.isArray(r.cuts) || (r.pose !== undefined && !isPose(r.pose))) return null;
  if (recipeProblem(raw)) return null;
  const spot = (s: Spot | null): boolean => vec(s?.centre) && s!.areaMm2 > 0 && s!.reachMm > 0;
  const straight = (c: StraightStep): boolean => vec(c.plane?.normal) && vec(c.plane?.point) && (c.at === null || (Array.isArray(c.at) && c.at.length > 0 && c.at.every(spot))) && (c.bend === undefined || (Array.isArray(c.bend?.line) && c.bend.line.length > 2 && c.bend.line.length <= MOST_BEND && c.bend.line.every(vec)));
  const mask = (v: unknown): boolean => typeof v === 'string' && v.length > 1 && /^([A-Za-z0-9+/]+={0,2})?(~([A-Za-z0-9+/]+={0,2})?)?$/.test(v);
  const [gapLeast, gapMost] = splitterDefaults.pegs.gapRangeMm;
  const clean = (c: ObjectStep): boolean => (c.fill === undefined || typeof c.fill === 'boolean')
    && (c.connector === undefined || ((CONNECTORS as readonly unknown[]).includes(c.connector?.kind) && Number.isFinite(c.connector.gapMm) && c.connector.gapMm >= gapLeast && c.connector.gapMm <= gapMost))
    // A seat came with cleanup 3: one with an older cleanup was never made, and would mix the ways of two versions.
    && (c.seat === undefined || (Number.isFinite(c.seat?.thickMm) && c.seat.thickMm >= SEAT_RANGE_MM[0] && c.seat.thickMm <= SEAT_RANGE_MM[1] && Number.isInteger(c.cleanup) && (c.cleanup as number) >= 3))
    // A plug came with cleanup 6, for the automatic connector; from cleanup 16 for a taper asked for as well.
    && (c.plug === undefined || (Number.isFinite(c.plug?.share) && c.plug.share >= PLUG_SHARE[0] && c.plug.share <= PLUG_SHARE[1] && Number.isFinite(c.plug.deepMm) && c.plug.deepMm >= PLUG_DEEP_MM[0] && c.plug.deepMm <= PLUG_DEEP_MM[1] && tapers(c.connector?.kind, c.cleanup) && Number.isInteger(c.cleanup) && (c.cleanup as number) >= 6))
    && (c.slant === undefined || (c.slant === true && typeof c.object === 'string' && tapers(c.connector?.kind, c.cleanup) && Number.isInteger(c.cleanup) && (c.cleanup as number) >= SLANT_CLEANUP))
    && (c.apart === undefined || (c.apart === true && Number.isInteger(c.cleanup) && (c.cleanup as number) >= JOIN_CLEANUP))
    && (c.line === undefined || (Array.isArray(c.line) && c.line.length > 0 && c.line.length <= LINES_MOST && c.line.every((l) => typeof l?.closed === 'boolean' && Array.isArray(l.points) && l.points.length >= 2 && l.points.length <= LINE_POINTS_MOST && l.points.every(vec))
      && typeof c.object === 'string' && Number.isInteger(c.cleanup) && (c.cleanup as number) >= LINE_CLEANUP))
    && (c.whole === undefined || ((c.whole === true || (c.whole === 2 && (c.cleanup as number) >= LAST_TRIES_CLEANUP)) && typeof c.object === 'string' && Number.isInteger(c.cleanup) && (c.cleanup as number) >= PULL_CLEANUP))
    && (c.end === undefined || (vec(c.end?.normal) && Math.abs(Math.hypot(...c.end.normal) - 1) < 1e-3 && vec(c.end.point) && typeof c.object === 'string' && Number.isInteger(c.cleanup) && (c.cleanup as number) >= END_CLEANUP))
    && (c.stand === undefined || (vec(c.stand?.way) && Math.abs(Math.hypot(...c.stand.way) - 1) < 1e-3 && Number.isFinite(c.stand.at) && tapers(c.connector?.kind, c.cleanup) && Number.isInteger(c.cleanup)
      && ((Math.abs(c.stand.way[2]) < 1e-6 && (c.cleanup as number) >= 6) || (c.stand.way[2] === -1 && (c.cleanup as number) >= ROW_CLEANUP))))
    && (c.deeper === undefined || (c.fill === undefined && c.connector === undefined && c.seat === undefined)) // a deeper cut is its own way: never with these
    // A cleanup this version does not know was written by a newer one: it could not be made again the same.
    && (c.cleanup === undefined || (Number.isInteger(c.cleanup) && c.cleanup >= 1 && c.cleanup <= CLEANUP && (c.fill !== undefined || c.connector !== undefined || c.seat !== undefined)));
  const object = (c: ObjectStep): boolean => {
    // A split made on a lighter copy (a trial that was taken out) cannot be made again the same: the steps after it would land elsewhere.
    if (!clean(c) || 'lighter' in c) return false;
    if (c.smoothSeam !== undefined && !(typeof c.smoothSeam === 'boolean' && Array.isArray(c.object))) return false;
    if (Array.isArray(c.object)) return c.object.length > 0 && c.object.length < splitterDefaults.autoSplit.mostRange[1] && c.object.every(mask) && c.deeper === undefined;
    return mask(c.object) && (c.deeper === undefined || (c.deeper?.depthMm > 0 && c.deeper.gapMm >= 0 && Number.isFinite(c.deeper.depthMm + c.deeper.gapMm)));
  };
  const base = (c: BaseStep): boolean => Number.isFinite(c.base?.at) && Number.isFinite(c.base.upTo);
  const repair = (c: RepairStep): boolean => c.repair?.aroundMm > 0 && Number.isFinite(c.repair.aroundMm) && typeof c.repair.fit === 'boolean' && Array.isArray(c.repair.places) && c.repair.places.length > 0 && c.repair.places.every((i) => Number.isInteger(i) && i >= 0);
  const three = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x));
  // A way is a direction: one of no length points nowhere.
  const way = (v: unknown): boolean => three(v) && Math.hypot(...(v as number[])) > 1e-6;
  // All ways of a loop look the same way from the eye: one turned back could not be seen on the screen, so the loop is damaged.
  // The same rule as the geometry's (DrawnLoop in packages/mesh/src/loop.ts), so a loop that was made smooth is read back.
  const facing = (ways: number[][]): boolean => {
    const unit = ways.map((w) => w.map((v) => v / Math.hypot(...w))), mid = [0, 1, 2].map((k) => unit.reduce((n, w) => n + w[k]!, 0)), l = Math.hypot(...mid);
    return l > 1e-6 && unit.every((w) => w.reduce((n, v, k) => n + v * mid[k]!, 0) / l > 1e-9);
  };
  const area = (a: DrawnArea | undefined): boolean => a === undefined || (three(a?.eye) && Array.isArray(a.ways) && a.ways.length >= 3 && a.ways.every(way) && facing(a.ways));
  const listed = (t: number[] | undefined): boolean => t === undefined || (Array.isArray(t) && t.length > 0 && t.every((i) => Number.isSafeInteger(i) && i >= 0));
  const limit = (e: EvenLimit): boolean => !!e && typeof e === 'object' && num(e.times, 0, 100) && num(e.overMm, 0, 10) && num(e.mostMm, 0, 100);
  const stops = (f: FoldSizes | undefined): boolean => f === undefined || (!!f && typeof f === 'object' && (['closeMm', 'wideTimes', 'turn', 'weak', 'round', 'times', 'longMm', 'wrinkle'] as const).every((k) => typeof f[k] === 'number' && f[k] > 0 && f[k] <= 100));
  // Stretches of triangles, one after the other: none is named twice.
  const spared = (s: Spared | undefined): boolean => s === undefined || (!!s && typeof s === 'object' && (s.fineMm === undefined || num(s.fineMm, 0.05, 1000)) && (s.pieces === undefined ? list(s.faces) : pieces(s.pieces) && Array.isArray(s.faces) && (!s.faces.length || list(s.faces))));
  const pieces = (q: Pieces): boolean => !!q && typeof q === 'object' && Array.isArray(q.points) && Array.isArray(q.corners) && q.points.length % 3 === 0 && q.corners.length > 0 && q.corners.length % 3 === 0 && q.points.every((v) => num(v, -1e5, 1e5)) && q.corners.every((i) => whole(i, 0, q.points.length / 3 - 1));
  const list = (l: number[]): boolean => (Array.isArray(l) && l.length > 0 && l.length % 2 === 0 && l.every((v, i) => Number.isSafeInteger(v) && (i % 2 ? v > 0 && v <= 1e9 : v >= (i ? l[i - 2]! + l[i - 1]! : 0) && v <= 1e9)));
  const smooth = (c: SmoothStep): boolean => spared(c.smooth?.protect) && stops(c.smooth?.stops) && (c.smooth?.fresh === undefined || (alike(c.smooth.fresh, splitterDefaults.rebuild) && !!c.smooth.area)) && typeof c.smooth?.keepColours === 'boolean' && Array.isArray(c.smooth.spots) && area(c.smooth.area) && (listed(c.smooth.triangles) || (!!c.smooth.even && Array.isArray(c.smooth.triangles) && !c.smooth.triangles.length)) && (c.smooth.even === undefined || (!!c.smooth.triangles && limit(c.smooth.even))) && [c.smooth.spots.length > 0, !!c.smooth.area, !!c.smooth.triangles].filter(Boolean).length === 1 && c.smooth.spots.every((s) => Number.isInteger(s?.triangle) && s.triangle >= 0 && s.radiusMm > 0 && Number.isFinite(s.radiusMm));
  const num = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  const whole = (v: unknown, lo: number, hi: number): boolean => num(v, lo, hi) && Number.isInteger(v);
  const enhance = (c: EnhanceStep): boolean => {
    const e = c.enhance;
    return !!e && typeof e === 'object' && num(e.creaseDeg, 1e-6, 179.999) && num(e.smoothDeg, 1e-6, 179.999) && whole(e.maxLevels, 1, ENHANCE_MOST.levels) && whole(e.fits, 0, ENHANCE_MOST.fits)
      && (e.levels === undefined || whole(e.levels, 1, e.maxLevels));
  };
  const lighten = (c: LightenStep): boolean => {
    const l = c.lighten, d = l?.done;
    return !!l && typeof l === 'object' && num(l.moveMm, 1e-4, 1) && num(l.colour, 0, 100) && !!d && typeof d === 'object' && num(d.toleranceMm, 1e-6, l.moveMm) && typeof d.print === 'string' && /^[0-9a-f]{16}$/.test(d.print)
      && (d.frozen === undefined || (typeof d.frozen === 'string' && d.frozen.length <= 4e6 && d.frozen.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(d.frozen)))
      && whole(d.before, 4, 1e9) && whole(d.after, 4, d.before) && num(d.movedMm, 0, l.moveMm);
  };
  // The sizes for a surface that passes through itself, and those for colours along a picture and in grooves, came later: a step without that job may lack them, as those from before do.
  // So do those for splinters in a filled hole, for two surfaces that nearly touch, and for low crests.
  const readyAlike = ({ jobs, sizes }: ReadyStep['ready']): boolean => { if (sizes.numbers !== undefined && sizes.numbers !== 1) return false; const { through, picture, even: _limit, numbers, mend: { gapMm, thin }, simplify: simpler, facets: { limit: round, ...facets }, colourLines: { grooves, softMm, hueOff, sameShade, shadows, ownShade, details, hold, ...lines }, ...others } = readySizes(), had = sizes.colourLines, { wholeMm2: _w, ...grooved } = grooves!, rest = { ...others, ...(sizes.numbers !== undefined && { numbers }), facets: { ...facets, ...(sizes.facets?.limit !== undefined && { limit: round! }) }, mend: { gapMm, ...(sizes.mend?.thin !== undefined && { thin: thin! }) }, simplify: Object.fromEntries(Object.entries(simpler).filter(([k]) => k !== 'crests' || k in (sizes.simplify ?? {}))), colourLines: { ...lines, ...(had?.grooves !== undefined && { grooves: had.grooves.wholeMm2 === undefined ? grooved : grooves! }), ...(had?.softMm !== undefined && { softMm: softMm! }), ...(had?.hueOff !== undefined && { hueOff: hueOff! }), ...(had?.sameShade !== undefined && { sameShade: sameShade! }), ...(had?.shadows !== undefined && { shadows: shadows! }), ...(had?.ownShade !== undefined && { ownShade: ownShade! }), ...(had?.details !== undefined && { details: details! }), ...(had?.hold !== undefined && { hold: hold! }) } }, { edged: _, ...before } = picture!, later = (j: 'through' | 'picture', now: object): boolean => (sizes[j] === undefined && !jobs.includes(j)) || alike(sizes[j], now); return alike(sizes, rest) && [undefined, 'ask', 'join', 'apart'].includes(sizes.mend.shells) && (sizes.even === undefined || limit(sizes.even)) && later('through', through!) && later('picture', sizes.picture?.edged === undefined ? before : picture!); };
  const ready = (c: ReadyStep): boolean => {
    const y = c.ready, d = y?.done, n = (v: unknown): boolean => whole(v, 0, 1e9);
    if (!y || typeof y !== 'object' || !Array.isArray(y.jobs) || !y.jobs.length || new Set(y.jobs).size !== y.jobs.length || !y.jobs.every((j) => READY_JOBS.includes(j)) || !readyAlike(y) || !spared(y.protect)) return false;
    if ((y.all !== undefined && y.all !== true) || (y.from !== undefined && !n(y.from)) || !d || typeof d !== 'object') return false;
    const { repair: p, through: u, loose: l, coarse: o, smooth: s, picture: g, colours: k, simplify: z } = d;
    return READY_JOBS.every((j) => d[j] === undefined || (typeof d[j] === 'object' && d[j] !== null && y.jobs.includes(j)))
      && (o === undefined || num(o?.movedMm, 0, 1000)) && (!p || [p.holes, p.doubled, p.turned, p.joined, (p as Repaired).thin ?? 0].every(n)) && (!u || [u.places, u.joined, u.left].every(n)) && (!l || [l.crumbs, l.hollows].every(n)) && (!s || (n(s.places) && whole(s.levels, 0, ENHANCE_MOST.levels) && (s.stayed === undefined || n(s.stayed)) && (s.round === undefined || (num(s.round?.movedMm, 0, 1000) && num(s.round.fromMm3, 0, 1e12) && num(s.round.toMm3, 0, 1e12))))) && (!g || (!!k && n(g.triangles))) && (!k || (n(k.lines) && n(k.specks) && num(k.mm2, 0, 1e9) && (k.grooves === undefined || n(k.grooves)) && (k.unlaid === undefined || k.unlaid === true) && (k.shadows === undefined || (Array.isArray(k.shadows) && k.shadows.length > 0 && k.shadows.length <= 10000 && k.shadows.every((s) => !!s && typeof s === 'object' && n(s.like) && list(s.faces))))))
      && (!z || lighten({ part: c.part, lighten: { ...y.sizes.simplify, done: z } })) && (d.left === undefined || (Array.isArray(d.left) && d.left.every((j) => READY_JOBS.includes(j))));
  };
  const sculpt = (c: SculptStep): boolean => {
    const u = c.sculpt, { mostStrokes, strokeMost, sizes: { smoothWide, ...sized } } = splitterDefaults.brush, dab = (d: unknown): boolean => Array.isArray(d) && d.length === 4 && d.every(Number.isFinite) && whole(d[0], 0, 1e9);
    return !!u && typeof u === 'object' && Array.isArray(u.strokes) && u.strokes.length > 0 && u.strokes.length <= mostStrokes && u.folds !== undefined && stops(u.folds) && alike(u.sizes, sized) && (u.sizes.smoothWide === undefined || num(u.sizes.smoothWide, 0, 50 * smoothWide)) && (u.fineMm === undefined || num(u.fineMm, 0.05, 1000)) && spared(u.protect)
      && u.strokes.every((s) => !!s && typeof s === 'object' && BRUSHES.includes(s.kind) && num(s.radiusMm, 0.05, 100) && num(s.strength, 0.001, 1) && (s.free === undefined || s.free === true) && Array.isArray(s.dabs) && s.dabs.length > 0 && s.dabs.length <= strokeMost && s.dabs.every(dab)
        && (s.kind === 'move' ? Array.isArray(s.by) && s.by.length === s.dabs.length && s.by.every(three) : s.by === undefined));
  };
  const even = (c: EvenStep): boolean => !!c.even && typeof c.even === 'object' && num(c.even.share, 0.001, 1) && alike(c.even.sizes, splitterDefaults.evenWide) && num(c.even.sizes.turnCos, 0, 1) && c.even.folds !== undefined && stops(c.even.folds) && spared(c.even.protect);
  const touch = (c: TouchStep): boolean => {
    const u = c.touch, { strokeMost } = splitterDefaults.heal;
    return !!u && typeof u === 'object' && Array.isArray(u.marks) && u.marks.length > 0 && u.marks.length <= TOUCH_MOST && alike(u.sizes, touchSizes()) && spared(u.protect) && u.marks.every((m) => !!m && typeof m === 'object' && Array.isArray(m.lines) && m.lines.length > 0
      && m.lines.every((l) => Array.isArray(l) && l.length > 0 && l.every(vec)) && m.lines.reduce((n, l) => n + l.length, 0) <= (m.only ? ONLY_MOST : 10 * strokeMost)
      && (m.only === undefined || (m.only === true && m.lines.length === 1 && m.to !== undefined && m.radiusMm === undefined && m.eye === undefined && m.fill === undefined && m.stay === undefined))
      && (m.radiusMm === undefined ? m.lines.length === 1 && (m.only || m.lines[0]!.length === 1) && m.eye === undefined && m.stay === undefined : num(m.radiusMm, 0.01, 100) && vec(m.eye) && (m.fill === undefined) === (m.stay === undefined) && m.turns === undefined && (m.stay === undefined || num(m.stay, 0, 1))) && (m.fill === undefined || num(m.fill, 0.001, 5)) && (m.fine === undefined || (m.fill !== undefined && m.turns === undefined && num(m.fine, 0.05, 1))) && (m.raised === undefined || (m.fill !== undefined && m.fine === undefined && m.turns === undefined && num(m.raised?.edgeMm, 0.01, 10) && num(m.raised.evenMm, 0.01, 10) && num(m.raised.restMm, 0, 10) && num(m.raised.ownShare, 0, 1))) && (m.turns === undefined || (m.fill !== undefined && (m.turns === true || whole(m.turns, 0, 1e9)))) && (m.to === undefined || whole(m.to, 0, 1e9)));
  };
  const text = (v: unknown, most: number): boolean => typeof v === 'string' && v.length > 0 && v.length <= most;
  const shift = (c: ShiftStep): boolean => !!c.shift && typeof c.shift === 'object' && text(c.shift.object, 4e7) && num(c.shift.softMm, 0.01, 1000) && Array.isArray(c.shift.offset) && c.shift.offset.length === 3 && c.shift.offset.every((v) => num(v, -1000, 1000));
  const free = (c: FreeStep): boolean => {
    const f = c.free;
    return !!f && typeof f === 'object' && Array.isArray(f.things) && f.things.length > 0 && f.things.length <= splitterDefaults.free.most && f.things.every((t) => !!t && typeof t === 'object' && text(t.name, 200) && text(t.object, 4e7) && (t.joined === null || text(t.joined, 4e7)) && (t.slit === undefined || (t.slit === true && f.slit !== undefined)))
      && !!f.sizes && typeof f.sizes === 'object' && (Object.keys(freeSizes(1)) as (keyof FreeSizes)[]).every((k) => num(f.sizes[k], 1e-9, 1e7)) && f.sizes.gapMm <= splitterDefaults.free.gapRangeMm[1]
      && (f.slit === undefined || (!!f.slit && typeof f.slit === 'object' && (Object.keys(slitDefaults) as (keyof SlitCut)[]).every((k) => num(f.slit![k], 1e-9, 1e7))));
  };
  // Each size by its own kind: a list where a list is meant, a number where a number is; anything else that it names is left out below.
  const sizes = (z: DivideSizes | undefined): boolean => z === undefined || (!!z && typeof z === 'object' && !Array.isArray(z) && DIVIDE_SIZE_KEYS.every((k) => {
    const v: unknown = z[k], [lo, hi] = DIVIDE_SIZE_RANGE[k];
    return (DIVIDE_SIZE_LISTS as readonly string[]).includes(k) ? Array.isArray(v) && v.length > 0 && v.length <= 16 && v.every((x) => num(x, lo, hi)) : num(v, lo, hi);
  }));
  const band = (c: BandStep): boolean => !!c.band && typeof c.band === 'object' && Array.isArray(c.band.points) && c.band.points.length >= 6 && c.band.points.length <= OUTLINE_MOST && c.band.points.every(vec) && way(c.band.way);
  const loop = (c: LoopStep): boolean => Array.isArray(c.loop?.points) && c.loop.points.length >= 6 && c.loop.points.every(vec) && way(c.loop.way) && (c.loop.rim === undefined || typeof c.loop.rim === 'boolean') && (c.loop.shell === undefined || typeof c.loop.shell === 'boolean')
    // A foot came with cleanup 5, and is kept with it; a cleanup on a cut along a line without a foot is damaged.
    && (c.loop.footStop === undefined || (c.loop.foot !== undefined && !!c.loop.footStop && typeof c.loop.footStop === 'object' && way(c.loop.footStop.normal) && vec(c.loop.footStop.point)))
    && (c.loop.foot === undefined ? c.cleanup === undefined : Array.isArray(c.loop.foot) && c.loop.foot.length >= 4 && c.loop.foot.length <= FOOT_MOST && c.loop.foot.every(vec) && Number.isInteger(c.cleanup) && (c.cleanup as number) >= FOOT_CLEANUP && (c.cleanup as number) <= CLEANUP);
  const seam = (c: SeamStep): boolean => Array.isArray(c.seam?.dots) && c.seam.dots.length >= 3 && c.seam.dots.every(vec) && typeof c.seam.groove === 'boolean' && (c.cleanup === undefined || c.cleanup === DRAWN_CLEANUP);
  const outline = (c: OutlineStep): boolean => {
    const o = c.outline, { tiltsDeg: tilts, ...now } = outlineSizes(), { tidyMm: _, tidyShare: _1, untangleDeg: _2, ...before } = now;
    // What takes small rings out of a line came on 2026-12-28: a cut kept before that has none of its sizes, and is made as it was.
    const like = o?.sizes && (['tidyMm', 'tidyShare', 'untangleDeg'] as const).every((k) => o.sizes[k] === undefined) ? before : now;
    if (!o || typeof o !== 'object' || !Array.isArray(o.line) || o.line.length < 3 || o.line.length > OUTLINE_MOST || !o.line.every(three) || (o.way !== undefined && !way(o.way)) || (o.on !== 'part' && o.on !== 'body')) return false;
    if (o.shape !== null && !(!!o.shape && num(o.shape.heightMm, 0.1, 100) && num(o.shape.taperDeg, 0, 60) && num(o.shape.coverShare, 0.01, 1) && num(o.shape.gapMm, 0, 5))) return false;
    return alike(o.sizes, like) && Array.isArray(o.sizes.tiltsDeg) && o.sizes.tiltsDeg.length <= 4 * tilts.length && o.sizes.tiltsDeg.every((t) => num(t, 0, 89));
  };
  const taper = (c: TaperStep): boolean => {
    const t = c.taper, z = t?.sizes, { less: _, madeIsSkin: _1, around, wallMm: _2, wallCheck: _3, ...numbers } = taperSizes(), { clear, ...turns } = around!;
    // Cuts from before have no way round what hangs over the line. One that has it names every number of it.
    const past = (g: GrooveSizes): boolean => !!g && typeof g === 'object' && (Object.keys(turns) as (keyof typeof turns)[]).every((k) => num(g[k], 0, 1000)) && (g.clear === undefined || (!!g.clear && typeof g.clear === 'object' && (Object.keys(clear!) as (keyof NonNullable<typeof clear>)[]).every((k) => num(g.clear![k], 0, 1000))));
    return !!t && typeof t === 'object' && Array.isArray(t.line) && t.line.length >= 3 && t.line.length <= OUTLINE_MOST && t.line.every(three) && way(t.way) && (t.on === 'part' || t.on === 'body')
      && !!t.shape && num(t.shape.deepMm, 0.1, 100) && num(t.shape.leanDeg, 0, 80) && num(t.shape.gapMm, 0, 5)
      && !!z && typeof z === 'object' && z.madeIsSkin === true && (Object.keys(numbers) as (keyof typeof numbers)[]).every((k) => num(z[k], 0, 1000)) && Array.isArray(z.less) && z.less.length > 0 && z.less.length <= 16 && z.less.every((q) => num(q, 0.01, 1)) && (z.around === undefined || past(z.around)) && (z.wallCheck === undefined || z.wallCheck === 2) && (z.wallMm === undefined || num(z.wallMm, 0, 1000)) && (z.openMm2 === undefined || num(z.openMm2, 0, 1000));
  };
  const divide = (c: DivideStep): boolean => {
    const d = c.divide;
    if (!d || typeof d !== 'object' || !Array.isArray(d.line) || d.line.length < 2 || d.line.length > LINE_MOST || !d.line.every(three) || !way(d.along)) return false;
    // Seen along the cut, the line must go somewhere: points that all lie on one another are no line.
    const l = Math.hypot(...d.along), w = d.along.map((v) => v / l), flat = d.line.map((q) => q.map((v, k) => v - w[k]! * (q[0]! * w[0]! + q[1]! * w[1]! + q[2]! * w[2]!)));
    if (!flat.some((q) => Math.hypot(q[0]! - flat[0]![0]!, q[1]! - flat[0]![1]!, q[2]! - flat[0]![2]!) > 1e-6)) return false;
    return (CONNECTORS as readonly unknown[]).includes(d.connector?.kind) && num(d.connector.gapMm, gapLeast, gapMost) && sizes(d.sizes);
  };
  const grid = ({ grid: g }: GridStep): boolean => !!g && typeof g === 'object' && !!g.sizes && Number.isInteger(g.sizes.most) && num(g.sizes.most, 2, 20) && !!g.cuts && Array.isArray(g.cuts.layers) && g.cuts.layers.length > 0
    && [g.cuts.up, ...g.cuts.layers.flatMap((l) => [l?.x, l?.y])].every((list) => Array.isArray(list) && list.length < g.sizes.most && list.every((v, i) => num(v, 1e-6, 1 - 1e-6) && (!i || v > list[i - 1]!)))
    && g.cuts.layers.length === g.cuts.up.length + 1 && g.cuts.layers.some((l) => g.cuts.up.length + l.x.length + l.y.length > 0) && num(g.gapMm, 0, 2) && num(g.endGapMm, 0, 5) && Array.isArray(g.mostMm) && g.mostMm.length === 3 && g.mostMm.every((v) => num(v, 1, 10000))
    && (['edgeMm', 'wallMm', 'leastLongMm', 'mostLongMm', 'apartMm', 'mouthMm', 'leastMm3', 'leastThickMm', 'asideShare', 'holdShare'] as const).every((k) => num(g.sizes[k], 0, 10000))
    && (g.sizes.railReachMm === undefined || num(g.sizes.railReachMm, 0.5, 100))
    && Array.isArray(g.sizes.rails) && g.sizes.rails.length <= 8 && g.sizes.rails.every((q) => !!q && num(q.rootMm, 0.5, 100) && num(q.headMm, q.rootMm, 200) && num(q.deepMm, 0.5, 100));
  // Exactly one kind of step: one that also names another kind (even empty) is damaged.
  const key = (k: unknown): boolean => typeof k === 'string' && /^\d+(\.\d+)*$/.test(k);
  // All of them, or it is refused: no released version ever joined parts without, and with others than it was made with it would come out otherwise unseen.
  const rejoinSized = (z: Partial<RejoinSizes> | undefined): boolean => !!z && typeof z === 'object' && REJOIN_SIZES.every((k) => Number.isFinite(z[k]) && z[k]! >= 0);
  const rejoined = (c: RejoinStep): boolean => !!c.rejoin && rejoinSized(c.rejoin.sizes) && key(c.rejoin.whole) && Array.isArray(c.rejoin.gone) && c.rejoin.gone.every(key) && Array.isArray(c.rejoin.gaps) && c.rejoin.gaps.every((g) => Array.isArray(g) && g.length > 0 && g.every(key));
  const KINDS = ['plane', 'object', 'base', 'repair', 'smooth', 'seam', 'loop', 'enhance', 'lighten', 'ready', 'touch', 'sculpt', 'even', 'divide', 'outline', 'taper', 'band', 'grid', 'free', 'shift', 'rejoin', 'drop', 'size'] as const, SPLIT_ONLY = ['smoothSeam', 'cleanup'] as const;
  const known = (c: CutStep): boolean => {
    if (KINDS.filter((k) => k in c).length !== 1) return false;
    if ('seams' in c && !((c.seams === true || (Number.isInteger(c.seams) && (c.seams as number) > 12 && (c.seams as number) <= CLEANUP)) && ['plane', 'object', 'seam', 'loop', 'divide', 'outline', 'taper', 'band', 'grid'].some((k) => k in c))) return false;
    // What only a split off keeps (its seams and its cleanup) on another kind of step: damaged. A cut with a foot and a drawn cut have a cleanup too.
    if (!('object' in c) && SPLIT_ONLY.some((k) => k in c && !(k === 'cleanup' && ('loop' in c || 'seam' in c)))) return false;
    return 'size' in c ? num(c.size?.factor, 1e-3, 1e3) : 'drop' in c ? c.drop === true && key(c.part) : 'free' in c ? free(c) : 'shift' in c ? shift(c) : 'rejoin' in c ? rejoined(c) : 'band' in c ? band(c) : 'grid' in c ? grid(c) : 'outline' in c ? outline(c) : 'taper' in c ? taper(c) : 'loop' in c ? loop(c) : 'seam' in c ? seam(c) : 'object' in c ? object(c) : 'base' in c ? base(c) : 'repair' in c ? repair(c) : 'smooth' in c ? smooth(c) : 'enhance' in c ? enhance(c) : 'lighten' in c ? lighten(c) : 'ready' in c ? ready(c) : 'touch' in c ? touch(c) : 'sculpt' in c ? sculpt(c) : 'even' in c ? even(c) : 'divide' in c ? divide(c) : straight(c);
  };
  if (!r.cuts.every((c) => typeof c?.part === 'string' && known(c))) return null;
  // Only the whole model is made lighter, and once, as the surface would move further each time: after a step that takes it apart, or gives it faces of a cut, that was never made.
  const light = (c: CutStep): boolean => 'lighten' in c || ('ready' in c && !!c.ready.done?.simplify), lightest = r.cuts.map(light).lastIndexOf(true);
  if (!uncutSteps(r.cuts.slice(0, Math.max(0, lightest))) || r.cuts.filter(light).length > 1) return null;
  // It is made ready before it is cut, too.
  if (!uncutSteps(r.cuts.slice(0, Math.max(0, r.cuts.map((c) => 'ready' in c || 'free' in c || 'shift' in c).lastIndexOf(true))).filter((c) => !('lighten' in c)))) return null;
  if (r.pegs !== undefined && !(typeof r.pegs?.on === 'boolean' && r.pegs.gapMm >= 0 && (r.pegs.shape === undefined || PEG_SHAPES.includes(r.pegs.shape)) && (r.pegs.all === undefined || r.pegs.all === 'peg' || r.pegs.all === 'pin' || r.pegs.all === 'taper' || r.pegs.all === 'filament' || r.pegs.all === 'dowel') && (r.pegs.layout === undefined || (Number.isInteger(r.pegs.layout) && r.pegs.layout >= 1 && r.pegs.layout <= PEG_LAYOUT && !NO_LAYOUTS.includes(r.pegs.layout))) && (r.pegs.older === undefined || !!readOlder(r.pegs.older)) && (r.pegs.joints === undefined || (!!r.pegs.joints && typeof r.pegs.joints === 'object' && Object.values(r.pegs.joints).every((o) => readOverride(o)))) && soundMagnets(r.pegs))) return null;
  if (r.hollow !== undefined && !(r.hollow && typeof r.hollow === 'object' && Object.values(r.hollow).every((h) => typeof h?.on === 'boolean' && h.wallMm > 0 && h.solidMm >= 0))) return null;
  if (r.lay !== undefined && !(typeof r.lay?.on === 'boolean' && Array.isArray(r.lay.stay) && r.lay.stay.every((k) => typeof k === 'string') && (r.lay.tilt === undefined || (!!r.lay.tilt && typeof r.lay.tilt === 'object' && !Array.isArray(r.lay.tilt) && Object.values(r.lay.tilt).every((v) => typeof v === 'boolean' || v === 'brace' || v === 'best'))) && (r.lay.props === undefined || typeof r.lay.props === 'boolean' || r.lay.props === 'steady' || r.lay.props === 'large') && (r.lay.goal === undefined || isGoal(r.lay.goal)) && (r.lay.flat === undefined || r.lay.flat === true || r.lay.flat === 2) && (r.lay.hand === undefined || (!!r.lay.hand && typeof r.lay.hand === 'object' && !Array.isArray(r.lay.hand) && Object.values(r.lay.hand).every((v) => v === 'own' || isGoal(v)))) && (r.lay.down === undefined || (!!r.lay.down && typeof r.lay.down === 'object' && !Array.isArray(r.lay.down) && Object.values(r.lay.down).every((d) => Array.isArray(d) && d.length === 3 && d.every(Number.isFinite) && Math.abs(Math.hypot(...d) - 1) < 0.01))) && (r.lay.necks === undefined || r.lay.necks === true))) return null;
  if (r.checked !== undefined && r.checked !== 1) return null;
  // Only colours: what cannot be read is left out, and the parts show as they were cut.
  const tidy = readTidy(r.clean);
  // What a step made is only there to compare with: one that cannot be read is left out, as if the step had none, and the cuts stay.
  const sound = (made: unknown): boolean => Array.isArray(made) && made.length > 0 && made.length <= 10000 && made.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  const plain = r.cuts.map((kept) => {
    const { looks: raw, withLast, ...bare } = kept, looks = readLooks(raw), c = ('looks' in kept || 'withLast' in kept ? { ...bare, ...(withLast === true && { withLast }), ...(looks && { looks }) } : kept) as CutStep;
    if (!('made' in c) || sound(c.made)) return c;
    const { made: _bad, ...rest } = c;
    return rest as CutStep;
  });
  // A divide keeps only the sizes it names, so nothing else it carries can reach the connector.
  const cuts = plain.map((c) => ('rejoin' in c ? { ...c, rejoin: { ...c.rejoin, sizes: Object.fromEntries(REJOIN_SIZES.map((k) => [k, c.rejoin.sizes[k]])) as unknown as RejoinSizes } } : 'divide' in c && c.divide.sizes ? { ...c, divide: { ...c.divide, sizes: Object.fromEntries(DIVIDE_SIZE_KEYS.map((k) => [k, c.divide.sizes![k]])) as unknown as DivideSizes } }
    // Strokes from before Smooth reached further on divided skin did none of that.
    : 'sculpt' in c ? { ...c, sculpt: { ...c.sculpt, sizes: { ...c.sculpt.sizes, smoothWide: c.sculpt.sizes.smoothWide ?? 0 } } } : c));
  // A list of parts that cannot be shown is not thrown away: it goes along as it is. One that could not be read, by an older version perhaps, is
  // tried again as long as the model is as it was then (`steps`).
  const shown = readPlan(r.plan, cuts.length), had = r.planAside && typeof r.planAside === 'object' && r.planAside.plan !== undefined ? r.planAside : null, stamp = (): string => stampOf({ tallMm: r.tallMm, turns: r.turns, ...(r.pose && { pose: r.pose }), cuts });
  const plan = shown ?? (r.plan === undefined && had?.steps && had.steps === stamp() ? readPlan(had.plan, cuts.length) : undefined);
  const aside = plan ? undefined : r.plan !== undefined && r.plan !== null ? { plan: r.plan as unknown, ...((r.plan as { at?: unknown }).at === cuts.length && { steps: stamp() }) } : had ?? undefined;
  const paint = readPaint(r.paint), locks = readLocks(r.locks), splits = readSplits(r.splits), left = readLeft(r.left);
  const feet = r.version === 5 || (r.version === 6 && r.tiltFeet !== undefined);
  if (feet && (!Array.isArray(r.tiltFeet) || !r.tiltFeet.length || !r.tiltFeet.every((k) => typeof k === 'string' && Object.hasOwn(r.lay?.down ?? {}, k)))) return null;
  return { version: r.version, ...(feet && { tiltFeet: r.tiltFeet }), ...(plan && { plan }), ...(aside && { planAside: aside }), ...(splits && { splits }), ...(locks && { locks }), ...(r.checked === 1 && { checked: 1 }), tallMm: r.tallMm, turns: r.turns, ...(r.pose && { pose: r.pose }), cuts, ...(left.length > 0 && { left }), ...(!isBare(paint) && { paint }), ...(tidy && { clean: tidy }), ...(r.lay && { lay: { on: r.lay.on, stay: r.lay.stay, ...(r.lay.tilt && { tilt: r.lay.tilt }), ...(r.lay.props !== undefined && { props: r.lay.props }), ...(r.lay.goal && { goal: r.lay.goal }), ...(r.lay.flat && { flat: r.lay.flat }), ...(r.lay.hand && { hand: r.lay.hand }), ...(r.lay.down && { down: r.lay.down }), ...(Array.isArray(r.lay.posed) && { posed: r.lay.posed.filter((k) => typeof k === 'string') }), ...(r.lay.necks && { necks: true as const }) } }), ...(r.pegs && { pegs: { on: r.pegs.on, gapMm: r.pegs.gapMm, ...(r.pegs.layout !== undefined && { layout: r.pegs.layout }), ...(r.pegs.older && { older: readOlder(r.pegs.older)! }), ...(r.pegs.shape && { shape: r.pegs.shape }), ...(r.pegs.all && { all: r.pegs.all }), ...(r.pegs.joints && { joints: Object.fromEntries(Object.entries(r.pegs.joints).map(([k, o]) => [k, readOverride(o)!])) }), ...(r.pegs.magnets && { magnets: { layout: r.pegs.magnets.layout, roomMm: r.pegs.magnets.roomMm } }) } }), ...(r.hollow && { hollow: r.hollow }), ...(r.kept !== undefined && { kept: spared(r.kept) && whole(r.kept.cuts, 0, cuts.length) ? { cuts: r.kept.cuts, faces: r.kept.faces, ...(r.kept.fineMm !== undefined && { fineMm: r.kept.fineMm }), ...(r.kept.pieces && { pieces: { points: r.kept.pieces.points, corners: r.kept.pieces.corners } }) } : { cuts: 0, faces: [] } }), names: Object.fromEntries(Object.entries(r.names ?? {}).filter(([, v]) => typeof v === 'string')) };
}

/** What was chosen for a part, or else for the part it was cut from. */
export function hollowOf(all: Record<string, HollowChoice>, key: string): HollowChoice {
  for (let k = key; k; k = k.slice(0, Math.max(0, k.lastIndexOf('.')))) {
    const h = all[k];
    if (h) return h;
  }
  const { wallMm, solidMm } = splitterDefaults.hollow;
  return { on: false, wallMm, solidMm };
}

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How far the plane can go along its normal, for the box of a part. */
export function reach(p: { min: Vec3; max: Vec3 }, n: Vec3): [number, number] {
  const mid = p.min.map((v, k) => (v + p.max[k]!) / 2) as Vec3, half = p.min.reduce((s, v, k) => s + (Math.abs(n[k]!) * (p.max[k]! - v)) / 2, 0);
  return [dot(mid, n) - half, dot(mid, n) + half];
}

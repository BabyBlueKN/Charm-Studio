/**
 * The parts of a figure as a Bambu Studio project: laid on plates, with a filament for every colour. Parts printed with the same filaments lie
 * together, so that a plate of one colour needs no change of filament. Uses complete presets only; the file is not sliced here.
 */
import { makeSetup, plateGeometry, printerById, resolvePreset, type BambuCatalog, type PartFootprint, type PresetData, type VendorPresetData } from '@charm-studio/catalog';
import { arrangeDefaults, byColourDefaults, cradleDefaults, fanDefaults, stayDefaults, hiddenColourDefaults, secondNozzleDefaults, tinyColourDefaults, holdDefaults, modelingDefaults, ownPrintDefaults, printingDefaults, shapeLayerDefaults, smallBrimDefaults, splitterDefaults, supportPaintDefaults } from '@charm-studio/defaults';
import { defaultPrintingSettings, type FilamentSlot, type StrategyKind } from '@charm-studio/document';
import { NO_CHANGES, ownLayers, planPrint, printSetting, withOwnChanges, type ObjectFeatures, type OwnChanges, type OwnValues, type PlanResult } from '@charm-studio/printopt';
import { withHiddenColours } from './hiddenColour';
import { outsideNozzle } from './load';
import { tinyColours, type TinyColour } from './tinyColour';
import { platemates, platesApart, type Arrange } from './arrange';
import { asksHere, cutPainted, greenLeft, paintedHeld, type PaintedCut, type SupportMarks } from './paintCut';
import { hullOf, joinedColour, RING, SETTLED, spunPoints, type ColourPlate, type Joining, type Values } from './byColour';
import { platesAround, withoutClash, type Clash, type Stay } from './stay';
import { cradleFor, hangingHidden, liesFlat, sizesOf, TOUCHES, WEAK, type Cradled, type CradleSaid } from './cradle';
import { fanCost, fanFor, fanGap, type Fan } from './fan';
import { nothingHangs, smallBrim, smallFoot, type SmallBrim } from './smallBrim';
import { leanRibFor, type LeanRib } from './leanRib';
import { endAt, finalBox, isPrinted, printedWith } from './finalJob';
import { boundsOf, holdOf, joinedFoot, type Hold } from './hold';
import { clearArea, headRoom, wholeOf, layersOfPart, layOut, placesOf, platesNamed, shellsOfPart, type Ordered, type OrderPart } from './order';
import type { PieceShape } from './pieceShape';
import { finestOf, shapeLayers, type ShapeLayers } from './shapeLayers';
import { mayTouch, touchSettings } from './touchFilament';
import { thinPost, type ThinPost } from './post';
import { buildBambuProject, coolingOf, type BambuExportResult } from './project';
import { MOST_PAINTED, type Mesh, type PartInput } from './writer';

export type FigurePart = OrderPart & { /** 1 for each triangle of a face that is hidden once the parts are together: our own support goes there (`own_cradle`). */ hidden?: ArrayLike<number>; /** What was changed for this part alone. */ own?: OwnValues; /** Printed by colour: it stays there, with the middle of its box at x and y from the middle of the plate. Only a part of one filament. */ stay?: Stay; /** A test piece: the ribs also where the slicer's support would take less, and with points only where they were asked for. */ fanAnyway?: true; /** Its brim came by itself, for a small foot: round it, or in its holes only. */ small?: SmallBrim['side']; /** The file or figure it belongs to, for `arrange`. */ from?: string };
/** How a figure is printed, where it is not as `splitterDefaults.project` says. */
export interface FigureWay { strategy?: StrategyKind; nozzleMm?: number; /** The plate; without: the usual one of the printer. */ bedType?: string | undefined; /** What was changed for all parts. */ own?: OwnValues }
export interface FigureInput extends FigureWay {
  title: string;
  catalog: BambuCatalog;
  presets: PresetData;
  vendorPresets?: VendorPresetData | null;
  printerId: string;
  filaments: readonly Omit<FilamentSlot, 'id'>[];
  /** Lying as they are printed, in mm. */
  parts: readonly FigurePart[];
  /** Parts with several filaments are printed one after another ("by object"), each with a purge piece in place of the prime tower. */
  inTurn?: boolean;
  /** Each part with several filaments gets a plate, with a prime tower of its own. */
  alone?: boolean;
  /**
   * Parts of one filament share as few plates as possible, printed one colour after another: on each plate all parts of a filament are one object, the lowest first and the tallest
   * last. What stands on little gets a brim that touches it. Not with `touch`.
   */
  byColour?: boolean;
  /** With `byColour`: which parts of one filament may share a plate. Without: any, so there are the fewest plates. */
  arrange?: Arrange;
  /** Plastic of each filament that goes into the purge piece after a change, mm³. */
  purgeMm3?: number;
  /** Of `filaments`, the one for the layers of Bambu Studio's support that a part lies on: of another material, so that no gap is needed. Not for parts printed one after another. */
  touch?: number;
  /** On a printer whose second nozzle is fed from a roll outside: it prints no part, only the layers in `touch`. */
  contactOnly?: boolean;
  /** What the purge pieces are; without, plain blocks. */
  shape?: PieceShape;
  /** One after another, but without purge pieces. */
  noPiece?: boolean;
  /** As in `BambuExportInput`. */
  layoutOnly?: boolean;
  estimate?: boolean;
  /** It is a problem when a post that is asked for (`thin_post`) would not help or has no room. Without, the part is laid without it. */
  needPost?: boolean;
}
export type FigureResult = Exclude<BambuExportResult, { ok: true }> | (Extract<BambuExportResult, { ok: true }> & Ordered & { /** Of each filament of the file, its number among those that were given, from 1. */ given: number[]; /** With `touch`: its number in the file, or null where no part gets support from Bambu Studio. */ touch?: number | null; /** Parts that cannot stay beside each other where they were put (`FigurePart.stay`). */ clashes?: Clash[] });

const fail = (message: string): FigureResult => ({ ok: false, issues: [{ severity: 'error', message }] });

/** Which ring of the slicer a brim is. */
const ringOf = ({ small }: Pick<FigurePart, 'small'>): string => (small === 'inside' ? 'inner_only' : 'outer_only');
/** The plan of a figure's parts: one profile for all, with the changes in it. Without `parts` it is only the profile. */
export function planFigure(catalog: BambuCatalog, printerId: string, { strategy, nozzleMm, bedType, own = {} }: FigureWay, features: readonly ObjectFeatures[] = [], parts: readonly Pick<FigurePart, 'support' | 'brimMm' | 'own' | 'small'>[] = []): PlanResult {
  const D = splitterDefaults.project, model = printerById(catalog, printerId), size = nozzleMm ?? D.nozzleMm, preset = model?.presets.find((p) => p.nozzleMm === size);
  if (!model) return { ok: false, error: 'Choose your printer first.' };
  if (!preset) return { ok: false, error: `${model.name} has no settings for a ${size} mm nozzle.` };
  const planned = planPrint(catalog, { ...makeSetup(model, size), ...(bedType && { bedType }) }, [...features], strategy ?? D.strategy, null, [], ownLayers({ ...NO_CHANGES, all: own }, preset));
  if (!planned.ok) return planned;
  const needs = new Map(features.map((f, i) => { const { support, brimMm } = parts[i]!; return [f.id, { ...(support === false && { enable_support: '0' }), ...(brimMm && { brim_type: ringOf(parts[i]!), brim_width: String(brimMm) }) }]; }));
  // A ring that is asked for holds the part itself: a gap to it, as in the profiles, is for one that only comes off easily.
  const ringed = new Set(features.flatMap((f, i) => { const { brimMm, own: mine } = parts[i]!; return RING.test(String(mine?.brim_type ?? (brimMm ? ringOf(parts[i]!) : own.brim_type))) ? [f.id] : []; }));
  const plan = { ...planned.plan, globalSettings: { ...planned.plan.globalSettings, ...D.settings }, objects: planned.plan.objects.map((o) => ({ ...o, settings: { ...o.settings, ...needs.get(o.id), ...(ringed.has(o.id) && { brim_object_gap: '0' }) } })) };
  // A brim that holds a part of its own stays, whatever is chosen for all.
  const changes: OwnChanges = { all: own, parts: Object.fromEntries(features.flatMap((f, i) => { const { brimMm, own: mine } = parts[i]!, v = { ...(brimMm && (own.brim_type || own.brim_width) && { brim_type: ringOf(parts[i]!), brim_width: String(brimMm) }), ...mine }; return Object.keys(v).length ? [[f.id, v]] : []; })) };
  return { ok: true, plan: withOwnChanges(plan, changes) };
}

/** A support that only touches is an object by itself, and the slicer puts every object down on the plate. Where one of the two does not stand there, they are one object. */
function standsAlone(p: FigurePart): FigurePart {
  if (!p.beside) return p;
  const low = (v: ArrayLike<number>): number => { let z = Infinity; for (let i = 2; i < v.length; i += 3) z = Math.min(z, v[i]!); return z; };
  if (Math.abs(low(p.positions) - low(p.beside.positions)) < 1e-4) return p;
  const { beside, ...rest } = p, n = p.positions.length, own = p.indices.length, positions = new Float64Array(n + beside.positions.length), indices = new Uint32Array(own + beside.indices.length);
  for (let i = 0; i < n; i++) positions[i] = p.positions[i]!;
  for (let i = 0; i < beside.positions.length; i++) positions[n + i] = beside.positions[i]!;
  for (let i = 0; i < own; i++) indices[i] = p.indices[i]!;
  for (let i = 0; i < beside.indices.length; i++) indices[own + i] = n / 3 + beside.indices[i]!;
  return { ...rest, positions, indices, ...(p.paint && { paint: Uint8Array.from({ length: indices.length / 3 }, (_, t) => p.paint![t] ?? 0) }) };
}

/** Printed one after another, two objects cannot touch: the support goes into the object of its part, as a volume that keeps its own outline. */
function inside({ beside, ...p }: FigurePart): FigurePart {
  return beside ? { ...p, with: [...(p.with ?? []), { name: `${p.name}, support`, mesh: beside, filament: p.filament, settings: { ...TOUCHES } }] } : p;
}
/** Where Bambu Studio's support comes beside ours, it is kept away from ours: else it also grows under the bars and slopes of a rib. */
const unheld = (p: PartInput): PartInput => ({ ...p, mesh: { ...p.mesh, marks: new Map([['paint_supports', new Map(Array.from({ length: p.mesh.indices.length / 3 }, (_, t) => [t, '8'] as const))]]) } });
const paintingOf = (p: Pick<FigurePart, 'marks'>): SupportMarks | undefined => { const m = p.marks?.get('paint_supports'); return m?.size ? m : undefined; };
/** What our own support holds gets none from the slicer. What was painted on the part elsewhere stays. */
const keptOff = ({ marks }: FigurePart, held: readonly number[], cut: PaintedCut | null): Map<string, ReadonlyMap<number, string>> => new Map([...(marks ?? []), ['paint_supports', cut ? paintedHeld(marks!.get('paint_supports')!, cut, held) : new Map(held.map((t) => [t, '8'] as const))]]);
/** From where on green that ours does not reach goes to the slicer. */
const GREEN = { leftMm2: cradleDefaults.leftMm2, leftShare: cradleDefaults.greenShare, onPlateMm: supportPaintDefaults.onPlateMm };
/** Worked out once for each part as it lies, with its colors, its hidden faces and what is painted on it, as the plates are laid again after every choice. */
type Known<T> = WeakMap<object, Known<T> | { is: T }>;
const PLAIN = {}, once = <T,>(all: Known<T>, p: FigurePart, make: () => T): T => {
  const of = [p.positions, p.paint, p.hidden, paintingOf(p)].map((o) => (o ?? PLAIN) as object);
  let at = all;
  for (const o of of.slice(0, -1)) { let next = at.get(o) as Known<T> | undefined; if (!next) at.set(o, (next = new WeakMap())); at = next; }
  let known = at.get(of.at(-1)!) as { is: T } | undefined;
  if (!known) at.set(of.at(-1)!, (known = { is: make() }));
  return known.is;
};
const cradles: Known<Cradled | null> = new WeakMap();
const fans: Known<Map<string, Fan | null>> = new WeakMap();
const cuts: Known<PaintedCut | null> = new WeakMap();
/** The part as it is painted for our own support, which holds nothing that is red. Null: nothing is painted. */
const cutOf = (p: FigurePart, hidden: ArrayLike<number>): PaintedCut | null => once(cuts, p, () => { const marks = paintingOf(p); return marks ? cutPainted(p, hidden, marks) : null; });
/** Which pieces nothing of ours may stand below. */
const redOf = (cut: PaintedCut | null): ((q: number) => boolean) | undefined => (cut?.state.includes(2) ? (q) => cut.state[q] === 2 : undefined);
const stays: Known<{ stay: LeanRib | null; why?: CradleSaid['leans'] }> = new WeakMap();
/** The rib against tipping. It touches hidden faces only, and what is painted green. `why`: there is none, but there would be one without the red, or if it were to touch what shows. */
const stayOf = (p: FigurePart, cut: PaintedCut | null): { stay: LeanRib | null; why?: CradleSaid['leans'] } => once(stays, p, () => {
  const red = redOf(cut), stay = leanRibFor(cut?.mesh ?? p, fanDefaults, stayDefaults, (q) => (cut ? !!cut.hidden[q] || cut.state[q] === 1 : !!p.hidden?.[q]), red);
  if (stay) return { stay };
  if (red && leanRibFor(p, fanDefaults, stayDefaults, (q) => !!p.hidden?.[q])) return { stay, why: 'red' };
  return { stay, ...(leanRibFor(p, fanDefaults, stayDefaults, () => true) && { why: 'shows' as const }) };
});
/** The thin ribs that let go: `own_cradle` 2 is with points where the part holds badly by itself, 3 always with points. Used only where they take less than the slicer's support. */
function fanned(p: FigurePart, all: ArrayLike<number>, weak: boolean, { layerMm, material, density }: Printed): { part: FigurePart; said: CradleSaid } {
  const D = fanDefaults, points = (weak && !p.fanAnyway) || p.own?.own_cradle === '3' ? D.points : 0, gapMm = fanGap(layerMm, material, D), key = `${points} ${gapMm}`, known = once(fans, p, () => new Map<string, Fan | null>());
  const cut = cutOf(p, all), body = cut?.mesh ?? p, hidden = cut?.hidden ?? all;
  // Against tipping one rib beside the part; what hangs gets ribs of its own below.
  const { stay, why } = weak ? stayOf(p, cut) : { stay: null, why: undefined }, said = { can: true, asked: true, made: null, ...(cut?.state.includes(2) && { red: true as const }), ...(why && { leans: why }), ...(stay && { stay: { nubs: stay.nubs.length, grams: (D.cost.printed * stay.mm3 * density) / 1000, footMm2: stay.footMm2, touchMm2: stay.touchMm2 } }) };
  const own = (name: string, mesh: Mesh): PartInput => ({ name: `${p.name}, ${name}`, filament: p.filament, settings: { ...WEAK }, mesh }), beside = stay ? [own('rib beside it', stay.mesh)] : [], held1 = stay ? { ...p, with: [...(p.with ?? []), ...(p.fanAnyway ? beside : beside.map(unheld))] } : p;
  if (stay && hangingHidden(body, hidden, { hangDeg: D.hangDeg }) < D.leastMm2) return { part: { ...held1, ...(p.fanAnyway && { support: false as const }) }, said };
  if (!known.has(key)) known.set(key, fanFor(body, hidden, { points, gapMm }, D, redOf(cut)));
  const fan = known.get(key)!;
  if (!fan) return { part: held1, said: { ...said, fan: { points: 0, touchMm2: 0, grams: 0, minutes: 0, footMm2: 0, slicer: { grams: 0, minutes: 0, footMm2: 0 }, not: 'no-room' } } };
  const cost = { ...fanCost(fan, density, D.cost), points: fan.points.length, touchMm2: fan.touchMm2 };
  if (!p.fanAnyway && fan.highMm > D.tallMm) return { part: held1, said: { ...said, fan: { ...cost, not: 'tall' } } };
  if (!p.fanAnyway && cost.grams >= cost.slicer.grams) return { part: held1, said: { ...said, fan: { ...cost, not: 'heavier' } } };
  // The slicer supports what the ribs do not reach, also a hidden face that hangs over the part itself, and what shows. It is kept away only from what lies over the ribs.
  const shows = cut?.shows ?? Uint8Array.from(hidden, (v) => (v ? 0 : 1)), slicerToo = !p.fanAnyway && (fan.leftMm2 > cradleDefaults.leftMm2 || hangingHidden(body, shows, { hangDeg: cradleDefaults.showDeg }) > cradleDefaults.leftMm2 || (!!cut && greenLeft(cut, fan.held, GREEN)));
  const ribs = [...beside, own('support', fan.mesh)];
  return { part: { ...p, with: [...(p.with ?? []), ...(slicerToo ? ribs.map(unheld) : ribs)], ...(slicerToo ? { marks: keptOff(p, fan.held, cut) } : { support: false as const }) }, said: { ...said, fan: { ...cost, ...(slicerToo && { slicerToo: true as const }) } } };
}
/** How the parts are printed, for the empty layer. */
interface Printed { layerMm: number; material: string; density: number }
/** A part with the support it asks for: that has a joined foot always, and a brim unless another was chosen. */
function cradled(p: FigurePart, how: Printed): { part: FigurePart; said: CradleSaid } {
  const R = cradleDefaults, none = { can: false, asked: false, made: null };
  if (!p.hidden || p.support === false || p.beside) return { part: p, said: none };
  const cut = cutOf(p, p.hidden), body = cut ? { ...cut.mesh, filament: p.filament } : p, hidden = cut?.hidden ?? p.hidden, never = cut && { never: cut.state.map((s) => (s === 2 ? 1 : 0)) };
  const madeOf = (): Cradled | null => {
    // Held up on its support alone where the part holds badly by itself, but only on necks that are one with it; else beside what it stands on.
    return once(cradles, p, () => (weak ? cradleFor(body, hidden, { lift: true, ...never }, R, holdDefaults) : null) ?? cradleFor(body, hidden, { lift: false, weak, ...never }, R, holdDefaults));
  };
  const asked = p.own?.own_cradle === '1', weak = holdOf([p], { brimMm: 0, foot: false }, holdDefaults).need !== 'ok', hangs = hangingHidden(body, hidden, R) >= R.worthMm2;
  // With only its sole hidden there is something for ours to do where it would tip over.
  const can = asked || hangs || (weak && hangingHidden(body, hidden, R, true) >= R.worthMm2 && !!madeOf()), leans = weak && !can && !!stayOf(p, cut).stay;
  if ((p.own?.own_cradle === '2' || p.own?.own_cradle === '3')) return fanned(p, p.hidden, weak, how);
  // Only the rib beside it is of use: it leans, and nothing hidden hangs.
  if (leans) return { part: p, said: { ...none, can: true, only: 'ribs' } };
  if (can && liesFlat(p, R.flat)) return { part: p, said: { ...none, flat: true } };
  const small = { ...(can && sizesOf(p.positions)[1]! <= R.smallMm && { small: true as const }), ...(cut?.state.includes(2) && { red: true as const }) };
  // Where it was chosen it stays; a small part is not offered it.
  if (!asked) return { part: p, said: { ...none, can: can && !('small' in small), ...small } };
  const made = madeOf();
  if (!made) {
    // Nothing of it hangs: what it needs is a wide foot and a brim, which it had with its support before (until 2026-12-28 it stood on that alone).
    const foot = weak && !hangs && !p.foot ? joinedFoot(p, holdDefaults) : null;
    return { part: foot ? { ...p, foot, brimMm: p.brimMm ?? holdDefaults.brimMm } : p, said: { can, asked, ...small, made: null, ...(!hangs && { idle: foot ? 'foot' as const : 'none' as const }) } };
  }
  const shows = cut?.shows ?? Uint8Array.from(hidden, (v) => (v ? 0 : 1)), slicerToo = made.leftMm2 > R.leftMm2 || hangingHidden(body, shows, { hangDeg: R.showDeg }) > R.leftMm2 || (!!cut && greenLeft(cut, made.held, GREEN));
  const part: FigurePart = { ...p, with: slicerToo ? made.parts.map(unheld) : made.parts, foot: made.foot, brimMm: p.brimMm ?? holdDefaults.brimMm, ...(slicerToo ? { marks: keptOff(p, made.held, cut) } : { support: false as const }) };
  return { part, said: { can, asked, ...small, made: { necks: made.necks, touches: made.touches, sure: made.sure, buttresses: made.buttresses, liftMm: made.liftMm, slicerToo } } };
}

/** Worked out once for each painting. */
const tinies = new WeakMap<object, TinyColour[]>();
function tinyOf(p: FigurePart): TinyColour[] {
  // What is as small as such a piece itself cannot be cut further.
  if (!p.paint || sizesOf(p.positions)[0]! <= tinyColourDefaults.partMm) return [];
  let known = tinies.get(p.paint);
  if (!known) tinies.set(p.paint, (known = tinyColours(p, tinyColourDefaults)));
  return known;
}

/** The filaments of a part that a second nozzle may not print: all of a small one, else its thin stripes and spots. */
const mainOnlyOf = (p: FigurePart, used: readonly number[]): readonly number[] => (Math.max(...sizesOf(p.positions)) <= secondNozzleDefaults.smallPartMm ? used : tinyOf(p).map((t) => t.filament));

/** A part, with all that is printed with it, turned about the vertical. */
function spun(p: FigurePart, deg: number): FigurePart {
  if (!deg) return p;
  const of = <T extends { positions: ArrayLike<number> }>(m: T): T => ({ ...m, positions: spunPoints(m.positions, deg) }), inputs = (list: readonly PartInput[]): PartInput[] => list.map((e) => ({ ...e, mesh: of(e.mesh) }));
  const ends = (list: readonly PartInput[]) => { const { lo, hi } = boundsOf(list.map((e) => e.mesh)); return { x0: lo[0]!, y0: lo[1]!, x1: hi[0]!, y1: hi[1]! }; };
  const foot = p.foot && inputs([p.foot.part]), post = p.post && inputs(p.post.parts);
  return { ...of(p), ...(p.with && { with: inputs(p.with) }), ...(foot && { foot: { ...p.foot!, part: foot[0]!, ...ends(foot) } }), ...(post && { post: { ...p.post!, parts: post, ...ends(post) } }) };
}
/** Worked out once for each shape. */
const stands = new WeakMap<object, Hold>();
function standOf(p: FigurePart): Hold {
  let known = stands.get(p.positions);
  if (!known) stands.set(p.positions, (known = holdOf([p], { brimMm: 0, foot: false }, holdDefaults)));
  return known;
}
const brims = new WeakMap<object, { hidden: FigurePart['hidden']; deg: number; brim: SmallBrim | null; free: boolean }>();
/** A part that stands on little gets a brim that touches it, unless a brim was chosen by hand; printed by colour one that is tall on little as well. */
function ringedSmall(p: FigurePart, all: OwnValues | undefined, byColour: boolean): FigurePart {
  if (p.brimMm || p.own?.brim_type || p.own?.brim_width || all?.brim_type || all?.brim_width) return p;
  // Slopes that were given support by hand keep it.
  const s = standOf(p), deg = Math.max(smallBrimDefaults.hangDeg, Number(p.own?.support_threshold_angle ?? all?.support_threshold_angle ?? 0));
  let known = brims.get(p.positions);
  if (!known || known.hidden !== p.hidden || known.deg !== deg) { const brim = smallBrim(p, p.hidden, s, smallBrimDefaults, holdDefaults); brims.set(p.positions, (known = { hidden: p.hidden, deg, brim, free: !!brim && nothingHangs(p, deg) })); }
  // Support that nothing needs would take the place of the brim.
  if (known.brim) return { ...p, brimMm: known.brim.mm, small: known.brim.side, ...(known.free && !asksHere(paintingOf(p)) && { support: false as const }) };
  return byColour && s.need !== 'ok' ? { ...p, brimMm: byColourDefaults.brimMm } : p;
}

export function buildFigureProject(input: FigureInput): FigureResult {
  // Parts on a plate where another filament touches a part need even layers, for the prime tower. Which plates those are is known once they are laid out.
  for (const even = new Set<number>(); ;) {
    const { crowded, ...result } = figureWith(input, even);
    if (!crowded?.length) return result;
    for (const i of crowded) even.add(i);
  }
}
/** `even`: parts whose layers stay even. `crowded`: others that share a plate with the contact filament. */
function figureWith({ title, catalog, presets, vendorPresets, printerId, filaments, parts: asked, inTurn, alone: apart, byColour: wanted, arrange = 'plates', touch, contactOnly, purgeMm3, shape, noPiece, layoutOnly, estimate, needPost, ...way }: FigureInput, even: ReadonlySet<number>): FigureResult & { crowded?: number[] } {
  const hexes = filaments.map((f) => f.hex), given = asked.map((p) => withHiddenColours(p, hexes, hiddenColourDefaults));
  // A test piece prints as it was made.
  const byColour = !!wanted && !inTurn && !apart, test = given.some((p) => p.fanAnyway);
  const model = printerById(catalog, printerId), profile = planFigure(catalog, printerId, way);
  if (!model || !profile.ok) return fail(profile.ok ? 'Choose your printer first.' : profile.error);
  const own = given.map((p) => { const f = filaments[p.filament - 1]; return cradled(standsAlone(inTurn || byColour || way.own?.follow_layers === '1' ? inside(p) : p), { layerMm: Number(way.own?.layer_height) || profile.plan.structuralLayerMm, material: f?.type ?? 'PLA', density: catalog.filaments.find((k) => k.id === f?.productId)?.densityGcm3 ?? 1.24 }); }), parts = own.map((o) => (test ? o.part : ringedSmall(o.part, way.own, byColour)));
  if (!parts.length) return fail('There is no part to save.');
  // Only filaments that are used, in the order given.
  const usedBy = parts.map((p) => {
    const used = new Set<number>(), n = p.indices.length / 3;
    for (let t = 0; t < n; t++) used.add(p.paint?.[t] || p.filament);
    return [...used].sort((a, b) => a - b);
  });
  const used = [...new Set(usedBy.flat())].sort((a, b) => a - b);
  // Support that a part brings itself is printed with the part.
  const touched = parts.map((p) => !!touch && p.support !== false), touching = touched.some(Boolean);
  if (touch) {
    if (inTurn || byColour) return fail('Support with a contact of another filament needs the parts printed layer by layer.');
    if (!mayTouch(filaments[touch - 1]?.type ?? '', used.map((f) => filaments[f - 1]?.type ?? ''))) return fail('That filament would stick to the parts. Choose another one for the contact of the support.');
    if (touching) used.push(touch);
  }
  if (used.some((f) => !filaments[f - 1])) return fail('A part has a colour without a filament.');
  if (used.length > MOST_PAINTED) return fail(`Bambu Studio takes at most ${MOST_PAINTED} colours. Choose fewer colours.`);
  const numberOf = (f: number): number => used.indexOf(f) + 1, slots = used.map((f, i) => ({ ...filaments[f - 1]!, id: `colour-${i + 1}` }));

  const setup = { ...makeSetup(model, way.nozzleMm ?? splitterDefaults.project.nozzleMm), ...(way.bedType && { bedType: way.bedType }) }, { width, depth } = modelingDefaults.buildPlate, geometry = plateGeometry(model, { width, depth, height: width }, printingDefaults.plateGapRatio);
  const brimOf = (p: FigurePart): number => { const own = { ...way.own, ...(p.brimMm && { brim_type: ringOf(p), brim_width: String(p.brimMm) }), ...p.own }; return own.brim_type === 'outer_only' ? Number(own.brim_width ?? ownPrintDefaults.usualBrimMm) : 0; };
  // A foot that nothing could stand on is left out, and the part is then said not to hold.
  const footed = parts.map((p): FigurePart => { const foot = p.own?.joined_foot === '1' && !p.foot ? joinedFoot(p, holdDefaults) : null; return foot ? { ...p, foot } : p; });
  // With everything that is printed with it, and room for its brim beside the next part.
  const boxOfAll = (p: FigurePart, i: number): PartFootprint => finalBox(`part-${i + 1}`, p, brimOf(p), model.extruders.map((_, e) => e)), boxes = footed.map(boxOfAll);
  const supportId = (id: string): string => `${id}-support`, supportName = (i: number): string => `${parts[i]!.name}, support`;
  const features = boxes.flatMap((b, i) => [{ b, name: parts[i]!.name }, ...(parts[i]!.beside ? [{ b: { ...b, id: supportId(b.id) }, name: supportName(i) }] : [])]).map(({ b, name }): ObjectFeatures => {
    const heightMm = b.max[2] - b.min[2];
    return { id: b.id, name, role: 'part', heightMm, regions: [{ kind: 'structural', cls: 'structural', minZ: 0, maxZ: heightMm }], note: null };
  });
  const planned = planFigure(catalog, printerId, way, features, parts.flatMap((p): Pick<FigurePart, 'support' | 'brimMm' | 'own' | 'small'>[] => (p.beside ? [p, { support: false, ...(p.brimMm && !p.small && { brimMm: p.brimMm }) }] : [p])));
  if (!planned.ok) return fail(planned.error);
  // These belong together, so nothing that was changed by hand is left among them.
  const forced = touching ? touchSettings(numberOf(touch!)) : {}, without = <T extends object>(s: T): T => Object.fromEntries(Object.entries(s).filter(([k]) => !(k in forced))) as T;
  const planWithTouch = touching ? { ...planned.plan, globalSettings: { ...planned.plan.globalSettings, ...forced }, objects: planned.plan.objects.map((o) => ({ ...o, settings: without(o.settings), ranges: o.ranges.map((r) => ({ ...r, settings: without(r.settings) })) })) } : planned.plan;
  // The first layer of what stands on little is not drawn in: every bit of it holds.
  const onLittle = new Set(boxes.flatMap(({ id }, i) => { const p = parts[i]!, chosen = { ...way.own, ...p.own } as Values; return !test && chosen.brim_type !== 'no_brim' && chosen.elefant_foot_compensation === undefined && (p.small || smallFoot(standOf(p), smallBrimDefaults)) ? [id] : []; })), plan = { ...planWithTouch, objects: planWithTouch.objects.map((o) => (onLittle.has(o.id) ? { ...o, settings: { ...o.settings, elefant_foot_compensation: '0' } } : o)) };

  // On a plate with a prime tower all parts need the same layers: there they stay even.
  const several = usedBy.filter((u) => u.length > 1).length, follows = (i: number): boolean => way.own?.follow_layers === '1' && !touched[i] && !even.has(i) && (!!inTurn || !!apart || usedBy[i]!.length === 1 || several === 1), shaped = new Map<number, ShapeLayers>();
  const shapedOf = (i: number): ShapeLayers | null => {
    const p = footed[i]!, evenTops = layersOfPart(presets, plan, boxes[i]!);
    // What is one layer high has nothing to follow.
    if (!follows(i) || evenTops.length < 2) return null;
    const made = shaped.get(i) ?? shapeLayers(printedWith(p) as [FigurePart, ...PartInput['mesh'][]], p.hidden, evenTops[0]!, setup.nozzles[0]!.diameterMm, plan.machinePreset.layerHeightMm, shapeLayerDefaults);
    shaped.set(i, made);
    return made;
  };
  /** One height where all layers have it, else the top of each. */
  const layersOf = (i: number): number | number[] => {
    const follow = shapedOf(i);
    if (follow) return follow.tops;
    const tops = layersOfPart(presets, plan, boxes[i]!), first = tops[0]!;
    return tops.every((z, k) => Math.abs(z - (k + 1) * first) < 1e-6) ? first : tops;
  };
  /** The post for a part that asks for one, with room for the brim of both. Null: none would help. */
  const postOf = (p: FigurePart, i: number): ThinPost | null => {
    const cool = usedBy[i]!.flatMap((f) => coolingOf({ catalog, presets, vendorPresets: vendorPresets ?? null, plan }, slots[numberOf(f) - 1]!) ?? []).sort((a, b) => b.seconds - a.seconds)[0], R = splitterDefaults.post;
    const wide = Number.parseFloat(String(resolvePreset(presets, 'process', plan.process.name).outer_wall_line_width));
    return cool ? thinPost({ ...p, ...wholeOf(p) }, layersOf(i), { ...R, roomMm: R.roomMm + brimOf(p), foot: splitterDefaults.purge.foot, coolSeconds: cool.seconds, slowestMmS: cool.slowestMmS, lineMm: wide > 0 ? wide : setup.nozzles[0]!.diameterMm }) : null;
  };
  const posts = footed.map((p, i) => (p.own?.thin_post === '1' ? postOf(p, i) : null));
  if (needPost && parts.some((p, i) => p.own?.thin_post === '1' && !posts[i])) return fail('A thin post would not help here.');
  const withPosts = footed.map((p, i) => (posts[i] ? { ...p, post: posts[i] } : p));
  const boxesWith = withPosts.map(boxOfAll);
  // What one AMS holds, and what a roll outside adds: the contact of the support, or a colour of the parts that may come from there.
  const holds = splitterDefaults.project.amsSlots, second = outsideNozzle(model) !== null, main = parts.map((p, i) => mainOnlyOf(p, usedBy[i]!)), loads = (list: readonly number[]): boolean => {
    const all = [...new Set(list.flatMap((i) => usedBy[i]!))], kept = new Set(list.flatMap((i) => main[i]!)), below = list.some((i) => touched[i]);
    const outside = second && (contactOnly ? below : all.some((f) => !kept.has(f)));
    return all.length + (below ? 1 : 0) - (outside ? 1 : 0) <= holds;
  };
  const room = headRoom(presets, plan.machinePreset.name);
  /** By colour: the brim that one with its own in its holes gets outside, from the object it is in. */
  const widened: number[] = [];
  /** The plates of the parts of one filament, one colour after another. An object has one height of its layers and one kind of support: what was changed by hand for one part alone keeps that part an object by itself. */
  const colours = (list: readonly FigurePart[]): { plates: ColourPlate[]; clashes?: Clash[] } | { plates: null; large: number[] } => {
    const one = list.flatMap((_, i) => (usedBy[i]!.length === 1 ? [i] : [])), whole = (o: (typeof plan.objects)[number]): string => JSON.stringify([Object.entries(o.settings).filter(([k, v]) => (SETTLED.has(k) ? k === 'brim_type' && !RING.test(String(v)) : printSetting(k)?.scope !== 'part')).sort(([a], [b]) => (a < b ? -1 : 1)), o.ranges]);
    const { area, heightMm } = clearArea(geometry, boxes[0]!.extruders), space = { wideMm: area.x1 - area.x0, deepMm: area.y1 - area.y0, highMm: heightMm }, loaded = (of: readonly number[]): boolean => loads(of.map((k) => one[k]!)), items = one.map((i) => {
      const p = list[i]!, filament = usedBy[i]![0]!;
      return { object: `${filament} ${whole(plan.objects.find((o) => o.id === boxes[i]!.id)!)}`, filament, outline: hullOf(printedWith(p).flatMap((m) => { const xy: number[] = []; for (let k = 0; k < m.positions.length; k += 3) xy.push(m.positions[k]!, m.positions[k + 1]!); return hullOf(xy).flat(); })).flat(), heightMm: boxes[i]!.max[2] - boxes[i]!.min[2], brimMm: brimOf(p) };
    });
    // An object with a brim outside has the widest of its parts there, also of one that would have it in its holes.
    const outer = new Set(items.flatMap((t) => (t.brimMm ? [t.object] : [])));
    items.forEach((t, k) => { const p = list[one[k]!]!; if (p.small === 'inside' && outer.has(t.object)) t.brimMm = widened[one[k]!] = p.brimMm!; });
    const groups = platemates(one.map((i, k) => ({ filament: items[k]!.filament, heightMm: items[k]!.heightMm, longMm: Math.max(...sizesOf(list[i]!.positions)), from: list[i]!.from })), arrange, arrangeDefaults);
    // What stays is told from the middle of the plate.
    const stays = one.map((i) => { const s = list[i]!.stay; return s?.at ? { ...s, at: { ...s.at, x: s.at.x + geometry.widthMm / 2 - area.x0, y: s.at.y + geometry.depthMm / 2 - area.y0 } } : s; }), r: ReturnType<typeof platesAround> = stays.some(Boolean) ? platesAround(items, stays, space, room, loaded, byColourDefaults, groups) : withoutClash(platesApart(items, groups, space, room, loaded, byColourDefaults));
    return r.plates ? { plates: r.plates.map((p) => p.map((o) => o.map((m) => ({ ...m, part: one[m.part]! })))), ...(r.clashes.length && { clashes: r.clashes.map((c) => ({ ...c, parts: [one[c.parts[0]]!, one[c.parts[1]]!] as [number, number] })) }) } : { plates: null, large: r.large.map((k) => one[k]!) };
  };
  const tooLarge = (names: readonly string[]): FigureResult => fail(`${names.join(', ')} ${names.length === 1 ? 'does' : 'do'} not fit on the plate of the ${model.name}. Cut ${names.length === 1 ? 'it' : 'them'} smaller first.`);
  const build = (alone: boolean, posted: boolean): FigureResult & { crowded?: number[] } => {
    const stood = posted ? withPosts : footed, planned = byColour ? colours(stood) : null;
    if (planned && !planned.plates) return tooLarge(planned.large.map((i) => parts[i]!.name));
    const spins = new Map(planned?.plates?.flat(2).map((m) => [m.part, m.spin]) ?? []), turned = stood.map((p, i) => spun(p, spins.get(i) ?? 0));
    const around = spins.size ? turned.map(boxOfAll) : posted ? boxesWith : boxes, laid = layOut({ parts: turned, boxes: around, ...(planned?.plates && { coloured: { plates: planned.plates, brimOf: (i) => widened[i] ?? brimOf(turned[i]!) } }), usedBy, geometry, numberOf, room, rules: { ...splitterDefaults.purge, ...(purgeMm3 && { volumeMm3: purgeMm3 }), ...(shape && { shape }) }, layersOf, rulesOf: (i) => ({ shells: shellsOfPart(presets, plan, boxes[i]!.id, layersOfPart(presets, plan, boxes[i]!), splitterDefaults.purge.shells) }), inTurn: !!inTurn, alone, ...(touching && { towered: touched }), ...(noPiece && { noPiece }), loads });
    if (!laid.ok) {
      const { names } = laid, one = names.length === 1;
      if (laid.why === 'head') return fail(`Bambu Studio does not say how much room the head of the ${model.name} needs between parts. Save it layer by layer instead.`);
      if (laid.why === 'plates') return fail(`The parts need more than ${printingDefaults.maxPlates} plates.`);
      if (laid.why !== 'piece') return tooLarge(names);
      return fail(`${names.join(', ')} ${one ? 'does' : 'do'} not fit on the plate of the ${model.name} together with the purge piece. Save it layer by layer, or cut ${one ? 'it' : 'them'} smaller first.`);
    }
    const { plateOf, meshes, extra, turns, order, info } = laid, plates = laid.plates.map((l, k) => (parts.some((_, i) => touched[i] && plateOf.get(boxes[i]!.id) === k) ? [...l, touch!] : l));
    const contact = new Set(parts.flatMap((_, i) => (touched[i] ? [plateOf.get(boxes[i]!.id)] : [])));
    const crowded = boxes.flatMap(({ id }, i) => (contact.has(plateOf.get(id)) && shapedOf(i) ? [i] : []));
    // As tall as all that is printed in it now: its post or purge piece may end a little above the part.
    const profiles = new Map(boxes.flatMap(({ id }, i) => { const s = shapedOf(i); if (!s) return []; const { lo, hi } = boundsOf([meshes.get(id)!, ...(extra.get(id) ?? []).filter(isPrinted).map((e) => e.mesh)]); return [[id, endAt(s.profile, hi[2]! - lo[2]!)] as const]; }));
    // Printed one after another, the parts go in the order of the project.
    const nameOf = new Map<string, Pick<FigurePart, 'name' | 'filament'>>(boxes.map((b, i) => [b.id, parts[i]!]));
    parts.forEach((p, i) => {
      if (!p.beside) return;
      const { id } = boxes[i]!, to = meshes.get(id)!.positions, by = [0, 1, 2].map((k) => to[k]! - p.positions[k]!), other = supportId(id);
      meshes.set(other, { indices: p.beside.indices, positions: Float64Array.from(p.beside.positions, (v, k) => v + by[k % 3]!) });
      plateOf.set(other, plateOf.get(id)!);
      nameOf.set(other, { name: supportName(i), filament: p.filament });
    });
    const places = layoutOnly && placesOf(turned, around, laid, geometry).map((p, i) => ({ ...p, ...(spins.get(i) && { spin: spins.get(i)! }) }));
    // All parts of a filament on a plate become one object, each a volume of it with its name.
    const joined = laid.joined ?? [], at = new Map(boxes.map((b, i) => [b.id, i])), volumeNames = new Map<string, string>(), mainOf = new Map(parts.map((_, i) => [boxes[i]!.id, main[i]!.map(numberOf)])), changed = new Map<string, Pick<(typeof plan.objects)[number], 'settings' | 'partSettings'>>();
    for (const group of joined) {
      const lead = group[0]!, given = usedBy[at.get(lead)!]![0]!, filament = numberOf(given);
      const one = joinedColour(group.map((id): Joining => { const i = at.get(id)!, { paint: _, ...mesh } = meshes.get(id)!; return { name: parts[i]!.name, filament, mesh, settings: plan.objects.find((o) => o.id === id)!.settings, extra: (extra.get(id) ?? []).map((e) => (e.filament ? e : { ...e, filament })) }; }), (k) => printSetting(k)?.scope === 'part');
      meshes.set(lead, one.mesh);
      if (one.extra.length) extra.set(lead, one.extra);
      changed.set(lead, { settings: one.settings, ...(Object.keys(one.partSettings).length && { partSettings: one.partSettings }) });
      volumeNames.set(lead, parts[at.get(lead)!]!.name);
      nameOf.set(lead, { name: group.length > 1 ? `All ${slots[filament - 1]!.colourName}` : parts[at.get(lead)!]!.name, filament: given });
      mainOf.set(lead, [...new Set(group.flatMap((id) => mainOf.get(id)!))]);
      const layers = group.flatMap((id) => profiles.get(id) ?? []);
      if (layers.length === group.length && layers.length > 1) profiles.set(lead, finestOf(layers));
      for (const id of group.slice(1)) for (const m of [meshes, extra, profiles, plateOf]) m.delete(id);
    }
    const inObject = new Set(joined.flat()), objectPlan = joined.length ? { ...plan, objects: plan.objects.flatMap((o) => (changed.has(o.id) ? [{ ...o, ...changed.get(o.id) }] : inObject.has(o.id) ? [] : [o])) } : plan;
    const ids = joined.length ? [...joined.map((g) => g[0]!), ...boxes.flatMap(({ id }) => (inObject.has(id) ? [] : [id]))] : inTurn ? order : boxes.flatMap(({ id }) => (nameOf.has(supportId(id)) ? [id, supportId(id)] : [id])), result = buildBambuProject({
      project: {
        name: title, rootIds: ids, nodes: Object.fromEntries(ids.map((id) => [id, { name: nameOf.get(id)!.name, filamentId: slots[numberOf(nameOf.get(id)!.filament) - 1]?.id ?? slots[0]!.id }])),
        printing: { ...defaultPrintingSettings(), printer: setup, filaments: slots, plates: platesNamed(plates.map((l) => l.map(numberOf)), slots) },
      },
      catalog, presets, vendorPresets: vendorPresets ?? null, plan: objectPlan, geometry, plateOf, ...(volumeNames.size && { volumeNames }), meshes, ...(profiles.size && { profiles }), ...(turns.size && { inTurn: turns }), ...(extra.size && { extra }), ...(layoutOnly && { layoutOnly }), ...(estimate && { estimate }), chooseOutside: true, ...(contactOnly ? { outsideContactOnly: true } : { mainOnly: mainOf }),
    });
    return result.ok ? { ...result, ...(crowded.length > 0 && { crowded }), given: used, ...(planned?.clashes && { clashes: planned.clashes }), ...(touch && { touch: touching ? numberOf(touch) : null }), plates: plates.map((l) => l.map(numberOf)), turns: info, pieces: laid.pieces, holds: footed.map((p) => holdOf(printedWith({ ...p, ...(!p.with && { foot: undefined }) }), { brimMm: brimOf(p) || (p.small ? p.brimMm! : 0), foot: !!p.foot, ...(p.small && { small: p.small }) }, holdDefaults, p.support !== false && !p.with)), ...(laid.parted && { parted: true as const }), ...(places && { places, blocks: laid.blocks, posts: laid.posts, feet: laid.feet, cradles: own.map((o) => o.said), tiny: given.map(tinyOf), ...(way.own?.follow_layers === '1' && { even: boxes.flatMap((_, i) => (shapedOf(i) ? [] : [i])) }), ...(turns.size && { headMm: room.aroundMm }) }) } : result;
  };
  const saved = (posted: boolean): FigureResult & { crowded?: number[] } => {
    const together = build(!!apart && !inTurn, posted);
    // A plate with several colours also needs room for a prime tower: then each has a plate, and lies in its corner where the middle leaves none.
    return together.ok || inTurn || apart || !(touching || usedBy.some((u) => u.length > 1)) ? together : build(true, posted);
  };
  // A post without room does not keep its part from being printed.
  const r = saved(true);
  return r.ok || !posts.some(Boolean) ? r : needPost ? fail('There is no room for a thin post here.') : saved(false);
}

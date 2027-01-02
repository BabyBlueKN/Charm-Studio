/**
 * The parts of a figure as a Bambu Studio project: laid on plates, with a filament for every colour. Parts printed with the same filaments lie
 * together, so that a plate of one colour needs no change of filament. Uses complete presets only; the file is not sliced here.
 */
import { needsFlexibleTool, makeSetup, plateGeometry, printerById, resolvePreset, type BambuCatalog, type PartFootprint, type PresetData, type VendorPresetData } from '@charm-studio/catalog';
import { belowDefaults, brimByFootDefaults, careDefaults, arrangeDefaults, byColourDefaults, cradleDefaults, fanDefaults, finDefaults, finHoldDefaults, figureProfiles, figureStrengthDefaults, fillPlaceDefaults, fineFromDefaults, stayDefaults, hiddenColourDefaults, secondNozzleDefaults, tinyColourDefaults, hangDefaults, holdDefaults, modelingDefaults, ownPrintDefaults, printingDefaults, fitEdgeDefaults, shapeLayerAuto, shapeLayerEnds, smallBrimDefaults, safeDefaults, dangerDefaults, splitterDefaults, supportPaintDefaults, tiltDefaults, restFlatDefaults, sliceReachDefaults, wallOrderDefaults } from '@charm-studio/defaults';
import { defaultPrintingSettings, type FilamentSlot, type StrategyKind } from '@charm-studio/document';
import { fillLevel, fillRange, fineFrom, NO_CHANGES, ownLayers, planPrint, printSetting, slowerSpeeds, withOwnChanges, withoutKeys, type ObjectFeatures, type OwnChanges, type OwnValues, type PlanResult } from '@charm-studio/printopt';
import { withHiddenColours } from './hiddenColour';
import { outsideNozzle, slotsOf } from './load';
import { tinyColours, type TinyColour } from './tinyColour';
import { platemates, platesApart, type Arrange } from './arrange';
import { asksHere, cutPainted, greenLeft, paintedHeld, type PaintedCut, type SupportMarks, markSays } from './paintCut';
import { restFlat } from './restFlat';
import { hullOf, joinedColour, RING, SETTLED, spunPoints, type ColourPart, type ColourPlate, type Joining, type Values } from './byColour';
import { platesByHand } from './handPlates';
import { platesAround, withoutClash, type Clash, type Stay } from './stay';
import { cradleFor, hangingHidden, liesFlat, sizesOf, TOUCHES, WEAK, type Cradled, type CradleSaid, type LidBrim } from './cradle';
import { fanCost, fanFor, fanGap, type Fan } from './fan';
import { lidCost, lidFor, lidKind, type LidMade, type LidRules } from './lidSupport';
import { fitEdge, type FitEdge } from './firstLayer';
import { nothingHangs, smallBrim, smallFoot, type SmallBrim } from './smallBrim';
import { brimPoints, type BrimPoint } from './brimByFoot';
import { ownBrim, bodiesIn, brimAgainst, type OwnBrim } from './ownBrim';
import { leanRibFor, type LeanRib } from './leanRib';
import { tiltFootFor, type TiltFoot } from './tiltFoot';
import { finsAlone, finsFor, type FinHold } from './fin';
import type { DrawnTines } from './finRead';
import { endAt, finalBox, highestTop, isPrinted, lastTop, printedWith } from './finalJob';
import { autoBrim, marginsAt, outerOf, type Margins, type SliceWay } from './sliceReach';
import { boundsOf, holdOf, joinedFoot, type Hold } from './hold';
import { safetyOf, type Risk } from './safe';
import { inAir, passesOf, type InAir } from './danger';
import { hangsOut, type Hangs } from './hangs';
import { towerNotice, clearArea, filamentsIn, headRoom, unknownClearance, wholeOf, layersOfPart, layOut, placesOf, platesNamed, shellsOfPart, type Ordered, type OrderPart } from './order';
import type { PieceShape } from './pieceShape';
import { byTurns, lowestFirst, turnClashes } from './turns';
import type { PurgePiece } from './purge';
import { carePlaces, type CarePlaces } from './carePlaces';
import { densePlaces, prismIn } from './densePlaces';
import { fillingOf, movedZones, solidParts } from './solidRound';
import { evenProfile, finestOf, layersFor, rulesAt, slopesOf, startRules, thinAbove, topsOfProfile, type ShapeLayerRules, type ShapeLayers, type Slopes } from './shapeLayers';
import { letsGo, mayTouch, touchSettings, touchTypeOf } from './touchFilament';
import { thinPost, type ThinPost } from './post';
import { isThin, leastWalls, strongEnough } from './strength';
import { isBetween, noOverhang, wallsEnough } from './wallOrder';
import { buildBambuProject, coolingOf, type BambuExportResult } from './project';
import { MOST_PAINTED, type Mesh, type PartInput } from './writer';

export type FigurePart = OrderPart & { /** Small text or artwork: its walls follow the shape (arachne), unless support of ours on it asks for lines of one width. */ drawn?: true; /** Support of ours is part of it whose walls are made and were sliced for lines of one width: the thin ribs, the one beside it, or the lid on thin walls. */ slim?: true; /** 1 for each triangle of a face that is hidden once the parts are together: our own support goes there (`own_cradle`). */ hidden?: ArrayLike<number>; /** What was changed for this part alone. */ own?: OwnValues; /** Settings of a test sample, under the names of Bambu Studio: how it is printed, not what a person changed. */ sample?: Readonly<Record<string, string>>; /** Printed by colour: it stays there, with the middle of its box at x and y from the middle of the plate. Only a part of one filament. */ stay?: Stay; /** Printed by colour: those with the same word here are an object of their own, though others have their filament too. */ object?: string; /** A test piece: the ribs also where the slicer's support would take less, and with points only where they were asked for. */ fanAnyway?: true; /** Its brim came by itself, for a small foot: round it, or in its holes only. */ small?: SmallBrim['side']; /** A brim of ours lies round its foot, so wide (`ownBrim.ts`): the slicer makes none for it. */ ownBrimMm?: number; /** How the brim was decided for it and the smooth support below it (`brimApart`). */ lidBrim?: LidBrim; /** The file or figure it belongs to, for `arrange`. */ from?: string; /** The slicer makes no support for it; our own still can. `support: false` says that something holds it already. */ noSlicer?: true; /** Set by the builder: thin fins of ours beside it hold it (`fin_hold`). */ onFins?: true; /** And the tines of its fins, to find them in the layers again. */ tines?: DrawnTines; /** Fins of ours are pieces of it, whether they hold it or not: its walls are drawn one line wide, so that every tine is two lines side by side. */ finned?: true; /** The smooth support comes only where it was asked for (`own_cradle` 1 or 6), never by itself: the page it is on has no row that would say so and switch it off. */ lidAsked?: true; /** What was painted, where the slicer is to support only what is green: `marks` hold it as the slicer needs it then, with all the rest red, or not at all. Our own support goes by this. */ asked?: SupportMarks };
/** How a figure is printed, where it is not as `splitterDefaults.project` says. */
export interface FigureWay { strategy?: StrategyKind; nozzleMm?: number; /** The plate; without: the usual one of the printer. */ bedType?: string | undefined; /** What was changed for all parts. */ own?: OwnValues }
export interface FigureInput extends FigureWay {
  title: string;
  /** What to know about it, such as pieces to cut: the description of the project. */
  note?: string;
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
  /** On a printer whose second nozzle is fed from a roll outside: it prints nothing, the layers in `touch` neither. */
  mainNozzle?: boolean;
  /** What the purge pieces are; without, plain blocks. */
  shape?: PieceShape;
  /** One after another, but without purge pieces. */
  noPiece?: boolean;
  /** With `inTurn` and a `shape`: a part alone on its plate gets that piece too, in place of the prime tower. Where there is no room for it, or it would be too low, the tower stays. */
  keepAlone?: boolean;
  /** On a plate where the printer would hit a part in the order that was chosen (`print_turn`), the usual order counts, and `usualOrder` says so: the order was chosen on other plates. Without, there is no file. */
  turnsWhereFree?: boolean;
  /** Order of a copy on its final plate, counted from zero for the plate. */
  plateTurn?: (part: number, plate: number) => number | undefined;
  /** Printed together: the parts that have this one of `filaments` beside others get plates of their own (W-70d). */
  away?: number;
  /** Each part is measured for how it stands, to be kept with the file; takes about half a second for a large one. */
  measured?: boolean;
  /** As in `BambuExportInput`. */
  layoutOnly?: boolean;
  estimate?: boolean;
  /** It is a problem when a post that is asked for (`thin_post`) would not help or has no room. Without, the part is laid without it. */
  needPost?: boolean;
}
export type FigureResult = Exclude<BambuExportResult, { ok: true }> | (Extract<BambuExportResult, { ok: true }> & Ordered & { /** Of each filament of the file, its number among those that were given, from 1. */ given: number[]; /** With `touch`: its number in the file, or null where no part gets support from Bambu Studio. */ touch?: number | null; /** Parts that cannot stay beside each other where they were put (`FigurePart.stay`). */ clashes?: Clash[]; /** The plates that go in the usual order after all, from 0: see `turnsWhereFree`. */ usualOrder?: number[]; /** Places by hand (`fill_range`) that reach over the top of their part. */ over?: OverTop[]; /** With `free_edge`, for each part: the hidden edge on the plate that would jam in its joint, and how much of it stays as it is. Null: not asked for. */ fits?: (FitSaid | null)[]; /** With `care_places`, for each part: what it gets. Null: not asked for. */ cares?: (CareSaid | null)[]; /** Of each part on fins of ours, their tines as it lies on its plate. Null: it has none. */ tines?: (DrawnTines | null)[] });
/** How many thin places print with so many walls, and from which height over its lowest point on the part prints slower; null: nowhere. */
export interface CareSaid { thin: number; walls: number; slimFromMm: number | null }
export type FitSaid = Pick<FitEdge, 'mm' | 'leftMm'>;
/** A place by hand on a part that is lower than that by now: it ends at the top, or, where it begins above that, is not there at all (`out`). */
export interface OverTop { part: number; highMm: number; out: boolean }

const fail = (message: string): FigureResult => ({ ok: false, issues: [{ severity: 'error', message }] });

/** Which ring of the slicer a brim is. */
const ringOf = ({ small }: Pick<FigurePart, 'small'>): string => (small === 'inside' ? 'inner_only' : 'outer_only');
/** What a figure's profile says of its layers and speeds. Null for the profiles of a design. */
const profileOf = (strategy: StrategyKind | undefined) => (strategy && strategy in figureProfiles ? figureProfiles[strategy as keyof typeof figureProfiles] : null);
/** What was changed for all parts, over what the profile does by itself: layers along the shape, unless a height was chosen by hand. */
const withProfile = ({ strategy, own }: FigureWay): OwnValues | undefined => (profileOf(strategy)?.shape && own?.layer_height === undefined ? { follow_layers: '1', ...own } : own);
/** No line quicker than that, for each kind of nozzle. */
const slowed = (most: Readonly<Record<string, number>>, s: Readonly<Values>): Values => Object.fromEntries(Object.entries(most).flatMap(([k, v]) => { const now = s[k], to = (w: string): string => (Number(w) > v ? String(v) : w); return now === undefined ? [] : [[k, Array.isArray(now) ? now.map(to) : to(now)]]; }));
/** The plan of a figure's parts: one profile for all, with the changes in it. Without `parts` it is only the profile. */
export function planFigure(catalog: BambuCatalog, printerId: string, { strategy, nozzleMm, bedType, own = {} }: FigureWay, features: readonly ObjectFeatures[] = [], parts: readonly (Pick<FigurePart, 'support' | 'brimMm' | 'own' | 'small' | 'finned' | 'slim' | 'drawn'> & { thin?: boolean; free?: boolean })[] = []): PlanResult {
  const D = splitterDefaults.project, model = printerById(catalog, printerId), size = nozzleMm ?? D.nozzleMm, preset = model?.presets.find((p) => p.nozzleMm === size);
  if (!model) return { ok: false, error: 'Choose your printer first.' };
  if (!preset) return { ok: false, error: `${model.name} has no settings for a ${size} mm nozzle.` };
  const mine = profileOf(strategy), heights = ownLayers({ ...NO_CHANGES, all: own }, preset), layerMm = mine && Number(Math.min(preset.layerHeightMm.max, Math.max(preset.layerHeightMm.min, mine.layer * size)).toFixed(3));
  const planned = planPrint(catalog, { ...makeSetup(model, size), ...(bedType && { bedType }) }, [...features], strategy ?? D.strategy, null, [], { ...(layerMm && { layerMm, fineMm: layerMm }), ...heights });
  if (!planned.ok) return planned;
  const said = { ...planned.plan.process.settings, ...planned.plan.globalSettings }, strong = strongEnough(said), walls = String(Math.max(leastWalls(said), Number([said.wall_loops].flat()[0]) || 0) + figureStrengthDefaults.thin.more);
  // Thin ribs of ours were sliced for lines of one width: only where the profile draws walls of changing width (Speed) that has to be said.
  const varied = [planned.plan.globalSettings.wall_generator ?? planned.plan.process.settings.wall_generator].flat()[0] === 'arachne';
  const needs = new Map(features.map((f, i) => { const { support, brimMm, finned, slim, thin, drawn } = parts[i]!; return [f.id, { ...(drawn && !slim && { wall_generator: 'arachne' }), ...(thin && !own.wall_loops && { wall_loops: walls }), ...(support === false && { enable_support: '0' }), ...(brimMm && { brim_type: ringOf(parts[i]!), brim_width: String(brimMm) }), ...((finned || (slim && varied)) && { wall_generator: finDefaults.hold.walls }) }]; }));
  /** What prints its outer wall between two inner ones: nothing of it hangs over, and no support of ours is part of it. */
  const free = new Set(strategy && wallOrderDefaults.figures.includes(strategy) ? features.flatMap((f, i) => { const { free: is, finned, slim } = parts[i]!; return is && !finned && !slim ? [f.id] : []; }) : []);
  // A ring that is asked for holds the part itself: a gap to it, as in the profiles, is for one that only comes off easily.
  const ringed = new Set(features.flatMap((f, i) => { const { brimMm, own: mine } = parts[i]!; return RING.test(String(mine?.brim_type ?? (brimMm ? ringOf(parts[i]!) : own.brim_type))) ? [f.id] : []; }));
  const plan = { ...planned.plan, globalSettings: { ...planned.plan.globalSettings, ...strong, ...(mine && slowed(mine.most, said)), ...D.settings }, objects: planned.plan.objects.map((o) => ({ ...o, settings: { ...o.settings, ...needs.get(o.id), ...(ringed.has(o.id) && { brim_object_gap: '0' }) } })) };
  // A brim that holds a part of its own stays, whatever is chosen for all.
  const changes: OwnChanges = { all: own, parts: Object.fromEntries(features.flatMap((f, i) => { const { brimMm, own: mine } = parts[i]!, v = { ...(brimMm && (own.brim_type || own.brim_width) && { brim_type: ringOf(parts[i]!), brim_width: String(brimMm) }), ...mine }; return Object.keys(v).length ? [[f.id, v]] : []; })) };
  const made = withOwnChanges(plan, changes), everywhere = { ...made.process.settings, ...made.globalSettings }, value = (k: string, s: Values): string | undefined => [s[k] ?? everywhere[k]].flat()[0];
  // A ring says its kind and its width at the part itself: joined into the object of a color, nothing else tells how wide it was to be.
  return { ok: true, plan: { ...made, ...(mine?.shape && own.layer_height === undefined && { usual: { follow_layers: '1' } }), objects: made.objects.map((was) => {
    // Chosen last, as it needs three walls, whoever chose their number.
    const o = free.has(was.id) && was.settings.wall_sequence === undefined && wallsEnough(value('wall_loops', was.settings)) ? { ...was, settings: { ...was.settings, wall_sequence: wallOrderDefaults.between } } : was, kind = value('brim_type', o.settings); return kind && RING.test(kind) ? { ...o, settings: { ...o.settings, brim_type: kind, brim_width: value('brim_width', o.settings) ?? String(ownPrintDefaults.usualBrimMm) } } : o; }) } };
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
const paintingOf = (p: Pick<FigurePart, 'marks' | 'asked'>): SupportMarks | undefined => { const m = p.asked ?? p.marks?.get('paint_supports'); return m?.size ? m : undefined; };
/** What our own support holds gets none from the slicer. What was painted on the part elsewhere stays. */
const keptOff = ({ marks, asked }: FigurePart, held: readonly number[], cut: PaintedCut | null): Map<string, ReadonlyMap<number, string>> => { const painted = marks?.get('paint_supports') ?? asked; return new Map([...(marks ?? []), ['paint_supports', cut ? paintedHeld(painted!, cut, held) : new Map([...(painted ?? []), ...held.map((t) => [t, '8'] as const)])]]); };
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
/** What the slicer puts round a part by itself (`sliceReach.ts`), for the last ways it was asked for. */
const outers = new WeakMap<object, { key: string; marks: SupportMarks | undefined; of: ArrayLike<number>[]; is: number[] | undefined }[]>();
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
  const own = (name: string, mesh: Mesh): PartInput => ({ name: `${p.name}, ${name}`, filament: p.filament, settings: { ...WEAK }, mesh }), beside = stay ? [own('rib beside it', stay.mesh)] : [], held1 = stay ? { ...p, slim: true as const, with: [...(p.with ?? []), ...(p.fanAnyway ? beside : beside.map(unheld))] } : p;
  if (stay && hangingHidden(body, hidden, { hangDeg: D.hangDeg }) < D.leastMm2) return { part: { ...held1, ...(p.fanAnyway && { support: false as const }) }, said };
  if (!known.has(key)) known.set(key, fanFor(body, hidden, { points, gapMm }, D, redOf(cut)));
  const fan = known.get(key)!;
  if (!fan) return { part: held1, said: { ...said, fan: { points: 0, touchMm2: 0, grams: 0, minutes: 0, footMm2: 0, slicer: { grams: 0, minutes: 0, footMm2: 0 }, not: 'no-room' } } };
  const cost = { ...fanCost(fan, density, D.cost), points: fan.points.length, touchMm2: fan.touchMm2 };
  if (!p.fanAnyway && fan.highMm > D.tallMm) return { part: held1, said: { ...said, fan: { ...cost, not: 'tall' } } };
  if (!p.fanAnyway && !p.noSlicer && !p.asked && cost.grams >= cost.slicer.grams) return { part: held1, said: { ...said, fan: { ...cost, not: 'heavier' } } };
  // The slicer supports what the ribs do not reach, also a hidden face that hangs over the part itself, and what shows. It is kept away only from what lies over the ribs.
  const shows = cut?.shows ?? Uint8Array.from(hidden, (v) => (v ? 0 : 1)), slicerToo = !p.fanAnyway && (fan.leftMm2 > cradleDefaults.leftMm2 || hangingHidden(body, shows, { hangDeg: cradleDefaults.showDeg }) > cradleDefaults.leftMm2 || (!!cut && greenLeft(cut, fan.held, GREEN)));
  const ribs = [...beside, own('support', fan.mesh)];
  return { part: { ...p, slim: true, with: [...(p.with ?? []), ...(slicerToo ? ribs.map(unheld) : ribs)], ...(slicerToo ? { marks: keptOff(p, fan.held, cut) } : { support: false as const }) }, said: { ...said, fan: { ...cost, ...(slicerToo && { slicerToo: true as const }) } } };
}
/** How the parts are printed, for the empty layer. `vary`: the layers of this part change in height, or those of a part it is one object with; `thickMm`: the thickest layer it may then get; `tops`: the layers its object really gets, once they are known. */
interface Printed { layerMm: number; firstMm: number; material: string; density: number; vary?: boolean; thickMm?: number; tops?: readonly number[]; /** The brim of a small foot (`brimWish`), which has to touch it all round: the smooth support gives way to its first lines. */ brim?: BrimWish }
const LID: LidRules = { ...belowDefaults, stand: { ...belowDefaults.stand, barFrom: holdDefaults.lever.brimFrom } };
const lids: Known<Map<string, LidMade | null>> = new WeakMap();
/**
 * The closed lid below all of a part that hangs, hidden or not (`belowDefaults.kind`): one empty layer below it, ironed, and it touches nowhere. The slicer makes
 * no support for such a part: what hangs over the part itself is said, not handed on. Only where green was painted that the lid does not reach, the painting stays.
 * Null: it was not asked for, and there is nothing for it to do.
 */
function lidded(p: FigurePart, cut: PaintedCut | null, how: Printed, asked: false | 'lid' | 'legs'): { part: FigurePart; said: CradleSaid } | null {
  // A joined foot is one with the part, and a figure that was tilted stands over a foot of ours: the lid keeps its room from them as from the part, and nothing of it stands on them.
  // A figure tilted onto a foot of ours gets no brim by itself (`footUnder`).
  const { layerMm, firstMm, density, vary, thickMm, tops } = how, tilt = tiltFootOf(p, how), brimmed = how.brim && belowDefaults.brim.besideMm > 0 && !(tilt && !p.own?.brim_type && !p.own?.brim_width), ring = brimmed ? roomForBrim(p, how.brim!, firstMm) : null;
  // So it does from the first lines of the brim of a small foot, which has to touch the foot all round: a support right beside the foot would leave it no room. The brim keeps `clearMm` from the support, so the support gives way that much further. Round a foot that is not small the brim gives way instead (`ownBrim`).
  const feet = [p.foot ?? (p.own?.joined_foot === '1' ? joinedFoot(p, holdDefaults) : null), tilt].flatMap((e) => (e ? [e.part.mesh] : [])).concat(ring ? [ring.mesh] : []), body = cut?.mesh ?? p, own = body.indices.length / 3;
  const red = redOf(cut), key = `${layerMm} ${firstMm} ${vary ? thickMm ?? 1 : 0} ${feet.map((m) => m.indices.length).join()} ${how.brim ? `${how.brim.mm} ${how.brim.side}` : ''}`, known = once(lids, p, () => new Map<string, LidMade | null>());
  const make = (): LidMade | null => { const m = lidFor(feet.reduce(asOne, body), { layerMm, firstMm, ...(tops ? { tops } : vary && { vary, ...(thickMm && { thickMm }) }), ...(red && { red }) }, LID); return m && feet.length ? { ...m, held: m.held.filter((t) => t < own) } : m; };
  // To a list of layers it is made once, when the file is put together: not kept.
  if (!tops && !known.has(key)) known.set(key, make());
  const made = tops ? make() : known.get(key)!, said = { can: true, asked: !!asked, made: null, ...(cut?.state.includes(2) && { red: true as const }) };
  if (!made) return asked ? { part: p, said: { ...said, lid: { grams: 0, minutes: 0, footMm2: 0, hangMm2: 0, heldMm2: 0, leftMm2: 0, lever: 0, not: 'no-room' } } } : null;
  const B = belowDefaults, closed = lidCost(made, density, layerMm, B.cost), thin = made.legs && lidCost({ ...made.legs, footMm2: made.footMm2 }, density, layerMm, B.cost.legs);
  const legs = lidKind(closed.minutes, thin ? thin.minutes : null, made.highMm, asked, B.legs) === 'legs', cost = legs ? thin! : closed;
  const about = { ...cost, kind: legs ? ('legs' as const) : ('lid' as const), ...(thin && { other: legs ? closed : thin }), footMm2: made.footMm2, hangMm2: made.hangMm2, heldMm2: made.heldMm2, leftMm2: made.leftMm2, lever: made.lever, ...(vary && !tops && { layers: 'own' as const }) };
  // Nothing that adds hours comes by itself: it is offered with its time, and left off.
  if (!asked && cost.minutes > B.offerFromMin) return { part: p, said: { ...said, lid: { ...about, offered: true } } };
  const green = !!cut && greenLeft(cut, made.held, GREEN), lid: PartInput = { name: `${p.name}, support`, filament: p.filament, settings: { ...B.lid.print }, mesh: legs ? made.legs!.mesh : made.mesh, loose: true };
  return {
    part: { ...p, ...(legs && { slim: true as const }), with: [...(p.with ?? []), green ? unheld(lid) : lid], ...(green ? { marks: keptOff(p, made.held, cut) } : { support: false as const }) },
    said: { ...said, lid: { ...about, ...(!asked && { self: true as const }) } },
  };
}
/**
 * What it really adds to its plate, once the file is made (`addedBy`), in place of what its size alone told (`lidCost`). The other kind is not in the file: it waits for the same layers, so
 * it is off by the same share.
 */
const costing = (lid: NonNullable<CradleSaid['lid']>, { seconds, grams }: { seconds: number; grams: number }): NonNullable<CradleSaid['lid']> => ({ ...lid, grams, minutes: seconds / 60, ...(lid.other && lid.grams > 0 && lid.minutes > 0 && { other: { grams: (lid.other.grams * grams) / lid.grams, minutes: (lid.other.minutes * seconds) / 60 / lid.minutes } }) });
const rooms: Known<Map<string, OwnBrim | null>> = new WeakMap();
/** The first lines of the brim round the foot, with the distance the brim keeps from the support: what the smooth support gives way to. */
function roomForBrim(p: FigurePart, wish: BrimWish, firstMm: number): OwnBrim | null {
  const B = belowDefaults.brim, known = once(rooms, p, () => new Map<string, OwnBrim | null>()), key = `${wish.mm} ${wish.side} ${firstMm}`;
  if (!known.has(key)) known.set(key, ownBrim(p, [], Math.min(wish.mm, B.besideMm) + B.clearMm, firstMm, B, wish.side));
  return known.get(key)!;
}
/** Two bodies as one mesh, the first one's triangles first. */
function asOne(a: Pick<Mesh, 'positions' | 'indices'>, b: Pick<Mesh, 'positions' | 'indices'>): Pick<Mesh, 'positions' | 'indices'> {
  const n = a.positions.length, t = a.indices.length, positions = new Float64Array(n + b.positions.length), indices = new Uint32Array(t + b.indices.length);
  for (let i = 0; i < n; i++) positions[i] = a.positions[i]!;
  for (let i = 0; i < b.positions.length; i++) positions[n + i] = b.positions[i]!;
  for (let i = 0; i < t; i++) indices[i] = a.indices[i]!;
  for (let i = 0; i < b.indices.length; i++) indices[t + i] = n / 3 + b.indices[i]!;
  return { positions, indices };
}
/** The part with what holds it. The smooth support touches nowhere and holds nothing up: whether a part can stand, and what brim or foot it needs, is judged without it. A brim of ours counts as a brim (`hasOf`), not as something it stands on. */
const judged = (p: FigurePart): FigurePart => { if (!p.with?.some((w) => w.loose || w.brim)) return p; const { with: all, ...rest } = p, held = all.filter((w) => !w.loose && !w.brim); return held.length ? { ...rest, with: held } : rest; };
/** A lid could stand below it: enough of it hangs, and it is not a small part that lies flat or that is too small for any. As for the lid that comes by itself. */
function lidCould(p: FigurePart, cut: PaintedCut | null): boolean {
  if (belowDefaults.kind !== 'lid' || p.fanAnyway) return false;
  const body = cut?.mesh ?? p, R = cradleDefaults;
  return hangingHidden(body, new Uint8Array(body.indices.length / 3).fill(1), { hangDeg: belowDefaults.hangDeg }) >= R.worthMm2 && !liesFlat(p, R.flat) && sizesOf(p.positions)[1]! > R.smallMm;
}
/** No face is hidden: of a model that is not cut. */
const noneHidden = new WeakMap<object, Uint8Array>(), nothingHidden = (p: FigurePart): Uint8Array => { let z = noneHidden.get(p.indices); if (!z) noneHidden.set(p.indices, (z = new Uint8Array(p.indices.length / 3))); return z; };
/**
 * The closed lid where it was asked for (`own_cradle` 1; 6 asks for the thin lid on thin walls), and by itself where nothing was chosen, the slicer makes no support and enough hangs, hidden or not.
 * By itself not where a small part can lie flat (that is said), nor for a very small part. Null: there is none.
 */
function lidWhere(p: FigurePart, cut: PaintedCut | null, how: Printed): { part: FigurePart; said: CradleSaid } | null {
  const choice = p.own?.own_cradle, wanted = choice === '1' || choice === '6', R = cradleDefaults;
  if (belowDefaults.kind !== 'lid' || p.fanAnyway || !(wanted || (choice === undefined && p.noSlicer && !p.lidAsked))) return null;
  // A figure that someone tilted onto a foot of ours keeps that foot (`footUnder`): the lid does not come by itself in its place.
  if (!wanted && p.own?.tilt_foot === '1') return null;
  if (!wanted) {
    const body = cut?.mesh ?? p;
    if (hangingHidden(body, new Uint8Array(body.indices.length / 3).fill(1), { hangDeg: belowDefaults.hangDeg }) < R.worthMm2) return null;
    if (liesFlat(p, R.flat)) return { part: p, said: { can: false, asked: false, made: null, flat: true } };
    if (sizesOf(p.positions)[1]! <= R.smallMm) return null;
  }
  return lidded(p, cut, how, choice === '6' ? 'legs' : wanted && 'lid');
}
/** A part with the support it asks for: that has a joined foot always, and a brim unless another was chosen. */
function cradled(p: FigurePart, how: Printed): { part: FigurePart; said: CradleSaid } {
  const R = cradleDefaults, none = { can: false, asked: false, made: null };
  if (p.support === false || p.beside) return { part: p, said: none };
  // A model that is not cut: only the lid is of use.
  if (!p.hidden) { const cut = cutOf(p, nothingHidden(p)); return lidWhere(p, cut, how) ?? { part: p, said: { ...none, can: lidCould(p, cut) } }; }
  const cut = cutOf(p, p.hidden), body = cut ? { ...cut.mesh, filament: p.filament } : p, hidden = cut?.hidden ?? p.hidden, never = cut && { never: cut.state.map((s) => (s === 2 ? 1 : 0)) };
  const madeOf = (): Cradled | null => {
    // Held up on its support alone where the part holds badly by itself, but only on necks that are one with it; else beside what it stands on.
    return once(cradles, p, () => (weak ? cradleFor(body, hidden, { lift: true, ...never }, R, holdDefaults) : null) ?? cradleFor(body, hidden, { lift: false, weak, ...never }, R, holdDefaults));
  };
  // `own_cradle`: nothing chosen, the lid by itself; 0 none; 1 the lid as a closed block; 6 the lid on thin walls; 2 and 3 the thin ribs; 5 the hollow support with small touches of before.
  const choice = p.own?.own_cradle, asked = choice === '5', weak = holdOf([p], { brimMm: 0, foot: false }, holdDefaults).need !== 'ok', hangs = hangingHidden(body, hidden, R) >= R.worthMm2;
  // With only its sole hidden there is something for ours to do where it would tip over.
  const can = asked || hangs || (weak && hangingHidden(body, hidden, R, true) >= R.worthMm2 && !!madeOf()), leans = weak && !can && !!stayOf(p, cut).stay;
  if (choice === '2' || choice === '3') return fanned(p, p.hidden, weak, how);
  // The smooth support holds nothing: a part that hangs and would also tip over is still offered the hollow one, which stands under it.
  if (!asked) { const lid = lidWhere(p, cut, how); if (lid) return weak && can && sizesOf(p.positions)[1]! > R.smallMm ? { ...lid, said: { ...lid.said, cradle: true as const } } : lid; }
  // Only the rib beside it is of use: it leans, and nothing hidden hangs.
  if (leans) return { part: p, said: { ...none, can: true, only: 'ribs' } };
  if (can && liesFlat(p, R.flat)) return { part: p, said: { ...none, flat: true } };
  const small = { ...(can && sizesOf(p.positions)[1]! <= R.smallMm && { small: true as const }), ...(cut?.state.includes(2) && { red: true as const }) };
  // Where it was chosen it stays; a small part is not offered it.
  if (!asked) { const cradle = can && !('small' in small); return { part: p, said: { ...none, can: cradle || lidCould(p, cut), ...(cradle && { cradle: true as const }), ...small } }; }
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

const rested = new WeakMap<object, FigurePart['positions']>();
/** The part resting on its flat cut face and not on a corner of its seam (`restFlat`). Not one that brings what was made for it as it lay. */
function resting(p: FigurePart): FigurePart {
  if (!p.hidden || p.with?.length || p.foot || p.beside || p.sample || p.own?.tilt_foot === '1') return p;
  const known = rested.get(p.positions) ?? restFlat(p, p.hidden, restFlatDefaults);
  rested.set(p.positions, known);
  return known === p.positions ? p : { ...p, positions: known };
}
const tiltFeet = new WeakMap<object, Map<number, TiltFoot | null>>();
/** The foot of our own below a figure that was tilted (`tilt_foot`), worked out once for each shape; null where none was chosen or none can be made. */
function tiltFootOf(p: FigurePart, { layerMm, material }: Printed): TiltFoot | null {
  if (p.own?.tilt_foot !== '1' || p.beside) return null;
  const gapMm = fanGap(layerMm, material, fanDefaults), known = tiltFeet.get(p.positions) ?? new Map<number, TiltFoot | null>();
  tiltFeet.set(p.positions, known);
  if (!known.has(gapMm)) known.set(gapMm, tiltFootFor(p, gapMm, tiltDefaults, holdDefaults));
  return known.get(gapMm) ?? null;
}
/** Tilted, it stands on a foot of our own below the face it stands on when it is upright (`tilt_foot`). Not where other support of ours is made already, but beside the smooth support, which keeps clear of it; nor where it lies flat. */
function footUnder(p: FigurePart, how: Printed): FigurePart {
  if (p.with?.some((w) => !w.loose)) return p;
  const foot = tiltFootOf(p, how);
  // The slicer may support what hangs elsewhere, but nothing over this foot.
  if (!foot) return p;
  // No brim by itself, also not from the slicer: the foot is wide, and a brim would stick to the edge of the dress, which is seen.
  const { brim_type, brim_width } = p.own!, own: OwnValues = brim_type || brim_width ? p.own! : { ...p.own, brim_type: 'no_brim' };
  return { ...p, own, with: [...(p.with ?? []), unheld({ ...foot.part, name: `${p.name}${FOOT}` })], marks: keptOff(p, foot.held, null) };
}
const FOOT = ', foot', onOwnFoot = (p: FigurePart): boolean => p.own?.tilt_foot === '1' && !!p.with?.some((w) => w.name === `${p.name}${FOOT}`);

const finHolds = new WeakMap<object, Map<string, FinHold | null>>();
/** The fins that hold a part which is tall on little (`fin_hold`: 1 on the side that is seen least, 2 on the other, `auto` as 1 but only where `finned` says so), worked out once for each shape; null where none were chosen or fewer than two find the part. */
function finsOf(p: FigurePart, { layerMm, firstMm }: Printed): FinHold | null {
  const side = p.own?.fin_hold;
  if ((side !== '1' && side !== '2' && side !== 'auto') || p.beside) return null;
  const key = [side, layerMm, firstMm, p.hidden ? 1 : 0].join(), known = finHolds.get(p.positions) ?? new Map<string, FinHold | null>();
  finHolds.set(p.positions, known);
  // By itself only for a thin part on its edge or a column that they hold, also above a thin neck of it.
  const made = (): FinHold | null => (side === 'auto' ? finsAlone(p, p.hidden ?? null, { firstMm, layerMm }, finHoldDefaults, riskNow(p, { brimMm: 0, foot: false })?.neck?.atMm) : finsFor(p, p.hidden ?? null, { firstMm, layerMm }, finHoldDefaults, side === '2' ? -1 : 1));
  if (!known.has(key)) known.set(key, made());
  return known.get(key) ?? null;
}
const FIN = ', fin';
/**
 * It stands with thin fins beside it, joined to it by their tines (`fin_hold`): one piece with the part in the file. Not where other support of ours is made already. `onFins`: by the sums they hold it.
 * With `auto` only a thin part on its edge or a column that does not stand by itself gets them, and only when they hold it by the sums: laid flat again it has none.
 */
function finned(p: FigurePart, how: Printed): FigurePart {
  if (p.with?.some((w) => !w.loose)) return p;
  if (p.own?.fin_hold === 'auto' && standOf(p).need === 'ok' && riskNow(p, { brimMm: 0, foot: false }) === null) return p;
  const hold = finsOf(p, how);
  if (!hold) return p;
  // No brim by itself: the fins are the hold, and a brim would have to be cut off the edge it stands on. No settings of their own: with any, the slicer draws them apart from the part,
  // and they would only touch it.
  const { brim_type, brim_width } = p.own!, own: OwnValues = brim_type || brim_width ? p.own! : { ...p.own, brim_type: 'no_brim' };
  const low = boundsOf([{ positions: p.positions }]).lo[2]!, tines: DrawnTines = { layerMm: how.layerMm, wideMm: finHoldDefaults.fin.tine.wideMm, holds: hold.holds >= 1, list: hold.fins.flatMap((f) => f.tines.map(({ from, at, layers }) => ({ from, at: [at[0], at[1]] as const, topMm: at[2] - low, layers }))) };
  return { ...p, own, finned: true, tines, ...(hold.holds >= 1 && { onFins: true as const }), with: [...(p.with ?? []), ...hold.fins.map((fin, i) => unheld({ name: `${p.name}${FIN} ${i + 1}`, filament: p.filament, mesh: fin.mesh, settings: {} }))] };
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
  const foot = p.foot && inputs([p.foot.part]), post = p.post && inputs(p.post.parts), flat = ([x, y]: readonly [number, number]): [number, number] => { const q = spunPoints([x, y, 0], deg); return [q[0]!, q[1]!]; };
  return { ...of(p), ...(p.tines && { tines: { ...p.tines, list: p.tines.list.map((t) => ({ ...t, from: flat(t.from), at: flat(t.at) })) } }), ...(p.solid && { solid: movedZones(p.solid, (q) => Array.from(spunPoints(q, deg)) as [number, number, number]) }), ...(p.with && { with: inputs(p.with) }), ...(foot && { foot: { ...p.foot!, part: foot[0]!, ...ends(foot) } }), ...(post && { post: { ...p.post!, parts: post, ...ends(post) } }) };
}
/** Worked out once for each shape. */
const stands = new WeakMap<object, Hold>(), risks = new WeakMap<object, Map<string, Risk | null>>();
/** Whether it can stand while it prints. The slicer's support is never counted, whoever asked for it. */
function riskNow(p: FigurePart, has: Hold['has']): Risk | null {
  const q = judged(p), all = printedWith({ ...q, ...(!q.with && { foot: undefined }) }), key = [has.brimMm, has.foot, ...all.map((m) => m.indices.length)].join(), known = risks.get(p.positions) ?? new Map<string, Risk | null>();
  risks.set(p.positions, known);
  if (!known.has(key)) known.set(key, safetyOf(all, has, holdDefaults, safeDefaults));
  return known.get(key)!;
}
const airs = new WeakMap<object, Map<number, InAir>>();
/** What of it starts in the air. Our own support counts, as it is a body in the file. */
function airNow(p: FigurePart): InAir {
  const all = printedWith({ ...p, foot: undefined }), key = all.reduce((n, m) => n + m.indices.length, 0), known = airs.get(p.positions) ?? new Map<number, InAir>();
  airs.set(p.positions, known);
  if (!known.has(key)) known.set(key, inAir(all, dangerDefaults));
  return known.get(key)!;
}
const hanging = new WeakMap<object, { hidden: FigurePart['hidden']; of: Map<string, Hangs | null> }>();
/** Its skin that hangs out over nothing, with lines so wide and these layers. Our own support counts where it is below it. */
function hangsNow(p: FigurePart, lineMm: number, layers: number | readonly number[], nozzleMm: number): Hangs | null {
  const [, ...ours] = printedWith({ ...p, foot: undefined }), key = [lineMm, String(layers), ...ours.map((m) => m.indices.length)].join(), was = hanging.get(p.positions), known = was && was.hidden === p.hidden ? was.of : new Map<string, Hangs | null>();
  if (known !== was?.of) hanging.set(p.positions, { hidden: p.hidden, of: known });
  if (!known.has(key)) known.set(key, hangsOut(p, ours, lineMm, layers, p.hidden, hangDefaults, hangDefaults.judged * nozzleMm));
  return known.get(key)!;
}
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

const BRIM = ', brim';
interface BrimWish { mm: number; side: 'outside' | 'inside' | 'both' }
/** The brim a part is to have round its foot: chosen for it or for all, or by itself for a small foot. Null: none, or left to the slicer. */
function brimWish(p: FigurePart, all: OwnValues | undefined): BrimWish | null {
  const chosen = { ...all, ...(p.brimMm && { brim_type: ringOf(p), brim_width: String(p.brimMm) }), ...p.own }, kind = chosen.brim_type, mm = Number(chosen.brim_width ?? ownPrintDefaults.usualBrimMm);
  return (kind === 'outer_only' || kind === 'inner_only' || kind === 'outer_and_inner') && mm > 0 ? { mm, side: kind === 'inner_only' ? 'inside' : kind === 'outer_and_inner' ? 'both' : 'outside' } : null;
}
/** Whether a part stands by its own foot, by the bar every part is held to (`holdOf`): over its whole height, without what is printed with it. One on a foot of ours does. */
const standsByItself = (p: FigurePart): boolean => !!p.foot || p.own?.joined_foot === '1' || onOwnFoot(p) || !!p.onFins || standOf(p).need === 'ok';
/** The faces of a part that show and lie flat in the first layer, as the corners (x, y) of their triangles. Null: none worth it, or nothing is known of what is hidden. */
function seenOnPlate(p: FigurePart, firstMm: number): number[] | null {
  const h = p.hidden, P = p.positions, T = p.indices, out: number[] = [];
  if (!h) return null;
  let low = Infinity, mm2 = 0;
  for (let i = 2; i < P.length; i += 3) low = Math.min(low, P[i]!);
  for (let q = 0; q < T.length; q += 3) {
    const a = 3 * T[q]!, b = 3 * T[q + 1]!, c = 3 * T[q + 2]!;
    if (h[q / 3] || Math.max(P[a + 2]!, P[b + 2]!, P[c + 2]!) > low + firstMm) continue;
    mm2 += Math.abs((P[b]! - P[a]!) * (P[c + 1]! - P[a + 1]!) - (P[c]! - P[a]!) * (P[b + 1]! - P[a + 1]!)) / 2;
    out.push(P[a]!, P[a + 1]!, P[b]!, P[b + 1]!, P[c]!, P[c + 1]!);
  }
  return mm2 >= belowDefaults.brim.seenMm2 ? out : null;
}
type Body = Pick<Mesh, 'positions' | 'indices'>;
const brimmedPieces = new WeakMap<object, Body[]>();
/**
 * The pieces of a support that get a brim of their own where the part's brim keeps apart from them: every one that stands alone, which is each of several
 * that touch nowhere, and a single one that is tall for what it stands on, by the bar a part is held to, or stands on a small foot.
 */
function piecesToBrim(lid: Body): Body[] {
  let known = brimmedPieces.get(lid);
  if (!known) {
    const all = bodiesIn(lid);
    brimmedPieces.set(lid, (known = all.length > 1 ? all : all.filter((m) => { const h = holdOf([m], { brimMm: 0, foot: false }, holdDefaults); return h.lever >= holdDefaults.lever.brimFrom || smallFoot(h, smallBrimDefaults); })));
  }
  return known;
}
interface Apart { /** The part's own brim, clear of the support. */ brim: OwnBrim | null; /** The brim of the support's pieces, clear of the part, and of how many. */ beside: OwnBrim | null; pieces: number; /** Apart they would stand less wide than joined: the slicer's brim round both stays. */ joined: boolean }
const aparts = new WeakMap<object, Map<string, Apart>>();
/**
 * The brims of a part that stands by itself and of its support, apart. Where the part was to have a brim, the two as they are printed never stand less
 * wide than with the slicer's brim round both, by the bar every part is held to and taken as one piece, as that brim made them: if they would, every piece
 * of the support gets its brim, and if that is not enough the slicer's brim stays. That is so wherever the support stands beside a part on one foot:
 * until the part reaches its support it stands on that foot alone. A part without a brim has nothing to stand less wide than.
 */
function apartFor(p: FigurePart, lids: readonly Mesh[], wish: BrimWish | null, firstMm: number, back: Body | null = null): Apart {
  const B = belowDefaults.brim, key = `${wish?.mm} ${wish?.side} ${firstMm} ${lids.length} ${p.positions.length} ${back?.indices.length ?? 0}`;
  let known = aparts.get(lids[0]!);
  if (!known) aparts.set(lids[0]!, (known = new Map()));
  let made = known.get(key);
  if (made) return made;
  const brim = wish && ownBrim(p, lids, wish.mm, firstMm, B, wish.side, null, back), round = (pieces: readonly Body[]): OwnBrim | null => (pieces.length ? ownBrim(pieces.reduce(asOne), [p, ...(brim ? [brim.mesh] : [])], Math.max(B.pieceMm, wish?.mm ?? 0), firstMm, B) : null);
  let pieces = lids.flatMap(piecesToBrim), beside = round(pieces), joined = false;
  if (wish) {
    const stands = (more: readonly Body[]): number => holdOf([p, ...lids, ...more], { brimMm: 0, foot: false }, holdDefaults).lever, now = (): number => stands([...(brim ? [brim.mesh] : []), ...(beside ? [beside.mesh] : [])]);
    const both = ownBrim(lids.reduce(asOne, p), [], wish.mm, firstMm, B, wish.side), bar = stands(both ? [both.mesh] : []);
    if (now() > bar + 1e-6) {
      const every = lids.flatMap(bodiesIn);
      if (every.length > pieces.length) { pieces = every; beside = round(every); }
      // The number is read off squares: two that differ by less than it can tell are the same.
      joined = now() > bar * (1 + B.sameShare);
    }
  }
  known.set(key, (made = { brim, beside, pieces: pieces.length, joined }));
  return made;
}
/**
 * The brim of a part with the smooth support below it. The slicer's brim runs round part and support as one and joins them in the first layer. Which is
 * right is decided by how the part stands by its own foot, over its whole height (`standsByItself`):
 * - It does not: one wide foot. The slicer's brim round both, joined to both, and never left to the slicer to decide: where none was chosen it is the brim
 *   the page advises. A brim that was chosen, for the part or for all, stays the slicer's as chosen. Only where none was chosen and a face that shows
 *   lies on the plate the brim is drawn by us instead, as wide and round both, and keeps clear of that face; but not round a small foot, whose brim
 *   has to touch it (small parts came off a real plate where it did not). It counts as the part's brim only where it lies against as much of the
 *   part's own foot as the check after slicing asks of a brim (`holdDefaults.ringShare`); else the row says that the part itself has hardly any.
 * - It does: brims apart, drawn by us (`ownBrim.ts`), so that the support still lifts off. The part's brim, where one was chosen or came for a small
 *   foot, keeps clear of the support. Where the slicer was to decide the part gets none, as it stands. Every piece of the support that stands alone or is
 *   tall for its foot gets a brim of its own, clear of the part (`piecesToBrim`). And never so that the two stand less wide than joined (`apartFor`).
 * Chosen "no brim" or painted brim ears stay as they are. Where edges that fit are set back in the first layer (`freedEdge`), a brim of ours is drawn
 * to the foot as it is printed, and comes after the shape that is taken away (see where that shape is added).
 */
function brimApart(p: FigurePart, all: OwnValues | undefined, firstMm: number): FigurePart {
  const below = p.with?.filter((w) => w.loose) ?? [], type = p.own?.brim_type ?? all?.brim_type, self = !type || type === 'auto_brim';
  if (!below.length || type === 'no_brim' || type === 'brim_ears') return p;
  const B = belowDefaults.brim, lids = below.map((w) => w.mesh), { brimMm: _, ...rest } = p, { brim_width: __, brim_type: ___, ...mine } = p.own ?? {}, none: FigurePart = { ...rest, own: { ...mine, brim_type: 'no_brim' } };
  const sheet = (mesh: Mesh, name: string): NonNullable<FigurePart['with']>[number] => ({ name: `${name}${BRIM}`, filament: p.filament, settings: { ...B.print }, mesh, brim: true });
  // What is taken away from the foot in the first layer, where its edges are to fit. A joined foot lies against the edge, so there it stays.
  const back = p.own?.joined_foot === '1' ? null : freedEdge(p, all)?.without ?? null;
  if (!standsByItself(p)) {
    // What a person chose stays as chosen: the slicer's brim round both, touching the part.
    if (!self) return brimWish(p, all) ? { ...p, lidBrim: { how: 'one' } } : p;
    const mm = Math.max(p.brimMm ?? 0, holdDefaults.brimMm), seen = p.small || smallFoot(standOf(p), smallBrimDefaults) ? null : seenOnPlate(p, firstMm);
    const drawn = seen ? ownBrim(lids.reduce(asOne, p), [], mm, firstMm, B, 'outside', seen, back) : null;
    if (drawn) {
      const counts = brimAgainst(p, drawn.mesh, firstMm, B, back) >= holdDefaults.ringShare;
      return { ...none, ...(counts && { ownBrimMm: mm }), lidBrim: { how: 'one', clear: true, ...(!counts && { bare: true as const }) }, with: [...p.with!, sheet(drawn.mesh, p.name)] };
    }
    // Round both, so on the outside: a brim that came for a hole of a small foot would lie in the hole only.
    const { small: ____, ...wide } = p;
    return { ...(p.small === 'inside' ? wide : p), brimMm: mm, own: mine, lidBrim: { how: 'one' } };
  }
  const wish = brimWish(p, all), { brim, beside, pieces, joined } = apartFor(p, lids, wish, firstMm, back);
  if (joined) return { ...p, lidBrim: { how: 'one', wider: true } };
  return { ...none, ...(brim && { ownBrimMm: wish!.mm }), lidBrim: { how: 'apart', ...(brim && { own: true as const }), ...(beside && { pieces }) }, with: [...p.with!, ...(brim ? [sheet(brim.mesh, p.name)] : []), ...(beside ? [sheet(beside.mesh, below[0]!.name)] : [])] };
}

/** Whether the layers of a part are to follow its shape: as chosen for it, else as for all. */
const wantsShape = (p: Pick<FigurePart, 'own'>, all: OwnValues | undefined): boolean => ['1', '2'].includes(p.own?.follow_layers ?? (p.own?.layer_height ? '0' : all?.follow_layers) ?? '0');
/** Layers of its own: along its shape, or fine ones from a height up. */
const ownHeights = (p: Pick<FigurePart, 'own'>, all: OwnValues | undefined): boolean => wantsShape(p, all) || fineFrom(p.own?.fine_from) !== null;
/** By which rules: chosen by themselves, or between finer and faster. */
const layerRulesOf = (p: Pick<FigurePart, 'own'>, { own: all, strategy }: FigureWay): ShapeLayerRules => ((p.own?.follow_layers ?? all?.follow_layers) === '2' ? shapeLayerAuto : rulesAt(Number(p.own?.follow_fine ?? all?.follow_fine ?? shapeLayerEnds.usual), startRules(strategy), shapeLayerEnds));
const FIT = { ...splitterDefaults.jointRoom.firstLayer, ...fitEdgeDefaults }, edges = new WeakMap<object, { hidden: FigurePart['hidden']; edge: FitEdge }>();
/** Its edge on the plate that must fit, where that was asked for. A joined foot lies against that edge, so there it stays; on support of our own that holds it up it has no edge on the plate. */
function freedEdge(p: FigurePart, all: OwnValues | undefined): FitEdge | null {
  if ((p.own?.free_edge ?? all?.free_edge) !== '1' || p.foot || p.fanAnyway || (p.with && boundsOf(printedWith(p)).lo[2]! < boundsOf([p]).lo[2]! - 1e-3)) return null;
  let known = edges.get(p.positions);
  if (!known || known.hidden !== p.hidden) edges.set(p.positions, (known = { hidden: p.hidden, edge: fitEdge(p, p.hidden, FIT) }));
  return known.edge;
}

/** Found once for each shape and the way it is turned. */
const weak = new WeakMap<object, Map<string, ReturnType<typeof densePlaces>>>();
/** Where the filling of a part is not as elsewhere: by the level that counts for it, then a place by hand, which goes before. `mesh`: as it lies. */
function densely(p: FigurePart, all: OwnValues | undefined, spin: number, mesh: Pick<FigurePart, 'positions' | 'indices'>): { lo: [number, number, number]; hi: [number, number, number]; mm3: number; percent: number; own?: true }[] {
  const level = fillLevel(all, p.own), range = fillRange(p.own?.fill_range);
  if (!level && !range) return [];
  const known = weak.get(p.positions) ?? new Map<string, ReturnType<typeof densePlaces>>(), key = `${spin} ${!!level} ${range ? `${range.from} ${range.to}` : ''}`, r = known.get(key) ?? densePlaces(mesh, fillPlaceDefaults.find, range && [range.from, range.to], !!level);
  weak.set(p.positions, known.set(key, r));
  return [...(level ? r.auto.map((d) => ({ ...d, percent: fillPlaceDefaults.levels[level].dense })) : []), ...(range && r.range ? [{ ...r.range, percent: range.percent, own: true as const }] : [])];
}

/** Found once for each shape and the way it is turned. */
const cares = new WeakMap<object, Map<number, CarePlaces>>();
/** The weak places of a part that are to print with care. `mesh`: as it lies. */
function careOf(p: FigurePart, all: OwnValues | undefined, spin: number, mesh: Pick<FigurePart, 'positions' | 'indices'>): CarePlaces | null {
  if ((p.own?.care_places ?? all?.care_places) !== '1') return null;
  const known = cares.get(p.positions) ?? new Map<number, CarePlaces>(), c = known.get(spin) ?? carePlaces(mesh, careDefaults);
  cares.set(p.positions, known.set(spin, c));
  return c;
}

/** `crowded`: these need even layers on such plates. `next`: there is no room this way: each painted part on a plate of its own, or without the posts. */
type FigurePass = FigureResult | { crowded: number[] } | { next: 'apart' | 'bare' };

export function buildFigureProject(input: FigureInput): FigureResult {
  const usual = !!input.alone && !input.inTurn;
  // Only parts that share a prime tower need matching layers. The layout tells which ones, for each way on its own.
  for (let even = new Set<number>(), alone = usual, posted = true; ;) {
    const result = figureWith(input, even, alone, posted);
    if ('crowded' in result) for (const i of result.crowded) even.add(i);
    else if ('next' in result) {
      alone = result.next === 'apart' || usual;
      posted &&= result.next !== 'bare';
      even = new Set();
    } else return result;
  }
}
/** `even`: parts whose layers stay even. `alone`: each painted part has a plate. `posted`: with the thin posts. */
function figureWith({ title, note, catalog, presets, vendorPresets, printerId, filaments, parts: asked, inTurn, alone: apart, byColour: wanted, arrange = 'plates', touch, mainNozzle, purgeMm3, shape, noPiece, keepAlone, away, measured, layoutOnly, estimate, needPost, turnsWhereFree, plateTurn, ...asGiven }: FigureInput, even: ReadonlySet<number>, alone: boolean, posted: boolean): FigurePass {
  const shaped0 = withProfile(asGiven), way = { ...asGiven, ...(shaped0 && { own: shaped0 }) };
  const hexes = filaments.map((f) => f.hex), filled = asked.map((p) => withHiddenColours(resting(p), hexes, hiddenColourDefaults));
  // On a plate with a prime tower all parts need the same layers: there a height of its own does not count (as `may` below for layers that follow the shape).
  const given = filled.map((p, i): FigurePart => (p.own?.layer_height !== undefined && even.has(i) ? { ...p, own: withoutKeys(p.own, ['layer_height']) } : p)), asAll = given.map((p, i) => p !== filled[i]);
  // A test piece prints as it was made.
  const byColour = !!wanted && !inTurn && !apart, test = given.some((p) => p.fanAnyway);
  const model = printerById(catalog, printerId), profile = planFigure(catalog, printerId, way);
  if (!model || !profile.ok) return fail(profile.ok ? 'Choose your printer first.' : profile.error);
  /** The layers of a part where they are even: its own height, as far as the nozzle prints it, else that of all. */
  const evenMm = ({ own }: FigurePart): number => ownLayers({ ...NO_CHANGES, all: own ?? {} }, profile.plan.machinePreset).layerMm ?? profile.plan.structuralLayerMm;
  const firstMm = Number([profile.plan.globalSettings.initial_layer_print_height, profile.plan.process.settings.initial_layer_print_height].flat().find((v) => v !== undefined)) || belowDefaults.firstMm;
  // The layers of an object are one list: by color a part with even layers may share it with one whose layers change. Its layers are then not where its even ones would be: the room is the thickest layer any of them may get.
  const someVary = given.some((p) => ownHeights(p, way.own)), nozzleMm = way.nozzleMm ?? splitterDefaults.project.nozzleMm, thickest = (p: FigurePart): number => (wantsShape(p, way.own) ? Math.min(profile.plan.machinePreset.layerHeightMm.max, layerRulesOf(p, way).thick * nozzleMm) : evenMm(p)), thickAll = byColour && someVary ? Math.max(...given.map(thickest)) : 0;
  const own = given.map((p) => { const f = filaments[p.filament - 1], small = test ? p : ringedSmall(p, way.own, byColour), wish = standsByItself(p) && (small.small || smallFoot(standOf(p), smallBrimDefaults)) ? brimWish(small, way.own) : null, how: Printed = { layerMm: evenMm(p), firstMm, ...((ownHeights(p, way.own) || (byColour && someVary)) && { vary: true, thickMm: Math.max(thickest(p), thickAll) }), material: f?.type ?? 'PLA', density: catalog.filaments.find((k) => k.id === f?.productId)?.densityGcm3 ?? 1.24, ...(wish && { brim: wish }) }, base = standsAlone(inTurn || byColour || ownHeights(p, way.own) ? inside(p) : p), first = cradled(base, how), lids = wish ? first.part.with?.filter((w) => w.loose).map((w) => w.mesh) ?? [] : [];
    // It gave way to the brim of a small foot, and then the two stand wider with one brim round both: made again, giving way to nothing.
    const plain = lids.length && apartFor(first.part, lids, wish, firstMm, first.part.own?.joined_foot === '1' ? null : freedEdge(first.part, way.own)?.without ?? null).joined ? (({ brim: _, ...rest }: Printed): Printed => rest)(how) : how, { part, said } = plain === how ? first : cradled(base, plain);
    return { part: finned(footUnder(part, plain), plain), said, how: plain, base }; }), ringed = own.map((o) => (test ? o.part : ringedSmall(o.part, way.own, byColour))), parts = ringed.map((p) => brimApart(p, way.own, firstMm)).map((p) => (p.noSlicer ? { ...p, support: false as const } : p));
  if (!parts.length) return fail('There is no part to save.');
  // Only filaments that are used, in the order given.
  const usedBy = parts.map(filamentsIn);
  const used = [...new Set(usedBy.flat())].sort((a, b) => a - b);
  // Support that a part brings itself is printed with the part.
  const touched = parts.map((p) => !!touch && p.support !== false), touching = touched.some(Boolean);
  if (touch) {
    if (inTurn || byColour) return fail('Support with a contact of another filament needs the parts printed layer by layer.');
    const kind = (f: number): string => { const s = filaments[f - 1]; return s ? touchTypeOf(s) : ''; }, contact = kind(touch);
    if (letsGo(contact) && !model.tools) return fail(`${filaments[touch - 1]!.name} is only for a printer with a nozzle for each filament.`);
    if (!mayTouch(contact, used.map(kind))) return fail('That filament would stick to the parts. Choose another one for the contact of the support.');
    if (touching) used.push(touch);
  }
  if (used.some((f) => !filaments[f - 1])) return fail('A part has a color without a filament.');
  if (used.length > MOST_PAINTED) return fail(`Bambu Studio takes at most ${MOST_PAINTED} colors. Choose fewer colors.`);
  const numberOf = (f: number): number => used.indexOf(f) + 1, slots = used.map((f, i) => ({ ...filaments[f - 1]!, id: `colour-${i + 1}` }));

  const setup = { ...makeSetup(model, way.nozzleMm ?? splitterDefaults.project.nozzleMm), ...(way.bedType && { bedType: way.bedType }) }, { width, depth } = modelingDefaults.buildPlate, geometry = plateGeometry(model, { width, depth, height: width }, printingDefaults.plateGapRatio);
  const brimOf = (p: FigurePart): number => { const own = { ...way.own, ...(p.brimMm && { brim_type: ringOf(p), brim_width: String(p.brimMm) }), ...p.own }; return own.brim_type === 'outer_only' || own.brim_type === 'outer_and_inner' ? Number(own.brim_width ?? ownPrintDefaults.usualBrimMm) : 0; };
  // A foot that nothing could stand on is left out, and the part is then said not to hold.
  const footed = parts.map((p): FigurePart => { const foot = p.own?.joined_foot === '1' && !p.foot ? joinedFoot(p, holdDefaults) : null; return foot ? { ...p, foot } : p; });
  // With everything that is printed with it, and room for its brim beside the next part.
  const hasOf = (p: FigurePart): Hold['has'] => ({ brimMm: brimOf(p) || p.ownBrimMm || (p.small ? p.brimMm ?? 0 : 0), foot: !!p.foot || !!p.onFins, ...(p.small && { small: p.small }), ...(p.onFins && { fins: true as const }) });
  const boxOfAll = (p: FigurePart, i: number): PartFootprint => finalBox(`part-${i + 1}`, p, brimOf(p), model.extruders.map((_, e) => e)), boxes = footed.map(boxOfAll);
  const limit = clearArea(geometry, boxes[0]!.extruders).heightMm;
  for (const [i, b] of boxes.entries()) {
    const height = b.max[2] - b.min[2];
    if (height > limit + 1e-6) return fail(`${parts[i]!.name} does not fit. It is ${Number(height.toFixed(6))} mm tall. The ${model.name} can print up to ${limit} mm tall. Cut it smaller first.`);
  }
  const supportId = (id: string): string => `${id}-support`, supportName = (i: number): string => `${parts[i]!.name}, support`;
  const features = boxes.flatMap((b, i) => [{ b, name: parts[i]!.name }, ...(parts[i]!.beside ? [{ b: { ...b, id: supportId(b.id) }, name: supportName(i) }] : [])]).map(({ b, name }): ObjectFeatures => {
    const heightMm = b.max[2] - b.min[2];
    return { id: b.id, name, role: 'part', heightMm, regions: [{ kind: 'structural', cls: 'structural', minZ: 0, maxZ: heightMm }], note: null };
  });
  // Printed by color, all of that filament get such walls, so that the color stays one object.
  const slimOf = new Set(parts.flatMap((p, i) => (byColour && (p.slim || p.finned) && usedBy[i]!.length === 1 ? usedBy[i]! : []))), 
    // A color is one object, and an object draws all its walls one way: ours first, then text and artwork.
    drawnOf = new Set(parts.flatMap((p, i) => (byColour && p.drawn && usedBy[i]!.length === 1 ? usedBy[i]! : []))),
    walled = parts.map((p, i) => { const one = usedBy[i]!.length === 1 ? usedBy[i]![0]! : 0; return slimOf.has(one) ? { ...p, slim: true as const } : drawnOf.has(one) ? { ...p, drawn: true as const } : p; });
  const thin = walled.map(isThin), ordered = !test && !!way.strategy && wallOrderDefaults.figures.includes(way.strategy), planned = planFigure(catalog, printerId, way, features, walled.map((p, i) => ({ ...p, thin: thin[i]!, free: ordered && !p.sample && !p.with?.length && p.own?.thin_post !== '1' && noOverhang(p) })).flatMap((p): (Pick<FigurePart, 'support' | 'brimMm' | 'own' | 'small' | 'finned' | 'slim' | 'drawn'> & { thin?: boolean; free?: boolean })[] => (p.beside ? [p, { support: false, ...(p.brimMm && !p.small && { brimMm: p.brimMm }), ...(p.own?.layer_height && { own: { layer_height: p.own.layer_height } }) }] : [p])));
  if (!planned.ok) return fail(planned.error);
  // How a test sample is printed. One value for each kind of nozzle where the profile has it so.
  const usual = parts.some((p) => p.sample) ? resolvePreset(presets, 'process', planned.plan.process.name) : {}, sampleOf = new Map(parts.map((p, i) => [`part-${i + 1}`, Object.fromEntries(Object.entries(p.sample ?? {}).map(([k, v]) => { const of = usual[k]; return [k, Array.isArray(of) ? of.map(() => v) : v]; }))]));
  // These belong together, so nothing that was changed by hand is left among them.
  const forced = touching ? touchSettings(numberOf(touch!)) : {}, without = <T extends object>(s: T): T => Object.fromEntries(Object.entries(s).filter(([k]) => !(k in forced))) as T;
  const chosen = { ...planned.plan, objects: planned.plan.objects.map((o) => ({ ...o, settings: { ...o.settings, ...sampleOf.get(o.id) } })) };
  const planWithTouch = touching ? { ...chosen, globalSettings: { ...chosen.globalSettings, ...forced }, objects: chosen.objects.map((o) => ({ ...o, settings: without(o.settings), ranges: o.ranges.map((r) => ({ ...r, settings: without(r.settings) })) })) } : chosen;
  // The first layer of what stands on little is not drawn in: every bit of it holds. So too where one brim of the slicer is to hold a part that does not
  // stand by itself and its support: drawn in, the brim lies 0.7 to 0.9 mm from the support's outline, middle to middle of lines 0.5 mm wide (sliced).
  const onLittle = new Set(boxes.flatMap(({ id }, i) => { const p = parts[i]!, chosen = { ...way.own, ...p.own } as Values; return !test && (chosen.brim_type !== 'no_brim' || onOwnFoot(p) || !!p.ownBrimMm) && chosen.elefant_foot_compensation === undefined && (p.small || smallFoot(standOf(p), smallBrimDefaults) || (p.lidBrim?.how === 'one' && !p.lidBrim.clear && !p.lidBrim.wider)) ? [id] : []; })), plan = { ...planWithTouch, objects: planWithTouch.objects.map((o) => (onLittle.has(o.id) ? { ...o, settings: { ...o.settings, elefant_foot_compensation: '0' } } : o)) };

  const allOver: Values = { ...resolvePreset(presets, 'process', plan.process.name), ...plan.process.settings, ...plan.globalSettings }, oneOf = (v: string | string[] | undefined): string => String([v ?? ''].flat()[0]);
  /** Its material does not curl up, so that it holds without a brim where it stands wide. */
  const liesFlat = (i: number): boolean => brimByFootDefaults.flatOf.includes(filaments[parts[i]!.filament - 1]?.type ?? '');
  /** Parts that stand wide and hold by themselves, with nothing chosen about a brim: they get none. Not where Bambu Studio's support comes under them, which it may need one for. */
  const wide = new Set(boxes.flatMap(({ id }, i) => {
    const p = parts[i]!, o = plan.objects.find((q) => q.id === id)!, byHand = way.own?.brim_type ?? way.own?.brim_width ?? p.own?.brim_type ?? p.own?.brim_width;
    if (test || p.sample || byHand !== undefined || o.settings.brim_type !== undefined || p.brimMm || p.ownBrimMm || p.lidBrim || p.foot || p.beside || p.own?.joined_foot === '1' || onOwnFoot(p) || !liesFlat(i)) return [];
    const s = standOf(p), deg = Math.max(smallBrimDefaults.hangDeg, Number(p.own?.support_threshold_angle ?? way.own?.support_threshold_angle ?? 0));
    return s.need === 'ok' && !smallFoot(s, smallBrimDefaults) && (oneOf(o.settings.enable_support ?? allOver.enable_support) !== '1' || (nothingHangs(p, deg) && !asksHere(paintingOf(p)))) ? [id] : [];
  }));

  // On a plate with a prime tower all parts need the same layers: there they stay even.
  const may = (i: number): boolean => !even.has(i), shaped = new Map<number, ShapeLayers & { slopes?: Slopes }>();
  // What is alone on its plate may have fine layers from a height up also with a contact filament: there is nothing else whose layers would have to be the same.
  // One after another, every layer of a part with several filaments is a change, and its purge piece is as wide as its thinnest layer asks for: such a part keeps even layers too, unless a person chose otherwise.
  const byHand = (i: number): boolean => [asGiven.own, parts[i]!.own].some((o) => o?.follow_layers !== undefined || o?.follow_fine !== undefined), changing = (i: number): boolean => !!inTurn && parts.length > 1 && usedBy[i]!.length > 1 && !byHand(i);
  const follows = (i: number): boolean => wantsShape(parts[i]!, way.own) && !touched[i] && may(i) && !changing(i), fineOf = (i: number): number | null => (may(i) ? fineFrom(parts[i]!.own?.fine_from) : null);
  const shapedOf = (i: number): (ShapeLayers & { slopes?: Slopes }) | null => {
    const p = footed[i]!, evenTops = layersOfPart(presets, plan, boxes[i]!);
    // What is one layer high has nothing to follow.
    const along = follows(i), fine = fineOf(i);
    if ((!along && fine === null) || evenTops.length < 2) return null;
    const had = shaped.get(i);
    if (had) return had;
    const all = printedWith(p) as [FigurePart, ...PartInput['mesh'][]], nozzle = setup.nozzles[0]!.diameterMm, ends = plan.machinePreset.layerHeightMm;
    let made: ShapeLayers & { slopes?: Slopes };
    // The slopes are those of the part: the smooth support below it is fitted to this list afterwards (`fitted`), so it must not change it.
    if (along) { const rules = layerRulesOf(p, way), slopes = slopesOf(printedWith(judged(p)) as [FigurePart, ...PartInput['mesh'][]], p.hidden, rules); made = { slopes, ...layersFor(slopes, evenTops[0]!, nozzle, ends, rules) }; }
    else { const { lo, hi } = boundsOf(all); made = { profile: evenProfile(evenTops[0]!, evenTops[1]! - evenTops[0]!, hi[2]! - lo[2]!), tops: evenTops }; }
    if (fine !== null) {
      // Its height is counted from the bottom of the part, the list from the bottom of all that is printed with it.
      const profile = thinAbove(made.profile, fine + boundsOf([p]).lo[2]! - boundsOf(all).lo[2]!, Math.max(ends.min, fineFromDefaults.thin * nozzle));
      made = { ...made, profile, tops: topsOfProfile(profile, evenTops[0]!, Number(profile.split(';').at(-2))) };
    }
    shaped.set(i, made);
    return made;
  };
  /**
   * The smooth support was made before the layers of its object were known: with the usual layer, or with the thickest one as its room where the layers were to change.
   * An object that is this part alone has its list now, so the support is made once more to it, with one whole layer of that list empty between the two.
   * Printed by color the object's list is the finest of its parts' and is not known here either: there the first one stays.
   */
  const exact = new Map<number, CradleSaid>();
  /** Our support, and the brim that only it has, say for which part they are. */
  const helping = footed.map((p, i): FigurePart => { const lid = p.with?.find((w) => w.loose); return lid ? { ...p, with: p.with!.map((w) => (w.loose || (w.brim && w.name === `${lid.name}${BRIM}`) ? { ...w, helps: i } : w)) } : p; });
  const fitted = helping.map((p, i): FigurePart => {
    const k = p.with?.findIndex((w) => w.loose) ?? -1, o = own[i]!;
    if (k < 0 || byColour) return p;
    const usual = layersOfPart(presets, plan, boxes[i]!), list = shapedOf(i), asThought = !list && Math.abs(usual[0]! - o.how.firstMm) < 1e-6 && (usual.length < 2 || Math.abs(usual[1]! - usual[0]! - o.how.layerMm) < 1e-6);
    if (!o.how.vary && asThought) return p;
    const again = cradled(o.base, { layerMm: o.how.layerMm, firstMm: o.how.firstMm, material: o.how.material, density: o.how.density, ...(o.how.brim && { brim: o.how.brim }), tops: list?.tops ?? usual }), lid = again.part.with?.find((w) => w.loose);
    // Another kind, or none: the first one stays, which has more room.
    if (!lid || again.said.lid?.kind !== o.said.lid?.kind) return p;
    exact.set(i, again.said);
    // Brims of ours were drawn to the first one: drawn again to this one, where as many come of it.
    const was = p.with!.filter((w) => w.brim), q = ringed[i]!, now = was.length ? brimApart({ ...q, with: q.with!.map((w) => (w.loose ? { ...w, mesh: lid.mesh } : w)) }, way.own, firstMm).with!.filter((w) => w.brim) : [];
    let next = 0;
    return { ...p, with: p.with!.map((w, j) => (j === k ? { ...w, mesh: lid.mesh } : w.brim && now.length === was.length ? { ...w, mesh: now[next++]!.mesh } : w)) };
  });
  /** One height where all layers have it, else the top of each. */
  const layersOf = (i: number): number | number[] => {
    const follow = shapedOf(i);
    if (follow) return follow.tops;
    const tops = layersOfPart(presets, plan, boxes[i]!), first = tops[0]!;
    return tops.every((z, k) => Math.abs(z - (k + 1) * first) < 1e-6) ? first : tops;
  };
  /** The post for a part that asks for one, with room for the brim of both. Null: none would help. */
  const outer = Number.parseFloat(String(resolvePreset(presets, 'process', plan.process.name).outer_wall_line_width)), lineWide = outer > 0 ? outer : setup.nozzles[0]!.diameterMm;
  const postOf = (p: FigurePart, i: number): ThinPost | null => {
    const cool = usedBy[i]!.flatMap((f) => coolingOf({ catalog, presets, vendorPresets: vendorPresets ?? null, plan }, slots[numberOf(f) - 1]!) ?? []).sort((a, b) => b.seconds - a.seconds)[0], R = splitterDefaults.post;
    return cool ? thinPost({ ...p, ...wholeOf(p) }, layersOf(i), { ...R, roomMm: R.roomMm + brimOf(p), foot: splitterDefaults.purge.foot, coolSeconds: cool.seconds, slowestMmS: cool.slowestMmS, lineMm: lineWide }) : null;
  };
  const posts = fitted.map((p, i) => (p.own?.thin_post === '1' ? postOf(p, i) : null));
  if (needPost && parts.some((p, i) => p.own?.thin_post === '1' && !posts[i])) return fail('A thin post would not help here.');
  const withPosts = fitted.map((p, i) => (posts[i] ? { ...p, post: posts[i] } : p));
  const boxesWith = withPosts.map(boxOfAll);
  // What one AMS holds, and what a roll outside adds, where it may be used: a colour of the parts that may come from there.
  const thick = new Set(used.filter((f) => needsFlexibleTool(model, catalog, filaments[f - 1]!)));
  const holds = slotsOf(model).length, second = outsideNozzle(model) !== null, main = parts.map((p, i) => mainOnlyOf(p, usedBy[i]!)), loads = (list: readonly number[]): boolean => {
    const all = [...new Set(list.flatMap((i) => usedBy[i]!))], kept = new Set(list.flatMap((i) => main[i]!)), below = list.some((i) => touched[i]);
    const outside = second && !mainNozzle && all.some((f) => !kept.has(f));
    return all.filter((f) => !thick.has(f)).length + (below && !thick.has(touch!) ? 1 : 0) - (outside ? 1 : 0) <= holds;
  };
  // Tools cannot be added as an AMS can: there it is only said (`many` of the page).
  if (inTurn && model.tools) {
    const over = parts.findIndex((_, i) => !loads([i]));
    if (over >= 0) {
      const count = usedBy[over]!.filter((f) => !thick.has(f)).length;
      const capacity = holds + Number(second && !mainNozzle && usedBy[over]!.some((f) => !main[over]!.includes(f)));
      return fail(`${parts[over]!.name} needs ${count} colors. The ${model.name} holds ${capacity}. Choose fewer colors.`);
    }
  }
  const room = headRoom(presets, plan.machinePreset.name);
  /**
   * The layers of parts that are one object, and how high it is with the last of them. An object has one set of layers: where one of its parts wants its own (`list`), the others come in
   * with their even ones, and the finest counts. The plates are planned with this, and the order on them is checked with it.
   */
  const layered = (group: readonly number[], highOf: (i: number) => number): { list: string | null; high: number } => {
    const high = Math.max(...group.map(highOf)), own = group.map((i) => { const s = shapedOf(i); return s && endAt(s.profile, highOf(i)); });
    if (!own.some(Boolean)) return { list: null, high: Math.max(high, lastTop(layersOfPart(presets, plan, boxes[group[0]!]!, high), high)) };
    const list = own.length === 1 ? own[0]! : finestOf(own.map((l, k) => { const tops = layersOfPart(presets, plan, boxes[group[k]!]!); return l ?? evenProfile(tops[0]!, tops.length > 1 ? tops[1]! - tops[0]! : tops[0]!, highOf(group[k]!)); }));
    return { list, high: highestTop(topsOfProfile(list, Number(list.split(';')[1]), high), high) };
  };
  /** How the slicer prints part `i` with what it adds by itself, as far as that is not known from our settings: a brim on "automatic", and its own support. */
  const sliceWay = (p: FigurePart, i: number): SliceWay => {
    const o = plan.objects.find((q) => q.id === boxes[i]!.id)!.settings, now = (k: string): string => oneOf(o[k] ?? allOver[k]), speeds = ['outer_wall_speed', 'inner_wall_speed', 'sparse_infill_speed', 'internal_solid_infill_speed', 'top_surface_speed', 'gap_infill_speed'].map((k) => Number.parseFloat(now(k))).filter((v) => v > 0);
    const type = now('support_type'), marks = paintingOf(p), deg = Math.max(smallBrimDefaults.hangDeg, Number(now('support_threshold_angle')) || 0);
    return {
      ...((now('brim_type') || 'auto_brim') === 'auto_brim' && !wide.has(boxes[i]!.id) && { brim: { fastest: speeds.length ? Math.max(...speeds) : sliceReachDefaults.brim.fastest, sticks: sliceReachDefaults.brim.sticks[filaments[p.filament - 1]?.type ?? ''] ?? 1 } }),
      ...(now('enable_support') === '1' && p.support !== false && { support: { tree: /^tree/.test(type), deg, only: /manual/.test(type), asks: (t: number) => { const m = marks?.get(t); return m ? markSays(m) : 0; } } }),
    };
  };
  /** The outer edge of that, from above, as the part lies. */
  const outerEdge = (p: FigurePart, i: number): number[] | undefined => {
    const solids = printedWith(p).map((m, k) => (k && (m as PartInput['mesh']).marks ? { ...m, bare: true } : m)), way = sliceWay(p, i), marks = paintingOf(p), key = JSON.stringify([way, solids.map((m) => 'bare' in m)]);
    const had = outers.get(p.positions) ?? [], known = had.find((e) => e.key === key && e.marks === marks && e.of.length === solids.length && e.of.every((q, k) => q === solids[k]!.positions));
    if (known) return known.is;
    const is = outerOf(solids, way);
    outers.set(p.positions, [{ key, marks, of: solids.map((m) => m.positions), is }, ...had].slice(0, 4));
    return is;
  };
  const flat = (p: FigurePart): number[] => hullOf(printedWith(p).flatMap((m) => { const xy: number[] = []; for (let k = 0; k < m.positions.length; k += 3) xy.push(m.positions[k]!, m.positions[k + 1]!); return hullOf(xy).flat(); })).flat();
  /** How far that goes beyond the part and its brim on each side, once it is turned. */
  const beyondBrim = (p: FigurePart, i: number, spin = 0): Margins => { const m = marginsAt(flat(p), outerEdge(p, i), spin), brim = brimOf(p), out = (v: number): number => Math.max(0, v - brim); return { left: out(m.left), front: out(m.front), right: out(m.right), back: out(m.back) }; };
  /** The plates of the parts of one filament, one colour after another. An object has one height of its layers and one kind of support: what was changed by hand for one part alone keeps that part an object by itself. */
  const colours = (list: readonly FigurePart[]): { plates: ColourPlate[]; clashes?: Clash[]; /** The objects of parts that share a plate layer by layer. */ objects?: string[] } | { plates: null; large: number[] } => {
    const one = list.flatMap((_, i) => (usedBy[i]!.length === 1 ? [i] : [])), everywhere: Values = { ...resolvePreset(presets, 'process', plan.process.name), ...plan.process.settings, ...plan.globalSettings }, first = (v: string | string[] | undefined): string => String([v ?? ''].flat()[0]);
    // What only says again what counts for all is no difference.
    const whole = (o: (typeof plan.objects)[number]): string => JSON.stringify([Object.entries(o.settings).filter(([k, v]) => !SETTLED.has(k) && printSetting(k)?.scope !== 'part' && first(v) !== first(everywhere[k])).sort(([a], [b]) => (a < b ? -1 : 1)), o.ranges]), planned = (i: number): (typeof plan.objects)[number] => plan.objects.find((o) => o.id === boxes[i]!.id)!, brimOn = (i: number): string => first(planned(i).settings.brim_type ?? everywhere.brim_type) || 'auto_brim';
    // An object has one brim. A kind of its own, such as ears placed by hand, keeps its parts apart from those that get another; "where needed", chosen for a part, does beside one that gets a ring.
    const alike = (i: number): string => { const kind = brimOn(i); return `${usedBy[i]![0]!} ${parts[i]!.object ?? ''} ${whole(planned(i))}${RING.test(kind) || kind === 'auto_brim' || kind === 'no_brim' ? '' : ` ${kind}${kind === 'outer_and_inner' ? ` ${Number(first(planned(i).settings.brim_width ?? everywhere.brim_width)) || ownPrintDefaults.usualBrimMm}` : ''}`}`; }, ringed = new Set(one.flatMap((i) => (RING.test(brimOn(i)) ? [alike(i)] : [])));
    const objectOf = (i: number): string => { const of = alike(i); return first(planned(i).settings.brim_type) === 'auto_brim' && ringed.has(of) ? `${of} where needed` : of; };
    // One without a brim, by choice, is another object only beside one for which "where needed" was chosen by hand: there Bambu Studio decides for the whole object. Beside one that gets a ring it stays in it, with the brim by points.
    const left = (i: number): boolean => brimOn(i) === 'auto_brim' && (planned(i).settings.brim_type !== undefined || way.own?.brim_type !== undefined);
    const A = ownPrintDefaults.noAutoBrim, noneAnyhow = (i: number): boolean => { const { min, max } = boxes[i]!, [w, d, h] = [0, 1, 2].map((k) => max[k]! - min[k]!) as [number, number, number]; return Math.hypot(w, d) * Math.min(h, A.tallMm) <= A.curlMm2 && h <= A.highShare * Math.min(w, d); };
    const brimmed = new Set(one.flatMap((i) => (left(i) && !noneAnyhow(i) ? [objectOf(i)] : [])));
    const { area, heightMm } = clearArea(geometry, boxes[0]!.extruders), space = { wideMm: area.x1 - area.x0, deepMm: area.y1 - area.y0, highMm: heightMm }, loaded = (of: readonly number[]): boolean => loads(of.map((k) => one[k]!)), several = new Set(one.map(objectOf)).size > 1, items = one.map((i) => {
      const p = list[i]!, filament = usedBy[i]![0]!;
      const of = objectOf(i);
      return { object: brimOn(i) === 'no_brim' && brimmed.has(of) ? `${of} no brim` : of, filament, outline: flat(p), ...(several && { outer: outerEdge(p, i) ?? [] }), heightMm: boxes[i]!.max[2] - boxes[i]!.min[2], brimMm: brimOf(p) };
    });
    // Of a material that curls up one ring goes round a whole object, so one that would have it in its holes gets it outside too beside another.
    const outer = new Set(items.flatMap((t) => (t.brimMm ? [t.object] : [])));
    items.forEach((t, k) => { const p = list[one[k]!]!; if (!liesFlat(one[k]!) && p.small === 'inside' && p.brimMm && outer.has(t.object)) t.brimMm = p.brimMm; });
    const tall = list.map((p) => { const { lo, hi } = boundsOf(printedWith(p)); return hi[2]! - lo[2]!; }), known = new Map<string, number>();
    const highOf = (of: readonly number[]): number => { const key = [...of].sort((a, b) => a - b).join(); if (!known.has(key)) known.set(key, layered(of.map((k) => one[k]!), (i) => tall[i]!).high); return known.get(key)!; };
    const groups = platemates(one.map((i, k) => ({ filament: items[k]!.filament, heightMm: items[k]!.heightMm, longMm: Math.max(...sizesOf(list[i]!.positions)), from: list[i]!.from })), arrange, arrangeDefaults);
    // What stays is told from the middle of the plate.
    const stays = one.map((i) => { const s = list[i]!.stay; return s?.at ? { ...s, at: { ...s.at, x: s.at.x + geometry.widthMm / 2 - area.x0, y: s.at.y + geometry.depthMm / 2 - area.y0 } } : s; }), lay = (items: ColourPart[]): ReturnType<typeof platesAround> => (stays.some((s) => s?.by) ? platesByHand(items, stays, space, room, loaded, byColourDefaults, groups, highOf) : stays.some(Boolean) ? platesAround(items, stays, space, room, loaded, byColourDefaults, groups, highOf) : withoutClash(platesApart(items, groups, space, room, loaded, byColourDefaults, highOf)));
    const r = lay(items);
    // In one filament nothing is gained by objects that go one after another. Where the room for the print head costs a further plate, all of them go up together, unless an order was chosen.
    const objects = new Set(items.map((t) => t.object)).size > 1 && used.length === 1 && one.length === list.length && r.plates && r.plates.length > 1 && !list.some((p) => p.own?.print_turn) ? items.map((t) => t.object) : null, together = objects && lay(items.map((t) => ({ ...t, object: '' })));
    if (together?.plates && together.plates.length < r.plates!.length) return { plates: together.plates.map((p) => p.map((o) => o.map((m) => ({ ...m, part: one[m.part]! })))), ...(together.clashes.length && { clashes: together.clashes.map((c) => ({ ...c, parts: [one[c.parts[0]]!, one[c.parts[1]]!] as [number, number] })) }), objects: objects! };
    return r.plates ? { plates: r.plates.map((p) => p.map((o) => o.map((m) => ({ ...m, part: one[m.part]! })))), ...(r.clashes.length && { clashes: r.clashes.map((c) => ({ ...c, parts: [one[c.parts[0]]!, one[c.parts[1]]!] as [number, number] })) }) } : { plates: null, large: r.large.map((k) => one[k]!) };
  };
  const tooLarge = (names: readonly string[]): FigureResult => fail(`${names.join(', ')} ${names.length === 1 ? 'does' : 'do'} not fit on the plate of the ${model.name}. Cut ${names.length === 1 ? 'it' : 'them'} smaller first.`);
  const build = (alone: boolean, posted: boolean): FigurePass => {
    const stood = posted ? withPosts : fitted, planned = byColour ? colours(stood) : null;
    if (planned && !planned.plates) return tooLarge(planned.large.map((i) => parts[i]!.name));
    const spins = new Map(planned?.plates?.flat(2).map((m) => [m.part, m.spin]) ?? []), turned = stood.map((p, i) => spun(p, spins.get(i) ?? 0));
    const around = spins.size ? turned.map(boxOfAll) : posted ? boxesWith : boxes, laid = layOut({ parts: turned, boxes: around, ...(arrange === 'figure' && { files: turned.map((p) => p.from ?? '') }), ...(planned?.plates && { coloured: { plates: planned.plates, brimOf: (i) => brimOf(turned[i]!) } }), usedBy, geometry, numberOf, room, rules: { ...splitterDefaults.purge, ...(purgeMm3 && { volumeMm3: purgeMm3 }), ...(shape && { shape }) }, layersOf, rulesOf: (i) => ({ shells: shellsOfPart(presets, plan, boxes[i]!.id, layersOfPart(presets, plan, boxes[i]!), splitterDefaults.purge.shells) }), inTurn: !!inTurn, alone, ...(touching && { towered: touched }), ...(noPiece && { noPiece }), ...(keepAlone && { keepAlone }), ...(away && { away }), ...(inTurn && { beyond: (i: number, piece: PurgePiece | undefined) => { const way = piece && sliceWay(turned[i]!, i).brim; return { part: beyondBrim(stood[i]!, i, spins.get(i)), pieceMm: Math.max(piece ? brimOf(turned[i]!) : 0, ...(way ? piece.parts.filter(isPrinted).map((e) => autoBrim(e.mesh, way.fastest, way.sticks).mm) : [])) }; } }), loads });
    if (!laid.ok) {
      const { names } = laid, one = names.length === 1;
      if (laid.why === 'head') return fail(unknownClearance(model.name));
      if (laid.why === 'plates') return fail(`The parts need more than ${printingDefaults.maxPlates} plates.`);
      if (laid.why !== 'piece') return tooLarge(names);
      return fail(`${names.join(', ')} ${one ? 'does' : 'do'} not fit on the plate of the ${model.name} together with the purge piece. Save it layer by layer, or cut ${one ? 'it' : 'them'} smaller first.`);
    }
    const { plateOf, meshes, extra, turns, order, info } = laid, plates = laid.plates.map((l, k) => (parts.some((_, i) => touched[i] && plateOf.get(boxes[i]!.id) === k) ? [...l, touch!] : l));
    const counts = plates.map(() => 0);
    for (const [i, box] of boxes.entries()) counts[plateOf.get(box.id)!]! += parts[i]!.beside ? 2 : 1;
    const crowded = boxes.flatMap(({ id }, i) => {
      const k = plateOf.get(id)!;
      return plan.globalSettings.enable_prime_tower !== '0' && !turns.has(k) && plates[k]!.length > 1 && counts[k]! > 1 && (shapedOf(i) || parts[i]!.own?.layer_height !== undefined) ? [i] : [];
    });
    // Resolve shared layers before validation can send the parts to separate plates.
    if (crowded.length) return { crowded };
    // As tall as all that is printed in it now: its post or purge piece may end a little above the part.
    const highOf = (id: string): number => { const { lo, hi } = boundsOf([meshes.get(id)!, ...(extra.get(id) ?? []).filter(isPrinted).map((e) => e.mesh)]); return hi[2]! - lo[2]!; };
    const profiles = new Map(boxes.flatMap(({ id }, i) => { const s = shapedOf(i); return s ? [[id, endAt(s.profile, highOf(id))] as const] : []; }));
    // Weak places with care: they go before those with a filling of their own, and both count where they meet.
    const cared = turned.map((p, i): CareSaid | null => {
      const c = careOf(stood[i]!, way.own, spins.get(i) ?? 0, p);
      if (!c) return null;
      const { id } = boxes[i]!, now = (k: string): string | string[] | undefined => plan.objects.find((o) => o.id === id)?.settings[k] ?? plan.globalSettings[k] ?? plan.process.settings[k], number = (k: string, or: number): number => Number.parseFloat(String([now(k) ?? or].flat()[0]));
      const by = [0, 1, 2].map((k) => meshes.get(id)!.positions[k]! - p.positions[k]!), had = number('wall_loops', 2), walls = Math.max(had, Math.min(careDefaults.walls.most, had + careDefaults.walls.more)), { lo, hi } = boundsOf([p]);
      const helper = (what: string, place: Parameters<typeof prismIn>[1], settings: PartInput['settings'], fills?: PartInput['fills']): PartInput[] => { const m = prismIn(p, place); return m ? [{ name: `${parts[i]!.name}, ${what}`, kind: 'modifier_part', filament: 0, settings, mesh: { positions: m.positions.map((v, k) => v + by[k % 3]!), indices: m.indices }, ...(fills && { fills }) }] : []; };
      const slow = c.slimFrom === null ? [] : helper('slower', { lo: [lo[0]!, lo[1]!, lo[2]! + c.slimFrom], hi: [hi[0]!, hi[1]!, hi[2]!] }, slowerSpeeds(now, careDefaults.slower, careDefaults.leastMmS)), over = number('sparse_infill_density', 15);
      const thin = walls === had ? [] : c.thin.flatMap((d) => helper(`${walls} walls`, d, { wall_loops: String(walls) }, { mm3: d.mm3, over, to: Math.max(over, careDefaults.walls.full) }));
      if (slow.length || thin.length) extra.set(id, [...(extra.get(id) ?? []), ...slow, ...thin]);
      return { thin: thin.length, walls, slimFromMm: slow.length ? c.slimFrom : null };
    });
    // Helper shapes with a filling of their own, where a part is weak. They go with their part, also into the object of its colour.
    const dense = turned.map((p, i) => densely(stood[i]!, way.own, spins.get(i) ?? 0, p)), filled = boxes.map(({ id }) => fillingOf(plan, id)), full = filled.map((f) => f.full);
    const over = turned.flatMap((p, i): OverTop[] => { const r = fillRange(stood[i]!.own?.fill_range); if (!r) return []; const { lo, hi } = boundsOf([p]), highMm = hi[2]! - lo[2]!; return r.to > highMm + 0.01 ? [{ part: i, highMm, out: !dense[i]!.some((d) => 'own' in d) }] : []; });
    dense.forEach((list, i) => {
      const { id } = boxes[i]!, p = turned[i]!, by = [0, 1, 2].map((k) => meshes.get(id)!.positions[k]! - p.positions[k]!), made = list.flatMap(({ lo, hi, mm3, percent }): PartInput[] => {
        const m = prismIn(p, { lo, hi });
        return m ? [{ name: `${parts[i]!.name}, filling ${percent} %`, kind: 'modifier_part', filament: 0, settings: { sparse_infill_density: `${percent}%`, ...(percent >= 100 && { sparse_infill_pattern: ownPrintDefaults.solidPatterns[0] }) }, mesh: { positions: m.positions.map((v, k) => v + by[k % 3]!), indices: m.indices }, fills: { mm3, over: full[i]! } }] : [];
      });
      // Round a thread it is always solid, so that comes last and wins.
      if (p.solid?.length) made.push(...solidParts(meshes.get(id)!, movedZones(p.solid, (q) => [q[0] + by[0]!, q[1] + by[1]!, q[2] + by[2]!]), { ...filled[i]!, least: Math.min(100, ...list.map((d) => d.percent)) }));
      if (made.length) extra.set(id, [...(extra.get(id) ?? []), ...made]);
    });
    // Taken away from the part when it is sliced: after its other shapes, as the slicer only takes from what comes before.
    const freed = stood.map((p) => freedEdge(p, way.own));
    freed.forEach((f, i) => {
      if (!f?.without) return;
      const { id } = boxes[i]!, p = turned[i]!, by = [0, 1, 2].map((k) => meshes.get(id)!.positions[k]! - p.positions[k]!), cut = spunPoints(f.without.positions, spins.get(i) ?? 0);
      // A brim of ours is drawn to the foot as it is left, so it comes after: taken away with the edge, it would end short of the foot.
      const had = extra.get(id) ?? [];
      extra.set(id, [...had.filter((e) => !e.brim), { name: `${parts[i]!.name}, room for the first layer`, kind: 'negative_part', filament: 0, settings: {}, mesh: { positions: Float64Array.from(cut, (v, k) => v + by[k % 3]!), indices: f.without.indices } }, ...had.filter((e) => e.brim)]);
    });
    // Printed one after another, the parts go in the order of the project.
    const nameOf = new Map<string, Pick<FigurePart, 'name' | 'filament'>>(boxes.map((b, i) => [b.id, parts[i]!]));
    parts.forEach((p, i) => {
      if (!p.beside) return;
      const { id } = boxes[i]!, to = meshes.get(id)!.positions, by = [0, 1, 2].map((k) => to[k]! - p.positions[k]!), other = supportId(id);
      meshes.set(other, { indices: p.beside.indices, positions: Float64Array.from(p.beside.positions, (v, k) => v + by[k % 3]!) });
      plateOf.set(other, plateOf.get(id)!);
      nameOf.set(other, { name: supportName(i), filament: p.filament });
    });
    const places = layoutOnly && placesOf(turned, around, laid, geometry).map((p, i) => ({ ...p, ...(spins.get(i) && { spin: spins.get(i)! }), ...(spins.has(i) && { mid: ([0, 1] as const).map((k) => (around[i]!.min[k]! + around[i]!.max[k]!) / 2 + p.by[k]!) as [number, number] }) }));
    // All parts of a filament on a plate become one object, each a volume of it with its name.
    const at = new Map(boxes.map((b, i) => [b.id, i])), turnOf = (ids: readonly string[]): number | null => { const all = ids.flatMap((id) => (plateTurn?.(at.get(id)!, plateOf.get(id)!) ?? Number(parts[at.get(id)!]!.own?.print_turn)) || []); return all.length ? Math.min(...all) : null; };
    /** Those of a plate in the order that was chosen, where they are printed one after another. */
    const inOrder = <T,>(list: readonly T[], of: (one: T) => readonly string[], not: ReadonlySet<number>): readonly T[] => (list.some((o) => turnOf(of(o)) !== null) ? plates.flatMap((_, k) => { const here = list.filter((o) => plateOf.get(of(o)[0]!) === k); return laid.turns.has(k) && !not.has(k) ? byTurns(here, (o) => turnOf(of(o))) : here; }) : list);
    // Parts that share a plate layer by layer are still the objects they would be one after another.
    const apiece = planned?.plates ? planned.objects : undefined, groups = (laid.joined ?? []).flatMap((g) => (apiece ? [...new Set(g.map((id) => apiece[at.get(id)!]!))].map((o) => g.filter((id) => apiece[at.get(id)!] === o)) : [g]));
    const layering = new Map(boxes.flatMap(({ id }, i) => (profiles.has(id) ? [[i, profiles.get(id)!] as const] : [])));
    for (const group of groups) {
      const lead = group[0]!;
      if (group.length > 1 && group.some((id) => profiles.has(id))) {
        const list = layered(group.map((id) => at.get(id)!), (i) => highOf(boxes[i]!.id)).list!;
        for (const id of group) layering.set(at.get(id)!, list);
        profiles.set(lead, list);
      }
    }
    // Check the final profile across the whole object, including any support above the part.
    const stand = (g: readonly string[]) => {
      const id = g[0]!, own = g.map((k) => at.get(k)!);
      const { lo, hi } = boundsOf(g.flatMap((k) => [meshes.get(k)!, ...(extra.get(k) ?? []).filter(isPrinted).map((e) => e.mesh)]));
      const brim = Math.max(...own.map((i) => brimOf(turned[i]!)));
            // With what the slicer puts round each of them by itself.
      const reach = own.map((i) => { const p = turned[i]!, to = meshes.get(boxes[i]!.id)!.positions, by = [0, 1].map((k) => to[k]! - p.positions[k]!), m = beyondBrim(stood[i]!, i, spins.get(i)), b = boundsOf(printedWith(p)), ring = brimOf(p); return [b.lo[0]! + by[0]! - ring - m.left, b.lo[1]! + by[1]! - ring - m.front, b.hi[0]! + by[0]! + ring + m.right, b.hi[1]! + by[1]! + ring + m.back]; });
      return { plate: plateOf.get(id)!, parts: own, x0: Math.min(lo[0]! - brim, ...reach.map((r) => r[0]!)), y0: Math.min(lo[1]! - brim, ...reach.map((r) => r[1]!)), x1: Math.max(hi[0]! + brim, ...reach.map((r) => r[2]!)), y1: Math.max(hi[1]! + brim, ...reach.map((r) => r[3]!)), high: layered(own, (i) => highOf(boxes[i]!.id)).high, ...(apiece && { together: true as const }) };
    };
    const placed = new Map(groups.map((g) => [g, stand(g)]));
    const sorted = plates.flatMap((_, k) => lowestFirst(groups.filter((g) => placed.get(g)!.plate === k), (g) => ({ high: placed.get(g)!.high, filament: usedBy[at.get(g[0]!)!]![0]! })));
    const usual = new Set<number>(), inTurns = () => {
      const joined = inOrder(sorted, (g) => g, usual), sequence = inOrder(order, (id) => [id], usual);
      return { joined, sequence, standing: joined.length ? joined.map((g) => placed.get(g)!) : sequence.filter((id) => turns.has(plateOf.get(id)!)).map((id) => stand([id])) };
    };
    let asked = inTurns();
    if (turnsWhereFree) {
      for (const k of plates.keys()) { const here = asked.standing.filter((o) => o.plate === k); if (here.some((o) => turnOf(o.parts.map((i) => boxes[i]!.id)) !== null) && turnClashes(here, room).length) usual.add(k); }
      if (usual.size) asked = inTurns();
    }
    const { joined, sequence, standing } = asked;
    const volumeNames = new Map<string, string>(), mainOf = new Map(parts.map((_, i) => [boxes[i]!.id, main[i]!.map(numberOf)])), changed = new Map<string, Pick<(typeof plan.objects)[number], 'settings' | 'partSettings'>>();
    // A look at the plates shows what is wrong with an order; a file with it is not made.
    if (!layoutOnly) for (const [k] of plates.entries()) {
      const here = standing.filter((o) => o.plate === k), clash = turnClashes(here, room)[0], name = (o: { parts: number[] }): string => parts[o.parts[0]!]!.name;
      if (clash) return fail(`On plate ${k + 1} the printer would hit ${name(here[clash.first]!)} while it prints ${name(here[clash.then]!)}. Change the print order.`);
    }
    const brims = new Map<string, BrimPoint[]>(), settingsOf = (id: string): Values => plan.objects.find((o) => o.id === id)!.settings;
    for (const group of joined) {
      const byHand = group.some((id) => settingsOf(id).brim_type === 'auto_brim' || parts[at.get(id)!]!.own?.brim_width !== undefined);
      const lead = group[0]!, given = usedBy[at.get(lead)!]![0]!, filament = numberOf(given);
      const inheritedWidth = plan.globalSettings.brim_width ?? plan.process.settings.brim_width ?? resolvePreset(presets, 'process', plan.process.name).brim_width ?? ownPrintDefaults.usualBrimMm;
      const all = group.map((id): Joining => { const i = at.get(id)!, { paint: _, ...mesh } = meshes.get(id)!; return { name: parts[i]!.name, filament, mesh, settings: { ...settingsOf(id), ...(wide.has(id) && !byHand && { brim_type: 'no_brim' }) }, extra: (extra.get(id) ?? []).map((e) => (e.filament || !isPrinted(e) ? e : { ...e, filament })) }; }), one = joinedColour(all, (k) => printSetting(k)?.scope === 'part', Number([inheritedWidth].flat()[0]), oneOf(allOver.brim_type), liesFlat(at.get(lead)!));
      if (one.brims) brims.set(lead, [...one.brims].flatMap(([p, { mm, side }]) => brimPoints([p.mesh, ...p.extra.filter(isPrinted).map((e) => e.mesh)], mm, brimByFootDefaults, side)));
      meshes.set(lead, one.mesh);
      if (one.extra.length) extra.set(lead, one.extra);
      changed.set(lead, { settings: one.settings, ...(Object.keys(one.partSettings).length && { partSettings: one.partSettings }) });
      volumeNames.set(lead, parts[at.get(lead)!]!.name);
      nameOf.set(lead, { name: group.length > 1 ? `All ${slots[filament - 1]!.colourName}` : parts[at.get(lead)!]!.name, filament: given });
      mainOf.set(lead, [...new Set(group.flatMap((id) => mainOf.get(id)!))]);
      for (const id of group.slice(1)) for (const m of [meshes, extra, profiles, plateOf]) m.delete(id);
    }
    // Bambu Studio leaves its tower out of a plate "by object" only from the second object on: where a part is alone with its piece, the file switches the tower off, unless another plate needs it.
    const held = plates.map((_, k) => turns.has(k) && laid.blocks.some((b) => b.plate === k)), towerOff = plates.some((_, k) => held[k] && boxes.filter(({ id }) => plateOf.get(id) === k).length === 1) && plates.every((l, k) => l.length < 2 || held[k]);
    const inObject = new Set(joined.flat()), objects = plan.objects.flatMap((o) => (changed.has(o.id) ? [{ ...o, ...changed.get(o.id) }] : inObject.has(o.id) ? [] : [wide.has(o.id) ? { ...o, settings: { ...o.settings, brim_type: 'no_brim' } } : o])), objectPlan = { ...plan, objects, ...(towerOff && { globalSettings: { ...plan.globalSettings, enable_prime_tower: '0' } }) };
    // How thick the closed top of our support is, is said at the support, not left to what the slicer takes from the profile. As long as `topMm` is null that is the same.
    const everywhere: Values = { ...objectPlan.process.settings, ...objectPlan.globalSettings }, objectSettings = new Map(objects.map((o) => [o.id, o.settings as Values]));
    for (const [id, list] of extra) {
      const top = belowDefaults.lid.topMm ?? objectSettings.get(id)?.top_shell_thickness ?? everywhere.top_shell_thickness;
      if (top !== undefined && list.some((e) => e.loose)) extra.set(id, list.map((e) => (e.loose ? { ...e, settings: { ...e.settings, top_shell_thickness: String([top].flat()[0]) } } : e)));
    }
    const ids = joined.length ? [...joined.map((g) => g[0]!), ...boxes.flatMap(({ id }) => (inObject.has(id) ? [] : [id]))] : inTurn ? [...sequence] : boxes.flatMap(({ id }) => (nameOf.has(supportId(id)) ? [id, supportId(id)] : [id])), result = buildBambuProject({
      project: {
        name: title, rootIds: ids, nodes: Object.fromEntries(ids.map((id) => [id, { name: nameOf.get(id)!.name, filamentId: slots[numberOf(nameOf.get(id)!.filament) - 1]?.id ?? slots[0]!.id }])),
        printing: { ...defaultPrintingSettings(), printer: setup, filaments: slots, plates: platesNamed(plates.map((l) => l.map(numberOf)), slots) },
      },
      catalog, presets, vendorPresets: vendorPresets ?? null, plan: objectPlan, geometry, plateOf, ...(volumeNames.size && { volumeNames }), ...(brims.size && { brims }), meshes, ...(profiles.size && { profiles }), ...(turns.size && { inTurn: turns }), ...(extra.size && { extra }), ...(layoutOnly && { layoutOnly }), ...(estimate && { estimate }), ...(note && { note }), chooseOutside: true, ...(mainNozzle ? { mainNozzleOnly: true } : { mainOnly: mainOf }),
    });
    if (!result.ok) return result;
    const holds = fitted.map(judged).map((p) => holdOf(printedWith({ ...p, ...(!p.with && { foot: undefined }) }), hasOf(p), holdDefaults, p.support !== false && !p.with)), risks = places ? fitted.map((p, i) => { const risk = riskNow(p, hasOf(p)); return risk && (p.own?.fin_hold ?? '0') === '0' && finned({ ...p, own: { ...p.own, fin_hold: 'auto' } }, own[i]!.how).onFins ? { ...risk, finsHelp: true as const } : risk; }) : null;
    // On a plate that is printed one after another, only the parts of one object go up together.
    const passes = passesOf(boxes.map(({ id }, i) => ({ group: `${plateOf.get(id)} ${turns.has(plateOf.get(id)!) ? joined.findIndex((g) => g.includes(id)) + 1 || id : ''}`, heightMm: holds[i]!.heightMm, layers: layersOf(i) })));
    // Each cause by its part, as they were given.
    const partOf = (object: number): number => at.get((ids[object] ?? '').replace(/-support$/, '')) ?? -1;
    if (laid.towerFallback) result.issues.push(towerNotice());
    const between = parts.map((_, i) => isBetween(plan.objects.find((o) => o.id === `part-${i + 1}`)?.settings));
    return { ...result, thin, ...(between.includes(true) && { between }), ...(result.estimate && { estimate: result.estimate.map((e) => ({ ...e, causes: e.causes.map((c) => ({ ...c, object: partOf(c.object) })) })) }), given: used, ...(planned?.clashes && { clashes: planned.clashes }), ...(usual.size && { usualOrder: [...usual] }), ...(over.length && { over }), ...(cared.some(Boolean) && { cares: cared }), ...(freed.some(Boolean) && { fits: freed.map((f) => f && { mm: f.mm, leftMm: f.leftMm }) }), ...(touch && { touch: touching ? numberOf(touch) : null }), plates: plates.map((l) => l.map(numberOf)), turns: info, pieces: laid.pieces, holds, ...(fitted.some((p) => p.ownBrimMm) && { ownBrims: fitted.map((p) => !!p.ownBrimMm) }), ...((measured || risks) && { stands: holds.map((h, i) => (!measured && h.need === 'ok' && !risks?.[i] ? null : { ...airNow(fitted[i]!), hangs: hangsNow(fitted[i]!, lineWide, layersOf(i), setup.nozzles[0]!.diameterMm), lever: h.lever, passes: passes[i]! })) }), ...(laid.parted && { parted: true as const }), ...(places && { places, ...(turned.some((p) => p.tines) && { tines: turned.map((p) => p.tines ?? null) }), risks: risks!, blocks: laid.blocks, posts: laid.posts, feet: laid.feet, cradles: own.map((o, i) => { const said = exact.get(i) ?? o.said, adds = result.added?.get(i); return adds && said.lid ? { ...said, lid: costing(said.lid, adds) } : said; }).map((said, i) => (said.lid && fitted[i]!.lidBrim ? { ...said, lid: { ...said.lid, brim: fitted[i]!.lidBrim! } } : said)).map((said, i) => (given[i]!.noSlicer ? { ...said, alone: true as const } : said)), tiny: given.map(tinyOf), ...((asAll.includes(true) || parts.some((p) => ownHeights(p, way.own))) && { even: parts.flatMap((p, i) => ((ownHeights(p, way.own) && !shapedOf(i)) || asAll[i] ? [i] : [])) }), ...(dense.some((d, i) => d.length || fillLevel(way.own, parts[i]!.own)) && { dense: dense.map((d) => d.map(({ mm3: _, ...at }) => at)), full }), ...(layering.size && { layering: parts.map((_, i) => layering.get(i) ?? null), slopes: parts.map((_, i) => shaped.get(i)?.slopes ?? null) }), ...(standing.length && { objects: standing, room }), ...(turns.size && { headMm: room.aroundMm }) }) };
  };
  const r = build(alone, posted);
  if ('crowded' in r || 'next' in r || r.ok) return r;
  // A plate with several colours also needs room for a prime tower: then each has a plate, and lies in its corner where the middle leaves none.
  if (!alone && !inTurn && !apart && (touching || usedBy.some((u) => u.length > 1))) return { next: 'apart' };
  // A post without room does not keep its part from being printed.
  if (!posted || !posts.some(Boolean)) return r;
  return needPost ? fail('There is no room for a thin post here.') : { next: 'bare' };
}

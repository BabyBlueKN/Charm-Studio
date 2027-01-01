/**
 * Bambu Studio project export, off the UI thread: loads Bambu's preset files (3.7 MB, 230 kB compressed) on first
 * use, resolves the printer, process and filament presets, and writes the zipped 3MF.
 */
import * as Comlink from 'comlink';
import { printerById, resolvePreset, type BambuCatalog, type PlateGeometry, type PresetData, type ResolvedPreset, type VendorPresetData } from '@charm-studio/catalog';
import type { Vec3 } from '@charm-studio/core';
import { solidZones, type Project } from '@charm-studio/document';
import { LIST_KEYS, withoutKeys, type OwnKey, type OwnValues, type PrintPlan } from '@charm-studio/printopt';
import type { Clash } from '@charm-studio/bambu3mf';
import { slotsOf } from '@charm-studio/bambu3mf/load';
import { MODEL_LIMITS } from '@charm-studio/io';
import { hiddenColourDefaults, holdDefaults, sheetDefaults, splitPaintDefaults, supportPaintDefaults } from '@charm-studio/defaults';
import { holdOf } from '@charm-studio/bambu3mf/hold';
import { filamentsIn, movedZones, stopsPrint, turnedPoints, type Turn, spunPoints, buildFigureProject, buildHandlesProject, buildOrderedProject, geometryPackage, shapesFile, plateHandlesOf, buildBambuProject, buildFineStampProject, type BambuExportResult, type FigureInput, type FigureResult, type Hold, type Ordered, type PartMesh, type PrintOrder, withHiddenColours } from '@charm-studio/bambu3mf';
import { fileMeshes } from './fileMeshes';
import { fewestChanges, type FewerWay } from './colorWay';
import { paintMeshes } from './paintMeshes';
import { withFigures, type SetAsk, type WaitingFigure } from './figureSet';
import { roundTop } from './roundTop';
import { canTurn, howOf, partsOfShapes, ringsIn, sizeOf, turnedAway, turnedTo, withPlaces, type PartHow, type SheetPart, type SheetPartSaid } from './sheetParts';
import { saferWay, type Shape } from './saferWay';
import { Painting, type PaintCosts, type PaintOpened, type PaintStep } from './painting';
import { asPainted, bareOf, greenSeen, shapeIdOf, type OnBare, type PartMarks } from './partMarks';
import { asksSupport, hangs, type Marks, type PaintedShape } from './supportPaint';
import { turnKey, costOf, hasFile, layRuns, type FileOf, type Kept, type RunPlan, type Runs, type RunsAsk, type SheetStay } from './sheetRuns';
import { readShapes } from '../state/readShapes';
import { cutsIn, withCuts } from './cutOuts';
import { engine } from './engine';
import { madeOn, notFromFile } from './fileHow';
import { defaultRecipe, sizeSource } from '../split/recipe';
import { figuresOf, shownPart, type FigureLook, type FigureShare, type MoreFilament, type PrintCost } from './shownPart';

let presets: Promise<PresetData> | null = null;
const loadPresets = () => (presets ??= import('@charm-studio/catalog/presets').then((m) => m.bambuPresets));
let vendorPresets: Promise<VendorPresetData> | null = null;
const loadVendorPresets = () => (vendorPresets ??= import('@charm-studio/catalog/vendor-presets').then((m) => m.vendorPresets));

/** `acrossKjM2`: how hard a blow it takes across the layers. */
export interface FilamentFacts { acrossKjM2: number | null }
export interface ExportJob {
  project: Project;
  catalog: BambuCatalog;
  plan: PrintPlan;
  geometry: PlateGeometry;
  plateOf: [string, number][];
  meshes: [string, PartMesh][];
  /** Parts with several filaments are not printed all together: the parts are laid on plates anew. */
  order?: PrintOrder;
  /** Only where the parts would lie: no file is written. */
  layoutOnly?: boolean;
  /** Also about how long it takes and what it weighs. */
  estimate?: boolean;
}
export type BuildResult = BambuExportResult & Partial<Ordered>;

type LookPart = FigureInput['parts'][number] & { hidden?: Uint8Array };
/** `painted`: the support that was painted on it, which `asPainted` puts into the part. */
type GivenPart = LookPart & OnBare;
/** The painted parts of the figure in view, for working out what other ways to print them would take. */
let held: { key: string; parts: readonly LookPart[]; /** As they came, without what is painted put into them. */ given: readonly GivenPart[] } | null = null;
/** Figures that are printed together with the next one, each part in one filament. */
let waiting: WaitingFigure<LookPart>[] = [];
/** The list of parts from several files, each by its id. */
const sheet = new Map<string, SheetPart>();
/** How parts lay before "Position for me" was pressed first, and as they lie since. */
const laidFrom = new Map<string, { was: SheetPart; now: SheetPart }>();
/** One print of a part of the list. `stay`: where somebody put it. */
export interface SheetItem { id: string; /** Its number, when there are several of it. */ copy: number; stay?: SheetStay }
/** `filamentOf`: the filament of each colour, from 1. */
export type SheetJob = Omit<FigureInput, 'presets' | 'vendorPresets' | 'parts' | 'arrange'> & { items: readonly SheetItem[]; filamentOf: Readonly<Record<string, number>>; /** No support from the slicer. */ bare?: boolean; /** How single parts print, by their ids. */ hows?: Readonly<Record<string, PartHow>> } & Pick<RunsAsk, 'arrange' | 'other' | 'fine' | 'sent'>;
/** One file: which items are in it, for which printer and nozzle, and how they lie. */
export interface SheetRun { printerId: string; nozzleMm?: number; /** Not for the printer and nozzle that are chosen for the page. */ elsewhere?: true; file: FileOf; items: number[]; look: FigureLook; cost: PrintCost; /** What each of its plates takes. */ each?: { seconds: number; grams: number }[]; clashes: Clash[] }
export interface SheetLook { runs: SheetRun[]; cost: PrintCost; /** The way they are arranged; for "Fastest", the one it took. */ way: Runs['way'] }
const whereOf = (r: RunPlan, job: Pick<SheetJob, 'printerId' | 'nozzleMm'>): Pick<SheetRun, 'printerId' | 'nozzleMm' | 'elsewhere' | 'file' | 'items'> => { const { printerId, nozzleMm } = r.at ?? job; return { printerId, file: r.file, items: r.items, ...(nozzleMm && { nozzleMm }), ...(r.at && { elsewhere: true as const }) }; };
/** Worked out for all plates of a file. */
export interface WasCost { seconds: number; grams: number; plates: number }
/** As its maker set it, and the same with each further change. */
export interface AsWas { was: WasCost; printer?: WasCost; size?: WasCost }
/** What a file gave. `heightMm`: how high all of it stands; `guess`: the file does not say how large it is. */
export interface SheetAdded { parts: SheetPartSaid[]; heightMm: number; guess: boolean; /** It has settings or pictures that are not taken over. */ ignored: boolean; /** It was saved by a slicer: what its maker set beside how each part prints, and the list has no place for; empty: nothing. */ notTaken?: string; /** The printer a slicer's file was made for, as it calls it. */ madeOn?: { printer: string; nozzleMm: number }; /** What of its shapes is missing, in whole sentences. */ leftOut?: string[]; /** It had solid plastic round threads, which does not come along from such a file. */ ringsLost?: true }
const usedHexes = (p: SheetPart): string[] => {
  const used = new Set(filamentsIn(p.part));
  return p.hexes.filter((_, i) => used.has(i + 1));
};
const topOf = (p: SheetPart): { roundTop?: number } => { const at = roundTop(p.part); return at === null ? {} : { roundTop: at }; };
const saidOf = (id: string, p: SheetPart): SheetPartSaid => ({ id, name: p.name, ...topOf(p), hexes: usedHexes(p), painted: !!p.part.paint, ...(p.plate && { plate: p.plate }), ...(p.many && { many: true as const }), sizeMm: sizeOf(p.part.positions), flat: p.stood ? p.flat : null, ...(p.part.hidden && { hides: true as const }), ...(p.was && { away: true as const }), ...(p.file && { file: p.file }), ...(p.support && { support: { here: asksSupport(p.support.marks), turned: !!p.support.turned, times: ++painted } }) });
function ontoSheet(id: string, name: string, parts: readonly SheetPart[]): SheetPartSaid[] {
  if (!parts.length) throw new Error(`There is no part to print in ${name}.`);
  if (parts.length > sheetDefaults.mostParts) throw new Error(`${name} has ${parts.length} parts. A list holds up to ${sheetDefaults.mostParts}.`);
  parts.forEach((p, i) => sheet.set(`${id} ${i}`, p)); known.clear();
  return parts.map((p, i) => saidOf(`${id} ${i}`, p));
}
let painted = 0;
/** The part whose support is being painted. */
let painting: { id: string; on: Painting; /** Of a split figure; else one of the list. */ part?: GivenPart } | null = null;
function sheetParts({ items, filamentOf, bare, hows }: Pick<SheetJob, 'items' | 'filamentOf' | 'bare' | 'hows'>, marksOf = (id: string): Marks | undefined => sheet.get(id)?.support?.marks): LookPart[] {
  return items.map(({ id, copy, stay }) => {
    const p = sheet.get(id);
    if (!p) throw new Error('A part of the list is not there any more. Add its file again.');
    const to = p.hexes.map((h) => filamentOf[h] ?? 1), [one] = inOther([howOf(p.part, hows?.[id], marksOf(id), !!bare)], to);
    // Colours that share a filament are one.
    const { paint, ...rest } = one!, painted = paint && new Set(Array.from(paint)).size > 1;
    return { ...rest, ...(one!.with && { with: one!.with.map((w) => ({ ...w, filament: to[w.filament - 1] ?? w.filament })) }), ...(painted && { paint }), name: copy > 1 ? `${p.name} ${copy}` : p.name, ...(paint && !painted && { filament: paint[0]! }), ...(stay && !painted && { stay }), from: id.split(' ')[0]! };
  });
}
/** What was worked out for the list as it is: a few of its states, since one goes back and forth. */
const known = new Map<string, Kept>();
async function sheetRuns({ items: given, filamentOf, bare, hows, arrange, other, fine, sent, ...job }: SheetJob, want: 'cost' | 'look' | 'file'): Promise<Runs & { parts: LookPart[] }> {
  const items = given.map(({ stay, ...i }): SheetItem => (stay && hasFile(stay.file ?? 0, { ...(other && { other }), ...(fine && { fine }) }) ? { ...i, stay } : i));
  // The parts after the wait: a height that is changed meanwhile must not be kept under what comes after it.
  const profiles = await profilesFor(job.catalog), parts = sheetParts({ items, filamentOf, ...(bare && { bare }), ...(hows && { hows }) }), { catalog: _, ...same } = job, key = JSON.stringify([items, filamentOf, bare, hows, other, fine, sent, same]);
  const before = known.get(key) ?? (new Map() as Kept), ask: RunsAsk = { arrange, ...(other && { other, slots: [job.printerId, other.printerId].map((id) => slotsOf(printerById(job.catalog, id)).length) as [number, number] }), ...(fine && { fine }), ...(sent && { sent }), kept: Object.fromEntries(items.flatMap((i, k) => (parts[k]!.stay ? [[k, i.stay!.file ?? 0]] : []))) };
  known.delete(key);
  known.set(key, before);
  for (const k of known.keys()) if (known.size > 8) known.delete(k);
  const build = (r: RunPlan, brief = true): FigureResult => buildFigureProject({ ...job, ...r.at, ...profiles, parts: r.items.map((i) => parts[i]!),
    plateTurn: (i, plate) => Number(hows?.[turnKey(items[r.items[i]!]!, r.file, plate)]?.own?.print_turn) || undefined,
    arrange: r.arrange, estimate: true, ...(brief && { layoutOnly: true, measured: true }) });
  if (want === 'cost') return { runs: [], ...costOf(parts, ask, job.printerId, build, before), parts };
  // For a file each of them is made once, with all that goes into it: laying them out first took as long again.
  return { ...layRuns(parts, ask, job.printerId, build, before, want === 'file' ? (r) => build(r, false) : undefined), parts };
}
/** Turned the way `turnedPoints` does it, with the solid places round its threads. */
function turnedPart(p: LookPart, turn: Turn): Pick<LookPart, 'positions' | 'solid'> {
  const positions = turnedPoints(p.positions, turn), n = p.positions.length;
  if (!p.solid) return { positions };
  // It is set down after the turn: how far is seen on any of its points.
  const at = (q: Vec3): Vec3 => turn.map((r) => q[0] * r[0] + q[1] * r[1] + q[2] * r[2]) as Vec3, down = n ? positions[2]! - at([p.positions[0]!, p.positions[1]!, p.positions[2]!])[2] : 0;
  return { positions, solid: movedZones(p.solid, (q) => { const [x, y, z] = at(q); return [x, y, z + down]; }) };
}
/** Each part in the one filament it has most of. */
const inOne = (parts: readonly LookPart[]): LookPart[] => parts.map(({ paint: _, ...p }) => p);

/** With other filaments in the place of theirs: `as[f - 1]` for `f`. What a part has painted in its own filament stays part of it. */
const inOther = (parts: readonly LookPart[], as: readonly number[]): LookPart[] => { const to = (f: number): number => (f ? as[f - 1] ?? f : 0); return parts.map((p) => ({ ...p, filament: to(p.filament), ...(p.paint && { paint: Uint8Array.from(p.paint, to) }) })); };

/** One way to print the parts that are held. All that is asked of them goes through `listOf`, so that the picture, the figures and the shares are of the same job as the file. `spots`: where the purge pieces were put (`OrderPart.pieceAt`). */
type Way = Omit<FigureInput, 'presets' | 'vendorPresets' | 'parts' | 'needPost'> & { key: string; plain: boolean; spots?: readonly (FigureInput['parts'][number]['pieceAt'])[]; /** Where parts stay (`FigurePart.stay`). */ stays?: readonly (FigureInput['parts'][number]['stay'])[]; /** Of the parts that are held, those that are not printed. */ skip?: readonly number[]; /** Printed together with parts of other figures. */ set?: SetAsk };
const kept = <T,>(list: readonly T[], skip: readonly number[] | undefined): T[] => list.filter((_, i) => !skip?.includes(i));
const moreOf = (more: readonly FigureInput['filaments'][number][]): { more?: MoreFilament[] } => (more.length ? { more: more.map((f) => ({ name: f.name, colour: f.colourName, hex: f.hex })) } : {});
const partsOf = (key: string): readonly LookPart[] | null => (held?.key === key ? held.parts : null);
const listOf = (parts: readonly LookPart[], { plain, spots, stays }: Pick<Way, 'plain' | 'spots' | 'stays'>): LookPart[] => (plain ? inOne(parts) : [...parts]).map((p, i) => (spots?.[i] || stays?.[i] ? { ...p, ...(spots?.[i] && { pieceAt: spots[i] }), ...(stays?.[i] && { stay: stays[i] }) } : p));
const profilesFor = async (catalog: BambuCatalog): Promise<Pick<FigureInput, 'presets' | 'vendorPresets'>> => ({ presets: await loadPresets(), vendorPresets: catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined)) ? await loadVendorPresets() : null });
type Laid = Pick<FigureInput, 'filaments'> & { parts: readonly LookPart[] };
/** With its support that is an object by itself, which is seen with its part. */
function withBeside(p: LookPart): LookPart {
  if (!p.beside) return p;
  const n = p.positions.length / 3, t = p.indices.length / 3, more = p.beside.indices.length / 3, marks = (of: ArrayLike<number> | undefined, rest: number): Uint8Array => { const m = new Uint8Array(t + more).fill(rest, t); if (of) m.set(of); return m; };
  return { ...p, positions: Float32Array.from([...Array.from(p.positions), ...Array.from(p.beside.positions)]), indices: Uint32Array.from([...Array.from(p.indices), ...Array.from(p.beside.indices, (i) => i + n)]), ...(p.paint && { paint: marks(p.paint, 0) }), ...(p.hidden && { hidden: marks(p.hidden, 1) }) };
}
function lookOf(job: Laid, r: FigureResult): FigureLook {
  if (!r.ok) return { ok: false, issues: r.issues };
  const hexes = job.filaments.map((f) => f.hex), parts = job.parts.map((p) => withBeside(withHiddenColours(p, hexes, hiddenColourDefaults))).map((p, i) => ({ ...p, positions: r.places![i]!.spin ? Float32Array.from(spunPoints(p.positions, r.places![i]!.spin!)) : p.positions })).map((p, i) => ({ name: p.name, ...r.places![i]!, ...shownPart(p, hexes), ...(p.hidden && { hidden: p.hidden }) }));
  return { ok: true, issues: r.issues, plates: r.plates, parts, blocks: r.blocks ?? [], posts: r.posts ?? [], feet: r.feet ?? [], holds: r.holds ?? [], ...(r.ownBrims && { ownBrims: r.ownBrims }), risks: r.risks ?? [], stands: r.stands ?? [], cradles: r.cradles ?? [], tiny: r.tiny ?? [], given: r.given, ...(r.outside && { outside: r.outside }), ...(r.parted && { parted: true as const }), ...(r.headMm && { headMm: r.headMm }), ...(r.layering && { layering: r.layering, slopes: r.slopes! }), ...(r.objects && { objects: r.objects, room: r.room! }), ...(r.even && { even: r.even }), ...(r.dense && { dense: r.dense, full: r.full! }), ...(r.over && { over: r.over }), ...(r.fits && { fits: r.fits }), ...(r.cares && { cares: r.cares }), ...(r.tines && { tines: r.tines }), ...(r.clashes && { clashes: r.clashes }), ...(r.usualOrder && { usualOrder: r.usualOrder }) };
}
const buffersOf = (look: FigureLook): ArrayBuffer[] => (look.ok ? look.parts.flatMap(({ shape: s }) => [s.positions, s.normals, s.indices, ...(s.colours ? [s.colours] : [])].map((a) => a.buffer as ArrayBuffer)) : []);
async function lookAt({ catalog, set, ...given }: Omit<Way, 'key' | 'plain' | 'spots' | 'stays' | 'skip'> & { parts: LookPart[] }): Promise<FigureLook> {
  const { more, ...all } = withFigures(given.filaments, given.parts, waiting, set), job = { ...given, ...all };
  const look = lookOf(job, buildFigureProject({ ...job, catalog, layoutOnly: true, measured: true, ...(await profilesFor(catalog)) }));
  return Comlink.transfer(look.ok ? { ...look, ...moreOf(more) } : look, buffersOf(look));
}

const api = {
  /** The shapes as a ZIP, with the handles in a file of their own that has print settings. */
  async geometry(project: Project, catalog: BambuCatalog | null, meshes: [string, PartMesh][]) {
    const ids = catalog ? plateHandlesOf(project) : [];
    const r = catalog && ids.length ? buildHandlesProject({ project, catalog, presets: await loadPresets(), meshes: new Map(meshes) }) : null;
    const bytes = geometryPackage(project, meshes, r?.ok ? { ids, bytes: r.bytes } : undefined);
    return Comlink.transfer(bytes, [bytes.buffer as ArrayBuffer]);
  },
  /** Stamps for an X2D with two nozzle sizes (packages/bambu3mf/src/fineStamps.ts). */
  async fineStamps(project: Project, catalog: BambuCatalog, meshes: [string, PartMesh][]): Promise<BambuExportResult> {
    const result = buildFineStampProject({ project, catalog, presets: await loadPresets(), meshes: new Map(meshes) });
    return result.ok ? Comlink.transfer(result, [result.bytes.buffer as ArrayBuffer]) : result;
  },
  /** One side of a design whose stamps and cutters are apart: its shapes, and its handles in a file of their own with print settings. */
  async side(project: Project, catalog: BambuCatalog | null, meshes: [string, PartMesh][]): Promise<{ shapes: Uint8Array | null; handles: Uint8Array | null }> {
    const here = new Set(meshes.map(([id]) => id));
    const ids = catalog ? plateHandlesOf(project).filter((id) => here.has(id)) : [];
    const r = catalog && ids.length ? buildHandlesProject({ project, catalog, presets: await loadPresets(), meshes: new Map(meshes) }) : null;
    const rest = r?.ok ? meshes.filter(([id]) => !ids.includes(id)) : meshes;
    const out = { shapes: rest.length ? shapesFile(project, rest) : null, handles: r?.ok ? r.bytes : null };
    return Comlink.transfer(out, [out.shapes, out.handles].flatMap((b) => (b ? [b.buffer as ArrayBuffer] : [])));
  },
  /** A design of handles only: one Bambu Studio project. */
  async handles(project: Project, catalog: BambuCatalog, meshes: [string, PartMesh][], plateOf: [string, number][]): Promise<BambuExportResult> {
    const r = buildHandlesProject({ project, catalog, presets: await loadPresets(), meshes: new Map(meshes), plateOf: new Map(plateOf) });
    return r.ok ? Comlink.transfer(r, [r.bytes.buffer as ArrayBuffer]) : r;
  },
  /** All values of a profile of Bambu Studio, with those it takes from the ones it is made from. */
  async profile(name: string): Promise<ResolvedPreset> {
    return resolvePreset(await loadPresets(), 'process', name);
  },
  /** The parts of a figure as a Bambu Studio project with a filament for every colour. */
  async figure({ set, ...given }: Omit<FigureInput, 'presets' | 'vendorPresets' | 'parts'> & { parts: readonly (FigureInput['parts'][number] & OnBare)[]; set?: SetAsk }): Promise<FigureResult> {
    const { filaments, parts } = withFigures(given.filaments, given.parts.map(asPainted), waiting, set), job = { ...given, filaments, parts };
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined));
    const r = buildFigureProject({ ...job, estimate: true, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null });
    if (r.ok && r.clashes?.some(stopsPrint)) return { ok: false, issues: [{ severity: 'error', message: 'Two parts are in each other’s way on their plate. Move one of them on the Print page first.' }] };
    return r.ok ? Comlink.transfer(r, [r.bytes.buffer as ArrayBuffer]) : r;
  },
  /**
   * How the parts of a figure lie on their plates, ready to draw in their filaments: from the code that writes the file, without writing it.
   * The parts come painted and stay here under `key`, for another look without them (null when they are gone) and for `figureCost`.
   * `plain`: each is printed in one filament. `spots`: where the purge pieces were put (`OrderPart.pieceAt`).
   */
  async figureLook({ key, plain, spots, stays, skip, ...given }: Way & { parts?: readonly GivenPart[] }): Promise<FigureLook | null> {
    if (given.parts) held = { key, parts: given.parts.map(asPainted), given: given.parts };
    const list = partsOf(key);
    return list && lookAt({ ...given, parts: kept(listOf(list, { plain, spots, stays }), skip) });
  },
  /** About what the figure of the last look takes when it is printed like this. Null: another one is in view by now. `post`: with a thin post beside this part, in the order they were given. `as`: another filament in the place of each, from 1. `turned`: some of the parts lying another way. `without`: as if none of these had been changed. `layers`: with layers that follow the shape, at this place of the slider, for this part or for all. */
  async figureCost({ key, plain, spots, stays, skip, set, post, as, turned, without, layers, ...asked }: Way & { layers?: { part: number | null; fine: number }; post?: number; as?: readonly number[]; turned?: readonly { part: number; turn: Turn }[]; without?: readonly OwnKey[] }): Promise<PrintCost | null> {
    const known = partsOf(key), bare = (own: OwnValues | undefined): { own?: OwnValues } => (own && without ? { own: withoutKeys(own, without) } : own ? { own } : {});
    if (!known) return null;
    const follows = (own: OwnValues | undefined): { own: OwnValues } => ({ own: { ...own, follow_layers: '1', follow_fine: String(layers!.fine) } });
    const given = { ...asked, ...(layers?.part === null ? follows(asked.own) : bare(asked.own)) }, all = without ? known.map((p) => ({ ...p, ...bare(p.own) })) : layers ? known.map((p, i) => (i === layers.part ? { ...p, ...follows(p.own) } : p)) : known;
    const lying = turned ? all.map((p, i) => { const t = turned.find((w) => w.part === i); return t ? { ...p, ...turnedPart(p, t.turn) } : p; }) : all;
    const list = listOf(as ? inOther(lying, as) : lying, { plain, spots, stays }), one = kept(post === undefined ? list : list.map((p, i) => (i === post ? { ...p, own: { ...p.own, thin_post: '1' } } : p)), skip), { filaments, parts } = withFigures(given.filaments, one, waiting, set), job = { ...given, filaments };
    const r = buildFigureProject({ ...job, parts, ...(post !== undefined && { needPost: true }), layoutOnly: true, estimate: true, ...(await profilesFor(job.catalog)) }), cost = figuresOf(r), places = kept(all.map((_, i) => i), skip);
    return 'problem' in cost ? cost : { ...cost, ...(cost.waste && { waste: { ...cost.waste, parts: cost.waste.parts.map((p) => ({ ...p, part: places[p.part] ?? -1 })) } }), ...(r.ok && r.even && { even: r.even.length }) };
  },
  /** For each of these parts the way up with the fewest changes of filament, where that is worth a `figureCost`. Null: another figure is in view by now. */
  figureFewer(key: string, layerMm: number, which: readonly number[]): (FewerWay | null)[] | null {
    const all = partsOf(key);
    return all && which.map((i) => (all[i] ? fewestChanges(all[i], layerMm) : null));
  },
  /** As `figureCost`, but only for some of the parts: on one of two printers. Also what is loaded for each plate, and with `look` how they lie on them. */
  async figureShare({ key, plain, spots, stays, skip, set, only: asked, look, ...given }: Way & { only: readonly number[]; look?: boolean }): Promise<FigureShare | null> {
    const all = partsOf(key);
    if (!all) return null;
    // An order was chosen for the plates of one printer: over two, it counts where the printer has room for it.
    const list = listOf(all, { plain, spots, stays }), only = asked.filter((i) => !skip?.includes(i)), { filaments, parts, more } = withFigures(given.filaments, only.map((i) => list[i]!), waiting, set), job = { ...given, filaments, turnsWhereFree: true }, r = buildFigureProject({ ...job, parts, layoutOnly: true, estimate: true, ...(look && { measured: true }), ...(await profilesFor(job.catalog)) }), shown = look ? lookOf({ ...job, parts }, r) : null;
    const share: FigureShare = { cost: figuresOf(r), plates: r.ok ? r.plates.map((filaments, k) => ({ filaments, outside: r.outside?.[k] ?? null })) : [], given: r.ok ? r.given : [], outside: r.ok && !!r.outside, only: [...only], ...moreOf(more), ...(shown && { look: shown }) };
    return shown ? Comlink.transfer(share, buffersOf(shown)) : share;
  },
  /** How a part of a design holds on the plate, from the very mesh that is saved. */
  hold: ({ positions, indices }: Pick<PartMesh, 'positions' | 'indices'>, supported: boolean): Hold => holdOf([{ positions, indices }], { brimMm: 0, foot: false }, holdDefaults, supported),
  /** How many parts are held, the loose pegs among them, and the filaments of each. */
  figureColours(key: string, plain: boolean): number[][] | null {
    return held?.key === key ? held.parts.map((p) => [...new Set([p.filament, ...(plain || !p.paint ? [] : Array.from(p.paint))])].filter(Boolean)) : null;
  },
  /** Keeps the held parts, but for those in `skip`, to be printed together with another figure: how many. Null: another one is in view by now. */
  keepFigure({ key, subject, name, filaments, skip, tiny }: { key: string; subject: string; name: string; filaments: FigureInput['filaments']; skip?: readonly number[]; /** By their place among the held parts. */ tiny: readonly boolean[] }): number | null {
    const all = partsOf(key);
    if (!all) return null;
    const parts = kept(inOne(all), skip);
    waiting = [...waiting.filter((f) => f.subject !== subject), { subject, name, filaments, parts, tiny: kept(all.map((_, i) => !!tiny[i]), skip) }];
    return parts.length;
  },
  loseFigure(subject: string): void {
    waiting = waiting.filter((f) => f.subject !== subject);
  },
  /** Reads a file into the list, each part under `id` and its number. `others`: files beside it that hold its colours. */
  async sheetAdd({ id, file, others, triangles }: { id: string; file: File; others: readonly File[]; /** How many more there is room for. */ triangles: number }): Promise<SheetAdded> {
    if (file.size > MODEL_LIMITS.bytes || others.reduce((n, f) => n + f.size, file.size) > MODEL_LIMITS.bytes) throw new Error(`${file.name} is larger than ${MODEL_LIMITS.bytes / 1e6} MB.`);
    const { shapes: read, ignored, leftOut, file: said, slicer, solid } = await readShapes(file.name, new Uint8Array(await file.arrayBuffer()), others);
    if (read.reduce((n, s) => n + s.indices.length / 3, 0) > triangles) throw new Error(`${file.name} has too many triangles for one list. Print it by itself.`);
    // Holes that the slicer would cut are cut here, so that they are in the picture, the layers and the joints too.
    const { shapes, open } = cutsIn(read) ? withCuts(await engine(), read) : { shapes: read, open: [] };
    leftOut.push(...open.map((name) => `“${name}” has a hole in this file that cannot be cut here, as its surface is not closed. To print with the hole, open this file by itself with Open.`));
    // The same first size as in 3D Splitter and 3D Editor.
    const high = said ? said.size[said.up === 'y' ? 1 : 2] : 0, unit = !said ? 1 : high > 0 ? defaultRecipe(said).tallMm / high : said.unitMm, parts = partsOfShapes(shapes, unit, !!slicer, slicer, solid);
    return { parts: ontoSheet(id, file.name, parts), heightMm: high * unit, guess: !!said && high > 0 && sizeSource(said).from !== 'file', ignored, ...(slicer && { notTaken: notFromFile(slicer, shapes.some((s) => !!s.from?.marks?.seam?.size)) ?? '', ...(madeOn(slicer) && { madeOn: madeOn(slicer)! }) }), ...(leftOut.length && { leftOut }), ...(ringsIn(shapes) && { ringsLost: true as const }) };
  },
  /** Puts the shapes of a saved design into the list, in mm and as they stand in it. */
  sheetShapes({ id, name, shapes, solid, triangles }: { id: string; name: string; shapes: Parameters<typeof partsOfShapes>[0]; /** Where it prints solid round a thread or an insert, as in a GLB file. */ solid: Parameters<typeof partsOfShapes>[4]; triangles: number }): SheetAdded {
    if (shapes.reduce((n, s) => n + s.indices.length / 3, 0) > triangles) throw new Error(`${name} has too many triangles for one list. Print it by itself.`);
    return { parts: ontoSheet(id, name, partsOfShapes(shapes, 1, true, null, solid)), heightMm: 0, guess: false, ignored: false };
  },
  /** Puts the held parts of the model in view into the list, as they lie there. Null: another one is in view by now. */
  sheetHeld({ id, key, plain, hexes, skip }: { id: string; key: string; plain: boolean; hexes: readonly string[]; skip?: readonly number[] }): SheetAdded | null {
    const all = partsOf(key);
    if (!all) return null;
    // What was painted here is painted there, where it can be changed.
    const parts = kept(plain ? inOne(all) : all, skip).map(({ marks: on, noSlicer: _, asked, ...rest }): SheetPart => { const { paint_supports: put, ...more } = Object.fromEntries(on ?? []), marks = asked ?? put, own = rest.own && withoutKeys(rest.own, LIST_KEYS), part = { ...rest, ...(own && { own }), ...(Object.keys(more).length && { marks: new Map(Object.entries(more)) }) }; return { name: part.name, part, hexes, flat: false, ...(marks && { support: { marks } }) }; });
    parts.forEach((p, i) => sheet.set(`${id} ${i}`, p)); known.clear();
    // What was chosen for how each prints is changed in the list. Its turn was of other plates.
    const owns = kept(all, skip).map(({ own }) => Object.fromEntries(Object.entries(own ?? {}).filter(([k]) => k !== 'print_turn' && LIST_KEYS.includes(k as OwnKey))) as OwnValues);
    // Only the colours a part really has.
    return { parts: parts.map((p, i) => ({ ...saidOf(`${id} ${i}`, p), ...(Object.keys(owns[i]!).length > 0 && { own: owns[i]! }) })), heightMm: 0, guess: false, ignored: false };
  },
  /** Puts the support that the maker of their file painted on these parts, or takes it off. What a person painted stays. */
  sheetDrawn(ids: readonly string[], on: boolean): SheetPartSaid[] {
    return ids.flatMap((id) => {
      const p = sheet.get(id);
      if (!p?.drawn || (on ? !!p.support : p.support?.marks !== p.drawn)) return [];
      const { support: _, ...plain } = p, next: SheetPart = on ? { ...p, support: { marks: p.drawn, ...(p.flat && { turned: true as const }) } } : plain;
      sheet.set(id, next); known.clear();
      return [saidOf(id, next)];
    });
  },
  /** All parts of a file so many times as large. */
  sheetScale(ids: readonly string[], by: number): SheetPartSaid[] {
    return ids.flatMap((id) => {
      const p = sheet.get(id);
      if (!p?.stood) return [];
      const next = withPlaces(p, { ...p, stood: p.stood.map((v) => v * by), part: { ...p.part, positions: Float32Array.from(p.part.positions, (v) => v * by) } });
      sheet.set(id, next); known.clear();
      return [saidOf(id, next)];
    });
  },
  /** Lays a part the best way up, or as it stands in its file. */
  sheetTurn(id: string, flat: boolean): SheetPartSaid | null {
    const p = sheet.get(id);
    if (!p?.stood) return null;
    const { was: _, ...rest } = p, next = withPlaces(p, { ...rest, flat, ...(p.support && { support: { ...p.support, turned: true as const } }), part: { ...p.part, positions: turnedTo(p.stood, p.part.indices as Uint32Array, flat) } });
    sheet.set(id, next); known.clear();
    return saidOf(id, next);
  },
  /** Turns a part so that it stands while it prints, or lays it as it was. Null: no way is better. */
  sheetAway(id: string, on: boolean): SheetPartSaid | null {
    const p = sheet.get(id), turned = p && turnedAway(p, on);
    if (!turned) return null;
    const next = withPlaces(p, turned);
    sheet.set(id, next); known.clear();
    return saidOf(id, next);
  },
  /** A part as it lies, to look for its best side beside this worker. Null: it is not turned, or not there any more. */
  sheetShape(id: string): Shape | null {
    const p = sheet.get(id);
    return p && canTurn(p) ? { positions: Float32Array.from(p.part.positions), indices: Uint32Array.from(p.part.indices), ...(p.part.hidden && { hidden: Uint8Array.from(p.part.hidden) }) } : null;
  },
  /** Lays parts with the given side on the plate: "Position for me". How each was before is kept for `sheetLaidBack`. */
  sheetLay(downs: Readonly<Record<string, Vec3>>): SheetPartSaid[] {
    known.clear();
    return Object.entries(downs).flatMap(([id, down]) => {
      const p = sheet.get(id), turned = p && turnedAway(p, down);
      if (!turned) return [];
      const next = withPlaces(p, turned), before = laidFrom.get(id);
      sheet.set(id, next); laidFrom.set(id, { was: before?.now === p ? before.was : p, now: next });
      return [saidOf(id, next)];
    });
  },
  /** As they lay before, but for a part that was changed since. */
  sheetLaidBack(ids: readonly string[]): SheetPartSaid[] {
    return ids.flatMap((id) => {
      const from = laidFrom.get(id);
      if (!from || sheet.get(id) !== from.now) return [];
      sheet.set(id, from.was); laidFrom.delete(id); known.clear();
      return [saidOf(id, from.was)];
    });
  },
  /** What speaks against a shape standing while it prints, as it lies. */
  safer: (m: Shape, from: [number, number, number]) => saferWay(m, from),
  /** Begins to paint support on a part, as it lies. `shape`: the part, with what hangs in another colour. Null: it is not there any more. */
  sheetPaint(id: string): PaintOpened | null {
    const p = sheet.get(id);
    if (!p) return null;
    painting = { id, on: new Painting({ positions: p.part.positions, indices: p.part.indices, ...(p.part.hidden && { hidden: p.part.hidden }), ...(p.support && { marks: p.support.marks }) }) };
    return painting.on.opened();
  },
  /** On the part that is painted now, whichever page began it. */
  paintStroke(...stroke: Parameters<Painting['stroke']>): PaintedShape | null { return painting?.on.stroke(...stroke) ?? null; },
  paintArea(...click: Parameters<Painting['area']>): PaintedShape | null { return painting?.on.area(...click) ?? null; },
  paintStep(what: PaintStep): PaintedShape | null { return painting?.on.step(what) ?? null; },
  /** About what the part takes by itself, as it is painted now, and without any painting. */
  async sheetPaintCost(job: SheetJob): Promise<PaintCosts | null> {
    if (!painting) return null;
    const { id, on } = painting, { items: _, filamentOf, bare, hows, arrange: _a, other: _o, fine: _f, sent: _s, ...rest } = job, profiles = await profilesFor(job.catalog);
    const of = (m: Marks | undefined): PrintCost => figuresOf(buildFigureProject({ ...rest, ...profiles, parts: sheetParts({ items: [{ id, copy: 1 }], filamentOf, ...(bare && { bare }), ...(hows && { hows }) }, () => m), layoutOnly: true, estimate: true }));
    return on.costs(of);
  },
  /** `keep`: the painting is kept with the part. */
  sheetPaintEnd(keep: boolean): SheetPartSaid | null {
    const now = painting, p = now && sheet.get(now.id);
    painting = null;
    if (!now || !p || !keep) return null;
    const { support: _, ...plain } = p, next: SheetPart = { ...plain, ...(now.on.marks.size && { support: { marks: now.on.marks } }) };
    sheet.set(now.id, next); known.clear();
    return saidOf(now.id, next);
  },
  /** Begins to paint support on a held part, by its place among them. `marks`: what is painted on it already. Null: another figure is in view by now. */
  splitPaint(key: string, part: number): PaintOpened | null {
    const given = held?.key === key ? held.given[part] : undefined, p = given && bareOf(given);
    if (!p) return null;
    painting = { id: '', part: p, on: new Painting({ positions: p.positions, indices: p.indices, ...(p.hidden && { hidden: p.hidden }), ...(p.painted && { marks: p.painted }) }) };
    const opened = painting.on.opened(), { colours } = opened.shape;
    // What hangs and shows is not as good a place for support as what is hidden later.
    if (p.hidden && colours) hangs(p, supportPaintDefaults.hangDeg).forEach((h, t) => { if (h && !p.hidden![t]) for (let i = 0; i < 9; i++) colours[9 * t + i] = splitPaintDefaults.seen[i % 3]!; });
    return opened;
  },
  /** As `sheetPaintCost`, for a part of a split figure, and how much of what shows is painted green. */
  async splitPaintCost({ plain, ...given }: Omit<Way, 'key' | 'spots' | 'skip' | 'set'>): Promise<(PaintCosts & { seenMm2: number }) | null> {
    if (!painting?.part) return null;
    const { part, on } = painting, { painted: _, ...bare } = part, profiles = await profilesFor(given.catalog), seenMm2 = greenSeen(part, part.hidden, on.marks);
    return { ...on.costs((marks) => figuresOf(buildFigureProject({ ...given, ...profiles, parts: (plain ? inOne : (l: readonly LookPart[]) => [...l])([asPainted({ ...bare, ...(marks && { painted: marks }) })]), layoutOnly: true, estimate: true }))), seenMm2 };
  },
  /** What was painted, to be kept with the part. Null: nothing is to be kept. */
  splitPaintEnd(keep: boolean): PartMarks | null {
    const now = painting;
    painting = null;
    return keep && now?.part ? { marks: now.on.marks, of: shapeIdOf(now.part) } : null;
  },
  sheetDrop(ids: readonly string[]): void {
    for (const id of ids) { sheet.delete(id); laidFrom.delete(id); }
  },
  /**
   * What the parts of one slicer's file take as their maker set them, on the plates of the file: on the printer it was made for and in its own size, then on the printer of `job`, then in the size
   * they have now (`size`, times their own). A step that changes nothing is left out. Null: it cannot be worked out.
   */
  async sheetAsWas({ items, filamentOf, catalog, printerId, nozzleMm, filaments }: SheetJob, on: { printerId: string; nozzleMm: number }, size: number): Promise<AsWas | null> {
    const profiles = await profilesFor(catalog), all = items.map(({ id }) => sheet.get(id)), asks = all.some((p) => p?.file?.support), plates = [...new Set(all.map((p) => p?.plate ?? 1))].sort((a, b) => a - b);
    if (all.some((p) => !p?.stood || !p.file)) return null;
    const parts = sheetParts({ items: items.map(({ id }) => ({ id, copy: 1 })), filamentOf, ...(!asks && { bare: true }), hows: Object.fromEntries(items.map(({ id }, i) => [id, { own: all[i]!.file!.own, ...(!all[i]!.file!.support && { support: 'none' as const }) }])) });
    const took = (at: { printerId: string; nozzleMm?: number | undefined }, by: number): WasCost | null => {
      const sum = { seconds: 0, grams: 0, plates: 0 };
      for (const k of plates) {
        const r = figuresOf(buildFigureProject({ title: '', catalog, filaments, strategy: 'balanced', mainNozzle: true, printerId: at.printerId, ...(at.nozzleMm && { nozzleMm: at.nozzleMm }), ...profiles, parts: parts.flatMap((p, i) => ((all[i]!.plate ?? 1) === k ? [{ ...p, positions: Float32Array.from(all[i]!.stood!, (v) => v * by) }] : [])), layoutOnly: true, estimate: true }));
        if ('problem' in r) return null;
        sum.seconds += r.seconds; sum.grams += r.grams; sum.plates += 1;
      }
      return sum;
    };
    const here = { printerId, nozzleMm }, same = on.printerId === printerId && on.nozzleMm === (nozzleMm ?? on.nozzleMm), sized = Math.abs(size - 1) > 1e-6, was = took(on, 1 / size);
    if (!was) return null;
    const printer = same ? null : took(here, 1 / size), now = sized ? took(here, 1) : null;
    return { was, ...(printer && { printer }), ...(now && { size: now }) };
  },
  /** How the list lies on its plates, and about what it takes. `brief`: only what it takes. */
  async sheetLook(job: SheetJob, brief = false): Promise<SheetLook> {
    const { runs, cost, way, parts } = await sheetRuns(job, brief ? 'cost' : 'look');
    const looks = runs.map((r) => { const clashes = (r.result.ok && r.result.clashes) || []; return { ...whereOf(r, job), look: lookOf({ filaments: job.filaments, parts: r.items.map((i) => parts[i]!) }, r.result), cost: r.cost, ...(r.result.ok && r.result.estimate && { each: r.result.estimate.map(({ seconds, grams }) => ({ seconds, grams })) }), clashes: clashes.map((c) => ({ ...c, parts: c.parts.map((k) => r.items[k]!) as [number, number] })) }; });
    return Comlink.transfer({ runs: looks, cost, way }, looks.flatMap((l) => buffersOf(l.look)));
  },
  /** A file for each printer and nozzle. */
  async sheetFile(job: SheetJob): Promise<(Pick<SheetRun, 'printerId' | 'nozzleMm'> & { result: FigureResult })[]> {
    const { runs } = await sheetRuns(job, 'file'), files = runs.map((r) => ({ ...whereOf(r, job), result: r.result.ok && r.result.clashes?.some(stopsPrint) ? { ok: false as const, issues: [{ severity: 'error' as const, message: 'Two parts are too close to each other.' }] } : r.result }));
    return Comlink.transfer(files, files.flatMap((f) => (f.result.ok ? [f.result.bytes.buffer as ArrayBuffer] : [])));
  },
  /** The parts of a figure take much memory. */
  dropFigure(): void {
    held = null;
  },
  /** What the profile of Bambu Studio for each of these filaments says of it. Missing: there is no such profile. */
  async filamentFacts(names: readonly string[]): Promise<Record<string, FilamentFacts>> {
    const all = await loadPresets(), one = (v: unknown): number | null => { const n = Number.parseFloat(String(Array.isArray(v) ? v[0] : v)); return Number.isFinite(n) ? n : null; };
    return Object.fromEntries(names.flatMap((name) => {
      if (!all.filament?.[name]) return [];
      const p = resolvePreset(all, 'filament', name);
      return [[name, { acrossKjM2: one(p.impact_strength_z) }]];
    }));
  },
  async build({ order, ...job }: ExportJob): Promise<BuildResult> {
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined));
    paintMeshes(job.project, job.meshes);
    const file = job.plan.fromFile && fileMeshes(job.project, job.plan.fromFile, new Map(job.meshes));
    const zones = new Map(job.meshes.flatMap(([id, mesh]) => { const list = solidZones(job.project, id, () => mesh); return list.length ? [[id, list] as const] : []; }));
    const input = { ...job, ...(zones.size && { zones }), plan: file ? { ...job.plan, fromFile: file.plan } : job.plan, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null, plateOf: new Map(job.plateOf), meshes: file ? file.meshes : new Map(job.meshes) };
    const result: BuildResult = order && !file ? buildOrderedProject(input, order) : buildBambuProject(input);
    return result.ok ? Comlink.transfer(result, [result.bytes.buffer as ArrayBuffer]) : result;
  },
};
export type ExportWorkerApi = typeof api;
Comlink.expose(api);

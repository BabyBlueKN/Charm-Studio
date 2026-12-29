/**
 * Bambu Studio project export, off the UI thread: loads Bambu's preset files (3.7 MB, 230 kB compressed) on first
 * use, resolves the printer, process and filament presets, and writes the zipped 3MF.
 */
import * as Comlink from 'comlink';
import { resolvePreset, type BambuCatalog, type PlateGeometry, type PresetData, type ResolvedPreset, type VendorPresetData } from '@charm-studio/catalog';
import type { Project } from '@charm-studio/document';
import { withoutKeys, type OwnKey, type OwnValues, type PrintPlan } from '@charm-studio/printopt';
import type { Clash, Stay } from '@charm-studio/bambu3mf';
import { MODEL_LIMITS } from '@charm-studio/io';
import { hiddenColourDefaults, holdDefaults, sheetDefaults } from '@charm-studio/defaults';
import { holdOf } from '@charm-studio/bambu3mf/hold';
import { spunPoints, buildFigureProject, buildHandlesProject, buildOrderedProject, geometryPackage, shapesFile, plateHandlesOf, buildBambuProject, buildFineStampProject, type BambuExportResult, type FigureInput, type FigureResult, type Hold, type Ordered, type PartMesh, type PrintOrder, withHiddenColours } from '@charm-studio/bambu3mf';
import { fileMeshes } from './fileMeshes';
import { paintMeshes } from './paintMeshes';
import { withFigures, type SetAsk, type WaitingFigure } from './figureSet';
import { partsOfShapes, sizeOf, turnedTo, type SheetPart, type SheetPartSaid } from './sheetParts';
import { readShapes } from '../state/readShapes';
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
/** The painted parts of the figure in view, for working out what other ways to print them would take. */
let held: { key: string; parts: readonly LookPart[] } | null = null;
/** Figures that are printed together with the next one, each part in one filament. */
let waiting: WaitingFigure<LookPart>[] = [];
/** The list of parts from several files, each by its id. */
const sheet = new Map<string, SheetPart>();
/** One print of a part of the list. `stay`: where somebody put it. */
export interface SheetItem { id: string; /** Its number, when there are several of it. */ copy: number; stay?: Stay }
/** `filamentOf`: the filament of each colour, from 1. */
export type SheetJob = Omit<FigureInput, 'presets' | 'vendorPresets' | 'parts'> & { items: readonly SheetItem[]; filamentOf: Readonly<Record<string, number>>; /** No support from the slicer. */ bare?: boolean };
export interface SheetLook { look: FigureLook; cost: PrintCost | null; clashes: Clash[] }
/** What a file gave. `heightMm`: how high all of it stands; `guess`: the file does not say how large it is. */
export interface SheetAdded { parts: SheetPartSaid[]; heightMm: number; guess: boolean; /** It has settings or pictures that are not taken over. */ ignored: boolean }
const saidOf = (id: string, p: SheetPart): SheetPartSaid => ({ id, name: p.name, hexes: [...p.hexes], painted: !!p.part.paint, ...(p.plate && { plate: p.plate }), ...(p.many && { many: true as const }), sizeMm: sizeOf(p.part.positions), flat: p.stood ? p.flat : null });
function sheetParts({ items, filamentOf, bare }: Pick<SheetJob, 'items' | 'filamentOf' | 'bare'>): LookPart[] {
  return items.map(({ id, copy, stay }) => {
    const p = sheet.get(id);
    if (!p) throw new Error('A part of the list is not there any more. Add its file again.');
    const to = p.hexes.map((h) => filamentOf[h] ?? 1), [one] = inOther([p.part], to);
    // Colours that share a filament are one.
    const { paint, ...rest } = one!, painted = paint && new Set(Array.from(paint)).size > 1;
    return { ...rest, ...(one!.with && { with: one!.with.map((w) => ({ ...w, filament: to[w.filament - 1] ?? w.filament })) }), ...(painted && { paint }), name: copy > 1 ? `${p.name} ${copy}` : p.name, ...(paint && !painted && { filament: paint[0]! }), ...(bare && { support: false as const }), ...(stay && !painted && { stay }) };
  });
}
/** Each part in the one filament it has most of. */
const inOne = (parts: readonly LookPart[]): LookPart[] => parts.map(({ paint: _, ...p }) => p);

/** With other filaments in the place of theirs: `as[f - 1]` for `f`. What a part has painted in its own filament stays part of it. */
const inOther = (parts: readonly LookPart[], as: readonly number[]): LookPart[] => { const to = (f: number): number => (f ? as[f - 1] ?? f : 0); return parts.map((p) => ({ ...p, filament: to(p.filament), ...(p.paint && { paint: Uint8Array.from(p.paint, to) }) })); };

/** One way to print the parts that are held. All that is asked of them goes through `listOf`, so that the picture, the figures and the shares are of the same job as the file. `spots`: where the purge pieces were put (`OrderPart.pieceAt`). */
type Way = Omit<FigureInput, 'presets' | 'vendorPresets' | 'parts' | 'needPost'> & { key: string; plain: boolean; spots?: readonly (FigureInput['parts'][number]['pieceAt'])[]; /** Of the parts that are held, those that are not printed. */ skip?: readonly number[]; /** Printed together with parts of other figures. */ set?: SetAsk };
const kept = <T,>(list: readonly T[], skip: readonly number[] | undefined): T[] => list.filter((_, i) => !skip?.includes(i));
const moreOf = (more: readonly FigureInput['filaments'][number][]): { more?: MoreFilament[] } => (more.length ? { more: more.map((f) => ({ name: f.name, colour: f.colourName, hex: f.hex })) } : {});
const partsOf = (key: string): readonly LookPart[] | null => (held?.key === key ? held.parts : null);
const listOf = (parts: readonly LookPart[], plain: boolean, spots: Way['spots']): LookPart[] => (plain ? inOne(parts) : [...parts]).map((p, i) => (spots?.[i] ? { ...p, pieceAt: spots[i] } : p));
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
  return { ok: true, issues: r.issues, plates: r.plates, parts, blocks: r.blocks ?? [], posts: r.posts ?? [], feet: r.feet ?? [], holds: r.holds ?? [], cradles: r.cradles ?? [], tiny: r.tiny ?? [], given: r.given, ...(r.outside && { outside: r.outside }), ...(r.parted && { parted: true as const }), ...(r.headMm && { headMm: r.headMm }), ...(r.layering && { layering: r.layering, slopes: r.slopes! }), ...(r.objects && { objects: r.objects, room: r.room! }), ...(r.even && { even: r.even }), ...(r.dense && { dense: r.dense, full: r.full! }) };
}
const buffersOf = (look: FigureLook): ArrayBuffer[] => (look.ok ? look.parts.flatMap(({ shape: s }) => [s.positions, s.normals, s.indices, ...(s.colours ? [s.colours] : [])].map((a) => a.buffer as ArrayBuffer)) : []);
async function lookAt({ catalog, set, ...given }: Omit<Way, 'key' | 'plain' | 'spots' | 'skip'> & { parts: LookPart[] }): Promise<FigureLook> {
  const { more, ...all } = withFigures(given.filaments, given.parts, waiting, set), job = { ...given, ...all };
  const look = lookOf(job, buildFigureProject({ ...job, catalog, layoutOnly: true, ...(await profilesFor(catalog)) }));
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
  async figure({ set, ...given }: Omit<FigureInput, 'presets' | 'vendorPresets'> & { set?: SetAsk }): Promise<FigureResult> {
    const { filaments, parts } = withFigures(given.filaments, given.parts, waiting, set), job = { ...given, filaments, parts };
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined));
    const r = buildFigureProject({ ...job, estimate: true, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null });
    return r.ok ? Comlink.transfer(r, [r.bytes.buffer as ArrayBuffer]) : r;
  },
  /**
   * How the parts of a figure lie on their plates, ready to draw in their filaments: from the code that writes the file, without writing it.
   * The parts come painted and stay here under `key`, for another look without them (null when they are gone) and for `figureCost`.
   * `plain`: each is printed in one filament. `spots`: where the purge pieces were put (`OrderPart.pieceAt`).
   */
  async figureLook({ key, plain, spots, skip, ...given }: Way & { parts?: readonly LookPart[] }): Promise<FigureLook | null> {
    if (given.parts) held = { key, parts: given.parts };
    const list = given.parts ?? partsOf(key);
    return list && lookAt({ ...given, parts: kept(listOf(list, plain, spots), skip) });
  },
  /** About what the figure of the last look takes when it is printed like this. Null: another one is in view by now. `post`: with a thin post beside this part, in the order they were given. `as`: another filament in the place of each, from 1. `without`: as if none of these had been changed. */
  async figureCost({ key, plain, spots, skip, set, post, as, without, ...asked }: Way & { post?: number; as?: readonly number[]; without?: readonly OwnKey[] }): Promise<PrintCost | null> {
    const known = partsOf(key), bare = (own: OwnValues | undefined): { own?: OwnValues } => (own && without ? { own: withoutKeys(own, without) } : own ? { own } : {});
    if (!known) return null;
    const given = { ...asked, ...bare(asked.own) }, all = without ? known.map((p) => ({ ...p, ...bare(p.own) })) : known;
    const list = listOf(as ? inOther(all, as) : all, plain, spots), one = kept(post === undefined ? list : list.map((p, i) => (i === post ? { ...p, own: { ...p.own, thin_post: '1' } } : p)), skip), { filaments, parts } = withFigures(given.filaments, one, waiting, set), job = { ...given, filaments };
    return figuresOf(buildFigureProject({ ...job, parts, ...(post !== undefined && { needPost: true }), layoutOnly: true, estimate: true, ...(await profilesFor(job.catalog)) }));
  },
  /** As `figureCost`, but only for some of the parts: on one of two printers. Also what is loaded for each plate, and with `look` how they lie on them. */
  async figureShare({ key, plain, spots, skip, set, only: asked, look, ...given }: Way & { only: readonly number[]; look?: boolean }): Promise<FigureShare | null> {
    const all = partsOf(key);
    if (!all) return null;
    // An order was chosen for the plates of one printer: over two, the usual one counts.
    const list = listOf(all, plain, spots).map((p) => (p.own?.print_turn ? { ...p, own: withoutKeys(p.own, ['print_turn']) } : p)), only = asked.filter((i) => !skip?.includes(i)), { filaments, parts, more } = withFigures(given.filaments, only.map((i) => list[i]!), waiting, set), job = { ...given, filaments }, r = buildFigureProject({ ...job, parts, layoutOnly: true, estimate: true, ...(await profilesFor(job.catalog)) }), shown = look ? lookOf({ ...job, parts }, r) : null;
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
    const { shapes, ignored, file: said, slicer } = await readShapes(file.name, new Uint8Array(await file.arrayBuffer()), others);
    if (shapes.reduce((n, s) => n + s.indices.length / 3, 0) > triangles) throw new Error(`${file.name} has too many triangles for one list. Print it by itself.`);
    // The same first size as in 3D Splitter and 3D Editor.
    const high = said ? said.size[said.up === 'y' ? 1 : 2] : 0, unit = !said ? 1 : high > 0 ? defaultRecipe(said).tallMm / high : said.unitMm, parts = partsOfShapes(shapes, unit, !!slicer, slicer);
    if (!parts.length) throw new Error(`There is no part to print in ${file.name}.`);
    if (parts.length > sheetDefaults.mostParts) throw new Error(`${file.name} has ${parts.length} parts. A list holds up to ${sheetDefaults.mostParts}.`);
    parts.forEach((p, i) => sheet.set(`${id} ${i}`, p));
    return { parts: parts.map((p, i) => saidOf(`${id} ${i}`, p)), heightMm: high * unit, guess: !!said && high > 0 && sizeSource(said).from !== 'file', ignored: ignored || !!slicer };
  },
  /** Puts the held parts of the model in view into the list, as they lie there. Null: another one is in view by now. */
  sheetHeld({ id, key, plain, hexes, skip }: { id: string; key: string; plain: boolean; hexes: readonly string[]; skip?: readonly number[] }): SheetAdded | null {
    const all = partsOf(key);
    if (!all) return null;
    const parts = kept(plain ? inOne(all) : all, skip).map((part): SheetPart => ({ name: part.name, part, hexes, flat: false }));
    parts.forEach((p, i) => sheet.set(`${id} ${i}`, p));
    // Only the colours a part really has.
    return { parts: parts.map((p, i) => { const used = new Set([p.part.filament, ...Array.from(p.part.paint ?? []), ...(p.part.with ?? []).map((w) => w.filament)].filter(Boolean)); return { ...saidOf(`${id} ${i}`, p), hexes: hexes.filter((_, k) => used.has(k + 1)) }; }), heightMm: 0, guess: false, ignored: false };
  },
  /** All parts of a file so many times as large. */
  sheetScale(ids: readonly string[], by: number): SheetPartSaid[] {
    return ids.flatMap((id) => {
      const p = sheet.get(id);
      if (!p?.stood) return [];
      const next: SheetPart = { ...p, stood: p.stood.map((v) => v * by), part: { ...p.part, positions: Float32Array.from(p.part.positions, (v) => v * by) } };
      sheet.set(id, next);
      return [saidOf(id, next)];
    });
  },
  /** Lays a part the best way up, or as it stands in its file. */
  sheetTurn(id: string, flat: boolean): SheetPartSaid | null {
    const p = sheet.get(id);
    if (!p?.stood) return null;
    const next: SheetPart = { ...p, flat, part: { ...p.part, positions: turnedTo(p.stood, p.part.indices as Uint32Array, flat) } };
    sheet.set(id, next);
    return saidOf(id, next);
  },
  sheetDrop(ids: readonly string[]): void {
    for (const id of ids) sheet.delete(id);
  },
  /** How the list lies on its plates, and about what it takes. */
  async sheetLook({ items, filamentOf, bare, ...job }: SheetJob): Promise<SheetLook> {
    const parts = sheetParts({ items, filamentOf, ...(bare && { bare }) }), r = buildFigureProject({ ...job, parts, layoutOnly: true, estimate: true, ...(await profilesFor(job.catalog)) }), look = lookOf({ ...job, parts }, r);
    return Comlink.transfer({ look, cost: r.ok ? figuresOf(r) : null, clashes: (r.ok && r.clashes) || [] }, buffersOf(look));
  },
  async sheetFile({ items, filamentOf, bare, ...job }: SheetJob): Promise<FigureResult> {
    const r = buildFigureProject({ ...job, parts: sheetParts({ items, filamentOf, ...(bare && { bare }) }), estimate: true, ...(await profilesFor(job.catalog)) });
    if (r.ok && r.clashes) return { ok: false, issues: [{ severity: 'error', message: 'Two parts are too close to each other.' }] };
    return r.ok ? Comlink.transfer(r, [r.bytes.buffer as ArrayBuffer]) : r;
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
    const input = { ...job, plan: file ? { ...job.plan, fromFile: file.plan } : job.plan, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null, plateOf: new Map(job.plateOf), meshes: file ? file.meshes : new Map(job.meshes) };
    const result: BuildResult = order && !file ? buildOrderedProject(input, order) : buildBambuProject(input);
    return result.ok ? Comlink.transfer(result, [result.bytes.buffer as ArrayBuffer]) : result;
  },
};
export type ExportWorkerApi = typeof api;
Comlink.expose(api);

/**
 * Bambu Studio project export, off the UI thread: loads Bambu's preset files (3.7 MB, 230 kB compressed) on first
 * use, resolves the printer, process and filament presets, and writes the zipped 3MF.
 */
import * as Comlink from 'comlink';
import { resolvePreset, type BambuCatalog, type PlateGeometry, type PresetData, type ResolvedPreset, type VendorPresetData } from '@charm-studio/catalog';
import type { Project } from '@charm-studio/document';
import type { PrintPlan } from '@charm-studio/printopt';
import { buildFigureProject, buildHandlesProject, buildOrderedProject, geometryPackage, shapesFile, plateHandlesOf, buildBambuProject, buildFineStampProject, type BambuExportResult, type FigureInput, type FigureResult, type Ordered, type PartMesh, type PrintOrder } from '@charm-studio/bambu3mf';
import { fileMeshes } from './fileMeshes';
import { paintMeshes } from './paintMeshes';
import { figuresOf, shownPart, type FigureLook, type FigureShare, type PrintCost } from './shownPart';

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
/** Each part in the one filament it has most of. */
const inOne = (parts: readonly LookPart[]): LookPart[] => parts.map(({ paint: _, ...p }) => p);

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
  async figure(job: Omit<FigureInput, 'presets' | 'vendorPresets'>): Promise<FigureResult> {
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined));
    const r = buildFigureProject({ ...job, estimate: true, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null });
    return r.ok ? Comlink.transfer(r, [r.bytes.buffer as ArrayBuffer]) : r;
  },
  /**
   * How the parts of a figure lie on their plates, ready to draw in their filaments: from the code that writes the file, without writing it.
   * The parts come painted and stay here under `key`, for another look without them (null when they are gone) and for `figureCost`.
   * `plain`: each is printed in one filament. `spots`: where the purge pieces were put (`OrderPart.pieceAt`).
   */
  async figureLook({ key, plain, spots, ...given }: Omit<FigureInput, 'presets' | 'vendorPresets' | 'parts'> & { parts?: readonly LookPart[]; key: string; plain: boolean; spots?: readonly (FigureInput['parts'][number]['pieceAt'])[] }): Promise<FigureLook | null> {
    if (given.parts) held = { key, parts: given.parts };
    if (held?.key !== key) return null;
    const list = plain ? inOne(held.parts) : held.parts, job = { ...given, parts: spots ? list.map((p, i) => (spots[i] ? { ...p, pieceAt: spots[i] } : p)) : list };
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined));
    const r = buildFigureProject({ ...job, layoutOnly: true, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null });
    if (!r.ok) return { ok: false, issues: r.issues };
    const parts = job.parts.map((p, i) => ({ name: p.name, ...r.places![i]!, ...shownPart(p, job.filaments.map((f) => f.hex)), ...(p.hidden && { hidden: p.hidden }) }));
    return Comlink.transfer({ ok: true, issues: r.issues, plates: r.plates, parts, blocks: r.blocks ?? [], posts: r.posts ?? [], feet: r.feet ?? [], holds: r.holds ?? [], cradles: r.cradles ?? [], tiny: r.tiny ?? [], given: r.given, ...(r.outside && { outside: r.outside }), ...(r.headMm && { headMm: r.headMm }) }, parts.flatMap(({ shape: s }) => [s.positions, s.normals, s.indices, ...(s.colours ? [s.colours] : [])].map((a) => a.buffer as ArrayBuffer)));
  },
  /** About what the figure of the last look takes when it is printed like this. Null: another one is in view by now. `post`: with a thin post beside this part, in the order they were given. */
  async figureCost({ key, plain, post, ...job }: Omit<FigureInput, 'presets' | 'vendorPresets' | 'parts' | 'title' | 'needPost'> & { key: string; plain: boolean; post?: number }): Promise<PrintCost | null> {
    if (held?.key !== key) return null;
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined));
    const list = plain ? inOne(held.parts) : held.parts, parts = post === undefined ? list : list.map((p, i) => (i === post ? { ...p, own: { ...p.own, thin_post: '1' } } : p));
    return figuresOf(buildFigureProject({ ...job, title: '', parts, ...(post !== undefined && { needPost: true }), layoutOnly: true, estimate: true, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null }));
  },
  /** As `figureCost`, but only for some of the parts: on one of two printers. Also what is loaded for each plate. */
  async figureShare({ key, plain, only, ...job }: Omit<FigureInput, 'presets' | 'vendorPresets' | 'parts' | 'title' | 'needPost'> & { key: string; plain: boolean; only: readonly number[] }): Promise<FigureShare | null> {
    if (held?.key !== key) return null;
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined)), list = plain ? inOne(held.parts) : held.parts;
    const r = buildFigureProject({ ...job, title: '', parts: only.map((i) => list[i]!), layoutOnly: true, estimate: true, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null });
    return { cost: figuresOf(r), plates: r.ok ? r.plates.map((filaments, k) => ({ filaments, outside: r.outside?.[k] ?? null })) : [], given: r.ok ? r.given : [], outside: r.ok && !!r.outside };
  },
  /** How many parts are held, the loose pegs among them, and the filaments of each. */
  figureColours(key: string, plain: boolean): number[][] | null {
    return held?.key === key ? held.parts.map((p) => [...new Set([p.filament, ...(plain || !p.paint ? [] : Array.from(p.paint))])].filter(Boolean)) : null;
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

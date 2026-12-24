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
import { shownPart, type FigureLook } from './shownPart';

let presets: Promise<PresetData> | null = null;
const loadPresets = () => (presets ??= import('@charm-studio/catalog/presets').then((m) => m.bambuPresets));
let vendorPresets: Promise<VendorPresetData> | null = null;
const loadVendorPresets = () => (vendorPresets ??= import('@charm-studio/catalog/vendor-presets').then((m) => m.vendorPresets));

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
}
export type BuildResult = BambuExportResult & Partial<Ordered>;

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
    const r = buildFigureProject({ ...job, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null });
    return r.ok ? Comlink.transfer(r, [r.bytes.buffer as ArrayBuffer]) : r;
  },
  /** How the parts of a figure lie on their plates, ready to draw in their filaments: from the code that writes the file, without writing it. */
  async figureLook(job: Omit<FigureInput, 'presets' | 'vendorPresets' | 'parts'> & { parts: readonly (FigureInput['parts'][number] & { hidden?: Uint8Array })[] }): Promise<FigureLook> {
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined));
    const r = buildFigureProject({ ...job, layoutOnly: true, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null });
    if (!r.ok) return { ok: false, issues: r.issues };
    const parts = job.parts.map((p, i) => ({ name: p.name, ...r.places![i]!, ...shownPart(p, job.filaments.map((f) => f.hex)), ...(p.hidden && { hidden: p.hidden }) }));
    return Comlink.transfer({ ok: true, issues: r.issues, plates: r.plates, parts }, parts.flatMap(({ shape: s }) => [s.positions, s.normals, s.indices, ...(s.colours ? [s.colours] : [])].map((a) => a.buffer as ArrayBuffer)));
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

/**
 * Printer, filament and plate state for the app: loads the Bambu catalog on demand, keeps the
 * user's saved printers and custom filaments, and turns catalog checks and plate geometry into
 * actions on the document.
 */
import { create } from 'zustand';
import { aabb, newId, type Aabb } from '@charm-studio/core';
import {
  arrange,
  catalogFor,
  isVendorId,
  mergeVendors,
  placeParts,
  checkFilament,
  checkPlacement,
  checkSetup,
  filamentById,
  PLATE_TYPES,
  plateGeometry,
  plateIndexOf,
  presetFor,
  printerById,
  type BambuCatalog,
  type CatalogIssue,
  type PartFootprint,
  type PlacementIssue,
  type PlateGeometry,
} from '@charm-studio/catalog';
import { cutterPrintDefaults, handlePlateDefaults, handlePrintDefaults, modelingDefaults, printingDefaults, printOptDefaults, wallOrderDefaults } from '@charm-studio/defaults';
import { commands, fileNameFor, hasFixedPrintPart, joinedSet, onSide, rootOf, sideOf, sidesOf, type ChangeKind, type FilamentSlot, type NodeId, type Plate, type PrinterSetup, type PrintSide, type Project, type Transform, transformToMatrix } from '@charm-studio/document';
import { PrintingLibrary, type SavedFilament, type SavedPrinter } from '@charm-studio/persistence';
import { fileHeldBack, fileInUse, isUnchanged, ownLayers, planFromFile, planPrint, primeTowerGroups, processesFor, projectFeatures, withOwnChanges, type OwnChanges, type PlanResult, type PrintPlan } from '@charm-studio/printopt';
import type { BambuExportResult, BambuExportSummary, ExportIssue, PartMesh, PartPlace, PieceBlock, PieceShape, PrintOrder } from '@charm-studio/bambu3mf';
import { stampsOf } from '@charm-studio/bambu3mf/fine-stamp-rules';
import { downloadBytes, safeFileName } from '@charm-studio/io';
import { notTheOriginal } from './savedName';
import type { PrintLayers } from '@charm-studio/render';
import { isThin, noOverhang, orderedWalls, plateHandlesOf, strongModels } from '@charm-studio/bambu3mf';
import { SEAM, seamOff } from '../pose/seam';
import type { ExportJob } from '../export/worker';
import { allCosts, figuresOf, type PrintCost } from '../export/shownPart';
import type { Order } from '../split/plates';
import { buildInWorker, fineStampsInWorker, geometryInWorker, handlesInWorker, sideInWorker } from '../export/client';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { docStore, kernel, resultsAreCurrent, staysHere, toast, useApp, viewportRef } from '../state/app';
import { rememberPrinter } from '../state/lastPrinter';
import { splitResults } from '../split/splitResults';
import { fileFacts } from '../split/fileFacts';
import { faultSaid, faultyParts } from '../state/faults';
import { handPlaced } from '../state/placement';
import { saveMade, type Made, type MadeFile } from './madeFiles';
import { orderFor, orderSaid, usePrintOrder } from './printOrder';
import { around, makeRoomForPiles, pilesBefore, together } from './standing';
import { didNotWork, partsNotReady, plural, withDetails } from '../state/wording';
import { takeTyped, wordsSettled, wordsUnderWay } from '../state/textEdit';
import { designName } from '../state/designs';
import { designSubject, fixedIds, ownOf } from './ownPrint';
import { qualitySuffix, savedQuality, saveQuality, strategyFor, withCutterRecipe, withFileParts, withHandleRecipe, withPartSupports, withPetgLimit, withStandardSettings, withThinLines, type ExportQuality } from './exportQuality';
import { worldShape } from '../print/plates';

export interface PrintingUiState {
  catalog: BambuCatalog | null;
  catalogError: string | null;
  /** Other vendors' filaments, a separate download: added to `catalog` when the picker opens or a project uses one. */
  vendors: 'idle' | 'loading' | 'ready' | 'failed';
  savedPrinters: SavedPrinter[];
  savedFilaments: SavedFilament[];
  /** Printing dialog: which tab is open (null = closed). */
  dialog: 'printer' | 'filaments' | 'plates' | 'optimise' | null;
  activePlate: number;
  /** Bambu Studio export dialog open. */
  exportOpen: boolean;
  /** An export is being built. */
  exporting: boolean;
  /** Print settings in saved cookie files, and their quality (owner, 2026-12-19). */
  exportQuality: ExportQuality;
  /** Summary of the last export made in this session. */
  lastExport: { file: string; summary: BambuExportSummary; issues: ExportIssue[] } | null;
}

export const usePrinting = create<PrintingUiState>(() => ({
  catalog: null,
  catalogError: null,
  vendors: 'idle',
  savedPrinters: [],
  savedFilaments: [],
  dialog: null,
  activePlate: 0,
  exportOpen: false,
  exporting: false,
  exportQuality: savedQuality(),
  lastExport: null,
}));

/** Choose the quality of saved files; remembered in this browser. */
export function setExportQuality(q: ExportQuality): void {
  saveQuality(q);
  usePrinting.setState({ exportQuality: q });
}

/** Cookie parts are saved as shapes only when the user chose that (owner, 2026-12-19; before, always). */
export const savesShapesOnly = (p: Project, q: ExportQuality = usePrinting.getState().exportQuality): boolean =>
  // A design of handles only keeps its own handle settings (owner, 2026-12-16), whatever the quality. With no
  // printer chosen there is nothing to make settings for.
  requiresGeometryOnly(p) && (q === 'shapes' || savesHandles(p) || !p.printing.printer);

export const library = new PrintingLibrary(undefined, splitResults);

let loading: Promise<BambuCatalog | null> | null = null;
/** As it is in the app: with the filaments of one's own that it does not know (inventory/stock.ts). */
const inUse = (c: BambuCatalog | null): BambuCatalog | null => c && usePrinting.getState().catalog;
/** Load the bundled catalog (once). */
export function loadCatalog(): Promise<BambuCatalog | null> {
  loading ??= import('@charm-studio/catalog/bambu')
    .then((m) => {
      usePrinting.setState({ catalog: m.bambuCatalog, catalogError: null });
      loadVendorsIfUsed(docStore.project);
      return m.bambuCatalog;
    })
    .catch((e: unknown) => {
      loading = null;
      usePrinting.setState({ catalogError: e instanceof Error ? e.message : String(e) });
      return null;
    });
  return loading.then(inUse);
}

let loadingVendors: Promise<BambuCatalog | null> | null = null;
/** Add the other vendors' filaments to the catalog (once); null when they could not be loaded. */
export function loadVendorCatalog(): Promise<BambuCatalog | null> {
  loadingVendors ??= (async () => {
    usePrinting.setState({ vendors: 'loading' });
    try {
      const [cat, m] = await Promise.all([loadCatalog(), import('@charm-studio/catalog/vendors')]);
      if (!cat) throw new Error('The Bambu Lab catalog is missing.');
      const catalog = mergeVendors(cat, m.vendorData);
      usePrinting.setState({ catalog, vendors: 'ready' });
      return catalog;
    } catch {
      loadingVendors = null;
      // A new object, so that checks waiting for the data run again and say what is wrong.
      usePrinting.setState((s) => ({ vendors: 'failed', catalog: s.catalog && { ...s.catalog } }));
      return null;
    }
  })();
  return loadingVendors.then(inUse);
}

const usesVendors = (p: Project) => p.printing.filaments.some((f) => isVendorId(f.productId));
/** The project uses a filament whose data is still on its way, so it cannot be checked yet. */
const awaitsVendors = (p: Project) => usesVendors(p) && ['idle', 'loading'].includes(usePrinting.getState().vendors);
function loadVendorsIfUsed(p: Project): void {
  const s = usePrinting.getState();
  if (s.catalog && s.vendors === 'idle' && usesVendors(p)) void loadVendorCatalog();
}
docStore.subscribe(loadVendorsIfUsed);

export async function refreshLibrary(): Promise<void> {
  try {
    const [savedPrinters, savedFilaments] = await Promise.all([library.listPrinters(), library.listFilaments()]);
    usePrinting.setState({ savedPrinters, savedFilaments });
  } catch (e) {
    toast(withDetails('Your saved printers could not be loaded. You can still choose a printer.', e), 'warning');
  }
}

// ---------------------------------------------------------------- derived geometry

const fallbackPlate = () => ({ width: modelingDefaults.buildPlate.width, depth: modelingDefaults.buildPlate.depth, height: modelingDefaults.buildPlate.width });

export function geometryFor(p: Project, cat: BambuCatalog | null): PlateGeometry {
  const model = p.printing.printer && cat ? printerById(cat, p.printing.printer.modelId) ?? null : null;
  return plateGeometry(model, fallbackPlate(), printingDefaults.plateGapRatio);
}

/** Filament slot a top-level part prints with (its own, else the first one). */
export function slotOf(p: Project, id: NodeId): FilamentSlot | null {
  const f = p.nodes[id]?.filamentId;
  return (f ? p.printing.filaments.find((s) => s.id === f) : undefined) ?? p.printing.filaments[0] ?? null;
}

export function slotsOf(p: Project, id: NodeId) {
  const n = p.nodes[id];
  return n?.kind === 'mesh' && n.paint
    ? n.paint.colours.map(c => p.printing.filaments.find(f => f.id === c.filamentId) ?? null)
    : [slotOf(p, id)];
}

/** Visible solid top-level parts with exact bounds. */
export function printedParts(p: Project, results: Map<NodeId, NodeResult>): { id: NodeId; bounds: NonNullable<NodeResult['bounds']> }[] {
  const out: { id: NodeId; bounds: NonNullable<NodeResult['bounds']> }[] = [];
  for (const id of p.rootIds) {
    const n = p.nodes[id];
    const b = results.get(id)?.bounds;
    if (n && n.visible && n.role === 'solid' && b) out.push({ id, bounds: b });
  }
  return out;
}

const footprintRect = (b: { min: readonly number[]; max: readonly number[] }) => ({ x0: b.min[0]!, y0: b.min[1]!, x1: b.max[0]!, y1: b.max[1]! });

/**
 * Extruders the parts on one plate may use. One extruder printers: 0. Slots fixed to an extruder
 * use it; with several filaments on the plate, 'auto' slots may use any extruder; a single
 * 'auto' filament prints from the extruder that reaches the largest area (interpretation I-18).
 */
function extrudersFor(_p: Project, g: PlateGeometry, slots: (FilamentSlot | null)[]): number[] {
  if (g.extruders.length <= 1) return [0];
  const distinct = new Set(slots.map((s) => s?.id ?? null));
  const used = new Set<number>();
  for (const s of slots) if (s && s.extruder !== 'auto') used.add(s.extruder);
  if (slots.some((s) => !s || s.extruder === 'auto')) {
    if (distinct.size > 1) g.extruders.forEach((_, i) => used.add(i));
    else {
      const area = (i: number) => {
        const a = g.extruders[i]!.area;
        return (a.x1 - a.x0) * (a.y1 - a.y0);
      };
      used.add(g.extruders.map((_, i) => i).sort((a, b) => area(b) - area(a))[0]!);
    }
  }
  return [...used].sort((a, b) => a - b);
}

export interface PrintCheck {
  geometry: PlateGeometry;
  setup: CatalogIssue[];
  alternatives: { label: string; setup: PrinterSetup }[];
  filaments: Map<string, CatalogIssue[]>;
  placement: PlacementIssue[];
  /** Plate of each printed part (-1 = off the plates). */
  plateOf: Map<NodeId, number>;
  /** Extruders in use per plate. */
  extruders: number[][];
}

/** Every printer, filament and placement check for the current project; stamps and cutters that are apart are checked each on their own plates. */
export function checkProject(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog | null): PrintCheck {
  const [first, ...more] = sidesOf(p).map((s) => checkPlates(onSide(p, s), results, cat)) as [PrintCheck, ...PrintCheck[]];
  for (const c of more) {
    first.placement.push(...c.placement);
    for (const [id, k] of c.plateOf) first.plateOf.set(id, k);
    c.extruders.forEach((ex, k) => { first.extruders[k] = [...new Set([...first.extruders[k]!, ...ex])].sort((a, b) => a - b); });
  }
  return first;
}

function checkPlates(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog | null): PrintCheck {
  const geometry = geometryFor(p, cat);
  const printer = p.printing.printer;
  const sc = printer && cat ? checkSetup(cat, printer) : null;
  const filaments = new Map<string, CatalogIssue[]>();
  if (printer && cat && !awaitsVendors(p)) for (const s of p.printing.filaments) filaments.set(s.id, checkFilament(cat, printer, s).issues);
  const parts = printedParts(p, results);
  const plateOf = new Map<NodeId, number>();
  for (const q of parts) plateOf.set(q.id, plateIndexOf(geometry, footprintRect(q.bounds), p.printing.plates.length));
  const extruders = p.printing.plates.map((_, k) => extrudersFor(p, geometry, parts.filter((q) => plateOf.get(q.id) === k).flatMap(q => slotsOf(p,q.id))));
  const footprints: PartFootprint[] = parts.map((q) => ({ id: q.id, min: [...q.bounds.min] as [number, number, number], max: [...q.bounds.max] as [number, number, number], extruders: [] }));
  const placement = checkPlacement(geometry, p.printing.plates.length, footprints, (k) => extruders[k] ?? [0], (id) => `"${p.nodes[id]?.name ?? id}"`);
  const setup: CatalogIssue[] = !printer
    ? [{ severity: 'warning', code: 'no-printer', message: 'No printer chosen for this project.' }]
    : !cat
      ? []
      : sc!.issues;
  return { geometry, setup, alternatives: sc?.alternatives ?? [], filaments, placement, plateOf, extruders };
}

/** The print plan for the project's strategy (spec §15): recomputed from the document, so it follows every geometry, printer and strategy change. `own`: what was changed on the Print page. */
export function planFor(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog | null, own: OwnChanges = ownOf(designSubject(p)), order?: Order): PlanResult | null {
  const r = profilePlan(p, results, cat, own, order);
  return r?.ok ? { ok: true, plan: ordered(p, results, withOwnChanges(r.plan, own, fixedIds(p))) } : r;
}
/** In the fine profiles a model without overhangs prints its outer wall between two inner ones. After what a person chose, as it needs three walls. Cookie parts have their standard, and an opened file its own settings. */
function ordered(p: Project, results: Map<NodeId, NodeResult>, plan: PrintPlan): PrintPlan {
  if (requiresGeometryOnly(p) || fileInUse(p) || !wallOrderDefaults.designs.includes(p.printing.optimisation.strategy)) return plan;
  const { meshes } = useApp.getState();
  return orderedWalls(plan, (id) => { const m = hasFixedPrintPart(p, id) ? undefined : meshes.get(results.get(id)?.meshKey ?? ''); return !!m && noOverhang(worldShape(m, transformToMatrix(p.nodes[id]!.transform))); });
}
function profilePlan(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog | null, own: OwnChanges, order?: Order): PlanResult | null {
  if (!cat || !p.printing.printer) return null;
  const parts = printedParts(p, results);
  const bounds = new Map(parts.map((q) => [q.id, q.bounds]));
  const features = projectFeatures(p, (id) => bounds.get(id) ?? null);
  const file = fileInUse(p);
  if (file) return withFileParts(planFromFile(cat, p, file, features, checkPlates(p, results, cat).plateOf), p);
  const o = p.printing.optimisation;
  // In a print order of their own, parts with several filaments never share a prime tower.
  const shared = orderFor(p, order) || own.all.enable_prime_tower === '0' ? [] : sidesOf(p).flatMap((side) => primeTowerGroups(p, checkPlates(onSide(p, side), results, cat).plateOf));
  const mp = checkSetup(cat, p.printing.printer).preset, heights = ownLayers(own, mp);
  const q = usePrinting.getState().exportQuality;
  // No model so weak that a hand crushes it, also beside cookie parts. What has a standard of its own keeps that.
  const strong = (r: PlanResult): PlanResult => {
    const { meshes } = useApp.getState();
    return r.ok ? { ...r, plan: strongModels(r.plan, own.all, (id) => hasFixedPrintPart(p, id), (id) => { const m = meshes.get(results.get(id)?.meshKey ?? ''); return !!m && isThin(m); }) } : r;
  };
  if (!requiresGeometryOnly(p) || q === 'shapes') {
    const r = planPrint(cat, p.printing.printer, features, o.strategy, o.custom, shared, heights);
    return withThinLines(withPartSupports(requiresGeometryOnly(p) ? r : strong(r), p), p);
  }
  // Cookie parts: the chosen quality, with the standard's settings on every part (R23.5 section 4).
  // Fine detail is the project's own plan (Intelligent unless changed on the Optimise page).
  const st = q === 'fine' || !mp ? { kind: o.strategy, custom: o.custom } : strategyFor(q, mp.nozzleMm, mp.layerHeightMm);
  let plan = withStandardSettings(planPrint(cat, p.printing.printer, features, st.kind, st.custom, shared, heights));
  // R23.5 section 4.1, for Fine detail as it comes: a choice on the Optimise page goes before it, and so do layer heights of one's own.
  if (q === 'fine' && heights.layerMm === undefined && heights.fineMm === undefined && o.strategy === printOptDefaults.strategy && p.printing.printer.modelId === cutterPrintDefaults.modelId && mp?.nozzleMm === cutterPrintDefaults.nozzleMm) {
    const process = processesFor(cat, mp.name).find((x) => x.name.startsWith(cutterPrintDefaults.process));
    const cutters = p.rootIds.filter((id) => { const n = p.nodes[id]!; return n.kind === 'cutter' && n.settings.standard !== 'legacy'; });
    if (process) plan = withPetgLimit(withCutterRecipe(plan, process.settings, new Set(cutters), shared.map((s) => s.ids)), p);
  }
  plan = withThinLines(withPartSupports(strong(plan), p), p);
  const handles = new Set(plateHandlesOf(p));
  if (!handles.size || mp?.nozzleMm !== handlePrintDefaults.nozzleMm) return plan;
  const recipe = planPrint(cat, p.printing.printer, features, 'custom', { structuralLayerMm: handlePrintDefaults.normalLayerMm, precisionLayerMm: handlePrintDefaults.fineLayerMm });
  return withHandleRecipe(plan, recipe, handles, new Set(shared.flatMap((s) => s.ids)));
}

/** The layer heights every part would be printed with now, for the picture; the normal height where there is no plan. */
export function layersFor(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog | null): Map<NodeId, PrintLayers> {
  const out = new Map<NodeId, PrintLayers>(p.rootIds.map((id) => [id, { heightMm: handlePrintDefaults.normalLayerMm, ranges: [] }]));
  const plan = planFor(p, results, cat);
  if (plan?.ok) for (const o of plan.plan.objects) out.set(o.id, { heightMm: o.layerHeightMm, ranges: o.ranges.map((r) => ({ minZ: r.minZ, maxZ: r.maxZ, heightMm: r.layerHeightMm })) });
  return out;
}

/** Plates with filaments that ask for another plate temperature: the printer can hold only one. */
function plateHeats(p: Project, plateOf: ReadonlyMap<NodeId, number>, cat: BambuCatalog): string[] {
  const { printer } = p.printing, type = PLATE_TYPES.find((t) => t.name === printer?.bedType), machine = printer && checkSetup(cat, printer).preset;
  if (!type || !machine) return [];
  const heat = (s: FilamentSlot): number | null => {
    if (s.custom) return s.custom.bedTempC;
    const product = filamentById(cat, s.productId ?? '');
    return (product && presetFor(product, machine.name)?.bedTempC[type.temp]) ?? null;
  };
  // Stamps and cutters apart use the same places, and are two prints.
  return sidesOf(p).flatMap((side) => p.printing.plates.flatMap((plate, k) => {
    const on = onSide(p, side), names = new Map<string, number>();
    for (const [id, at] of plateOf) if (at === k && on.nodes[id]?.visible && on.rootIds.includes(id)) for (const s of slotsOf(p, id)) { const t = s && heat(s); if (s && t) names.set(s.name, t); }
    if (new Set(names.values()).size < 2) return [];
    const each = [...names].map(([name, t]) => `${name} (${t} °C)`);
    return [`${plate.name} has filaments that need different plate temperatures: ${each.slice(0, -1).join(', ')} and ${each.at(-1)}. The printer can hold only one, so a part may come loose or stick too hard. Print them on separate plates.`];
  }));
}

/** Printed objects that touch the plate with none of their parts. `partOf`: which part belongs to which object. */
function inTheAir(p: Project, results: Map<NodeId, NodeResult>, partOf: readonly (readonly [string, string])[], plateOf: ReadonlyMap<string, number>): { name: string; plate: number }[] {
  const mains = new Map(partOf), lowest = new Map<string, number>();
  for (const { id, bounds } of printedParts(p, results)) { const main = mains.get(id) ?? id; lowest.set(main, Math.min(lowest.get(main) ?? Infinity, bounds.min[2]!)); }
  return [...lowest].flatMap(([id, z]) => { const plate = plateOf.get(id); return z > 1e-4 && plate !== undefined && plate >= 0 && p.nodes[id] ? [{ name: p.nodes[id].name, plate }] : []; });
}

/**
 * What stops or affects a Bambu Studio export (spec §16): the printer setup, the plan, placement,
 * filaments and geometry. Errors block the export; warnings and notes are shown with it.
 */
export interface ExportReport {
  ready: boolean;
  waiting: boolean;
  issues: ExportIssue[];
  plan: PlanResult | null;
  parts: number;
}

export function exportReport(p: Project, results: Map<NodeId, NodeResult>, current: boolean, cat: BambuCatalog | null): ExportReport {
  const issues: ExportIssue[] = [];
  if (!cat) return { ready: false, waiting: true, issues: [{ severity: 'info', message: 'Loading the printer catalog…' }], plan: null, parts: 0 };
  if (awaitsVendors(p)) return { ready: false, waiting: true, issues: [{ severity: 'info', message: 'Loading the filament list…' }], plan: null, parts: 0 };
  if (usesVendors(p) && usePrinting.getState().vendors === 'failed') return { ready: false, waiting: false, issues: [{ severity: 'error', message: 'The filament list did not load, so the settings for your filament are missing. Reload the page to try again.' }], plan: null, parts: 0 };
  const check = checkProject(p, results, cat);
  for (const i of check.setup) issues.push({ severity: i.severity === 'error' ? 'error' : 'warning', message: i.code === 'no-printer' ? 'Choose a printer before exporting a Bambu Studio project.' : i.message });
  if (!p.printing.printer) issues[issues.length - 1]!.severity = 'error';
  for (const s of p.printing.filaments) for (const i of check.filaments.get(s.id) ?? []) issues.push({ severity: i.severity === 'error' ? 'error' : 'warning', message: `${s.name} ${s.colourName}: ${i.message}` });
  for (const i of check.placement) issues.push({ severity: 'error', message: i.message });
  for (const message of plateHeats(p, check.plateOf, cat)) issues.push({ severity: 'warning', message });
  if (seamOff(p)) issues.push({ severity: 'warning', message: SEAM });
  const failed = faultyParts(p, results);
  for (const f of failed) issues.push({ severity: 'error', message: faultSaid(f) });
  const parts = printedParts(p, results).length;
  if (current && parts === 0 && failed.length === 0) issues.push({ severity: 'error', message: 'Nothing to export: the project has no visible solid parts.' });
  const plan = planFor(p, results, cat);
  if (plan && !plan.ok) issues.push({ severity: 'error', message: plan.error });
  if (plan && plan.ok) {
    for (const message of plan.plan.fromFile?.warnings ?? []) issues.push({ severity: 'warning', message });
    // An opened file stays as its maker laid it: what starts in the air is said before it is saved. What goes below the plate is among the placement.
    if (plan.plan.fromFile) for (const { name, plate } of inTheAir(p, results, plan.plan.fromFile.partOf ?? [], check.plateOf)) issues.push({ severity: 'warning', message: `"${name}" would start in the air on plate ${plate + 1}.` });
    if (plan.plan.nozzle) issues.push({ severity: 'warning', message: plan.plan.nozzle.message });
    for (const o of plan.plan.objects) if (o.note) issues.push({ severity: 'info', message: `${o.name}: ${o.note}` });
  }
  const held = fileHeldBack(p);
  if (held) issues.push({ severity: 'warning', message: `The print settings from ${held.name} are not used, because this design now holds cookie parts, which keep their own. Put the cookie parts in a design of their own to use them.` });
  if (!current) issues.push({ severity: 'info', message: 'Waiting for the exact geometry…' });
  return { ready: current && !issues.some((i) => i.severity === 'error'), waiting: !current, issues, plan, parts };
}

/** The design has cookie parts of the current standard. Whether its file holds only shapes is `savesShapesOnly`, never this. */
export function requiresGeometryOnly(p: Project) {
  return Object.values(p.nodes).some((n) => (n.kind === 'primitive' && n.fitStep !== undefined) || n.kind === 'lockPart' || (n.kind === 'stamp' || n.kind === 'cutter' || n.kind === 'handle') && n.settings.standard !== 'legacy');
}

/** A design of handles only is saved as one project with its print settings (owner, 2026-12-16). */
export const savesHandles = (p: Project): boolean => {
  const printed = p.rootIds.filter((id) => p.nodes[id]!.visible && p.nodes[id]!.role === 'solid');
  return printed.length > 0 && plateHandlesOf(p).length === printed.length;
};

const onlyLocks = (p: Project): boolean => p.rootIds.length > 0 && p.rootIds.every((id) => p.nodes[id]!.kind === 'lockPart');
/** Handles and locks alone stand closer together, as the Handles page placed them; everything else keeps the normal space. */
const gapFor = (p: Project): number => (savesHandles(p) || onlyLocks(p) ? handlePlateDefaults.gapMm : printingDefaults.arrangeSpacingMm);

/** What a saved file takes, for the Inventory. */
const jobFor = (p: Project, r: Extract<BambuExportResult, { ok: true }>): Pick<MadeFile, 'job'> => (r.needs?.length ? { job: { subject: designSubject(p), name: designName(p), about: true, uses: r.needs, ...(p.printing.printer && { facts: fileFacts(p.printing.printer.modelName, p.printing.printer.nozzles[0]?.diameterMm ?? 0.4, r) }) } } : {});

/** Stamps and cutters apart: a file for each (and one for handles). Everything is made before anything is saved, so there is never half a set. */
async function makeApart(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog | null, only?: PrintSide): Promise<Made | null> {
  const shapesOnly = savesShapesOnly(p);
  const quality = requiresGeometryOnly(p) ? qualitySuffix(usePrinting.getState().exportQuality, !isUnchanged(ownOf(designSubject(p)))) : '';
  // A long name is cut here, so that what tells the files apart is never cut off.
  const design = fileNameFor(p).slice(0, 70);
  const made: MadeFile[] = [];
  usePrinting.setState({ exporting: true });
  try {
    for (const side of sidesOf(p)) {
      if (only && only !== side) continue;
      const v = onSide(p, side);
      const parts = printedParts(v, results);
      if (!parts.length) continue;
      const name = `${design} - ${side === 'cutters' ? 'Cutters' : 'Stamps'}`;
      const meshes = (await kernel.exportMeshes(p, parts.map((q) => q.id))).map((m) => [m.id, m] as [string, PartMesh]);
      if (shapesOnly) {
        const r = await sideInWorker(v, cat && catalogFor(cat, [handlePrintDefaults.filament.productId]), meshes);
        if (r.shapes) made.push({ file: safeFileName(`${name}-GeometryOnly`, '.3mf'), bytes: r.shapes });
        if (r.handles) made.push({ file: safeFileName(`${design} - Handles`, '.3mf'), bytes: r.handles });
        continue;
      }
      const rep = exportReport(v, results, true, cat);
      if (!cat || !rep.ready || !rep.plan?.ok) throw new Error(rep.issues.find((i) => i.severity === 'error')?.message ?? 'The parts are not ready.');
      const check = checkProject(v, results, cat);
      const r = await buildInWorker({ project: v, catalog: catalogFor(cat, v.printing.filaments.map((f) => f.productId)), plan: rep.plan.plan, geometry: check.geometry, plateOf: [...check.plateOf], meshes, estimate: true });
      if (!r.ok) throw new Error(r.issues.find((i) => i.severity === 'error')?.message ?? 'Please try again.');
      made.push({ file: safeFileName(name + quality, '.3mf'), bytes: r.bytes, side, ...jobFor(p, r) });
    }
    if (!made.length) throw new Error('There are no parts to save.');
    return { files: made, of: p, told: () => {
      usePrinting.setState({ lastExport: null });
      toast(`Saved ${plural(made.length, 'file')}: ${made.map((m) => m.file).join(', ')}. Look ${made.length === 1 ? 'it' : 'them'} over in Bambu Studio before you print.`, 'success', 7000);
    } };
  } catch (e) {
    toast(didNotWork('Saving for printing', e), 'error', 8000);
    return null;
  } finally {
    usePrinting.setState({ exporting: false });
  }
}

async function makeGeometry(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog | null): Promise<Made | null> {
  usePrinting.setState({ exporting: true });
  const say = (text: string) => (): void => { usePrinting.setState({ lastExport: null }); toast(text, 'success'); };
  try {
    const parts = printedParts(p, results);
    const meshes = await kernel.exportMeshes(p, parts.map((q) => q.id));
    const list = meshes.map((m) => [m.id, m] as [string, PartMesh]);
    const own = cat && catalogFor(cat, [handlePrintDefaults.filament.productId]);
    if (own && savesHandles(p)) {
      const r = await handlesInWorker(p, own, list, [...checkProject(p, results, cat).plateOf]);
      if (!r.ok) {
        toast(didNotWork('Saving for printing', r.issues.find((i) => i.severity === 'error')?.message ?? 'Please try again.'), 'error', 8000);
        return null;
      }
      const file = safeFileName(fileNameFor(p), '.3mf');
      return { files: [{ file, bytes: r.bytes, ...jobFor(p, r) }], of: p, told: say(`Saved ${file} with print settings for ${plural(r.summary.objects, 'handle')} on ${plural(r.summary.plates.length, 'plate')}. Look it over in Bambu Studio before you print.`) };
    }
    const bytes = await geometryInWorker(p, own, list);
    const file = safeFileName(fileNameFor(p) + '-GeometryOnly', '.zip');
    return { files: [{ file, bytes, type: 'application/zip' }], of: p, told: say('Saved ' + file + '. It holds the shapes only: choose your printer and filament in Bambu Studio and arrange the parts there.') };
  } catch (e) {
    toast(didNotWork('Saving for printing', e), 'error', 8000);
    return null;
  } finally {
    usePrinting.setState({ exporting: false });
  }
}

/**
 * The stamps alone, for an X2D with 0.2 mm on MAIN and 0.4 mm on AUX. Not a file to print from: the
 * owner's two-nozzle slicer starts from it. Returns the file name, or null when nothing was saved.
 */
export async function exportFineStamps(): Promise<string | null> {
  const label = 'Saving the stamp for two nozzles';
  const cat = await loadCatalog();
  const snap = await currentSnapshot(label);
  if (!snap || !cat) return null;
  if (faulty(snap.project, snap.results, label, undefined, stampsOf(snap.project))) return null;
  usePrinting.setState({ exporting: true });
  try {
    const p = snap.project;
    const meshes = await kernel.exportMeshes(p, stampsOf(p));
    const r = await fineStampsInWorker(p, cat, meshes.map((m) => [m.id, m]));
    if (!r.ok) {
      toast(didNotWork(label, r.issues.find((i) => i.severity === 'error')?.message ?? 'Please try again.'), 'error', 8000);
      return null;
    }
    const file = safeFileName(fileNameFor(p) + '-X2D-TwoNozzles-NotSliced', '.3mf');
    downloadBytes(r.bytes, file, 'model/3mf');
    toast(`Saved ${file}. Open it with your two-nozzle slicer, not with Bambu Studio alone.`, 'warning', 9000);
    return file;
  } catch (e) {
    toast(didNotWork(label, e), 'error', 8000);
    return null;
  } finally {
    usePrinting.setState({ exporting: false });
  }
}

/** What a design is saved from: also for looking at the plates it would get in a print order of its own. */
async function exportJob(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog, plan: PrintPlan, order: PrintOrder | undefined): Promise<ExportJob> {
  const check = checkProject(p, results, cat);
  const parts = printedParts(p, results);
  // One request for every part (review 2026-12-11: one per part sent the whole scene each time).
  const byId = new Map((await kernel.exportMeshes(p, parts.map((q) => q.id))).map((m) => [m.id, m] as const));
  const meshes: [string, PartMesh][] = [];
  for (const q of parts) {
    const m = byId.get(q.id);
    if (m) meshes.push([q.id, m]);
  }
  return { project: p, catalog: catalogFor(cat, p.printing.filaments.map((f) => f.productId)), plan, geometry: check.geometry, plateOf: [...check.plateOf], meshes, ...(order && { order }) };
}

/** About what a design takes in a print order. Null when that cannot be told now. */
export async function orderCost(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog, order: Order, shape?: PieceShape): Promise<PrintCost | null> {
  const plan = planFor(p, results, cat, undefined, order);
  return plan?.ok ? figuresOf(await buildInWorker({ ...(await exportJob(p, results, cat, plan.plan, orderFor(p, order, shape))), layoutOnly: true, estimate: true })) : null;
}

/** About what a design takes that has no print order to choose: cookie sets, handles and opened files. Null when that cannot be told, and for shapes without print settings. */
export async function costNow(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog): Promise<PrintCost | null> {
  if (savesHandles(p)) {
    const meshes = await kernel.exportMeshes(p, printedParts(p, results).map((q) => q.id));
    return figuresOf(await handlesInWorker(p, catalogFor(cat, [handlePrintDefaults.filament.productId]), meshes.map((m) => [m.id, m] as [string, PartMesh]), [...checkProject(p, results, cat).plateOf]));
  }
  if (savesShapesOnly(p)) return null;
  if (!p.printing.apart) return orderCost(p, results, cat, 'layers');
  const list: PrintCost[] = [];
  for (const side of sidesOf(p)) {
    const v = onSide(p, side), parts = printedParts(v, results), plan = parts.length ? planFor(v, results, cat) : null;
    if (!parts.length) continue;
    if (!plan?.ok) return null;
    const meshes = (await kernel.exportMeshes(p, parts.map((q) => q.id))).map((m) => [m.id, m] as [string, PartMesh]), check = checkProject(v, results, cat);
    list.push(figuresOf(await buildInWorker({ project: v, catalog: catalogFor(cat, v.printing.filaments.map((f) => f.productId)), plan: plan.plan, geometry: check.geometry, plateOf: [...check.plateOf], meshes, layoutOnly: true, estimate: true })));
  }
  return list.length ? allCosts(list) : null;
}

/** Where the parts of a design are laid when it is saved in its print order: the place of each on a plate, or why it cannot be saved like that. */
export async function orderedPlaces(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog): Promise<{ places: Map<NodeId, PartPlace>; blocks: (PieceBlock & { id: NodeId })[]; headMm?: number } | { problem: string }> {
  const rep = exportReport(p, results, true, cat), order = orderFor(p);
  if (!order || !rep.ready || !rep.plan?.ok) return { problem: rep.issues.find((i) => i.severity === 'error')?.message ?? 'The parts are not ready.' };
  const job = await exportJob(p, results, cat, rep.plan.plan, order), ids = p.rootIds.filter((id) => job.meshes.some(([k]) => k === id)), r = await buildInWorker({ ...job, layoutOnly: true });
  if (!r.ok || !r.places) return { problem: (!r.ok && r.issues.find((i) => i.severity === 'error')?.message) || 'Please try again.' };
  return { places: new Map(ids.map((id, i) => [id, r.places![i]!])), blocks: (r.blocks ?? []).map((b) => ({ ...b, id: ids[b.part]! })), ...(r.headMm && { headMm: r.headMm }) };
}

/** `makeBambu`, then downloaded. The names of the saved files and the design that is in them, or null when nothing was saved. */
export const exportBambu = async (only?: PrintSide): Promise<{ files: string[]; of: Project } | null> => {
  const made = await makeBambu(only);
  usePrinting.setState({ exporting: true });
  try {
    const files = await saveMade(made);
    return files && { files, of: made!.of ?? docStore.project };
  } finally {
    usePrinting.setState({ exporting: false });
  }
};

/** Nothing is saved with a part that is below its standard, also where a page did not ask first. True, and said why, when there is one. */
function faulty(p: Project, results: Map<NodeId, NodeResult>, label: string, view: Project = p, of?: NodeId[]): boolean {
  const [first] = faultyParts(view, results, of);
  if (first) toast(didNotWork(label, faultSaid(first)), 'error', 9000);
  return !!first;
}

/**
 * Build the Bambu Studio project from the exact geometry (in workers): the one way, for saving it and for looking at its layers. Null, and
 * said why, when it cannot be made. `only`: one side of a design whose stamps and cutters are apart.
 */
export async function makeBambu(only?: PrintSide): Promise<Made | null> {
  const cat = usesVendors(docStore.project) ? (await loadVendorCatalog()) ?? (await loadCatalog()) : await loadCatalog();
  const snap = await currentSnapshot('Saving for printing');
  if (!snap) return null;
  const { project: p, results } = snap;
  if (faulty(p, results, 'Saving for printing', only && onSide(p, only))) return null;
  if (p.printing.apart) return makeApart(p, results, cat, only);
  if (savesShapesOnly(p)) return makeGeometry(p, results, cat);
  const rep = exportReport(p, results, true, cat);
  if (!cat || !rep.ready || !rep.plan?.ok) {
    toast(didNotWork('Saving for printing', rep.issues.find((i) => i.severity === 'error')?.message ?? 'The parts are not ready.'), 'error', 8000);
    return null;
  }
  const order = orderFor(p), chosen = usePrintOrder.getState().order;
  usePrinting.setState({ exporting: true });
  try {
    const r = await buildInWorker({ ...(await exportJob(p, results, cat, rep.plan.plan, order)), estimate: true });
    if (!r.ok) {
      toast(didNotWork('Saving for printing', r.issues.find((i) => i.severity === 'error')?.message ?? 'Please try again.'), 'error', 8000);
      return null;
    }
    const file = notTheOriginal(safeFileName(fileNameFor(p) + (requiresGeometryOnly(p) ? qualitySuffix(usePrinting.getState().exportQuality, !isUnchanged(ownOf(designSubject(p)))) : ''), '.3mf'));
    // The bytes are kept with the file only.
    const { summary, issues, plates, turns, pieces } = r;
    return { files: [{ file, bytes: r.bytes, ...(pieces && { pieces }), ...jobFor(p, r) }], of: p, told: () => {
      usePrinting.setState({ lastExport: { file, summary, issues } });
      usePrintOrder.setState({ said: plates && turns ? { project: p, order: chosen, text: orderSaid({ plates, turns }) } : null });
      toast(`Saved ${file} for Bambu Studio with ${plural(summary.objects, 'part')} on ${plural(summary.plates.length, 'plate')}. Look it over there before you print.`, 'success');
    } };
  } catch (e) {
    toast(didNotWork('Saving for printing', e), 'error', 8000);
    return null;
  } finally {
    usePrinting.setState({ exporting: false });
  }
}

// ---------------------------------------------------------------- actions

function run(label: string, fn: () => void): boolean {
  try {
    fn();
    return true;
  } catch (e) {
    toast(didNotWork(label, e), 'error', 6000);
    return false;
  }
}

/**
 * The open project and the exact results computed for exactly that project, read together after
 * the kernel is idle. Callers must use this project (not docStore.project read later), so a plan
 * or move list never mixes one revision's bounds with another revision's parts (review 2026-12-11).
 */
async function currentSnapshot(label: string): Promise<{ project: Project; results: Map<NodeId, NodeResult> } | null> {
  takeTyped();
  if (wordsUnderWay()) {
    usePrinting.setState({ exporting: true });
    try { await wordsSettled(); } finally { usePrinting.setState({ exporting: false }); }
  }
  const ok = await kernel.whenIdle();
  if (!ok || !resultsAreCurrent()) {
    toast(partsNotReady(label), 'error', 7000);
    return null;
  }
  return { project: docStore.project, results: useApp.getState().results };
}

type Snapshot = { project: Project; results: Map<NodeId, NodeResult> };
/**
 * Run a document change on the current project and its exact results. The snapshot is read and the
 * change applied in one synchronous step, so two actions started together (two plate removals) never
 * both build on the same project and overwrite each other (review round 2, 2026-12-11). When another
 * change lands while waiting, it waits for that one's evaluation too.
 */
async function withSnapshot<T>(label: string, change: (snap: Snapshot) => T): Promise<T | undefined> {
  const here = staysHere(label);
  for (let attempt = 0; attempt < 5; attempt++) {
    const ok = await kernel.whenIdle();
    if (!here()) return undefined;
    if (!ok) break;
    if (resultsAreCurrent()) return change({ project: docStore.project, results: useApp.getState().results });
  }
  toast(partsNotReady(label), 'error', 7000);
  return undefined;
}

const shifted = (t: Transform, dx: number, dy: number): Transform => ({ ...t, position: [t.position[0] + dx, t.position[1] + dy, t.position[2]] });

/** Choose the project printer; parts stay at the same place on their plates if the plate size changes. */
export async function setPrinter(setup: PrinterSetup | null): Promise<void> {
  await withSnapshot('Printer', ({ project: p, results }) => {
    const cat = usePrinting.getState().catalog;
    const before = geometryFor(p, cat);
    const after = geometryFor({ ...p, printing: { ...p.printing, printer: setup } }, cat);
    const moves: { id: NodeId; transform: Transform }[] = [];
    if (before.pitchMm !== after.pitchMm) {
      for (const q of printedParts(p, results)) {
        const k = plateIndexOf(before, footprintRect(q.bounds), p.printing.plates.length);
        if (k > 0) moves.push({ id: q.id, transform: shifted(p.nodes[q.id]!.transform, k * (after.pitchMm - before.pitchMm), 0) });
      }
    }
    if (!run('Printer', () => commands.setPrinter(docStore, setup, moves))) return;
    rememberPrinter(setup);
    toast(setup ? `Printer: ${setup.modelName}, ${[...new Set(setup.nozzles.map((n) => n.diameterMm))].join(' and ')} mm nozzle` : 'No printer', 'success');
  });
}

export function addPlate(): void {
  run('Add plate', () => commands.addPlate(docStore));
}

/** How many parts, and for which side when only one of the two is in view. */
export function partsOn(p: Project, ids: readonly NodeId[]): string {
  if (!p.printing.apart) return plural(ids.length, 'part');
  const cutters = ids.filter((id) => sideOf(p, id) === 'cutters').length, stamps = ids.length - cutters;
  return [stamps || !cutters ? `${plural(stamps, 'part')} with the stamps` : '', cutters ? `${plural(cutters, 'part')} with the cutters` : ''].filter(Boolean).join(' and ');
}

/** Remove a plate; refused while parts are on it. Later plates move up one place. */
export async function removePlate(index: number): Promise<void> {
  // The plate is identified when the user clicks: by the time this runs another removal may have
  // moved it to another place in the list.
  const plateId = docStore.project.printing.plates[index]?.id;
  if (!plateId || docStore.project.printing.plates.length <= 1) return;
  await withSnapshot('Remove plate', ({ project: p, results }) => {
    const k = p.printing.plates.findIndex((pl) => pl.id === plateId);
    if (p.printing.plates.length <= 1 || k < 0) return;
    const g = geometryFor(p, usePrinting.getState().catalog);
    const parts = printedParts(p, results);
    const on = parts.filter((q) => plateIndexOf(g, footprintRect(q.bounds), p.printing.plates.length) === k);
    if (on.length) {
      toast(`Plate ${k + 1} still holds ${partsOn(p, on.map((q) => q.id))}. Move or delete ${on.length > 1 ? 'them' : 'it'} first, or use Arrange.`, 'warning', 6000);
      return;
    }
    const moves = parts
      .filter((q) => plateIndexOf(g, footprintRect(q.bounds), p.printing.plates.length) > k)
      .map((q) => ({ id: q.id, transform: shifted(p.nodes[q.id]!.transform, -g.pitchMm, 0) }));
    const locked = moves.find((m) => p.nodes[m.id]?.locked);
    if (locked) {
      toast(`"${p.nodes[locked.id]!.name}" on a later plate is locked. Unlock it to remove plate ${k + 1}.`, 'warning', 6000);
      return;
    }
    const plates = p.printing.plates.filter((_, i) => i !== k);
    if (run('Remove plate', () => commands.setPlates(docStore, plates, moves, 'Remove plate'))) {
      usePrinting.setState((s) => ({ activePlate: Math.min(s.activePlate, plates.length - 1) }));
    }
  });
}

const addPlates = (plates: Plate[], count: number): void => { for (let k = plates.length; k < count; k++) plates.push({ id: newId('pl'), name: `Plate ${k + 1}` }); };

export interface Arrangement { plates: Plate[]; moves: { id: NodeId; transform: Transform }[]; /** Plates with a moved part on them, both sides counted. */ used: number; noRoom: NodeId[]; tooLarge: NodeId[] }

type Printed = ReturnType<typeof printedParts>[number];
/**
 * Places for handles on plates of their own, after those of the other parts: one plate, or more, for each filament, so that no
 * plate of handles has two (then they could not have the layers made for them). `others`: the last plate with another part on it.
 * `staying`: handles that keep their place; the new ones join those of the same filament.
 */
function placeHandles(p: Project, g: PlateGeometry, handles: readonly Printed[], others: number, staying: readonly Printed[] = []): Pick<Arrangement, 'moves' | 'noRoom' | 'tooLarge'> & { plateCount: number; /** Plates that got a handle. */ on: Set<number> } {
  const out = { on: new Set<number>(), moves: [] as Arrangement['moves'], noRoom: [] as NodeId[], tooLarge: [] as NodeId[], plateCount: others + 1 };
  const inkOf = (q: Printed) => slotOf(p, q.id)?.id ?? null, plateOf = (q: Printed) => plateIndexOf(g, footprintRect(q.bounds), p.printing.plates.length);
  const there = staying.map((q) => ({ q, k: plateOf(q) })).filter((s) => s.k > others);
  for (const s of there) out.plateCount = Math.max(out.plateCount, s.k + 1);
  const kinds = new Map<string | null, Printed[]>();
  for (const q of handles) kinds.set(inkOf(q), [...(kinds.get(inkOf(q)) ?? []), q]);
  for (const [ink, all] of kinds) {
    let same = all;
    // First on the plates that hold only handles of this filament already.
    const extrude = extrudersFor(p, g, all.map((q) => slotOf(p, q.id)));
    const open = [...new Set(there.map((s) => s.k))].filter((k) => there.every((s) => s.k !== k || inkOf(s.q) === ink));
    for (const k of open) {
      // As near the middle of the plate as there is room.
      const at = (q: Printed, dx: number, dy: number): PartFootprint => ({ id: q.id, min: [q.bounds.min[0]! + dx, q.bounds.min[1]! + dy, q.bounds.min[2]!], max: [q.bounds.max[0]! + dx, q.bounds.max[1]! + dy, q.bounds.max[2]!], extruders: extrude });
      const to = new Map(same.map((q) => [q.id, { dx: k * g.pitchMm - (q.bounds.min[0]! + q.bounds.max[0]!) / 2, dy: -(q.bounds.min[1]! + q.bounds.max[1]!) / 2 }]));
      const r = placeParts(g, [...there.filter((s) => s.k === k).map((s) => at(s.q, 0, 0)), ...same.map((q) => at(q, to.get(q.id)!.dx, to.get(q.id)!.dy))], new Set(to.keys()), new Set(), { spacingMm: handlePlateDefaults.gapMm, edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, plateCount: k + 1 });
      for (const m of r.moves) { if (m.plate === k) { to.get(m.id)!.dx += m.dx; to.get(m.id)!.dy += m.dy; } else to.delete(m.id); }
      for (const id of r.noRoom) to.delete(id);
      out.moves.push(...[...to].map(([id, d]) => ({ id, transform: shifted(p.nodes[id]!.transform, d.dx, d.dy) })));
      same = same.filter((q) => !to.has(q.id));
      if (to.size) out.on.add(k);
    }
    if (!same.length) continue;
    const from = out.plateCount, extruders = extrudersFor(p, g, same.map((q) => slotOf(p, q.id)));
    const r = arrange(g, same.map((q) => ({ id: q.id, min: [...q.bounds.min] as [number, number, number], max: [...q.bounds.max] as [number, number, number], extruders })), [], {
      spacingMm: handlePlateDefaults.gapMm, edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, maxPlates: printingDefaults.maxPlates - from, plateCount: 1,
    });
    out.moves.push(...r.moves.map((m) => ({ id: m.id, transform: shifted(p.nodes[m.id]!.transform, m.dx + from * g.pitchMm, m.dy) })));
    out.noRoom.push(...r.noRoom);
    out.tooLarge.push(...r.tooLarge);
    for (const m of r.moves) out.on.add(from + m.plate);
    if (r.moves.length) out.plateCount = from + Math.max(...r.moves.map((m) => m.plate)) + 1;
  }
  return out;
}

/** Handles on a plate with several filaments, where they cannot have the layers made for them. Empty with another nozzle, which has no such layers. */
export function handlesSharing(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog | null): NodeId[] {
  // Without a prime tower every part has its own layers.
  if (!cat || !p.printing.printer || ownOf(designSubject(p)).all.enable_prime_tower === '0' || checkSetup(cat, p.printing.printer).preset?.nozzleMm !== handlePrintDefaults.nozzleMm) return [];
  const sharing = new Set(sidesOf(p).flatMap((side) => primeTowerGroups(p, checkPlates(onSide(p, side), results, cat).plateOf)).flatMap((s) => s.ids));
  return plateHandlesOf(p).filter((id) => sharing.has(id));
}

/** Stamps and cutters with different filaments on one plate. Apart they take about half the time and filament, and the cutter gets the layers of its own recipe. */
export function sidesSharing(p: Project, results: Map<NodeId, NodeResult>, cat: BambuCatalog | null): boolean {
  if (p.printing.apart || joinedSet(p)) return false;
  return primeTowerGroups(p, checkPlates(p, results, cat).plateOf).some(({ ids }) => {
    const [stamps, cutters] = (['stamp', 'cutter'] as const).map((kind) => ids.filter((id) => p.nodes[id]?.kind === kind));
    return stamps!.length > 0 && cutters!.length > 0 && new Set([...stamps!, ...cutters!].flatMap((id) => slotsOf(p, id)).map((s) => s?.id)).size > 1;
  });
}

/** A set with these handles needs the 0.4 mm nozzle, another one is chosen, and the printer takes 0.4 mm: the setup with it. Null when there is nothing to say. */
export function handleNozzle(p: Project, cat: BambuCatalog | null): PrinterSetup | null {
  const { printer } = p.printing, want = handlePrintDefaults.nozzleMm;
  // Handles alone are always saved for 0.4 mm.
  if (!cat || !printer || savesHandles(p) || !plateHandlesOf(p).length || printer.nozzles.every((n) => n.diameterMm === want)) return null;
  const setup = { ...printer, nozzles: printer.nozzles.map((n) => ({ ...n, diameterMm: want })) };
  return checkSetup(cat, setup).issues.some((i) => i.severity === 'error') ? null : setup;
}

/** Where every unlocked printed part goes, with plates added as needed; stamps and cutters that are apart each start on the first plate, and handles get a plate of their own beside other filaments. Null when nothing can move. */
export function planArrange(p: Project, results: Map<NodeId, NodeResult>): Arrangement | null {
  const g = geometryFor(p, usePrinting.getState().catalog);
  const out: Arrangement = { plates: [...p.printing.plates], moves: [], used: 0, noRoom: [], tooLarge: [] };
  let any = false;
  for (const side of sidesOf(p)) {
    const v = onSide(p, side);
    const parts = printedParts(v, results);
    // Every plate may receive any part, so pack inside the area of all extruders the parts use.
    const ex = extrudersFor(p, g, parts.flatMap(q => slotsOf(p,q.id)));
    const fp = (q: (typeof parts)[number]): PartFootprint => ({ id: q.id, min: [...q.bounds.min] as [number, number, number], max: [...q.bounds.max] as [number, number, number], extruders: ex });
    const movable = parts.filter((q) => !p.nodes[q.id]!.locked);
    if (movable.length === 0) continue;
    any = true;
    const fixed = parts.filter((q) => p.nodes[q.id]!.locked);
    const several = new Set(parts.flatMap((q) => slotsOf(p, q.id)).map((s) => s?.id ?? null)).size > 1, own = new Set(several ? plateHandlesOf(v) : []);
    const handles = movable.filter((q) => own.has(q.id));
    const r = arrange(g, movable.filter((q) => !own.has(q.id)).map(fp), fixed.map(fp), {
      spacingMm: gapFor(v),
      edgeMarginMm: printingDefaults.arrangeEdgeMarginMm,
      maxPlates: printingDefaults.maxPlates,
      plateCount: p.printing.plates.length,
    });
    const others = Math.max(-1, ...r.moves.map((m) => m.plate), ...fixed.filter((q) => !own.has(q.id)).map((q) => plateIndexOf(g, footprintRect(q.bounds), p.printing.plates.length)));
    const h = placeHandles(p, g, handles, others, fixed.filter((q) => own.has(q.id)));
    addPlates(out.plates, Math.max(r.plateCount, handles.length ? h.plateCount : 0));
    out.moves.push(...r.moves.map((m) => ({ id: m.id, transform: shifted(p.nodes[m.id]!.transform, m.dx, m.dy) })), ...h.moves);
    out.used += new Set([...r.moves.map((m) => m.plate), ...h.on]).size;
    out.noRoom.push(...h.noRoom);
    out.tooLarge.push(...h.tooLarge);
    out.noRoom.push(...r.noRoom);
    out.tooLarge.push(...r.tooLarge);
  }
  return any ? out : null;
}

/** What an arrangement could not place. */
export function tellUnplaced(p: Project, r: Arrangement): void {
  const names = (ids: NodeId[]) => ids.map((id) => `"${p.nodes[id]!.name}"`).join(', ');
  if (r.noRoom.length) toast(`There was no room on ${printingDefaults.maxPlates} plates for these parts, so they stayed where they were: ${names(r.noRoom)}.`, 'warning', 8000);
  if (r.tooLarge.length) toast(`Too big for this printer, so left where they were: ${names(r.tooLarge)}.`, 'warning', 8000);
}

/** Arrange every unlocked printed part on the plates (adding plates as needed), in one undo step. */
export async function arrangeAll(): Promise<void> {
  const done = await withSnapshot('Arrange', ({ project: p, results }) => {
    const r = planArrange(p, results);
    if (!r) {
      toast('There is nothing to arrange: every part is hidden or locked.', 'info');
      return false;
    }
    if (!run('Arrange', () => commands.setPlates(docStore, r.plates, r.moves, 'Arrange'))) return false;
    noPlaceYet = hiddenRoots(p);
    toast(`Arranged ${plural(r.moves.length, 'part')} on ${plural(r.used, 'plate')}.`, 'success');
    tellUnplaced(p, r);
    return true;
  });
  if (!done) return;
  await kernel.whenIdle();
  fitShown();
}

/** The handles that share a plate with other filaments go to a plate of their own; every other part stays where it is. One undo step. */
export async function handlesOnOwnPlate(): Promise<void> {
  const label = 'Handles on their own plate';
  const done = await withSnapshot(label, ({ project: p, results }) => {
    const cat = usePrinting.getState().catalog, g = geometryFor(p, cat), ids = new Set(handlesSharing(p, results, cat));
    const locked = [...ids].find((id) => p.nodes[id]!.locked);
    if (locked) {
      toast(`“${p.nodes[locked]!.name}” is locked, so it stays on its plate. Unlock it first.`, 'warning', 6000);
      return false;
    }
    const plates = [...p.printing.plates], r: Arrangement = { plates, moves: [], used: 0, noRoom: [], tooLarge: [] };
    for (const side of sidesOf(p)) {
      const parts = printedParts(onSide(p, side), results), handles = parts.filter((q) => ids.has(q.id));
      if (!handles.length) continue;
      const all = new Set(plateHandlesOf(p)), staying = parts.filter((q) => all.has(q.id) && !ids.has(q.id));
      const h = placeHandles(p, g, handles, Math.max(-1, ...parts.filter((q) => !all.has(q.id)).map((q) => plateIndexOf(g, footprintRect(q.bounds), p.printing.plates.length))), staying);
      addPlates(plates, h.plateCount);
      r.moves.push(...h.moves);
      r.noRoom.push(...h.noRoom);
      r.tooLarge.push(...h.tooLarge);
    }
    if (r.moves.length && !run(label, () => commands.setPlates(docStore, plates, r.moves, label))) return false;
    if (r.moves.length) toast(`Moved ${plural(r.moves.length, 'handle')} to a plate of ${r.moves.length === 1 ? 'its' : 'their'} own.`, 'success');
    tellUnplaced(p, r);
    return r.moves.length > 0;
  });
  if (!done) return;
  await kernel.whenIdle();
  fitShown();
}

/** Put the parts that are shown in view. */
function fitShown(): void {
  const { project, results } = useApp.getState();
  const boxes = printedParts(project.printing.apart ? onSide(project, useApp.getState().side) : project, results).map((q) => q.bounds);
  viewportRef.current?.fit(project.printing.apart && boxes.length ? aabb.unionAll(boxes.map((b) => ({ min: [...b.min], max: [...b.max] }) as Aabb)) : null);
}

/** Stamps and cutters on plates of their own, or all parts together again: one undo step. */
export async function setApart(apart: boolean): Promise<void> {
  const done = await withSnapshot('Stamps and cutters apart', ({ project: p, results }) => {
    if (!!p.printing.apart === apart) return false;
    const joined = apart ? joinedSet(p) : undefined;
    if (joined) {
      toast(`“${joined.name}” is a stamp and a cutter joined together, so they cannot go on plates of their own. Take them apart first.`, 'warning', 8000);
      return false;
    }
    if (!apart) {
      // Locked parts stay where they are, and the two sides use the same places.
      const fixed = printedParts(p, results).filter((q) => p.nodes[q.id]!.locked);
      const meet = (a: (typeof fixed)[number], b: (typeof fixed)[number]) => [0, 1].every((i) => a.bounds.min[i]! < b.bounds.max[i]! && b.bounds.min[i]! < a.bounds.max[i]!);
      const hit = fixed.filter((c) => sideOf(p, c.id) === 'cutters').find((c) => fixed.some((s) => sideOf(p, s.id) === 'stamps' && meet(s, c)));
      if (hit) {
        toast(`“${p.nodes[hit.id]!.name}” is locked in the same place as a locked stamp. Unlock one of them first.`, 'warning', 8000);
        return false;
      }
    }
    const r = planArrange({ ...p, printing: { ...p.printing, apart } }, results);
    if (!run('Stamps and cutters apart', () => commands.setApart(docStore, apart, r?.plates ?? p.printing.plates, r?.moves ?? []))) return false;
    noPlaceYet = hiddenRoots(p);
    if (r) tellUnplaced(p, r);
    return true;
  });
  if (!done) return;
  useApp.setState({ side: 'stamps', selection: [] });
  await kernel.whenIdle();
  fitShown();
}

/** Look at the stamps or at the cutters. What is selected on the other side is let go, so nothing unseen can be changed. */
export function showSide(side: PrintSide): void {
  const { project, selection } = useApp.getState();
  useApp.setState({ side, selection: selection.filter((id) => sideOf(project, rootOf(project, id)) === side) });
  fitShown();
}

// A part chosen in the parts list is always in view: the side follows the selection. A design that has only cutters opens on them.
useApp.subscribe((s, prev) => {
  if (s.selection === prev.selection || !s.selection.length || !s.project.printing.apart) return;
  const last = s.selection.at(-1)!;
  if (!s.project.nodes[last]) return;
  const side = sideOf(s.project, rootOf(s.project, last));
  if (side !== s.side) useApp.setState({ side, selection: s.selection.filter((id) => s.project.nodes[id] && sideOf(s.project, rootOf(s.project, id)) === side) });
});
docStore.subscribe((p, kind) => {
  if (kind !== 'load') return;
  const stamps = p.rootIds.some((id) => p.nodes[id]!.visible && sideOf(p, id) === 'stamps');
  useApp.setState({ side: stamps ? 'stamps' : sidesOf(p).at(-1)! });
});

// ---------------------------------------------------------------- make room when a part grows

let lastChange: ChangeKind = 'load';
/**
 * Root parts of the document as loaded. Until a load's first evaluation settles there is no baseline,
 * and an edit made meanwhile must not treat the loaded parts as just added (review round 2, 2026-12-11).
 */
let loadedRoots = new Set<NodeId>(docStore.project.rootIds);
/** Parts that were hidden when the others were arranged: they get a place when they are shown. */
let noPlaceYet = new Set<NodeId>();
const hiddenRoots = (p: Project) => new Set(p.rootIds.filter((id) => !p.nodes[id]!.visible));
docStore.subscribe((p, kind) => {
  lastChange = kind;
  if (kind === 'load') {
    settled = null;
    noPlaceYet = p.printing.apart ? hiddenRoots(p) : new Set();
    loadedRoots = new Set(p.rootIds);
  }
});

const sameFootprint = (a: { min: readonly number[]; max: readonly number[] }, b: { min: readonly number[]; max: readonly number[] }) =>
  [0, 1].every((i) => Math.abs(a.min[i]! - b.min[i]!) < 1e-6 && Math.abs(a.max[i]! - b.max[i]!) < 1e-6);

/**
 * When an edit changes a part's outline in place (a stamp given another backing shape, a bigger
 * cutter), unlocked parts it now overlaps move the shortest way to a free spot on their plate.
 * The move is folded into that edit's undo step. Moves, undo, redo and loads never trigger it.
 */
/** The last fully evaluated document state, the baseline that later edits are compared with. */
let settled: { project: Project; results: Map<NodeId, NodeResult>; mark: object | undefined } | null = null;
/** What is known about new parts that have no place yet, for a design that is set aside and shown again. */
export const placingNow = () => ({ settled, loadedRoots, noPlaceYet, lastChange });
export function goOnPlacing(was: ReturnType<typeof placingNow>): void {
  ({ settled, loadedRoots, noPlaceYet, lastChange } = was);
}
let checking = false;
let recheck = false;

useApp.subscribe((s, prev) => {
  if (s.results !== prev.results) void settleAndMakeRoom();
});

/** Wait for the evaluation to finish (results arrive part by part), then compare with the baseline. */
async function settleAndMakeRoom(): Promise<void> {
  if (checking) {
    recheck = true;
    return;
  }
  checking = true;
  try {
    do {
      recheck = false;
      const ok = await kernel.whenIdle();
      if (!ok || !resultsAreCurrent()) continue;
      const p = docStore.project;
      const results = useApp.getState().results;
      if (!p.rootIds.every((id) => !p.nodes[id]?.visible || results.has(id))) continue;
      const base = settled;
      settled = { project: p, results, mark: docStore.historyMark() };
      if (base?.project !== p && lastChange === 'edit') {
        // No baseline yet (the first evaluation after a load): parts the load brought are not new.
        const added = p.rootIds.filter((id) => (base ? !base.project.nodes[id] : !loadedRoots.has(id)));
        // The moves join the edit's undo step only if it is the one step since the baseline; when more
        // happened (a rename before the first evaluation settled) they become a step of their own, so
        // undoing the later change never moves the parts back (review 2026-12-11).
        const own = docStore.stepsSince(base?.mark) === 1 ? undefined : true;
        const shown = p.rootIds.filter((id) => noPlaceYet.has(id) && p.nodes[id]!.visible && base?.project.nodes[id]?.visible === false);
        const loose = [...added.filter((id) => !handPlaced.has(id)), ...shown];
        const step = docStore.historyMark();
        for (const side of sidesOf(p)) {
          const v = onSide(p, side);
          // One undo step for both sides: the second joins the one the first made.
          const mine = docStore.historyMark() === step ? own : undefined;
          if (loose.some((id) => v.nodes[id]!.visible)) placeAdded(v, results, new Set(loose), mine);
          // Beside its stamp a cutter gives way; on plates of its own a cutter that grew is the one to make room for.
          else if (base) makeRoomAfterEdit(base, v, results, mine, side === 'cutters');
        }
      }
    } while (recheck);
  } finally {
    checking = false;
  }
}

function makeRoomAfterEdit(before: { project: Project; results: Map<NodeId, NodeResult> }, p: Project, results: Map<NodeId, NodeResult>, own?: true, followers = false): void {
  const had = docStore.project.printing.plates.length;
  // Anchors: parts the edit itself changed whose outline changed while they stayed in place.
  // Parts that changed only because they follow another (a cutter around its stamp) may move.
  const anchors = new Set<NodeId>();
  for (const id of p.rootIds) {
    const n = p.nodes[id], o = before.project.nodes[id];
    if (!n?.visible || !o || (n === o && !followers)) continue;
    if (n.transform !== o.transform && JSON.stringify(n.transform) !== JSON.stringify(o.transform)) continue;
    const nb = results.get(id)?.bounds, ob = before.results.get(id)?.bounds;
    if (nb && ob && !sameFootprint(nb, ob)) anchors.add(id);
  }
  if (!anchors.size) return;
  const g = geometryFor(p, usePrinting.getState().catalog);
  const parts = printedParts(p, results);
  const ex = extrudersFor(p, g, parts.flatMap(q => slotsOf(p,q.id)));
  const fps: PartFootprint[] = parts.map((q) => ({ id: q.id, min: [...q.bounds.min] as [number, number, number], max: [...q.bounds.max] as [number, number, number], extruders: ex }));
  const locked = new Set(parts.filter((q) => p.nodes[q.id]!.locked).map((q) => q.id));
  // What stands on a part stays on it, and moves with it.
  const groups = pilesBefore(fps, (id) => before.results.get(id)?.bounds ?? undefined);
  const r = makeRoomForPiles(g, groups, anchors, locked, { spacingMm: gapFor(p), edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, plateCount: p.printing.plates.length });
  const name = (id: NodeId) => `"${p.nodes[id]!.name}"`;
  if (!r.noRoom.length) {
    if (!r.moves.length) return;
    const moves = r.moves.map((m) => ({ id: m.id, transform: shifted(p.nodes[m.id]!.transform, m.dx, m.dy) }));
    if (run('Make room', () => commands.makeRoom(docStore, moves, undefined, own && { label: 'Make room' }))) toast(`Moved ${r.moves.map((m) => name(m.id)).join(', ')} to make room.`, 'info', 4000);
    return;
  }
  // No free spot nearby for some part: re-pack every unlocked part (the grown one included),
  // adding plates if needed, still folded into the same undo step.
  // Handles beside several filaments keep the plate of their own.
  const keep = new Set(new Set(parts.flatMap((q) => slotsOf(p, q.id)).map((s) => s?.id ?? null)).size > 1 ? plateHandlesOf(p) : []);
  const free = groups.filter((q) => !q.some((f) => locked.has(f.id) || keep.has(f.id)));
  const a = arrange(g, free.map(around), groups.filter((q) => !free.includes(q)).flat(), {
    spacingMm: gapFor(p),
    edgeMarginMm: printingDefaults.arrangeEdgeMarginMm,
    maxPlates: printingDefaults.maxPlates,
    plateCount: p.printing.plates.length,
  });
  if (a.noRoom.length || a.tooLarge.length) {
    toast(`${[...a.noRoom, ...a.tooLarge].map(name).join(', ')} now overlap${a.noRoom.length + a.tooLarge.length === 1 ? 's' : ''} another part and there is no free spot. Move it yourself, or make it smaller.`, 'warning', 8000);
    return;
  }
  const plates = [...docStore.project.printing.plates];
  for (let k = plates.length; k < a.plateCount; k++) plates.push({ id: newId('pl'), name: `Plate ${k + 1}` });
  const moves = together(a.moves, free).map((m) => ({ id: m.id, transform: shifted(p.nodes[m.id]!.transform, m.dx, m.dy) }));
  if (run('Make room', () => commands.makeRoom(docStore, moves, plates, own && { label: 'Make room' })))
    toast(plates.length > had ? `The parts no longer fit on one plate, so they are now on ${a.plateCount} plates.` : 'Moved the parts to make room.', 'info', 5000);
}

/**
 * Newly added parts (a cookie set, a duplicate, an import) that landed off the plate or on top of
 * other parts move to the nearest free spot on a plate, folded into the add's undo step. If no
 * plate has room, every unlocked part is re-packed (adding plates as needed).
 */
function placeAdded(p: Project, results: Map<NodeId, NodeResult>, added: ReadonlySet<NodeId>, own?: true): void {
  const had = docStore.project.printing.plates.length;
  const g = geometryFor(p, usePrinting.getState().catalog);
  const parts = printedParts(p, results);
  if (!parts.some((q) => added.has(q.id))) return;
  const inks = new Set(parts.flatMap((q) => slotsOf(p, q.id)).map((s) => s?.id ?? null)), handles = inks.size > 1 ? plateHandlesOf(p) : [];
  if (handles.some((id) => added.has(id) && !p.nodes[id]!.locked)) {
    placeWithHandles(p, results, g, parts, added, new Set(handles), own);
    return;
  }
  const ex = extrudersFor(p, g, parts.flatMap(q => slotsOf(p,q.id)));
  const fps: PartFootprint[] = parts.map((q) => ({ id: q.id, min: [...q.bounds.min] as [number, number, number], max: [...q.bounds.max] as [number, number, number], extruders: ex }));
  const locked = new Set(parts.filter((q) => p.nodes[q.id]!.locked).map((q) => q.id));
  const o = { spacingMm: gapFor(p), edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, plateCount: p.printing.plates.length };
  const r = placeParts(g, fps, added, locked, o);
  if (!r.noRoom.length) {
    if (!r.moves.length) return;
    const moves = r.moves.map((m) => ({ id: m.id, transform: shifted(p.nodes[m.id]!.transform, m.dx, m.dy) }));
    run('Place on the plate', () => commands.makeRoom(docStore, moves, undefined, own && { label: 'Place on the plate' }));
    return;
  }
  const movable = fps.filter((f) => !locked.has(f.id));
  const a = arrange(g, movable, fps.filter((f) => locked.has(f.id)), { ...o, maxPlates: printingDefaults.maxPlates });
  if (a.tooLarge.length) toast(`Too big for this printer: ${a.tooLarge.map((id) => `"${p.nodes[id]!.name}"`).join(', ')}.`, 'warning', 8000);
  const plates = [...docStore.project.printing.plates];
  for (let k = plates.length; k < a.plateCount; k++) plates.push({ id: newId('pl'), name: `Plate ${k + 1}` });
  const moves = a.moves.map((m) => ({ id: m.id, transform: shifted(p.nodes[m.id]!.transform, m.dx, m.dy) }));
  if (moves.length && run('Place on the plate', () => commands.makeRoom(docStore, moves, plates, own && { label: 'Place on the plate' })) && plates.length > had)
    toast(`The parts no longer fit on one plate, so they are now on ${a.plateCount} plates.`, 'info', 5000);
}

/** New parts with handles among them, in a design with more than one filament: the handles go to a plate of their own. */
function placeWithHandles(p: Project, results: Map<NodeId, NodeResult>, g: PlateGeometry, parts: readonly Printed[], added: ReadonlySet<NodeId>, handles: ReadonlySet<NodeId>, own?: true): void {
  const plates = [...docStore.project.printing.plates], had = plates.length;
  const v = { ...p, printing: { ...p.printing, plates } }, others = parts.filter((q) => !handles.has(q.id));
  const ex = extrudersFor(v, g, parts.flatMap((q) => slotsOf(v, q.id)));
  const locked = new Set(parts.filter((q) => v.nodes[q.id]!.locked).map((q) => q.id));
  const r = placeParts(g, others.map((q) => ({ id: q.id, min: [...q.bounds.min] as [number, number, number], max: [...q.bounds.max] as [number, number, number], extruders: ex })), added, locked, { spacingMm: gapFor(v), edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, plateCount: had });
  const isNew = (q: Printed) => handles.has(q.id) && added.has(q.id) && !locked.has(q.id);
  let moves: Arrangement['moves'];
  if (r.noRoom.length) {
    // No room for the new parts as they are: everything is laid out again.
    const a = planArrange(v, results);
    if (!a) return;
    tellUnplaced(v, a);
    moves = a.moves;
    addPlates(plates, a.plates.length);
  } else {
    const at = new Map(r.moves.map((m) => [m.id, m.plate]));
    const last = Math.max(-1, ...others.map((q) => at.get(q.id) ?? plateIndexOf(g, footprintRect(q.bounds), had)));
    const h = placeHandles(v, g, parts.filter(isNew), last, parts.filter((q) => handles.has(q.id) && !isNew(q)));
    tellUnplaced(v, { plates, moves: [], used: 0, noRoom: h.noRoom, tooLarge: h.tooLarge });
    moves = [...r.moves.map((m) => ({ id: m.id, transform: shifted(v.nodes[m.id]!.transform, m.dx, m.dy) })), ...h.moves];
    addPlates(plates, h.plateCount);
  }
  if (moves.length && run('Place on the plate', () => commands.makeRoom(docStore, moves, plates, own && { label: 'Place on the plate' })) && plates.length > had)
    toast('The handles are on a plate of their own, because this design has more than one filament.', 'info', 5000);
}

/** Frame one plate in the viewport. */
export function showPlate(k: number): void {
  usePrinting.setState({ activePlate: k });
  const g = geometryFor(docStore.project, usePrinting.getState().catalog);
  const cx = k * g.pitchMm;
  viewportRef.current?.fit({ min: [cx - g.widthMm / 2, -g.depthMm / 2, 0], max: [cx + g.widthMm / 2, g.depthMm / 2, 30] });
}

// Saved printers and custom filaments -------------------------------------------------

export async function savePrinter(name: string, setup: PrinterSetup, id?: string): Promise<void> {
  try {
    await library.putPrinter({ id: id ?? `pr_${crypto.randomUUID()}`, name: name.trim().slice(0, 120) || setup.modelName, setup });
    await refreshLibrary();
    toast(`Saved your printer as "${name}".`, 'success');
  } catch (e) {
    toast(didNotWork('Saving your printer', e), 'error');
  }
}

export async function deleteSavedPrinter(id: string): Promise<void> {
  await library.removePrinter(id);
  await refreshLibrary();
}

export async function saveCustomFilament(slot: Omit<FilamentSlot, 'id' | 'extruder'>): Promise<void> {
  try {
    await library.putFilament({ id: `cf_${crypto.randomUUID()}`, slot });
    await refreshLibrary();
  } catch (e) {
    toast(didNotWork('Saving your filament', e), 'error');
  }
}

export async function deleteCustomFilament(id: string): Promise<void> {
  await library.removeFilament(id);
  await refreshLibrary();
}

export { run as runPrinting };

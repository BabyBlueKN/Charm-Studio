/**
 * A complete Bambu Studio project from a Charm Studio project (spec §16): the chosen printer, process
 * and filament presets resolved from Bambu Studio's own preset files, every printed part as an
 * object on its plate, the print plan's per-object settings and height ranges, and the plates.
 */
import { needsFlexibleTool, colourByCode, filamentById, genericFilamentFor, genericPresetFor, presetFor, printerById, resolvePreset, sameSetting, settingOverrides, slotFor, toPrinter, type BambuCatalog, type PlateGeometry, type PresetData, type VendorPresetData } from '@charm-studio/catalog';
import { printingDefaults, quickPrintDefaults } from '@charm-studio/defaults';
import type { FilamentSlot, Project, SolidZone } from '@charm-studio/document';
import { fileRules, touchingOf, type FilePlatePlan, type PrintPlan } from '@charm-studio/printopt';
import { projectConfig, type FilamentInput } from './config';
import { writeBambu3mf, type Config, type ObjectInput, type PartInput, type PlateInput } from './writer';

import { BAMBU_STUDIO_VERSION } from './version';
import { addedBy, estimatePlates, outsideFilaments, worksOf, type PlateEstimate } from './estimate';
import { brimOfSettings, fitsHeight, isPrinted, startAt } from './finalJob';
import { boundsOf, notOnPlate } from './hold';
import { outsideNozzle } from './load';
import { needsOf, type FilamentNeed } from './needs';
import { purgeAmounts } from './purgeAmounts';
import { fillingOf, movedZones, SOLID_NAME, solidParts } from './solidRound';
import { excludedRects, mostAtOnce, placePrimeTower, sharedBed, TOWER_RESERVE_MM, towerSide, type Rect } from './tower';
import { keepGap, touchedHere, touchNumber, touchTypeOf, mixes } from './touchFilament';

/**
 * Prime tower footprint reserved when placing it. Bambu Studio sizes the real tower when slicing
 * (rib walls, purge volume, height); measured in its G-code for 20–26 mm tall cookie sets: 47 × 45
 * and 51 × 49 mm on the A1 (prime_tower_width 35), 44 × 43 mm on the X2D (width 60).
 */
export { TOWER_RESERVE_MM };
const TOWER_AUTO_BRIM_MM = 8;
export const TOWER_CLEARANCE_MM = 3;

export { BAMBU_STUDIO_VERSION };

export interface ExportIssue {
  towerFallback?: true;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface PartMesh {
  /** World positions (document coordinates, mm), xyz interleaved. */
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
  /** The filament each triangle is painted with (1 is the project's first), 0 for the part's own. */
  paint?: ArrayLike<number>;
  /** For a part of an opened file: the middle of its object, document coordinates. The points are measured from there. */
  origin?: readonly [number, number, number];
  /** As in `Mesh` of the writer. */
  marks?: ReadonlyMap<string, ReadonlyMap<number, string>>;
  mirrored?: boolean;
  /** Filaments that `marks` paint with. */
  within?: readonly number[];
}

export interface BambuExportInput {
  project: Pick<Project, 'name' | 'rootIds' | 'printing'> & { nodes: Readonly<Record<string, Pick<Project['nodes'][string], 'name' | 'filamentId'>>> };
  catalog: BambuCatalog;
  presets: PresetData;
  /** Values of the presets vendors publish; needed when the project uses one. */
  vendorPresets?: VendorPresetData | null;
  plan: PrintPlan;
  geometry: PlateGeometry;
  /** Plate index of every printed part (-1: on no plate). */
  plateOf: ReadonlyMap<string, number>;
  /** Exact-geometry export meshes of the printed parts. */
  meshes: ReadonlyMap<string, PartMesh>;
  /** More parts of an object, in the coordinates of its mesh (purge pieces). */
  extra?: ReadonlyMap<string, readonly PartInput[]>;
  /** Solid plastic round the threads and inserts of a part, where it stands in the design. */
  zones?: ReadonlyMap<string, readonly SolidZone[]>;
  /** What the main volume of an object is called, where not as the object. */
  volumeNames?: ReadonlyMap<string, string>;
  /** The brim of an object by points, for its kind "brim_ears": x, y, z and how far it reaches, where its mesh is. */
  brims?: ReadonlyMap<string, readonly (readonly [number, number, number, number])[]>;
  /** Plates printed one object after another, in the order of the project. Bambu Studio makes no prime tower there. */
  inTurn?: ReadonlySet<number>;
  /** The layers of an object where they are not even: height and thickness by turns, from its foot up. */
  profiles?: ReadonlyMap<string, string>;
  /** Project values that describe the fitted hotends; not print settings, so not listed as changes to a preset. */
  machineState?: Readonly<Record<string, string | readonly string[]>>;
  /** Checks and lays out all that a file needs, without writing it: `bytes` is empty. For looking at the plates before saving. */
  layoutOnly?: boolean;
  /** Written into the file as its description. */
  note?: string;
  /** Also says about how long each plate takes and what it weighs. */
  estimate?: boolean;
  /** Where a roll outside feeds the second nozzle: which filament that is, is chosen here for each plate, so that least is flushed. Else Bambu Studio chooses the nozzles. */
  chooseOutside?: boolean;
  /** With `chooseOutside`: the second nozzle prints nothing at all, also no contact layers of the support. */
  mainNozzleOnly?: boolean;
  /** Of an object, by its id, the filaments the second nozzle may not print. */
  mainOnly?: ReadonlyMap<string, readonly number[]>;
}

export interface FilamentUse {
  slot: number;
  name: string;
  preset: string;
  extruder: number | 'auto';
  custom: boolean;
  /** Where the settings come from, in one sentence. */
  settings: string;
}

/** What a file takes of one filament on all its plates, g; `of` is the filament as the project has it. */

export interface BambuExportSummary {
  printer: string;
  process: string;
  filaments: FilamentUse[];
  plates: { name: string; objects: string[] }[];
  objects: number;
  heightRanges: number;
  /** The height of a usual layer, mm. */
  layerMm: number;
  triangles: number;
  /** Threads and inserts with solid plastic round them. */
  solid?: number;
}

export type BambuExportResult =
  | { ok: true; bytes: Uint8Array; summary: BambuExportSummary; issues: ExportIssue[]; /** Of each plate; only when asked for. */ estimate?: PlateEstimate[]; /** With the estimate: each filament of the file, in its order. */ needs?: FilamentNeed[]; /** With the estimate: what each support of ours adds to its plate, by the part it is for (`PartInput.helps`). */ added?: ReadonlyMap<number, { seconds: number; grams: number }>; /** Of each plate, with `chooseOutside`: the filament from the roll outside. */ outside?: (number | null)[] }
  | { ok: false; issues: ExportIssue[] };

const COOKIE_ROLES: ReadonlySet<string> = new Set(['stamp', 'cutter', 'handle']);

/** The filament a file is made for when the project has none: PLA Tough+ for cookie parts (CURRENT_STANDARD, 16 December 2026), PLA Basic for anything else. */
export function filamentWhenNone(catalog: BambuCatalog, plan: Pick<PrintPlan, 'objects'>): FilamentSlot {
  const d = plan.objects.some((o) => COOKIE_ROLES.has(o.role)) ? printingDefaults.cookieFilament : printingDefaults.filament;
  const product = filamentById(catalog, d.productId)!;
  return { ...slotFor(product, colourByCode(product, d.colourCode) ?? null), id: '' };
}

/** Bambu Studio's plate grid: columns ≈ √n, plates 1.2 × their size apart, rows towards −Y. */
export function bambuPlateOrigin(index: number, count: number, widthMm: number, depthMm: number): [number, number] {
  const v = Math.sqrt(count);
  const r = Math.round(v);
  const cols = v > r ? r + 1 : r;
  const row = Math.floor(index / cols), col = index % cols;
  return [col * widthMm * 1.2, row === 0 ? 0 : -row * depthMm * 1.2];
}

const HELPER_KINDS = { modifier: 'modifier_part', negative: 'negative_part', blocker: 'support_blocker', enforcer: 'support_enforcer' } as const;
const FLOW = 'filament_max_volumetric_speed';
const BED_TEMP_KEYS = ['cool_plate_temp', 'eng_plate_temp', 'hot_plate_temp', 'textured_plate_temp', 'supertack_plate_temp'];

function filamentInput(cat: BambuCatalog, presets: PresetData, vendorPresets: VendorPresetData | null, machinePreset: string, slot: FilamentSlot, issues: ExportIssue[]): { input: FilamentInput; use: Omit<FilamentUse, 'slot'> } | null {
  const colour = slot.hex.toUpperCase();
  const extruder = slot.extruder === 'auto' ? 1 : slot.extruder + 1;
  const label = `${slot.name} ${slot.colourName}`.trim();
  if (!slot.custom) {
    // A filament without settings for this printer stops the export: another material's settings are never put in its place.
    const product = cat.filaments.find((f) => f.id === slot.productId);
    const own = product && presetFor(product, machinePreset);
    if (!own) {
      issues.push({ severity: 'error', message: product ? `${label}: there are no settings for ${machinePreset}.` : `${label} is not in the filament catalog.` });
      return null;
    }
    const s = own.settings;
    const use = { name: label, preset: own.name, extruder: slot.extruder, custom: false, settings: s?.sentence ?? 'Uses Bambu Lab\'s own settings for this filament.' };
    const base = resolvePreset(presets, 'filament', s?.base ?? own.name);
    // Bambu Studio has no system preset of this name, so it makes one for the project from the values in the file.
    if (s && s.kind !== 'studio')
      return { input: { preset: { ...base, ...settingOverrides(presets, vendorPresets, s) }, presetName: own.name, filamentId: '', colour, extruder, overrides: {} }, use };
    return { input: { preset: base, presetName: own.name, filamentId: String(base.filament_id ?? ''), colour, extruder, overrides: {} }, use };
  }
  const presetName = genericFilamentFor(presets, slot.type, machinePreset);
  if (!presetName) {
    issues.push({ severity: 'error', message: `${label}: Bambu Studio has no ${slot.type} profile for ${machinePreset}.` });
    return null;
  }
  const overrides: Config = {};
  const c = slot.custom;
  const mid = Math.round((c.nozzleTempC.min + c.nozzleTempC.max) / 2 / 5) * 5;
  overrides.filament_vendor = [slot.vendor];
  overrides.filament_type = [slot.type];
  overrides.filament_density = [String(c.densityGcm3)];
  // A flow that was taken from the general settings (a filament of the Inventory, W-71) is the general one of this nozzle: a fine one passes much less. One that someone wrote down counts as it is.
  const base = resolvePreset(presets, 'filament', presetName), here = genericPresetFor(cat, slot.type, machinePreset)?.maxVolumetricSpeedMm3S;
  const general = cat.bases.some((b) => b.family.startsWith('Generic ') && b.type === slot.type && b.presets.some((p) => p.maxVolumetricSpeedMm3S === c.maxVolumetricSpeedMm3S));
  overrides[FLOW] = [String(general && here ? Math.min(c.maxVolumetricSpeedMm3S, here) : c.maxVolumetricSpeedMm3S)];
  overrides.nozzle_temperature_range_low = [String(c.nozzleTempC.min)];
  overrides.nozzle_temperature_range_high = [String(c.nozzleTempC.max)];
  overrides.nozzle_temperature = [String(mid)];
  overrides.nozzle_temperature_initial_layer = [String(mid)];
  for (const k of BED_TEMP_KEYS) {
    overrides[k] = [String(c.bedTempC)];
    overrides[`${k}_initial_layer`] = [String(c.bedTempC)];
  }
  issues.push({ severity: 'info', message: `${slot.vendor} ${slot.name} (custom) is exported as "${presetName}" with its own temperatures (${mid} °C nozzle, ${c.bedTempC} °C bed), density and flow.` });
  return {
    input: { preset: base, presetName, filamentId: '', colour, extruder, overrides },
    use: { name: label, preset: presetName, extruder: slot.extruder, custom: true, settings: `Uses Bambu Studio's general ${slot.type} settings with your own temperatures and flow.` },
  };
}

/** What an opened file says about a plate, as Bambu Studio writes it. */
function aboutPlate(p: FilePlatePlan): Record<string, string> {
  return {
    ...(p.bed && { bed_type: p.bed }),
    ...(p.vase && { spiral_mode: 'true' }),
    ...(p.first && { first_layer_print_sequence: p.first.join(' ') }),
    ...(p.later && { other_layers_print_sequence: p.later.map((l) => [l.from, l.to, ...l.order].join(' ')).join(' '), other_layers_print_sequence_nums: String(p.later.length) }),
  };
}

/** What puts the rinsed out filament into a part. */
const RINSES = ['flush_into_infill', 'flush_into_objects'] as const;
/** The filaments some objects print with, painted ones too. */
function filamentsOf(objects: readonly ObjectInput[]): number[] {
  const out = new Set<number>();
  // Shapes that are printed with a part count as well. Of the helper shapes, only one that changes the filament inside it does.
  for (const o of objects.flatMap((x): Pick<ObjectInput, 'mesh' | 'filament' | 'ranges' | 'settings' | 'partSettings'>[] => [x, ...(x.extra ?? []).filter((e) => isPrinted(e) || e.kind === 'modifier_part').map((e) => ({ ...e, ranges: [] }))])) {
    const own = new Set<number>((o.mesh as PartMesh).within ?? []);
    let plain = !o.mesh.paint;
    for (let t = 0; t < (o.mesh.paint?.length ?? 0); t++) {
      const n = o.mesh.paint![t]!;
      if (n) own.add(n);
      else plain = true;
    }
    if (plain && o.filament > 0) own.add(o.filament);
    for (const n of touchingOf({ own: [...own].map(String), places: [o.settings, o.partSettings, ...o.ranges.map((r) => r.settings)], all: undefined, object: undefined }).prints) out.add(Number(n));
  }
  return [...out].sort((a, b) => a - b);
}

/** What Speed changes in a filament: small layers of a kind that takes it are not slowed down as much, and the nozzle lifts less. */
function quickFilament(cat: BambuCatalog, presets: PresetData, { strategy, machinePreset }: PrintPlan, slot: FilamentSlot, { preset, overrides }: FilamentInput): Config {
  if (strategy !== 'figure-speed') return {};
  const Q = quickPrintDefaults, of = (k: string): number => Number.parseFloat(String([overrides[k] ?? preset[k] ?? ''].flat()[0])), product = cat.filaments.find((f) => f.id === slot.productId)?.name ?? '';
  const own = of('filament_z_hop'), lift = Number.isFinite(own) ? own : Number.parseFloat(String([resolvePreset(presets, 'machine', machinePreset.name).z_hop ?? ''].flat()[0]));
  return { ...(Q.cool.products.includes(product) && of('slow_down_layer_time') > Q.cool.seconds && { slow_down_layer_time: [String(Q.cool.seconds)] }), ...(lift > Q.liftMm && { filament_z_hop: [String(Q.liftMm)] }) };
}

/** How long a layer in this filament needs to cool, s, and the slowest the nozzle goes for that, mm/s. Null: it is not slowed down, or its profile is not known. */
export function coolingOf({ catalog, presets, vendorPresets, plan }: Pick<BambuExportInput, 'catalog' | 'presets' | 'vendorPresets' | 'plan'>, slot: FilamentSlot): { seconds: number; slowestMmS: number } | null {
  const f = filamentInput(catalog, presets, vendorPresets ?? null, plan.machinePreset.name, slot, [])?.input, quick: Config = f ? quickFilament(catalog, presets, plan, slot, f) : {}, of = (k: string): number => Number.parseFloat(String([quick[k] ?? f?.overrides[k] ?? f?.preset[k] ?? 0].flat()[0]));
  return of('slow_down_for_layer_cooling') && of('slow_down_layer_time') > 0 && of('slow_down_min_speed') > 0 ? { seconds: of('slow_down_layer_time'), slowestMmS: of('slow_down_min_speed') } : null;
}

/** The helper shapes of a part's solid zones. An opened file has its points from the middle of the object. */
function solidOf({ zones, meshes, plan }: BambuExportInput, id: string, least: number): PartInput[] {
  const list = zones?.get(id), mesh = meshes.get(id);
  if (!list?.length || !mesh) return [];
  const [x, y, z] = mesh.origin ?? [0, 0, 0];
  return solidParts(mesh, movedZones(list, (p) => [p[0] - x, p[1] - y, p[2] - z]), { ...fillingOf(plan, id), least }).map((e) => ({ ...e, mesh: { ...e.mesh, positions: Float64Array.from(e.mesh.positions, (v, i) => v + [x, y, z][i % 3]!) } }));
}

export function buildBambuProject(inp: BambuExportInput): BambuExportResult {
  const { project, catalog, presets, plan, geometry } = inp;
  const issues: ExportIssue[] = [];
  const printer = project.printing.printer;
  if (!printer) return { ok: false, issues: [{ severity: 'error', message: 'Choose a printer before exporting a Bambu Studio project.' }] };
  const model = printerById(catalog, printer.modelId);
  if (!model) return { ok: false, issues: [{ severity: 'error', message: `Unknown printer ${printer.modelName}.` }] };
  const machineName = plan.machinePreset.name;

  // Filaments: every slot of the project, in order (Bambu filament n = slot n). Without any, the
  // one filament of `filamentWhenNone` is used and reported.
  const slots: FilamentSlot[] = project.printing.filaments.length
    ? project.printing.filaments
    : [filamentWhenNone(catalog, plan)];
  if (!project.printing.filaments.length) issues.push({ severity: 'warning', message: `The project has no filaments; exported with ${slots[0]!.name} (${slots[0]!.colourName}). Add filaments in the Printer dialog to choose.` });
  const fil: FilamentInput[] = [];
  const uses: FilamentUse[] = [];
  for (const s of slots) {
    const r = filamentInput(catalog, presets, inp.vendorPresets ?? null, machineName, s, issues);
    if (r) {
      Object.assign(r.input.overrides, quickFilament(catalog, presets, plan, s, r.input));
      // What an opened file changed in this filament goes on top of the filament's own settings.
      Object.assign(r.input.overrides, plan.fromFile?.filaments[s.id]);
      const most = plan.maxFlow?.[s.id], own = [r.input.overrides[FLOW] ?? r.input.preset[FLOW] ?? []].flat();
      if (most !== undefined && own.some((v) => Number(v) > most)) r.input.overrides[FLOW] = own.map((v) => String(Math.min(Number(v), most)));
      fil.push(r.input);
      uses.push({ slot: fil.length, ...r.use });
    }
  }
  if (issues.some((i) => i.severity === 'error')) return { ok: false, issues };

  // Objects, on their plates.
  const planById = new Map(plan.objects.map((o) => [o.id, o]));
  // Settings that came with an opened file: its objects of several parts are one object again.
  const file = plan.fromFile;
  const inTurn = inp.inTurn ?? (file?.inTurn.length ? new Set(file.inTurn) : undefined);
  const noTower = plan.globalSettings.enable_prime_tower === '0';
  const partOf = new Map((file?.partOf ?? []).filter(([id, main]) => inp.meshes.has(id) && inp.meshes.has(main) && inp.plateOf.get(id) === inp.plateOf.get(main)));
  const copyOf = new Map(file?.copyOf), firsts = new Map<string, number>();
  /** Filaments that begin at a height, by plate. */
  const later = (k: number) => (file?.plates[k]?.events ?? []).flatMap((e) => (e.kind === 'filament' ? [e.filament] : []));
  const filamentOf = (id: string): number => {
    const own = project.nodes[id]!.filamentId, i = own ? project.printing.filaments.findIndex((f) => f.id === own) : -1;
    return i >= 0 ? i + 1 : 1;
  };
  const processPreset = resolvePreset(presets, 'process', plan.process.name);
  const objects: ObjectInput[] = [];
  const objectPlate: number[] = [], ids: string[] = [];
  const footprints: Rect[] = [];
  const plateCount = project.printing.plates.length;
  let triangles = 0;
  for (const id of project.rootIds) {
    const node = project.nodes[id];
    const mesh = inp.meshes.get(id);
    if (!node || !mesh || partOf.has(id)) continue;
    const k = inp.plateOf.get(id) ?? -1;
    if (k < 0 || k >= plateCount) {
      issues.push({ severity: 'error', message: `"${node.name}" is not on a plate. Move it onto a plate or use Arrange.` });
      continue;
    }
    const members = project.rootIds.filter((m) => partOf.get(m) === id);
    const helpers = mesh.origin ? (file?.helpers ?? []).filter((h) => h.main === id && inp.meshes.has(`${id}/${h.id}`)) : [];
    const copy = firsts.get(copyOf.get(id) ?? '');
    const [ox, oy, oz] = mesh.origin ?? [0, 0, 0];
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const { positions } of [mesh, ...members.map((m) => inp.meshes.get(m)!)]) for (let i = 0; i < positions.length / 3; i++) {
      const x = positions[3 * i]! + ox, y = positions[3 * i + 1]! + oy, z = positions[3 * i + 2]! + oz;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
    }
    // The lowest solid part stands on the plate: the foot of a support may reach below the main part.
    if (!mesh.origin) for (const e of inp.extra?.get(id) ?? []) if (isPrinted(e)) for (let i = 2; i < e.mesh.positions.length; i += 3) z0 = Math.min(z0, e.mesh.positions[i]!);
    // An object of an opened file keeps its own frame, so what belongs to places on it still fits.
    const [cx, cy, cz] = mesh.origin ?? [(x0 + x1) / 2, (y0 + y1) / 2, z0];
    const moved = (positions: ArrayLike<number>) => {
      if (mesh.origin) return positions;
      const out = new Float64Array(positions.length);
      for (let i = 0; i < positions.length; i += 3) {
        out[i] = positions[i]! - cx;
        out[i + 1] = positions[i + 1]! - cy;
        out[i + 2] = positions[i + 2]! - z0;
      }
      return out;
    };
    const local = moved(mesh.positions);
    const asWritten = (m: PartMesh, positions: ArrayLike<number>) => ({ positions, indices: m.indices, ...(m.paint && { paint: m.paint }), ...(m.marks && { marks: m.marks }), ...(m.within && { within: m.within }), ...(m.mirrored && { mirrored: true }) });
    const [px, py] = toPrinter(geometry, k, cx, cy);
    const [gx, gy] = bambuPlateOrigin(k, plateCount, geometry.widthMm, geometry.depthMm);
    const po = planById.get(id);
    const here = (e: PartInput): PartInput => ({ ...e, mesh: { ...e.mesh, positions: Float64Array.from(e.mesh.positions, (v, i) => v - [cx, cy, z0][i % 3]!) } });
    // The least of the fillings that places in it have by hand, %.
    const least = Math.min(100, ...[...(inp.extra?.get(id) ?? []), ...helpers].map((e) => Number.parseFloat(String([e.settings.sparse_infill_density ?? ''].flat()[0]))).filter(Number.isFinite));
    const extra = [
      ...(inp.extra?.get(id) ?? []).map(here),
      ...members.map((m): PartInput => {
        const own = inp.meshes.get(m)!;
        return { name: project.nodes[m]!.name, mesh: asWritten(own, moved(own.positions)), filament: filamentOf(m), settings: planById.get(m)?.partSettings ?? {} };
      }),
      ...helpers.map((h): PartInput => ({ name: project.nodes[h.id]!.name, mesh: asWritten(inp.meshes.get(`${id}/${h.id}`)!, inp.meshes.get(`${id}/${h.id}`)!.positions), filament: h.filament, settings: h.settings, kind: HELPER_KINDS[h.kind] })),
      // Round a thread it is always solid, so that comes last and wins.
      ...[id, ...members].flatMap((m) => solidOf(inp, m, least)).map(here),
    ];
    if (!po) issues.push({ severity: 'warning', message: `"${node.name}" has no print plan; it uses the project's process settings.` });
    objects.push({
      name: node.name,
      mesh: asWritten(mesh, local),
      position: [px + gx, py + gy, mesh.origin ? cz : 0],
      filament: filamentOf(id),
      settings: po ? po.settings : {},
      ranges: po ? po.ranges.map((r) => ({ minZ: r.minZ, maxZ: r.maxZ, settings: r.settings })) : [],
      ...(po?.partSettings && { partSettings: po.partSettings }),
      ...(extra.length && { extra }),
      ...(inp.volumeNames?.has(id) && { volumeName: inp.volumeNames.get(id)! }),
      ...(copy !== undefined && { copyOf: copy }),
      ...(mesh.origin && file?.layers[id] ? { layers: file.layers[id] } : inp.profiles?.has(id) && { layers: inp.profiles.get(id)! }),
      ...(mesh.origin && file?.ears[id] ? { ears: file.ears[id] } : inp.brims?.has(id) && { ears: inp.brims.get(id)!.map(([x, y, z, r]) => [x - cx, y - cy, z - z0, r] as const) }),
    });
    if (copy === undefined) firsts.set(id, objects.length - 1);
    objectPlate.push(k);
    ids.push(id);
    const [mx, my] = mesh.origin ? toPrinter(geometry, k, (x0 + x1) / 2, (y0 + y1) / 2) : [px, py];
    // With all that is printed in it and its brim: the tower stands beside all of that.
    const all = boundsOf([mesh, ...members.map((m) => inp.meshes.get(m)!), ...(inp.extra?.get(id) ?? []).filter(isPrinted).map((e) => e.mesh)]), brim = brimOfSettings(po?.settings, plan.globalSettings, processPreset), left = mx - (x0 + x1) / 2, front = my - (y0 + y1) / 2;
    const points = inp.brims?.get(id) ?? [], from = (k: 0 | 1): number => points.reduce((n, p) => Math.min(n, p[k] - p[3]), all.lo[k]! - brim), upTo = (k: 0 | 1): number => points.reduce((n, p) => Math.max(n, p[k] + p[3]), all.hi[k]! + brim);
    footprints.push({ x0: from(0) + ox + left, y0: from(1) + oy + front, x1: upTo(0) + ox + left, y1: upTo(1) + oy + front });
    const profile = inp.profiles?.get(id);
    if (profile !== undefined && !fitsHeight(profile, all.hi[2]! - all.lo[2]!)) issues.push({ severity: 'error', message: `The layers of "${node.name}" do not fit its height. Turn off "Layers follow the shape" for now.` });
    for (const m of [mesh, ...members.map((x) => inp.meshes.get(x)!)]) triangles += m.indices.length / 3;
  }
  // The slicer leaves out what is under the plate without a word, and refuses what is over its edge, so both are looked at here.
  const off = notOnPlate(objects.map((o, i) => {
    const k = objectPlate[i]!, [gx, gy] = bambuPlateOrigin(k, plateCount, geometry.widthMm, geometry.depthMm);
    return { name: o.name, plate: k + 1, at: [o.position[0] - gx, o.position[1] - gy, o.position[2]] as const, pieces: [{ name: o.name, positions: o.mesh.positions }, ...(o.extra ?? []).filter(isPrinted).map((e) => ({ name: `${o.name}, ${e.name}`, positions: e.mesh.positions }))] };
  }), geometry), WHERE = { air: 'would start in the air on', under: 'would lie under', cut: 'would lie partly under', edge: 'reaches over the edge of' } as const;
  // An opened file stays as its maker laid it, sunk into the plate on purpose or not: it is said, never moved or refused.
  for (const s of off) issues.push({ severity: file ? 'warning' : 'error', message: s.why === 'tall' ? `"${s.name}" reaches ${Number(s.heightMm!.toFixed(6))} mm above plate ${s.plate}. This printer can print up to ${geometry.heightMm} mm tall.` : `"${s.name}" ${WHERE[s.why]} plate ${s.plate}${s.why === 'under' || s.why === 'cut' ? ' and not be printed whole' : ''}.` });
  if (off.length && !file) return { ok: false, issues };
  // Support never lies against the same material without a gap. An opened file keeps what its maker chose, but only for parts that are exactly as they were opened.
  // Only a whole design has an opened file in its plan.
  const settings = { ...plan.globalSettings }, types = slots.map(touchTypeOf), rules = file && project.printing.fromFile ? fileRules(project as Project, plan, inp.plateOf) : null, looked = objects.filter((_, i) => !rules || rules.again.has(ids[i]!));
  for (const o of looked) { o.settings = { ...o.settings }; o.ranges = o.ranges.map((r) => ({ ...r, settings: { ...r.settings } })); }
  const gapBack = keepGap(settings, looked.map((o) => ({ settings: o.settings, ranges: o.ranges, inks: [...filamentsOf([o]), ...later(objectPlate[objects.indexOf(o)]!)] })), processPreset, types, looked.length < objects.length);
  if (file && gapBack) issues.push({ severity: 'warning', message: project.printing.fromFile?.types ? `Materials or supports were changed after ${project.printing.fromFile.name} was opened, and support without a gap could stick to the part now. The usual gap was put back.` : `This design does not remember the materials ${project.printing.fromFile?.name ?? 'the file'} was opened with, and support without a gap could stick to the part. The usual gap was put back.` });
  /** The filament of the support, where it is another one, prints on this plate too. */
  const touching = (on: readonly ObjectInput[]): number[] => (!file && touchedHere(on, { ...processPreset, ...settings }) ? [touchNumber(settings)] : []);
  // A plate with more than one filament gets a prime tower, and Bambu Studio then refuses to slice
  // unless all its objects have the same layer heights (plan with primeTowerGroups to get that).
  for (let k = 0; k < project.printing.plates.length; k++) {
    const on = objects.filter((_, i) => objectPlate[i] === k);
    const inks = new Set([...filamentsOf(on), ...touching(on), ...later(k)]);
    const special = model.tools?.flexibleOnly ?? [];
    if ([...inks].filter((n) => slots[n - 1] && needsFlexibleTool(model, catalog, slots[n - 1]!)).length > special.length) {
      issues.push({ severity: 'error', message: `The ${model.name} takes only ${special.length === 1 ? 'one roll' : `${special.length} rolls`} of ${model.tools!.flexibleMm} mm filament per plate, in tool ${special.join(' and ')}.` });
    }
    if (inTurn?.has(k) || inks.size < 2) continue;
    // Without a tower every part may have its own layers.
    if (noTower) continue;
    if (file) {
      // The file may have been sliced like this, so it is saved, and the user is told what to expect. Only heights count: a range may also just have more walls.
      const heights = (o: (typeof on)[number]) => {
        const base = Number(o.settings.layer_height ?? plan.structuralLayerMm);
        return JSON.stringify([o.layers ?? '', base, o.ranges.filter((r) => r.settings.layer_height !== undefined && Number(r.settings.layer_height) !== base).map((r) => [r.minZ, r.maxZ, Number(r.settings.layer_height)])]);
      };
      const other = on.find((o) => heights(o) !== heights(on[0]!));
      if (other) issues.push({ severity: 'warning', message: `${project.printing.plates[k]!.name} uses more than one filament, and "${on[0]!.name}" and "${other.name}" have different layer heights. Bambu Studio may refuse to slice that while it prints a prime tower. Put them on plates of their own if it does.` });
      continue;
    }
    const layering = (o: (typeof on)[number]) => JSON.stringify([o.settings.layer_height ?? null, o.ranges.map((r) => [r.minZ, r.settings.layer_height])]);
    const tallest = on.reduce((a, b) => (b.ranges.at(-1)?.maxZ ?? 0) > (a.ranges.at(-1)?.maxZ ?? 0) ? b : a);
    const ref = JSON.parse(layering(tallest)) as [unknown, [number, unknown][]];
    for (const o of on) {
      const mine = JSON.parse(layering(o)) as [unknown, [number, unknown][]];
      const prefix = ref[1].slice(0, mine[1].length);
      if (JSON.stringify(mine[0]) !== JSON.stringify(ref[0]) || JSON.stringify(mine[1]) !== JSON.stringify(prefix))
        issues.push({ severity: 'error', message: `${project.printing.plates[k]!.name} uses more than one filament, so Bambu Studio adds a prime tower and needs every part on it to share the same layer heights, but "${o.name}" and "${tallest.name}" differ.` });
    }
  }
  if (objects.length === 0 && !issues.some((i) => i.severity === 'error')) issues.push({ severity: 'error', message: 'Nothing to export: the project has no visible solid parts.' });
  if (issues.some((i) => i.severity === 'error')) return { ok: false, issues };

  const autoMap = slots.some((s) => s.extruder === 'auto') && model.extruders.length > 1;
  const plates: PlateInput[] = project.printing.plates.map((pl, k) => ({
    name: pl.name,
    objects: objectPlate.flatMap((p, i) => (p === k ? [i] : [])),
    filamentMapMode: file?.plates[k]?.mapMode ?? (autoMap ? 'Auto For Flush' : 'Manual'),
    filamentMaps: file?.plates[k]?.maps ?? fil.map((f) => f.extruder),
    ...(file?.plates[k] && { more: aboutPlate(file.plates[k]) }),
    ...(inTurn && { printSequence: inTurn.has(k) ? 'by object' as const : 'by layer' as const }),
  }));

  const projectSettings = projectConfig({
    machine: resolvePreset(presets, 'machine', machineName),
    machineName,
    process: processPreset,
    processName: plan.process.name,
    // From an opened file come all its settings; one that is as the profile has it is not a change.
    processOverrides: file ? Object.fromEntries(Object.entries(settings).filter(([k, v]) => !sameSetting(v, processPreset[k]) && String(v) !== `${String(processPreset[k])}%`)) : settings,
    filaments: fil,
    bedType: printer.bedType,
    bambuVersion: BAMBU_STUDIO_VERSION,
  });
  // Code of a file's own, which the user turned on. Listed as a change, so Bambu Studio says so too.
  const changed = projectSettings.different_settings_to_system as string[];
  if (file?.standard.length) changed[0] = changed[0]!.split(';').filter((k) => !file.standard.includes(k)).join(';');
  // Always said, or Bambu Studio takes 0: as an opened file has it, else, and where that says 0, worked out from the colours and materials. One filament alone is never changed.
  if (fil.length > 1) {
    const own = purgeAmounts(fil.map((f) => ({ hex: f.colour, type: String([f.overrides.filament_type ?? f.preset.filament_type ?? ''].flat()[0]), support: String([f.overrides.filament_is_support ?? f.preset.filament_is_support ?? '0'].flat()[0]) === '1' })), model.extruders.length);
    projectSettings.flush_volumes_matrix = file?.flush ? file.flush.matrix.map((v, k) => (Number(v) > 0 ? v : own[k] ?? v)) : own;
    projectSettings.flush_multiplier = file?.flush?.multiplier ? file.flush.multiplier.map((v) => (Number(v) > 0 ? v : '1')) : model.extruders.map(() => '1');
  }
  for (const [k, v] of Object.entries(file?.code ?? {})) {
    projectSettings[k] = v;
    const at = changed.length - 1;
    changed[at] = [...changed[at]!.split(';').filter(Boolean), k].sort().join(';');
  }
  for (const [k, v] of Object.entries(inp.machineState ?? {})) projectSettings[k] = typeof v === 'string' ? v : [...v];
  // An opened file has its lists with the first layer it had; that may have been changed here.
  for (const o of objects) if (o.layers) o.layers = startAt(o.layers, Number(projectSettings.initial_layer_print_height));
  plates.forEach((p, k) => {
    // The pause is the printer's own, never text of the file.
    const pause = String(projectSettings.machine_pause_gcode || 'M400 U1');
    const events = file?.plates[k]?.events?.map((e) => (e.kind === 'pause' ? { z: e.z, type: 1 as const, filament: 1, colour: '', extra: '', code: pause }
      : e.kind === 'filament' ? { z: e.z, type: 2 as const, filament: e.filament, colour: slots[e.filament - 1]!.hex, extra: '', code: 'tool_change' }
        : { z: e.z, type: 4 as const, filament: 1, colour: '', extra: e.code, code: e.code }));
    if (events?.length) p.events = events;
  });
  // Prime tower position on every plate (Bambu Studio adds one where a plate uses several filaments).
  const str = (k: string) => String(projectSettings[k] ?? '');
  const list = (k: string) => { const v = projectSettings[k]; return Array.isArray(v) ? v : v ? String(v).split(',') : []; };
  const bed = sharedBed(list('printable_area'), (Array.isArray(projectSettings.extruder_printable_area) ? projectSettings.extruder_printable_area : []).filter((s) => s.trim()));
  const [fx, fy] = (str('default_wipe_tower_pos') || '0.644x0.977').split(/[x,]/).map(Number);
  const towerW = Number.parseFloat(str('prime_tower_width')) || 35;
  const brim = Number.parseFloat(str('prime_tower_brim_width'));
  const towerX: string[] = [], towerY: string[] = [];
  for (let k = 0; k < plates.length; k++) {
    const pf = footprints.filter((_, i) => objectPlate[i] === k);
    const here = objects.filter((_, i) => objectPlate[i] === k), multi = !noTower && !inTurn?.has(k) && new Set([...filamentsOf(here), ...touching(here), ...later(k)]).size > 1;
    const def: [number, number] = bed ? [bed.x0 + (fx ?? 0.644) * (bed.x1 - bed.x0), bed.y0 + (fy ?? 0.977) * (bed.y1 - bed.y0)] : [15, 220];
    const own = file?.plates[k]?.tower;
    let pos: [number, number] | null = own ? [...own] : def;
    if (bed && !own) {
      // Bambu sizes the tower from the purge volumes and the tallest part; reserve a conservative square.
      const size = { w: Math.max(towerW, TOWER_RESERVE_MM), d: Math.max(towerW, TOWER_RESERVE_MM) };
      const on = objects.filter((_, i) => objectPlate[i] === k), usual = Number(projectSettings.layer_height), thin = Math.min(...on.flatMap((o) => [Number(o.settings.layer_height ?? usual), ...o.ranges.map((r) => Number(r.settings.layer_height ?? usual))]).filter((h) => h > 0)), changeMm3 = Math.max(30, ...list('filament_prime_volume').map(Number).filter((v) => v > 0));
      const needs = multi ? Math.max(size.w, towerSide(mostAtOnce(on.flatMap((o) => [o, ...(o.extra ?? []).filter(isPrinted)].map((e) => ({ filament: e.filament, mesh: e.mesh, ...(!file && { low: 0 }) })))), thin, changeMm3)) : size.w, placed = (side: number) => placePrimeTower({ bed, excluded: excludedRects(list('bed_exclude_area')), parts: pf, size: { w: side, d: side }, margin: (brim >= 0 ? brim : TOWER_AUTO_BRIM_MM) + TOWER_CLEARANCE_MM, preferred: def });
      // Where the room for all of it is not there, the usual one often does: what is printed inside a part needs no tower.
      pos = placed(needs) ?? placed(size.w);
      if (!pos && multi) issues.push({ severity: 'error', message: `${plates[k]!.name} uses more than one filament, so Bambu Studio needs room for a prime tower (about ${Math.round(size.w)} × ${Math.round(size.d)} mm), and the parts leave none. Move some parts to another plate.` });
      pos ??= def;
    }
    towerX.push(String(Math.round(pos[0] * 1000) / 1000));
    towerY.push(String(Math.round(pos[1] * 1000) / 1000));
  }
  projectSettings.wipe_tower_x = towerX;
  projectSettings.wipe_tower_y = towerY;
  if (issues.some((i) => i.severity === 'error')) return { ok: false, issues };
  // What a filament can flow with the second nozzle stands in the same list, at the kind of nozzle that is there.
  const listed = (k: string): readonly string[] => { const v = projectSettings[k]; return Array.isArray(v) ? v : []; }, kindOfSecond = listed('print_extruder_variant')[listed('print_extruder_id').indexOf('2')];
  const secondFlow = (i: number): number | undefined => { const at = kindOfSecond === undefined ? -1 : listed('filament_self_index').findIndex((n, k) => Number(n) === i + 1 && listed('filament_extruder_variant')[k] === kindOfSecond), v = Number.parseFloat(listed(FLOW)[at] ?? ''); return v > 0 ? v : undefined; };
  const forEstimate = { objects, plates, settings: projectSettings, filaments: fil.map((f, i) => { const of = (k: string, or: number): number => { const v = Number.parseFloat(String([f.overrides[k] ?? f.preset[k] ?? or].flat()[0])); return Number.isFinite(v) ? v : or; }; return { hex: f.colour, gramsPerCm3: of('filament_density', 1.24), flow: of(FLOW, 12), secondFlow: secondFlow(i), coolSeconds: of('slow_down_for_layer_cooling', 1) ? of('slow_down_layer_time', 0) : 0, primeMm3: of('filament_prime_volume', 30) }; }) };
  const second = inp.chooseOutside && autoMap ? outsideNozzle(model) : null, works = inp.estimate || second !== null ? worksOf(forEstimate) : undefined;
  let outside: (number | null)[] | undefined;
  if (second !== null) {
    outside = inp.mainNozzleOnly ? plates.map(() => null) : outsideFilaments(plates, forEstimate.filaments, works!, projectSettings, plates.map((_, k) => new Set([...(inp.mainOnly ?? [])].flatMap(([id, all]) => (inp.plateOf.get(id) === k ? all : [])))), objects);
    // Where it may be used and the parts leave it free, it prints the layers they lie on: nothing is flushed then, and the two materials never share a nozzle.
    plates.forEach((p, k) => { const on = p.objects.map((i) => objects[i]!), [touch] = touching(on); if (touch && !filamentsOf(on).includes(touch) && !inp.mainNozzleOnly && filamentsOf(on).length === 1) outside![k] = touch; });
    plates.forEach((p, k) => { p.filamentMapMode = 'Manual'; p.filamentMaps = fil.map((_, i) => (outside![k] === i + 1 ? second + 1 : 1)); });
    // What the project says for all its plates is what the first one has.
    projectSettings.filament_map = plates[0]!.filamentMaps!.map(String);
  }
  // What is rinsed out where two materials share a nozzle is a mix of both, and that makes a part weak: there it never goes inside one. For an opened file its rules say where.
  plates.forEach((p, k) => {
    const on = p.objects.map((i) => objects[i]!), said = rules?.rinse[k], shared = [...filamentsOf(on), ...touching(on)].filter((n) => n !== outside?.[k]);
    // With a nozzle for each filament none of them share one.
    if (rules ? said && !said.kept : !model.tools && mixes(shared.map((n) => types[n - 1] ?? ''))) for (const o of on) for (const key of RINSES) if (String(o.settings[key] ?? settings[key] ?? '0') === '1') o.settings = { ...o.settings, [key]: '0' };
  });
  const bytes = inp.layoutOnly ? new Uint8Array() : writeBambu3mf({ objects, plates, projectSettings, bambuVersion: BAMBU_STUDIO_VERSION, title: project.name, ...(inp.note && { note: inp.note }) });
  if (plates.some((p) => p.objects.length === 0)) issues.push({ severity: 'info', message: 'Empty plates are kept, as in the project.' });
  const estimate = inp.estimate && estimatePlates(forEstimate, works), added = estimate ? addedBy(forEstimate, works!, estimate) : null;
  const solid = objects.reduce((n, o) => n + (o.extra ?? []).filter((e) => e.name === SOLID_NAME).length, 0);
  return {
    ok: true,
    bytes,
    issues,
    summary: {
      printer: machineName,
      process: plan.process.name,
      filaments: uses,
      plates: plates.map((p) => ({ name: p.name, objects: p.objects.map((i) => objects[i]!.name) })),
      objects: objects.length,
      heightRanges: objects.reduce((n, o) => n + o.ranges.length, 0),
      layerMm: Number(projectSettings.layer_height) || plan.structuralLayerMm,
      triangles,
      ...(solid && { solid }),
    },
    ...(outside && { outside }),
    ...(estimate && { estimate, needs: needsOf(slots, estimate) }),
    ...(added?.size && { added }),
  };
}

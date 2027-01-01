/**
 * Optimisation strategies (spec §15.2–15.4, §16.2): turn feature regions into Bambu Studio
 * settings. Every value comes from a Bambu Studio process preset for the chosen printer and nozzle;
 * the strategy only decides which preset applies where, and aligns layer boundaries to the
 * geometry so the top of the backing, the engraving floor, the handle recess and the blade start on
 * a layer boundary.
 */
import type { FileHelper } from '@charm-studio/document';
import { printOptDefaults, quickPrintDefaults } from '@charm-studio/defaults';
import type { BambuCatalog, MachinePreset, PrinterModel, ProcessPreset } from '@charm-studio/catalog';
import { checkSetup } from '@charm-studio/catalog';
import type { CustomStrategy, PrinterSetup, Project, StrategyKind } from '@charm-studio/document';
import { FEATURE_LABELS, type FeatureKind, type FeatureRegion, type ObjectFeatures, type RegionClass } from './features';

export type { CustomStrategy, StrategyKind };

export const STRATEGIES: { kind: StrategyKind; name: string; description: string }[] = [
  { kind: 'intelligent', name: 'Intelligent Cookie Cutter', description: 'Fast settings for backings, walls, lips and handles; fine layers and careful walls for raised detail, engravings, the cutter blade and fitting surfaces.' },
  { kind: 'balanced', name: 'Balanced', description: "The printer's standard Bambu Studio profile everywhere." },
  { kind: 'max-speed', name: 'Maximum Speed', description: 'The coarsest Bambu Studio profile everywhere. Fine detail will suffer.' },
  { kind: 'max-detail', name: 'Maximum Detail', description: 'The finest High Quality profile everywhere, with finer slicing. Slowest.' },
  { kind: 'custom', name: 'Custom', description: 'Intelligent Cookie Cutter with your own structural and precision layer heights.' },
];

export type Settings = Record<string, string | string[]>;

export interface PlanRange {
  minZ: number;
  maxZ: number;
  kind: FeatureKind;
  cls: RegionClass;
  layerHeightMm: number;
  layers: number;
  /** Settings for this Z range (only values that differ from the object's). */
  settings: Settings;
}

export interface PlanObject {
  id: string;
  name: string;
  role: ObjectFeatures['role'];
  heightMm: number;
  layerHeightMm: number;
  /** Per-object settings (only values that differ from the project process). */
  settings: Settings;
  ranges: PlanRange[];
  note: string | null;
  /** The part prints by the standard's own recipe for it, not by the plan's. */
  recipe?: 'cutter' | 'handle';
  /** For this part alone, where several parts are one object (settings from a file). */
  partSettings?: Settings;
}

export interface NozzlePlan {
  /** What the spec asks for on two-nozzle printers (spec §15.4). */
  desired: { feature: string; nozzleMm: number }[];
  supported: boolean;
  message: string;
  /** Closest reliable alternatives offered to the user. */
  alternatives: string[];
}

export interface PrintPlan {
  strategy: StrategyKind;
  machinePreset: MachinePreset;
  /** Project-wide process preset. */
  process: ProcessPreset;
  /** Project-wide changes to that preset. */
  globalSettings: Settings;
  structural: ProcessPreset;
  precision: ProcessPreset;
  structuralLayerMm: number;
  precisionLayerMm: number;
  objects: PlanObject[];
  nozzle: NozzlePlan | null;
  notes: string[];
  /** What a figure's profile does by itself, by the names of this app, for the page to show. */
  usual?: Readonly<Record<string, string>>;
  /** The most plastic a filament may push out in a second, mm³, by slot id. A lower limit of the filament itself stays. */
  maxFlow?: Readonly<Record<string, number>>;
  /** Set when the settings come from an opened file (fromFile.ts). */
  fromFile?: FilePlan;
}

/** What a plan from a file needs beyond settings for each part. */
export interface FilePlan {
  /** What the user should know: what no longer fits, and what the file will carry. */
  warnings: string[];
  /** Parts saved inside the object of another part: [part, that other part]. */
  partOf: [string, string][];
  /** Plates printed one part after another. */
  inTurn: number[];
  /** Changes to filaments, by slot id. */
  filaments: Record<string, Settings>;
  /** Code the user turned on. */
  code: Settings;
  /** Changed settings the file holds without calling them changes. */
  standard: string[];
  /** Objects saved as another copy of one before them: [first part of this object, first part of that one]. */
  copyOf: [string, string][];
  /** Helper shapes of an object: [helper, first part of the object]. */
  helpers: { id: string; main: string; kind: FileHelper; filament: number; settings: Settings }[];
  /** By the first part of an object: heights and thicknesses in turn, mm, with ";" between them. */
  layers: Record<string, string>;
  /** Brim ears, by the first part of an object: x, y, z and radius from the middle of the object, mm. */
  ears: Record<string, readonly (readonly [number, number, number, number])[]>;
  /** By place of the plate. Filaments and nozzles are numbers from 1. */
  plates: FilePlatePlan[];
  flush: { matrix: string[]; multiplier?: string[] } | null;
}

export interface FilePlatePlan {
  bed?: string;
  vase?: true;
  tower?: readonly [number, number];
  mapMode?: string;
  maps?: number[];
  first?: number[];
  later?: { from: number; to: number; order: number[] }[];
  /** A pause, filament `filament` from here on, or code. */
  events?: { z: number; kind: 'pause' | 'filament' | 'code'; filament: number; code: string }[];
}

export type PlanResult = { ok: true; plan: PrintPlan } | { ok: false; error: string };

/** Region keys copied from the precision preset into precision ranges. */
const PRECISION_KEYS = [
  'outer_wall_speed',
  'inner_wall_speed',
  'small_perimeter_speed',
  'small_perimeter_threshold',
  'top_surface_speed',
  'gap_infill_speed',
  'internal_solid_infill_speed',
  'outer_wall_line_width',
  'inner_wall_line_width',
  'top_surface_line_width',
  'internal_solid_infill_line_width',
] as const;
/** Region keys copied into dimensional ranges: careful walls, structural layers. */
const DIMENSIONAL_KEYS = ['outer_wall_speed', 'inner_wall_speed', 'small_perimeter_speed'] as const;

const EPS = 1e-6;
const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
/** Layer heights keep 9 decimals so whole layers land on each boundary (to 1e-8 mm over hundreds of layers). */
const round9 = (x: number) => Math.round(x * 1e9) / 1e9;
const same = (a: string | string[] | undefined, b: string | string[] | undefined) => JSON.stringify(a) === JSON.stringify(b);
const isHq = (p: ProcessPreset) => /High Quality/i.test(p.name);
const firstLayer = (p: ProcessPreset) => Number.parseFloat(String(p.settings.initial_layer_print_height ?? p.layerHeightMm));

function diff(from: Settings, keys: readonly string[], base: Settings): Settings {
  const out: Settings = {};
  for (const k of keys) if (from[k] !== undefined && !same(from[k], base[k])) out[k] = from[k]!;
  return out;
}

/** Process presets for a machine preset, finest first. */
export function processesFor(cat: BambuCatalog, machinePreset: string): ProcessPreset[] {
  return cat.processes.filter((p) => p.printerPresets.includes(machinePreset)).sort((a, b) => a.layerHeightMm - b.layerHeightMm || Number(isHq(b)) - Number(isHq(a)));
}

const firstOf = (v: string | string[] | undefined): number => Number.parseFloat(String([v ?? ''].flat()[0]));
/** What the lines of a part take with this profile, to compare by: the same part has more layers the thinner they are. */
const lineTime = (p: ProcessPreset): number => Object.entries(quickPrintDefaults.lines).reduce((s, [k, share]) => s + share / (firstOf(p.settings[k]) || firstOf(p.settings.outer_wall_speed) || 1), 0) / p.layerHeightMm;
/** The profile whose lines are done first. Not always the thickest one: some of those print slower. */
export const quickestOf = (procs: readonly ProcessPreset[]): ProcessPreset => procs.reduce((a, b) => (lineTime(b) < lineTime(a) - EPS ? b : a));
/** What Speed changes in that profile, for figures. */
function quickSettings(p: ProcessPreset, mp: MachinePreset): Settings {
  const Q = quickPrintDefaults, most = Math.min(mp.maxAccelMmS2.x, mp.maxAccelMmS2.y, mp.maxAccelMmS2.extruding), now = p.settings.default_acceleration, quicker = (v: string): string => (Number(v) > 0 ? String(Math.max(Number(v), Math.min(Q.accelMmS2, most))) : v);
  return { ...Q.settings, ...(now !== undefined && { default_acceleration: Array.isArray(now) ? now.map(quicker) : quicker(now) }) };
}

function pickPresets(kind: StrategyKind, procs: ProcessPreset[], mp: MachinePreset, nozzle: number, custom: CustomStrategy | null) {
  const hq = procs.filter(isHq);
  const fast = procs.filter((p) => !isHq(p));
  const finestHq = hq[0] ?? procs[0]!;
  const coarsest = fast[fast.length - 1] ?? procs[procs.length - 1]!;
  const standard = procs.find((p) => p.name === mp.defaultProcess) ?? procs[Math.floor(procs.length / 2)]!;
  const structuralCap = printOptDefaults.structuralLayerMaxRatio * nozzle + EPS;
  const intelligentStructural = [...fast].reverse().find((p) => p.layerHeightMm <= structuralCap) ?? standard;
  const intelligentPrecision = hq.find((p) => p.layerHeightMm >= printOptDefaults.precisionLayerMinRatio * nozzle - EPS) ?? finestHq;
  switch (kind) {
    case 'max-speed':
      return { structural: coarsest, precision: coarsest };
    case 'figure-speed': {
      const quickest = quickestOf(procs);
      return { structural: quickest, precision: quickest };
    }
    case 'balanced': case 'figure-balanced': case 'figure-quality': case 'figure-ultra':
      return { structural: standard, precision: standard };
    case 'max-detail':
      return { structural: finestHq, precision: finestHq };
    case 'intelligent':
      return { structural: intelligentStructural, precision: intelligentPrecision };
    case 'custom': {
      const near = (list: ProcessPreset[], h: number) => [...list].sort((a, b) => Math.abs(a.layerHeightMm - h) - Math.abs(b.layerHeightMm - h))[0]!;
      return { structural: near(fast.length ? fast : procs, custom!.structuralLayerMm), precision: near(hq.length ? hq : procs, custom!.precisionLayerMm) };
    }
  }
}

/**
 * Layers for a Z range that start and end exactly on its boundaries, no thicker than `target`, or a hair thicker where
 * that would be thinner than the printer prints (`least`): 5 mm in 0.08 mm layers is 62 layers of 0.0806, not 63 of 0.0794.
 * The first range starts above the first layer.
 */
function layersFor(minZ: number, maxZ: number, target: number, first: number, least: number): { h: number; n: number } {
  const start = minZ < EPS ? first : minZ;
  const len = maxZ - start;
  if (len <= EPS) return { h: target, n: 0 };
  const n = Math.max(1, Math.min(Math.ceil(len / target - 1e-9), Math.floor(len / least + 1e-9)));
  return { h: round9(len / n), n };
}

export function desiredNozzles(): NozzlePlan['desired'] {
  return [
    { feature: 'Silhouette cutter', nozzleMm: 0.4 },
    { feature: 'Handle', nozzleMm: 0.4 },
    { feature: 'Stamp backing', nozzleMm: 0.4 },
    { feature: 'Backing transition', nozzleMm: 0.2 },
    { feature: 'Raised detail', nozzleMm: 0.2 },
  ];
}

function nozzlePlan(cat: BambuCatalog, model: PrinterModel, setup: PrinterSetup, structuralLayer: number, precisionLayer: number): NozzlePlan | null {
  if (model.extruders.length < 2) return null;
  const sizes = [...new Set(setup.nozzles.map((n) => n.diameterMm))];
  const version = cat.source.profilesVersion.slice(0, 5);
  if (model.mixedNozzleDiameters) {
    return {
      desired: desiredNozzles(),
      supported: false,
      message: `Bambu Studio ${version} has rules for mixing nozzle sizes on ${model.name}, but this app has not verified such a job by slicing it, so the plan uses one nozzle size.`,
      alternatives: [],
    };
  }
  return {
    desired: desiredNozzles(),
    supported: false,
    message:
      `Bambu Studio ${version} cannot use 0.4 mm for the cutter, handle and backing and 0.2 mm for the detail in one ${model.name} job: every ${model.name} profile sets both nozzles to the same size, and a height range cannot change the nozzle. ` +
      `This plan prints everything with ${sizes.join(' / ')} mm nozzles instead, using ${structuralLayer} mm layers for the structural parts and ${precisionLayer} mm layers with careful walls for the transition and detail.`,
    alternatives: [
      'Print the cutter and handle as a separate job after fitting 0.4 mm nozzles (put them on their own plate).',
      'With 0.2 mm nozzles fitted, both nozzles can hold different filaments for two-color parts.',
    ],
  };
}

/** Build the plan for a strategy. Never changes geometry or the printer setup. */
/**
 * Parts that must share one set of layer heights: Bambu Studio adds a prime tower to a plate that
 * uses more than one filament, and then refuses to slice unless every object on that plate has the
 * same layer heights (Print::validate, "The prime tower is only supported if all objects have the
 * same variable layer height").
 */
export interface SharedLayering {
  label: string;
  ids: string[];
}

const CLASS_RANK: Record<RegionClass, number> = { structural: 0, dimensional: 1, precision: 2 };

/**
 * One region list for several objects: at every height, the most demanding region of any of them.
 * Every boundary of every object stays a boundary (a handle base top at 1.5 mm next to a stamp
 * recess at 1.6 mm keeps both), so each part's critical heights still land on a layer.
 */
export function mergeRegions(objects: readonly ObjectFeatures[]): FeatureRegion[] {
  const zs = [...new Set(objects.flatMap((o) => o.regions.flatMap((r) => [round6(r.minZ), round6(r.maxZ)])))].sort((a, b) => a - b);
  const out: FeatureRegion[] = [];
  for (let i = 0; i + 1 < zs.length; i++) {
    const a = zs[i]!, b = zs[i + 1]!, mid = (a + b) / 2;
    let best: FeatureRegion | null = null;
    for (const o of objects) for (const r of o.regions) if (r.minZ - EPS <= mid && mid <= r.maxZ + EPS && (!best || CLASS_RANK[r.cls] > CLASS_RANK[best.cls])) best = r;
    if (!best) best = { kind: 'structural', cls: 'structural', minZ: a, maxZ: b };
    out.push({ kind: best.kind, cls: best.cls, minZ: a, maxZ: b });
  }
  return out;
}

/**
 * Plates where Bambu Studio will add a prime tower (two or more filaments on one plate). `plateOf`
 * maps each printed part to its plate; a part without a filament prints with filament 1.
 */
export function primeTowerGroups(project: Project, plateOf: ReadonlyMap<string, number>): SharedLayering[] {
  const byPlate = new Map<number, string[]>();
  for (const [id, plate] of plateOf) if (plate >= 0) byPlate.set(plate, [...(byPlate.get(plate) ?? []), id]);
  const slots = project.printing.filaments;
  const out: SharedLayering[] = [];
  for (const [plate, ids] of [...byPlate].sort((a, b) => a[0] - b[0])) {
    const used = new Set(ids.flatMap(id => {
      const n = project.nodes[id];
      const inks = n?.kind === 'mesh' && n.paint ? n.paint.colours : [n];
      return inks.map(c => Math.max(0, slots.findIndex(f => f.id === c?.filamentId)));
    }));
    if (used.size > 1 && ids.length > 1) out.push({ label: project.printing.plates[plate]?.name ?? `Plate ${plate + 1}`, ids });
  }
  return out;
}

/** Layer heights the user chose in place of the profile's, mm: of the whole part, of its fine places, and the first layer. */
export interface OwnLayers { layerMm?: number; fineMm?: number; firstMm?: number }

export function planPrint(
  cat: BambuCatalog,
  setup: PrinterSetup,
  objects: ObjectFeatures[],
  kind: StrategyKind,
  custom: CustomStrategy | null = null,
  shared: readonly SharedLayering[] = [],
  own: OwnLayers = {},
): PlanResult {
  const sc = checkSetup(cat, setup);
  if (!sc.model || !sc.preset) return { ok: false, error: sc.issues[0]?.message ?? 'The printer setup is not supported.' };
  if (sc.issues.some((i) => i.severity === 'error')) return { ok: false, error: sc.issues.find((i) => i.severity === 'error')!.message };
  const mp = sc.preset;
  const procs = processesFor(cat, mp.name);
  if (procs.length === 0) return { ok: false, error: `Bambu Studio has no print profiles for ${mp.name}.` };
  if (kind === 'custom') {
    if (!custom) return { ok: false, error: 'The custom strategy needs layer heights.' };
    for (const [label, h] of [
      ['Structural', custom.structuralLayerMm],
      ['Precision', custom.precisionLayerMm],
    ] as const) {
      if (!(h >= mp.layerHeightMm.min - EPS && h <= mp.layerHeightMm.max + EPS))
        return { ok: false, error: `${label} layer height ${h} mm is outside what ${mp.name} prints (${mp.layerHeightMm.min}–${mp.layerHeightMm.max} mm).` };
    }
  }
  const nozzle = mp.nozzleMm;
  const { structural, precision } = pickPresets(kind, procs, mp, nozzle, custom);
  const structuralLayer = own.layerMm ?? (kind === 'custom' ? custom!.structuralLayerMm : structural.layerHeightMm);
  const precisionLayer = own.fineMm ?? (kind === 'custom' ? custom!.precisionLayerMm : precision.layerHeightMm);
  const process = structural;
  const base = process.settings;
  const first = own.firstMm ?? firstLayer(process);
  const zoned = kind === 'intelligent' || kind === 'custom';
  const globalSettings: Settings = {};
  if (kind === 'max-detail') globalSettings.resolution = String(printOptDefaults.maxDetailResolutionMm);
  if (kind === 'figure-speed') Object.assign(globalSettings, quickSettings(process, mp));
  if (own.layerMm !== undefined) globalSettings.layer_height = String(own.layerMm);
  if (own.firstMm !== undefined) globalSettings.initial_layer_print_height = String(own.firstMm);

  const rangesFor = (regions: readonly FeatureRegion[]): PlanRange[] => {
    const ranges: PlanRange[] = [];
    for (const r of regions) {
      const target = r.cls === 'precision' ? precisionLayer : structuralLayer;
      const { h, n } = layersFor(r.minZ, r.maxZ, target, first, mp.layerHeightMm.min);
      if (n === 0) continue;
      if (h < mp.layerHeightMm.min - EPS && ranges.length) {
        // Too thin for its own layers: join the range below.
        const prev = ranges[ranges.length - 1]!;
        const j = layersFor(prev.minZ, r.maxZ, prev.layerHeightMm, first, mp.layerHeightMm.min);
        Object.assign(prev, { maxZ: round6(r.maxZ), layerHeightMm: j.h, layers: j.n });
        prev.settings.layer_height = String(j.h);
        continue;
      }
      const settings: Settings = { layer_height: String(h) };
      if (r.cls === 'precision') Object.assign(settings, diff(precision.settings, PRECISION_KEYS, base));
      if (r.cls === 'dimensional') Object.assign(settings, diff(precision.settings, DIMENSIONAL_KEYS, base));
      ranges.push({ minZ: round6(r.minZ), maxZ: round6(r.maxZ), kind: r.kind, cls: r.cls, layerHeightMm: h, layers: n, settings });
    }
    return ranges;
  };
  // Objects that share layer heights (prime tower plates) get one range list, cut at each object's top.
  const sharedRanges = new Map<string, { label: string; ranges: PlanRange[] }>();
  if (zoned) {
    for (const g of shared) {
      const members = objects.filter((o) => g.ids.includes(o.id));
      if (members.length < 2) continue;
      const ranges = rangesFor(mergeRegions(members.map((o) => (o.note ? { ...o, regions: [{ kind: 'structural' as const, cls: 'structural' as const, minZ: 0, maxZ: o.heightMm }] } : o))));
      for (const o of members) sharedRanges.set(o.id, { label: g.label, ranges });
    }
  }

  const plans: PlanObject[] = objects.map((o) => {
    const hasDetail = o.regions.some((r) => r.cls === 'precision');
    const objSettings: Settings = {};
    if (hasDetail && kind !== 'max-speed' && kind !== 'figure-speed') objSettings.slice_closing_radius = String(printOptDefaults.detailSliceClosingRadiusMm);
    const allPrecision = o.regions.every((r) => r.cls === 'precision');
    const sh = sharedRanges.get(o.id);
    if (sh) {
      if (structuralLayer !== process.layerHeightMm) objSettings.layer_height = String(structuralLayer);
      const top = round6(o.heightMm);
      const ranges = sh.ranges
        .filter((r) => r.minZ < top - EPS)
        .map((r) => (r.maxZ <= top + EPS ? { ...r, settings: { ...r.settings } } : { ...r, maxZ: top, layers: Math.max(1, Math.round((top - (r.minZ < EPS ? first : r.minZ)) / r.layerHeightMm)), settings: { ...r.settings } }));
      return { id: o.id, name: o.name, role: o.role, heightMm: o.heightMm, layerHeightMm: structuralLayer, settings: objSettings, ranges, note: o.note };
    }
    if (!zoned || o.note) {
      return { id: o.id, name: o.name, role: o.role, heightMm: o.heightMm, layerHeightMm: structuralLayer, settings: objSettings, ranges: [], note: o.note };
    }
    if (allPrecision) {
      // Text and fine artwork: the whole object is detail.
      Object.assign(objSettings, diff(precision.settings, PRECISION_KEYS, base), { layer_height: String(precisionLayer) });
      return { id: o.id, name: o.name, role: o.role, heightMm: o.heightMm, layerHeightMm: precisionLayer, settings: objSettings, ranges: [], note: o.note };
    }
    if (structuralLayer !== process.layerHeightMm) objSettings.layer_height = String(structuralLayer);
    const ranges = rangesFor(o.regions);
    return { id: o.id, name: o.name, role: o.role, heightMm: o.heightMm, layerHeightMm: structuralLayer, settings: objSettings, ranges, note: o.note };
  });

  const notes: string[] = [];
  if (zoned) notes.push(`Structural regions: ${structuralLayer} mm layers from "${structural.name}". Precision regions: ${precisionLayer} mm layers and the walls of "${precision.name}".`);
  else notes.push(`Every object prints with "${process.name}" (${structuralLayer} mm layers).`);
  for (const g of shared) {
    if (zoned && g.ids.filter((id) => sharedRanges.has(id)).length > 1)
      notes.push(`${g.label} uses more than one filament, so Bambu Studio adds a prime tower and needs every part on it to share the same layer heights: its parts use one set of height ranges that keeps every part's critical heights.`);
  }
  if (kind === 'max-detail') notes.push(`G-code resolution ${printOptDefaults.maxDetailResolutionMm} mm (Bambu Studio default ${String(base.resolution ?? '0.012')} mm).`);
  if (plans.some((p) => p.settings.slice_closing_radius)) notes.push(`Objects with fine detail use a slice gap closing radius of ${printOptDefaults.detailSliceClosingRadiusMm} mm (Bambu Studio default 0.049 mm), so narrow gaps in the artwork are kept.`);

  return {
    ok: true,
    plan: {
      strategy: kind,
      machinePreset: mp,
      process,
      globalSettings,
      structural,
      precision,
      structuralLayerMm: structuralLayer,
      precisionLayerMm: precisionLayer,
      objects: plans,
      nozzle: nozzlePlan(cat, sc.model, setup, structuralLayer, precisionLayer),
      notes,
    },
  };
}

export const rangeLabel = (r: { kind: FeatureKind }) => FEATURE_LABELS[r.kind];

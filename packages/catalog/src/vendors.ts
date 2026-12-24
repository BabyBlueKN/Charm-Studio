/**
 * Other vendors' filaments as catalogue products. For every product and printer preset the
 * settings come from the first source that has them (see SettingsKind): the filament's own preset
 * in Bambu Studio, the vendor's published preset, the profile the vendor names, the OrcaSlicer
 * library, then Bambu Studio's general preset for the same material. Nothing falls back to
 * another material; a product without a source simply has no preset for that printer.
 */
import { resolvePreset, type PresetData, type ResolvedPreset } from './presets';
import type { BambuCatalog, FilamentBase, FilamentColour, FilamentPreset, FilamentProduct, FilamentSettings, PlateTemps, TempRange } from './types';
import type { VendorData, VendorPresetData, VendorProduct } from './vendorTypes';

/** Ids of other vendors' products start with this; Bambu Lab's are Bambu's own ids ("GFA00"). */
export const VENDOR_ID_PREFIX = 'v:';
export const isVendorId = (id: string | null): boolean => id !== null && id.startsWith(VENDOR_ID_PREFIX);

/** A listed range that moves the general preset further than this is not believed (a data error, or another material). */
const MAX_NOZZLE_SHIFT_C = 40;
const MAX_BED_SHIFT_C = 30;

const clamp = (v: number, r: TempRange | undefined) => (r ? Math.min(Math.max(v, r.min), r.max) : v);
const asRange = (r: [number, number] | null | undefined): TempRange | undefined => (r ? { min: r[0], max: r[1] } : undefined);

const PLATE_KEYS: [keyof PlateTemps, string][] = [
  ['coolPlate', 'cool_plate_temp'],
  ['engineeringPlate', 'eng_plate_temp'],
  ['smoothPei', 'hot_plate_temp'],
  ['texturedPei', 'textured_plate_temp'],
];
/** Plates heated to the temperature vendors publish. Cool plates run far below it by design. */
const HEATED = new Set(['eng_plate_temp', 'hot_plate_temp', 'textured_plate_temp']);
const ALL_PLATES = ['cool_plate_temp', 'eng_plate_temp', 'hot_plate_temp', 'textured_plate_temp', 'supertack_plate_temp'];

const first = (v: string[] | undefined): number | null => {
  const n = Number.parseFloat(v?.[0] ?? '');
  return Number.isFinite(n) ? n : null;
};

/** One plate's temperature: the changed value or the base's, inside the range; a plate the base forbids stays off. */
function plateTemp(key: string, base: number | null, s: FilamentSettings): number | null {
  const own = first(s.values?.[key]);
  const v = own ?? base;
  if (!base || !v) return null;
  return HEATED.has(key) && own === null ? clamp(v, s.bedRangeC) : v;
}

/** The numbers shown and checked before an export, from a base preset and what is changed in it. */
function applied(base: FilamentPreset, name: string, s: FilamentSettings): FilamentPreset {
  const bed = {} as PlateTemps;
  for (const [field, key] of PLATE_KEYS) bed[field] = plateTemp(key, base.bedTempC[field], s);
  const nozzle = first(s.values?.nozzle_temperature);
  return {
    name,
    settingId: '',
    printerPresets: base.printerPresets,
    nozzleTempC: nozzle ?? clamp(base.nozzleTempC, s.nozzleRangeC),
    maxVolumetricSpeedMm3S: s.maxFlowMm3S === undefined ? base.maxVolumetricSpeedMm3S : Math.min(base.maxVolumetricSpeedMm3S, s.maxFlowMm3S),
    bedTempC: bed,
    settings: s,
  };
}

/** What every set of settings says about the filament itself. */
const identity = (p: VendorProduct, brand: string, type: string): Record<string, string[]> => ({ filament_vendor: [brand], filament_type: [type], filament_density: [String(p.densityGcm3)] });

/** "Generic PLA @BBL A1" for Hatchbox PLA becomes "Hatchbox PLA @BBL A1"; the X1 and P1S presets have no such ending. */
const presetName = (product: string, base: string) => `${product}${/ @.*$/.exec(base)?.[0] ?? ''}`;

/** Hottest bed any Bambu Studio preset uses on each printer preset: the files do not give a limit for every printer. */
export function bedCeilings(cat: BambuCatalog): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of [...cat.filaments, ...cat.bases])
    for (const q of f.presets) {
      const t = Math.max(...Object.values(q.bedTempC).map((v) => v ?? 0));
      for (const m of q.printerPresets) out.set(m, Math.max(out.get(m) ?? 0, t));
    }
  return out;
}

function expand(p: VendorProduct, v: VendorData, brand: string, bases: Map<string, FilamentBase | FilamentProduct>, ceilings: Map<string, number>, smallNozzle: Set<string>): FilamentProduct {
  const presets: FilamentPreset[] = [];
  const covered = new Set<string>();
  const add = (preset: FilamentPreset, machines: string[]) => {
    const b = preset.bedTempC;
    const hottest = Math.max(b.coolPlate ?? 0, b.engineeringPlate ?? 0, b.smoothPei ?? 0, b.texturedPei ?? 0);
    const free = machines.filter((m) => !covered.has(m) && hottest <= (ceilings.get(m) ?? Infinity));
    if (free.length === 0) return;
    for (const m of free) covered.add(m);
    presets.push(free.length === preset.printerPresets.length ? preset : { ...preset, printerPresets: free });
  };
  const family = (f: string) => bases.get(f)?.presets ?? [];

  // (a) the filament's own preset in Bambu Studio
  if (p.studio)
    for (const q of family(p.studio)) add({ ...q, settings: { kind: 'studio', base: q.name, sentence: 'Uses the settings Bambu Studio has for this filament.', url: null } }, q.printerPresets);
  // (b) a preset the vendor publishes
  for (const q of p.published ?? []) {
    const machines = q.machines.map((i) => v.machines[i]!);
    add({
      name: q.name, settingId: '', printerPresets: machines, nozzleTempC: q.nozzleTempC, maxVolumetricSpeedMm3S: q.maxVolumetricSpeedMm3S, bedTempC: q.bedTempC,
      settings: { kind: 'vendor', base: q.base, valuesKey: q.key, values: { filament_vendor: [brand] }, sentence: `Uses ${brand}'s recommended settings.`, url: v.sources.find((s) => s.name === 'Polymaker-Preset')?.url ?? null },
    }, machines);
  }
  // Wood, fibres and other particles block a 0.2 mm nozzle, and Bambu Studio has no 0.2 mm presets
  // for its own filled filaments. Only a preset made for the filament may allow it.
  const without = (machines: string[]) => (p.particles ? machines.filter((m) => !smallNozzle.has(m)) : machines);
  // (c) the profile the vendor names
  if (p.named) {
    const n = p.named;
    const named = /^Bambu /.test(n.base) ? n.base : `Bambu Studio's ${n.base}`;
    for (const q of family(n.base))
      add(applied(q, presetName(p.name, q.name), {
        kind: 'named', base: q.name, values: { ...identity(p, brand, p.type), ...n.values }, nozzleRangeC: asRange(n.nozzle), bedRangeC: asRange(n.bed),
        sentence: n.changes ? `Uses the ${named} profile that ${brand} recommends, with ${brand}'s own values.` : `Uses the ${named} profile, as ${brand} recommends.`, url: n.url,
      }), without(q.printerPresets));
  }
  // (d) the OrcaSlicer filament library
  for (const l of p.library ?? [])
    for (const q of family(l.generic)) {
      const machines = l.machines === null ? q.printerPresets : q.printerPresets.filter((m) => l.machines!.some((i) => v.machines[i] === m));
      if (machines.length === 0) continue;
      add(applied(q, presetName(p.name, q.name), {
        kind: 'orca', base: q.name, values: { ...identity(p, brand, bases.get(l.generic)!.type), ...l.values }, maxFlowMm3S: l.maxFlowMm3S ?? undefined,
        nozzleRangeC: asRange(p.nozzle), bedRangeC: asRange(p.bed),
        sentence: 'Uses the settings for this filament from the OrcaSlicer library.', url: v.sources.find((s) => s.name.startsWith('OrcaSlicer'))?.url ?? null,
      }), without(machines));
    }
  // (e) Bambu Studio's general preset for the material, with the listed temperatures
  let unbelievable = false;
  for (const g of p.generic ?? [])
    for (const q of family(g)) {
      const s: FilamentSettings = {
        kind: 'generic', base: q.name, values: identity(p, brand, bases.get(g)!.type), nozzleRangeC: asRange(p.nozzle), bedRangeC: asRange(p.bed),
        sentence: `Uses Bambu Studio's ${g.replace('Generic', 'general')} settings${p.nozzle ? `, kept within the temperatures listed for this filament (${v.sources[p.source]!.name})` : ''}.`,
        url: v.sources[p.source]!.url,
      };
      const a = applied(q, presetName(p.name, q.name), s);
      const bedShift = Math.max(...PLATE_KEYS.map(([f]) => Math.abs((a.bedTempC[f] ?? 0) - (q.bedTempC[f] ?? 0))));
      if (Math.abs(a.nozzleTempC - q.nozzleTempC) > MAX_NOZZLE_SHIFT_C || bedShift > MAX_BED_SHIFT_C) unbelievable = true;
      else add(a, without(q.printerPresets));
    }

  const main = presets[0] ?? null;
  const base = (p.studio && bases.get(p.studio)) || (p.generic && bases.get(p.generic[0]!)) || (p.library?.[0] && bases.get(p.library[0].generic)) || (p.named && bases.get(p.named.base)) || null;
  const noSettings = unbelievable ? "The temperatures listed for it are far from Bambu Studio's general settings, so none are offered." : p.genericNote ?? null;
  const notes: NonNullable<FilamentProduct['vendorData']>['notes'] = [...(p.notes ?? [])];
  if (p.waterSoluble) notes.push({ text: 'This material dissolves in water.', url: v.sources[p.source]!.url });
  return {
    id: p.id,
    name: p.name,
    vendor: brand,
    type: p.type,
    densityGcm3: p.densityGcm3,
    diameterMm: base?.diameterMm ?? 1.75,
    nozzleTempC: asRange(p.nozzle) ?? base?.nozzleTempC ?? { min: main?.nozzleTempC ?? 0, max: main?.nozzleTempC ?? 0 },
    bedTempC: main?.bedTempC ?? { coolPlate: null, engineeringPlate: null, smoothPei: null, texturedPei: null },
    softeningTempC: base?.softeningTempC ?? null,
    cooling: null,
    drying: { tempC: null, hours: null },
    minNozzleHrc: Math.max(p.abrasive ? 40 : 0, base?.minNozzleHrc ?? 0),
    finish: p.finish,
    ...(p.support ? { support: true as const } : {}),
    ...(p.enclosure ? { enclosure: true as const } : {}),
    amsCompatible: base?.amsCompatible ?? true,
    colours: p.colours.map(([name, hex, marks]): FilamentColour => ({
      code: '', name, hex, kind: marks?.includes('g') ? 'gradient' : marks?.includes('m') ? 'multicolour' : 'single', ...(marks?.includes('t') ? { translucent: true as const } : {}),
    })),
    presets,
    vendorData: { brand: p.brand, aliases: p.aliases ?? [], notes, noSettings, particles: p.particles === true, source: { name: v.sources[p.source]!.name, url: v.sources[p.source]!.url } },
  };
}

/** The catalogue with every other vendor's filament added after Bambu Lab's own. */
export function mergeVendors(cat: BambuCatalog, v: VendorData): BambuCatalog {
  if (cat.filaments.some((f) => f.vendorData)) return cat;
  const bases = new Map<string, FilamentBase | FilamentProduct>([...cat.filaments.map((f) => [f.name, f] as const), ...cat.bases.map((b) => [b.family, b] as const)]);
  const ceilings = bedCeilings(cat);
  const smallNozzle = new Set(cat.printers.flatMap((m) => m.presets.filter((q) => q.nozzleMm < 0.4).map((q) => q.name)));
  const brand = new Map(v.brands.map((b) => [b.id, b.name]));
  return { ...cat, filaments: [...cat.filaments, ...v.products.map((p) => expand(p, v, brand.get(p.brand)!, bases, ceilings, smallNozzle))] };
}

/** The catalogue with only the filaments a project uses: what the export worker needs. */
export function catalogFor(cat: BambuCatalog, productIds: Iterable<string | null>): BambuCatalog {
  const used = new Set(productIds);
  return { ...cat, filaments: cat.filaments.filter((f) => !f.own && (!f.vendorData || used.has(f.id))) };
}

/**
 * What a vendor filament changes in its base preset, as Bambu Studio stores it. Temperatures are
 * kept in range for every nozzle type of the printer, and the flow limit never rises above the
 * base's. Gives the same numbers as `applied`, which a test checks for the whole catalogue.
 */
export function settingOverrides(presets: PresetData, vendorPresets: VendorPresetData | null, s: FilamentSettings): Record<string, string[]> {
  const base: ResolvedPreset = resolvePreset(presets, 'filament', s.base);
  const list = (k: string): string[] => {
    const v = base[k];
    return v === undefined ? [] : Array.isArray(v) ? v : [v];
  };
  const out: Record<string, string[]> = {};
  if (s.valuesKey !== undefined) {
    const stored = vendorPresets?.values[s.valuesKey];
    if (!stored) throw new Error(`The vendor preset values "${s.valuesKey}" are missing.`);
    Object.assign(out, stored);
  }
  Object.assign(out, s.values);
  const each = (key: string, fn: (v: number) => number) => {
    const v = list(key).map((x) => {
      const n = Number.parseFloat(x);
      return Number.isFinite(n) ? String(fn(n)) : x;
    });
    if (v.length) out[key] = v;
  };
  if (s.nozzleRangeC) {
    for (const k of ['nozzle_temperature', 'nozzle_temperature_initial_layer']) if (!s.values?.[k]) each(k, (v) => clamp(v, s.nozzleRangeC));
    out.nozzle_temperature_range_low ??= [String(s.nozzleRangeC.min)];
    out.nozzle_temperature_range_high ??= [String(s.nozzleRangeC.max)];
  }
  if (s.kind !== 'vendor' && s.kind !== 'studio') {
    for (const plate of ALL_PLATES)
      for (const k of [plate, `${plate}_initial_layer`]) {
        if (first(list(plate)) === 0) delete out[k];
        else if (s.bedRangeC && HEATED.has(plate) && !s.values?.[k]) each(k, (v) => (v === 0 ? 0 : clamp(v, s.bedRangeC)));
      }
  }
  if (s.maxFlowMm3S !== undefined) each('filament_max_volumetric_speed', (v) => Math.min(v, s.maxFlowMm3S!));
  for (const [k, v] of Object.entries(out)) if (JSON.stringify(v) === JSON.stringify(list(k))) delete out[k];
  return out;
}

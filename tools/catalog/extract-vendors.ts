/**
 * Builds the vendor filament catalogue from open sources:
 *
 *   node --import tsx tools/catalog/extract-vendors.ts SOURCES_DIR
 *
 * SOURCES_DIR holds a git checkout of each source (see SOURCES for addresses):
 *   open-filament-database   products, colours, temperatures (MIT)
 *   SpoolmanDB               Amazon Basics colours (MIT)
 *   orca                     OrcaSlicer's filament library (AGPL-3.0)
 *   polymaker-preset         Polymaker's own presets (MIT)
 *
 * Run extract-bambu.ts first: presets are stored as differences from the Bambu Studio presets in
 * packages/catalog/data. Writes vendors.json (read by the picker) and vendor-presets.json (read by
 * the export). What is taken by hand from vendor pages is in vendor-sources.ts.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { resolvePreset, PRESET_META_KEYS, type PresetData, type ResolvedPreset } from '../../packages/catalog/src/presets';
import type { BambuCatalog, PlateTemps } from '../../packages/catalog/src/types';
import type { LibraryPreset, PublishedPreset, VendorColour, VendorData, VendorPresetData, VendorProduct, VendorSource } from '../../packages/catalog/src/vendorTypes';
import { FILAMENT_VARIANT_KEYS } from '../../packages/bambu3mf/src/config';
import { jsonFiles, num, readJson, resolver, str, type Raw } from './profiles';
import { BRANDS, HAND_PRODUCTS, type BrandSource, type PresetNames } from './vendor-sources';

if (!process.argv[2]) throw new Error('Give the folder that holds the source checkouts.');
const root = resolve(process.argv[2]);
const data = resolve('packages/catalog/data');
const bambu = readJson(join(data, 'bambu.json')) as unknown as BambuCatalog;
const presets = readJson(join(data, 'bambu-presets.json')) as unknown as PresetData;
const machines = bambu.printers.flatMap((p) => p.presets.map((q) => q.name));
const machineIndex = new Map(machines.map((m, i) => [m, i]));

const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', join(root, dir), ...args], { encoding: 'utf8' }).trim();
const source = (dir: string, name: string, url: string, licence: string): VendorSource => ({ name, url, licence, version: git(dir, 'rev-parse', 'HEAD'), date: git(dir, 'log', '-1', '--format=%cs') });
const SOURCES: VendorSource[] = [
  source('open-filament-database', 'Open Filament Database', 'https://github.com/SimplyPrint/open-filament-database', 'MIT'),
  source('SpoolmanDB', 'SpoolmanDB', 'https://github.com/Donkie/SpoolmanDB', 'MIT'),
  source('polymaker-preset', 'Polymaker-Preset', 'https://github.com/Polymaker3D/Polymaker-Preset', 'MIT'),
  source('orca', 'OrcaSlicer filament library', 'https://github.com/OrcaSlicer/OrcaSlicer', 'AGPL-3.0'),
];
const HAND_SOURCE = SOURCES.push({ name: 'Vendor pages', url: 'tools/catalog/vendor-sources.ts', version: 'read by hand', date: '2026-12-15', licence: 'facts only' }) - 1;

const skipped: string[] = [];
const skip = (what: string, why: string) => skipped.push(`${what}: ${why}`);

// ---------- Products and colours
interface Traits { [k: string]: boolean | undefined }
interface OfdFilament {
  name: string; density: number; discontinued?: boolean; enclosure?: string; traits?: Traits;
  min_print_temperature?: number; max_print_temperature?: number; min_bed_temperature?: number; max_bed_temperature?: number;
}
interface OfdColour { name: string; color_hex: string | string[]; discontinued?: boolean; traits?: Traits }

const HEX = /^#[0-9A-F]{6}$/;
const clean = (s: string) => s.replace(/[™®]/g, '').replace(/\s+/g, ' ').trim();
const key = (s: string) => clean(s).toLowerCase().replace(/[^a-z0-9+]/g, '');
const dirs = (d: string) => readdirSync(d).sort().filter((f) => statSync(join(d, f)).isDirectory());

/** Traits that mean solid particles or fibres in the plastic. */
const PARTICLES = ['abrasive', 'contains_carbon_fiber', 'contains_glass_fiber', 'contains_kevlar', 'contains_wood', 'contains_metal', 'contains_aluminium', 'contains_copper', 'contains_bronze', 'contains_steel', 'contains_iron', 'contains_stone', 'contains_ceramic', 'contains_cork', 'contains_magnetite', 'contains_algae', 'contains_pine', 'glow'];
const HARD = ['abrasive', 'contains_carbon_fiber', 'contains_glass_fiber', 'contains_kevlar', 'contains_steel', 'contains_iron', 'contains_magnetite', 'contains_stone', 'contains_ceramic', 'glow'];

function colour(c: OfdColour, what: string): VendorColour | null {
  const name = clean(c.name ?? '');
  const hex = (Array.isArray(c.color_hex) ? c.color_hex : [c.color_hex]).map((h) => String(h ?? '').toUpperCase());
  if (!name || hex.length === 0 || hex.some((h) => !HEX.test(h))) return skip(`${what} ${name || '(no name)'}`, 'no name or colour value'), null;
  const t = c.traits ?? {};
  const marks = (t.translucent || t.transparent ? 't' : '') + (t.gradual_color_change ? 'g' : t.coextruded || hex.length > 1 ? 'm' : '');
  return marks ? [name, hex, marks] : [name, hex];
}

/** Adds colours a product does not have yet; the same name twice keeps the first. */
function addColours(to: VendorColour[], from: VendorColour[]) {
  for (const c of from) if (!to.some((x) => key(x[0]) === key(c[0]))) to.push(c);
}

/**
 * Colours that are really another filament: a glow or wood-filled colour listed under a plain
 * product would otherwise get the plain one's settings and no warning for the nozzle.
 */
const FILLED: [title: string, test: (c: VendorColour, t: Traits) => boolean, marks: Traits][] = [
  ['Glow', (c, t) => t.glow === true || /\bglow/i.test(c[0]), { glow: true }],
  ['Wood-filled', (c, t) => t.contains_wood === true || /wood[- ]filled/i.test(c[0]), { contains_wood: true }],
];

const GENERIC: Record<string, string[]> = Object.fromEntries(
  ['PLA', 'PLA-CF', 'PETG', 'PETG-CF', 'ABS', 'ASA', 'PC', 'PCTG', 'PA-CF', 'TPU', 'PP', 'PP-CF', 'PP-GF', 'PPA-CF', 'PPA-GF', 'PPS', 'PPS-CF', 'HIPS', 'PVA', 'BVOH', 'EVA', 'PHA', 'PE', 'PE-CF', 'PA'].map((t) => [t, [`Generic ${t}`]]),
);
for (const f of Object.values(GENERIC).flat()) if (!bambu.bases.some((b) => b.family === f)) throw new Error(`Bambu Studio has no "${f}" preset.`);

/** Material name as Bambu Studio uses it. */
function materialType(material: string, name: string, t: Traits): string {
  const n = name.toUpperCase();
  const base = /^PA\d/.test(material) ? 'PA' : material;
  if (/PC[- ]?ABS|ABS[- ]?PC/.test(n)) return 'PC-ABS';
  if (/PC[- ]?PBT/.test(n)) return 'PC-PBT';
  if (t.contains_carbon_fiber || /\bR?CF\d*\b|[-+ ]CF|CARBON/.test(n)) return `${base}-CF`;
  if (t.contains_glass_fiber || /\bR?GF\d*\b|[-+ ]GF/.test(n)) return `${base}-GF`;
  return base;
}

function finishOf(name: string, t: Traits): string {
  const has = (re: RegExp) => re.test(name);
  if (t.contains_carbon_fiber) return 'Carbon fibre';
  if (t.contains_glass_fiber) return 'Glass fibre';
  if (t.contains_wood || has(/wood/i)) return 'Wood';
  if (t.glow || has(/glow|luminous/i)) return 'Glow';
  if (t.silk || has(/silk/i)) return 'Silk';
  if (t.matte || has(/matte/i)) return 'Matte';
  if (t.imitates_marble || has(/marble/i)) return 'Marble';
  if (t.glitter || has(/galaxy|sparkle|glitter/i)) return 'Sparkle';
  if (t.translucent || t.transparent || has(/translucent|transparent/i)) return 'Translucent';
  if (t.imitates_metal || t.contains_metal || has(/metal/i)) return 'Metal';
  return 'Standard';
}

const used = new Set<string>();
function productId(brand: string, slug: string): string {
  const s = slug.toLowerCase().replace(/\+/g, '-plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  let id = `v:${brand}/${s}`;
  if (id.length > 40) {
    let h = 0;
    for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    id = `${id.slice(0, 34)}-${h.toString(36).slice(-5)}`;
  }
  if (used.has(id)) throw new Error(`Two products get the id ${id}.`);
  used.add(id);
  return id;
}

function range(lo: number | undefined, hi: number | undefined, what: string): [number, number] | null {
  if (!hi || lo === undefined) return null;
  if (lo > hi) return skip(what, `range ${lo}-${hi} is the wrong way round`), null;
  return [lo, hi];
}

function readProduct(brand: BrandSource, material: string, name: string, slug: string, f: OfdFilament, colours: { c: VendorColour; t: Traits }[]): VendorProduct {
  // A trait of every colour is a trait of the product (the database sets them on either).
  const t: Traits = { ...(f.traits ?? {}) };
  for (const k of new Set(colours.flatMap((x) => Object.keys(x.t)))) if (colours.length && colours.every((x) => x.t[k])) t[k] = true;
  const type = brand.materials?.[name] ?? materialType(material, name, t);
  const anyOf = (keys: string[]) => keys.some((k) => t[k]);
  const fibre = /-(CF|GF)$/.test(type);
  const p: VendorProduct = {
    id: productId(brand.id, slug),
    brand: brand.id,
    name,
    type,
    densityGcm3: f.density,
    nozzle: range(f.min_print_temperature, f.max_print_temperature, `${name} nozzle`),
    bed: range(f.min_bed_temperature, f.max_bed_temperature, `${name} bed`),
    finish: finishOf(name, t),
    generic: GENERIC[type] ?? null,
    colours: colours.map((x) => x.c),
    source: 0,
  };
  if (fibre || anyOf(HARD) || p.finish === 'Glow') p.abrasive = true;
  if (fibre || anyOf(PARTICLES) || /wood|glow|metal composite/i.test(name)) p.particles = true;
  if (/^(PVA|BVOH)$/.test(type) || /support|dissolve/i.test(name)) p.support = true;
  if ((t.water_soluble && !brand.materials?.[name]) || /^(PVA|BVOH)$/.test(type)) p.waterSoluble = true;
  if (f.enclosure === 'required' || f.enclosure === 'recommended' || f.enclosure === 'needed') p.enclosure = true;
  const none = (why: string) => { p.generic = null; p.genericNote = why; };
  if (p.generic && p.finish === 'Silk' && type === 'PLA') p.generic = ['Generic PLA Silk', 'Generic PLA'];
  if (t.foaming || /\bLW\b|light[- ]?weight|aero|\bair\b/i.test(name)) none('It foams while printing, so general settings do not suit it.');
  else if (brand.materials?.[name]) none('It is a support material that needs its own settings.');
  else if ((t.blend && p.finish !== 'Silk') || t.conductive || /conductive/i.test(name)) none('It is a special blend, so general settings may not suit it.');
  else if (!p.generic) none(`Bambu Studio has no general settings for ${type}.`);
  return p;
}

const ofd = join(root, 'open-filament-database', 'data');
const products: VendorProduct[] = [];
for (const b of BRANDS) {
  const mine = new Map<string, VendorProduct>();
  const merges: { into: string; colours: VendorColour[] }[] = [];
  for (const folder of b.folders) {
    const dir = join(ofd, folder.folder);
    const seen = new Set<string>();
    for (const material of dirs(dir))
      for (const slug of dirs(join(dir, material))) {
        const pdir = join(dir, material, slug);
        const f = readJson(join(pdir, 'filament.json')) as unknown as OfdFilament;
        const ref = `${folder.folder}:${f.name}`;
        const into = b.mergeColours?.[ref];
        seen.add(f.name);
        if (!into && folder.only && !folder.only.includes(f.name)) continue;
        const plain = clean(f.name);
        const name = b.names?.[ref] ?? (plain.toLowerCase().startsWith(folder.prefix.toLowerCase()) ? folder.prefix + plain.slice(folder.prefix.length) : `${folder.prefix} ${plain}`);
        if (f.discontinued) { skip(name, 'discontinued, says the source'); continue; }
        const colours: { c: VendorColour; t: Traits }[] = [];
        for (const v of dirs(pdir)) {
          const path = join(pdir, v, 'variant.json');
          if (!existsSync(path)) continue;
          const c = readJson(path) as unknown as OfdColour;
          if (c.discontinued) { skip(`${name} ${c.name}`, 'discontinued, says the source'); continue; }
          const one = colour(c, name);
          if (one && colours.some((x) => key(x.c[0]) === key(one[0]))) skip(`${name} ${one[0]}`, 'same name twice');
          else if (one) colours.push({ c: one, t: c.traits ?? {} });
        }
        if (into) { merges.push({ into, colours: colours.map((x) => x.c) }); continue; }
        if (colours.length === 0) { skip(name, 'no colours listed'); continue; }
        if (mine.has(name)) throw new Error(`Two products are named ${name}.`);
        const id = [...(b.folders.length > 1 ? [folder.folder] : []), material, slug].join(' ');
        const drop = b.dropColours?.[name] ?? [];
        for (const d of drop) if (!colours.some((x) => x.c[0] === d)) throw new Error(`${name} has no colour "${d}" any more.`);
        let plainOnes = colours.filter((x) => !drop.includes(x.c[0]));
        for (const d of drop) skip(`${name} ${d}`, 'the same colour under another name, or a filament of its own');
        for (const [title, test, marks] of FILLED) {
          if (/glow|luminous|wood/i.test(name) || Object.keys(marks).some((k) => f.traits?.[k])) continue;
          const own = plainOnes.filter((x) => test(x.c, x.t));
          if (own.length === 0 || own.length === plainOnes.length) continue;
          plainOnes = plainOnes.filter((x) => !own.includes(x));
          const as = `${name} ${title}`;
          if (mine.has(as)) throw new Error(`Two products are named ${as}.`);
          mine.set(as, readProduct(b, material, as, `${id} ${title}`, f, own.map((x) => ({ c: x.c, t: { ...x.t, ...marks } }))));
        }
        mine.set(name, readProduct(b, material, name, id, f, plainOnes));
      }
    for (const o of folder.only ?? []) if (!seen.has(o)) throw new Error(`${folder.folder} has no product "${o}" any more.`);
  }
  for (const m of merges) {
    const p = mine.get(m.into);
    if (!p) throw new Error(`Cannot add colours to ${m.into}: no such product.`);
    addColours(p.colours, m.colours);
  }
  if (b.spoolman) {
    const s = readJson(join(root, 'SpoolmanDB', 'filaments', b.spoolman)) as unknown as {
      filaments: { name: string; material: string; density: number; finish?: string; extruder_temp?: number; bed_temp?: number; extruder_temp_range?: [number, number]; bed_temp_range?: [number, number]; colors: { name: string; hex?: string; hexes?: string[]; translucent?: boolean; glow?: boolean; finish?: string; multi_color_direction?: string }[] }[];
    };
    for (const f of s.filaments) {
      const label = clean(f.name.replace('{color_name}', ''));
      const name = `${b.folders[0]!.prefix} ${/silk/i.test(`${label} ${f.finish ?? ''}`) ? 'Silk ' : ''}${f.material}`;
      // Eight digits are alpha first in this database; the app keeps the colour and the translucent mark.
      const hex6 = (h: string) => `#${(h.length === 8 ? h.slice(2) : h).toUpperCase()}`;
      const cs = f.colors.flatMap((c) => {
        const one = colour({ name: c.name, color_hex: (c.hexes ?? [c.hex ?? '']).map(hex6), traits: { translucent: c.translucent, coextruded: c.multi_color_direction === 'coaxial', gradual_color_change: c.multi_color_direction === 'longitudinal' } }, name);
        return one ? [{ c: one, t: { silk: /silk/i.test(name) } as Traits }] : [];
      });
      const have = mine.get(name);
      if (have) { addColours(have.colours, cs.map((x) => x.c)); continue; }
      const n = f.extruder_temp_range ?? (f.extruder_temp ? [f.extruder_temp, f.extruder_temp] : []);
      const bed = f.bed_temp_range ?? (f.bed_temp ? [f.bed_temp, f.bed_temp] : []);
      const p = readProduct(b, f.material, name, name.slice(b.folders[0]!.prefix.length + 1), { name, density: f.density, min_print_temperature: n[0], max_print_temperature: n[1], min_bed_temperature: bed[0], max_bed_temperature: bed[1] }, cs);
      p.source = 1;
      mine.set(name, p);
    }
  }
  for (const [name, list] of Object.entries(b.productAliases ?? {})) {
    const p = mine.get(name);
    if (!p) throw new Error(`No product ${name} for its other names.`);
    p.aliases = list;
  }
  for (const h of HAND_PRODUCTS.filter((x) => x.brand === b.id)) {
    if (mine.has(h.name)) throw new Error(`${h.name} is in the database now; remove the hand entry.`);
    mine.set(h.name, {
      id: productId(b.id, h.slug), brand: b.id, name: h.name, type: h.type, densityGcm3: h.densityGcm3, nozzle: h.nozzle, bed: h.bed, finish: 'Standard',
      generic: GENERIC[h.type] ?? null, notes: h.notes, colours: h.colours.map(([n, hex]) => [n, [hex]]), source: HAND_SOURCE, ...(h.named ? { named: h.named } : {}),
    });
    (b.presets ??= {})[h.name] = h.presets;
  }
  for (const [name, n] of Object.entries(b.named ?? {})) {
    const p = mine.get(name);
    if (!p) throw new Error(`No product ${name} for its named profile.`);
    p.named = n;
  }
  for (const name of Object.keys(b.presets ?? {})) if (!mine.has(name)) throw new Error(`No product ${name} for its presets.`);
  products.push(...[...mine.values()].sort((x, y) => x.name.localeCompare(y.name)));
}
const namesOf = new Map<VendorProduct, PresetNames>(products.map((p) => [p, BRANDS.find((b) => b.id === p.brand)!.presets?.[p.name] ?? {}]));
for (const p of products) {
  if (p.named && ![...bambu.filaments.map((f) => f.name), ...bambu.bases.map((b) => b.family)].includes(p.named.base)) throw new Error(`${p.name}: no Bambu Studio preset family ${p.named.base}.`);
  const s = namesOf.get(p)!.studio;
  if (!s) continue;
  if (!bambu.bases.some((b) => b.family === s)) throw new Error(`Bambu Studio has no preset family "${s}".`);
  p.studio = s;
}

// ---------- Published presets (Polymaker), stored as differences from a Bambu Studio preset
const filamentKeys = new Set<string>();
const nullable = new Set<string>();
for (const d of Object.values(presets.filament))
  for (const [k, v] of Object.entries(d)) {
    if (PRESET_META_KEYS.has(k)) continue;
    filamentKeys.add(k);
    // "nil" means "as the printer sets it" for the settings where Bambu's own presets use it.
    if (Array.isArray(v) && v.includes('nil')) nullable.add(k);
  }
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : v === undefined || v === null ? [] : [String(v)]);
const plates = (get: (k: string) => string[]): PlateTemps => {
  const at = (k: string) => Number.parseFloat(get(k)[0] ?? '') || null;
  return { coolPlate: at('cool_plate_temp'), engineeringPlate: at('eng_plate_temp'), smoothPei: at('hot_plate_temp'), texturedPei: at('textured_plate_temp') };
};

/** The file's settings laid over a base preset: only settings Bambu Studio knows and that differ. */
function difference(file: Raw, base: ResolvedPreset): Record<string, string[]> {
  const baseVariants = list(base.filament_extruder_variant);
  const variants = list(file.filament_extruder_variant).filter((v) => v !== 'nil');
  const layout = variants.length ? variants : baseVariants;
  const out: Record<string, string[]> = {};
  for (const k of filamentKeys) {
    const b = list(base[k]);
    const f = list(file[k]);
    const perVariant = FILAMENT_VARIANT_KEYS.has(k) && layout.length > 0;
    const row = (i: number) => {
      const own = f.length === 1 ? f[0] : f[i];
      if (own !== undefined && own !== '' && (own !== 'nil' || nullable.has(k))) return own;
      const j = baseVariants.indexOf(layout[i] ?? '');
      return b.length === baseVariants.length && j >= 0 ? b[j] : b[0];
    };
    const v = k === 'filament_extruder_variant' ? layout : perVariant ? layout.map((_, i) => row(i)) : [row(0)];
    if (v.some((x) => x === undefined)) continue;
    if (JSON.stringify(v) !== JSON.stringify(b)) out[k] = v as string[];
  }
  return out;
}

const pmRoot = join(root, 'polymaker-preset', 'preset');
const values: VendorPresetData['values'] = {};
const keyOf = new Map<string, string>();
function store(v: Record<string, string[]>): string {
  const s = JSON.stringify(v);
  let k = keyOf.get(s);
  if (!k) {
    k = `p${keyOf.size}`;
    keyOf.set(s, k);
    values[k] = v;
  }
  return k;
}
const systemNames = new Set(Object.keys(presets.filament));
const genericBase = (type: string, machine: string) => bambu.bases.find((b) => b.family === `Generic ${type}`)?.presets.find((q) => q.printerPresets.includes(machine))?.name;

function published(p: VendorProduct, folder: string): PublishedPreset[] {
  const dir = join(pmRoot, folder, 'BBL');
  if (!existsSync(dir)) throw new Error(`Polymaker publishes no "${folder}" presets any more.`);
  const out: PublishedPreset[] = [];
  const files = jsonFiles(dir).filter((f) => /[\\/]BambuStudio[\\/]/.test(f)).map((path) => ({ path, file: readJson(path) }));
  // Two files can list the same printer (the A1 file also lists the A1 mini). Each file names its
  // own printer first, so a printer belongs to the file that lists it earliest.
  const owner = new Map<string, { path: string; at: number }>();
  for (const { path, file } of files)
    list(file.compatible_printers).forEach((m, at) => {
      if (machineIndex.has(m) && at < (owner.get(m)?.at ?? Infinity)) owner.set(m, { path, at });
    });
  for (const { path, file } of files) {
    const where = relative(join(root, 'polymaker-preset'), path).replace(/\\/g, '/');
    const ms = list(file.compatible_printers).filter((m) => owner.get(m)?.path === path);
    if (ms.length === 0) { skip(where, 'for no printer in the catalogue, or another file is made for that printer'); continue; }
    const type = str(file.filament_type) ?? p.type;
    const inherits = typeof file.inherits === 'string' && systemNames.has(file.inherits) ? file.inherits : undefined;
    const base = inherits ?? genericBase(type, ms[0]!) ?? (/^PA/.test(type) ? genericBase(type.endsWith('CF') || type.endsWith('GF') ? 'PA-CF' : 'PA', ms[0]!) : undefined) ?? (type === 'PET-CF' ? bambu.filaments.find((f) => f.name === 'Bambu PET-CF')?.presets.find((q) => q.printerPresets.includes(ms[0]!))?.name : undefined);
    if (!base) { skip(where, `no Bambu Studio preset to put ${type} on`); continue; }
    const resolved = resolvePreset(presets, 'filament', base);
    const v = difference(file, resolved);
    if ((num(file.required_nozzle_HRC) ?? 0) >= 40) p.abrasive = true;
    const get = (k: string) => v[k] ?? list(resolved[k]);
    out.push({
      name: String(file.name),
      base,
      key: store(v),
      machines: ms.map((m) => machineIndex.get(m)!),
      nozzleTempC: Number.parseFloat(get('nozzle_temperature')[0]!),
      maxVolumetricSpeedMm3S: Number.parseFloat(get('filament_max_volumetric_speed')[0]!),
      bedTempC: plates(get),
      file: where,
    });
  }
  return out;
}

// ---------- OrcaSlicer's filament library: the settings the brand's own files set
const LIBRARY_KEYS = [
  'nozzle_temperature', 'nozzle_temperature_initial_layer', 'nozzle_temperature_range_low', 'nozzle_temperature_range_high',
  ...['cool_plate_temp', 'eng_plate_temp', 'hot_plate_temp', 'textured_plate_temp', 'supertack_plate_temp'].flatMap((k) => [k, `${k}_initial_layer`]),
  'filament_flow_ratio', 'fan_min_speed', 'fan_max_speed', 'overhang_fan_speed', 'close_fan_the_first_x_layers', 'fan_cooling_layer_time', 'slow_down_layer_time', 'temperature_vitrification',
];
const orca = resolver(join(root, 'orca', 'resources', 'profiles', 'OrcaFilamentLibrary', 'filament'));
function library(family: string): LibraryPreset[] {
  const out: LibraryPreset[] = [];
  for (const n of orca.names.filter((x) => x.startsWith(`${family} @`) && orca.raw.get(x)!.instantiation === 'true').sort()) {
    const own: Raw = {};
    for (let at: string | undefined = n; at && !at.startsWith('fdm_'); ) {
      const raw: Raw = orca.raw.get(at)!;
      for (const [k, v] of Object.entries(raw)) if (!(k in own)) own[k] = v;
      at = typeof raw.inherits === 'string' && raw.inherits ? raw.inherits : undefined;
    }
    const system = n.endsWith('@System');
    const ms = list(own.compatible_printers).filter((m) => machineIndex.has(m)).map((m) => machineIndex.get(m)!);
    if (!system && ms.length === 0) continue;
    const v: Record<string, string[]> = {};
    for (const k of LIBRARY_KEYS) {
      const x = str(own[k]);
      if (x !== null) v[k] = [x];
    }
    const maxFlowMm3S = num(own.filament_max_volumetric_speed);
    const type = str(orca.resolve(n).filament_type) ?? '';
    // Without a general preset for the material, the plain plastic's preset only supplies the
    // printer-related settings, so the library must bring temperatures, bed and flow itself.
    const complete = v.nozzle_temperature && v.hot_plate_temp && maxFlowMm3S;
    const generic = GENERIC[type]?.[0] ?? (complete ? GENERIC[type.replace(/-.*$/, '')]?.[0] : undefined);
    if (!generic) { skip(n, `OrcaSlicer preset without its own temperatures, and Bambu Studio has no general settings for ${type}`); continue; }
    out.push({ name: n, machines: system ? null : ms, generic, values: v, maxFlowMm3S });
  }
  return out.sort((a, b) => Number(a.machines === null) - Number(b.machines === null));
}

for (const p of products) {
  const n = namesOf.get(p)!;
  if (n.published) p.published = published(p, n.published);
  if (n.orca) {
    const l = library(n.orca);
    if (l.length) p.library = l;
    else if (!orca.names.some((x) => x.startsWith(`${n.orca} @`)) && !n.studio && !n.published) throw new Error(`The OrcaSlicer library has no "${n.orca}" preset.`);
  }
}

// Only the sources in use are listed, so the numbers products point to are counted again.
const usedSources = SOURCES.filter((s, i) => products.some((p) => p.source === i) || (/Preset/.test(s.name) && products.some((p) => p.published)) || (/^Orca/.test(s.name) && products.some((p) => p.library)));
for (const p of products) p.source = usedSources.indexOf(SOURCES[p.source]!);

const vendors: VendorData = {
  format: 1,
  extractedAt: new Date().toISOString().slice(0, 10),
  profilesVersion: bambu.source.profilesVersion,
  sources: usedSources,
  brands: BRANDS.map((b) => ({ id: b.id, name: b.name, ...(b.aliases ? { aliases: b.aliases } : {}) })),
  machines,
  products,
};
/** One product per line: small, and a refresh shows which products changed. */
const { products: _all, ...head } = vendors;
writeFileSync(join(data, 'vendors.json'), `${JSON.stringify(head).slice(0, -1)},"products":[\n${products.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`);
writeFileSync(join(data, 'vendor-presets.json'), `{"format":1,"values":{\n${Object.entries(values).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}}\n`);
for (const s of skipped) console.log(`left out: ${s}`);
for (const b of BRANDS) {
  const mine = products.filter((p) => p.brand === b.id);
  console.log(`${b.name}: ${mine.length} products, ${mine.reduce((n, p) => n + p.colours.length, 0)} colours`);
}
console.log(`${products.length} products, ${products.reduce((n, p) => n + p.colours.length, 0)} colours, ${Object.keys(values).length} published presets, ${skipped.length} left out`);

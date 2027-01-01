/**
 * Rows of Filaments.csv and the catalogue (W-71): which product and colour a row is, and for a row the catalogue does not know, a product
 * of its own with what is known of it and the general settings of its material. Pure; the server uses it once, to take over the list of
 * before (`fromRolls`).
 */
import { genericPresetFor, type BambuCatalog, type FilamentColour, type FilamentProduct } from '@charm-studio/catalog';
import { ROLLS_MAX } from '../printing/ownedLimits';
import { makeIndex, named, norm } from '../printing/readList';
import type { Roll } from '../state/joinLists';
import { FILAMENTS, NEW_FILAMENT, nameWith, type Filament } from './filaments';
import { freeKey, join, type Entries, type Entry } from './table';

export interface Known { productId: string; colour: string }

const code5 = /^\d{5}$/;
/** The product's name without the brand in front, as the column Product has it. */
function shortName(f: FilamentProduct): string {
  const brand = f.vendor.split(' ')[0]!;
  return f.name.toLowerCase().startsWith(`${brand.toLowerCase()} `) ? f.name.slice(brand.length + 1) : f.name;
}
/** A catalogue filament as a new row. */
export const rowOf = (f: FilamentProduct, c: FilamentColour | null): Filament => ({ ...NEW_FILAMENT, more: {}, brand: f.vendor, product: shortName(f), material: f.type, colour: c?.name ?? '', hex: (c?.hex ?? []).map((h) => h.slice(0, 7).toUpperCase()), code: c?.code ?? '' });

interface Index { names: Map<string, FilamentProduct[]>; read: ReturnType<typeof makeIndex>; colours: Map<string, string[]>; found: Map<string, Match> }
export interface Match { known: Known | null; /** The product is known, but not in this colour. */ like: FilamentProduct | null }
const indexes = new WeakMap<readonly FilamentProduct[], Index>();
function indexOf(all: readonly FilamentProduct[]): Index {
  let i = indexes.get(all);
  if (!i) {
    const names: Index['names'] = new Map(), colours: Index['colours'] = new Map();
    for (const f of all) {
      for (const n of new Set([norm(f.name), norm(shortName(f)), norm(nameWith(f.vendor, f.name))])) names.set(n, [...(names.get(n) ?? []), f]);
      for (const c of f.colours) if (c.hex[0] && !colours.has(norm(c.name))) colours.set(norm(c.name), c.hex);
    }
    indexes.set(all, (i = { names, read: makeIndex(all), colours, found: new Map() }));
  }
  return i;
}
const isBrand = (f: FilamentProduct, brand: string): boolean => {
  const b = norm(brand);
  return !b.trim() || [f.vendor, ...(f.vendorData?.aliases ?? [])].some((v) => norm(v).startsWith(b) || b.startsWith(norm(v)) || b.startsWith(` ${norm(v).trim().split(' ')[0]!} `));
};

/** What a row is in the catalogue. Only what it says itself counts: nothing near it is taken instead. */
export function matchRow(f: Filament, all: readonly FilamentProduct[]): Match {
  const index = indexOf(all), text = [f.brand, f.product, f.material, f.colour, f.code].join('\n'), had = index.found.get(text);
  if (had) return had;
  const products = [...new Set([norm(nameWith(f.brand, f.product)), norm(f.product), norm(`${f.product} ${f.material}`), norm(`${f.material} ${f.product}`)].flatMap((n) => (n.trim() ? index.names.get(n) ?? [] : [])))].filter((p) => isBrand(p, f.brand));
  const colour = norm(f.colour), found = (p: FilamentProduct, c: FilamentColour): Match => ({ known: { productId: p.id, colour: c.name }, like: null });
  const work = (): Match => {
    for (const p of products) { const c = p.colours.find((x) => x.name.toLowerCase() === f.colour.toLowerCase()) ?? p.colours.find((x) => norm(x.name) === colour) ?? (!f.colour && f.code ? p.colours.find((x) => x.code === f.code) : undefined); if (c) return found(p, c); }
    const hit = code5.test(f.code) ? index.read.byCode.get(f.code) : undefined;
    // The number alone is not enough: another maker can have the same one.
    if (hit && isBrand(hit.f, f.brand || 'Bambu Lab') && (f.brand || norm(`${f.product} ${f.material}`).includes(` ${hit.f.type.toLowerCase()} `)) && (!f.colour || norm(hit.c.name) === colour)) return found(hit.f, hit.c);
    // One of several brands with this name, or a colour nobody lists.
    if (f.brand && products.length === 1 && f.colour) return { known: null, like: products[0]! };
    const said = named([nameWith(f.brand, f.product), f.colour].join(' '), index.read);
    return said.length === 1 && isBrand(said[0]!.f, f.brand) ? found(said[0]!.f, said[0]!.c) : { known: null, like: f.brand && products.length === 1 ? products[0]! : null };
  };
  const m = work();
  index.found.set(text, m);
  return m;
}

// ---------------------------------------------------------------- what the catalogue does not know

const GENERIC = /^Generic (.+)$/;
/** The material Bambu Studio has general settings for that is named in a text: the longest name counts, so "PLA-CF" is not PLA. Null: none. */
export function materialIn(text: string, cat: BambuCatalog): string | null {
  const t = ` ${text.toUpperCase().replace(/[^A-Z0-9+-]+/g, ' ')} `;
  const types = [...new Set(cat.bases.flatMap((b) => (GENERIC.exec(b.family)?.[1]?.toUpperCase() === b.type.toUpperCase() ? [b.type.toUpperCase()] : [])))].sort((a, b) => b.length - a.length);
  // "PLA+", "PLA CF" and "PA12" are written in many ways; a filled one never counts as the plain one.
  const hit = types.find((x) => t.includes(` ${x} `) || t.includes(` ${x.replace('-', ' ')} `)) ?? types.find((x) => !x.includes('-') && new RegExp(`[ -]${x}[+]+[ -]`).test(t));
  return hit && !(!hit.includes('-') && /[ -](CF|GF)\d*[ +-]/.test(t)) ? hit : null;
}
/** The machine whose general settings a filament of one's own starts from: that of the app's defaults. The bed and the flow are capped for others when it is saved. */
const MACHINE = 'Bambu Lab A1 0.4 nozzle';
function settingsOf(cat: BambuCatalog, type: string): NonNullable<FilamentProduct['own']>['custom'] {
  const preset = genericPresetFor(cat, type, MACHINE), base = cat.bases.find((b) => preset && b.presets.includes(preset));
  if (!preset || !base) return null;
  // As far round the temperature of the general settings as their range goes: its middle is what is printed with.
  const t = preset.nozzleTempC, d = Math.max(0, Math.min(t - base.nozzleTempC.min, base.nozzleTempC.max - t));
  const bed = preset.bedTempC.texturedPei ?? preset.bedTempC.smoothPei ?? preset.bedTempC.engineeringPlate;
  return bed === null ? null : { densityGcm3: base.densityGcm3, nozzleTempC: { min: t - d, max: t + d }, bedTempC: bed, maxVolumetricSpeedMm3S: preset.maxVolumetricSpeedMm3S };
}

/** A colour for a name: that of the same name in the catalogue, else of its last word ("Dusty Rose": rose). */
function hexFor(name: string, all: readonly FilamentProduct[]): string[] | null {
  const { colours } = indexOf(all), n = norm(name).trim();
  if (!n) return null;
  for (const word of [n, ...n.split(' ').reverse()]) { const hex = colours.get(` ${word} `); if (hex) return [...hex]; }
  return null;
}
const GREY = '#9E9E9E', finishIn = (s: string): string => (/\bsilk/i.test(s) ? 'Silk' : /\bmatte?\b/i.test(s) ? 'Matte' : /galaxy|sparkle|glitter/i.test(s) ? 'Sparkle' : 'Standard');

function ownProduct(f: Filament, cat: BambuCatalog, like: FilamentProduct | null, colour: FilamentColour): FilamentProduct {
  const name = like?.name ?? (nameWith(f.brand, f.product || f.material) || 'Filament');
  if (like) return { ...like, id: `own:${like.id}`, colours: [colour], own: { custom: null, like: like.id } };
  const type = materialIn(f.material, cat) ?? materialIn(f.product, cat), custom = type ? settingsOf(cat, type) : null, base = type ? cat.bases.find((b) => b.family.toUpperCase() === `GENERIC ${type}`) : undefined;
  const sentence = `Uses Bambu Studio's general ${type} settings, because this filament is not in the catalog.`;
  return {
    id: `own:${norm(name).trim()}:${(type ?? f.material).toLowerCase()}`, name, vendor: f.brand || 'Other', type: type ?? (f.material || 'Unknown'), densityGcm3: base?.densityGcm3 ?? 0, diameterMm: 1.75,
    nozzleTempC: custom?.nozzleTempC ?? { min: 0, max: 0 }, bedTempC: { coolPlate: null, engineeringPlate: null, smoothPei: null, texturedPei: null }, softeningTempC: base?.softeningTempC ?? null, cooling: null, drying: { tempC: null, hours: null },
    minNozzleHrc: base?.minNozzleHrc ?? 0, finish: finishIn(`${f.product} ${f.colour}`), colours: [colour], own: { custom, like: null },
    presets: custom ? base!.presets.map((p) => ({ ...p, settings: { kind: 'generic', base: p.name, sentence, url: null } })) : [],
  };
}

/** There are settings to print with. */
export const canChoose = (f: FilamentProduct): boolean => !f.own || !!f.own.like || !!f.own.custom;

/** What a row is, to show and to choose. */
export interface Ref extends Known { product: FilamentProduct; spool: FilamentColour; /** Not in the catalogue. */ own: boolean; /** Its colour was not said: taken from its name, or grey. */ guessed: boolean }
export interface Resolved { refs: ReadonlyMap<string, Ref>; /** Of one's own, to put beside the catalogue. */ products: FilamentProduct[]; /** Rows that wait for the other brands. */ waiting: string[] }
/** The catalogue without what was put beside it: the same list for the same catalogue, as much is remembered for it. */
const plains = new WeakMap<object, readonly FilamentProduct[]>();
export function plainCatalogue(cat: BambuCatalog): readonly FilamentProduct[] {
  let p = plains.get(cat.filaments);
  if (!p) plains.set(cat.filaments, (p = cat.filaments.some((f) => f.own) ? cat.filaments.filter((f) => !f.own) : cat.filaments));
  return p;
}
export function withOwn(cat: BambuCatalog, own: readonly FilamentProduct[]): BambuCatalog {
  const all = plainCatalogue(cat), filaments = [...all, ...own];
  plains.set(filaments, all);
  return { ...cat, filaments };
}

/** Nothing was said about its color, and its name tells none. */
export const noColour = (r: Ref): boolean => r.guessed && r.spool.hex[0] === GREY;

/** `whole`: the other brands are there, so what is not found is not in the catalogue. */
export function resolve(rows: readonly { key: string; item: Filament }[], cat: BambuCatalog, all: readonly FilamentProduct[], whole: boolean): Resolved {
  const refs = new Map<string, Ref>(), own = new Map<string, FilamentProduct>(), waiting: string[] = [], byId = new Map(all.map((f) => [f.id, f]));
  for (const { key, item: f } of rows) {
    const { known, like } = matchRow(f, all);
    if (known) {
      const product = byId.get(known.productId)!;
      refs.set(key, { ...known, product, spool: product.colours.find((c) => c.name === known.colour)!, own: false, guessed: false });
      continue;
    }
    if (!whole) { waiting.push(key); continue; }
    const guess = f.hex.length ? null : hexFor(f.colour, all), hex = f.hex.length ? f.hex : guess ?? [GREY];
    const spool: FilamentColour = { code: f.code, name: f.colour || f.code || UNNAMED[0]!, hex: [...hex], kind: hex.length > 1 ? 'multicolour' : 'single' }, product = ownProduct(f, cat, like, spool), had = own.get(product.id);
    if (!had) own.set(product.id, product);
    else if (!had.colours.some((c) => c.name === spool.name)) had.colours.push(spool);
    refs.set(key, { productId: product.id, colour: spool.name, product: had ?? product, spool: had?.colours.find((c) => c.name === spool.name) ?? spool, own: true, guessed: !f.hex.length });
  }
  return { refs, products: [...own.values()], waiting };
}

/** A color without a name or code, as it is called now and as designs saved until 2026-12-31 call it. Written so that `tools/spelling.mjs` leaves the old one. */
const UNNAMED: readonly string[] = ['Unnamed color', 'Unnamed colo\u0075r'];
export function namedColor(product: FilamentProduct, name: string): FilamentColour | undefined {
  return product.colours.find((c) => c.name === name)
    ?? (product.own && UNNAMED.includes(name) ? product.colours.find((c) => UNNAMED.includes(c.name)) : undefined);
}

export function slotColor(cat: BambuCatalog, slot: { productId: string | null; name: string; colourName: string }) {
  const spool = spoolOfSlot(cat, slot);
  const product = spool && cat.filaments.find((f) => f.id === spool.productId);
  const color = product && namedColor(product, slot.colourName);
  return product && color ? { product, color } : null;
}

/** The filament of a design among those of the catalogue and one's own: a filament of one's own is not named by an id there. */
export function spoolOfSlot(cat: BambuCatalog | null, slot: { productId: string | null; name: string; vendor?: string; colourName: string } | null | undefined): Known | null {
  if (!slot) return null;
  const own = cat?.filaments.find((f) => f.own && f.own.like === slot.productId && f.name === slot.name && namedColor(f, slot.colourName));
  return own ? { productId: own.id, colour: namedColor(own, slot.colourName)!.name } : slot.productId ? { productId: slot.productId, colour: slot.colourName } : null;
}

// ---------------------------------------------------------------- the list of before

/** The list as it was kept until 2026-12-24: products by their ids. One that the catalogue has no longer keeps its id as its name. */
export function fromRolls(rolls: Iterable<Roll>, all: readonly FilamentProduct[]): Entries<Filament> {
  const byId = new Map(all.map((f) => [f.id, f])), out = new Map<string, Entry<Filament>>();
  for (const r of rolls) {
    const p = byId.get(r.productId), c = p?.colours.find((x) => x.name === r.colour);
    const item = { ...(p ? rowOf(p, c ?? null) : { ...NEW_FILAMENT, more: {}, product: r.productId.replace(/\s+/g, ' ') }), colour: r.colour, rolls: Math.min(r.rolls, ROLLS_MAX) }, key = freeKey(FILAMENTS.keyOf(item), out);
    out.set(key, { key, at: r.at, item: r.rolls ? item : null });
  }
  return new Map(join(FILAMENTS, out.values()));
}

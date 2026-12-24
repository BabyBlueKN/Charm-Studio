/**
 * Finding a filament (W-22): search over brand, name, material and colour, and the list of
 * recently used filaments, which is a browser preference and not part of a project.
 */
import type { FilamentColour, FilamentProduct } from '@charm-studio/catalog';

export interface FilamentQuery {
  text: string;
  /** Vendor name or '' for every brand. */
  brand: string;
  /** Material type or '' for every material. */
  material: string;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const words = (text: string) => fold(text).split(/\s+/).filter(Boolean);

const indexed = new WeakMap<FilamentProduct, { name: string; text: string; colours: string[] }>();
function indexOf(f: FilamentProduct) {
  let i = indexed.get(f);
  if (!i) {
    i = { name: fold(f.name), text: fold([f.vendor, f.name, f.type, ...(f.vendorData?.aliases ?? []), f.support ? 'support' : ''].join(' ')), colours: f.colours.map((c) => fold(`${c.name} ${c.code}`)) };
    indexed.set(f, i);
  }
  return i;
}

/** Words of the search that are not in the product's own name, so they must be a colour. */
function colourWords(f: FilamentProduct, text: string): string[] {
  const i = indexOf(f);
  return words(text).filter((w) => !i.text.includes(w));
}

/** PLA is always on top (owner, 2026-12-24), then its blends such as PLA-CF, then PETG; what only holds a print up comes last. */
const ease = (f: FilamentProduct) => (f.support ? 4 : f.type === 'PLA' ? 0 : /^PLA\b/.test(f.type) ? 1 : f.type === 'PETG' ? 2 : 3);

/**
 * Products that match, best first: the name starts with the search, then every word in the name, then
 * by colour; PLA before other materials, plain names before longer ones. Without a search PLA comes first and the rest keeps the catalogue's order.
 */
export function searchFilaments(list: readonly FilamentProduct[], q: FilamentQuery): FilamentProduct[] {
  const phrase = fold(q.text.trim());
  const hits: { f: FilamentProduct; rank: number }[] = [];
  for (const f of list) {
    if ((q.brand && f.vendor !== q.brand) || (q.material && f.type !== q.material)) continue;
    const rest = colourWords(f, q.text);
    const i = indexOf(f);
    if (rest.length && !i.colours.some((c) => rest.every((w) => c.includes(w)))) continue;
    hits.push({ f, rank: rest.length ? 2 : i.name.startsWith(phrase) ? 0 : 1 });
  }
  hits.sort((a, b) => (phrase ? a.rank - b.rank || ease(a.f) - ease(b.f) || a.f.name.length - b.f.name.length : ease(a.f) - ease(b.f)));
  return hits.map((h) => h.f);
}

/** The product's colours, those the search asks for first. */
export function coloursFor(f: FilamentProduct, text: string): { colours: FilamentColour[]; matching: number } {
  const rest = colourWords(f, text);
  if (!rest.length) return { colours: f.colours, matching: 0 };
  const i = indexOf(f);
  const hit = f.colours.filter((_, k) => rest.every((w) => i.colours[k]!.includes(w)));
  return { colours: [...hit, ...f.colours.filter((c) => !hit.includes(c))], matching: hit.length };
}

// ---------------------------------------------------------------- recently used

export interface RecentFilament { productId: string; colour: string }
export const RECENT_FILAMENTS_KEY = 'charm-studio:recent-filaments';
export const RECENT_MAX = 6;

/** Read the stored list; anything broken is dropped. */
export function parseRecent(raw: string | null): RecentFilament[] {
  try {
    const p = JSON.parse(raw ?? '[]') as unknown;
    if (!Array.isArray(p)) return [];
    return (p as Partial<RecentFilament>[])
      .filter((x): x is RecentFilament => typeof x?.productId === 'string' && typeof x.colour === 'string')
      .map(({ productId, colour }) => ({ productId, colour }))
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

export const withRecent = (list: readonly RecentFilament[], used: RecentFilament): RecentFilament[] =>
  [used, ...list.filter((r) => r.productId !== used.productId || r.colour !== used.colour)].slice(0, RECENT_MAX);

export function readRecent(): RecentFilament[] {
  try {
    return parseRecent(localStorage.getItem(RECENT_FILAMENTS_KEY));
  } catch {
    return []; // storage is off in this browser
  }
}

export function storeRecent(list: readonly RecentFilament[]): void {
  try {
    localStorage.setItem(RECENT_FILAMENTS_KEY, JSON.stringify(list));
  } catch {
    // Storage is off or full: the list then lasts until the page closes.
  }
}

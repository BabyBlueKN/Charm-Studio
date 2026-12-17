/** The spools the user owns, kept in this browser, and which of them fit the colours of a model. */
import { create } from 'zustand';
import { findSpool, nearestSpools, plainSpools, type BambuCatalog, type Spool, type SpoolMatch } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';

/** A spool as it is kept: by the names in the catalogue. */
export interface OwnedSpool { productId: string; colour: string }
export const SPOOLS_KEY = 'charm-studio:my-spools';

/** Read the stored list; anything broken is dropped. */
export function parseSpools(raw: string | null): OwnedSpool[] {
  try {
    const list = JSON.parse(raw ?? '[]') as unknown, seen = new Set<string>();
    if (!Array.isArray(list)) return [];
    return (list as Partial<OwnedSpool>[]).flatMap((x) => {
      if (typeof x?.productId !== 'string' || typeof x.colour !== 'string' || seen.has(`${x.productId} ${x.colour}`)) return [];
      seen.add(`${x.productId} ${x.colour}`);
      return [{ productId: x.productId, colour: x.colour }];
    });
  } catch {
    return [];
  }
}
function read(): OwnedSpool[] {
  try {
    return parseSpools(localStorage.getItem(SPOOLS_KEY));
  } catch {
    return []; // storage is off in this browser
  }
}

export const useSpools = create<{ owned: OwnedSpool[] }>(() => ({ owned: read() }));
// Another tab may have changed the list: never write over that.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === SPOOLS_KEY) useSpools.setState({ owned: parseSpools(e.newValue) }); });
/** False when the list could not be kept: it then lasts until the page closes. */
function keep(owned: OwnedSpool[]): boolean {
  useSpools.setState({ owned });
  try {
    localStorage.setItem(SPOOLS_KEY, JSON.stringify(owned));
    return true;
  } catch {
    return false;
  }
}
const same = (a: OwnedSpool, b: OwnedSpool): boolean => a.productId === b.productId && a.colour === b.colour;
export const addSpool = (s: OwnedSpool): boolean => keep([...useSpools.getState().owned.filter((o) => !same(o, s)), { productId: s.productId, colour: s.colour }]);
export const dropSpool = (s: OwnedSpool): boolean => keep(useSpools.getState().owned.filter((o) => !same(o, s)));

/* ------------------------------------------------------------------ the colours of a model */

export const FINISHES = ['Standard', 'Matte', 'Silk'] as const;
export type Finish = (typeof FINISHES)[number];
export interface InkPlan { hex: string; /** The nearest spool the user owns. */ own: SpoolMatch | null; /** Whether that is near enough. */ has: boolean; /** What to buy otherwise, the nearest first. */ buy: SpoolMatch[] }

const { same: SAME, close: CLOSE, choices, products } = splitterDefaults.filaments;
export const nearness = (distance: number): string => (distance <= SAME ? 'very close' : distance <= CLOSE ? 'close' : 'not close');

/** For every colour the nearest spool at hand, and where none is near enough, what to buy. `finish`: null for any. */
export function planInks(hexes: readonly string[], owned: readonly OwnedSpool[], cat: BambuCatalog, finish: Finish | null): InkPlan[] {
  const mine = owned.flatMap((o) => findSpool(cat.filaments, o.productId, o.colour) ?? []).filter((s) => !finish || s.finish === finish);
  const shop = plainSpools(cat.filaments.filter((f) => products.includes(f.name) && (!finish || f.finish === finish)));
  return hexes.map((hex) => {
    const own = nearestSpools(hex, mine, 1)[0] ?? null, has = !!own && own.distance <= CLOSE;
    return { hex, own, has, buy: has ? [] : nearestSpools(hex, shop, choices) };
  });
}
/** What to buy, each spool once. */
export function toBuy(plan: readonly InkPlan[]): Spool[] {
  const out = new Map<string, Spool>();
  for (const { spool } of plan.flatMap((p) => p.buy.slice(0, 1))) out.set(`${spool.productId} ${spool.colour}`, spool);
  return [...out.values()];
}
export const spoolName = (s: Spool): string => `${s.product} ${s.colour}${s.code ? ` (${s.code})` : ''}`;

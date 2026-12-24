/** What of the catalogue someone has: products and colours with the number of rolls. Every picker narrows the catalogue to it. It follows from the rows of the Inventory (inventory/stock.ts). */
import type { FilamentProduct } from '@charm-studio/catalog';
import { OWNED_MAX, ROLLS_MAX } from './ownedLimits';

export interface OwnedFilament { productId: string; colour: string; rolls: number }

export const same = (a: Pick<OwnedFilament, 'productId' | 'colour'>, b: Pick<OwnedFilament, 'productId' | 'colour'>): boolean => a.productId === b.productId && a.colour === b.colour;

export function entries(x: unknown): OwnedFilament[] {
  if (!Array.isArray(x)) return [];
  const out: OwnedFilament[] = [];
  for (const e of x as Partial<OwnedFilament>[]) {
    if (typeof e?.productId !== 'string' || typeof e.colour !== 'string') continue;
    const rolls = Number.isInteger(e.rolls) ? Math.min(Math.max(e.rolls!, 1), ROLLS_MAX) : 1;
    const item = { productId: e.productId, colour: e.colour, rolls };
    if (!out.some((o) => same(o, item)) && out.length < OWNED_MAX) out.push(item);
  }
  return out;
}

/** Read the stored list; anything broken is dropped. */
export function parseOwned(raw: string | null): OwnedFilament[] {
  try {
    return entries(JSON.parse(raw ?? '[]'));
  } catch {
    return [];
  }
}

/** The catalogue narrowed to the list: its products, each with only the colours on it. */
export function ownedProducts(all: readonly FilamentProduct[], owned: readonly OwnedFilament[]): FilamentProduct[] {
  const have = new Map<string, Set<string>>();
  for (const o of owned) have.set(o.productId, (have.get(o.productId) ?? new Set()).add(o.colour));
  return all.flatMap((f) => {
    const colours = f.colours.filter((c) => have.get(f.id)?.has(c.name));
    return colours.length ? [{ ...f, colours }] : [];
  });
}

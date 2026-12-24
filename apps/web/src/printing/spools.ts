/** Which of the filaments someone owns (`ownedFilaments.ts`) fit the colours of a model, and what to buy. */
import { findSpool, nearestSpools, plainSpools, type BambuCatalog, type Spool, type SpoolMatch } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import type { OwnedFilament } from './ownedFilaments';

/** A spool by the names in the catalogue. */
export type OwnedSpool = Pick<OwnedFilament, 'productId' | 'colour'>;

export const FINISHES = ['Standard', 'Matte', 'Silk'] as const;
export type Finish = (typeof FINISHES)[number];
export interface InkPlan { hex: string; /** The nearest spool the user owns. */ own: SpoolMatch | null; /** Whether that is near enough. */ has: boolean; /** What to buy otherwise, the nearest first. */ buy: SpoolMatch[]; /** The user chose this filament for it: it is `own`, or the only one to `buy`. */ chosen?: true }

const { same: SAME, close: CLOSE, choices, products, type: TYPE } = splitterDefaults.filaments;
export const nearness = (distance: number): string => (distance <= SAME ? 'very close' : distance <= CLOSE ? 'close' : 'not close');

/** The spools at hand that can be printed together: of PLA, or of anything when there is no PLA. */
export function atHand(owned: readonly OwnedSpool[], cat: BambuCatalog, finish: Finish | null = null): Spool[] {
  const all = owned.flatMap((o) => findSpool(cat.filaments, o.productId, o.colour) ?? []).filter((s) => !finish || s.finish === finish), usual = all.filter((s) => s.type === TYPE);
  return usual.length ? usual : all;
}
/** For every colour the nearest spool at hand, and where none is near enough, what to buy. `finish`: null for any. `chosen`: the filament a colour gets in any case. */
export function planInks(hexes: readonly string[], owned: readonly OwnedSpool[], cat: BambuCatalog, finish: Finish | null, chosen: Readonly<Record<string, OwnedSpool>> = {}): InkPlan[] {
  const mine = atHand(owned, cat, finish);
  const shop = plainSpools(cat.filaments.filter((f) => products.includes(f.name) && (!finish || f.finish === finish)));
  return hexes.map((hex) => {
    const want = chosen[hex], spool = want && findSpool(cat.filaments, want.productId, want.colour);
    if (spool) {
      const match = nearestSpools(hex, [spool], 1)[0]!, has = owned.some((o) => o.productId === want.productId && o.colour === want.colour);
      return { hex, own: has ? match : nearestSpools(hex, mine, 1)[0] ?? null, has, buy: has ? [] : [match], chosen: true };
    }
    const own = nearestSpools(hex, mine, 1)[0] ?? null, has = !!own && own.distance <= CLOSE;
    return { hex, own, has, buy: has ? [] : nearestSpools(hex, shop, choices) };
  });
}
/** What to print a model with, each spool once, and which of them (from 1) each colour gets. A colour in `left` takes the spool that looks nearest to it. */
export function spoolsToPrint(plan: readonly InkPlan[], left: readonly string[] = []): { spools: Spool[]; to: number[] } {
  const key = (s: Spool): string => `${s.productId} ${s.colour}`, best = (p: InkPlan): Spool | undefined => (p.has ? p.own!.spool : p.buy[0]?.spool);
  const spools = [...new Map(plan.filter((p) => !left.includes(p.hex)).flatMap((p) => { const s = best(p); return s ? [[key(s), s] as const] : []; })).values()];
  return { spools, to: plan.map((p) => {
    const s = left.includes(p.hex) ? nearestSpools(p.hex, spools, 1)[0]?.spool : best(p);
    return s ? spools.findIndex((o) => key(o) === key(s)) + 1 : 0;
  }) };
}
/** What to buy, each spool once. */
export function toBuy(plan: readonly InkPlan[]): Spool[] {
  const out = new Map<string, Spool>();
  for (const { spool } of plan.flatMap((p) => p.buy.slice(0, 1))) out.set(`${spool.productId} ${spool.colour}`, spool);
  return [...out.values()];
}
export const spoolName = (s: Spool): string => `${s.product} ${s.colour}${s.code ? ` (${s.code})` : ''}`;

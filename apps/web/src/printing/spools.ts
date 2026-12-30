/** Which of the filaments someone owns (`ownedFilaments.ts`) fit the colours of a model, and what to buy. */
import { colourDistance, colourTurn, findSpool, hueTurn, nearestSpools, plainSpools, type BambuCatalog, type Spool, type SpoolMatch } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import type { OwnedFilament } from './ownedFilaments';

/** A spool by the names in the catalogue. */
export type OwnedSpool = Pick<OwnedFilament, 'productId' | 'colour'>;

export const FINISHES = ['Standard', 'Matte', 'Silk'] as const;
export type Finish = (typeof FINISHES)[number];
export interface InkPlan { hex: string; /** The nearest spool the user owns. */ own: SpoolMatch | null; /** Whether that is near enough. */ has: boolean; /** What to buy otherwise, the nearest first. */ buy: SpoolMatch[]; /** The user chose this filament for it: it is `own`, or the only one to `buy`. */ chosen?: true;
  /** Other filaments for it, the best first: of those at home, or of all. */ others?: SpoolMatch[]; /** One of another brand whose colour is much nearer than the preferred one. */ closer?: SpoolMatch; /** Nothing was chosen, and nothing is to be chosen by itself: it has no filament yet. */ open?: true;
  /** The filament chosen for it, by name, when the catalogue does not have it any more: it has none until another one is chosen. */ gone?: string }
/** How filaments are found. `from`: out of all there are, or those at home. `bambu`: Bambu Lab first. `auto` false: only what was chosen by hand counts as chosen. */
export interface PaintWay { from: 'all' | 'mine'; bambu: boolean; auto: boolean }
/** Until something else is chosen under "Paint with filaments"; then only Bambu Lab is suggested, as its colours are there at once. */
const USUAL_WAY: PaintWay = { from: 'mine', bambu: true, auto: true };

const { same: SAME, close: CLOSE, choices, products, type: TYPE, brand: BRAND, paint: PAINT } = splitterDefaults.filaments;
export const nearness = (distance: number): string => (distance <= SAME ? 'very close' : distance <= CLOSE ? 'close' : 'not close');
/** How a filament looks beside a colour of the model: "very close", "a bit darker", "much darker". */
export function likeness(hex: string, { spool, distance }: SpoolMatch): string {
  return distance <= SAME ? 'very close' : `${distance <= CLOSE ? 'a bit' : 'much'} ${colourTurn(hex, spool.hex)}`;
}

const shops = new WeakMap<BambuCatalog, Map<string, Spool[]>>();
/** Of several colours, or speckled, though the catalogue gives it one code. Those of Bambu Lab say so themselves. */
const isOdd = (s: Spool): boolean => s.vendor !== BRAND && (PAINT.odd.some((w) => s.product.toLowerCase().includes(w)) || PAINT.oddColours.some((w) => s.colour.toLowerCase().includes(w)));
/** One that wants other settings than the plain ones on the same plate. */
const isSpecial = (s: Spool): boolean => PAINT.special.some((w) => `${s.product} ${s.type} ${s.finish}`.toLowerCase().includes(w));
/** What may be suggested: plain PLA of Bambu Lab for figures, and with `every` that of the other brands as far as they are loaded. */
function shopOf(cat: BambuCatalog, finish: Finish | null, every: boolean): Spool[] {
  const known = shops.get(cat) ?? new Map<string, Spool[]>(), key = `${finish} ${every}`;
  shops.set(cat, known);
  let list = known.get(key);
  if (!list) known.set(key, list = plainSpools(cat.filaments.filter((f) => (!finish || f.finish === finish) && (products.includes(f.name) || (every && PAINT.alsoOurs.includes(f.name))
    || (every && f.vendor !== BRAND && !f.own && f.type === TYPE && PAINT.finishes.includes(f.finish) && !f.vendorData?.noSettings && f.presets.length > 0)))).filter((s) => !isOdd(s) && !isSpecial(s)));
  return list;
}
/** The nearest first; one that shines, or of another hue, only before others when its colour is nearer by what that costs. `toBuy`: so for one of a less usual kind, which does not matter for one that is there already. */
function bestLooking(hex: string, spools: readonly Spool[], most: number, toBuy = false): SpoolMatch[] {
  const costs = new Map(nearestSpools(hex, spools, spools.length).map((m) => [m, m.distance + (m.spool.finish === 'Silk' ? PAINT.silkCosts : 0) + PAINT.hueCosts * hueTurn(hex, m.spool.hex) + (toBuy && PAINT.alsoOurs.includes(m.spool.product) ? PAINT.lineCosts : 0)]));
  // Keep distant owned colours as alternatives only after all eligible ones.
  return [...costs.keys()].sort((a, b) => {
    if (!toBuy && (a.distance <= CLOSE) !== (b.distance <= CLOSE)) return a.distance <= CLOSE ? -1 : 1;
    return costs.get(a)! - costs.get(b)!;
  }).slice(0, most);
}
/** The best filament for a colour, `more` others, and one of another brand that is much nearer. `bambu`: Bambu Lab first as long as its colour is close enough. */
export function matchColour(hex: string, spools: readonly Spool[], bambu: boolean, more: number = PAINT.more): { list: SpoolMatch[]; closer?: SpoolMatch } {
  const list = bestLooking(hex, spools, spools.length, true), first = list[0], liked = bambu ? list.find((m) => m.spool.vendor === BRAND) : undefined;
  if (!first || !liked || liked === first || liked.distance > CLOSE) return { list: list.slice(0, more + 1) };
  const closer = liked.distance - first.distance >= PAINT.muchCloser ? first : undefined, ours = list.filter((m) => m.spool.vendor === BRAND && m !== liked && m.distance <= CLOSE), rest = list.filter((m) => m !== liked && m !== closer && !ours.includes(m));
  return { list: [liked, ...(closer ? [closer] : []), ...ours, ...rest].slice(0, more + 1), ...(closer && { closer }) };
}

/** The spools at hand of one plain colour and no special plastic that can be printed together: of PLA, or of another kind when there is no PLA, but never PETG (owner, 2026-12-28). Others are only taken by hand. */
export function atHand(owned: readonly OwnedSpool[], cat: BambuCatalog, finish: Finish | null = null): Spool[] {
  const mine = new Set(owned.map((o) => `${o.productId} ${o.colour}`)), all = plainSpools(cat.filaments.filter((f) => owned.some((o) => o.productId === f.id))).filter((s) => mine.has(`${s.productId} ${s.colour}`) && !isOdd(s) && !isSpecial(s) && !PAINT.byHand.some((t) => s.type.startsWith(t)) && (!finish || s.finish === finish)), usual = all.filter((s) => s.type === TYPE);
  return usual.length ? usual : all;
}
/**
 * For every colour the filament it gets, and other choices. Of those at hand the nearest, and where none is near enough, what to buy; or of all
 * filaments the best one. `finish`: null for any. `chosen`: the filament a colour gets in any case.
 */
export function planInks(hexes: readonly string[], owned: readonly OwnedSpool[], cat: BambuCatalog, finish: Finish | null, chosen: Readonly<Record<string, OwnedSpool>> = {}, asked: PaintWay | null = null): InkPlan[] {
  const way = asked ?? USUAL_WAY, mine = atHand(owned, cat, finish), have = new Set(owned.map((o) => `${o.productId} ${o.colour}`)), has = (s: OwnedSpool): boolean => have.has(`${s.productId} ${s.colour}`);
  const shop = shopOf(cat, finish, !!asked), missing = shop.filter((s) => !has(s));
  return hexes.map((hex): InkPlan => {
    const want = chosen[hex], spool = want && findSpool(cat.filaments, want.productId, want.colour), near = bestLooking(hex, mine, PAINT.more + 1), own = near[0] ?? null;
    const all = way.from === 'all' ? matchColour(hex, shop, way.bambu) : null, wide = all && all.list.length > 0 ? all : null;
    const rest = (now: Spool): SpoolMatch[] => (wide?.list ?? near).filter((m) => !(m.spool.productId === now.productId && m.spool.colour === now.colour)).slice(0, PAINT.more);
    if (spool) {
      const match = nearestSpools(hex, [spool], 1)[0]!, at = has(want);
      return { hex, own: at ? match : own, has: at, buy: at ? [] : [match], chosen: true, others: rest(spool) };
    }
    // Nothing takes the place of one that is not known any more, and nothing is chosen where that was not wanted: others are only offered.
    const open = !want && !way.auto && way.from === 'mine';
    if (want || open) {
      const others = [...new Map([...(wide?.list ?? near), ...(wide || (own && own.distance <= CLOSE) ? [] : matchColour(hex, shop, way.bambu, choices - 1).list)].map((m) => [`${m.spool.productId} ${m.spool.colour}`, m])).values()];
      return { hex, own, has: false, buy: [], others, ...(open ? { open } : { gone: [cat.filaments.find((f) => f.id === want!.productId)?.name, want!.colour].filter(Boolean).join(' ') }) };
    }
    if (wide) {
      const best = wide.list[0]!, at = has(best.spool);
      return { hex, own: at ? best : own, has: at, buy: at ? [] : wide.list.filter((m) => !has(m.spool)).slice(0, choices), others: rest(best.spool), ...(wide.closer && { closer: wide.closer }) };
    }
    const near1 = !!own && own.distance <= CLOSE, buy = near1 ? { list: [] } : matchColour(hex, missing, way.bambu, choices - 1);
    return { hex, own, has: near1, buy: buy.list, others: own ? rest(own.spool) : [], ...(buy.closer && { closer: buy.closer }) };
  });
}
/** The filament a colour prints with; none where one still has to be chosen. */
export const spoolFor = (p: InkPlan): SpoolMatch | undefined => (p.has ? p.own! : p.buy[0]);
/** The colours that are needed and have no filament yet: their places in the plan. */
export const unchosen = (plan: readonly InkPlan[], left: readonly string[] = []): number[] => plan.flatMap((p, i) => (left.includes(p.hex) || spoolFor(p) ? [] : [i]));
/** Colours of the model that print with one filament, so that the difference between them goes: their places in the plan. */
export function sameSpool(plan: readonly InkPlan[], left: readonly string[] = []): number[][] {
  const by = new Map<number, number[]>();
  spoolsToPrint(plan, left).to.forEach((f, i) => { if (f) by.set(f, [...(by.get(f) ?? []), i]); });
  return [...by.values()].filter((l) => l.length > 1);
}
/** The two filaments that would be put together next: those that look most alike. `share`: how much of the model each colour has; the filament with more of it stays. */
export function nextToJoin(plan: readonly InkPlan[], left: readonly string[], share: readonly number[]): { from: Spool; into: Spool; hexes: string[]; distance: number } | null {
  const { spools, to } = spoolsToPrint(plan, left), area = spools.map((_, f) => share.reduce((n, v, i) => (to[i] === f + 1 ? n + v : n), 0));
  let best: { a: number; b: number; distance: number } | null = null;
  for (let a = 0; a < spools.length; a++) for (let b = a + 1; b < spools.length; b++) { const distance = colourDistance(spools[a]!.hex, spools[b]!.hex); if (!best || distance < best.distance) best = { a, b, distance }; }
  if (!best) return null;
  const [from, into] = area[best.a]! < area[best.b]! ? [best.a, best.b] : [best.b, best.a];
  return { from: spools[from]!, into: spools[into]!, hexes: plan.flatMap((p, i) => (to[i] === from + 1 && !left.includes(p.hex) ? [p.hex] : [])), distance: best.distance };
}
/**
 * What to print a model with, each spool once, and which of them (from 1) each colour really gets: the one place that says so. A colour in `left`
 * takes the spool that looks nearest to it. `to` is 0 where a filament still has to be chosen; in `all` each of those has a number of its own, after the spools.
 */
export function spoolsToPrint(plan: readonly InkPlan[], left: readonly string[] = []): { spools: Spool[]; to: number[]; all: number[] } {
  const key = (s: Spool): string => `${s.productId} ${s.colour}`, best = (p: InkPlan): Spool | undefined => (p.has ? p.own!.spool : p.buy[0]?.spool);
  const spools = [...new Map(plan.filter((p) => !left.includes(p.hex)).flatMap((p) => { const s = best(p); return s ? [[key(s), s] as const] : []; })).values()];
  const to = plan.map((p) => {
    const s = left.includes(p.hex) ? nearestSpools(p.hex, spools, 1)[0]?.spool : best(p);
    return s ? spools.findIndex((o) => key(o) === key(s)) + 1 : 0;
  });
  let more = spools.length;
  return { spools, to, all: to.map((f, i) => (f || left.includes(plan[i]!.hex) ? f : ++more)) };
}
/** What to buy, each spool once. */
export function toBuy(plan: readonly InkPlan[]): Spool[] {
  const out = new Map<string, Spool>();
  for (const { spool } of plan.flatMap((p) => p.buy.slice(0, 1))) out.set(`${spool.productId} ${spool.colour}`, spool);
  return [...out.values()];
}
export const spoolName = (s: Spool): string => `${s.product} ${s.colour}${s.code ? ` (${s.code})` : ''}`;

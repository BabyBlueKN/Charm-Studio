/** What to load for a print, plate after plate, in the order that needs the fewest changes (W-85). What the printer holds is only read; nothing is sent to it. */
import { colourDistance, filamentById, type BambuCatalog, type Spool } from '@charm-studio/catalog';
import type { LoadList } from '@charm-studio/bambu3mf/load';
import { nearness } from '../printing/spools';
import { place, type Placed, type Wanted } from './place';
import type { Roll } from './status';

export interface LoadStep { /** Counted from 0. */ plates: number[]; rows: Placed[] }
export interface LoadPlan { steps: LoadStep[]; /** Another order than that of the plates needs fewer changes. */ moved: boolean; /** Rolls to put in, over all steps. */ puts: number; /** Rolls that come out. */ outs: number }

/** Up to so many different loads every order is tried; with more, always the one that needs the fewest changes next. */
const TRY_ALL = 5;
const orders = (n: number): number[][] => (n < 2 ? [[...Array(n).keys()]] : orders(n - 1).flatMap((o) => Array.from({ length: n }, (_, k) => [...o.slice(0, n - 1 - k), n - 1, ...o.slice(n - 1 - k)])));

const putsOf = (rows: readonly Placed[]): number => new Set(rows.filter((r) => !r.there).map((r) => `${r.filament} ${r.at}`)).size;
function inOrder(order: readonly number[], lists: readonly LoadList[], wanted: readonly Wanted[], rolls: readonly Roll[]): { steps: LoadStep[]; puts: number; now: Roll[] } {
  let now = [...rolls], puts = 0;
  const steps = order.map((k, i) => {
    const later = order.slice(i + 1).flatMap((j) => lists[j]!.rows.flatMap((r) => wanted[r.filament - 1] ?? [])), { rows, after } = place(lists[k]!.rows, wanted, now, later);
    now = after;
    puts += putsOf(rows);
    return { plates: lists[k]!.plates, rows };
  });
  return { steps, puts, now };
}
export function planLoads(lists: readonly LoadList[], wanted: readonly Wanted[], rolls: readonly Roll[]): LoadPlan {
  const plain = lists.map((_, k) => k);
  let best = inOrder(plain, lists, wanted, rolls), order = plain;
  const look = (o: number[]): void => { const r = inOrder(o, lists, wanted, rolls); if (r.puts < best.puts) [best, order] = [r, o]; };
  if (lists.length <= TRY_ALL) { if (lists.length > 1) for (const o of orders(lists.length)) look(o); } else {
    const o: number[] = [];
    let now = [...rolls];
    while (o.length < lists.length) {
      const next = plain.filter((k) => !o.includes(k)).map((k) => ({ k, r: inOrder([k], lists, wanted, now) })).reduce((a, b) => (b.r.puts < a.r.puts ? b : a));
      o.push(next.k);
      now = next.r.now;
    }
    look(o);
  }
  return { steps: best.steps, moved: order.some((k, i) => k !== i), puts: best.puts, outs: best.steps.reduce((n, s) => n + new Set(s.rows.filter((r) => r.out).map((r) => r.at)).size, 0) };
}
/** In a few words. `buy`: how many of them are not at home. */
export function planWords({ puts, outs }: Pick<LoadPlan, 'puts' | 'outs'>, buy: number): string {
  return puts ? `${[`Put in ${puts}`, outs && `take out ${outs}`, buy && `buy ${buy}`].filter(Boolean).join(', ')}.` : 'Everything is loaded.';
}

/** A roll weighs this when the printer does not say how much it holds, grams. */
const ROLL = 1000;
/** Said when what is left is less than what the print takes. The printer only estimates it. */
export function runsOut(roll: Roll | undefined, needs: number): { left: number } | null {
  if (!roll || roll.left === null) return null;
  const left = Math.round((roll.left / 100) * (roll.full ?? ROLL));
  return left < needs ? { left } : null;
}
/** The filament of the catalogue that is in a slot: by the number that the printer has for it, and the colour. Null where that is not sure. */
export function spoolIn(cat: BambuCatalog | null, r: Roll): Spool | null {
  const p = cat && r.line && r.hex ? filamentById(cat, r.code) : undefined, best = p?.colours.filter((c) => c.kind === 'single' && /^#[0-9a-f]{6}/i.test(c.hex[0] ?? '')).map((c) => ({ c, d: colourDistance(r.hex!, c.hex[0]!.slice(0, 7)) })).sort((a, b) => a.d - b.d)[0];
  return p && best && nearness(best.d) === 'very close' ? { productId: p.id, vendor: p.vendor, product: p.name, type: p.type, finish: p.finish, colour: best.c.name, code: best.c.code, hex: best.c.hex[0]!.slice(0, 7) } : null;
}

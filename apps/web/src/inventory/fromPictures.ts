/** Pictures of a purchase become rows to check (W-71): read one after another, joined, with what is not sure said. */
import type { BambuCatalog } from '@charm-studio/catalog';
import { ROLLS_MAX } from '../printing/ownedLimits';
import { FILAMENTS, samePurchase, withSign } from './filaments';
import { bothCost, canCost, priceOf, type Given, type Reading } from './given';
import type { Reader } from './ocr';
import type { Box } from './lines';
import { readRows, type PictureRow } from './pictureRows';
import { markOf } from './readBefore';

export const TWICE = 'It is on two of the pictures. It is counted once.', MAYBE_TWICE = 'Is this one purchase on two pictures? It is counted once. If it was two, add the other one by hand.', NAMED_TWICE = 'It is named twice. Its rolls are added together.', TWO_PRICES = 'Its price is not clear, so it has none. You can write what one roll cost.', TOO_MANY = `Together these are more than ${ROLLS_MAX} rolls. Check the numbers.`;
const around = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
interface Seen extends PictureRow { cut: string; order: string }
/**
 * Of several pictures: the same filament on two of them is most often one order in two parts, and counted once; on one picture its rolls add up. Two orders are two
 * purchases and stay two rows, each with its own day and price, and so do rolls of another weight.
 */
export function joinPictures(pages: readonly (readonly Seen[])[]): Seen[] {
  const out: (Seen & { /** Its rolls on each picture. */ on: Map<number, number> })[] = [];
  for (const [page, rows] of pages.entries()) for (const r of rows) {
    const key = FILAMENTS.keyOf(r.item), alike = key ? out.filter((o) => FILAMENTS.keyOf(o.item) === key && o.item.grams === r.item.grams) : [];
    // An order that was not read can be any of the others, unless its day, shop or price speaks against it.
    const could = canCost(r), same = (o: Seen): boolean => { const c = canCost(o); return samePurchase({ ...o.item, price: '' }, { ...r.item, price: '' }) && (!c.length || !could.length || bothCost(c, could).length > 0); };
    const had = alike.find((o) => o.order === r.order && !!r.order) ?? alike.find((o) => (!o.order || !r.order) && same(o)), here = (had?.on.get(page) ?? 0) + r.item.rolls;
    if (!had || here > ROLLS_MAX) {
      const unsure = had ? [...r.unsure, TOO_MANY] : r.unsure;
      if (had && !had.unsure.includes(TOO_MANY)) had.unsure = [...had.unsure, TOO_MANY];
      out.push({ ...r, unsure, on: new Map([[page, r.item.rolls]]) });
      continue;
    }
    const again = had.on.has(page);
    const known = !!had.order && had.order === r.order, before = canCost(had), rolls = had.item.rolls;
    had.on.set(page, here);
    had.order ||= r.order;
    const now = Math.max(...had.on.values()), unclear = before.length > 1 || could.length > 1, both = !before.length || !could.length ? [...before, ...could] : bothCost(before, could);
    // What was surely for one roll counts. What stood there for so many rolls stays as it is. Else one roll has the only price that fits both, or it takes the person to say it.
    const unit = [had, r].find((x) => x.cost === undefined && x.total === undefined && x.item.price)?.item.price, kept = again || unit ? undefined : [{ p: had, n: rolls, of: before }, { p: r, n: r.item.rolls, of: could }].find((x) => x.n === now && x.of.length > 0 && x.of.length === both.length && (x.p.cost ?? x.p.total) !== undefined)?.p;
    const open = !kept && (again ? before.length !== could.length || unclear || both.length !== before.length : both.length !== 1 && before.length + could.length > 0);
    const said = (text: string): string => [had, r].flatMap((x) => [x.item.price, x.cost ?? '', x.total ?? '']).reduce(withSign, text);
    const paid = { cost: kept?.cost && said(kept.cost), total: kept?.total && said(kept.total) }, price = kept ? priceOf(paid, now) : open ? '' : said(unit ?? both[0]?.price ?? '');
    if (open) had.asks = [...new Set([...had.asks, TWO_PRICES])];
    delete had.cost; delete had.total;
    if (paid.cost !== undefined) had.cost = paid.cost;
    if (paid.total !== undefined) had.total = paid.total;
    had.item = { ...had.item, price, rolls: now };
    had.unsure = [...new Set([...had.unsure, ...r.unsure, again ? NAMED_TWICE : unclear && !known ? MAYBE_TWICE : TWICE])];
    had.asks = [...new Set([...had.asks, ...r.asks])];
  }
  return out;
}

export interface Progress { at: number; of: number }
/** Null: it was stopped. The pieces that were cut out are let go unless they are given back. */
export async function readPictures(files: readonly Blob[], cat: BambuCatalog, say: (p: Progress) => void, stop: AbortSignal): Promise<Reading | { problem: string } | null> {
  const cuts = new Set<string>(), several = files.length > 1;
  let reader: Reader | null = null, given: Reading | { problem: string } | null = null;
  const work = async (): Promise<Reading | { problem: string } | null> => {
    const ocr = await import('./ocr').catch(() => null);
    if (stop.aborted) return null;
    reader = (await ocr?.openReader(stop).catch(() => null)) ?? null;
    if (stop.aborted) { reader?.end(); return null; }
    if (!reader) return { problem: 'What reads the letters did not load. Reload the page and try again, or use “From a list”.' };
    const pages: Seen[][] = [], bad: string[] = [];
    for (const [i, f] of files.entries()) {
      say({ at: i + 1, of: files.length });
      const page = await reader.open(f), which = several ? `Picture ${i + 1}` : 'This picture';
      if (stop.aborted) return null;
      if (page !== 'ready') { bad.push(page ? `${which} has too many points to be opened here. Take a screenshot of it, or save it smaller.` : `${which} cannot be opened here. Save it as JPEG or PNG, or take a screenshot.`); continue; }
      const read = readRows(await reader.lines(), cat), seen: Seen[] = [];
      for (const r of read.rows) {
        if (r.rollsAt !== undefined) {
          const n = r.rollsAt && (await reader.number(r.rollsAt));
          if (n) r.item.rolls = n; else r.unsure.push('No number of rolls could be read. One is assumed.');
        }
        const png = await reader.cut(r.rollsAt ? around(r.box, r.rollsAt) : r.box).catch(() => null);
        if (stop.aborted) return null;
        const cut = png ? URL.createObjectURL(png) : '';
        if (cut) cuts.add(cut);
        seen.push({ ...r, order: read.order, cut });
      }
      pages.push(seen);
    }
    if (bad.length === files.length) return { problem: bad.join(' ') };
    const rows = joinPictures(pages).map(({ item, unsure, asks, cost, total, cut }, id): Given => ({ id, item: cost === undefined && total === undefined ? item : { ...item, price: priceOf({ cost, total }, item.rolls) }, unsure, asks, ...(cost !== undefined && { cost }), ...(total !== undefined && { total }), cut, on: !!FILAMENTS.keyOf(item) && !unsure.length }));
    return { rows, bad: [], notes: bad, stock: false, mark: markOf(rows) };
  };
  const ended = new Promise<null>((done) => { if (stop.aborted) done(null); else stop.addEventListener('abort', () => done(null), { once: true }); });
  try {
    given = await Promise.race([work(), ended]);
    return given;
  } catch {
    return stop.aborted ? null : { problem: 'The picture could not be read. Try a sharper one, or use “From a list”.' };
  } finally {
    (reader as Reader | null)?.end();
    const shown = new Set(given && 'rows' in given ? given.rows.map((r) => r.cut) : []);
    for (const c of cuts) if (!shown.has(c)) URL.revokeObjectURL(c);
  }
}
/** They are not shown after all. */
export const letGo = (r: Reading | { problem: string } | null): void => { if (r && 'rows' in r) for (const { cut } of r.rows) if (cut) URL.revokeObjectURL(cut); };

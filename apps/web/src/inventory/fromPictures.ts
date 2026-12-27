/** Pictures of a purchase become rows to check (W-71): read one after another, joined, with what is not sure said. */
import type { BambuCatalog } from '@charm-studio/catalog';
import { FILAMENTS } from './filaments';
import type { Given, Reading } from './given';
import { readRows, type Box, type PictureRow } from './pictureRows';
import { markOf } from './readBefore';

export const TWICE = 'It is on two of the pictures. It is counted once.';
const around = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
interface Seen extends PictureRow { cut: string; order: string }
/** Of several pictures: the same filament on two of them is most often one order in two parts; of two orders it is two purchases. */
export function joinPictures(pages: readonly (readonly Seen[])[]): Seen[] {
  const out: (Seen & { page: number })[] = [];
  for (const [page, rows] of pages.entries()) for (const r of rows) {
    const key = FILAMENTS.keyOf(r.item), had = key ? out.find((o) => FILAMENTS.keyOf(o.item) === key) : undefined;
    if (!had) { out.push({ ...r, page }); continue; }
    const other = had.page !== page && !(had.order && r.order && had.order !== r.order);
    had.item = { ...had.item, rolls: other ? Math.max(had.item.rolls, r.item.rolls) : had.item.rolls + r.item.rolls };
    had.unsure = [...new Set([...had.unsure, ...r.unsure, other ? TWICE : 'It is named twice. Its rolls are added together.'])];
  }
  return out;
}

export interface Progress { at: number; of: number }
/** Null: it was stopped. */
export async function readPictures(files: readonly Blob[], cat: BambuCatalog, say: (p: Progress) => void, stop: AbortSignal): Promise<Reading | { problem: string } | null> {
  const ocr = await import('./ocr').catch(() => null), reader = await ocr?.openReader().catch(() => null);
  if (!ocr || !reader) return stop.aborted ? null : { problem: 'What reads the letters did not load. Reload the page and try again, or use “From a list”.' };
  const ended = new Promise<null>((done) => stop.addEventListener('abort', () => { reader.end(); done(null); }));
  const work = async (): Promise<Reading | { problem: string } | null> => {
    const pages: Seen[][] = [], bad: string[] = [];
    for (const [i, f] of files.entries()) {
      say({ at: i + 1, of: files.length });
      const page = await ocr.pageOf(f);
      if (!page) { bad.push(files.length > 1 ? `Picture ${i + 1} cannot be opened here.` : 'This picture cannot be opened here.'); continue; }
      const read = readRows(await reader.lines(page), cat), seen: Seen[] = [];
      for (const r of read.rows) {
        if (r.rollsAt !== undefined) {
          const n = r.rollsAt && (await reader.number(page, r.rollsAt));
          if (n) r.item.rolls = n; else r.unsure.push('No number of rolls could be read. One is assumed.');
        }
        const png = await new Promise<Blob | null>((done) => ocr.cutOut(page, r.rollsAt ? around(r.box, r.rollsAt) : r.box).toBlob(done));
        if (stop.aborted) { [...pages, seen].flat().forEach((s) => URL.revokeObjectURL(s.cut)); return null; }
        seen.push({ ...r, order: read.order, cut: png ? URL.createObjectURL(png) : '' });
      }
      page.picture.close();
      pages.push(seen);
    }
    if (bad.length === files.length) return { problem: `${files.length > 1 ? 'These pictures cannot' : 'This picture cannot'} be opened here. Save ${files.length > 1 ? 'them' : 'it'} as JPEG or PNG, or take a screenshot.` };
    const joined = joinPictures(pages);
    pages.flat().filter((s) => !joined.some((j) => j.cut === s.cut)).forEach((s) => URL.revokeObjectURL(s.cut));
    const rows = joined.map(({ item, unsure, cut }, id): Given => ({ id, item, unsure, cut, on: !!FILAMENTS.keyOf(item) && !unsure.length }));
    return { rows, bad: [], notes: bad, stock: false, mark: markOf(rows) };
  };
  try { return await Promise.race([work(), ended]); } catch { return stop.aborted ? null : { problem: 'The picture could not be read. Try a sharper one, or use “From a list”.' }; } finally { reader.end(); }
}

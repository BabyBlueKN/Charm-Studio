/** "Position for me" for the list of several files: the parts wait in the export worker, and lie there as it says. */
import { create } from 'zustand';
import { sheetLaidBackInWorker, sheetLayInWorker, sheetShapeInWorker } from '../export/client';
import type { SheetPartSaid } from '../export/sheetParts';
import type { LaidPart } from './layAll';
import { laidParts, layRunner, putBack, type LayState } from './layRun';
import { changed, useSheet, type Sheet } from './sheet';

/** `of`: each part that was looked at as it was then, so that nothing is said of one that was turned, made larger or painted since. `still`: those that cannot be turned. */
interface Laid { busy: LayState['busy']; problem: string | null; parts: readonly LaidPart[]; of: Readonly<Record<string, SheetPartSaid>>; still: readonly string[] }
const NONE: Laid = { busy: null, problem: null, parts: [], of: {}, still: [] };
export const useSheetLay = create<Laid>(() => NONE);
const set = useSheetLay.setState, runner = layRunner();
const partsNow = ({ files }: Pick<Sheet, 'files'>): Map<string, SheetPartSaid> => new Map(files.flatMap((f) => f.parts.map((p) => [p.id, p])));
const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** What still holds for the parts as they lie now. */
export function sheetLaid({ parts, of }: Pick<Laid, 'parts' | 'of'>, files: Sheet['files']): LaidPart[] {
  const now = partsNow({ files });
  return parts.filter((p) => of[p.key] && now.get(p.key) === of[p.key]);
}
export function stopSheetLay(): void { runner.stop(); set({ busy: null }); }
/** Keeps what is said, of the parts as they are now. */
function say(parts: readonly LaidPart[], still = useSheetLay.getState().still): void { const now = partsNow(useSheet.getState()); set({ busy: null, parts, still, of: Object.fromEntries(parts.flatMap((p) => { const q = now.get(p.key); return q ? [[p.key, q]] : []; })) }); }

/** `whole`: all of them were asked for, and nothing said before counts. */
export async function laySheet(keys: readonly string[], whole: boolean): Promise<void> {
  const files = useSheet.getState().files, was = partsNow({ files }), before = whole ? [] : sheetLaid(useSheetLay.getState(), files);
  set({ busy: { done: 0, all: keys.length }, problem: null, parts: before });
  try {
    const still: string[] = [], found = await runner.look(keys, async (id) => { const shape = await sheetShapeInWorker(id); if (!shape) still.push(id); return shape; }, (done) => set({ busy: { done, all: keys.length } }));
    if (!found) return;
    // One that was changed meanwhile lies otherwise than what was looked at.
    const now = partsNow(useSheet.getState());
    for (const id of found.keys()) if (now.get(id) !== was.get(id)) found.delete(id);
    const downs = Object.fromEntries([...found].flatMap(([id, p]) => (p.turned ? [[id, p.best.down]] : [])));
    if (Object.keys(downs).length) changed(await sheetLayInWorker(downs));
    say(laidParts(keys, found, before), still);
  } catch (e) {
    set({ busy: null, problem: errorText(e) });
  }
}
/** Those that were turned as they lay before; the rest of what is said still holds. */
export async function laySheetBack(keys?: readonly string[]): Promise<void> {
  const list = sheetLaid(useSheetLay.getState(), useSheet.getState().files), of = list.filter((p) => p.turned && (!keys || keys.includes(p.key))).map((p) => p.key);
  try {
    changed(await sheetLaidBackInWorker(of));
    say(keys ? of.reduce<LaidPart[]>(putBack, list) : []);
  } catch (e) {
    set({ problem: errorText(e) });
  }
}

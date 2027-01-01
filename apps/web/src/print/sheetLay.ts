/** "Position for me" for the list of several files: the parts wait in the export worker, and lie there as it says. */
import { create } from 'zustand';
import { sheetLaidBackInWorker, sheetLayInWorker, sheetShapeInWorker } from '../export/client';
import type { SheetPartSaid } from '../export/sheetParts';
import type { LaidPart } from './layAll';
import { laidParts, layRunner, putBack, type LayState } from './layRun';
import { changed, holdParts, itemKey, itemsOf, useSheet, type Sheet } from './sheet';

/**
 * `of`: each part that was looked at as it was then, so that nothing is said of one that was turned, made larger or painted since. `still`: those that cannot be turned.
 * `taken`: the places by hand that the turned parts lost, given back by Undo for each copy still at its place in `left`.
 */
interface Laid { busy: LayState['busy']; problem: string | null; parts: readonly LaidPart[]; of: Readonly<Record<string, SheetPartSaid>>; still: readonly string[]; taken: Sheet['stays']; left: Sheet['stays'] | null }
export const NO_LAY: Laid = { busy: null, problem: null, parts: [], of: {}, still: [], taken: {}, left: null };
export const useSheetLay = create<Laid>(() => NO_LAY);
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

/** Parts that lie otherwise now. `back`: these get their places by hand back. */
function turned(list: readonly SheetPartSaid[], back: ReadonlySet<string> | null): void {
  const sheet = useSheet.getState(), was = sheet.stays, { left, taken } = useSheetLay.getState();
  const active = new Set(itemsOf(sheet).map(itemKey));
  const mine = Object.entries(taken).filter(([key]) => active.has(key) && (left?.[key] === was[key] || sheet.held.has(key)));
  const of = (key: string): string => key.slice(0, key.lastIndexOf(' '));
  if (back) holdParts([...sheet.held].filter((key) => back.has(of(key))), false);
  changed(list);
  if (back) useSheet.setState((s) => ({ stays: { ...s.stays, ...Object.fromEntries(mine.filter(([k]) => back.has(of(k)))) } }));
  const now = useSheet.getState().stays;
  set({ left: now, taken: Object.fromEntries(back ? mine.filter(([k]) => !back.has(of(k))) : [...mine, ...Object.entries(was).filter(([k]) => !now[k])]) });
}
export async function laySheet(keys: readonly string[]): Promise<void> {
  const was = partsNow(useSheet.getState());
  set({ busy: { done: 0, all: keys.length }, problem: null });
  try {
    const still: string[] = [], found = await runner.look(keys, async (id) => { const shape = await sheetShapeInWorker(id); if (!shape) still.push(id); return shape; }, (done) => set({ busy: { done, all: keys.length } }));
    if (!found) return;
    // One that was changed meanwhile lies otherwise than what was looked at.
    const { files } = useSheet.getState(), now = partsNow({ files }), before = sheetLaid(useSheetLay.getState(), files);
    for (const id of found.keys()) if (now.get(id) !== was.get(id)) found.delete(id);
    const downs = Object.fromEntries([...found].flatMap(([id, p]) => (p.turned ? [[id, p.best.down]] : [])));
    if (Object.keys(downs).length) turned(await sheetLayInWorker(downs), null);
    say(laidParts(keys, found, before), still);
  } catch (e) {
    set({ busy: null, problem: errorText(e) });
  }
}
/** Those of them that were turned as they lay before, each where it was. A full Undo includes parts held after they were turned. */
export async function laySheetBack(keys: readonly string[], whole: boolean): Promise<void> {
  const list = sheetLaid(useSheetLay.getState(), useSheet.getState().files), of = list.filter((p) => p.turned && (whole || keys.includes(p.key))).map((p) => p.key);
  try {
    const back = await sheetLaidBackInWorker(of);
    turned(back, new Set(back.map((p) => p.id)));
    say(whole ? list.filter((p) => p.turned && !back.some((q) => q.id === p.key)) : of.reduce<LaidPart[]>(putBack, list));
  } catch (e) {
    set({ problem: errorText(e) });
  }
}

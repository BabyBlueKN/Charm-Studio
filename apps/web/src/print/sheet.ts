/**
 * Parts of several files on shared plates (W-83 a): which files, how many of each part, what is printed already, and what stays where somebody put it.
 * The shapes wait in the export worker; here are only their names and choices. As long as the page is open.
 */
import { create } from 'zustand';
import type { Stay } from '@charm-studio/bambu3mf';
import { sheetDefaults } from '@charm-studio/defaults';
import { sheetAddInWorker, sheetDropInWorker, sheetHeldInWorker, sheetScaleInWorker, sheetTurnInWorker } from '../export/client';
import type { SheetAdded, SheetItem } from '../export/worker';
import type { SheetPartSaid } from '../export/sheetParts';

export interface SheetFile { id: string; name: string; /** How high it stands, mm; 0: not known. */ heightMm: number; /** The file does not say how large it is. */ guess: boolean; /** Something in it is not taken over. */ ignored: boolean; parts: readonly SheetPartSaid[] }
export interface SheetChoice { copies: number; /** Printed already. */ done: boolean }
type Spool = { productId: string; colour: string };
export interface Sheet {
  /** The list is what the Print page shows. */ on: boolean;
  files: readonly SheetFile[];
  choices: Readonly<Record<string, SheetChoice>>;
  /** By the id of the part and its number (`itemKey`). */
  stays: Readonly<Record<string, Stay>>;
  /** The filament that was chosen for a colour. */
  chosen: Readonly<Record<string, Spool>>;
  support: boolean;
  /** What is being read. */ reading: string | null;
  problems: readonly string[];
}
export const NO_SHEET: Sheet = { on: false, files: [], choices: {}, stays: {}, chosen: {}, support: true, reading: null, problems: [] };
export const useSheet = create<Sheet>(() => NO_SHEET);
const set = useSheet.setState, get = useSheet.getState;
const ONE: SheetChoice = { copies: 1, done: false };
export const choiceOf = (choices: Sheet['choices'], id: string): SheetChoice => choices[id] ?? ONE;
export const itemKey = (i: Pick<SheetItem, 'id' | 'copy'>): string => `${i.id} ${i.copy}`;

/** Everything that is printed, in the order of the list. */
export const itemsOf = ({ files, choices, stays }: Pick<Sheet, 'files' | 'choices' | 'stays'>): SheetItem[] =>
  files.flatMap((f) => f.parts).flatMap(({ id }) => { const { copies, done } = choiceOf(choices, id); return done ? [] : Array.from({ length: copies }, (_, k): SheetItem => { const stay = stays[itemKey({ id, copy: k + 1 })]; return { id, copy: k + 1, ...(stay && { stay }) }; }); });
/** The colours of what is printed, in the order of the list. */
export const hexesOf = ({ files, choices }: Pick<Sheet, 'files' | 'choices'>): string[] => [...new Set(files.flatMap((f) => f.parts).filter((p) => !choiceOf(choices, p.id).done).flatMap((p) => p.hexes))];
/** What stays, but for parts that are not there any more. */
const staysOf = (stays: Sheet['stays'], keep: (id: string, copy: number) => boolean): Sheet['stays'] => Object.fromEntries(Object.entries(stays).filter(([k]) => { const at = k.lastIndexOf(' '); return keep(k.slice(0, at), Number(k.slice(at + 1))); }));

const MODEL = /\.(3mf|stl|obj|glb)$/i, BESIDE = /\.(mtl|png|jpe?g|webp)$/i;
/** Which files hold shapes, those that go with an OBJ, and those that cannot be used. */
export function sortFiles<F extends { name: string }>(files: readonly F[]): { models: F[]; beside: F[]; no: string[] } {
  const models = files.filter((f) => MODEL.test(f.name)), beside = files.filter((f) => BESIDE.test(f.name)), obj = models.some((f) => /\.obj$/i.test(f.name));
  return { models, beside: obj ? beside : [], no: files.filter((f) => !models.includes(f) && !(obj && beside.includes(f))).map((f) => f.name) };
}
let made = 0;
const said = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const take = (id: string, name: string, a: SheetAdded): void => set((s) => ({ files: [...s.files, { id, name, heightMm: a.heightMm, guess: a.guess, ignored: a.ignored, parts: a.parts }] }));
let work: Promise<void> = Promise.resolve();
/** One after another, in the order they were given. One that cannot be read does not keep the others out. */
export function addFiles(list: readonly File[]): Promise<void> {
  const { models, beside, no } = sortFiles(list);
  set({ on: true, problems: no.length ? [`${no.join(', ')}: only 3MF, STL, OBJ and GLB files have parts to print.`] : [] });
  return (work = work.then(async () => {
    for (const file of models) {
      const id = `file${++made}`;
      set({ reading: file.name });
      try {
        const a = await sheetAddInWorker({ id, file, others: /\.obj$/i.test(file.name) ? beside : [], triangles: sheetDefaults.mostTriangles });
        const n = get().files.reduce((m, f) => m + f.parts.length, 0);
        if (n + a.parts.length > sheetDefaults.mostParts) { sheetDropInWorker(a.parts.map((p) => p.id)); throw new Error(`A list holds up to ${sheetDefaults.mostParts} parts.`); }
        take(id, file.name, a);
      } catch (e) {
        set((s) => ({ problems: [...s.problems, `${file.name}: ${said(e)}`] }));
      }
    }
    set({ reading: null });
  }));
}
/** The parts of the model in view, as they lie on its own page, with their filaments. */
export async function addHeld(ask: Omit<Parameters<typeof sheetHeldInWorker>[0], 'id'>, name: string, spools: readonly Spool[]): Promise<boolean> {
  const id = `file${++made}`, a = await sheetHeldInWorker({ ...ask, id });
  if (!a) return false;
  take(id, name, a);
  set((s) => ({ on: true, problems: [], chosen: { ...s.chosen, ...Object.fromEntries(ask.hexes.flatMap((h, i) => (spools[i] ? [[h, spools[i]!]] : []))) } }));
  return true;
}
export const openSheet = (on: boolean): void => set({ on });
export function loseFile(id: string): void {
  const f = get().files.find((q) => q.id === id), gone = new Set(f?.parts.map((p) => p.id));
  sheetDropInWorker([...gone]);
  set((s) => ({ files: s.files.filter((q) => q.id !== id), choices: Object.fromEntries(Object.entries(s.choices).filter(([k]) => !gone.has(k))), stays: staysOf(s.stays, (k) => !gone.has(k)) }));
}
export function choose(id: string, change: Partial<SheetChoice>): void {
  set((s) => {
    const next = { ...choiceOf(s.choices, id), ...change }, copies = Math.max(1, Math.min(sheetDefaults.mostCopies, Math.round(next.copies) || 1));
    return { choices: { ...s.choices, [id]: { ...next, copies } }, stays: staysOf(s.stays, (k, copy) => k !== id || (!next.done && copy <= copies)) };
  });
}
const changed = (list: readonly SheetPartSaid[]): void => { const by = new Map(list.map((p) => [p.id, p])); set((s) => ({ files: s.files.map((f) => (f.parts.some((p) => by.has(p.id)) ? { ...f, parts: f.parts.map((p) => by.get(p.id) ?? p) } : f)), stays: staysOf(s.stays, (k) => !by.has(k)) })); };
export async function setHeight(id: string, heightMm: number): Promise<void> {
  const f = get().files.find((q) => q.id === id);
  if (!f || !(f.heightMm > 0) || !(heightMm > 0) || !Number.isFinite(heightMm)) return;
  const list = await sheetScaleInWorker(f.parts.map((p) => p.id), heightMm / f.heightMm);
  changed(list);
  set((s) => ({ files: s.files.map((q) => (q.id === id ? { ...q, heightMm, guess: false } : q)) }));
}
export async function turnPart(id: string, flat: boolean): Promise<void> { const p = await sheetTurnInWorker(id, flat); if (p) changed([p]); }
export const giveSpool = (hex: string, spool: Spool): void => set((s) => ({ chosen: { ...s.chosen, [hex]: spool } }));
export const setSupport = (support: boolean): void => set({ support });
/** Each of these stays there; null: it may go anywhere again. */
export const stay = (list: Readonly<Record<string, Stay | null>>): void => set((s) => ({ stays: Object.fromEntries(Object.entries({ ...s.stays, ...list }).flatMap(([k, v]) => (v ? [[k, v]] : []))) }));

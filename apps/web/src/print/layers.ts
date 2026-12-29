/**
 * "Show the layers" (W-65, slice 3): makes the file that "Save for Bambu Studio" would save, has it sliced on the owner's computer and keeps
 * what each plate prints, with that file, until something changes. One at a time, for the page as a whole: it goes on while another tab is open.
 */
import { create } from 'zustand';
import type { PrintSide } from '@charm-studio/document';
import type { Made, MadeFile } from '../printing/madeFiles';
import { slicerThere, sliceProject, type SliceProblem, type SliceState, type SliceTools } from '../printing/sliceClient';
import type { LookPart } from '../printing/lookFor';
import type { ShownPlate, Thrown } from '../printing/shownLayers';
import type { ModelState } from '../split/model';

/** What the layers would be of, now. */
export interface LayersSource {
  /** The design or the model. */
  subject: string;
  /** Everything the file depends on. As long as each is the same, the layers are those of this file. */
  of: readonly unknown[];
  /** The file, as it is saved. Null, and said why, when it cannot be made. */
  make: () => Promise<Made | null>;
  /** The plates on the page, and where each is in the files. */
  plates: readonly { key: string; plate: number; side?: PrintSide | undefined; /** Which of the files, counted from 0, where each printer has its own. */ file?: number | undefined; /** What stands on it. */ look?: () => LookPart[] }[];
}
export interface LayersRun { subject: string; of: readonly unknown[]; /** What it is busy with. */ says: string; /** Plates that are done, of all; 0 of 0 while that is not known. */ ready: number; all: number; since: number; stop: AbortController; /** To save it when nothing is found. */ saving: boolean }
export interface LayersKept { subject: string; of: readonly unknown[]; made: Made; plates: ReadonlyMap<string, ShownPlate> }
interface LayersState {
  /** Whether this is the owner, with Bambu Studio on that computer. Null: not known yet. */
  there: boolean | null;
  run: LayersRun | null;
  kept: LayersKept | null;
  /** Why there are no layers, in words. */
  problem: string | null;
  /** The layers are looked at, not the choices. */
  open: boolean;
  /** Save was pressed for these choices (checkedSave.tsx). `held`: it waits for "Save anyway"; `why`: in words, where that is not what was found. */
  ask: { of: readonly unknown[]; phase: 'checking' | 'done' | 'cannot' | 'held'; why?: string } | null;
  /** The last file went out unlooked at, and why. */
  unchecked: { of: readonly unknown[] | null; why: string } | null;
}
/** How it ended. `nothing`: there was no file to look at. */
export type LayersEnd = 'done' | 'stopped' | 'nothing' | 'not-there' | SliceProblem;
const NOTHING: Pick<LayersState, 'run' | 'kept' | 'problem' | 'open' | 'ask' | 'unchecked'> = { run: null, kept: null, problem: null, open: false, ask: null, unchecked: null };
export const useLayers = create<LayersState>(() => ({ there: null, ...NOTHING }));
/** What of a split model its layers are made from. The colours of the parts too: one can change where the filaments stay the same. */
export const slicedOf = (s: Pick<ModelState, 'now' | 'pegs' | 'hollow' | 'lay' | 'names' | 'name' | 'tidyColours'>): readonly unknown[] => [s.now, s.pegs, s.hollow, s.lay, s.names, s.name, s.tidyColours];
export const sameOf = (a: readonly unknown[], b: readonly unknown[] | undefined): boolean => !!b && a.length === b.length && a.every((v, i) => v === b[i]);

/** Asked again whenever the page is opened: Bambu Studio may have come or gone. */
export async function lookForSlicer(): Promise<void> {
  useLayers.setState({ there: await slicerThere() });
}
export const openLayers = (open: boolean): void => useLayers.setState({ open });
export function stopLayers(): void {
  const { run } = useLayers.getState();
  run?.stop.abort();
  if (run) useLayers.setState({ run: null });
}
/** Another design or model: what is kept is of no use, and large. */
export function forgetLayers(): void {
  stopLayers();
  useLayers.setState(NOTHING);
}

export const PROBLEM_WORDS: Readonly<Record<SliceProblem, string>> = {
  busy: 'Another print is being worked out on that computer. Try again in a minute.',
  'too-big': 'This print is too large to look at here. Save it and look at its layers in Bambu Studio.',
  'too-long': 'This took longer than ten minutes, so it was stopped. Save it and look at its layers in Bambu Studio.',
  'too-much': 'This print has more lines or layers than can be shown here. Save it and look at them in Bambu Studio.',
  'not-a-project': 'Something in this print cannot be worked out in the background. Save it and look at its layers in Bambu Studio.',
  'starts-programs': 'The settings of this print start other programs, so it is not worked out in the background. Save it and look at its layers in Bambu Studio.',
  'not-sliced': 'Bambu Studio could not work out the layers. Save it and open it there: it says why.',
  failed: 'The layers could not be fetched from the computer with Bambu Studio. Try again.',
};
/** What is said meanwhile. `ready` of `all` plates are done. */
export function progressWords(s: SliceState, all: number): string {
  if (s.state === 'reading') return 'Getting the layers…';
  if (s.state !== 'slicing') return 'Waiting for Bambu Studio…';
  return !s.of ? 'Bambu Studio is opening it…' : all > 1 ? `Bambu Studio is working out the layers: ${s.ready} of ${all} plates done` : 'Bambu Studio is working out the layers…';
}

const isOf = (p: LayersSource['plates'][number], f: MadeFile, i: number): boolean => (p.side === undefined || p.side === f.side) && (p.file === undefined || p.file === i);
/** `tools`: only for tests. `saving`: to be saved when nothing is found, so the page stays as it is. */
export async function showLayers(source: LayersSource, tools: SliceTools = {}, saving = false): Promise<LayersEnd> {
  if (useLayers.getState().run) return 'busy';
  const run: LayersRun = { subject: source.subject, of: source.of, says: 'Making the file…', ready: 0, all: 0, since: Date.now(), stop: new AbortController(), saving }, mine = (): boolean => useLayers.getState().run?.stop === run.stop;
  const tell = (more: Partial<LayersRun>): void => useLayers.setState((s) => (s.run?.stop === run.stop ? { run: { ...s.run, ...more } } : s));
  const end = (how: LayersEnd, more: Partial<LayersState> = {}): LayersEnd => { if (!mine()) return 'stopped'; useLayers.setState({ run: null, ...more }); return how; };
  useLayers.setState({ run, problem: null });
  try {
    const made = await source.make();
    if (!made || !mine()) return end('nothing');
    const plates = new Map<string, ShownPlate>(), full = source.plates.length;
    let before = 0;
    for (const [i, f] of made.files.entries()) {
      const here = source.plates.filter((p) => isOf(p, f, i));
      const last = await sliceProject(f.bytes as Uint8Array<ArrayBuffer>, (s) => {
        const all = Math.max(full, 'of' in s ? before + s.of : 0);
        tell({ says: progressWords('ready' in s ? { ...s, ready: before + s.ready } : s, all), all: 'of' in s && s.of ? all : 0, ready: 'ready' in s ? before + s.ready : 0 });
      }, run.stop.signal, { ...tools, parts: (n) => here.find((q) => q.plate === n)?.look?.() ?? [], ...(f.pieces && { pieces: f.pieces }) });
      if (last.state !== 'done') return last.state === 'not-there' ? end('not-there', { there: false }) : last.state === 'failed' ? end(last.why, { problem: PROBLEM_WORDS[last.why] }) : end('stopped');
      for (const { plate, sliced } of last.plates) { const p = here.find((q) => q.plate === plate); if (p) plates.set(p.key, sliced); }
      before += last.plates.length;
    }
    if (!plates.size) return end('not-sliced', { problem: PROBLEM_WORDS['not-sliced'] });
    // What the slicer weighed takes the place of the estimate, filament by filament.
    const weighed = (f: MadeFile, i: number): MadeFile => {
      const here = source.plates.flatMap((p) => (isOf(p, f, i) ? plates.get(p.key) ?? [] : []));
      return f.job && here.length ? { ...f, job: { ...f.job, about: false, uses: f.job.uses.map((u, i) => ({ ...u, grams: here.reduce((n, p) => n + p.filaments.reduce((g, q) => (q.at === i ? g + q.grams : g), 0), 0) })) } } : f;
    };
    return end('done', { kept: { subject: source.subject, of: source.of, made: made.files.some((f) => f.job) ? { ...made, files: made.files.map(weighed) } : made, plates }, ...(!saving && { open: true }) });
  } catch {
    return end('failed', { problem: PROBLEM_WORDS.failed });
  }
}

/* ------------------------------------------------------------------ in words */

/** "12 h 9 min". */
export function timeWords(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60)), h = Math.floor(min / 60);
  return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
}
export const gramWords = (g: number): string => `${g >= 9.95 || g < 0.05 ? Math.round(g) : g.toFixed(1)} g`;
const THROWN: readonly [keyof Thrown, string][] = [['flushed', 'flushed at filament changes'], ['tower', 'tower for the changes'], ['piece', 'purge piece or thin post'], ['support', 'support'], ['brim', 'brim']];
/** What ends in the bin, the most first. What is less than a twentieth of a gram is not worth a line. */
export const thrownList = (t: Thrown): { grams: number; what: string }[] => THROWN.map(([k, what]) => ({ grams: t[k], what })).filter((l) => l.grams >= 0.05).sort((a, b) => b.grams - a.grams);
/** What is flushed from one filament to another, all changes together, the most first: "Black to Green, 12 times". `names`: by colour, as on the page. */
export function flushedPairs({ changing: { flushes }, filaments }: Pick<ShownPlate, 'changing' | 'filaments'>, names: ReadonlyMap<string, string>): { grams: number; what: string }[] {
  const called = (at: number): string => { const f = filaments.find((q) => q.at === at); return (f && names.get(f.colour.toUpperCase())) ?? `Filament ${at + 1}`; };
  return flushes.map((f) => ({ grams: f.count * f.grams, what: `${called(f.from)} to ${called(f.to)}, ${f.count === 1 ? 'once' : `${f.count} times`}` })).filter((f) => f.grams >= 0.05).sort((a, b) => b.grams - a.grams);
}

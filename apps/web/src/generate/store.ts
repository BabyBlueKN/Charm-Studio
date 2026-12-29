/** The runs of the Generate page, joined to the app: the browser's store, the helper on this computer and the 3D workspace. */
import { create } from 'zustand';
import { newId } from '@charm-studio/core';
import { generateDefaults } from '@charm-studio/defaults';
import { RunLibrary } from '@charm-studio/persistence';
import { toast } from '../state/app';
import { openedPage, openPage } from '../state/pages';
import { bringAndOpen, splitMade } from './bring';
import { asBytes, askHelper, asText } from './helper';
import { AFTER, isRun, MODEL, newRun, reopened, Runner, type Changed, type Kit } from './run';
import { serviceOf } from './services';
import { Fault, Stopped, type Ask, type Run, type StepId, type Work } from './types';
import { SIDES, type Side } from './wishes';

export const runLibrary = new RunLibrary(generateDefaults.keptRuns);
/** `runs`: the last first. `shown`: the one on the page; null: a new one is being put together. `loaded`: the store was read. */
export const useRuns = create<{ runs: Run[]; shown: string | null; loaded: boolean }>(() => ({ runs: [], shown: null, loaded: false }));
const runners = new Map<string, Runner>();
/** The page or the run that has the model opened, so that it may take the screen although the page closes with it. */
let asked: string | null = null;

const show = (run: Run): void => useRuns.setState((s) => ({ runs: s.runs.some((r) => r.id === run.id) ? s.runs.map((r) => (r.id === run.id ? run : r)) : [run, ...s.runs] }));
let read: Promise<void> | null = null;
export const loadRuns = (): Promise<void> => (read ??= runLibrary.list().then((kept) => {
  const known = new Set(useRuns.getState().runs.map((r) => r.id)), runs = kept.map((k) => k.run).filter(isRun).filter((r) => !known.has(r.id)).map(reopened);
  // What was going on when the page was closed is shown first: something may still have to be ended.
  useRuns.setState((s) => ({ loaded: true, runs: [...s.runs, ...runs], shown: s.shown ?? runs.find((r) => r.computerOn || r.state === 'ready')?.id ?? null }));
}, () => { read = null; useRuns.setState({ loaded: true }); }));

type Drawn = { state: 'working' | 'gone' } | { state: 'failed'; error: string } | { state: 'done'; pictures?: Partial<Record<Side, string>>; wishes: boolean[]; unsure: string[] };
type Sent = Partial<Record<Side, { data: string; type: string }>>;
async function picturesOf(work: Work): Promise<Sent> {
  const pictures: Sent = {};
  for (const s of SIDES) { const p = await work.picture(s); if (p) pictures[s] = { data: asText(p.data), type: p.type }; }
  return pictures;
}
/** Has Codex do something with the pictures, and waits for it. A stop ends it there too. */
async function drawn(work: Work, action: 'wishes' | 'look', data: object): Promise<Changed> {
  const { drawing } = await askHelper<{ drawing: string }>(action, { ...data, wishes: work.run.ask.wishes }, work.signal);
  try {
    for (;;) {
      const d = await askHelper<Drawn>('drawn', { drawing }, work.signal);
      if (d.state === 'done') return { pictures: Object.fromEntries(Object.entries(d.pictures ?? {}).map(([s, t]) => [s, asBytes(t!)])), wishes: d.wishes, unsure: d.unsure };
      if (d.state !== 'working') throw new Fault(d.state === 'failed' ? d.error : 'ChatGPT did not answer.');
      await work.pause(generateDefaults.pollSeconds.wishes);
    }
  } catch (e) {
    if (e instanceof Stopped) void askHelper('drawn', { drawing, stop: true }).catch(() => undefined);
    throw e;
  }
}
async function change(work: Work): Promise<Changed> {
  work.say('ChatGPT is changing the pictures');
  return drawn(work, 'wishes', { pictures: await picturesOf(work) });
}
const kitOf = (id: string): Kit => ({
  service: serviceOf,
  files: runLibrary,
  save: (run) => runLibrary.put(run.id, run),
  show,
  change,
  look: async (work, seen) => {
    work.say('ChatGPT is looking at the model');
    return drawn(work, 'look', { pictures: await picturesOf(work), model: Object.fromEntries(Object.entries(seen).map(([s, data]) => [s, { data: asText(data), type: 'image/jpeg' }])) });
  },
  split: (run, signal) => splitMade(run.modelId, run.ask.name, signal),
  open: (run, data, fileName, signal) => bringAndOpen(run, data, fileName, signal),
  mayOpen: () => asked === id || (openedPage() === 'generate' && useRuns.getState().shown === id),
  now: Date.now,
  wait: (ms) => new Promise((go) => setTimeout(go, ms)),
});
const runnerOf = (run: Run): Runner => {
  const there = runners.get(run.id) ?? new Runner(run, kitOf(run.id));
  runners.set(run.id, there);
  return there;
};

/** What is said where the person is, when that is not the page of the run. */
function tell(run: Run): void {
  if (openedPage() === 'generate' && useRuns.getState().shown === run.id) return;
  const page = { label: 'Show', run: () => showRun(run.id) }, open = `“${run.ask.name}” is open${run.parts ? `, with ${run.parts} ${run.parts === 1 ? 'part' : 'parts'} proposed. Look at them before you cut.` : '.'}`;
  if (run.state === 'ready') toast(`“${run.ask.name}” is ready.`, 'success', 20_000, { label: 'Open it', run: () => void goOn(run.id) });
  else if (run.state === 'done') toast(run.costs.some((c) => c.usd !== null) ? `${open} The receipt is kept with it.` : open, 'success', 12_000, { label: run.costs.some((c) => c.usd !== null) ? 'Receipt' : 'Details', run: page.run });
  else if (run.state === 'failed') toast(`“${run.ask.name}” was not finished. ${run.problem ?? ''}`, 'warning', 15_000, page);
}
export function showRun(id: string | null): void {
  useRuns.setState({ shown: id });
  openPage('generate');
}

/** Two at once would want the same computer. */
export const busyRun = (runs: readonly Run[]): Run | undefined => runs.find((r) => r.state === 'running');
export async function makeModel(ask: Ask, files: Partial<Record<Side | 'model', Uint8Array>>): Promise<void> {
  const service = serviceOf(ask.service)!, run = newRun(newId('gen'), ask, service, Date.now());
  for (const [what, data] of Object.entries(files)) await runLibrary.write(run.id, what === 'model' ? MODEL : what, data);
  show(run);
  useRuns.setState({ shown: run.id });
  await goOn(run.id);
}
/** Starts a run, or takes it up again. */
export async function goOn(id: string, how: { without?: StepId; limitUsd?: number } = {}): Promise<void> {
  const { runs } = useRuns.getState(), run = runs.find((r) => r.id === id), other = busyRun(runs);
  if (!run) return;
  if (other) return other.id === id ? undefined : toast(`“${other.ask.name}” is being made. One goes after the other.`, 'warning');
  const runner = runnerOf(run);
  if (how.limitUsd !== undefined) runner.allow(how.limitUsd);
  if (runner.now.state === 'ready' || runner.now.steps.every((s) => s.id === 'form' || AFTER.includes(s.id) || s.state === 'done' || s.state === 'skipped')) asked = id;
  try { tell(await (how.without ? runner.skip(how.without) : runner.go())); } finally { if (asked === id) asked = null; }
}
export const stopRun = (id: string): void => runners.get(id)?.stop();
export const endComputerOf = async (id: string): Promise<void> => { const run = useRuns.getState().runs.find((r) => r.id === id); if (run) await runnerOf(run).endComputer(); };
export async function removeRun(id: string): Promise<void> {
  await runLibrary.remove(id);
  runners.delete(id);
  useRuns.setState((s) => ({ runs: s.runs.filter((r) => r.id !== id), shown: s.shown === id ? null : s.shown }));
}

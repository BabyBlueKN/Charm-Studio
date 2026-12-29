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
import { answered } from './ownComputer';
import { serviceOf } from './services';
import { Fault, Stopped, type Ask, type Run, type StepId, type Work } from './types';
import { SIDES, type Figure, type Side } from './wishes';

export const runLibrary = new RunLibrary(generateDefaults.keptRuns);
/** `runs`: the last first. `shown`: the one on the page; null: a new one is being put together. `loaded`: the store was read. */
/** `elsewhere`: a run that goes on in another window of the app, which alone may work on it. */
export const useRuns = create<{ runs: Run[]; shown: string | null; loaded: boolean; elsewhere: boolean }>(() => ({ runs: [], shown: null, loaded: false, elsewhere: false }));
/** Held by the window that works on a run: there is one rented computer, so one run in all windows. The browser frees it when the window is closed. */
const LOCK = 'charm-studio:generate', { locks } = navigator;
const alone = async (work: () => Promise<void>): Promise<void> => {
  if (!locks) return work();
  await locks.request(LOCK, { ifAvailable: true }, async (lock) => {
    if (lock) return work();
    toast('A model is being made in another window of the app. Go on there.', 'warning');
    void lookElsewhere();
  });
};
const readRuns = async (): Promise<Run[]> => (await runLibrary.list()).map((k) => k.run).filter(isRun);
/** Shows what the other window does, until it is done with it or closed. */
async function lookElsewhere(): Promise<void> {
  if (useRuns.getState().elsewhere) return;
  useRuns.setState({ elsewhere: true });
  const look = setInterval(() => void readRuns().then((runs) => { if (useRuns.getState().elsewhere) useRuns.setState({ runs }); }, () => undefined), 1000 * generateDefaults.pollSeconds.model);
  await locks.request(LOCK, async () => undefined);
  clearInterval(look);
  const runs = (await readRuns()).map(reopened);
  runners.clear();
  useRuns.setState({ elsewhere: false, runs });
}
const runners = new Map<string, Runner>();
/** The page or the run that has the model opened, so that it may take the screen although the page closes with it. */
let asked: string | null = null;

const show = (run: Run): void => useRuns.setState((s) => ({ runs: s.runs.some((r) => r.id === run.id) ? s.runs.map((r) => (r.id === run.id ? run : r)) : [run, ...s.runs] }));
let read: Promise<void> | null = null;
export const loadRuns = (): Promise<void> => (read ??= readRuns().then(async (kept) => {
  // One that is going on in another window is not one that was closed.
  const other = kept.some((r) => r.state === 'running') && !!(await locks?.query())?.held?.some((l) => l.name === LOCK);
  const known = new Set(useRuns.getState().runs.map((r) => r.id)), runs = kept.filter((r) => !known.has(r.id)).map((r) => (other ? r : reopened(r)));
  if (other) void lookElsewhere();
  // What was going on when the page was closed is shown first: something may still have to be ended.
  useRuns.setState((s) => ({ loaded: true, runs: [...s.runs, ...runs], shown: s.shown ?? runs.find((r) => r.computerOn || r.earlier || r.state === 'ready')?.id ?? null }));
}, () => { read = null; useRuns.setState({ loaded: true }); }));

type Drawn<T> = { state: 'working' | 'gone' } | { state: 'failed'; error: string } | ({ state: 'done' } & T);
type Sent = Partial<Record<Side, { data: string; type: string }>>;
async function picturesOf(work: Work): Promise<Sent> {
  const pictures: Sent = {};
  for (const s of SIDES) { const p = await work.picture(s); if (p) pictures[s] = { data: asText(p.data), type: p.type }; }
  return pictures;
}
/** Has Codex do something with the pictures, and waits for it. A stop ends it there too. */
async function drawn<T>(work: Work, action: 'figure' | 'wishes' | 'look', data: object): Promise<T> {
  // The number is ours, so that a stop reaches it also before the first answer has come.
  const drawing = crypto.randomUUID().replaceAll('-', '');
  try {
    await answered(work, () => askHelper(action, { ...data, drawing }, work.signal));
    for (;;) {
      const d = await answered(work, () => askHelper<Drawn<T>>('drawn', { drawing }, work.signal));
      if (d.state === 'done') return d;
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
  const { pictures, wishes, unsure } = await drawn<Omit<Changed, 'pictures'> & { pictures: Partial<Record<Side, string>> }>(work, 'wishes', { pictures: await picturesOf(work), wishes: work.run.ask.wishes });
  return { pictures: Object.fromEntries(Object.entries(pictures).map(([s, t]) => [s, asBytes(t)])), wishes, unsure };
}
const kitOf = (id: string): Kit => ({
  service: serviceOf,
  files: runLibrary,
  save: (run) => runLibrary.put(run.id, run),
  show,
  describe: async (work) => {
    work.say('ChatGPT is looking at the pictures');
    return (await drawn<{ figure: Figure }>(work, 'figure', { pictures: await picturesOf(work) })).figure;
  },
  change,
  look: async (work, seen) => {
    work.say('ChatGPT is looking at the model');
    const { ask, figure } = work.run;
    return drawn(work, 'look', { wishes: ask.changePictures ? ask.wishes : [], parts: figure?.parts.map((p) => [p.color, p.name].filter(Boolean).join(' ')) ?? [], pictures: await picturesOf(work), model: Object.fromEntries(Object.entries(seen).map(([s, data]) => [s, { data: asText(data), type: 'image/jpeg' }])) });
  },
  split: (run, signal) => splitMade(run.modelId, run.ask.name, signal),
  open: bringAndOpen,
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
  if (runner.now.state === 'ready' || runner.now.steps.every((s) => s.id === 'form' || s.id === 'end' || AFTER.includes(s.id) || s.state === 'done' || s.state === 'skipped')) asked = id;
  try { await alone(async () => { tell(await (how.without ? runner.skip(how.without) : runner.go())); }); } finally { if (asked === id) asked = null; }
}
export const stopRun = (id: string): void => runners.get(id)?.stop();
export const endComputerOf = async (id: string): Promise<void> => { const run = useRuns.getState().runs.find((r) => r.id === id); if (run) await alone(() => runnerOf(run).endComputer()); };
/** The person has looked in RunPod. Also while a run waits for just that. */
export async function computerIsGone(id: string): Promise<void> {
  const run = useRuns.getState().runs.find((r) => r.id === id);
  if (run) await runnerOf(run).sawGone().catch((e: unknown) => toast(e instanceof Fault ? e.message : 'This could not be done.', 'warning', 8000));
}
export async function removeRun(id: string): Promise<void> {
  await runLibrary.remove(id);
  runners.delete(id);
  useRuns.setState((s) => ({ runs: s.runs.filter((r) => r.id !== id), shown: s.shown === id ? null : s.shown }));
}

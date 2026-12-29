/** The runs of the Generate page, joined to the app: the browser's store, the helper on this computer and the 3D workspace. */
import { create } from 'zustand';
import { newId } from '@charm-studio/core';
import { generateDefaults } from '@charm-studio/defaults';
import { RunLibrary } from '@charm-studio/persistence';
import { toast } from '../state/app';
import { openedPage, openPage } from '../state/pages';
import { bringAndOpen, splitMade } from './bring';
import { asBytes, askHelper, asText } from './helper';
import { dollars, lasted, secondsLeft } from './money';
import { AFTER, isRun, MODEL, newRun, paid, reopened, Runner, type Changed, type Kit } from './run';
import { answered, askOn, isOld, type Found } from './ownComputer';
import { serviceOf } from './services';
import { Fault, Stopped, Unanswered, type Ask, type Run, type StepId, type Work } from './types';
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
  lookForComputer();
}, () => { read = null; useRuns.setState({ loaded: true }); }));

/**
 * The rented computer while no run goes on. A run looks after its own; but one can be connected after the run was stopped, or before the button is
 * pressed, or be left by a page that was closed. So it is looked for as long as the page is open or a run may have asked for one, whatever the runs
 * say of it. `unknown`: it could not be asked. `removing`: it is being removed.
 */
export const useComputer = create<{ on: Found | null; unknown: boolean; removing: boolean }>(() => ({ on: null, unknown: false, removing: false }));
/** Without its model yet, by a service that rents a computer: one may still be connected for it. */
export const mayGetOne = (r: Run): boolean => r.state !== 'running' && !!serviceOf(r.ask.service)?.look && !r.modelId && r.steps.some((s) => s.id === 'model' && s.state !== 'done');
/** The run a computer belongs to: the one that knows it, else the last one when it has no model yet and the computer was started for it, as far as the time tells. */
export const runOf = (c: Pick<Found, 'startedAt'>, runs: readonly Run[]): Run | undefined => {
  const last = runs.find((r) => serviceOf(r.ask.service)?.look);
  const at = Date.parse(c.startedAt), its = !!last && mayGetOne(last) && at >= last.madeAt && at <= (last.endedAt ?? last.madeAt) + generateDefaults.lateMinutes * 60_000;
  return runs.find((r) => r.computerOn && r.since === c.startedAt) ?? (its ? last : undefined);
};
let pages = 0, looking = false, next: ReturnType<typeof setTimeout> | undefined, told: string | null = null, said: string | null = null;
export function lookForComputer(): void {
  clearTimeout(next);
  void look().then((again) => { if (again) { clearTimeout(next); next = setTimeout(lookForComputer, 1000 * generateDefaults.pollSeconds.computer); } });
}
/** Whether to look again later. */
async function look(): Promise<boolean> {
  const { runs, elsewhere } = useRuns.getState(), wanted = pages > 0 || runs.some((r) => r.computerOn || !!r.earlier || (mayGetOne(r) && Date.now() - (r.endedAt ?? r.madeAt) < generateDefaults.lookHours * 3_600_000));
  if (!wanted || looking) return wanted;
  if (elsewhere || busyRun(runs) || useComputer.getState().removing) return true;
  looking = true;
  try {
    let on = await askOn(null);
    // Without a run that asked for it nobody has named a limit.
    const run = on ? runOf(on, runs) : undefined, limit = run ? run.ask.limitUsd - paid(run) : null, key = `${on?.startedAt} ${limit}`;
    if (on?.state === 'on' && limit !== null && limit > 0 && told !== key) { on = await askOn(limit); if (on?.told) told = key; }
    // A run that has begun meanwhile looks after it.
    if (busyRun(useRuns.getState().runs) || useComputer.getState().removing) return true;
    useComputer.setState({ on, unknown: false });
    if (!on) told = said = null;
    else {
      if (on.state === 'on' && limit !== null && on.pricePerHour !== null && secondsLeft(on, limit, Date.now()) <= 0) await removeComputer();
      else if (said !== on.startedAt && openedPage() !== 'generate') toast(on.state === 'away' && isOld(on, Date.now()) ? 'A graphics computer may still be on and cost money.' : `A graphics computer is on and costs money${on.spentUsd !== null ? `: ${dollars(on.spentUsd)} so far` : ''}.`, 'warning', 30_000, { label: 'Show', run: () => showRun(runOf(on, useRuns.getState().runs)?.id ?? null) });
      said = on.startedAt;
    }
  } catch (e) {
    useComputer.setState({ unknown: true });
    // Where the app has no server of its own, asking again is no use.
    if (!(e instanceof Unanswered)) return false;
  } finally { looking = false; }
  return true;
}
/** While the page is open it is always looked for. */
export function pageOpen(): () => void {
  pages++;
  void loadRuns().then(lookForComputer);
  return () => { pages--; };
}
/** Has the computer removed that is on, whichever run it belongs to, and puts what it cost on the receipt of that run. */
export async function removeComputer(): Promise<void> {
  if (useComputer.getState().removing) return;
  useComputer.setState({ removing: true });
  try {
    const { on } = useComputer.getState(), { runs } = useRuns.getState(), run = on ? runOf(on, runs) : runs.find((r) => r.computerOn);
    if (run?.computerOn) await alone(() => runnerOf(run).endComputer());
    else await alone(async () => {
      const { gone, computer: c } = await askHelper<{ gone: boolean; computer: Omit<Found, 'state' | 'told'> | null }>('remove');
      if (!gone) return toast('The graphics computer could not be removed. Look in RunPod under Pods.', 'warning', 20_000);
      if (!c) return;
      const seconds = Math.max(0, (Date.now() - Date.parse(c.startedAt)) / 1000);
      toast(`The graphics computer is removed. It was on for ${lasted(seconds)}${c.spentUsd !== null ? ` and cost about ${dollars(c.spentUsd)}` : ''}.`, 'success', 12_000);
      if (run) await runnerOf(run).paidLate({ what: 'RunPod', seconds, usd: c.spentUsd, about: 'was not used' });
    });
  } catch (e) { toast(e instanceof Fault ? e.message : 'The graphics computer could not be removed.', 'warning', 20_000); }
  useComputer.setState({ on: null, removing: false });
  lookForComputer();
}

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
  // One that a run before had found is used by this one, and paid on its receipt.
  if (mayGetOne(runner.now)) for (const r of runs) if (r.id !== id) { const c = await runnerOf(r).handOver(); if (c) runner.takeOver(c); }
  if (runner.now.state === 'ready' || runner.now.steps.every((s) => s.id === 'form' || s.id === 'end' || AFTER.includes(s.id) || s.state === 'done' || s.state === 'skipped')) asked = id;
  try { await alone(async () => { tell(await (how.without ? runner.skip(how.without) : runner.go())); }); } finally { if (asked === id) asked = null; lookForComputer(); }
}
export const stopRun = (id: string): void => runners.get(id)?.stop();
/** The person has looked in RunPod. Also while a run waits for just that. */
export async function computerIsGone(id: string | null, startedAt: string): Promise<void> {
  const run = useRuns.getState().runs.find((r) => r.id === id);
  try {
    if (run && (run.earlier || run.computerOn)) await runnerOf(run).sawGone();
    else await askHelper('forget', { startedAt });
  } catch (e) { toast(e instanceof Fault ? e.message : 'This could not be done.', 'warning', 8000); }
  lookForComputer();
}
export async function removeRun(id: string): Promise<void> {
  await runLibrary.remove(id);
  runners.delete(id);
  useRuns.setState((s) => ({ runs: s.runs.filter((r) => r.id !== id), shown: s.shown === id ? null : s.shown }));
}

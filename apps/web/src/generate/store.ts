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
import { AFTER, isRun, left, MODEL, mustStay, newRun, reopened, Runner, type Changed, type Kit } from './run';
import { answered, askOn, isOld, type Found } from './ownComputer';
import { serviceOf } from './services';
import { Fault, Stopped, Unanswered, type Ask, type Run, type StepId, type Work } from './types';
import { SIDES, type Figure, type Side } from './wishes';

export const runLibrary = new RunLibrary(generateDefaults.keptRuns, undefined, mustStay);
/** `runs`: the last first. `shown`: the one on the page; null: a new one is being put together. `loaded`: the store was read. */
/** `elsewhere`: a run that goes on in another window of the app, which alone may work on it. */
export const useRuns = create<{ runs: Run[]; shown: string | null; loaded: boolean; elsewhere: boolean }>(() => ({ runs: [], shown: null, loaded: false, elsewhere: false }));
/** Held by the window that works on a run: there is one rented computer, so one run in all windows. The browser frees it when the window is closed. */
const LOCK = 'charm-studio:generate', { locks } = navigator;
/** How much this window is at just now. */
let mine = 0;
/** `work` is told which runs another window has changed or deleted since this one last read them; null: that could not be read. */
const alone = async (work: (changed: ReadonlySet<string> | null) => Promise<void>, quiet = false): Promise<void> => {
  const go = async (): Promise<void> => {
    // What another window has done since is read first: this one would write its older state over it.
    const changed = mine ? new Set<string>() : await sameAsKept().catch(() => null);
    mine++;
    try { await work(changed); } finally { mine--; }
  };
  if (!locks) return go();
  // This very window is only waited for: it may be ending a computer.
  await locks.request(LOCK, { ifAvailable: !mine }, async (lock) => {
    if (lock) return go();
    if (!quiet) toast('A model is being made in another window of the app. Go on there.', 'warning');
    void lookElsewhere();
  });
};
/** Removes a computer also while this very window makes something without one. */
const meanwhile = (work: () => Promise<void>, quiet = false): Promise<void> => (mine ? work() : alone(work, quiet));
/** What this window last read or stored of each run. */
const known = new Map<string, string>();
const readRuns = async (): Promise<Run[]> => {
  const runs = (await runLibrary.list()).map((k) => k.run).filter(isRun);
  for (const r of runs) known.set(r.id, JSON.stringify(r));
  return runs;
};
/** Takes over what another window has stored or deleted meanwhile. Only while no window works on a run. */
async function sameAsKept(): Promise<ReadonlySet<string>> {
  const before = new Map(known), kept = await readRuns(), ids = new Set(kept.map((r) => r.id)), other = new Map(kept.filter((r) => before.get(r.id) !== JSON.stringify(r)).map((r) => [r.id, reopened(r)]));
  // One with a computer that may be on stays here, whoever has deleted it: it still has to be ended.
  const { runs, shown } = useRuns.getState(), gone = runs.filter((r) => before.has(r.id) && !ids.has(r.id) && !r.computerOn && !r.mustEnd && !r.earlier);
  if (!other.size && !gone.length) return new Set();
  for (const id of [...other.keys(), ...gone.map((r) => r.id)]) runners.delete(id);
  for (const r of gone) known.delete(r.id);
  const now = runs.filter((r) => !gone.includes(r)).map((r) => other.get(r.id) ?? r), added = [...other.values()].filter((r) => !runs.some((x) => x.id === r.id));
  useRuns.setState({ runs: [...now, ...added].sort((a, b) => b.madeAt - a.madeAt), shown: gone.some((r) => r.id === shown) ? null : shown });
  return new Set([...other.keys(), ...gone.map((r) => r.id)]);
}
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
  const here = new Set(useRuns.getState().runs.map((r) => r.id)), runs = kept.filter((r) => !here.has(r.id)).map((r) => (other ? r : reopened(r)));
  if (other) void lookElsewhere();
  // What was going on when the page was closed is shown first: something may still have to be ended.
  useRuns.setState((s) => ({ loaded: true, runs: [...s.runs, ...runs], shown: s.shown ?? runs.find((r) => r.computerOn || r.mustEnd || r.earlier || r.state === 'ready')?.id ?? null }));
  lookForComputer();
}, () => { read = null; useRuns.setState({ loaded: true }); }));

/**
 * The rented computer while no run uses one. A run looks after its own; but one can be connected after the run was stopped, or before the button is
 * pressed, or be left by a page that was closed. So it is looked for as long as the page is open or a run may have asked for one, whatever the runs
 * say of it, and also while something else is made. `unknown`: it could not be asked. `removing`: it is being removed. `ending`: when the one was
 * started that the person wants removed and that is not known to be gone.
 */
export const useComputer = create<{ on: Found | null; unknown: boolean; removing: boolean; ending: string | null }>(() => ({ on: null, unknown: false, removing: false, ending: null }));
/** The run that goes on and looks after a computer itself, until that is ended. */
export const usingRun = (runs: readonly Run[]): Run | undefined => runs.find((r) => r.state === 'running' && !!serviceOf(r.ask.service)?.look && r.steps.some((s) => s.id === 'end' && (s.state === 'waiting' || s.state === 'running')));
/** What the helper says of a removal. */
type Gone = { gone: boolean; computer: Omit<Found, 'state' | 'told'> | null };
/** Without its model yet, by a service that rents a computer: one may still be connected for it. */
export const mayGetOne = (r: Run): boolean => r.state !== 'running' && !!serviceOf(r.ask.service)?.look && !r.modelId && r.steps.some((s) => s.id === 'model' && s.state !== 'done');
/** The run a computer was rented for, which its record names. One without a number is only shown, unless a run of before knows it already. */
export const runOf = (c: Pick<Found, 'startedAt' | 'run'>, runs: readonly Run[]): Run | undefined => runs.find((r) => (c.run ? r.id === c.run : r.computerOn && r.since === c.startedAt));
let pages = 0, looking = false, next: ReturnType<typeof setTimeout> | undefined, told: string | null = null, said: string | null = null;
export function lookForComputer(): void {
  clearTimeout(next);
  void look().then((seconds) => { if (seconds) { clearTimeout(next); next = setTimeout(lookForComputer, 1000 * seconds); } });
}
/**
 * Has a computer removed that should be gone already and is not known to be: nobody could be asked then, or it could not be done. Each run asks only
 * for its own. Whether there was anything to do.
 */
async function endOfRuns(): Promise<boolean> {
  const due = useRuns.getState().runs.filter((r) => r.mustEnd && r.state !== 'running');
  // Each of them: one that never answers must not keep the others on.
  for (const { id } of due) await meanwhile(async () => { const run = useRuns.getState().runs.find((r) => r.id === id); if (run) await runnerOf(run).endComputer(); }, true);
  return due.length > 0;
}
async function endWhatIsDue(on: Found | null): Promise<boolean> {
  const { ending } = useComputer.getState(), due = await endOfRuns();
  if (!ending) return due;
  const { gone } = on?.startedAt === ending ? await askHelper<Gone>('remove', { id: on.id, startedAt: ending }) : { gone: true };
  if (gone) useComputer.setState({ ending: null });
  return true;
}
/** What was rented for a run of before on this device, and is not used there, is used by this run and paid on its receipt. The record has to name this one first: without that it could neither use nor end it. */
async function giveTo(id: string): Promise<void> {
  const others = useRuns.getState().runs.filter((r) => r.id !== id && serviceOf(r.ask.service)?.look && runnerOf(r).mayGive);
  if (!others.length || !(await askHelper('give', { from: others.map((r) => r.id), to: id }).then(() => true, () => false))) return;
  for (const r of others) { const c = await runnerOf(r).handOver(); if (c) runners.get(id)?.takeOver(c); }
}
/** In how many seconds to look again; 0: not any more. */
async function look(): Promise<number> {
  const { computer: soon, missing } = generateDefaults.pollSeconds;
  const { runs, elsewhere } = useRuns.getState(), wanted = pages > 0 || !!useComputer.getState().ending || runs.some((r) => r.computerOn || r.mustEnd || !!r.earlier || (mayGetOne(r) && Date.now() - (r.endedAt ?? r.madeAt) < generateDefaults.lookHours * 3_600_000));
  if (!wanted || looking) return wanted ? soon : 0;
  const using = usingRun(runs);
  // One that came for a run of before while this one waits: it takes that over, or has it removed when it has to go.
  if (using?.needs === 'other' && !elsewhere) {
    looking = true;
    try { await endOfRuns(); await giveTo(using.id); } finally { looking = false; }
  }
  if (elsewhere || using || useComputer.getState().removing) return soon;
  looking = true;
  try {
    let on = await askOn(null, null);
    // Without a run that asked for it nobody has named a limit.
    const run = on ? runOf(on, runs) : undefined, limit = run ? left(run) : null, key = `${on?.startedAt} ${limit}`;
    if (on?.state === 'on' && limit !== null && limit > 0 && told !== key) { on = await askOn(run!.id, limit); if (on?.told) told = key; }
    // A run that has begun meanwhile looks after it.
    if (usingRun(useRuns.getState().runs) || useComputer.getState().removing) return soon;
    useComputer.setState({ on, unknown: false });
    if (await endWhatIsDue(on)) { if (on) on = await askOn(null, null); if (!usingRun(useRuns.getState().runs)) useComputer.setState({ on }); }
    if (!on) told = said = null;
    else {
      // Its run was stopped before it was there: nobody waits for it any more.
      if (on.state === 'on' && run?.unwanted) await removeComputer();
      else if (on.state === 'on' && limit !== null && on.pricePerHour !== null && secondsLeft(on, limit, Date.now()) <= 0) await removeComputer();
      else if (said !== on.startedAt && openedPage() !== 'generate') toast(on.state === 'away' && isOld(on, Date.now(), heardOf(on)) ? 'A graphics computer may still be on and cost money.' : `A graphics computer is on and costs money${on.spentUsd !== null ? `: ${dollars(on.spentUsd)} so far` : ''}.`, 'warning', 30_000, { label: 'Show', run: () => showRun(runOf(on, useRuns.getState().runs)?.id ?? null) });
      said = on.startedAt;
    }
  } catch (e) {
    useComputer.setState({ unknown: true });
    // Where the app has no server of its own it is seldom there later, but what is on costs money: it is asked all the same.
    if (!(e instanceof Unanswered)) return missing;
  } finally { looking = false; }
  return soon;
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
    if (run?.computerOn) await meanwhile(async () => { const now = useRuns.getState().runs.find((r) => r.id === run.id); if (now) await runnerOf(now).endComputer(); });
    else if (on) await meanwhile(async () => {
      // Until it is confirmed the app goes on trying, whatever becomes of this one try.
      useComputer.setState({ ending: on.startedAt });
      const { gone, computer: c } = await askHelper<Gone>('remove', { id: on.id, startedAt: on.startedAt });
      if (!gone) return toast('The graphics computer is not known to be gone. The app goes on trying to remove it. You can also look in RunPod under Pods.', 'warning', 20_000);
      useComputer.setState({ ending: null });
      if (!c) return;
      const seconds = Math.max(0, (Date.now() - Date.parse(c.startedAt)) / 1000);
      toast(`The graphics computer is removed. It was on for ${lasted(seconds)}${c.spentUsd !== null ? ` and cost about ${dollars(c.spentUsd)}` : ''}.`, 'success', 12_000);
      const its = run && useRuns.getState().runs.find((r) => r.id === run.id);
      if (its) await runnerOf(its).paidLate({ what: 'RunPod', of: c.startedAt, seconds, usd: c.spentUsd, ...(c.spentUsd === null && { unknown: true }), about: 'was not used' });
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
const keepRun = async (run: Run): Promise<void> => { await runLibrary.put(run.id, run); known.set(run.id, JSON.stringify(run)); };
const kitOf = (id: string): Kit => ({
  service: serviceOf,
  files: runLibrary,
  save: keepRun,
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

/** When a run last heard of this computer. */
export const heardOf = (c: Pick<Found, 'startedAt'>): number | null => useRuns.getState().runs.find((r) => r.computerOn && r.since === c.startedAt)?.heardAt ?? null;
/** Two at once would want the same computer. */
export const busyRun = (runs: readonly Run[]): Run | undefined => runs.find((r) => r.state === 'running');
export async function makeModel(ask: Ask, files: Partial<Record<Side | 'model', Uint8Array>>): Promise<void> {
  const service = serviceOf(ask.service)!, run = newRun(newId('gen'), ask, service, Date.now());
  for (const [what, data] of Object.entries(files)) await runLibrary.write(run.id, what === 'model' ? MODEL : what, data);
  await keepRun(run);
  show(run);
  useRuns.setState({ shown: run.id });
  await goOn(run.id);
}
/** Pressed twice, a run begins once. */
let begun = false;
/** Starts a run, or takes it up again. */
export async function goOn(id: string, how: { without?: StepId; limitUsd?: number } = {}): Promise<void> {
  const { runs } = useRuns.getState(), run = runs.find((r) => r.id === id), other = busyRun(runs);
  if (!run) return;
  if (other) return other.id === id ? undefined : toast(`“${other.ask.name}” is being made. One goes after the other.`, 'warning');
  if (begun) return;
  begun = true;
  try {
    // Only the window that may work on a run changes any of them.
    await alone(async (changed) => {
      const all = useRuns.getState().runs, now = all.find((r) => r.id === id);
      if (busyRun(all)) return;
      if (!changed) return void toast('The browser cannot read its list of models just now, so nothing was started. Try again.', 'warning');
      // Pressed on what this window showed, and that was no longer so.
      if (!now || changed.has(id)) return void toast(now ? `“${run.ask.name}” was changed in another window of the app. This is how it is now.` : `“${run.ask.name}” was deleted in another window of the app.`, 'warning');
      const runner = runnerOf(now);
      if (how.limitUsd !== undefined) runner.allow(how.limitUsd);
      if (mayGetOne(runner.now)) await giveTo(id);
      if (runner.now.state === 'ready' || runner.now.steps.every((s) => s.id === 'form' || s.id === 'end' || AFTER.includes(s.id) || s.state === 'done' || s.state === 'skipped')) asked = id;
      tell(await (how.without ? runner.skip(how.without) : runner.go()));
    });
  } finally { begun = false; if (asked === id) asked = null; lookForComputer(); }
}
export const stopRun = (id: string): void => runners.get(id)?.stop();
/** The person has looked in RunPod. Also while a run waits for just that. `ran` false: it was never started. */
export async function computerIsGone(id: string | null, startedAt: string, ran = true): Promise<void> {
  const { runs } = useRuns.getState(), run = runs.find((r) => r.id === id && (r.earlier || r.computerOn)) ?? runs.find((r) => r.computerOn && r.since === startedAt);
  try {
    if (run) await meanwhile(async () => { const now = useRuns.getState().runs.find((r) => r.id === run.id); if (now) await runnerOf(now).sawGone(ran); });
    else await askHelper('forget', { startedAt, ran });
  } catch (e) { toast(e instanceof Fault ? e.message : 'This could not be done.', 'warning', 8000); }
  lookForComputer();
}
export async function removeRun(id: string): Promise<void> {
  // A yes to what it had asked for does not count any more.
  if (useRuns.getState().runs.some((r) => r.id === id && serviceOf(r.ask.service)?.look)) void askHelper('withdraw', { run: id }).catch(() => undefined);
  await runLibrary.remove(id);
  runners.delete(id);
  useRuns.setState((s) => ({ runs: s.runs.filter((r) => r.id !== id), shown: s.shown === id ? null : s.shown }));
}

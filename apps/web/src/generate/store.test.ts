/** The rented computer while no run goes on: connected late, started before the button, left by a page that was closed. The app's server is played. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newRun } from './run';
import { serviceOf } from './services';
import type { Ask, Run } from './types';

const { helper, kept, page, toast } = vi.hoisted(() => ({ helper: { ask: async (_a: string, _d: Record<string, unknown>): Promise<unknown> => ({}) }, kept: new Map<string, unknown>(), page: { open: null as string | null }, toast: vi.fn() }));
// Drawn without a browser a store gives what it began with: here it gives what is so now.
vi.mock('zustand', async (real) => { const z = await real<typeof import('zustand')>(), make = (init: never) => { const api = z.createStore(init); return Object.assign((pick = (x: unknown) => x) => pick(api.getState()), api); }; return { ...z, create: (init?: never) => (init ? make(init) : make) }; });
vi.mock('./helper', () => ({ NO_HELPER: 'none', helperThere: async () => true, asText: () => '', asBytes: () => new Uint8Array(), askHelper: (a: string, d: Record<string, unknown> = {}) => helper.ask(a, d), fetchFromHelper: async () => new Uint8Array([1]) }));
vi.mock('./bring', () => ({ bringAndOpen: vi.fn(), splitMade: vi.fn() }));
vi.mock('../state/app', () => ({ toast }));
vi.mock('../state/pages', () => ({ openedPage: () => page.open, openPage: (p: string) => { page.open = p; } }));
vi.mock('@charm-studio/persistence', () => ({ RunLibrary: class {
  list = async () => [...kept].map(([id, run]) => ({ id, run }));
  put = async (id: string, run: unknown) => void kept.set(id, structuredClone(run));
  models = new Set<string>();
  read = async (run: string, what: string) => (what === 'model' && !this.models.has(run) ? null : new Uint8Array([1]));
  write = async (run: string, what: string) => { if (what === 'model') this.models.add(run); }; drop = async () => undefined; remove = async () => undefined;
} }));

const ask: Ask = { name: 'Bear', service: 'own-computer', pictures: [{ side: 'front', type: 'image/png' }], fileName: null, measure: 'height', sizeMm: 100, upTo: 1, wishes: [], changePictures: false, describe: true, split: false, limitUsd: 0.5 };
let box: { startedAt: number; until: number | null; silent: boolean; run: string | null } | null, asked: string[], trouble: string | null;
/** Rented for the last run, as its request names that. */
const start = (run: string | null = [...kept.keys()].at(-1) ?? null): void => { box = { startedAt: Date.now(), until: null, silent: false, run }; };
const facts = () => ({ run: box!.run, gpu: 'A40', pricePerHour: 0.6, startedAt: new Date(box!.startedAt).toISOString(), spentUsd: ((Date.now() - box!.startedAt) / 3_600_000) * 0.6 });
const answers: Record<string, (d: Record<string, unknown>) => unknown> = {
  on: ({ limitUsd, run }) => { const its = !!box && (!run || box.run === run), on = its && !box!.silent, tell = on && !!run && !!limitUsd; if (tell) box!.until = Number(limitUsd); return { computer: its ? { ...facts(), state: on ? 'on' : 'away', told: tell } : null }; },
  status: ({ run }) => { const c = box && { ...facts(), state: box.silent ? 'away' : 'loading' }, its = !run || box?.run === run; return { computer: its ? c : null, other: its ? null : c }; },
  give: ({ from, to }) => { if (box?.run && (from as string[]).includes(box.run)) box.run = String(to); return {}; },
  limit: ({ limitUsd }) => { box!.until = Number(limitUsd); return {}; },
  request: ({ run }) => ({ approval: box ? null : `for ${String(run)}` }), withdraw: () => ({}),
  figure: () => ({}), forget: () => { box = null; return {}; },
  drawn: () => ({ state: 'done', figure: { about: 'A bear.', parts: [], hidden: [], trouble } }),
  remove: ({ run }) => { if (run && box?.run !== run) return { gone: true, computer: null }; const c = box && facts(); box = null; return { gone: true, computer: c }; },
};
const load = () => import('./store');
const pass = (seconds: number) => vi.advanceTimersByTimeAsync(1000 * seconds);
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-29T10:00:00Z') });
  vi.resetModules(); kept.clear(); toast.mockClear(); page.open = null; box = null; asked = []; trouble = null;
  helper.ask = async (a, d) => { asked.push(a); return answers[a]!(d); };
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });
/** A run that waits for its computer and is stopped then. */
async function stopped() {
  const store = await load();
  await store.loadRuns();
  page.open = 'generate';
  void store.makeModel(ask, {});
  await pass(30);
  const run = store.useRuns.getState().runs[0]!;
  expect(run.needs).toBe('computer');
  store.stopRun(run.id);
  await pass(1);
  expect(store.useRuns.getState().runs[0]).toMatchObject({ state: 'stopped', computerOn: false });
  return { store, id: run.id };
}

it('removes one that is connected after the stop at once, and puts it on the receipt', async () => {
  const { store } = await stopped();
  page.open = null;
  await pass(60);
  start();
  await pass(15);
  expect(box).toBeNull();
  expect(store.useComputer.getState()).toMatchObject({ on: null, removing: false, ending: null });
  expect(store.useRuns.getState().runs[0]!.costs).toMatchObject([{ what: 'ChatGPT' }, { what: 'RunPod', about: 'was not used' }]);
  expect(toast.mock.calls.map((c) => c[0] as string)).toEqual([expect.stringMatching(/^The graphics computer is removed\. It was on for .* and cost about/)]);
});

it('goes on trying to remove one that came after the stop when RunPod refuses at first', async () => {
  const { store } = await stopped(), yes = answers['remove']!;
  start();
  let tries = 0;
  helper.ask = async (a, d) => { asked.push(a); return a === 'remove' && box && ++tries < 3 ? { gone: false, computer: facts() } : a === 'remove' ? yes(d) : answers[a]!(d); };
  await pass(60);
  expect(tries).toBeGreaterThanOrEqual(3);
  expect(box).toBeNull();
  expect(store.useRuns.getState().runs[0]!.costs.filter((c) => c.what === 'RunPod')).toHaveLength(1);
});

it('a run that another window has finished is not written over by the older copy of this one', async () => {
  const at = Date.now(), old: Run = { ...newRun('gen-1', ask, serviceOf('own-computer')!, at - 90_000), state: 'stopped', endedAt: at - 60_000 };
  kept.set(old.id, old);
  const store = await load();
  await store.loadRuns();
  // The other window goes on with it, to the end.
  const done: Run = { ...old, state: 'done', modelId: 'm1', steps: old.steps.map((s) => ({ ...s, state: 'done' as const })), costs: [{ what: 'RunPod', seconds: 900, usd: 0.15 }] };
  kept.set(old.id, structuredClone(done));
  void store.goOn('gen-1', { limitUsd: 2 });
  await pass(30);
  expect(kept.get('gen-1')).toEqual(done);
  expect(store.useRuns.getState().runs).toEqual([done]);
  expect(asked).not.toContain('request');
  expect(toast.mock.calls.at(-1)![0]).toMatch(/was changed in another window/);
  // Deleted there, it does not come back from here.
  kept.clear();
  await store.goOn('gen-1');
  expect(kept.size).toBe(0);
  expect(store.useRuns.getState().runs).toEqual([]);
});

it('shows one that is connected while the page of its run was closed, tells it the limit, and puts it on the receipt when it is removed', async () => {
  const at = Date.now();
  kept.set('gen-1', { ...newRun('gen-1', { ...ask, describe: false }, serviceOf('own-computer')!, at), state: 'running', needs: 'computer', costs: [{ what: 'ChatGPT', seconds: 1, usd: null }] } satisfies Run);
  const store = await load();
  await store.loadRuns();
  await pass(60);
  expect(store.useComputer.getState()).toMatchObject({ on: null, unknown: false });
  start();
  await pass(15);
  expect(store.useComputer.getState().on).toMatchObject({ state: 'on', pricePerHour: 0.6 });
  expect(box!.until).toBe(0.5);
  // The page is closed: it is said where the person is, once.
  expect(toast).toHaveBeenCalledTimes(1);
  expect(toast.mock.calls[0]![0]).toMatch(/A graphics computer is on and costs money: \$0\.01 so far/);
  await pass(120);
  expect(toast).toHaveBeenCalledTimes(1);
  await store.removeComputer();
  await pass(1);
  expect(box).toBeNull();
  expect(store.useComputer.getState()).toMatchObject({ on: null, removing: false });
  expect(store.useRuns.getState().runs[0]!.costs).toMatchObject([{ what: 'ChatGPT' }, { what: 'RunPod', about: 'was not used' }]);
  // Looking must not count as use, or it would never remove itself.
  expect(asked).not.toContain('status');
});

it('names one that was asked for by a run that was stopped, when the next run stops at its pictures, and removes it', async () => {
  const { store } = await stopped();
  start();
  trouble = 'The picture of the front shows more than one figure.';
  void store.makeModel(ask, {});
  await pass(3);
  const run = store.useRuns.getState().runs[0]!;
  expect(run).toMatchObject({ state: 'failed', computerOn: true, since: new Date(box!.startedAt).toISOString() });
  expect(run.spentUsd).not.toBeNull();
  expect(run.problem).not.toMatch(/rented|No graphics computer/);
  expect(box!.until).toBe(0.5);
  await pass(60);
  expect(store.useComputer.getState().on).toMatchObject({ state: 'on' });
  await store.removeComputer();
  await pass(1);
  expect(box).toBeNull();
  expect(store.useRuns.getState().runs.map((r) => r.computerOn)).toEqual([false, false]);
  expect(store.useRuns.getState().runs[0]!.costs.at(-1)).toMatchObject({ what: 'RunPod' });
});

it('removes one that comes late when the limit of its run is reached', async () => {
  // Its page was closed while it waited: the person has not stopped it.
  kept.set('gen-1', { ...newRun('gen-1', ask, serviceOf('own-computer')!, Date.now()), state: 'running', needs: 'computer' } satisfies Run);
  await (await load()).loadRuns();
  start();
  await pass(1800);
  expect(box).not.toBeNull();
  await pass(1800);
  expect(box).toBeNull();
  expect(asked.filter((a) => a === 'remove')).toHaveLength(1);
});

it('only shows one that was rented for no run or for one of another device: no run uses it, tells it a limit or removes it', async () => {
  const store = await load();
  start();
  page.open = 'generate';
  const close = store.pageOpen();
  await pass(1);
  expect(store.useComputer.getState().on).toMatchObject({ state: 'on' });
  expect(box!.until).toBeNull();
  expect(await shown()).toContain('It was not started for a model on this list');
  void store.makeModel(ask, {});
  await pass(60);
  expect(store.useRuns.getState().runs[0]).toMatchObject({ needs: 'other', computerOn: false });
  expect(await shown()).toContain('A graphics computer is on for another model');
  store.stopRun(store.useRuns.getState().runs[0]!.id);
  await pass(3600);
  expect(box).toMatchObject({ until: null });
  expect(store.useComputer.getState().on).toMatchObject({ state: 'on' });
  // Only the person has it removed.
  await store.removeComputer();
  expect(box).toBeNull();
  close();
});

it('goes over from a run whose pictures were no good to the next one, and nothing goes on warning of it', async () => {
  const store = await load();
  page.open = 'generate';
  const close = store.pageOpen();
  await pass(1);
  trouble = 'The picture of the front shows more than one figure.';
  helper.ask = ((before) => async (a, d) => { if (a === 'figure') start(); return before(a, d); })(helper.ask);
  void store.makeModel(ask, {});
  await pass(20);
  const [first] = store.useRuns.getState().runs;
  expect(first).toMatchObject({ state: 'failed', computerOn: true });
  expect(box!.until).toBe(0.5);
  // Other pictures: the new run takes the computer over, and nothing goes on warning of it.
  trouble = null;
  helper.ask = async (a, d) => { asked.push(a); return answers[a]!(d); };
  void store.makeModel(ask, {});
  await pass(20);
  expect(box!.run).toBe(store.useRuns.getState().runs[0]!.id);
  expect(store.useRuns.getState().runs.map((r) => [r.state, r.computerOn, r.earlier])).toEqual([['running', true, null], ['failed', false, null]]);
  store.stopRun(store.useRuns.getState().runs[0]!.id);
  await pass(1);
  expect(box).toBeNull();
  close();
});

it('finds one that is on when the app is opened again, whatever the run knew of it', async () => {
  const run: Run = { ...newRun('gen-1', ask, serviceOf('own-computer')!, Date.now() - 60_000), state: 'running' };
  kept.set(run.id, run);
  start();
  const store = await load();
  await store.loadRuns();
  await pass(1);
  expect(store.useRuns.getState().runs[0]).toMatchObject({ state: 'stopped', computerOn: false });
  expect(store.useComputer.getState().on).toMatchObject({ state: 'on' });
  expect(toast).toHaveBeenCalledTimes(1);
});

it('does not give a new computer the rest of an old run', async () => {
  const run: Run = { ...newRun('gen-1', { ...ask, limitUsd: 0.25 }, serviceOf('own-computer')!, Date.now() - 20 * 3_600_000), state: 'failed', endedAt: Date.now() - 19 * 3_600_000 };
  kept.set(run.id, run);
  start(null);
  const store = await load();
  await store.loadRuns();
  await pass(3600);
  expect(store.useComputer.getState().on).toMatchObject({ state: 'on' });
  expect([box!.until, asked.includes('remove')]).toEqual([null, false]);
});

it('says that it does not know when it cannot ask, goes on trying, and is quiet when no run ever wanted one', async () => {
  const { store } = await stopped(), { Fault, Unanswered } = await import('./types');
  const before = helper.ask;
  helper.ask = async () => { throw new Unanswered('silent'); };
  await pass(15);
  expect(store.useComputer.getState().unknown).toBe(true);
  helper.ask = before;
  await pass(15);
  expect(store.useComputer.getState().unknown).toBe(false);
  // Where the app has no server of its own it stops asking.
  let tries = 0;
  helper.ask = async () => { tries++; throw new Fault('none'); };
  await pass(120);
  // Once a minute, as the page says that it goes on trying.
  expect(tries).toBe(2);
  vi.clearAllTimers(); vi.resetModules(); kept.clear(); asked = [];
  helper.ask = before;
  await (await load()).loadRuns();
  await pass(60);
  expect(asked).toEqual([]);
});

/** The page as it is now, as text. */
async function shown(): Promise<string> {
  const { Generate } = await import('./GeneratePage');
  return renderToStaticMarkup(createElement(Generate)).replaceAll('&quot;', '"');
}
/** Gives a run that works on a file, and goes on until it is let go. */
async function fromFile(store: Awaited<ReturnType<typeof load>>): Promise<() => void> {
  const { bringAndOpen } = await import('./bring');
  let done!: () => void;
  vi.mocked(bringAndOpen).mockImplementation(() => new Promise((go) => { done = () => go({ modelId: 'm', seen: {}, result: { tallMm: 1, size: [1, 1, 1], triangles: 1, closed: true, done: [], left: null } }); }));
  void store.makeModel({ ...ask, name: 'File', service: 'own-file', pictures: [], fileName: 'a.glb', describe: false, limitUsd: 0 }, { model: new Uint8Array([1]) });
  await pass(1);
  return () => done();
}

it('goes on trying to remove a computer when the helper was away at the stop, says so, and puts it on the receipt', async () => {
  const store = await load(), { Unanswered } = await import('./types'), before = helper.ask;
  page.open = 'generate';
  await store.loadRuns();
  const close = store.pageOpen();
  // Nobody answers. It is stopped while the pictures are looked at, and one had been started for it.
  helper.ask = async () => { throw new Unanswered('silent'); };
  void store.makeModel(ask, {});
  await pass(3);
  start();
  store.stopRun(store.useRuns.getState().runs[0]!.id);
  await pass(30);
  expect(store.useRuns.getState().runs[0]).toMatchObject({ state: 'stopped', mustEnd: true });
  expect(await shown()).toContain('nobody could be asked yet. The app goes on trying to remove it.');
  await pass(300);
  expect(box).not.toBeNull();
  // It answers again, and RunPod refuses at first: still not confirmed, still said.
  helper.ask = async (a, d) => { asked.push(a); if (a === 'remove') return { gone: false, computer: facts() }; return answers[a]!(d); };
  asked = [];
  await pass(60);
  expect(asked.filter((a) => a === 'remove').length).toBeGreaterThan(2);
  expect(await shown()).toContain('that is not confirmed yet. The app goes on trying to remove it.');
  helper.ask = before;
  await pass(30);
  expect(box).toBeNull();
  expect(store.useRuns.getState().runs[0]).toMatchObject({ mustEnd: false, computerOn: false });
  expect(store.useRuns.getState().runs[0]!.costs.filter((c) => c.what === 'RunPod')).toHaveLength(1);
  expect(await shown()).not.toContain('generate-computer-on');
  close();
});

it('goes on trying after the app was opened anew, but leaves one that is not its own to the person', async () => {
  const at = Date.now(), run: Run = { ...newRun('gen-1', ask, serviceOf('own-computer')!, at - 120_000), state: 'stopped', endedAt: at - 60_000, mustEnd: true };
  kept.set(run.id, run);
  box = { startedAt: at - 90_000, until: null, silent: false, run: 'gen-1' };
  await (await load()).loadRuns();
  await pass(5);
  expect(box).toBeNull();
  vi.resetModules();
  kept.set(run.id, run);
  start('gen-9');
  const store = await load();
  await store.loadRuns();
  await pass(30);
  expect(box).not.toBeNull();
  expect(store.useRuns.getState().runs[0]!.mustEnd).toBe(false);
  expect(store.useComputer.getState().on).toMatchObject({ state: 'on' });
});

it('one that never answers does not keep another one on that has to go', async () => {
  const at = Date.now(), silent: Run = { ...newRun('gen-1', ask, serviceOf('own-computer')!, at - 7_200_000), state: 'stopped', endedAt: at - 7_000_000, mustEnd: true, computerOn: true, since: new Date(at - 7_100_000).toISOString() };
  const other: Run = { ...newRun('gen-2', ask, serviceOf('own-computer')!, at - 100_000), state: 'stopped', endedAt: at - 60_000, mustEnd: true };
  kept.set(silent.id, silent); kept.set(other.id, other);
  box = { startedAt: at - 90_000, until: null, silent: false, run: 'gen-2' };
  const before = helper.ask;
  helper.ask = async (a, d) => (a === 'remove' && d['startedAt'] === silent.since ? { gone: false, computer: { ...facts(), startedAt: silent.since } } : before(a, d));
  const store = await load();
  await store.loadRuns();
  await pass(30);
  expect(box).toBeNull();
  expect(store.useRuns.getState().runs.map((r) => [r.id, r.mustEnd])).toEqual(expect.arrayContaining([['gen-1', true], ['gen-2', false]]));
});

it('goes on trying to remove one that belongs to no run', async () => {
  const store = await load(), before = helper.ask;
  await store.loadRuns();
  const close = store.pageOpen();
  start();
  await pass(5);
  helper.ask = async (a, d) => { if (a === 'remove') { asked.push(a); return { gone: false, computer: facts() }; } return before(a, d); };
  await store.removeComputer();
  await pass(1);
  expect(await shown()).toContain('It has to go, and that is not confirmed yet.');
  helper.ask = before;
  await pass(15);
  expect(box).toBeNull();
  expect(store.useComputer.getState().ending).toBeNull();
  close();
});

it('shows a computer that is on also while a model from a file is made, and can remove it meanwhile', async () => {
  const store = await load();
  page.open = 'generate';
  await store.loadRuns();
  const close = store.pageOpen();
  start();
  await pass(5);
  const done = await fromFile(store);
  expect(store.useRuns.getState().runs[0]).toMatchObject({ state: 'running', ask: { service: 'own-file' } });
  await pass(60);
  expect(await shown()).toMatch(/A graphics computer is on and costs money.*\$0\.0\d.*so far.*Remove the computer/);
  // One that comes only now is seen too.
  await store.removeComputer();
  await pass(1);
  expect(box).toBeNull();
  expect(await shown()).not.toContain('generate-computer-on');
  start(null);
  await pass(15);
  expect(await shown()).toContain('A graphics computer is on and costs money');
  done();
  close();
});

it('names the computer that a run works with on every other face of the page, and "not known" when it has no price', async () => {
  const store = await load();
  page.open = 'generate';
  await store.loadRuns();
  const close = store.pageOpen();
  void store.makeModel({ ...ask, describe: false }, {});
  await pass(5);
  start();
  await pass(15);
  // The run itself says what it has cost.
  expect(await shown()).toMatch(/\$0\.01 of at most \$0\.50/);
  store.useRuns.setState({ shown: null });
  expect(await shown()).toMatch(/A graphics computer is on and costs money.*It works on “Bear”/);
  store.useRuns.setState((s) => ({ shown: s.runs[0]!.id, runs: s.runs.map((r) => ({ ...r, spentUsd: null })) }));
  expect(await shown()).toMatch(/not known of at most \$0\.50/);
  store.stopRun(store.useRuns.getState().runs[0]!.id);
  await pass(1);
  close();
});

it('changes no run while another window works on one', async () => {
  const at = Date.now(), first: Run = { ...newRun('gen-1', ask, serviceOf('own-computer')!, at - 90_000), state: 'failed', endedAt: at - 60_000, computerOn: true, since: new Date(at - 80_000).toISOString() };
  const second: Run = { ...newRun('gen-2', ask, serviceOf('own-computer')!, at - 50_000), state: 'stopped', endedAt: at - 40_000 };
  kept.set(first.id, first); kept.set(second.id, second);
  let free!: () => void;
  const until = new Promise<void>((go) => { free = go; });
  vi.stubGlobal('navigator', { locks: { query: async () => ({ held: [] }), request: async (_: string, a: unknown, b?: (lock: null) => Promise<void>) => (b ? b(null) : until) } });
  try {
    const store = await load();
    await store.loadRuns();
    await store.goOn('gen-2', { limitUsd: 3 });
    expect(kept.get('gen-1')).toMatchObject({ computerOn: true });
    expect(kept.get('gen-2')).toMatchObject({ computerOn: false, ask: { limitUsd: 0.5 } });
    expect(store.useRuns.getState().elsewhere).toBe(true);
  } finally { free(); await pass(1); vi.unstubAllGlobals(); }
});

it('leaves the computer alone that another device started for its own run, whatever this one had stopped before', async () => {
  const { store } = await stopped();
  await pass(300);
  start('the run of the PC');
  // The PC names two dollars; its model may take longer than the half dollar of here lasts.
  box!.until = 2;
  await pass(90 * 60);
  expect(box).toMatchObject({ until: 2 });
  expect(asked.filter((a) => a === 'remove')).toHaveLength(1); // at the stop, for its own
  expect(store.useRuns.getState().runs[0]!.costs.filter((c) => c.what === 'RunPod')).toEqual([]);
  // It is shown here all the same.
  expect(store.useComputer.getState().on).toMatchObject({ state: 'on', run: 'the run of the PC' });
});

it('one that comes for the run before while the next one waits is used by that one', async () => {
  const { store, id } = await stopped();
  void store.makeModel(ask, {});
  await pass(30);
  const next = store.useRuns.getState().runs[0]!;
  expect(next).toMatchObject({ needs: 'computer' });
  start(id);
  await pass(40);
  expect(box).toMatchObject({ run: next.id, until: 0.5 });
  expect(store.useRuns.getState().runs[0]).toMatchObject({ needs: null, computerOn: true });
  store.stopRun(next.id);
  await pass(1);
  expect(box).toBeNull();
});

it('one that has to go still has to when the next run is refused for its amount', async () => {
  const at = Date.now(), first: Run = { ...newRun('gen-1', ask, serviceOf('own-computer')!, at - 120_000), state: 'stopped', endedAt: at - 60_000, mustEnd: true };
  const second: Run = { ...newRun('gen-2', ask, serviceOf('own-computer')!, at - 100_000), state: 'stopped', endedAt: at - 90_000, costs: [{ what: 'RunPod', seconds: 9, usd: null, unknown: true }] };
  const store = await load();
  await store.loadRuns();
  store.useRuns.setState({ runs: [second, first] });
  start('gen-1');
  await store.goOn('gen-2');
  await pass(30);
  expect(box).toBeNull();
  expect(store.useRuns.getState().runs.map((r) => !!r.mustEnd)).toEqual([false, false]);
});

it('asks whether a computer ever started only while that is not known, and counts one that never did as nothing', async () => {
  const { store } = await stopped(), before = answers['on']!, forgot: unknown[] = [];
  let connected = false;
  start();
  box!.silent = true;
  helper.ask = async (a, d) => { if (a === 'forget') forgot.push(d); const r = (a === 'on' ? before(d) : answers[a]!(d)) as { computer?: object | null }; return r.computer ? { ...r, computer: { ...r.computer, connected } } : r; };
  store.lookForComputer();
  await pass(30);
  expect(await shown()).toContain('data-testid="generate-never"');
  const { startedAt } = facts();
  connected = true;
  await pass(30);
  expect(await shown()).toContain('data-testid="generate-gone"');
  expect(await shown()).not.toContain('data-testid="generate-never"');
  await store.computerIsGone(null, startedAt, false);
  await pass(30);
  expect(forgot).toEqual([{ startedAt, ran: false }]);
  expect(store.useRuns.getState().runs[0]!.costs.filter((c) => c.what === 'RunPod')).toEqual([]);
});

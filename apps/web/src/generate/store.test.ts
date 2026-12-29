/** The rented computer while no run goes on: connected late, started before the button, left by a page that was closed. The app's server is played. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newRun } from './run';
import { serviceOf } from './services';
import type { Ask, Run } from './types';

const { helper, kept, page, toast } = vi.hoisted(() => ({ helper: { ask: async (_a: string, _d: Record<string, unknown>): Promise<unknown> => ({}) }, kept: new Map<string, unknown>(), page: { open: null as string | null }, toast: vi.fn() }));
vi.mock('./helper', () => ({ NO_HELPER: 'none', helperThere: async () => true, asText: () => '', asBytes: () => new Uint8Array(), askHelper: (a: string, d: Record<string, unknown> = {}) => helper.ask(a, d), fetchFromHelper: async () => new Uint8Array([1]) }));
vi.mock('./bring', () => ({ bringAndOpen: vi.fn(), splitMade: vi.fn() }));
vi.mock('../state/app', () => ({ toast }));
vi.mock('../state/pages', () => ({ openedPage: () => page.open, openPage: (p: string) => { page.open = p; } }));
vi.mock('@charm-studio/persistence', () => ({ RunLibrary: class {
  list = async () => [...kept].map(([id, run]) => ({ id, run }));
  put = async (id: string, run: unknown) => void kept.set(id, structuredClone(run));
  read = async () => new Uint8Array([1]);
  write = async () => undefined; drop = async () => undefined; remove = async () => undefined;
} }));

const ask: Ask = { name: 'Bear', service: 'own-computer', pictures: [{ side: 'front', type: 'image/png' }], fileName: null, measure: 'height', sizeMm: 100, upTo: 1, wishes: [], changePictures: false, describe: true, split: false, limitUsd: 0.5 };
let box: { startedAt: number; until: number | null; silent: boolean } | null, asked: string[], trouble: string | null;
const start = (): void => { box = { startedAt: Date.now(), until: null, silent: false }; };
const facts = () => ({ gpu: 'A40', pricePerHour: 0.6, startedAt: new Date(box!.startedAt).toISOString(), spentUsd: ((Date.now() - box!.startedAt) / 3_600_000) * 0.6 });
const answers: Record<string, (d: Record<string, unknown>) => unknown> = {
  on: ({ limitUsd }) => { const on = !!box && !box.silent; if (on && limitUsd) box!.until = Number(limitUsd); return { computer: box && { ...facts(), state: on ? 'on' : 'away', told: on && !!limitUsd } }; },
  status: () => ({ computer: box && { ...facts(), state: 'loading' } }),
  limit: ({ limitUsd }) => { box!.until = Number(limitUsd); return {}; },
  figure: () => ({}), forget: () => { box = null; return {}; },
  drawn: () => ({ state: 'done', figure: { about: 'A bear.', parts: [], hidden: [], trouble } }),
  remove: () => { const c = box && facts(); box = null; return { gone: true, computer: c }; },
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

it('shows one that is connected after the stop, tells it the limit, and puts it on the receipt when it is removed', async () => {
  const { store } = await stopped();
  page.open = null;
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
  expect(asked.lastIndexOf('status')).toBeLessThan(asked.indexOf('remove'));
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
  await stopped();
  start();
  await pass(3600);
  expect(box).toBeNull();
  expect(asked.filter((a) => a === 'remove')).toHaveLength(2); // at the stop, and now
});

it('shows one that was started before the button, without a limit that nobody named, and the run then uses it', async () => {
  const store = await load();
  start();
  page.open = 'generate';
  const close = store.pageOpen();
  await pass(1);
  expect(store.useComputer.getState().on).toMatchObject({ state: 'on' });
  expect(box!.until).toBeNull();
  trouble = 'The picture of the front shows more than one figure.';
  void store.makeModel(ask, {});
  await pass(20);
  const [first] = store.useRuns.getState().runs;
  expect(first).toMatchObject({ state: 'failed', computerOn: true });
  expect(box!.until).toBe(0.5);
  // Other pictures: the new run takes the computer over, and nothing goes on warning of it.
  trouble = null;
  void store.makeModel(ask, {});
  await pass(20);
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
  start();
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
  expect(tries).toBe(1);
  vi.resetModules(); kept.clear(); asked = [];
  helper.ask = before;
  await (await load()).loadRuns();
  await pass(60);
  expect(asked).toEqual([]);
});

/** The run without the app: stopped, failed, taken up again, and never over its limit. The helper is played by `helper`, and the time by `now`. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dollars } from './money';
import { computerRequest } from './ownComputer';
import { changedName, inAll, left, MODEL, mustStay, newRun, paid, reopened, Runner, seenName, spentSoFar, totalOf, usedUp, type Kit } from './run';
import { SERVICES, serviceOf } from './services';
import { Fault, StillThere, Stopped, Unanswered, type Ask, type Run, type Work } from './types';
import type { Figure } from './wishes';

const { helper } = vi.hoisted(() => ({ helper: { ask: async (_a: string, _d: Record<string, unknown>): Promise<unknown> => ({}) } }));
vi.mock('./helper', () => ({
  NO_HELPER: 'none', helperThere: async () => true, asText: (d: Uint8Array) => d.join(), asBytes: (t: string) => Uint8Array.from(t.split(',').map(Number)),
  askHelper: (action: string, data: Record<string, unknown> = {}) => helper.ask(action, data), fetchFromHelper: (action: string, data: Record<string, unknown>) => helper.ask(action, data),
}));

let now = 0, asked: string[] = [], files: Map<string, Uint8Array>, kept: Run | null, runner: Runner, mayOpen = true;
/** The rented computer: 0.60 dollars an hour, ready after 10 minutes, a model takes 5. */
let box: { startedAt: number; readyAt: number; job: string | null; doneAt: number; silent: boolean; staysOn: boolean; until: number | null; key?: unknown; run: string | null; stopAt?: string; connected?: boolean } | null;
let onAsk: (action: string) => void;
let opened: { data: number[]; run: Run }[], openFault: Error | null, splitFault: Error | null, lookFault: Error | null, splits = 0;
let figure: Figure | Error, looks: (work: Work) => Promise<void>;

/** Rented for the run of these tests, or for another one. */
const start = (run: string | null = 'r'): void => { box = { startedAt: now, readyAt: now + 600_000, job: null, doneAt: 0, silent: false, staysOn: false, until: null, run }; };
const facts = () => ({ run: box!.run, connected: box!.connected ?? true, ...(box!.stopAt && { stopAt: box!.stopAt }), gpu: 'A40', pricePerHour: 0.6, startedAt: new Date(box!.startedAt).toISOString(), spentUsd: ((now - box!.startedAt) / 3_600_000) * 0.6 });
/** Whether it is the one of the run that asks: only that one is told a limit, used and removed. */
const its = (d: Record<string, unknown>): boolean => !!box && box.run === d['run'];
const answers: Record<string, (d: Record<string, unknown>) => unknown> = {
  status: (d) => { const c = box && { ...facts(), state: box.silent ? 'away' : now >= box.readyAt ? 'ready' : 'loading' }; return { wishes: true, computer: its(d) ? c : null, other: its(d) ? null : c }; },
  on: (d) => { const on = its(d) && !box!.silent, { limitUsd } = d; if (on && limitUsd) box!.until = Number(limitUsd); return { computer: its(d) && { ...facts(), state: on ? 'on' : 'away', told: on && !!limitUsd } }; },
  limit: (d) => { if (!its(d)) throw new Fault('not yours'); box!.until = Number(d['limitUsd']); return {}; },
  start: ({ key }) => { if (box!.key !== key) { box!.key = key; box!.job = `job-${now}`; box!.doneAt = now + 300_000; } return { job: box!.job }; },
  forget: ({ startedAt }) => { if (box && facts().startedAt === startedAt) { if (!box.silent) throw new Fault('This computer still answers, so it is still running.'); box = null; } return {}; },
  check: ({ job }) => (!box || (box.job !== job && !box.silent) ? { state: 'gone' } : box.silent ? { ...facts(), state: 'away' } : { ...facts(), state: now >= box.doneAt ? 'done' : 'working' }),
  model: () => Uint8Array.of(7, 7),
  drop: () => ({ dropped: true }),
  request: ({ run, limitUsd }) => ({ approval: box ? null : `${String(run)} ${String(limitUsd)}` }),
  remove: (d) => { if (!its(d)) return { gone: true, computer: null }; const c = facts(), on = !!box?.staysOn || !!box?.silent; if (!on) box = null; return { gone: !on, computer: c }; },
};
const stopLater = new Fault('stopped while it was made ready');
const kit: Kit = {
  service: serviceOf,
  files: { read: async (r, w) => files.get(`${r}/${w}`) ?? null, write: async (r, w, d) => void files.set(`${r}/${w}`, d), drop: async (r, w) => void files.delete(`${r}/${w}`) },
  save: async (r) => { kept = structuredClone(r); },
  show: () => undefined,
  describe: async (work) => { asked.push('describe'); await looks(work); if (figure instanceof Error) throw figure; return figure; },
  change: async () => ({ pictures: { front: Uint8Array.of(9) }, wishes: [true, false], unsure: ['its back'] }),
  open: async (run, data, _f, _s, know) => { if (openFault === stopLater) { await know('m1'); throw openFault; } if (openFault) throw openFault; opened.push({ run, data: [...(data ?? [])] }); return { modelId: 'm1', seen: { front: Uint8Array.of(3), back: Uint8Array.of(4) }, result: { tallMm: 100, size: [50, 40, 100], triangles: 10, closed: true, done: [], left: null } }; },
  split: async () => { if (splitFault) throw splitFault; splits++; return 5; },
  look: async (_, seen) => { if (lookFault) throw lookFault; return { wishes: [true, seen.back![0] !== 4], unsure: ['its back', 'one hand'], parts: [true, false] }; },
  mayOpen: () => mayOpen,
  now: () => now,
  wait: async (ms) => { now += ms; },
};
const ask: Ask = { name: 'Figure', service: 'own-computer', pictures: [{ side: 'front', type: 'image/png' }, { side: 'back', type: 'image/png' }], fileName: null, measure: 'height', sizeMm: 100, upTo: 1, wishes: ['white shoes', 'no hat'], changePictures: false, split: false, limitUsd: 0.5 };
const make = (change: Partial<Ask> = {}): Runner => {
  const a = { ...ask, ...change };
  files.set('r/front', Uint8Array.of(1)).set('r/back', Uint8Array.of(2));
  return (runner = new Runner(newRun('r', a, serviceOf(a.service)!, now), kit));
};
const states = (r: Run): string => r.steps.map((s) => `${s.id} ${s.state}`).join(', ');
const count = (action: string): number => asked.filter((a) => a === action).length;

beforeEach(() => {
  now = Date.parse('2026-12-28T10:00:00Z');
  asked = []; files = new Map(); kept = null; box = null; opened = []; openFault = splitFault = lookFault = null; splits = 0; mayOpen = true; figure = { about: 'A bear.', parts: [{ name: 'body', color: 'brown' }, { name: 'scarf', color: 'red' }], hidden: ['its back'], trouble: null }; looks = async () => undefined; onAsk = () => undefined;
  helper.ask = async (action, data) => { asked.push(action); onAsk(action); return answers[action]!(data); };
});

describe('a look at the pictures before anything is rented', () => {
  it('comes first, and its parts are looked for on the finished model', async () => {
    start();
    const r = await make({ describe: true }).go();
    expect(states(r)).toBe('figure done, computer done, model done, end done, form done, check done');
    expect(count('describe')).toBe(1);
    expect(r.figure).toMatchObject({ about: 'A bear.', seen: [true, false] });
    expect(r.unsure).toEqual(['its back', 'one hand']);
    expect(r.costs.filter((c) => c.what === 'ChatGPT').map((c) => c.about)).toEqual(['looked at the pictures', 'looked at the model']);
  });
  it('stops the run when the pictures are no good, with nothing rented, until the person goes on with them', async () => {
    (figure as Figure).trouble = 'The picture of the back seems to show it from the front.';
    const r = await make({ describe: true }).go();
    expect(r).toMatchObject({ state: 'failed', computerOn: false, needs: null, figure: { about: 'A bear.' } });
    expect(r.problem).toMatch(/seems to show it from the front\. Press “New”/);
    // It was asked whether one is on, and nothing else.
    expect(asked.filter((a) => a !== 'on')).toEqual(['describe']);
    expect(asked.at(-1)).toBe('on');
    start();
    const on = await runner.skip('figure');
    expect(states(on)).toBe('figure skipped, computer done, model done, end done, form done, check done');
    expect(count('describe')).toBe(1);
    // What was wrong is still said of the finished model.
    expect(on.unsure[0]).toBe('The picture of the back seems to show it from the front.');
  });
  it('is left out when nobody can look, and says so', async () => {
    figure = lookFault = new Fault('The ChatGPT allowance is used up for now.');
    start();
    const r = await make({ describe: true }).go();
    // The last look is left out as well: the model is good all the same.
    expect(states(r)).toBe('figure skipped, computer done, model done, end done, form done, check skipped');
    expect(r.state).toBe('done');
    expect(r.unsure[0]).toBe('The pictures were not looked at first. The ChatGPT allowance is used up for now.');
    expect(r.figure).toBeUndefined();
  });
  it('waits when the app’s own server is silent, and is not in runs of before', async () => {
    figure = new StillThere('silent');
    expect(states(await make({ describe: true }).go())).toMatch(/^figure failed, computer waiting/);
    expect(make().now.steps.map((s) => s.id)).not.toContain('figure');
  });
});

describe('a run on the rented computer', () => {
  it('goes from pictures to the open model, removes the computer before that, and writes the receipt', async () => {
    // Nobody has started a computer yet: it asks for one and waits.
    let needed = false;
    onAsk = (a) => { if (a === 'status' && !box && count('status') === 4) { needed = runner.now.needs === 'computer'; start(); } };
    const r = await make().go();
    expect(needed).toBe(true);
    expect(states(r)).toBe('computer done, model done, end done, form done');
    expect(r).toMatchObject({ state: 'done', needs: null, computerOn: false, problem: null, modelId: 'm1', wishes: [null, null] });
    expect(opened.map((o) => o.data)).toEqual([[7, 7]]);
    expect(asked.indexOf('limit')).toBeLessThan(asked.indexOf('start'));
    expect(asked.slice(-2)).toEqual(['drop', 'remove']);
    expect(r.costs.map((c) => c.what)).toEqual(['RunPod', 'This computer']);
    expect(r.costs[0]).toMatchObject({ about: 'A40, $0.60 an hour' });
    // 10 minutes to get ready and 5 for the model, seen up to a poll later.
    expect(r.costs[0]!.seconds).toBeGreaterThanOrEqual(900);
    expect(r.costs[0]!.seconds).toBeLessThan(920);
    expect(paid(r)).toBeCloseTo((r.costs[0]!.seconds / 3600) * 0.6);
    expect(box).toBeNull();
    expect(kept).toEqual(r);
    expect(files.has(`r/${MODEL}`)).toBe(false);
  });

  it('sends the changed pictures only, and says which wishes were carried out', async () => {
    start();
    let sent: unknown;
    const before = helper.ask;
    helper.ask = async (a, d) => { if (a === 'start') sent = d['pictures']; return before(a, d); };
    const r = await make({ changePictures: true }).go();
    expect(r.steps[0]).toMatchObject({ id: 'wishes', state: 'done' });
    // Looked for on the finished model too, and what is unsure is said once.
    expect(r).toMatchObject({ state: 'done', wishes: [true, false], seen: [true, false], unsure: ['its back', 'one hand'] });
    expect(r.costs.filter((c) => c.what === 'ChatGPT').map((c) => c.about)).toEqual(['changed the pictures', 'looked at the model']);
    expect(files.has(`r/${seenName('front')}`)).toBe(true);
    // The back was not changed: beside the new front it would be another figure.
    expect(sent).toEqual({ front: { data: '9', type: 'image/png' } });
    expect(files.has(`r/${changedName('front')}`)).toBe(true);
  });

  it('goes on without the wishes when they cannot be carried out', async () => {
    start();
    make({ changePictures: true });
    const failing = new Runner(runner.now, { ...kit, change: async () => { throw new Fault('The ChatGPT allowance is used up for now.'); } });
    const r = await failing.go();
    expect(r).toMatchObject({ state: 'failed', problem: 'The ChatGPT allowance is used up for now.' });
    // Nothing was asked of the computer before that.
    expect(asked.filter((a) => a !== 'on')).toEqual([]);
    expect(states(await failing.skip('wishes'))).toBe('wishes skipped, computer done, model done, end done, form done, check done');
  });

  it('removes the computer when it is stopped, and starts with a new one when it is taken up again', async () => {
    start();
    onAsk = (a) => { if (a === 'check' && count('check') === 3) runner.stop(); };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'stopped', problem: null, computerOn: false, held: {} });
    expect(states(r)).toBe('computer done, model stopped, end done, form waiting');
    expect(box).toBeNull();
    const first = paid(r);
    expect(first).toBeGreaterThan(0.1);
    onAsk = (a) => { if (a === 'status' && !box) start(); };
    const again = await runner.go();
    expect(again.state).toBe('done');
    expect(count('start')).toBe(2);
    // Both are on the receipt, and the second was only allowed what the first had left.
    expect(again.costs.filter((c) => c.what === 'RunPod')).toHaveLength(2);
    expect(paid(again)).toBeGreaterThan(2 * first * 0.9);
    expect(paid(again)).toBeLessThan(0.5);
  });

  it('stops while it waits for a computer, and nothing was paid', async () => {
    onAsk = (a) => { if (a === 'status' && count('status') === 3) runner.stop(); };
    const r = await make().go();
    // One that is connected for it all the same is not wanted any more.
    expect(r).toMatchObject({ state: 'stopped', costs: [], computerOn: false, needs: null, approval: null, unwanted: true });
    // None was removed, as there was none.
    expect(states(r)).toContain('end skipped');
    expect(now - r.madeAt).toBeLessThan(60_000);
  });

  it('never goes over the limit, and goes on once more is allowed', async () => {
    start();
    const r = await make({ limitUsd: 0.13 }).go();
    expect(r).toMatchObject({ state: 'failed', atLimit: true, computerOn: false });
    expect(r.problem).toContain('$0.13');
    expect(paid(r)).toBeLessThanOrEqual(0.13);
    expect(box).toBeNull();
    onAsk = (a) => { if (a === 'status' && !box) start(); };
    runner.allow(0.5);
    const again = await runner.go();
    expect(again).toMatchObject({ state: 'done', atLimit: false });
    expect(paid(again)).toBeLessThanOrEqual(0.5);
  });

  it('keeps the computer when it only does not answer, and finds the same model again', async () => {
    start();
    onAsk = (a) => { if (a === 'check' && count('check') === 2) box!.silent = true; };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'failed', computerOn: true });
    expect(r.held['job']).toBeTruthy();
    expect(count('remove')).toBe(0);
    box!.silent = false;
    onAsk = () => undefined;
    const again = await runner.go();
    expect(again).toMatchObject({ state: 'done', computerOn: false });
    expect(count('start')).toBe(1);
    expect(again.costs.filter((c) => c.what === 'RunPod')).toHaveLength(1);
  });

  it('goes on with the same model after the page was closed', async () => {
    start();
    let half: Run | null = null;
    onAsk = (a) => { if (a === 'check' && count('check') === 4) half = structuredClone(kept); };
    await make().go();
    // The store of that moment, opened again while the computer still works.
    start();
    box!.job = half!.held['job']!;
    box!.readyAt = now;
    box!.doneAt = now + 60_000;
    const back = reopened(half!);
    expect(back).toMatchObject({ state: 'stopped', computerOn: true, problem: 'The page was closed while this was going on.' });
    const starts = count('start'), r = await new Runner(back, kit).go();
    expect(r.state).toBe('done');
    expect(count('start')).toBe(starts);
  });

  it('uses the model that is here already when the page was closed before that was noted, and asks for no other one', async () => {
    start();
    let half: Run | null = null;
    // The model is stored, and the computer has just been told to forget it.
    onAsk = (a) => { if (a === 'drop') half = structuredClone(kept); };
    await make().go();
    expect(half!.steps.find((s) => s.id === 'model')!.state).toBe('running');
    files.set(`r/${MODEL}`, Uint8Array.of(7, 7));
    start();
    opened = [];
    asked = [];
    const r = await new Runner(reopened(half!), kit).go();
    expect(r).toMatchObject({ state: 'done', computerOn: false, modelId: 'm1' });
    expect(opened.map((o) => o.data)).toEqual([[7, 7]]);
    expect([count('start'), count('check'), count('request'), count('remove'), box]).toEqual([0, 0, 0, 1, null]);
    // Also when the computer is long gone: nothing is left of the amount, and nothing is needed.
    files.set(`r/${MODEL}`, Uint8Array.of(7, 7));
    asked = [];
    expect(await new Runner({ ...reopened(half!), ask: { ...ask, limitUsd: 0.01 } }, kit).go()).toMatchObject({ state: 'done', modelId: 'm1' });
    expect(count('request')).toBe(0);
  });

  it('gives its request a number, another one for another amount, and none once it goes on', async () => {
    const numbers: (string | null | undefined)[] = [];
    onAsk = (a) => { if (a === 'status' && !box) { numbers.push(runner.now.approval); if (count('status') === 4) start(); } };
    const r = await make().go();
    expect(numbers).toEqual([undefined, 'r 0.5', 'r 0.5', 'r 0.5']);
    expect(r).toMatchObject({ state: 'done', approval: null });
  });

  it('says so when the computer is not known to be gone, opens the model all the same, and has it removed later', async () => {
    start();
    box!.staysOn = true;
    const r = await make().go();
    expect(r).toMatchObject({ state: 'done', computerOn: true, modelId: 'm1' });
    // The list says the same as the warning.
    expect(states(r)).toBe('computer done, model done, end failed, form done');
    expect(r.costs.find((c) => c.what === 'RunPod')).toMatchObject({ stillOn: true });
    box!.staysOn = false;
    await runner.endComputer();
    expect(runner.now.computerOn).toBe(false);
    expect(runner.now.costs.filter((c) => c.what === 'RunPod')).toEqual([expect.not.objectContaining({ stillOn: true })]);
  });

  it('asks again when single requests are lost, whichever they are, and makes one model', async () => {
    start();
    const lost = new Set<string>(), before = helper.ask;
    // The first of each kind is lost on its way back: it was carried out.
    helper.ask = async (a, d) => { const v = await before(a, d); if (!lost.has(a) && a !== 'remove') { lost.add(a); throw new Unanswered('no answer'); } return v; };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'done', modelId: 'm1', computerOn: false });
    expect([...lost].sort()).toEqual(['check', 'drop', 'limit', 'model', 'start', 'status']);
    // Sent twice with one key, made once.
    expect(count('start')).toBe(2);
    expect(count('remove')).toBe(1);
    expect(opened).toHaveLength(1);
  });

  it('asks again to remove the computer when that request was lost', async () => {
    start();
    onAsk = (a) => { if (a === 'remove' && count('remove') < 3) throw new Unanswered('no answer'); };
    expect(await make().go()).toMatchObject({ state: 'done', computerOn: false });
    expect(count('remove')).toBe(3);
    expect(box).toBeNull();
  });

  it('keeps the paid model when the app’s server stays away, and still counts the money', async () => {
    start();
    onAsk = (a) => { if (count('check') >= 3 && a !== 'forget') throw new Unanswered('no answer'); };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'failed', computerOn: true, atLimit: false });
    expect(r.held['job']).toBeTruthy();
    onAsk = () => undefined;
    expect(await runner.go()).toMatchObject({ state: 'done', modelId: 'm1' });
    expect(count('start')).toBe(1);
    // With little left the limit is seen without any answer, and the warning stays: nobody could be asked to remove it.
    start();
    asked = [];
    onAsk = (a) => { if (count('check') >= 1) throw new Unanswered(a); };
    const poor = await make({ limitUsd: 0.14 }).go();
    expect(poor).toMatchObject({ state: 'failed', atLimit: true, computerOn: true });
  });

  it('keeps the paid model when it cannot be stored here', async () => {
    start();
    const write = kit.files.write, said = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    kit.files.write = async (r, w, d) => { if (w === MODEL) throw new Error('QuotaExceededError'); return write(r, w, d); };
    const r = await make().go().finally(() => { kit.files.write = write; said.mockRestore(); });
    expect(r).toMatchObject({ state: 'failed', computerOn: true });
    expect(r.problem).toContain('no room');
    expect(count('remove')).toBe(0);
    expect(await runner.go()).toMatchObject({ state: 'done', computerOn: false });
    expect(count('start')).toBe(1);
  });

  it('names an earlier computer that does not answer before it asks for another one', async () => {
    start('before');
    box!.silent = true;
    now += 60 * 60_000;
    const old = facts().startedAt, seen: (string | null)[] = [];
    onAsk = (a) => {
      if (a !== 'status') return;
      seen.push(runner.now.needs);
      if (count('status') === 4) void runner.sawGone();
      if (!box && count('status') === 7) start();
    };
    const r = await make().go();
    // First only the earlier one; another is asked for once somebody has seen that it is gone.
    expect(seen.slice(0, 7)).toEqual([null, 'earlier', 'earlier', 'earlier', expect.anything(), 'computer', 'computer']);
    expect(r).toMatchObject({ state: 'done', earlier: null });
    // What it cost is not on this run.
    expect(r.costs.filter((c) => c.what === 'RunPod')).toHaveLength(1);
    expect(paid(r)).toBeLessThan(0.2);
    expect(old).not.toBe(r.costs[0]!.about);
  });

  it('goes on warning of an earlier computer after a stop, and is not told that one is gone that answers', async () => {
    start('before');
    box!.silent = true;
    now += 60 * 60_000;
    const old = facts().startedAt;
    onAsk = (a) => { if (a === 'status' && count('status') === 3) runner.stop(); };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'stopped', earlier: old, costs: [] });
    box!.silent = false;
    await expect(runner.sawGone()).rejects.toThrow('still running');
    expect(runner.now.earlier).toBe(old);
    box!.silent = true;
    await runner.sawGone();
    expect(runner.now.earlier).toBeNull();
  });

  it('keeps what a computer had cost when somebody has seen that it is gone', async () => {
    start();
    onAsk = (a) => { if (a === 'check' && count('check') === 2) box!.silent = true; };
    const r = await make().go();
    expect(r).toMatchObject({ computerOn: true, costs: [] });
    await runner.sawGone();
    expect(runner.now).toMatchObject({ computerOn: false, since: null, costs: [{ what: 'RunPod', atMost: true }] });
    // Until now, and not only until it was last heard of.
    expect(paid(runner.now)).toBeCloseTo(((now - r.madeAt) / 3_600_000) * 0.6);
    expect(inAll(runner.now.costs)).toMatch(/^at most \$0\.\d\d$/);
    // A second one comes beside it on the receipt.
    onAsk = (a) => { if (a === 'status' && !box) start(); };
    const again = await runner.go();
    expect(again.state).toBe('done');
    expect(again.costs.filter((c) => c.what === 'RunPod')).toHaveLength(2);
  });

  it('does not use a computer whose price nobody told', async () => {
    start();
    const was = answers['status']!;
    helper.ask = async (a, d) => { asked.push(a); const v = answers[a]!(d) as { computer?: object }; return a === 'status' ? { ...v, computer: v.computer && { ...v.computer, pricePerHour: null } } : v; };
    const r = await make().go();
    expect(was).toBeTruthy();
    expect(r.state).toBe('failed');
    expect(count('start')).toBe(0);
    expect(count('remove')).toBe(1);
  });
});

describe('a computer that is on is never overlooked, whatever way a run ends', () => {
  const TROUBLE = 'The picture of the back shows more than one figure.';
  it('one that was started before the button is told the limit at once, and is named when the pictures are no good', async () => {
    start();
    now += 120_000;
    (figure as Figure).trouble = TROUBLE;
    let limit: number | null = null;
    looks = async (work) => { await work.pause(20); limit = box!.until; };
    const r = await make({ describe: true }).go();
    // Not only in the step that waits for it.
    expect(limit).toBe(0.5);
    expect(r).toMatchObject({ state: 'failed', computerOn: true, since: facts().startedAt });
    expect(r.spentUsd).toBeGreaterThan(0.01);
    expect(kept).toMatchObject({ computerOn: true });
    // It is not taken away: the person may go on with it.
    expect(count('remove')).toBe(0);
    const on = await runner.skip('figure');
    expect(on).toMatchObject({ state: 'done', computerOn: false });
    expect(on.costs.filter((c) => c.what === 'RunPod')).toHaveLength(1);
  });
  it('one that is connected at the very end of the look is seen too, and can be removed', async () => {
    (figure as Figure).trouble = TROUBLE;
    looks = async () => { start(); };
    const r = await make({ describe: true }).go();
    expect(r).toMatchObject({ state: 'failed', computerOn: true });
    await runner.endComputer();
    expect(runner.now).toMatchObject({ computerOn: false, costs: [expect.anything(), { what: 'RunPod' }] });
    expect(box).toBeNull();
  });
  it('never says that there is none: the page shows what is so now', async () => {
    (figure as Figure).trouble = TROUBLE;
    onAsk = (a) => { if (a === 'on') throw new Unanswered('no answer'); };
    const r = await make({ describe: true }).go();
    expect(r.problem).toBe(`${TROUBLE} Press “New” to give other pictures, or go on with these.`);
    // It was tried more than once.
    expect(count('on')).toBeGreaterThan(2);
  });
  it('a stop while the pictures are looked at removes it, and its cost is on the receipt', async () => {
    start();
    now += 60_000;
    looks = async (work) => { runner.stop(); await work.pause(5); };
    const r = await make({ describe: true }).go();
    expect(r).toMatchObject({ state: 'stopped', computerOn: false, costs: [{ what: 'RunPod' }] });
    expect(box).toBeNull();
  });
  it('a stop while it waits removes one that was connected this very moment, and that is paid on the receipt', async () => {
    // Connected after the last answer that there is none.
    onAsk = (a) => { if (a === 'status' && count('status') === 3) runner.stop(); if (a === 'on' && !box) { start(); now += 60_000; } };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'stopped', computerOn: false, costs: [{ what: 'RunPod' }] });
    expect(paid(r)).toBeGreaterThan(0);
    expect(box).toBeNull();
  });
  it('a stop while it waits, without one, tells what to do about a request that is on its way', async () => {
    onAsk = (a) => { if (a === 'status' && count('status') === 3) runner.stop(); };
    expect((await make().go()).problem).toBe('If you have asked for a graphics computer, say that it is not needed any more.');
  });
  it('keeps the limit also while the pictures are looked at', async () => {
    start();
    let ended = false;
    // It waits without moving the clock, which the look for a computer does.
    looks = (work) => new Promise((_, no) => work.signal.addEventListener('abort', () => { ended = true; no(new Stopped()); }));
    const r = await make({ describe: true, limitUsd: 0.25 }).go();
    expect(r).toMatchObject({ state: 'failed', atLimit: true, computerOn: false });
    expect(paid(r)).toBeLessThanOrEqual(0.25);
    expect([ended, box]).toEqual([true, null]);
  });
  it('stays named when it cannot be removed after a stop', async () => {
    start();
    box!.staysOn = true;
    looks = async (work) => { runner.stop(); await work.pause(5); };
    expect(await make({ describe: true }).go()).toMatchObject({ state: 'stopped', computerOn: true, mustEnd: true, costs: [{ stillOn: true }] });
  });
  it('is known when the page was closed during the look', async () => {
    start();
    let half: Run | null = null;
    looks = async (work) => { await work.pause(5); half = structuredClone(kept); };
    await make({ describe: true }).go();
    expect(reopened(half!)).toMatchObject({ state: 'stopped', computerOn: true, since: expect.any(String) });
  });
  it('one without a price is removed, as no limit can be kept with it', async () => {
    start();
    const before = helper.ask;
    helper.ask = async (a, d) => { const v = await before(a, d) as { computer?: object }; return a === 'on' && v.computer ? { computer: { ...v.computer, pricePerHour: null, spentUsd: null } } : v; };
    looks = (work) => new Promise((_, no) => work.signal.addEventListener('abort', () => no(new Stopped())));
    const r = await make({ describe: true }).go();
    expect(r).toMatchObject({ state: 'failed', computerOn: false });
    expect(r.problem).toContain('price');
    expect(box).toBeNull();
  });
  it('goes over to the next run, which uses and pays it', async () => {
    start();
    (figure as Figure).trouble = TROUBLE;
    const first = make({ describe: true });
    await first.go();
    const given = await first.handOver();
    expect(first.now).toMatchObject({ computerOn: false, since: null });
    (figure as Figure).trouble = null;
    const second = make({ describe: true });
    second.takeOver(given!);
    const r = await second.go();
    expect(r).toMatchObject({ state: 'done', earlier: null, computerOn: false });
    expect(r.costs.filter((c) => c.what === 'RunPod')).toHaveLength(1);
    expect(await first.handOver()).toBeNull();
  });
});

describe('what was named is never spent twice', () => {
  const again = (): void => { onAsk = (a) => { if (a === 'status' && !box) start(); }; };
  it('asks for a second computer with what is left only, and tells it no more', async () => {
    start();
    onAsk = (a) => { if (a === 'check' && count('check') === 3) runner.stop(); };
    const r = await make().go(), had = paid(r);
    expect(had).toBeGreaterThan(0.1);
    expect(left(r)).toBeCloseTo(0.5 - had);
    let limit: number | null = null;
    onAsk = (a) => { if (a === 'status' && !box) start(); if (a === 'start') limit = box!.until; };
    await runner.go();
    expect(limit).toBeCloseTo(0.5 - had);
  });
  it('says the amount, the price and the most hours in the request, and that the price is read again before the start', () => {
    const text = computerRequest(0.2049, 'gen_1', 'abcdefabcdef');
    // Only the run that asks for it uses it.
    expect(text).toContain('--for gen_1 --approval abcdefabcdef.');
    expect(text).toMatch(/counts once.*ask me again/);
    expect(text).toContain('at most $0.20 in all');
    expect(text).toContain('--limit 0.20');
    expect(text).toMatch(/price per hour, the most hours/);
    expect(text).toMatch(/read the price again, right before the start/);
    expect(text).not.toContain('0.50');
    // One whose answer was lost is never deleted by hand past the app, which has to count it.
    expect(text).toMatch(/If it is there, connect it first, then have the app remove it/);
    expect(text).toContain('--ran yes, or --ran no when it surely never was');
  });
  it('asks for a new amount when nobody knows what an earlier one cost', async () => {
    start();
    const before = helper.ask, dear = (v: unknown) => { const { computer, ...rest } = v as { computer?: object }; return { ...rest, computer: computer && { ...computer, pricePerHour: null, spentUsd: null } }; };
    helper.ask = async (a, d) => { const v = await before(a, d); return a === 'status' || a === 'on' || a === 'remove' ? dear(v) : v; };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'failed', computerOn: false, costs: [{ what: 'RunPod', usd: null, unknown: true }] });
    expect(inAll(r.costs)).toBe('not known');
    helper.ask = before;
    asked = [];
    expect(await runner.go()).toMatchObject({ state: 'failed', atLimit: true, problem: expect.stringContaining('is not known') });
    expect(asked).toEqual([]);
    again();
    runner.allow(0.5);
    const done = await runner.go();
    expect(done.state).toBe('done');
    expect(inAll(done.costs)).toMatch(/^at least \$0\.1/);
  });
  it('asks for none when nothing is left', async () => {
    start();
    await make({ limitUsd: 0.13 }).go();
    asked = [];
    expect(await runner.go()).toMatchObject({ state: 'failed', atLimit: true, problem: 'Your limit of $0.13 is used up.' });
    expect(asked).toEqual([]);
  });
  it('says "not known" and never $0.00 for a computer without a price', () => {
    const r = make().now;
    expect(spentSoFar(r)).toBe('$0.00');
    expect(spentSoFar({ ...r, computerOn: true, spentUsd: null })).toBe('not known');
    expect(spentSoFar({ ...r, computerOn: true, spentUsd: null, costs: [{ what: 'RunPod', seconds: 9, usd: 0.1 }] })).toBe('at least $0.10');
    expect(inAll([{ what: 'ChatGPT', seconds: 9, usd: null }])).toBe('$0.00');
    expect(inAll([{ what: 'RunPod', seconds: 9, usd: null, stillOn: true }])).toBe('not known');
  });
  it('names a new amount to a computer once, so that nothing else moves its limit later', async () => {
    start();
    const more: unknown[] = [], before = helper.ask;
    helper.ask = async (a, d) => { if (a === 'limit' || (a === 'on' && d['limitUsd'])) more.push(d['more']); return before(a, d); };
    looks = async (work) => { await work.pause(20); };
    await make({ describe: true }).go();
    expect(more).toEqual([true, false]);
  });
});

describe('which computer it is', () => {
  it('sees another one also when both have cost the same, names the first, and counts what that had cost', async () => {
    start();
    const { startedAt } = box!, r = make();
    // The second one was started just as long before it is seen as the first one was.
    onAsk = (a) => { if (a === 'status' && count('status') === 2) { box!.startedAt = startedAt + 10_000; box!.readyAt = now; } };
    const was = answers['status']!;
    answers['status'] = (d) => { const v = was(d) as { computer: object }; return { ...v, computer: { ...v.computer, id: String(box!.startedAt), spentUsd: 0.05 } }; };
    const done = await r.go().finally(() => { answers['status'] = was; });
    expect(done.earlier).toBe(new Date(startedAt).toISOString());
    const [, second] = done.costs.filter((c) => c.what === 'RunPod');
    expect(second).toBeTruthy();
    expect(done.costs.filter((c) => c.what === 'RunPod')).toMatchObject([{ stillOn: true, of: done.earlier }, { of: new Date(startedAt + 10_000).toISOString() }]);
    // Seen to be gone, only the first one is.
    await r.sawGone();
    expect(r.now).toMatchObject({ earlier: null, costs: [{ atMost: true }, {}, {}] });
    expect(r.now.costs[0]!.usd).toBeCloseTo(((now - startedAt) / 3_600_000) * 0.6);
  });
  it('has only its own removed', async () => {
    start();
    const which: unknown[] = [], before = helper.ask;
    helper.ask = async (a, d) => { if (a === 'remove') which.push(d['startedAt']); return before(a, d); };
    const at = facts().startedAt;
    await make().go();
    expect(which).toEqual([at]);
  });
  it('does not wait three quarters of an hour for one that has answered and removed itself', async () => {
    start();
    now += 60_000;
    looks = async (work) => { await work.pause(15); box!.silent = true; };
    const began = now;
    onAsk = () => { if (runner.now.needs === 'earlier') runner.stop(); };
    await make({ describe: true }).go();
    expect(runner.now.earlier).toBe(facts().startedAt);
    expect(now - began).toBeLessThan(10 * 60_000);
  });
});

describe('a model that is there already', () => {
  it('is only brought to one form, and costs nothing', async () => {
    const r = make({ service: 'own-file', pictures: [], fileName: 'mine.glb', wishes: [] });
    files.set(`r/${MODEL}`, Uint8Array.of(5));
    const done = await r.go();
    expect(states(done)).toBe('form done');
    expect(paid(done)).toBe(0);
    expect(asked).toEqual([]);
    expect(opened[0]!.data).toEqual([5]);
  });
  it('waits while something else is on the screen, and is still there after it could not be opened', async () => {
    mayOpen = false;
    const r = make({ service: 'own-file', pictures: [], fileName: 'mine.glb', wishes: [] });
    files.set(`r/${MODEL}`, Uint8Array.of(5));
    expect((await r.go()).state).toBe('ready');
    mayOpen = true;
    openFault = new Error('broken');
    const said = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await r.go()).toMatchObject({ state: 'failed', problem: 'The model could not be opened. It is still here.' });
    said.mockRestore();
    openFault = null;
    expect((await r.go()).state).toBe('done');
  });
});

describe('after the model is open', () => {
  const own = (): Runner => { files.set(`r/${MODEL}`, Uint8Array.of(5)); const r = make({ service: 'own-file', pictures: [], fileName: 'mine.glb', wishes: [], split: true }); files.set(`r/${MODEL}`, Uint8Array.of(5)); return r; };
  it('proposes the parts at once, although the page has closed for the model', async () => {
    const r = own(), was = kit.open;
    kit.open = async (...a) => { mayOpen = false; return was(...a); };
    const done = await r.go().finally(() => { kit.open = was; });
    expect(states(done)).toBe('form done, split done');
    expect(done).toMatchObject({ state: 'done', parts: 5 });
  });
  it('knows its place in the list from the moment it has one, so that it is not opened as a second one', async () => {
    openFault = stopLater;
    const r = own();
    expect(await r.go()).toMatchObject({ state: 'failed', modelId: 'm1' });
    openFault = null;
    await r.go();
    expect(opened.at(-1)!.run.modelId).toBe('m1');
  });
  it('keeps the model when the parts cannot be proposed, and goes on with only that, or without', async () => {
    splitFault = new Fault('The model is not closed yet.');
    const r = own(), failed = await r.go();
    expect(failed).toMatchObject({ state: 'failed', modelId: 'm1', parts: null, problem: 'The model is not closed yet.' });
    // Taken up later it waits until the screen is free, and the model is not opened a second time.
    splitFault = null;
    mayOpen = false;
    expect((await r.go()).state).toBe('ready');
    mayOpen = true;
    expect(await r.go()).toMatchObject({ state: 'done', parts: 5 });
    expect([opened.length, splits]).toEqual([1, 1]);
    splitFault = new Fault('no');
    const other = own();
    await other.go();
    expect(states(await other.skip('split'))).toBe('form done, split skipped');
  });
  it('rents no second computer when only the look at the model failed', async () => {
    start();
    lookFault = new Fault('The ChatGPT allowance is used up for now.');
    const failed = await make({ changePictures: true, split: true }).go(), spent = paid(failed);
    expect(failed).toMatchObject({ state: 'failed', modelId: 'm1', seen: [null, null], parts: 5, computerOn: false });
    lookFault = null;
    const again = await runner.go();
    expect(again).toMatchObject({ state: 'done', seen: [true, false] });
    expect(paid(again)).toBe(spent);
    expect([count('start'), count('remove'), opened.length]).toEqual([1, 1, 1]);
  });
});

it('every way to make a model says what it needs, costs and does with the pictures', () => {
  for (const s of SERVICES) {
    expect(s.steps).toEqual(expect.arrayContaining(['form', 'split']));
    // What rents a computer also ends it, and names a price and a licence.
    if (s.computer) expect([!!s.end, !!s.make, !!s.cost, !!s.terms, s.sendsTo.length > 0, s.steps.includes('end')]).toEqual(Array(6).fill(true));
  }
});

describe('one that is gone counts with the most it can have cost', () => {
  const minutes = (n: number): number => (n / 60) * 0.6;
  /** What each computer was told that it may cost. */
  const told = (): number[] => { const all: number[] = [], before = helper.ask; helper.ask = async (a, d) => { if (a === 'limit') all.push(Number(d['limitUsd'])); return before(a, d); }; return all; };
  it('also one that never answered: removed by hand and forgotten with the tool, it leaves only the rest for another one', async () => {
    const limits = told(), began = now;
    start();
    box!.silent = true;
    let needs: unknown = null;
    onAsk = (a) => {
      if (a !== 'status') return;
      if (box?.silent && now - began >= 40 * 60_000) box = null;
      else if (!box && now - began > 41 * 60_000) { needs = runner.now.needs; start(); box!.readyAt = now; }
    };
    const r = await make().go();
    expect(needs).toBe('computer');
    expect(limits).toHaveLength(1);
    expect(limits[0]).toBeCloseTo(0.5 - minutes(40), 2);
    expect(r.costs[0]).toMatchObject({ what: 'RunPod', atMost: true });
    expect(r.costs[0]!.usd).toBeCloseTo(minutes(40), 2);
    expect(paid(r)).toBeLessThanOrEqual(0.5);
  });
  it('asks for no other one when that leaves too little, also while it goes on', async () => {
    const began = now;
    start();
    box!.silent = true;
    onAsk = (a) => { if (a === 'status' && box && now - began >= 44 * 60_000) box = null; };
    expect(await make({ limitUsd: 0.48 }).go()).toMatchObject({ state: 'failed', atLimit: true, needs: null, problem: 'Your limit of $0.48 is used up.' });
  });
  it('one that fell silent and ran on to its limit leaves nothing for another one', async () => {
    start();
    onAsk = (a) => { if (a === 'check' && count('check') === 2) box!.silent = true; };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'failed', computerOn: true });
    now = Date.parse(r.since!) + (50 * 60_000);
    await runner.sawGone();
    expect(paid(runner.now)).toBeCloseTo(0.5);
    asked = [];
    expect(await runner.go()).toMatchObject({ state: 'failed', atLimit: true, problem: 'Your limit of $0.50 is used up.' });
    expect(asked).toEqual([]);
  });
  it('never beyond the time when RunPod stops it, however late somebody looks', async () => {
    start();
    box!.stopAt = new Date(now + 50 * 60_000).toISOString();
    onAsk = (a) => { if (a === 'check' && count('check') === 2) box!.silent = true; };
    await make().go();
    now += 5 * 24 * 3_600_000;
    await runner.sawGone();
    expect(runner.now.costs[0]).toMatchObject({ seconds: 3000, atMost: true });
    expect(paid(runner.now)).toBeCloseTo(0.5);
  });
  it('one that could not be removed counts on until it is seen to be gone', async () => {
    start();
    box!.staysOn = true;
    onAsk = (a) => { if (a === 'check' && count('check') === 2) runner.stop(); };
    const r = await make().go(), had = paid(r);
    expect(r.costs).toMatchObject([{ stillOn: true }]);
    box!.silent = true;
    now += 20 * 60_000;
    await runner.sawGone();
    expect(runner.now.costs).toMatchObject([{ atMost: true }]);
    expect(paid(runner.now)).toBeCloseTo(had + minutes(20), 2);
  });
  /** What somebody has seen to be gone is told with every answer until the run has it on its receipt. */
  const leaves = (): { over: object[]; left(ran: boolean, minutes?: number): void } => {
    const before = helper.ask, w = { over: [] as object[], left: (ran: boolean, minutes = (now - box!.startedAt) / 60_000) => { w.over = [{ ...facts(), id: 'charm-3d-abc123', goneAt: new Date(box!.startedAt + minutes * 60_000).toISOString(), ran }]; box = null; } };
    helper.ask = async (a, d) => {
      // Told only once it is stored.
      if (a === 'counted') { asked.push(a); expect(kept!.computerOn).toBe(false); w.over = []; return {}; }
      const said = await before(a, d);
      return ['on', 'status', 'remove'].includes(a) && w.over.length ? { ...(said as object), over: w.over } : said;
    };
    return w;
  };
  it('one that was created, ran and was never connected: forgotten, it leaves only the rest for another one', async () => {
    const limits = told(), w = leaves(), began = now;
    start();
    Object.assign(box!, { silent: true, connected: false });
    onAsk = (a) => {
      if (a !== 'status') return;
      if (box?.silent && now - began >= 40 * 60_000) w.left(true);
      else if (!box && now - began > 41 * 60_000) { start(); box!.readyAt = now; }
    };
    const r = await make().go();
    expect(limits).toHaveLength(1);
    expect(limits[0]).toBeCloseTo(0.5 - minutes(40), 2);
    expect(count('counted')).toBe(1);
    expect(r.costs[0]).toMatchObject({ of: new Date(began).toISOString(), atMost: true });
    expect(paid(r)).toBeLessThanOrEqual(0.5);
  });
  it('one that this run never heard of, because its page was closed all the while', async () => {
    const w = leaves(), began = now;
    make();
    start();
    now += 3 * 24 * 3_600_000;
    w.left(true, 44);
    onAsk = (a) => { if (a === 'status' && count('status') === 3) runner.stop(); };
    const r = await runner.go();
    // Until it was gone, not until somebody looked.
    expect(r.costs).toMatchObject([{ of: new Date(began).toISOString(), seconds: 44 * 60, atMost: true }]);
    expect([count('counted'), left(r)]).toEqual([1, expect.closeTo(0.06, 5)]);
  });
  it('asks for no other one when one that it never heard of has left too little', async () => {
    const w = leaves();
    make({ limitUsd: 0.44 });
    start();
    w.left(true, 44);
    onAsk = (a) => { if (a === 'status' && count('status') === 20) runner.stop(); };
    expect(await runner.go()).toMatchObject({ state: 'failed', atLimit: true, needs: null, problem: 'Your limit of $0.44 is used up.' });
  });
  it('nothing only when somebody says that it never was created; without a word of it at its most', async () => {
    for (const word of [true, false]) {
      asked = [];
      const w = leaves();
      start();
      Object.assign(box!, { silent: true, connected: false });
      onAsk = (a) => { if (a === 'status' && count('status') === 5) { if (word) w.left(false); else box = null; } if (a === 'status' && count('status') === 8) runner.stop(); };
      const r = await make().go();
      expect(r).toMatchObject({ state: 'stopped', computerOn: false, costs: word ? [] : [{ atMost: true, seconds: 40 }] });
    }
  });
  it('a word of it takes the place of what was guessed, and never of what is known', async () => {
    const w = leaves();
    start();
    const of = facts().startedAt, line = { what: 'RunPod', of, seconds: 3000, usd: 0.5 }, go = async (cost: object): Promise<unknown> => {
      box = null; start(); box!.startedAt = Date.parse(of); w.left(true, 20);
      runner = new Runner({ ...newRun('r', { ...ask, limitUsd: 1 }, serviceOf('own-computer')!, now), costs: [cost as Run['costs'][0]] }, kit);
      asked = [];
      onAsk = (a) => { if (a === 'status' && count('status') === 3) runner.stop(); };
      return (await runner.go()).costs;
    };
    for (const guess of [{ atMost: true }, { stillOn: true }]) expect(await go({ ...line, ...guess })).toMatchObject([{ of, seconds: 1200, atMost: true }]);
    expect(await go(line)).toEqual([line]);
  });
  it('the person can say that it never started, and then it counts as nothing', async () => {
    start();
    Object.assign(box!, { silent: true, connected: false });
    onAsk = (a) => { if (a === 'status' && count('status') === 5) runner.stop(); };
    expect(await make().go()).toMatchObject({ costs: [{ stillOn: true }], computerOn: true });
    await runner.sawGone(false);
    expect(runner.now).toMatchObject({ costs: [], computerOn: false, mustEnd: false });
  });
  it('a line of before that says only "at least" asks for a new amount', () => {
    const r = { ...make().now, costs: [{ what: 'RunPod', seconds: 900, usd: 0.15, atLeast: true }] };
    expect(usedUp(r)).toMatch(/is not known/);
    expect(inAll(r.costs)).toBe('at least $0.15');
    expect(usedUp({ ...r, costs: [{ ...r.costs[0]!, passed: true }] })).toBeNull();
  });
});

describe('only the run that rented a computer uses and removes it', () => {
  it('waits while one is on for another run, tells it no limit and does not remove it, and goes on when that is gone', async () => {
    start('the run of the phone');
    const needs = new Set<unknown>();
    onAsk = (a) => {
      if (a !== 'status') return;
      needs.add(runner.now.needs);
      if (count('status') === 6) { expect(box).toMatchObject({ until: null, run: 'the run of the phone' }); expect(runner.now).toMatchObject({ computerOn: false, costs: [] }); box = null; }
      if (count('status') === 9) start();
    };
    expect(await make().go()).toMatchObject({ state: 'done', earlier: null });
    expect([...needs]).toEqual([null, 'other', 'computer']);
  });
  it('leaves it on when it is stopped, also one without a number', async () => {
    for (const whose of ['the run of the phone', null]) {
      asked = [];
      start(whose);
      onAsk = (a) => { if (a === 'status' && count('status') === 3) runner.stop(); };
      expect(await make().go()).toMatchObject({ state: 'stopped', computerOn: false, costs: [] });
      expect(box).not.toBeNull();
    }
  });
  it('waits when the record cannot be read, and asks for no other one', async () => {
    const before = helper.ask;
    helper.ask = async (a, d) => (a === 'status' ? (asked.push(a), { computer: null, unsure: true }) : before(a, d));
    const r = await make().go();
    expect(count('status')).toBeGreaterThan(10);
    expect(r).toMatchObject({ state: 'failed', needs: null, problem: expect.stringContaining('cannot be read') });
  });
});

it('one that has to go still has to after the run was refused for its amount', async () => {
  const run: Run = { ...make({ limitUsd: 0.17 }).now, state: 'stopped', mustEnd: true, costs: [{ what: 'RunPod', seconds: 1, usd: null, unknown: true }] };
  runner = new Runner(run, kit);
  expect(await runner.go()).toMatchObject({ state: 'failed', atLimit: true, mustEnd: true });
  // Once it really goes on it uses that one, or ends it itself.
  runner.allow(0.5);
  onAsk = (a) => { if (a === 'status') { expect(runner.now.mustEnd).toBe(false); runner.stop(); } };
  await runner.go();
  expect(count('status')).toBe(1);
});

describe('what was paid for is neither lost nor left off the receipt', () => {
  /** A model that is finished 100 seconds before the money is used up: 3000 seconds in all, and the computer goes 90 seconds before that. */
  const late = (): void => { start(); box!.readyAt = now + 2_600_000; };
  /** The worker removes itself at its limit, and holds a finished model a moment longer (workers/image-to-3d/server.py). */
  const worker = (): void => { if (box?.doneAt && now - box.startedAt > (now >= box.doneAt ? 2955 : 2910) * 1000) box = null; };
  it.each(['model', 'check'])('a finished model is fetched when the line comes back in time, also after "%s" had no answer', async (which) => {
    late();
    let back = 0;
    onAsk = (a) => {
      worker();
      if (box?.doneAt && now >= box.doneAt && (a === which || (which === 'check' && a === 'model'))) { back ||= now + 25_000; if (now < back) throw new Unanswered('no answer'); }
    };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'done', modelId: 'm1', computerOn: false });
    expect(paid(r)).toBeLessThanOrEqual(0.5);
    expect(paid(r)).toBeGreaterThan(0.485);
  });
  it('one that cannot be fetched at all still ends below the limit', async () => {
    late();
    const removed: number[] = [];
    onAsk = (a) => { if (a === 'model') throw new Unanswered('no answer'); if (a === 'remove') removed.push((now - box!.startedAt) / 1000); };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'failed', atLimit: true, computerOn: false });
    expect(removed[0]).toBeLessThan(2970);
    expect(paid(r)).toBeLessThanOrEqual(0.5);
  });
  it('one that still works at the limit is ended as before', async () => {
    late();
    box!.readyAt = now + 2_800_000;
    const removed: number[] = [];
    onAsk = (a) => { if (a === 'remove') removed.push((now - box!.startedAt) / 1000); };
    expect(await make().go()).toMatchObject({ state: 'failed', atLimit: true });
    expect(removed[0]).toBeLessThan(2920);
  });
  it('the receipt has the money when nobody answered the removal, and the true sum once somebody does', async () => {
    start();
    onAsk = (a) => { if (a === 'remove') throw new Unanswered('no answer'); };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'done', computerOn: true, mustEnd: true });
    const line = r.costs.filter((c) => c.what === 'RunPod');
    expect(line).toMatchObject([{ stillOn: true, of: r.since }]);
    // Until it was last heard of, which is all that is known.
    expect(line[0]!.usd).toBeCloseTo(r.spentUsd!);
    expect(r.spentUsd).toBeGreaterThan(0.14);
    expect(inAll(r.costs)).toBe('at least $0.15');
    // It counts once, also in what is left.
    expect(left(r)).toBeCloseTo(0.5);
    expect(spentSoFar(r)).toBe('$0.15');
    onAsk = () => undefined;
    await runner.endComputer();
    expect(runner.now.costs.filter((c) => c.what === 'RunPod')).toEqual([expect.not.objectContaining({ stillOn: true })]);
    expect(runner.now).toMatchObject({ computerOn: false, mustEnd: false });
  });
  it('the sum is never nothing while a computer may be on', async () => {
    start();
    onAsk = (a) => { if (count('check') >= 3 && a !== 'forget') throw new Unanswered('no answer'); };
    const r = await make().go();
    expect(r).toMatchObject({ state: 'failed', computerOn: true, costs: [] });
    expect(totalOf(r)).toBe(`at least ${dollars(r.spentUsd!)}`);
    expect(totalOf({ ...r, computerOn: false, mustEnd: true })).toBe('not known');
    expect(totalOf({ ...r, computerOn: false })).toBe('$0.00');
  });
  it('a page that is closed while the model is stored finds it again', async () => {
    start();
    let half: Run | null = null;
    const drop = kit.files.drop;
    kit.files.drop = async (r, w) => { if (w === MODEL) half ??= structuredClone(kept); return drop(r, w); };
    await make().go().finally(() => { kit.files.drop = drop; });
    // When its file goes it is noted already that the model is in the list.
    expect(half!.steps.find((s) => s.id === 'form')!.state).toBe('done');
    expect(await new Runner(reopened(half!), kit).go()).toMatchObject({ state: 'done', modelId: 'm1' });
  });
  it('a run of before without its file is opened from the list, and only without both it is lost', async () => {
    start();
    openFault = stopLater;
    const r = await make().go();
    expect(r).toMatchObject({ state: 'failed', modelId: 'm1' });
    files.delete(`r/${MODEL}`);
    openFault = null;
    expect(await runner.go()).toMatchObject({ state: 'done', modelId: 'm1' });
    const lost = new Runner({ ...r, modelId: null }, kit);
    expect((await lost.go()).problem).toContain('no longer on this computer');
  });
  it('a run stays in the store as long as something hangs on it', () => {
    const r = make().now, done = { ...r, state: 'done' as const, steps: r.steps.map((s) => ({ ...s, state: 'done' as const })) };
    expect([r, { ...done, modelId: 'm1' }, { ...done, ask: { ...ask, fileName: 'mine.glb' } }, null, 'x', { version: 2 }].map(mustStay)).toEqual([false, false, false, false, false, false]);
    const still: Partial<Run>[] = [{ computerOn: true }, { mustEnd: true }, { earlier: 'then' }, { state: 'running' }, { state: 'ready' }, { held: { job: 'j' } }, { costs: [{ what: 'RunPod', seconds: 1, usd: 0.1, stillOn: true }] }];
    for (const s of still) expect(mustStay({ ...r, ...s }), JSON.stringify(s)).toBe(true);
    // The model is here and in no list yet.
    expect(mustStay(done)).toBe(true);
  });
});

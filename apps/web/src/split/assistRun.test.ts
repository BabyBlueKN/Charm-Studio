/** The run of AI assist with a made-up model and assistant: what stays in the plan when it is stopped, or changed by hand, in the middle of it. */
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import type { PlanItem, PlanState } from './model';

const fake = vi.hoisted(() => ({ strays: [] as object[], answer: null as object[] | null, measured: () => undefined as void, broken: false }));
vi.mock('../ai/pairing', () => ({
  connect: vi.fn(), useHelper: { getState: () => ({ available: true, chat: true, paired: true, checking: false, agents: ['Codex'], agent: 'Codex' }) },
  post: (_: string, d: { action: string }) => Promise.resolve({ ok: true, json: () => Promise.resolve(d.action === 'start' ? { job: 'one' } : fake.answer ? { state: 'done', steps: fake.answer, left: [], used: null } : { state: 'running' }) }),
}));
vi.mock('./quick', () => ({ quickShown: () => null }));
vi.mock('./model', async () => {
  const { create } = await import('zustand');
  const useModel = create<{ plan: PlanState | null; problem: null; busy: null; pegs: object }>(() => ({ plan: null, problem: null, busy: null, pegs: { all: 'auto' } }));
  const put = (items: PlanItem[]): void => useModel.setState((s) => ({ plan: { ...s.plan!, items, back: [...(s.plan!.back ?? []), s.plan!.items] } }));
  const worker = {
    planLook: () => { fake.measured(); if (fake.broken) throw new Error('made up'); return { parts: useModel.getState().plan!.items.map(() => null), strays: fake.strays }; },
    planHard: () => [], assistSeams: () => [], assistBody: () => null, assistSeen: (_p: string, _o: string[], rays: object[]) => rays.map(() => null),
  };
  return {
    useModel, askModel: async (job: (a: object) => unknown) => Promise.resolve(worker).then(job), quiet: () => Promise.resolve(), shownObjects: () => [], planJoin: () => 'peg', flatCut: () => false, tickPlan: put, stopStep: () => undefined, stopSplitting: () => undefined,
    setPlanItem: (k: number, change: Partial<PlanItem>) => put(useModel.getState().plan!.items.map((i, n) => (n === k ? { ...i, ...change } : i))),
    fixPlan: () => { put([...useModel.getState().plan!.items]); return Promise.resolve(null); },
    viewOfModel: { view: { look: () => '', around: () => [0, 0, 1, 1], pointIn: () => null, pointsIn: () => [], placeIn: () => null, setSingleColours: () => undefined } },
  };
});
const { assistPlan, canTakeBack, stopAssist, useAssist } = await import('./assist'), { useModel } = await import('./model');

vi.stubGlobal('Image', class { onload = (): void => undefined; set src(_: string) { queueMicrotask(() => this.onload()); } });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => undefined, set: () => true }), toDataURL: () => 'data:image/jpeg;base64,' }) });
afterAll(() => { vi.unstubAllGlobals(); });

const item = (id: string): PlanItem => ({ id, name: id, kind: 'colour', chosen: true, on: true, connector: 'auto', why: 'support', object: `o${id}`, rgb: [200, 20, 20], suggested: 'peg', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0 }) as PlanItem;
const base = [item('eye'), item('hair')], plan = (): PlanState => useModel.getState().plan!, on = (): boolean[] => plan().items.map((i) => i.on);
const leaveOut = { step: 'leave_out', part: 1, why: 'Made up.' }, rename = { step: 'rename', part: 2, name: 'Wig', why: 'Made up.' };
/** Does something at the first measuring once the assistant's step, or the app's own, is in the plan. */
const whileMeasured = (job: () => void): void => { fake.measured = () => { if (plan().items !== base && /Trying|patches/.test(useAssist.getState().running?.doing ?? '')) { fake.measured = () => undefined; job(); } }; };
beforeEach(() => {
  Object.assign(fake, { strays: [], answer: null, broken: false, measured: () => undefined });
  useAssist.setState({ running: null, report: null, why: null });
  useModel.setState({ plan: { part: '0', items: base, edit: null } as unknown as PlanState });
});

it('stopped while a worse step is measured, that step is taken back and told, and the ones before it stay', async () => {
  fake.answer = [rename, leaveOut];
  whileMeasured(stopAssist);
  await assistPlan();
  const r = useAssist.getState().report!;
  expect(r.cut).toBe('You stopped it.');
  expect(on()).toEqual([true, true]);
  expect(plan().items[1]!.name).toBe('Wig');
  expect(r.changes.map((c) => c.did.step)).toEqual(['rename']);
  expect(r.takenBack.join()).toContain('“eye” is not cut off. Taken back');
  expect(canTakeBack(r, plan())).toBe(true);
});
it('the same for the patches the app moves itself', async () => {
  const stray = { at: [0, 0, 0], way: [0, 0, 1], radiusMm: 1, from: 0, to: 1, loose: false, mm2: 3, triangle: 0 };
  fake.strays = [stray];
  // No better with it, so it does not stay.
  whileMeasured(stopAssist);
  await assistPlan();
  expect(plan().items).toBe(base);
  expect(useAssist.getState().report).toMatchObject({ cut: 'You stopped it.', changes: [] });
});
it('a step that could not be measured does not stay', async () => {
  const warn = vi.spyOn(console, 'warn').mockReturnValue();
  fake.answer = [leaveOut];
  whileMeasured(() => { fake.broken = true; });
  await assistPlan();
  expect(on()).toEqual([true, true]);
  expect(useAssist.getState().report).toMatchObject({ changes: [], cut: 'Something went wrong, so it stopped.' });
  warn.mockRestore();
});
it('changed by hand meanwhile, that change stays and the lines are only to read', async () => {
  fake.answer = [rename, leaveOut];
  const mine = [{ ...base[0]!, name: 'By hand' }, base[1]!];
  whileMeasured(() => useModel.setState({ plan: { ...plan(), items: mine } }));
  await assistPlan();
  const r = useAssist.getState().report!;
  expect(plan().items).toBe(mine);
  expect(r.changes).toHaveLength(1);
  expect(canTakeBack(r, plan())).toBe(false);
  // Also while it waits for the answer.
  useModel.setState({ plan: { ...plan(), items: base } });
  fake.answer = null;
  const run = assistPlan();
  await vi.waitFor(() => expect(useAssist.getState().running?.doing).toContain('is looking'));
  useModel.setState({ plan: { ...plan(), items: mine } });
  await run;
  expect(useAssist.getState().report!.cut).toContain('changed meanwhile');
  expect(canTakeBack(useAssist.getState().report!, plan())).toBe(false);
});

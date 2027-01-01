/** AI assist on the cut parts with a made-up model and assistant: what the person does themself is never undone or thrown away by it. */
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import type { PlanItem, PlanState } from './model';

interface Shown { parts: object[]; /** Another kind of step, which leaves the parts as they are. */ locks?: object }
interface State { now: Shown; past: Shown[]; future: Shown[]; locks: object; cut: { plan: PlanState; steps: object[]; draft?: PlanState } | null; plan: PlanState | null; problem: string | null; busy: null; pegs: object; names: object; links: object[]; byPart: boolean }
const fake = vi.hoisted(() => ({ answers: [] as object[][], faults: [] as object[], checking: () => undefined as void, refuse: null as string | null, asked: 0 }));
vi.mock('../ai/pairing', () => ({
  connect: vi.fn(), useHelper: { getState: () => ({ available: true, chat: true, paired: true, checking: false, agents: ['Codex'], agent: 'Codex' }) },
  post: (_: string, d: { action: string }) => { if (d.action === 'start') fake.asked++; return Promise.resolve({ ok: true, json: () => Promise.resolve(d.action === 'start' ? { job: 'one' } : { state: 'done', steps: fake.answers[fake.asked - 1] ?? [], left: [], used: null }) }); },
}));
vi.mock('./quick', () => ({ quickShown: () => null }));
vi.mock('./beforePrint', () => ({ faultWords: (f: { kind: string }) => ({ tag: 'A', title: f.kind, what: 'made up' }) }));
vi.mock('./model', async () => {
  const { create } = await import('zustand');
  const useModel = create<State>(() => ({}) as State), get = useModel.getState, set = useModel.setState;
  const put = (items: PlanItem[]): void => set((s) => ({ plan: { ...s.plan!, items } }));
  const worker = { planLook: () => ({ parts: get().plan!.items.map(() => null), strays: [] }), planHard: () => [], assistSeams: () => [], assistBody: () => null, assistSeen: (_p: string, _o: string[], rays: object[]) => rays.map(() => null) };
  const same = (a: PlanItem[], b: PlanItem[]): boolean => JSON.stringify(a) === JSON.stringify(b);
  // As in the app: the steps of Undo wait while the plan is open.
  let kept: Shown[] = [];
  return {
    useModel, askModel: async (job: (a: object) => unknown) => Promise.resolve(worker).then(job), quiet: () => Promise.resolve(), shownObjects: () => [], planJoin: () => 'peg', flatCut: () => false, tickPlan: put, stopStep: () => undefined, stopSplitting: () => undefined,
    setPlanItem: (k: number, change: Partial<PlanItem>) => put(get().plan!.items.map((i, n) => (n === k ? { ...i, ...change } : i))),
    fixPlan: () => Promise.resolve(null), viewOfModel: { view: { look: () => '', around: () => [0, 0, 1, 1], pointIn: () => null, pointsIn: () => [], placeIn: () => null, setSingleColours: () => undefined } },
    cutPlanOf: (s: State) => (s.plan ? null : s.cut), partNamed: () => 'Part', partsOf: () => [], showFault: () => undefined, toRecut: () => Promise.resolve(null),
    tryParts: () => { fake.checking(); return Promise.resolve(); }, triedNow: () => ({ faults: fake.faults }),
    reopenPlan: () => { const { cut, past } = get(); kept = past; set({ past: [], plan: { ...(cut!.draft ?? cut!.plan), cut: true } as PlanState }); return true; },
    dropPlan: () => set((s) => { const { draft: _, ...cut } = s.cut!; return { plan: null, past: kept, cut }; }),
    recutPlan: () => {
      const { plan, cut, now, locks } = get(), { items } = plan!;
      set({ plan: null, past: kept });
      if (fake.refuse) set({ problem: fake.refuse, cut: { ...cut!, draft: plan! } });
      else if (!same(items, cut!.plan.items)) set({ now: { parts: [{ key: items.map((i) => `${i.name}${i.on}`).join(), min: [0, 0, 0], max: [1, 1, 1] }] }, past: [...kept, { ...now, was: cut } as Shown], future: [], locks, cut: { plan: { ...cut!.plan, items }, steps: [] } });
      return Promise.resolve();
    },
    stepOver: (from: 'past' | 'future') => {
      const s = get(), to = s[from].at(-1)! as Shown & { was?: State['cut'] }, other = from === 'past' ? 'future' : 'past';
      set({ [from]: s[from].slice(0, -1), [other]: [...s[other], { ...s.now, ...(to.locks ? { locks: s.locks } : { was: s.cut }) }], ...(to.locks ? { locks: to.locks } : { now: { parts: to.parts }, cut: to.was! }) });
      return Promise.resolve();
    },
  };
});
const { useAssist } = await import('./assist'), { assistCut, cutReportNow, undoCutAssist, useAssistCut } = await import('./assistCut'), model = (await import('./model')).useModel as unknown as { getState: () => State; setState: (s: Partial<State>) => void };

vi.stubGlobal('Image', class { onload = (): void => undefined; set src(_: string) { queueMicrotask(() => this.onload()); } });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => undefined, set: () => true }), toDataURL: () => 'data:image/jpeg;base64,' }) });
afterAll(() => { vi.unstubAllGlobals(); });

const item = (id: string): PlanItem => ({ id, name: id, kind: 'colour', chosen: true, on: true, connector: 'auto', why: 'support', object: `o${id}`, rgb: [200, 20, 20], suggested: 'peg', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0 }) as unknown as PlanItem;
const base = [item('eye'), item('hair')], first = [{ key: 'first', min: [0, 0, 0], max: [1, 1, 1] }], s = model.getState, ons = (): boolean[] => s().cut!.plan.items.map((i) => i.on), report = () => cutReportNow(useAssistCut.getState().report, s().now.parts as never);
const rename = { step: 'rename', part: 2, name: 'Wig', why: 'Made up.' }, connector = { step: 'connector', part: 1, connector: 'none', why: 'Made up.' };
/** A lock is a step of Undo that leaves the parts as they are. */
const lock = (): void => model.setState({ locks: { mine: true }, past: [...s().past, { ...s().now, locks: s().locks }], future: [] });
beforeEach(() => {
  Object.assign(fake, { answers: [[rename, connector]], faults: [], checking: () => undefined, refuse: null, asked: 0 });
  useAssist.setState({ running: null, report: null, why: null });
  useAssistCut.setState({ report: null, why: null });
  model.setState({ now: { parts: first }, past: [], future: [], locks: {}, cut: { plan: { part: '0', items: base, edit: null } as unknown as PlanState, steps: [] }, plan: null, problem: null, busy: null, pegs: { all: 'auto' }, names: {}, links: [], byPart: false });
});

it('undoes all of it by one step when nothing was done since', async () => {
  await assistCut();
  expect(report()).toMatchObject({ changes: [{ did: { step: 'rename' } }, { did: { step: 'connector' } }] });
  expect(s().past).toHaveLength(1);
  await undoCutAssist();
  expect(s().now.parts).toEqual(first);
  expect(s().past).toHaveLength(0);
});
it('keeps a lock chosen since, when all of it is undone and when one change is', async () => {
  for (const one of [false, true]) {
    model.setState({ now: { parts: first }, past: [], future: [], locks: {}, cut: { plan: { part: '0', items: base, edit: null } as unknown as PlanState, steps: [] } });
    fake.asked = 0;
    await assistCut();
    lock();
    await undoCutAssist(one ? report()!.changes[1]!.id : undefined);
    expect(s().locks).toEqual({ mine: true });
    expect(s().cut!.plan.items.map((i) => [i.name, i.connector])).toEqual([['eye', 'auto'], [one ? 'Wig' : 'hair', 'auto']]);
    expect(report()!.changes).toHaveLength(one ? 1 : 0);
  }
});
it('keeps a lock chosen between two rounds', async () => {
  fake.answers = [[connector], [rename]];
  let checks = 0;
  fake.checking = () => { if (++checks === 2) lock(); };
  await assistCut();
  expect(report()!.changes).toHaveLength(2);
  await undoCutAssist();
  expect(s().locks).toEqual({ mine: true });
  expect(s().cut!.plan.items).toEqual(base);
});
it('does not begin while corrections wait, and leaves them', async () => {
  const draft = { ...s().cut!.plan, items: [base[0]!] };
  model.setState({ cut: { ...s().cut!, draft } });
  fake.answers = [];
  await assistCut();
  expect(s().cut!.draft).toBe(draft);
  expect(fake.asked).toBe(0);
  expect(useAssistCut.getState()).toMatchObject({ report: null, why: expect.stringContaining('corrections still wait') as string });
});
it('nor does Undo in its list', async () => {
  await assistCut();
  const draft = { ...s().cut!.plan, items: [base[0]!] }, { parts } = s().now;
  model.setState({ cut: { ...s().cut!, draft } });
  await undoCutAssist();
  expect(s().cut!.draft).toBe(draft);
  expect(s().now.parts).toBe(parts);
  expect(s().problem).toContain('corrections still wait');
});
it('takes a worse round back, also one that could not be checked', async () => {
  let checks = 0;
  fake.checking = () => { if (++checks === 2) fake.faults = [{ kind: 'overlap', part: 'x', on: 'x', look: [0, 0, 1], place: { positions: [] } }]; };
  fake.answers = [[connector]];
  await assistCut();
  expect(s().now.parts).toEqual(first);
  expect(report()).toMatchObject({ changes: [], faults: [0, 0] });
  expect(report()!.takenBack.join()).toContain('Taken back: A, overlap');
  const warn = vi.spyOn(console, 'warn').mockReturnValue();
  Object.assign(fake, { asked: 0, faults: [] });
  checks = 0;
  fake.checking = () => { if (++checks === 2) throw new Error('made up'); };
  await assistCut();
  expect(s().now.parts).toEqual(first);
  expect(report()).toMatchObject({ changes: [], cut: 'The parts could not be checked.' });
  warn.mockRestore();
});
it('a worse round with something done since stays and is told so, and can still be undone', async () => {
  let checks = 0;
  fake.checking = () => { if (++checks === 2) { lock(); fake.faults = [{ kind: 'overlap', part: 'x', on: 'x', look: [0, 0, 1], place: { positions: [] } }]; } };
  fake.answers = [[connector]];
  await assistCut();
  expect(s().locks).toEqual({ mine: true });
  expect(report()!.cut).toContain('were not taken back');
  expect(report()!.takenBack).toEqual([]);
  await undoCutAssist();
  expect(s().locks).toEqual({ mine: true });
  expect(s().cut!.plan.items).toEqual(base);
});
it('when one change cannot be undone, all stays as it was and the reason is said', async () => {
  await assistCut();
  const { parts } = s().now, { changes } = report()!;
  fake.refuse = '“eye” is locked.';
  await undoCutAssist(changes[1]!.id);
  expect(s().now.parts).toEqual(parts);
  expect(report()!.changes).toEqual(changes);
  expect(s().cut!.draft).toBeUndefined();
  expect(s().problem).toContain('could not be undone');
  expect(ons()).toEqual([true, true]);
});

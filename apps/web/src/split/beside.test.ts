/** What the Print page works out goes on beside everything else: no job that is started meanwhile may be left standing, or held up once the page is left. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: vi.fn() }));

import { holdAsked, makeProject, orderOf, partsToPrint, saveParts, setProps, tiltNow, undoModel, useModel, workerForTest, type ModelPart, type PrintJob } from './model';

const now = () => useModel.getState(), lay = { turn: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], move: [0, 0, 0], size: [10, 10, 10] };
const part = (key: string): ModelPart => ({ key, shape: {} as ModelPart['shape'], volumeMm3: 1000, min: [0, 0, 0], max: [10, 10, 10], way: [0, 0, 0], number: Number(key.slice(2)) });
const job = { most: 4, to: [1] } as unknown as PrintJob;
/** What the worker is asked, answered by the test: the ways up, and whether a part stands. */
let ways: () => void, stands: Record<string, () => void>, domes: Record<string, () => void>, saved: { key: string; held?: string }[], painted: { key: string; loose?: unknown }[], stand: Record<string, object>, stuck: boolean;

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.useFakeTimers();
  stands = {};
  stand = {};
  stuck = false;
  domes = {};
  const dome = (what: string) => (key: string) => new Promise((r) => { domes[`${key} ${what}`] = () => r({ dome: true, worth: true, words: '', down: [0, 0, -1], lay, shows: { levelMm2: 0, marksMm2: 0 }, usual: { levelMm2: 0, marksMm2: 0 } }); });
  workerForTest({
    ways: (keys: string[]) => new Promise((r) => { ways = () => r(keys.map(() => ({ now: { down: [0, 0, -1] }, best: { down: [0, 0, -1] }, stands: lay, turned: lay }))); }),
    steady: (key: string) => new Promise((r) => { stands[key] = () => r(stand[key] ?? { what: 'nothing', now: { verdict: 'stands', why: null, atMm: null }, props: 0, seen: 0, grams: 0, brimMm: 0 }); }),
    tilt: dome('tilt'),
    brace: dome('brace'),
    twins: async () => [],
    noHolding: async () => undefined,
    links: async () => [],
    painted: async (list: typeof painted) => { painted = list; return [...list.map((l) => ({ name: l.key, ...(l.loose && stuck ? { stuck } : {}) })), { name: 'Pegs' }]; },
    save: async (list: typeof saved) => { saved = list; return { name: 'parts.zip', bytes: new Uint8Array(1) }; },
  } as never);
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, splitting: null, problem: null, name: 'Pebble', health: { ready: true, issues: [] } as never, now: { parts: [part('0.1'), part('0.2')], cuts: [{ part: '0' }] as never }, past: [], future: [], rest: [], joined: null, ways: null, holds: null, holding: [], pegs: { ...now().pegs, on: false }, hollow: {}, lay: { on: true, stay: [], props: true } });
});
const later = (ms = 250) => vi.advanceTimersByTimeAsync(ms);
// Ways are looked for one after another: none is left waiting for the next test.
afterEach(async () => { useModel.setState({ phase: 'none' }); ways(); await later(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** The Print page is opened, and works out its plates; `left` once another page is. */
const open = () => { const page = { left: false }; return { page, plates: partsToPrint(job, () => page.left) }; };

it('says nothing any more of a job that has ended while the plates were worked out', async () => {
  const { plates } = open();
  await later();
  // Back in the 3D Splitter, one part is saved: it is known sooner whether that one stands than for all of them.
  const saved = saveParts('0.1');
  expect(now().busy).toBe('Making the files…');
  ways();
  await later();
  stands['0.1']!();
  await later(1000);
  await saved;
  stands['0.2']!();
  await later(1000);
  expect(await plates).not.toBeNull();
  expect(now().busy).toBeNull();
});

it('leaves a cut that is being made what it says, and nothing of it after that', async () => {
  const { plates } = open();
  await later();
  useModel.setState({ busy: 'Cutting…' });
  ways();
  await later(1000);
  expect(now().busy).toBe('Cutting…');
  useModel.setState({ busy: null, now: { parts: [part('0.1'), part('0.2.1'), part('0.2.2')], cuts: [{ part: '0' }, { part: '0.2' }] as never } });
  await later(1000);
  expect([await plates, now().busy]).toEqual([null, null]);
});

it('holds nothing up any more once the page is left', async () => {
  const { page, plates } = open();
  await later();
  ways();
  await later();
  expect(now().busy).toBe('Checking whether Part 1 stands while it prints…');
  page.left = true;
  await later();
  expect([await plates, now().busy]).toEqual([null, null]);
});

it('gives a shell the way that was found for it, also after Undo of a choice made while it was still looked for', async () => {
  // As after "Split it for me": the shell gets the better of its two ways, which takes a while to find.
  useModel.setState({ lay: { on: true, stay: [], tilt: { '0.1': 'best' } } });
  await later(1000);
  ways();
  await later(1000);
  setProps(true);
  domes['0.1 tilt']!();
  await later(1000);
  domes['0.1 brace']!();
  await later(1000);
  const found = tiltNow(now(), '0.1')!.kind;
  undoModel();
  expect(now().lay.props).toBeUndefined();
  void saveParts('0.1');
  await later(1000);
  expect(saved.map((p) => p.held)).toEqual([found]);
});

it('support of ours only touches where it holds a face that shows, and has its necks where all is hidden', async () => {
  const support = { positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) }, held = (seen: number) => ({ what: 'props', now: { verdict: 'falls', why: null, atMm: 5 }, down: [0, 0, -1], lay, support, props: 2, seen, grams: 1, brimMm: 0 });
  stand = { '0.1': held(1), '0.2': held(0) };
  const loose = async (more: Partial<PrintJob>): Promise<string[]> => {
    const plates = partsToPrint({ ...job, ...more });
    // Asked once: after that it is known how both are held.
    await later();
    ways();
    for (const key of ['0.1', '0.2']) { await later(1000); stands[key]?.(); }
    await later(1000);
    await plates;
    return painted.flatMap((p) => (p.loose ? [p.key] : []));
  };
  expect(await loose({ touchSeen: true })).toEqual(['0.1']);
  expect(await loose({})).toEqual([]);
  expect(await loose({ touch: true })).toEqual(['0.1', '0.2']);
  // Also when they are printed one after another.
  expect(await loose({ touchSeen: true, noPiece: true })).toEqual(['0.1']);
});

it('never joins support that should only touch without asking: it names the part, and saves once that is chosen', async () => {
  stuck = true;
  stand = { '0.1': { what: 'props', now: { verdict: 'falls', why: null, atMm: 5 }, down: [0, 0, -1], lay, support: { positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) }, props: 2, seen: 1, grams: 1, brimMm: 0 } };
  const make = async (more: Partial<PrintJob>): Promise<string | null> => {
    const made = makeProject({ ...job, touchSeen: true, ...more });
    await later();
    ways();
    for (const key of ['0.1', '0.2']) { await later(1000); stands[key]?.(); }
    await later(1000);
    await made;
    return now().problem;
  };
  expect(await make({})).toMatch(/^The support of 0\.1 cannot only touch it\. Choose/);
  expect(holdAsked(now())).toEqual(['0.1']);
  // Another part was asked about: this one still is not.
  expect(await make({ joinOk: ['0.2'] })).toMatch(/cannot only touch/);
  // Then it goes on to the file, which this test has no worker for.
  expect(await make({ joinOk: ['0.1'] })).not.toMatch(/cannot only touch/);
  expect(holdAsked(now())).toBeNull();
});

it('takes only the parts for one of two printers, and the loose pegs with one of them', async () => {
  const names = async (only: PrintJob['only']): Promise<string[]> => {
    const plates = partsToPrint({ ...job, ...(only && { only }) });
    await later();
    ways();
    for (const key of ['0.1', '0.2']) { await later(1000); stands[key]?.(); }
    await later(1000);
    return (await plates)!.parts.map((p) => p.name);
  };
  expect(await names(undefined)).toEqual(['0.1', '0.2', 'Pegs']);
  expect(await names({ keys: ['0.2'], pegs: false, tag: 'A1' })).toEqual(['0.2']);
  expect(await names({ keys: ['0.1'], pegs: true, tag: 'X2D' })).toEqual(['0.1', 'Pegs']);
});
it('keeps the print order that was chosen for the parts of one of two printers, and asks for it only where there is room', async () => {
  const shared = { ...job, way: { parts: { '0.1': { print_turn: '2', wall_loops: '4' } } }, only: { keys: ['0.1'], pegs: false, tag: 'A1' } } as unknown as PrintJob, plates = partsToPrint(shared);
  await later();
  ways();
  for (const key of ['0.1', '0.2']) { await later(1000); stands[key]?.(); }
  await later(1000);
  expect((await plates)!.parts.map((p) => p.own)).toEqual([{ print_turn: '2', wall_loops: '4' }]);
  expect([orderOf(shared).turnsWhereFree, orderOf(job).turnsWhereFree]).toEqual([true, undefined]);
});

it('two choices soon after one another: ending the first does not end the second', async () => {
  // As the worker does it: only one at a time makes room, `noRooms` ends whichever that is, and it answers late.
  const late = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 900));
  let running: { end: () => void; done: () => void } | null = null, asked = 0;
  workerForTest({
    rooms: () => { asked++; running?.end(); return new Promise((r) => { let over = false; running = { end: () => { over = true; void late(null).then(r); }, done: () => { if (!over) r({ made: 1 }); } }; }); },
    noRooms: async () => running?.end(),
    twins: async () => [], links: async () => [], noHolding: async () => undefined,
    painted: async (list: { key: string }[]) => list.map((l) => ({ name: l.key })),
  } as never);
  useModel.setState({ lay: { on: false, stay: [] }, now: { ...now().now, seats: [{ room: true }] } as never });
  const first = open();
  await later();
  first.page.left = true;
  const second = open();
  await later(1000);
  expect(asked).toBe(2);
  running!.done();
  await later(1000);
  expect(await first.plates).toBeNull();
  expect(await second.plates).not.toBeNull();
  ways = () => undefined;
});

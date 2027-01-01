/** Get your model ready (CX-62) in the app: its words, its step in the recipe, and the same result however soon it is asked for. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReadyDone } from '@charm-studio/mesh';
import { packBits } from '../../../../packages/mesh/src/choice';
import type { PartData } from './worker';
import type { Found, Repaired } from './readyJob';
import type { CutStep } from './recipe';
import { box, join, sphere } from '../../../../packages/mesh/test/shapes';
import { fingerThroughLeg } from '../../../../packages/mesh/test/throughShapes';

const made = vi.hoisted(() => ({ api: null as unknown, jobs: null as unknown }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
// The jobs run here instead of in a worker of their own.
vi.stubGlobal('Worker', class { terminate(): void { /* nothing runs */ } });
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => made.jobs }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
const { lookJob, makeJob } = await import('./readyJob');
made.jobs = { look: lookJob, make: makeJob };
const { cutPlan, planParts, redoModel, resizeModel, stopStep, undoModel, useModel, workerForTest } = await import('./model');
const { readyAll, readyNear, readyOne, useReady } = await import('./ready');
const { buttonState, doneLines, readyFirst, readyReport, readySizes, readyStage, readyToDo, shadowsTaken } = await import('./readyWords');
const { readRecipe } = await import('./recipe');

type Asked = Record<string, (...a: unknown[]) => unknown>;
const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
afterEach(() => { vi.restoreAllMocks(); });

const simplify = { before: 1000, after: 480, movedMm: 0.0113, toleranceMm: 0.02, print: '0123456789abcdef', frozen: '' };
const step = (done: ReadyDone, more: object = {}): CutStep => ({ part: '0', ready: { jobs: ['repair', 'loose', 'smooth', 'colours', 'simplify'], sizes: readySizes(), all: true, from: 1000, done, ...more } }) as CutStep;
const look = (over: Partial<Found> = {}): Found => ({ sound: true, mendable: true, stands: true, places: {}, ...over });

describe('the words', () => {
  it('say what was done with numbers people understand', () => {
    expect(doneLines({ repair: { holes: 2, doubled: 0, turned: 0, joined: 1 }, loose: { crumbs: 3, hollows: 1 }, smooth: { places: 14, levels: 1 }, colours: { lines: 28, specks: 437, mm2: 9 }, simplify }, 1000)).toEqual([
      'Filled 2 holes', 'Joined 2 pieces that ran into each other', 'Removed 3 loose crumbs', 'Filled 1 hidden hollow inside', '14 rough places made smooth', 'Flat facets made round', '28 color lines made even', '437 specks of color cleaned away', 'Half as many triangles, nothing moved more than 0.02 mm',
    ]);
    // Not fewer than at the start, as the jobs before it made some: not called fewer.
    expect(doneLines({ colours: { lines: 0, specks: 2, mm2: 9, unlaid: true } })).toEqual(['2 specks of color cleaned away', 'Color lines left as they were: moving them would have folded the surface']);
    expect(doneLines({ simplify }, 470)[0]).toBe('Kept light: 480 triangles, nothing moved more than 0.02 mm');
    expect(doneLines({ simplify: { ...simplify, after: 700 } })[0]).toContain('30 % fewer triangles');
  });
  it('tell how far rounding moved the surface, and what stayed flat', () => {
    expect(doneLines({ smooth: { places: 0, levels: 1, round: { movedMm: 0.377, fromMm3: 516970, toMm3: 521900 } } })).toEqual(['Flat facets made round: nothing moved more than 0.38 mm, volume 517.0 to 521.9 cm³']);
    expect(doneLines({ smooth: { places: 0, levels: 1, round: { movedMm: 0.012, fromMm3: 1001, toMm3: 1004 } } })[0]).toContain('volume 1.001 to 1.004 cm³');
    expect(doneLines({ coarse: { movedMm: 2.077 } })).toEqual(['Flat faces left flat: rounded, they would move by up to 2.1 mm. Enhance can still do it']);
    expect(buttonState('smooth', look({ coarse: { movedMm: 2 } }), [])).toEqual({ text: 'Flat faces stay flat', todo: false });
  });
  it('say what was not needed, and what could not be done', () => {
    expect(readyReport([])).toBeNull();
    expect(readyReport([step({ simplify, left: ['smooth'] }, { jobs: ['smooth', 'simplify'] })])).toEqual({ done: ['Half as many triangles, nothing moved more than 0.02 mm'], not: 'Not needed: repairs, loose bits and colors.', left: 'Left as it was, as it could not be changed without harm: smoothing.' });
  });
  it('tell of a surface that goes through itself: to do, done, and left as it was', () => {
    expect(doneLines({ through: { places: 3, joined: 0, left: 0 } })).toEqual(['3 places where the surface went through itself: repaired']);
    expect(doneLines({ through: { places: 1, joined: 1, left: 0 } })).toEqual(['1 place where the surface went through itself: repaired', 'Joined 2 pieces that ran into each other']);
    const jobs = ['repair', 'through', 'smooth'], did = step({ through: { places: 2, joined: 0, left: 1 } }, { jobs });
    // Repairs were needed, so they are not among what was not.
    expect(readyReport([did])).toEqual({ done: ['2 places where the surface went through itself: repaired'], not: 'Not needed: loose bits, colors and simplifying.', left: 'Left as it was, as it could not be changed without harm: 1 place where the surface goes through itself.' });
    expect(readyReport([step({ left: ['through'] }, { jobs })])!.left).toContain('places where the surface goes through itself');
    // Not needed is said of repairs as a whole.
    expect(readyReport([step({ simplify }, { jobs: ['simplify'] })])!.not).toBe('Not needed: repairs, loose bits, smoothing and colors.');
    const l = look({ through: { places: 3, joined: 0, left: 0 } }), pieces = look({ sound: false, through: { places: 0, joined: 1, left: 0 } });
    expect(buttonState('smooth', l, [])).toEqual({ text: 'Goes through itself in 3 places', todo: true });
    expect(buttonState('smooth', pieces, [])).toEqual({ text: 'Pieces run into each other', todo: true });
    expect(readyToDo(l, [])).toEqual(['through']);
    expect(readyFirst(l, [])).toBe('This model has places where it goes through itself. It splits better when it is made ready first.');
    expect(readyFirst(pieces, [])).toBe('This model has faults to repair. It has to be made ready before it can be split.');
    // What cannot be repaired is nothing to do.
    expect(buttonState('smooth', look({ stays: 1 }), [])).toEqual({ text: 'Not needed', todo: false });
    expect(readyStage('through', undefined, 'cutting')).toBe('Repairing where the surface goes through itself: cutting along the line…');
  });
  it('tell each button its state, and offer the step in one sentence', () => {
    const l = look({ smooth: { places: 3, facets: false }, colours: { lines: 0, specks: 5 }, simplify: { triangles: 90000 } });
    expect(buttonState('smooth', l, [])).toEqual({ text: '3 rough places', todo: true });
    expect(buttonState('colours', l, [])).toEqual({ text: '5 specks', todo: true });
    expect(buttonState('colours', look({ colours: { lines: 0, specks: 5, grooves: 2 } }), [])).toEqual({ text: '2 lines beside a groove', todo: true });
    expect(buttonState('loose', l, [])).toEqual({ text: 'Not needed', todo: false });
    expect(buttonState('simplify', l, [step({ simplify })])).toEqual({ text: 'Done', todo: false });
    expect(readyToDo(l, [step({ simplify })])).toEqual(['smooth', 'colours']);
    expect(readyFirst(l, [])).toBe('This model has rough places and uneven color lines. It splits better when it is made ready first.');
    expect(readyFirst(look({ sound: false, repair: { holes: 1, doubled: 0, turned: 0, joined: 0 } }), [])).toContain('has to be made ready before it can be split');
    // Pressed already, and the rough places stayed as they were: pressing once more would change nothing.
    expect(readyFirst(look({ smooth: { places: 3, facets: false } }), [step({ simplify, left: ['smooth'] })])).toBeNull();
    expect(readyFirst(l, [step({ simplify, left: ['smooth'] })])).toBe('This model has uneven color lines. It splits better when it is made ready first.');
    // Many triangles alone spoil no split.
    expect(readyFirst(look({ simplify: { triangles: 90000 } }), [])).toBeNull();
  });
});

describe('the step in a recipe', () => {
  const read = (...cuts: unknown[]) => readRecipe({ version: 1, tallMm: 100, turns: 0, names: {}, cuts: structuredClone(cuts) });
  const cut = { part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 5] }, at: null }, all = step({ colours: { lines: 1, specks: 0, mm2: 3 }, simplify }), after = (c: CutStep, part: string): CutStep => ({ ...c, part });
  it('is read back as it was, before a cut', () => {
    expect(read(all, { ...cut, part: '0.1' })!.cuts).toEqual([all, { ...cut, part: '0.1' }]);
    expect(read(all, after(step({ smooth: { places: 1, levels: 0 } }), '0.1'))).not.toBeNull();
  });
  it('is refused when damaged, after a cut, or when it simplifies twice', () => {
    expect(read(cut, after(all, '0.1'))).toBeNull();
    expect(read(all, after(all, '0.1'))).toBeNull();
    expect(read({ part: '0', lighten: { moveMm: 0.02, colour: 10, done: simplify } }, after(all, '0.1'))).toBeNull();
    const ready = (all as { ready: object }).ready;
    for (const bad of [null, {}, { ...ready, jobs: [] }, { ...ready, jobs: ['paint'] }, { ...ready, jobs: ['colours', 'colours'] }, { ...ready, done: undefined }, { ...ready, sizes: {} }, { ...ready, sizes: { ...readySizes(), colourLines: { ...readySizes().colourLines, stepMm: 0 } } }, { ...ready, done: { simplify: { ...simplify, print: 'x' } } }, { ...ready, done: { colours: { lines: -1, specks: 0, mm2: 0 } } }, { ...ready, jobs: ['colours'] }]) expect(read({ part: '0', ready: bad })).toBeNull();
  });
});

describe('the version of the step', () => {
  const read = (c: unknown) => readRecipe({ version: 1, tallMm: 100, turns: 0, names: {}, cuts: [structuredClone(c)] });
  const { through: _, ...before } = readySizes(), with3 = { places: 3, joined: 0, left: 0 };
  it('one saved before is read just as it was', () => {
    const old = step({ repair: { holes: 0, doubled: 0, turned: 0, joined: 1 } }, { sizes: before });
    expect(read(old)!.cuts).toEqual([old]);
  });
  it('colors fixed before lines went into grooves are read just as they were, and a new step says how many did', () => {
    const colours = { lines: 2, specks: 1, mm2: 3 }, { grooves: _g, softMm: _s, hueOff: _h, sameShade: _a, shadows: _w, ownShade: _o, details: _d, hold: _l, ...lines } = readySizes().colourLines, old = step({ colours }, { sizes: { ...readySizes(), colourLines: lines }, jobs: ['colours'] }), now = step({ colours: { ...colours, grooves: 4 } }, { jobs: ['colours'] });
    expect(read(old)!.cuts).toEqual([old]);
    expect(read(now)!.cuts).toEqual([now]);
    expect(doneLines({ colours: { ...colours, grooves: 4 } })).toContain('Colors brought into the groove beside them in 4 places');
    expect(read(step({ colours: { ...colours, grooves: -1 } }, { jobs: ['colours'] }))).toBeNull();
    expect(read(step({ colours }, { jobs: ['colours'], sizes: { ...readySizes(), colourLines: { ...readySizes().colourLines, softMm: -1 } } }))).toBeNull();
    // From the days before the share of one shade was kept, and one whose lines stayed as they were.
    const { sameShade: _b, ...grooved } = readySizes().colourLines, between = step({ colours: { ...colours, lines: 0, unlaid: true } }, { jobs: ['colours'], sizes: { ...readySizes(), colourLines: grooved } });
    expect(read(between)!.cuts).toEqual([between]);
    // From the days before shadow in folds was painted over: made again without it.
    const { shadows: _s1, ownShade: _o1, grooves: now1, ...unshaded } = readySizes().colourLines, { wholeMm2: _w1, ...plain } = now1!, shaded = step({ colours }, { jobs: ['colours'], sizes: { ...readySizes(), colourLines: { ...unshaded, grooves: plain } } });
    expect(read(shaded)!.cuts).toEqual([shaded]);
    expect(read(step({ colours }, { jobs: ['colours'], sizes: { ...readySizes(), colourLines: { ...readySizes().colourLines, shadows: { ...readySizes().colourLines.shadows!, ring: -1 } } } }))).toBeNull();
    // Shadows that were taken are kept with it, so that each can be put back; damaged ones are not read.
    const kept = [{ like: 4, faces: [2, 3, 9, 1] }, { like: 20, faces: [20, 1] }], took = step({ colours: { ...colours, shadows: kept } }, { jobs: ['colours'] });
    expect(read(took)!.cuts).toEqual([took]);
    expect(shadowsTaken([took, now, took])).toEqual([...kept, ...kept]);
    expect(doneLines({ colours: { lines: 0, specks: 0, mm2: 3, shadows: kept } })).toEqual(['2 shadows in folds cleaned away']);
    for (const shadows of [[], 2, [{ like: -1, faces: [2, 3] }], [{ like: 1, faces: [2] }], [{ like: 1, faces: [4, 3, 5, 1] }], [null]]) expect(read(step({ colours: { ...colours, shadows: shadows as never } }, { jobs: ['colours'] }))).toBeNull();
    expect(read(step({ colours: { ...colours, unlaid: 1 as never } }, { jobs: ['colours'] }))).toBeNull();
  });
  it('colors fixed before small details were kept and lines were held are read without either, so that they come out as they did', () => {
    const colours = { lines: 2, specks: 5, mm2: 3 }, { details, hold, ...lines } = readySizes().colourLines, old = step({ colours }, { sizes: { ...readySizes(), colourLines: lines }, jobs: ['colours'] }), now = step({ colours }, { jobs: ['colours'] });
    expect([details, hold]).toEqual([expect.objectContaining({ seenMm2: 0.04 }), expect.objectContaining({ offMm: 0.2 })]);
    expect(read(old)!.cuts).toEqual([old]);
    expect(read(now)!.cuts).toEqual([now]);
    for (const bad of [{ ...lines, details, hold: { ...hold!, offMm: 300 } }, { ...lines, details: { ...details!, far: -1 }, hold }]) expect(read(step({ colours }, { jobs: ['colours'], sizes: { ...readySizes(), colourLines: bad } }))).toBeNull();
  });
  it('one from before repainted triangles had numbers of their own is read without them, so that its parts are those that were kept', () => {
    const { numbers, ...older } = readySizes(), colours = { lines: 2, specks: 1, mm2: 3 }, old = step({ colours }, { sizes: older, jobs: ['colours'] }), now = step({ colours }, { jobs: ['colours'] });
    expect(numbers).toBe(1);
    expect(read(old)!.cuts).toEqual([old]);
    expect(read(now)!.cuts).toEqual([now]);
    expect(read(step({ colours }, { jobs: ['colours'], sizes: { ...older, numbers: 2 } }))).toBeNull();
  });
  it('colors fixed before there was a picture to follow stay as they were, and a new step names it', () => {
    const { picture: _p, ...older } = readySizes(), colours = { lines: 2, specks: 1, mm2: 3 }, old = step({ colours }, { sizes: older, jobs: ['colours'] }), jobs = ['picture', 'colours'], now = step({ picture: { triangles: 70 }, colours }, { jobs });
    expect(read(old)!.cuts).toEqual([old]);
    expect(read(now)!.cuts).toEqual([now]);
    for (const bad of [step({ picture: { triangles: 70 }, colours }, { jobs, sizes: older }), step({ picture: { triangles: 70 } }, { jobs }), step({ picture: { triangles: -1 }, colours }, { jobs }), step({ colours }, { jobs, sizes: { ...readySizes(), picture: { stepMm: 0.2 } } })]) expect(read(bad)).toBeNull();
    // One from before simplifying kept only the edges is read as it is, so that it is made again as it was.
    const { edged, ...whole } = readySizes().picture!, was = step({ picture: { triangles: 70 }, colours }, { jobs, sizes: { ...readySizes(), picture: whole } });
    expect(edged).toBe(1);
    expect(read(was)!.cuts).toEqual([was]);
    // Lines along the picture that did not come out sound were laid along the triangles: then there is no count for it.
    const without = step({ colours }, { jobs });
    expect(read(without)!.cuts).toEqual([without]);
    // It is a part of the colours, never a line of its own.
    expect(readyReport([now])).toEqual({ done: ['2 color lines made even', '1 speck of color cleaned away'], not: 'Not needed: repairs, loose bits, smoothing and simplifying.', left: null });
    expect(readyReport([step({ simplify }, { jobs: ['simplify'] })])!.not).not.toContain('undefined');
  });
  it('one from before low ridges, splinters and near surfaces were looked for is read as it was, and a choice is kept', () => {
    const { mend, simplify: light, ...rest } = readySizes(), { crests: _d, ...plain } = light as typeof light & { crests: object }, repair = { holes: 1, doubled: 0, turned: 0, joined: 0 };
    const old = step({ repair, simplify }, { sizes: { ...rest, mend: { gapMm: mend.gapMm }, simplify: plain } }), now = step({ repair, simplify });
    expect(read(old)!.cuts).toEqual([old]);
    expect(read(now)!.cuts).toEqual([now]);
    expect(mend.shells).toBe('ask');
    for (const shells of ['join', 'apart'] as const) { const c = step({ repair }, { sizes: readySizes(shells) }); expect(read(c)!.cuts).toEqual([c]); }
    for (const bad of [{ ...mend, shells: 'both' }, { ...mend, thin: { underMm: 0.01 } }, undefined]) expect(read(step({ repair }, { sizes: { ...readySizes(), mend: bad } }))).toBeNull();
  });
  it('says how many splinters had to stay where a hole was filled', () => {
    const repair = { holes: 1, doubled: 0, turned: 0, joined: 0, thin: 2 }, now = step({ repair });
    expect(read(now)!.cuts).toEqual([now]);
    expect(doneLines({ repair: repair as Repaired })).toEqual(['Filled 1 hole', '2 very thin triangles had to stay where a hole was filled']);
    expect(read(step({ repair: { ...repair, thin: 'two' as never } as Repaired }))).toBeNull();
  });
  it('a new one names the job, with its settings and counts', () => {
    const jobs = ['repair', 'through', 'smooth'], now = step({ through: with3 }, { jobs });
    expect(read(now)!.cuts).toEqual([now]);
    for (const bad of [step({ through: with3 }, { jobs, sizes: before }), step({ through: with3 }, { jobs, sizes: { ...readySizes(), through: { curlMm: 8 } } }), step({ through: { places: -1, joined: 0, left: 0 } }, { jobs }), step({ through: { places: 1 } as never }, { jobs })]) expect(read(bad)).toBeNull();
  });
});

/** A blue ball of 30 mm with a red spot whose edge is all teeth, rough skin beside it, and a crumb next to it. */
function ballObj(): string {
  const rows = 60, cols = 120, v: string[] = [], f: string[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j < cols; j++) {
    const a = (Math.PI * i) / rows, b = (2 * Math.PI * j) / cols, d = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)] as const;
    const rough = Math.hypot(d[0] - 0.4, d[1] + 0.9, d[2]) * 30 < 9, r = 30 + (rough ? 0.4 * Math.sin(12.9898 * i + 78.233 * j) * Math.cos(4.1 * i * j) : 0);
    v.push(`v ${d.map((c) => (r * c).toFixed(4)).join(' ')} ${Math.hypot(d[0], d[1] + 1, d[2]) * 30 < 12 ? '0.9 0.1 0.1' : '0.1 0.2 0.8'}`);
  }
  const at = (i: number, j: number): number => (i === 0 ? 1 : i === rows ? rows * cols + 1 : i * cols + (j % cols) + 1);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    if (i > 0) f.push(`f ${at(i, j)} ${at(i + 1, j)} ${at(i, j + 1)}`);
    if (i < rows - 1) f.push(`f ${at(i, j + 1)} ${at(i + 1, j)} ${at(i + 1, j + 1)}`);
  }
  const n = v.length;
  for (let i = 0; i < 8; i++) v.push(`v ${40 + (i & 1)} ${(i >> 1) & 1} ${i >> 2} 0.1 0.2 0.8`);
  for (const q of [[1, 3, 4, 2], [5, 6, 8, 7], [1, 2, 6, 5], [3, 7, 8, 4], [1, 5, 7, 3], [2, 4, 8, 6]]) f.push(`f ${q.map((i) => n + i).join(' ')}`);
  return [...v, ...f].join('\n');
}
/** Opens the ball. `slow`: every answer comes late, those that are looked for in the background most of all. */
async function open(slow: boolean, obj = ballObj()): Promise<Map<string, PartData>> {
  const real = made.api as Asked, seen = new Map<string, PartData>();
  const keep = (d: unknown): void => { for (const p of [d, (d as { part?: unknown })?.part, ...((d as { parts?: unknown[] })?.parts ?? [])] as (PartData | undefined)[]) if (p?.picture) seen.set(p.key, p); };
  const desk = Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => {
    const r = await real[name]!(...a);
    if (slow) await wait(name === 'rough' || name === 'readyLook' ? 300 : 5);
    keep(r);
    return r;
  }]));
  const info = (await real.open!('ball.obj', new TextEncoder().encode(obj).buffer)) as { size: number[] };
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, plan: null, problem: null, health: null, rough: null, tallMm: 60, turns: 0, info: info as never, now: { parts: [], cuts: [] }, past: [], future: [], rest: [], hidden: [], names: {}, selected: null });
  workerForTest(desk as never);
  await resizeModel(info.size[2]!, 0);
  return seen;
}
const found = (): Promise<void> => vi.waitFor(() => { expect(useReady.getState().look).not.toBeNull(); expect(useModel.getState().rough).not.toBeNull(); }, { timeout: 30_000 });

vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });
/** Makes it ready, plans it and cuts it: every part as it came out, to the last corner. */
async function split(slow: boolean): Promise<{ steps: string[]; corners: string[] }> {
  const seen = await open(slow);
  if (!slow) await found();
  else expect(useReady.getState().look).toBeNull(); // pressed the moment it is open
  await readyAll();
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  await cutPlan();
  const s = useModel.getState();
  expect(s).toMatchObject({ busy: null, problem: null });
  return { steps: s.now.cuts.map((c) => JSON.stringify(c)), corners: s.now.parts.map(({ key }) => { const { positions, indices } = seen.get(key)!.picture; return Array.from(indices, (i) => positions.subarray(3 * i, 3 * i + 3).join()).join(' '); }) };
}

it('gives the same parts when it is asked for at once and when all was found before', async () => {
  const later = await split(false), atOnce = await split(true);
  expect(later.corners.length).toBeGreaterThan(1);
  expect(JSON.parse(later.steps[0]!)).toMatchObject({ ready: { jobs: ['loose', 'smooth', 'colours'], all: true, done: { loose: { crumbs: 1 } } } });
  expect(atOnce.steps).toEqual(later.steps);
  expect(atOnce.corners.every((c, i) => c === later.corners[i])).toBe(true);
}, 120_000);

it('plans the parts of a model with its colors fixed and made lighter as it plans those of the same model before', async () => {
  const plate = { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 }, planned = () => useModel.getState().plan!.items.map(({ object: _, id: _tag, ...i }) => i); // the tag only tells the parts of one page from one another
  await open(false);
  await found();
  // The crumb and the rough skin first: those change the shape, so they are the same for both.
  for (const job of ['loose', 'smooth'] as const) await readyOne(job);
  await planParts(8, plate);
  const before = planned();
  expect(before.some((i) => i.chosen)).toBe(true);
  useModel.setState({ plan: null });
  for (const job of ['colours', 'simplify'] as const) await readyOne(job);
  expect(useModel.getState().now.cuts).toHaveLength(4);
  await planParts(8, plate);
  expect(planned()).toEqual(before);
  expect(new Set(useModel.getState().plan!.items.map((i) => i.id)).size).toBe(before.length);
  await cutPlan();
  expect(useModel.getState()).toMatchObject({ problem: null });
  expect(useModel.getState().now.parts.length).toBeGreaterThan(1);
}, 120_000);

it('is stopped while it still looks, does nothing the second time, and each button is one step', async () => {
  await open(true);
  const running = readyAll();
  expect(useModel.getState()).toMatchObject({ busy: 'Looking at what this model needs…', stoppable: true });
  stopStep();
  await running;
  expect(useModel.getState()).toMatchObject({ busy: null, problem: null, past: [] });
  await found();
  await readyAll();
  const now = useModel.getState().now;
  expect(now.cuts).toHaveLength(1);
  await vi.waitFor(() => expect(useReady.getState()).toMatchObject({ of: now.parts[0], look: expect.anything() as object }), { timeout: 30_000 });
  await readyAll();
  expect(useModel.getState().now).toBe(now);
  undoModel();
  await readyOne('colours');
  expect(useModel.getState().now.cuts).toMatchObject([{ ready: { jobs: ['colours'] } }]);
  undoModel();
  expect(useModel.getState().now.cuts).toEqual([]);
}, 120_000);

const objOf = ({ positions: p, indices: x }: { positions: Float32Array; indices: Uint32Array }): string => [...Array.from({ length: p.length / 3 }, (_, i) => `v ${[...p.subarray(3 * i, 3 * i + 3)].join(' ')}`), ...Array.from({ length: x.length / 3 }, (_, t) => `f ${[...x.subarray(3 * t, 3 * t + 3)].map((v) => v + 1).join(' ')}`)].join('\n');
it('repairs a surface that goes through itself as one step, which names the job only when it did something', async () => {
  await open(false, objOf(fingerThroughLeg()));
  await found();
  expect(useReady.getState().look).toMatchObject({ sound: true, through: { places: 1, joined: 0, left: 0 } });
  await readyOne('smooth');
  const { now, past } = useModel.getState();
  expect(past).toHaveLength(1);
  expect(now.cuts).toMatchObject([{ ready: { done: { through: { places: 1, joined: 0, left: 0 } } } }]);
  expect((now.cuts[0] as { ready: { jobs: string[] } }).ready.jobs).toContain('through');
  expect(useModel.getState().health!.issues).toEqual([]);
  undoModel();
  expect(useModel.getState().now.cuts).toEqual([]);
  // A hole alone: a version from before can read the step.
  const ball = sphere(20, 40);
  await open(false, objOf({ ...ball, indices: ball.indices.slice(3) }));
  await vi.waitFor(() => expect(useReady.getState().look?.repair).toMatchObject({ holes: 1 }), { timeout: 30_000 });
  await readyOne('smooth');
  const jobs = (useModel.getState().now.cuts[0] as { ready: { jobs: string[]; done: object } }).ready;
  expect(jobs.done).toMatchObject({ repair: { holes: 1 } });
  expect(jobs.jobs).not.toContain('through');
}, 120_000);

it('asks whether two open surfaces that nearly touch are one, and does what is chosen', async () => {
  const lower = box(20, 20, 10), upper = box(20, 20, 10, 0, 0, 10.015), two = join({ ...lower, indices: Uint32Array.from([...lower.indices.slice(0, 6), ...lower.indices.slice(12)]) }, { ...upper, indices: upper.indices.slice(6) });
  await open(false, objOf(two));
  await vi.waitFor(() => expect(useReady.getState().look).toMatchObject({ sound: false, mendable: false, finding: 'near-shells' }), { timeout: 30_000 });
  expect(useReady.getState().look!.places.repair!.length).toBeGreaterThan(0);
  // By itself nothing is joined.
  await readyAll();
  expect(useModel.getState().now.cuts).toEqual([]);
  for (const [shells, bodies] of [['join', 1], ['apart', 2]] as const) {
    await readyNear(shells);
    expect(useModel.getState()).toMatchObject({ problem: null, health: { ready: true, bodies }, now: { cuts: [{ ready: { sizes: { mend: { shells } } } }] } });
    undoModel();
  }
}, 120_000);

it('stopped just as it is ready, it leaves what Redo had, with the parts of then', async () => {
  await open(false);
  const real = made.api as Asked;
  await found();
  await readyOne('loose');
  const { key } = useModel.getState().now.parts[0]!, shape = await real.prints!([key]);
  undoModel();
  expect(useModel.getState().future).toHaveLength(1);
  // The answer is there, and the person presses Stop before the page has it.
  workerForTest(Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => { const r = await real[name]!(...a); if (name === 'makeReady') stopStep(); return r; }])) as never);
  await readyOne('smooth');
  expect(useModel.getState()).toMatchObject({ busy: null, problem: null, past: [], now: { cuts: [] } });
  expect(useModel.getState().future).toHaveLength(1);
  redoModel();
  expect(useModel.getState().now.parts[0]!.key).toBe(key);
  // The worker has the very same part under that name, not the one that was given up.
  expect(await real.prints!([key])).toEqual(shape);
}, 120_000);

it('shows the whole length where two surfaces nearly touch, however finely they are made', async () => {
  // Two halves of a ball, 0.015 mm apart: 256 open edges, more than are shown one by one.
  const { positions: p, indices: x } = sphere(20, 64), n = p.length / 3, up = (t: number): boolean => [0, 1, 2].reduce((z, k) => z + p[3 * x[t + k]! + 2]!, 0) > 0;
  await open(false, objOf({ positions: Float32Array.from([...p, ...p.map((v, i) => (i % 3 === 2 ? v + 0.015 : v))]), indices: x.map((v, i) => (up(i - (i % 3)) ? v + n : v)) }));
  await vi.waitFor(() => expect(useReady.getState().look?.finding).toBe('near-shells'), { timeout: 30_000 });
  const shown = useReady.getState().look!.places.repair!, all = new Set<number>();
  for (const { positions: p } of shown) for (let i = 0; i < p.length; i += 3) all.add(Math.floor(((Math.atan2(p[i + 1]!, p[i]!) / Math.PI + 1) * 18) % 36));
  expect(shown).toHaveLength(1);
  expect(all.size).toBe(36);
}, 120_000);

it('counts the skin that a repair made, when it asks whether a part is all there is of a piece', async () => {
  // A box without its floor, which is a quarter of its skin. The repair puts one in.
  const { positions: p, indices: x } = box(80, 80, 40), low = (t: number): boolean => [0, 1, 2].every((k) => p[3 * x[3 * t + k]! + 2] === p.reduce((a, v, i) => (i % 3 === 2 ? Math.min(a, v) : a), Infinity));
  const faces = Array.from({ length: x.length / 3 }, (_, t) => t).filter((t) => !low(t));
  expect(faces).toHaveLength(10);
  await open(false, [...Array.from({ length: p.length / 3 }, (_, i) => `v ${p[3 * i]} ${p[3 * i + 1]} ${p[3 * i + 2]} 0.5 0.3 0.1`), ...faces.map((t) => `f ${[0, 1, 2].map((k) => x[3 * t + k]! + 1).join(' ')}`)].join('\n'));
  await readyAll();
  expect(useModel.getState().now.cuts[0]).toMatchObject({ ready: { done: { repair: { holes: 1 } } } });
  // All of the file without the floor, and all with it.
  const all = packBits(10, () => true), desk = made.api as Asked, { key } = useModel.getState().now.parts[0]!;
  for (const last of [false, true]) {
    expect(desk.isAll!(`${all}~`, key, last)).toBe(false);
    expect(desk.isAll!(`${all}~${all}`, key, last)).toBe(true);
  }
  expect(desk.home!(`~${all}`, [key])).toBe(key);
}, 120_000);

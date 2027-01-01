/**
 * Best looking, Simple and Strong for all parts of a split (W-65), from the choice to the files: the app's own code with both its workers, run
 * here on a pebble made here, whose upper half is cut off as a shell.
 */
import { unzipSync } from 'fflate';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine } from '@charm-studio/mesh';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, saved: [] as { name: string; bytes: Uint8Array }[], said: [] as string[], kept: null as unknown, project: null as unknown }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: 'pegs' | 'model' }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: (text: string) => run.said.push(text) }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: (bytes: Uint8Array, name: string) => run.saved.push({ name, bytes }) }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: 'pegs' | 'model'; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
const { askModel, chooseHold, costNow, goalOf, holdsNow, laidByHand, layOf, compareGoals, modelLibrary, noStandYet, openKeptModel, quiet, redoModel, saveParts, setGoal, setPartsDown, setPartsWay, setPartWay, setProps, setStay, setTilt, standsNow, steadyNow, tiltNow, undoModel, useModel, waysNow } = await import('./model');
const { costLine, costWords, domeFor, goalWords, together } = await import('./goals');
const { readRecipe } = await import('./recipe');

let data: ArrayBuffer;
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), pebble = M.sphere(1, 96).scale([26, 26, 11]).translate([0, 0, 11]), g = pebble.getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);

const round = Array.from({ length: 96 }, (_, i) => [26 * Math.cos((i * Math.PI) / 48), 26 * Math.sin((i * Math.PI) / 48), 11]);
const recipe = (lay: object) => ({ version: 1, tallMm: 22, turns: 0, cuts: [{ part: '0', loop: { points: round, way: [0, 0, -1] } }], names: { '0.2': 'Shell', '0.1': 'Base' }, lay }), [TOP, LOW] = ['0.2', '0.1'] as const; // the lower half is the first
const open = async (lay: object): Promise<void> => {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Pebble' }, fileName: 'pebble.stl', data, recipe: recipe(lay) } as never);
  await openKeptModel('kept');
  await quiet();
  expect([useModel.getState().problem, useModel.getState().rest]).toEqual([null, []]);
};
const now = () => useModel.getState();
const files = async (): Promise<Record<string, string>> => {
  run.saved.length = 0;
  await saveParts();
  expect(now().problem).toBeNull();
  return Object.fromEntries(Object.entries(unzipSync(run.saved[0]!.bytes)).map(([name, b]) => [name.replace('.stl', ''), Buffer.from(b).toString('base64')]));
};
const keptLay = (): unknown => (run.kept as { lay: unknown }).lay;

describe('all parts laid for a purpose', () => {
  it('changes nothing until one is chosen, also when the costs are asked for', async () => {
    await open({ on: true, stay: [LOW] });
    const before = await files();
    compareGoals(true);
    await vi.waitFor(() => { for (const k of [TOP, LOW]) for (const w of ['looks', 'simple', 'strong', 'own'] as const) expect(costNow(now(), k, w), `${k} ${w}`).not.toBeNull(); }, { timeout: 250_000 });
    expect(await files()).toEqual(before);
    expect(now().lay).toEqual({ on: true, stay: [LOW] });
    expect(now().past.some((p) => p.lay)).toBe(false);
  }, 300_000);

  it('lays all at once with one step to undo, but not a part that was left as it stands by hand', async () => {
    const was = now().lay, low = layOf(now(), LOW), top = layOf(now(), TOP);
    setGoal('looks');
    expect(now().lay).toEqual({ on: true, stay: [LOW], props: 'steady', goal: 'looks', hand: { [LOW]: 'own' } });
    // Nothing of ours is put under a part until a person asks for it (owner, 2026-12-28).
    await quiet();
    expect(tiltNow(now(), TOP)).toBeNull();
    expect(Object.keys(await files()).sort()).toEqual(['Base', 'Shell']);
    setProps(true);
    expect([goalOf(now(), TOP), goalOf(now(), LOW)]).toEqual(['looks', null]);
    // A dome gets the better of its two ways of our own.
    await vi.waitFor(() => expect(tiltNow(now(), TOP)).not.toBeNull(), { timeout: 100_000 });
    expect(tiltNow(now(), TOP)!.kind).toBe(domeFor('looks', holdsNow(now())[TOP]!));
    expect(costNow(now(), TOP, 'looks')!.grams).toBeCloseTo(tiltNow(now(), TOP)!.grams!, 5);
    expect(layOf(now(), TOP)).not.toEqual(top);
    expect(layOf(now(), LOW)).toEqual(low);
    expect(Object.keys(await files()).sort()).toEqual(['Base', 'Shell (own support)']);
    setGoal('simple');
    expect(tiltNow(now(), TOP)).toBeNull();
    expect(layOf(now(), LOW)).toEqual(low);
    undoModel();
    expect(now().lay).toMatchObject({ goal: 'looks', props: true });
    undoModel();
    expect(now().lay).toMatchObject({ goal: 'looks', props: 'steady' });
    undoModel();
    expect(now().lay).toEqual(was);
    expect(layOf(now(), TOP)).toEqual(top);
    redoModel();
    redoModel();
    expect(now().lay).toMatchObject({ goal: 'looks', hand: { [LOW]: 'own' } });
  }, 200_000);

  it('keeps one part otherwise by hand, and gives it back', async () => {
    setPartWay(LOW, null);
    expect(goalOf(now(), LOW)).toBe('looks');
    setPartWay(TOP, 'strong');
    setGoal('simple');
    expect([goalOf(now(), TOP), goalOf(now(), LOW)]).toEqual(['strong', 'simple']);
    setPartWay(TOP, null);
    expect(goalOf(now(), TOP)).toBe('simple');
    undoModel();
    expect(goalOf(now(), TOP)).toBe('strong');
    // What is chosen for a part in the 3D Splitter is by hand too, with one step.
    setTilt(LOW, false);
    expect(now().lay.hand).toEqual({ [TOP]: 'strong', [LOW]: 'own' });
    undoModel();
    expect(now().lay.hand).toEqual({ [TOP]: 'strong' });
    setStay(LOW, true);
    expect(now().lay).toMatchObject({ stay: [LOW], hand: { [LOW]: 'own' } });
    undoModel();
    expect(now().lay.stay).toEqual([LOW]); // as it was left at first
    expect(goalOf(now(), LOW)).toBe('simple');
    // Without supports of our own a dome cannot have its brace.
    setGoal('looks');
    setPartWay(TOP, null);
    setProps(false);
    expect(tiltNow(now(), TOP)).toBeNull();
  }, 100_000);

  it('several parts get another way in one step, and one Undo gives all of them back', () => {
    setPartWay(TOP, 'strong');
    const was = now().lay, steps = now().past.length;
    setPartsWay([TOP, LOW], 'simple');
    expect(now().lay.hand).toEqual({ [TOP]: 'simple', [LOW]: 'simple' });
    expect(now().past.length).toBe(steps + 1);
    setPartsWay([TOP, LOW], 'simple');
    expect(now().past.length).toBe(steps + 1);
    undoModel();
    expect(now().lay).toEqual(was);
    undoModel();
  });

  it('is kept with the split, and opens to the same files', async () => {
    undoModel();
    const lay = now().lay;
    await vi.waitFor(() => expect(keptLay()).toEqual(lay), { timeout: 60_000 });
    const got = await files();
    expect(readRecipe(recipe(lay))!.lay).toEqual(lay);
    await open(lay);
    expect(await files()).toEqual(got);
  }, 250_000);

  it('turns the parts when that was off, and one step takes that back too', async () => {
    await open({ on: false, stay: [] });
    const before = await files();
    compareGoals(true); // as the page does for each model that is opened
    await vi.waitFor(() => { for (const k of [TOP, LOW]) expect(costNow(now(), k, 'simple')).not.toBeNull(); }, { timeout: 200_000 });
    expect(await files()).toEqual(before);
    setGoal('simple');
    expect(now().lay).toEqual({ on: true, stay: [], props: 'steady', goal: 'simple' });
    undoModel();
    expect(now().lay).toEqual({ on: false, stay: [] });
  }, 250_000);

  it('is refused in a file when it is damaged', () => {
    const lay = { on: true, stay: [] };
    expect(readRecipe(recipe({ ...lay, goal: 'fast' }))).toBeNull();
    expect(readRecipe(recipe({ ...lay, hand: { '0.1': 'brace' } }))).toBeNull();
    expect(readRecipe(recipe({ ...lay, hand: [] }))).toBeNull();
    expect(readRecipe(recipe(lay))!.lay).toEqual(lay);
  });
});

describe('a side chosen to lie down, for fewer changes of color', () => {
  const ways = () => vi.waitFor(() => expect(waysNow(now())).not.toBeNull(), { timeout: 60_000 });
  it('calls the fallback a purge block in the save summary', async () => {
    const { keptWords } = await import('./model');
    expect(keptWords('cup', { pieces: 1, purgeMm3: 1200 })).toContain('purge block');
  });
  it('Position for me keeps the other half upright when automatic positions were off', async () => {
    await open({ on: false, auto: false, stay: [] });
    const before = await files();
    setPartsDown({ [LOW]: [1, 0, 0] }, true);
    await ways();
    const after = await files();
    expect(after.Base).not.toBe(before.Base);
    expect(after.Shell === before.Shell).toBe(true);
    expect(laidByHand(now().lay, TOP)).toBe(false);
    // The screen says what the file has: nothing holds it, until that is chosen for all.
    expect([standsNow(now(), TOP), steadyNow(now(), TOP)]).toEqual([null, null]);
    setProps(false);
    setProps('steady');
    expect([now().lay.stay.includes(TOP), now().lay.down?.[TOP]]).toEqual([true, undefined]);
    undoModel();
    expect(now().lay.down?.[TOP]).toEqual([0, 0, -1]);
    undoModel();
    undoModel();
    expect(now().lay.on).toBe(false);
    redoModel();
    await ways();
    expect((await files()).Shell === before.Shell).toBe(true);
  }, 200_000);
  it('says that the other half is left as it is, and does not go on checking whether it stands', async () => {
    await open({ on: false, auto: false, stay: [] });
    setPartsDown({ [LOW]: [1, 0, 0] }, true);
    await ways();
    await vi.waitFor(() => expect(standsNow(now(), LOW)).not.toBeNull(), { timeout: 100_000 });
    expect([noStandYet(now(), TOP), noStandYet(now(), LOW)]).toEqual(['left', null]);
    // Chosen for all, it is checked like any other.
    setProps(false);
    setProps('steady');
    expect(noStandYet(now(), TOP)).toBe('checking');
    await vi.waitFor(() => expect(noStandYet(now(), TOP)).toBeNull(), { timeout: 100_000 });
  }, 200_000);
  it('a purpose for all parts reaches the half that was laid and the half that was left alone, but not one laid by hand', async () => {
    await open({ on: false, auto: false, stay: [] });
    setPartsDown({ [LOW]: [1, 0, 0] }, true);
    const was = now().lay;
    setGoal('strong');
    expect([goalOf(now(), TOP), goalOf(now(), LOW)]).toEqual(['strong', 'strong']);
    expect([now().lay.stay, now().lay.down, now().lay.posed]).toEqual([[], undefined, undefined]);
    expect(readRecipe(recipe(now().lay))!.lay).toEqual(now().lay);
    undoModel();
    expect(now().lay).toEqual(was);
    setPartsDown({ [LOW]: [0, 1, 0] });
    setGoal('strong');
    expect([goalOf(now(), TOP), goalOf(now(), LOW), now().lay.down]).toEqual(['strong', null, { [LOW]: [0, 1, 0] }]);
    // Laid anew after that, the same purpose can be chosen once more.
    setPartsDown({ [TOP]: [1, 0, 0] }, true);
    expect(goalOf(now(), TOP)).toBeNull();
    setGoal('strong');
    expect(goalOf(now(), TOP)).toBe('strong');
  }, 100_000);
  it('has a tilt in the files that is chosen for the half that was left alone, also together with support of ours that was on', async () => {
    for (const choose of [() => setTilt(TOP, true), () => chooseHold({ on: true, props: 'large', tilt: { [TOP]: true } })]) {
      await open({ on: false, auto: false, stay: [], props: 'large' });
      const before = await files();
      setPartsDown({ [LOW]: [1, 0, 0] }, true);
      choose();
      await vi.waitFor(() => expect(tiltNow(now(), TOP)).not.toBeNull(), { timeout: 100_000 });
      await ways();
      expect((await files()).Shell).not.toBe(before.Shell);
      undoModel();
      expect([now().lay.down?.[TOP], tiltNow(now(), TOP)]).toEqual([[0, 0, -1], null]);
    }
    // Support of ours alone, that was chosen before, holds it as well.
    chooseHold({ on: true, props: 'large' });
    expect(now().lay.down?.[TOP]).toBeUndefined();
  }, 250_000);
  it('restores the tilt and foot together on undo, redo and reopen', async () => {
    const { changeOwn, ownOf, splitSubject } = await import('../printing/ownPrint');
    await open({ on: true, stay: [] });
    const subject = splitSubject(now().id), side: [number, number, number] = [0, Math.sin(25 * Math.PI / 180), -Math.cos(25 * Math.PI / 180)];
    const foot = () => ownOf(subject).parts[TOP]?.tilt_foot;
    const turn = (on: boolean) => {
      setPartsDown({ [TOP]: on ? side : [0, 0, -1] }, false, { key: TOP, value: on ? '1' : null });
    };
    turn(true);
    turn(false);
    undoModel();
    expect([now().lay.down?.[TOP], foot()]).toEqual([side, '1']);
    redoModel();
    expect([now().lay.down?.[TOP], foot()]).toEqual([[0, 0, -1], undefined]);
    undoModel();
    await vi.waitFor(() => expect(keptLay()).toMatchObject({ down: { [TOP]: side } }));
    changeOwn(subject, TOP, 'tilt_foot', null);
    const saved = readRecipe(run.kept);
    expect(saved).toMatchObject({ version: 5, tiltFeet: [TOP] });
    expect(readRecipe({ ...saved, tiltFeet: [LOW] })).toBeNull();
    expect(readRecipe({ ...saved, version: 4, tiltFeet: undefined })?.tiltFeet).toBeUndefined();
    vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Pebble' }, fileName: 'pebble.stl', data, recipe: saved } as never);
    await openKeptModel('kept');
    await quiet();
    expect([now().lay.down?.[TOP], foot()]).toEqual([side, '1']);
    // Switched off under Settings, it stays off: the split is kept anew.
    changeOwn(subject, TOP, 'tilt_foot', null);
    await vi.waitFor(() => expect(readRecipe(run.kept)?.tiltFeet).toBeUndefined());
    vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Pebble' }, fileName: 'pebble.stl', data, recipe: run.kept } as never);
    await openKeptModel('kept');
    await quiet();
    expect([now().lay.down?.[TOP], foot()]).toEqual([side, undefined]);
  }, 200_000);
  it('lays only that part so, with one step to undo and to do again, and is kept', async () => {
    await open({ on: true, stay: [], flat: true });
    await ways();
    const was = now().lay, top = layOf(now(), TOP), low = layOf(now(), LOW), side: [number, number, number] = [1, 0, 0];
    setPartsDown({ [TOP]: side });
    expect(now().lay).toMatchObject({ hand: { [TOP]: 'own' }, down: { [TOP]: side } });
    await ways();
    const laid = layOf(now(), TOP)!;
    // What was the right side points to the plate.
    expect([0, 1, 2].map((k) => laid.turn[2]![k]!)).toEqual([expect.closeTo(-1, 5), expect.closeTo(0, 5), expect.closeTo(0, 5)]);
    expect(layOf(now(), LOW)).toEqual(low);
    const lay = now().lay, got = await files();
    expect(readRecipe(recipe(lay))!.lay).toEqual(lay);
    undoModel();
    expect(now().lay).toEqual(was);
    await ways();
    expect(layOf(now(), TOP)).toEqual(top);
    redoModel();
    await ways();
    expect(layOf(now(), TOP)).toEqual(laid);
    // Any other choice for the part takes its place.
    setPartWay(TOP, 'simple');
    expect(now().lay.down).toBeUndefined();
    undoModel();
    expect(now().lay.down).toEqual({ [TOP]: side });
    await open(lay);
    await ways();
    expect(layOf(now(), TOP)).toEqual(laid);
    expect(await files()).toEqual(got);
  }, 200_000);

  it('is told from a side that the app found, which it may lay anew', async () => {
    await open({ on: true, stay: [], flat: true });
    await ways();
    expect([TOP, LOW].map((k) => laidByHand(now().lay, k))).toEqual([false, false]);
    setPartsDown({ [TOP]: [1, 0, 0], [LOW]: [0, 0, 1] }, true);
    expect([now().lay.posed, laidByHand(now().lay, TOP), laidByHand(now().lay, LOW)]).toEqual([[TOP, LOW], false, false]);
    // Kept as such, but not a name that is none.
    expect(readRecipe(recipe(now().lay))!.lay).toEqual(now().lay);
    expect(readRecipe(recipe({ ...now().lay, posed: [TOP, 5] }))!.lay!.posed).toEqual([TOP]);
    // Turned by hand since: that one stays.
    setPartsDown({ [TOP]: [0, 1, 0] });
    expect([now().lay.posed, laidByHand(now().lay, TOP), laidByHand(now().lay, LOW)]).toEqual([[LOW], true, false]);
    setStay(LOW, true);
    expect(laidByHand(now().lay, LOW)).toBe(true);
    // Both parts were laid in one step.
    for (let i = 0; i < 3; i++) undoModel();
    expect(now().lay.down).toBeUndefined();
    expect(now().lay.posed).toBeUndefined();
  }, 100_000);
  it('hands out a part with what is hidden once it is glued', async () => {
    const { positions: p, indices: x, hidden } = await askModel((a) => a.laidPart(LOW, false)), up = p.reduce((z, v, i) => (i % 3 === 2 ? Math.min(z, v) : z), Infinity);
    /** How far out a triangle lies: 1 on the skin of the pebble. */
    const out = Array.from(hidden, (_, t) => { const at = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3); return Math.hypot(at[0]! / 26, at[1]! / 26, (at[2]! - up - 11) / 11); });
    expect(hidden).toHaveLength(x.length / 3);
    // The faces of the cut go through the middle of it, though most of them are small ones at the rim; the others are on its skin.
    const [cut, skin] = [out.filter((_, t) => hidden[t] === 1), out.filter((_, t) => !hidden[t])];
    expect([cut.length > 20, skin.length > 20]).toEqual([true, true]);
    expect(Math.min(...skin)).toBeGreaterThan(0.97);
    expect(Math.min(...cut)).toBeLessThan(0.8);
  }, 100_000);

  it('is refused in a file when it is damaged', () => {
    for (const down of [[], { [TOP]: [0, 0] }, { [TOP]: [0, 0, 5] }, { [TOP]: ['a', 0, 1] }, 'x']) expect(readRecipe(recipe({ on: true, stay: [], down }))).toBeNull();
  });
});

describe('a part that leans', () => {
  it('stands on a support of its own in the files, with that of the printing program off, and only once it was chosen', async () => {
    // As small as an eye, so that no brace of a shell is worth it.
    const { Manifold: M } = await loadEngine(), g = M.sphere(1, 96).scale([13.5, 13.5, 7]).translate([0, 0, 7]).getMesh();
    const eye = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer, lay = { on: true, stay: [] };
    vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Eye' }, fileName: 'eye.stl', data: eye, recipe: { version: 1, tallMm: 14, turns: 0, cuts: [{ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 7] }, at: null }], names: { '0.2': 'Front', '0.1': 'Back' }, lay } } as never);
    await openKeptModel('kept');
    await quiet();
    expect([now().problem, now().rest]).toEqual([null, []]);
    const before = await files(), lies = layOf(now(), TOP);
    compareGoals(true);
    await vi.waitFor(() => { for (const k of [TOP, LOW]) expect(costNow(now(), k, 'looks'), k).not.toBeNull(); }, { timeout: 100_000 });
    expect(await files()).toEqual(before);
    setGoal('looks');
    // By itself it only lies the way that needs none of ours.
    expect(Object.keys(await files()).sort()).toEqual(['Back', 'Front']);
    setProps(true);
    const got = await files(), laid = holdsNow(now())[TOP]!.goals!.laid.looks!;
    // Exactly made, since it was chosen.
    expect(laid).toMatchObject({ what: 'own', now: { verdict: 'stands' } });
    expect(laid.rough).toBeUndefined();
    expect(laid.support!.positions.length).toBeGreaterThan(100);
    expect(layOf(now(), TOP)).not.toEqual(lies);
    expect(Object.keys(got).sort()).toEqual(['Back', 'Front (own support)']); // the lower one is seen only from below
    expect(run.said.at(-1)).toContain('Front has its own support: turn supports off for it there');
    setGoal('simple');
    expect(await files()).toEqual(before);
    expect(holdsNow(now())[TOP]!.goals!.bare.looks?.what ?? 'nothing').toMatch(/nothing|brim/);
  }, 200_000);
});

describe('the words', () => {
  const mm = (v: number): string => `${Math.round(v)} mm`;
  it('say about what each costs, in the same order', () => {
    const all = together([{ grams: 10.2, marksMm2: 1155, underMm2: 1155, stepsMm2: 1675, heightMm: 150 }, { grams: 3, marksMm2: 0, underMm2: 0, stepsMm2: 200, heightMm: 44 }]);
    expect(costWords(all, mm)).toBe('About 13 g support, 19 cm² wide lines, 150 mm high');
    expect(costWords({ ...all, underMm2: 200 }, mm)).toContain('9.6 cm² marks');
    expect(costWords({ grams: 0.2, marksMm2: 5, underMm2: 5, stepsMm2: 0, heightMm: 20 }, mm)).toBe('Less than 1 g support, 20 mm high');
    // One line of the page has room for 44 letters.
    expect(costLine({ grams: 22.6, marksMm2: 30, underMm2: 0, stepsMm2: 2100, heightMm: 116 }, mm)).toBe('23 g support, 21 cm² rough skin, 116 mm high');
    expect(costLine({ grams: 0.2, marksMm2: 5, underMm2: 5, stepsMm2: 0, heightMm: 20 }, mm)).toBe('<1 g support, 20 mm high');
  });
  it('give a dome its brace to be simple or strong only when it would fall over without', () => {
    const cost = { grams: 0, marksMm2: 0, underMm2: 0, stepsMm2: 900, heightMm: 30 }, goals = { laid: { looks: null, simple: null, strong: null }, bare: { looks: null, simple: null, strong: null }, usual: cost, stands: cost, thin: false, loose: false, dome: true }, way = (levelMm2: number) => ({ worth: true, dome: true, words: '', shows: { levelMm2, marksMm2: 0 }, usual: { levelMm2: 900, marksMm2: 0 }, grams: 5 });
    const known = { goals, tilt: way(700), brace: way(100) };
    expect([domeFor('looks', known), domeFor('simple', known), domeFor('strong', known)]).toEqual(['brace', null, null]);
    expect(domeFor('simple', { ...known, goals: { ...goals, loose: true } })).toBe('brace');
    // When another way gains more, or a support of our own hardly anything, it gets none; and nothing is said before all is known.
    expect(domeFor('looks', { ...known, goals: { ...goals, dome: false } })).toBeNull();
    expect(domeFor('looks', { ...known, brace: way(800) })).toBe('tilt');
    expect(domeFor('looks', { goals, tilt: way(700) })).toBeUndefined();
  });
  it('say which parts lie otherwise, or that nothing does', () => {
    expect(goalWords('looks', ['Shell'], false)).toBe('Fewer wide layer lines and marks where people look: Shell lies differently.');
    expect(goalWords('looks', [], true)).toBe('The same as Simple for these parts.');
    expect(goalWords('strong', ['A', 'B', 'C', 'D'], true)).toBe('Layers run along A, B and 2 more, so their thin places should break less easily.');
    expect(goalWords('strong', [], true)).toContain('already run along');
    // Never a number of what it holds.
    for (const other of [[], ['Tail']]) expect(goalWords('strong', other, true)).not.toMatch(/\d|kg|newton/i);
  });
});

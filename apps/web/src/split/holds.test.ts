/**
 * Supports of our own, from what is chosen to the files that are saved (CX-58): the app's own code with both its workers, run
 * here, on a pebble made here whose upper half is cut off along its widest line, with a hidden hollow the lower half goes into, as a shell is.
 */
import { unzipSync } from 'fflate';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { connect, loadEngine, type TriMesh } from '@charm-studio/mesh';
import type { Tilted } from './holding';
import { braceNotes, domeKinds, domeOptions, ownWay, tiltNotes } from './holdWords';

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
const { chooseJoints, holdsNow, jointKey, layOf, modelLibrary, openKeptModel, quiet, redoModel, saveParts, setPegs, setTilt, supportNow, tiltNow, undoModel, useModel } = await import('./model');

let data: ArrayBuffer;
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), g = M.sphere(1, 96).scale([26, 26, 11]).translate([0, 0, 11]).getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);

const round = Array.from({ length: 96 }, (_, i) => [26 * Math.cos((i * Math.PI) / 48), 26 * Math.sin((i * Math.PI) / 48), 11]);
const cuts = [{ part: '0', loop: { points: round, way: [0, 0, -1] } }], [TOP, LOW] = ['0.1', '0.2'];
const open = async (lay: object, { pegs, big }: { pegs?: object; big?: boolean } = {}): Promise<void> => {
  run.saved.length = run.said.length = 0;
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Pebble' }, fileName: 'pebble.stl', data, recipe: { version: 1, tallMm: big ? 44 : 22, turns: 0, cuts: big ? cuts.map((c) => ({ ...c, loop: { ...c.loop, points: c.loop.points.map((p) => p.map((v) => 2 * v)) } })) : cuts, ...(pegs && { pegs }), names: { [TOP!]: 'Shell', [LOW!]: 'Base' }, lay } } as never);
  await openKeptModel('kept');
  await quiet();
  expect([useModel.getState().problem, useModel.getState().rest]).toEqual([null, []]);
};
/** What is saved: each file by its name, with the volume and the height of what is in it, and whether it lies on the plate. */
const files = async (): Promise<Record<string, { mm3: number; high: number; low: number }>> => {
  run.saved.length = 0;
  await saveParts();
  expect(useModel.getState().problem).toBeNull();
  return Object.fromEntries(Object.entries(unzipSync(run.saved[0]!.bytes)).map(([name, b]) => {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), at = (t: number, c: number): number[] => [0, 1, 2].map((k) => v.getFloat32(84 + 50 * t + 12 + 12 * c + 4 * k, true));
    let mm3 = 0, high = -Infinity, low = Infinity;
    for (let t = 0; t < v.getUint32(80, true); t++) {
      const [p, q, r] = [at(t, 0), at(t, 1), at(t, 2)] as [number[], number[], number[]];
      mm3 += (p[0]! * (q[1]! * r[2]! - q[2]! * r[1]!) - p[1]! * (q[0]! * r[2]! - q[2]! * r[0]!) + p[2]! * (q[0]! * r[1]! - q[1]! * r[0]!)) / 6;
      high = Math.max(high, p[2]!, q[2]!, r[2]!);
      low = Math.min(low, p[2]!, q[2]!, r[2]!);
    }
    return [name.replace('.stl', ''), { mm3, high, low }];
  }));
};

describe('a dome printed tilted, with its own support', () => {
  it('is saved so when it is chosen, even right after opening, and the other half as before', async () => {
    await open({ on: true, stay: [], tilt: { [TOP!]: true } });

    const got = await files(), s = useModel.getState(), t = tiltNow(s, TOP!)!, plain = s.now.parts.find((p) => p.key === TOP)!.volumeMm3;
    expect(Object.keys(got).sort()).toEqual(['Base', 'Shell (own support)']);
    expect(got['Base']!.high).toBeCloseTo(s.ways!.parts[LOW!]!.turned.size[2], 2);
    // All of the part is in it, and its support.
    expect(Math.abs(got['Shell (own support)']!.mm3 - plain - (t.grams! / 1.24) * 1000)).toBeLessThan(5);
    expect(got['Shell (own support)']!.high).toBeGreaterThan(30);
    expect(got['Shell (own support)']!.low).toBeCloseTo(0, 3);
    expect(layOf(s, TOP!)!.size[2]).toBeCloseTo(got['Shell (own support)']!.high, 2);
    expect(run.said.at(-1)).toContain('Shell has its own support: turn supports off for it there.');
    // The support is drawn beside the part, below its lowest places as it lies, with faces that light falls on however many they are.
    // Only a face with no area at all, which is not seen, looks nowhere.
    const { normals, positions: q } = supportNow(s, TOP!)!, dark: number[] = [];
    for (let i = 0; i < normals.length; i += 9) {
      if (Math.abs(Math.hypot(normals[i]!, normals[i + 1]!, normals[i + 2]!) - 1) < 1e-3) continue;
      const [a, b, c, d, e, f] = [3, 4, 5, 6, 7, 8].map((k) => q[i + k]! - q[i + (k % 3)]!) as [number, number, number, number, number, number];
      dark.push(Math.hypot(b * f - c * e, c * d - a * f, a * e - b * d) / 2);
    }
    expect(Math.max(0, ...dark)).toBeLessThan(1e-6);
    expect(dark.length).toBeLessThan(0.01 * (normals.length / 9));
    const { lay } = t, high = (p: Float32Array): number[] => Array.from({ length: p.length / 3 }, (_, i) => lay.turn[2][0] * p[3 * i]! + lay.turn[2][1] * p[3 * i + 1]! + lay.turn[2][2] * p[3 * i + 2]! + lay.move[2]), z = high(supportNow(s, TOP!)!.positions);
    expect(z.reduce((a, b) => Math.min(a, b))).toBeCloseTo(0, 2);
    expect(z.reduce((a, b) => Math.max(a, b))).toBeLessThan(got['Shell (own support)']!.high);
  }, 200_000);

  it('goes back and forth with Undo, and is kept with the split', async () => {
    await vi.waitFor(() => expect(holdsNow(useModel.getState())[LOW!]?.tilt).toBeDefined(), { timeout: 150_000 });
    expect(holdsNow(useModel.getState())[LOW!]!.tilt!.worth).toBe(true);
    setTilt(LOW!, true);
    setTilt(TOP!, false);
    expect(useModel.getState().lay.tilt).toEqual({ [TOP!]: false, [LOW!]: true });
    expect(useModel.getState().now.parts).toHaveLength(2);
    await vi.waitFor(() => expect((run.kept as { lay: object }).lay).toEqual({ on: true, stay: [], tilt: { [TOP!]: false, [LOW!]: true } }), { timeout: 60_000 });
    undoModel();
    expect(useModel.getState().lay.tilt).toEqual({ [TOP!]: true, [LOW!]: true });
    undoModel();
    expect(useModel.getState().lay.tilt).toEqual({ [TOP!]: true });
    redoModel();
    expect(useModel.getState().lay.tilt).toEqual({ [TOP!]: true, [LOW!]: true });
    expect(tiltNow(useModel.getState(), LOW!)).not.toBeNull();
    // The cut before it is taken back as ever.
    undoModel();
    undoModel();
    expect(useModel.getState().now.parts).toHaveLength(1);
  }, 200_000);

  it('leaves a split from before as it was, and still offers it', async () => {
    await open({ on: true, stay: [] });
    const got = await files();
    expect(Object.keys(got).sort()).toEqual(['Base', 'Shell']);
    const { parts } = useModel.getState().ways!, cut = useModel.getState().now.parts;
    for (const [name, key] of [['Shell', TOP!], ['Base', LOW!]] as const) {
      expect(got[name]!.high).toBeCloseTo(parts[key]!.turned.size[2], 2);
      expect(Math.abs(got[name]!.mm3 - cut.find((p) => p.key === key)!.volumeMm3)).toBeLessThan(1); // nothing was added
    }
    await vi.waitFor(() => expect(holdsNow(useModel.getState())[TOP!]?.tilt?.worth).toBe(true), { timeout: 150_000 });
    expect(tiltNow(useModel.getState(), TOP!)).toBeNull();
  }, 200_000);
});

/** What two shapes share, mm3. */
const shared = async (a: TriMesh, b: TriMesh): Promise<number> => {
  const { Manifold: M, Mesh } = await loadEngine(), [x, y] = [a, b].map((m) => { const c = connect({ positions: m.positions, indices: m.indices }); return new M(new Mesh({ numProp: 3, vertProperties: c.positions, triVerts: c.indices })); });
  return x!.intersect(y!).volume();
};

describe('a dome with pins and what is made to hold it', () => {
  it.each([['tilted, with its support', true, 'tilt'], ['standing up, with its brace', 'brace', 'brace']] as const)('is worked out again for the pins as they are now, and never shown or saved from before (%s)', async (_, way, kind) => {
    await open({ on: true, stay: [], tilt: { [TOP!]: way } }, { pegs: { on: true, gapMm: 0.15, layout: 6 }, big: true });
    const key = jointKey(TOP!, LOW!), S = useModel.getState, tilted = async (): Promise<NonNullable<ReturnType<typeof tiltNow>>> => { await quiet(); await vi.waitFor(() => expect(tiltNow(S(), TOP!)).not.toBeNull(), { timeout: 150_000 }); return tiltNow(S(), TOP!)!; };
    chooseJoints({ [key]: { mode: 'pin', count: 2, on: TOP! } });
    // From this moment on there is no support to be shown or saved until it is made anew.
    expect([S().joined, tiltNow(S(), TOP!), supportNow(S(), TOP!)]).toEqual([null, null, null]);
    const before = await tilted(), pins = S().joined!.inner.filter((b) => b.on === TOP!).map((b) => b.shape);
    expect(pins.length).toBeGreaterThan(0);
    const asked = { mode: 'pin' as const, count: 2 as const, on: TOP!, tiltDeg: 20, towardDeg: 0 };
    chooseJoints({ [key]: asked });
    expect([S().joined, tiltNow(S(), TOP!), supportNow(S(), TOP!)]).toEqual([null, null, null]);
    // Saved right away: it waits for the new support.
    const got = await files(), after = await tilted(), leant = S().joined!.inner.filter((b) => b.on === TOP!).map((b) => b.shape);
    expect(S().joined!.joints[0]!.made).toMatchObject({ on: TOP!, ask: { kind: 'pin', count: 2 } });
    expect(S().joined!.joints[0]!.made!.axis).toBeDefined();
    expect([before.kind, after.kind]).toEqual([kind, kind]);
    expect(after.support!.positions).not.toEqual(before.support!.positions);
    for (const pin of leant) expect(await shared(pin, after.support!)).toBeLessThan(0.01);
    // Where some places are not held by it, the slicer's own stays on, and the name does not say it is off.
    const file = got[after.slicerToo ? 'Shell' : 'Shell (own support)']!, plain = S().now.parts.find((p) => p.key === TOP)!.volumeMm3;
    expect(file.low).toBeCloseTo(0, 3);
    expect(file.high).toBeCloseTo(layOf(S(), TOP!)!.size[2], 2);
    // The part, its pins and the new support are in it.
    expect(file.mm3).toBeGreaterThan(plain + (after.grams! / 1.24) * 1000);
    // Undone in one step, with the support for the upright pins again.
    undoModel();
    expect(supportNow(S(), TOP!)).toBeNull();
    const back = await tilted();
    for (const pin of S().joined!.inner.filter((b) => b.on === TOP!)) expect(await shared(pin.shape, back.support!)).toBeLessThan(0.01);
    expect(back.support!.positions).toEqual(before.support!.positions);
  }, 400_000);
});

describe('which way a part lies', () => {
  it('counts its connectors, slanted ones too', async () => {
    await open({ on: true, stay: [] }, { pegs: { on: true, gapMm: 0.15, layout: 6 }, big: true });
    const key = jointKey(TOP!, LOW!), S = useModel.getState, values: string[] = [];
    for (const o of [{ mode: 'off' as const }, { mode: 'pin' as const, count: 2 as const, on: TOP! }, { mode: 'pin' as const, count: 2 as const, on: TOP!, tiltDeg: 40, towardDeg: 0 }]) { chooseJoints({ [key]: o }); await quiet(); values.push(S().ways!.parts[TOP!]!.best.costMm3.toFixed(3)); }
    expect(new Set(values).size).toBe(3);
  }, 200_000);
});

describe('a dome standing up, with a brace', () => {
  it('gets the better of both ways, which is then kept by name', async () => {
    await open({ on: true, stay: [], tilt: { [TOP!]: 'best' } });
    const got = await files(), s = useModel.getState(), { tilt, brace } = holdsNow(s)[TOP!]!, way = s.lay.tilt![TOP!];
    expect(brace!.worth, brace!.words).toBe(true);
    expect(way).toBe(brace!.shows.levelMm2 + brace!.shows.marksMm2 < tilt!.shows.levelMm2 + tilt!.shows.marksMm2 ? 'brace' : true);
    expect(s.past.some((p) => p.lay)).toBe(false); // nothing to undo: nothing else was there before
    expect(got['Shell (own support)']!.high).toBeCloseTo(layOf(s, TOP!)!.size[2], 2);
    await vi.waitFor(() => expect((run.kept as { lay: object }).lay).toEqual({ on: true, stay: [], tilt: { [TOP!]: way } }), { timeout: 60_000 });
  }, 200_000);

  it('is saved with its brace, and opens again as it was', async () => {
    for (let i = 0; i < 2; i++) {
      await open({ on: true, stay: [], tilt: { [TOP!]: 'brace' } });
      const got = await files(), s = useModel.getState(), t = tiltNow(s, TOP!)!, plain = s.now.parts.find((p) => p.key === TOP)!.volumeMm3;
      expect(t.kind).toBe('brace');
      expect(Math.abs(got['Shell (own support)']!.mm3 - plain - (t.grams! / 1.24) * 1000)).toBeLessThan(5);
      expect(got['Shell (own support)']!.low).toBeCloseTo(0, 3);
      expect(got['Shell (own support)']!.high).toBeGreaterThan(45);
      expect(run.said.at(-1)).toContain('Shell has its own support: turn supports off for it there.');
      expect(s.lay.tilt).toEqual({ [TOP!]: 'brace' });
    }
    setTilt(TOP!, true);
    undoModel();
    expect(tiltNow(useModel.getState(), TOP!)!.kind).toBe('brace');
  }, 200_000);
});

describe('the best way up of a dome', () => {
  it('is still looked for when it was asked for while connectors were being placed that then find no room', async () => {
    await open({ on: true, stay: [] });
    const S = useModel.getState, pegs = run.model['pegs']!;
    expect([S().pegs.on, !!S().ways, S().lay.tilt]).toEqual([false, true, undefined]);
    run.model['pegs'] = () => { throw new Error('The connectors have no room here.'); };
    try {
      setPegs({ on: true });
      // Asked for before it is known that they cannot be placed: until then nothing is laid out.
      setTilt(TOP!, 'best');
      await vi.waitFor(() => expect(S().pegProblem).toContain('no room'), { timeout: 20_000 });
      // The parts lie as they did, so the ways up found before still hold: the search for the dome goes on by itself.
      await vi.waitFor(() => { const h = holdsNow(S())[TOP!]; expect([!!h?.tilt, !!h?.brace, S().lay.tilt?.[TOP!] === 'best', S().holding]).toEqual([true, true, false, []]); }, { timeout: 120_000, interval: 200 });
    } finally { run.model['pegs'] = pegs; }
  }, 200_000);
});

describe('the words for the ways of a dome', () => {
  const way = (levelMm2: number, marksMm2: number, level = 381, marks = 222): Tilted => ({ worth: true, dome: true, words: '', shows: { levelMm2, marksMm2 }, usual: { levelMm2: level, marksMm2: marks }, grams: 13 }), tiltOptions = (tilt: Tilted) => domeOptions({ tilt }, 'usual', 45);
  const t = way, brace = { ...way(366, 9), grams: 5.4 }, tilt = way(958, 76);
  it('shows the usual way first, the better of ours, and both of ours once one is chosen', () => {
    expect(domeKinds({ brace, tilt }, 'brace')).toEqual(['usual', 'brace', 'tilt']);
    expect(domeKinds({ brace: way(1200, 9), tilt }, 'tilt')).toEqual(['usual', 'tilt', 'brace']);
    expect(domeKinds({ brace, tilt }, 'usual')).toEqual(['usual', 'brace']);
    expect(domeKinds({ brace: { ...brace, worth: false }, tilt }, 'tilt')).toEqual(['usual', 'tilt']);
    expect(domeKinds({ brace: { ...brace, worth: false }, tilt: { ...tilt, worth: false } }, 'usual')).toEqual([]);
    // Our own support asked for all parts at once, from the Print page.
    expect(ownWay({ brace, tilt })).toBe('brace');
    expect(ownWay({ brace: way(1200, 9), tilt })).toBe(true);
    expect(ownWay({ brace: { ...brace, worth: false }, tilt })).toBe(true);
    expect(ownWay({ tilt: { ...tilt, dome: true } })).toBe('best');
    expect(ownWay({ tilt: { ...tilt, worth: false, dome: false } })).toBe(false);
    expect(domeOptions({ brace, tilt }, 'brace', 45).slice(1)).toEqual([
      { kind: 'brace', name: 'Standing up, with a brace', hint: 'About 3.7 cm² that shows lies nearly level, where layer lines are widest. Its brace leaves marks on about 0.1 cm² that shows. It carries itself, and a thin brace of about 5 g on its hidden side keeps it steady.' },
      { kind: 'tilt', name: 'Tilted 45°, with its own support', hint: 'About 9.6 cm² that shows lies nearly level, where layer lines are widest. Support leaves marks on about 0.8 cm² that shows. The support takes about 13 g of filament.' },
    ]);
  });
  it('says what to do with a brace, that no support is to be added, and what may be less than perfect', () => {
    const notes = braceNotes({ roughEdge: true, looseSpots: 0 }).join(' ');
    expect(notes).toMatch(/snaps off.*Keep the supports of your printing program off for this part.*for this part only.*lowest edge.*a little rougher.*In prints so far it was hard to take off and left rough skin\./);
    expect(notes).not.toMatch(/may sag/);
    expect(braceNotes({ looseSpots: 1 }).join(' ')).toMatch(/A pin.*may sag/);
  });
  it('names each way by what it does better on this part, never by what it does not', () => {
    expect(tiltOptions(t(958, 300, 2691, 100)).map((o) => o.name)).toEqual(['Fewer support marks: the usual way up, with support from your printing program', 'Fewer layer lines: tilted 45°, with its own support']);
    expect(tiltOptions(t(958, 76, 381, 222)).map((o) => o.name)).toEqual(['Fewer layer lines: the usual way up, with support from your printing program', 'Tilted 45°, with its own support']);
    expect(tiltOptions(t(958, 76, 2691, 501)).map((o) => o.name)).toEqual(['The usual way up, with support from your printing program', 'Fewer layer lines: tilted 45°, with its own support']);
    expect(tiltOptions(t(958, 2, 2691, 501))[1]!.hint).toBe('About 9.6 cm² that shows lies nearly level, where layer lines are widest. Support hardly touches what shows. The support takes about 13 g of filament.');
  });
  it('says what to do with the support, and that no print has tested it', () => {
    const notes = tiltNotes({ shows: { levelMm2: 1, marksMm2: 76 }, hiddenMm2: 68 }).join(' ');
    expect(notes).toMatch(/break its support off downward.*comes near 0\.8 cm² that shows.*supports turned off for this part only.*In prints so far it was hard to take off and left rough skin\./);
    expect(tiltNotes({ shows: { levelMm2: 1, marksMm2: 0 }, slicerToo: true })[1]).toContain('Leave the supports of your printing program on');
  });
});

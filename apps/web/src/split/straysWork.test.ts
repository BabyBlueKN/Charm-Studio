/** Places whose colour looks wrong, by the app's own worker (CX-81): Fix changes just what is shown, in the colour that is shown; which are still as they were found; and the step is read back and made again. */
import { beforeAll, expect, it, vi } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { connect, triangleArea, type Vec3 } from '@charm-studio/mesh';
import { slab, sphere } from '../../../../packages/mesh/test/shapes';
import type { MakeAsk } from './readyJob';
import { readySizes } from './readyWords';
import { readRecipe, touchSizes, type CutStep } from './recipe';
import type { ModelWorkerApi } from './worker';

const run = vi.hoisted(() => ({ api: null as unknown }));
vi.mock('comlink', () => ({ expose: (jobs: unknown) => { run.api = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, /* The worker beside it that makes a model ready runs here too. */ wrap: () => ({ make: async (ask: MakeAsk) => (await import('./readyJob')).makeJob(ask) }) }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { terminate(): void { /* it does not run apart */ } });
await import('./worker');
const api = run.api as ModelWorkerApi, sizes = touchSizes();

const R = 20, spot = (turn: number, up: number): Vec3 => [R * Math.cos(up) * Math.cos(turn), R * Math.cos(up) * Math.sin(turn), R * Math.sin(up)], off = (c: Vec3, q: Vec3): number => R * Math.acos(Math.min(1, (c[0] * q[0] + c[1] * q[1] + c[2] * q[2]) / (Math.hypot(...c) * R)));
const A = spot(1, 0.6), B = spot(3, 0.3);
beforeAll(async () => {
  // A ball, brown above and yellow below, with two yellow patches on the brown.
  const { positions: p, indices: x } = connect(sphere(R, 80)), points: string[] = [], faces: string[] = [];
  for (let t = 0; t < x.length / 3; t++) {
    const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!) as Vec3), c = [0, 1, 2].map((a) => (q[0]![a]! + q[1]![a]! + q[2]![a]!) / 3) as Vec3, rgb = c[2] < -5 || off(c, A) < 2.5 || off(c, B) < 3 ? [245, 205, 90] : [92, 45, 32];
    for (const v of q) points.push(`v ${v.join(' ')} ${rgb.map((k) => k / 255).join(' ')}`);
    faces.push(`f ${3 * t + 1} ${3 * t + 2} ${3 * t + 3}`);
  }
  await api.open('ball.obj', new TextEncoder().encode([...points, ...faces].join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
}, 60_000);

it('changes just what is lit up, in the colour of the swatch, and knows which suggestions still hold', async () => {
  const found = await api.touchStrays('0', sizes, D.strays, D.faults, D.oneColour), ids = found.map((f) => f.id);
  expect(found).toHaveLength(2);
  expect(api.touchStill('0', ids)).toEqual(ids);
  const [first, second] = found as [typeof found[0], typeof found[0]];
  const step = { part: '0', touch: { marks: [first.mark], sizes } } as CutStep;
  // As it is kept in a design.
  const back = readRecipe(JSON.parse(JSON.stringify({ version: 1, tallMm: 100, turns: 0, names: {}, cuts: [step] })))!.cuts[0] as typeof step & { touch: { marks: typeof first.mark[] } };
  expect(back).toEqual(step);
  const { part } = await api.touch('0', back.touch.marks, sizes), lit = (first.shape as { positions: Float32Array; indices: Uint32Array }), mm2 = (m: { positions: Float32Array; indices: Uint32Array }): number => { let n = 0; for (let t = 0; t < m.indices.length / 3; t++) n += triangleArea(m.positions, m.indices, t); return n; };
  expect(mm2(lit)).toBeGreaterThan(5);
  // The one that was put right is gone, the other holds; painted by hand, that one goes too.
  expect(api.touchStill(part!.key, ids)).toEqual([second.id]);
  const left = await api.touchStrays(part!.key, sizes, D.strays, D.faults, D.oneColour);
  expect(left).toHaveLength(1);
  const hand = await api.touch('0', [first.mark, { lines: [[left[0]!.at]] }], sizes, part!.key);
  expect(hand.part).not.toBeNull();
  expect(api.touchStill(hand.part!.key, [left[0]!.id])).toEqual([]);
  expect(first.to).toBe('#5c2d20');
}, 60_000);

it('offers a small part in one colour, with a picture of before and after, and makes just that part so', async () => {
  // A cream ball beside a purple one, whose purple fades out on it.
  const points: string[] = [], faces: string[] = [], at: Vec3 = [40, 0, 0], small = 6, CREAM = [248, 214, 196], PURPLE = [184, 141, 217];
  for (const [r, m] of [[20, [0, 0, 0]], [small, at]] as [number, Vec3][]) {
    const { positions: p, indices: x } = connect(sphere(r, 60));
    for (let t = 0; t < x.length / 3; t++) {
      const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!) as Vec3), c = [0, 1, 2].map((a) => (q[0]![a]! + q[1]![a]! + q[2]![a]!) / (3 * r)) as Vec3, from = small * Math.acos(Math.min(1, -c[1] / Math.hypot(...c))), w = r === small ? Math.max(0, Math.min(1, (from - 2.2) / 1.5)) : 0;
      for (const v of q) points.push(`v ${v.map((n, k) => n + m[k]!).join(' ')} ${PURPLE.map((n, k) => Math.round(n + w * (CREAM[k]! - n)) / 255).join(' ')}`);
      const i = points.length - 2;
      faces.push(`f ${i} ${i + 1} ${i + 2}`);
    }
  }
  await api.open('shoe.obj', new TextEncoder().encode([...points, ...faces].join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  const found = await api.touchStrays('0', sizes, D.strays, D.faults, D.oneColour), [offer] = found;
  expect(found).toHaveLength(1);
  const { before, after } = offer!.part!, dots = (p: typeof before): Set<string> => { const out = new Set<string>(); for (let i = 0; i < p.data.length; i += 4) if (p.data[i + 3]) { const [r, , b] = p.data.subarray(i, i + 3) as unknown as [number, number, number]; out.add(b > r ? 'purple' : 'cream'); } return out; };
  expect([...dots(before)].sort()).toEqual(['cream', 'purple']);
  expect([...dots(after)]).toEqual(['cream']);
  const { part } = await api.touch('0', [offer!.mark], sizes);
  expect(await api.touchStrays(part!.key, sizes, D.strays, D.faults, D.oneColour)).toEqual([]);
}, 60_000);

it('takes a soft shadow out of its fold and can put it back; a belt painted into a groove stays and is offered with a picture of both (CX-85)', async () => {
  const YELLOW = [254, 208, 88], BROWN = [150, 107, 22], BLUE = [40, 90, 200], fold = (x: number, at: number): number => 0.5 * Math.exp(-(((x - at) / 0.45) ** 2)), { positions: p, indices: x } = connect(slab((q) => fold(q, 7) + fold(q, 17))), points: string[] = [], faces: string[] = [];
  for (let t = 0; t < x.length / 3; t++) {
    const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!) as Vec3), c = [0, 1, 2].map((a) => (q[0]![a]! + q[1]![a]! + q[2]![a]!) / 3) as Vec3, w = Math.min(1, Math.max(0, Math.abs(c[0] - 7) - 0.1) / 0.6);
    const rgb = c[2] < 5 ? BLUE : Math.abs(c[1] - 12) > 11 ? YELLOW : Math.abs(c[0] - 17) < 0.46 ? BROWN : BROWN.map((v, k) => Math.round(v + w * (YELLOW[k]! - v)));
    for (const v of q) points.push(`v ${v.join(' ')} ${rgb.map((k) => k / 255).join(' ')}`);
    faces.push(`f ${3 * t + 1} ${3 * t + 2} ${3 * t + 3}`);
  }
  await api.open('plate.obj', new TextEncoder().encode([...points, ...faces].join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  const made = (await api.makeReady('0', { jobs: ['colours'], sizes: readySizes(), done: undefined as never }))!, shadows = made.done.colours!.shadows!, key = made.part!.key, shade = { sizes: D.colourLines.shadows, ...D.shadowOffer };
  expect(shadows).toHaveLength(1);
  const found = await api.touchStrays(key, sizes, D.strays, D.faults, D.oneColour, shade), taken = await api.touchTaken(key, shadows, sizes), dark = found.filter((f) => f.is === 'shadow');
  const brown = ({ data }: { data: Uint8ClampedArray }): number => { let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i + 3] && data[i + 2]! < 0.27 * data[i]!) n++; return n; };
  expect([dark.length, taken.length, taken[0]!.is]).toEqual([1, 1, 'taken']);
  // The belt lies 10 mm beside the shadow.
  expect(dark[0]!.at[0] - taken[0]!.at[0]).toBeCloseTo(10, 0);
  expect(brown(dark[0]!.part!.before)).toBeGreaterThan(5 * brown(dark[0]!.part!.after) + 50);
  expect(brown(taken[0]!.part!.after)).toBeGreaterThan(5 * brown(taken[0]!.part!.before) + 50);
  const { part } = await api.touch(key, [taken[0]!.mark], sizes);
  expect(await api.touchTaken(part!.key, shadows, sizes)).toEqual([]);
}, 60_000);

it('offers a small dark button, and does not take two eyes for spots (CX-86)', async () => {
  const points: string[] = [], faces: string[] = [], { positions: p, indices: x } = connect(sphere(R, 120)), button = spot(1, 0.6), eyes = [spot(3, 0.3), spot(3.3, 0.3)];
  for (let t = 0; t < x.length / 3; t++) {
    const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!) as Vec3), c = [0, 1, 2].map((a) => (q[0]![a]! + q[1]![a]! + q[2]![a]!) / 3) as Vec3, rgb = c[2] < -18 || [...eyes, button].some((s, i) => off(c, s) < (i < 2 ? 0.35 : 0.5)) ? [20, 20, 20] : [250, 210, 60];
    for (const v of q) points.push(`v ${v.join(' ')} ${rgb.map((k) => k / 255).join(' ')}`);
    faces.push(`f ${3 * t + 1} ${3 * t + 2} ${3 * t + 3}`);
  }
  await api.open('spots.obj', new TextEncoder().encode([...points, ...faces].join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  const { dotMm2, thinMm, details } = D.colourLines, spots = { dotMm2: 2, thinMm, details, ...D.smallSpots }, found = (await api.touchStrays('0', sizes, D.strays, D.faults, D.oneColour, undefined, spots)).filter((s) => s.is === 'small');
  expect(dotMm2).toBe(0.5);
  expect(found).toHaveLength(1);
  expect([found[0]!.hex, found[0]!.to]).toEqual(['#141414', '#fad23c']);
  expect(off(button, found[0]!.at)).toBeLessThan(0.6);
  expect(found[0]!.part!.before.data).not.toEqual(found[0]!.part!.after.data);
  const { part } = await api.touch('0', [found[0]!.mark], sizes);
  expect((await api.touchStrays(part!.key, sizes, D.strays, D.faults, D.oneColour, undefined, spots)).filter((s) => s.is === 'small')).toEqual([]);
}, 60_000);

it('a Fill that changes nothing says so, and one that a design was kept with is made again as it was (CX-86)', async () => {
  // A yellow ball beside a small black one.
  const points: string[] = [], faces: string[] = [];
  for (const [r, m, rgb] of [[R, 0, [250, 210, 60]], [6, 40, [20, 20, 20]]] as [number, number, number[]][]) {
    const { positions: p, indices: x } = connect(sphere(r, 40));
    for (let t = 0; t < x.length; t += 3) {
      for (let k = 0; k < 3; k++) { const v = 3 * x[t + k]!; points.push(`v ${p[v]! + m} ${p[v + 1]} ${p[v + 2]} ${rgb.map((c) => c / 255).join(' ')}`); }
      faces.push(`f ${points.length - 2} ${points.length - 1} ${points.length}`);
    }
  }
  await api.open('two.obj', new TextEncoder().encode([...points, ...faces].join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  const fillWith = (to: number): Parameters<typeof api.touch>[1] => [{ lines: [[spot(5, 0.2)]], fill: D.fill.depthsMm[D.fill.usual]!, to }], black = faces.length - 1;
  expect(await api.touch('0', fillWith(0), sizes, undefined, undefined, true)).toMatchObject({ part: null, why: 'same' });
  expect((await api.touch('0', fillWith(0), sizes)).part).not.toBeNull();
  expect((await api.touch('0', fillWith(black), sizes, undefined, undefined, true)).part).not.toBeNull();
}, 60_000);

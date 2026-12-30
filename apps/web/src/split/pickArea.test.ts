/** Put right before it is cut: the sizes round a click, what a brush painted, and what was clicked to stay behind, on a painted figure made here. */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadEngine, packChoice, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { DOLL_PARTS, makeDoll } from '../../../../packages/mesh/test/doll';
import { PickJob, type PickAsk, type PickStroke } from './pickJob';
import { maskOf } from './planShape';

let mesh: TriMesh & { source: Int32Array }, truth: ArrayLike<number>, rgb: Uint8Array, job: PickJob;
beforeAll(async () => {
  const doll = makeDoll(await loadEngine(), 'tall', { edgeMm: 1.3 });
  ({ truth, rgb } = doll);
  mesh = { ...doll.mesh, source: Int32Array.from({ length: doll.truth.length }, (_, t) => t) };
  job = new PickJob(mesh, rgb);
}, 120_000);
const mid = (t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + mesh.positions[3 * mesh.indices[3 * t + c]! + k]!, 0) / 3) as Vec3;
const facing = (t: number): Vec3 => {
  const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((i) => mesh.positions[3 * mesh.indices[3 * t + k]! + i]!)) as [Vec3, Vec3, Vec3], u = b.map((v, i) => v - a[i]!), v = c.map((q, i) => q - a[i]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n) || 1;
  return n.map((q) => q / l) as Vec3;
};
/** The triangle of a part that lies in the middle of it. */
const inside = (part: (typeof DOLL_PARTS)[number]): number => {
  const mine = Array.from(truth).flatMap((k, t) => (k === DOLL_PARTS.indexOf(part) ? [t] : [])), at = [0, 1, 2].map((k) => mine.reduce((s, t) => s + mid(t)[k]!, 0) / mine.length);
  return mine.reduce((a, b) => (Math.hypot(...mid(b).map((v, k) => v - at[k]!)) < Math.hypot(...mid(a).map((v, k) => v - at[k]!)) ? b : a));
};
/** One dab straight onto a triangle. */
const dab = (t: number, add: boolean, radiusMm = 3, settle = false): PickStroke => { const m = mid(t), n = facing(t); return { eye: m.map((v, k) => v + 60 * n[k]!) as Vec3, ways: [n.map((v) => -v) as Vec3], radiusMm, add, settle }; };
const on = (ask: PickAsk, of = job): Uint8Array => maskOf(mesh, of.object(ask));
const click = (t: number, size?: number): PickAsk['points'][number] => ({ triangle: t, out: false, ...(size !== undefined && { size }) });
const count = (a: Uint8Array): number => a.reduce((s, v) => s + v, 0);

describe('the size of a clicked part', () => {
  it('starts at what the click takes, and grows from groove to groove', () => {
    const t = inside('sleeve left'), first = job.pick({ points: [click(t)], strokes: [] });
    expect(first.areas[0]!.name).toBe('Left sleeve');
    expect(first.size!.of).toBeGreaterThan(2);
    const sizes = Array.from({ length: first.size!.of }, (_, i) => count(on({ points: [click(t, i)], strokes: [] })));
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(new Set(sizes).size).toBe(sizes.length);
    expect(sizes[first.size!.at]).toBe(count(on({ points: [click(t)], strokes: [] })));
    // How large it is, and the edge it is cut along, are there with it.
    expect(first.box!.max.every((v, k) => v > first.box!.min[k]!)).toBe(true);
    expect(first.loop!.length).toBeGreaterThan(10);
  });
});

describe('painted by hand', () => {
  it('skin that was painted on or off stays, whatever size is chosen and whatever is clicked to stay behind', () => {
    const t = inside('sleeve left'), skirt = inside('skirt'), points = [click(t)], base = on({ points, strokes: [] });
    // Painted on: beside it, on the skirt. Painted off: a place on the sleeve that is not the one that was clicked.
    const far = Array.from(base).flatMap((v, i) => (v ? [i] : [])).reduce((a, b) => (Math.hypot(...mid(b).map((v, k) => v - mid(t)[k]!)) > Math.hypot(...mid(a).map((v, k) => v - mid(t)[k]!)) ? b : a));
    const more = job.stroke({ points, strokes: [] }, dab(skirt, true))!, less = job.stroke({ points, strokes: [more] }, dab(far, false, 2))!, strokes = [more, less];
    expect(more.more.length).toBeGreaterThan(5);
    expect(less.less.length).toBeGreaterThan(5);
    const holds = (ask: PickAsk): void => { const now = on(ask); expect(more.more.every((q) => now[q] === 1)).toBe(true); expect(less.less.every((q) => now[q] === 0)).toBe(true); };
    holds({ points, strokes });
    const { of } = job.pick({ points, strokes }).size!;
    for (let size = 0; size < of; size++) holds({ points: [click(t, size)], strokes });
    // The second click, which would take the skirt away.
    const other = Array.from(truth).findIndex((k, q) => k === DOLL_PARTS.indexOf('skirt') && !more.more.includes(q));
    holds({ points: [click(t, of - 1), { triangle: other, out: true }], strokes });
    expect(on({ points: [click(t, of - 1), { triangle: other, out: true }], strokes })[other]).toBe(0);
  });
  it('a later stroke goes over an earlier one, and without its stroke all is as before', () => {
    const t = inside('sleeve left'), skirt = inside('skirt'), points = [click(t)], more = job.stroke({ points, strokes: [] }, dab(skirt, true))!, off = job.stroke({ points, strokes: [more] }, dab(skirt, false, 4))!;
    expect(on({ points, strokes: [more] })[skirt]).toBe(1);
    expect(on({ points, strokes: [more, off] })[skirt]).toBe(0);
    expect(on({ points, strokes: [] })).toEqual(on({ points, strokes: [] }));
  });
  it('a stroke alone makes a part, one beside the model or that leaves nothing makes none', () => {
    const skirt = inside('skirt'), alone = job.stroke({ points: [], strokes: [] }, dab(skirt, true, 5))!, shown = job.pick({ points: [], strokes: [alone] });
    expect(shown.areas).toHaveLength(1);
    expect(shown.loop!.length).toBeGreaterThan(5);
    expect(job.stroke({ points: [], strokes: [] }, { ...dab(skirt, true), eye: [900, 900, 900], ways: [[1, 0, 0]] })).toBeNull();
    expect(job.stroke({ points: [], strokes: [alone] }, dab(skirt, false, 40))).toBeNull();
  });
});

describe('in a plan, and on a part by itself', () => {
  it('only the part that is clicked is divided', () => {
    const mine = new PickJob(mesh, rgb), t = inside('sleeve left'), left = mid(t)[0] > 0, half = Uint8Array.from(truth, (_, q) => (mid(q)[2] > mid(t)[2] === true && mid(q)[0] > 0 === left ? 1 : 0));
    half[t] = 1;
    mine.inPlan([packChoice(mesh, half)]);
    const plan = maskOf(mesh, packChoice(mesh, half)), { size } = mine.pick({ points: [click(t)], strokes: [] });
    for (let i = 0; i < (size?.of ?? 1); i++) expect(on({ points: [click(t, i)], strokes: [] }, mine).every((v, q) => !v || plan[q] === 1)).toBe(true);
    // All of the part would divide nothing.
    expect(count(on({ points: [click(t)], strokes: [] }, mine))).toBeLessThan(0.95 * count(plan));
    mine.inPlan(null);
    expect(on({ points: [click(t)], strokes: [] }, mine)).toEqual(on({ points: [click(t)], strokes: [] }));
  });
});
/** Look inside is on: what lies nearer to the eye than 4 mm behind the skin is cut away. `cut` is what the view hands to every other brush. */
it('the brush of Click a part leaves alone what is cut away', () => {
  const t = inside('sleeve left'), skirt = inside('skirt'), m = mid(skirt), n = facing(skirt), points = [click(t)];
  const cut = [-n[0], -n[1], -n[2], m[0] * n[0] + m[1] * n[1] + m[2] * n[2] - 4];
  const away = (q: number): boolean => { const c = mid(q); return cut[0]! * c[0] + cut[1]! * c[1] + cut[2]! * c[2] + cut[3]! < 0; };
  const got = job.stroke({ points, strokes: [] }, { ...dab(skirt, true), cut } as never), list = [...(got?.more ?? [])];
  expect(`${list.filter(away).length} of ${list.length} painted triangles lie in what is cut away`).toMatch(/^0 of/);
});

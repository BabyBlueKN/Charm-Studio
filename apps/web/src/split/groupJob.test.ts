/** Parts of a plan made one, taken apart again and divided, on a made-up doll: what is asked for happens, and no other part gets or loses skin. */
import { beforeAll, describe, expect, it } from 'vitest';
import { figureParts, loadEngine, neighboursOf, ownersOf, packChoice, paletteOf, triangleArea, unpackChoice, withoutSpecks, type Vec3 } from '@charm-studio/mesh';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { makeDoll, type Doll } from '../../../../packages/mesh/test/doll';
import { everyColour } from './everyColour';
import { acrossObjects, Apart, byColour, groupObjects, ungroupObjects } from './groupJob';
import { knowGroup, planAt, type HadPart, type ShapeItem, type ShapePlan } from './shapeLevels';
import { shapeFigure } from './shapePlan';

type Rgb = [number, number, number];
let doll: Doll, plan: ShapePlan, every: ShapePlan, items: ShapeItem[], objects: string[];
beforeAll(async () => {
  doll = makeDoll(await loadEngine(), 'tall', { edgeMm: 1.3 });
  const { mesh, rgb } = doll, pal = paletteOf(mesh, rgb, D.filaments.most, D.manyColours.paletteOne), colours = pal.colours.map((c) => c.rgb), own = (t: number): Rgb => [rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!];
  const near = Int32Array.from(neighboursOf(mesh.indices, mesh.positions.length / 3)), fine = figureParts(mesh, withoutSpecks(mesh, pal.of, D.project.leastPatchMm2), colours, own, D.manyColours, near)!, figure = shapeFigure(mesh, near, fine, colours, own, [0, -1, 0], D.shapeParts, D.manyColours);
  plan = { figure, mesh, shown: mesh, shownOf: () => figure.of, colours, pack: (on) => packChoice(mesh, on), connector: () => 'peg', sizes: D.shapeParts, groove: D.manyColours.groove, many: D.manyColours, made: new Map(), pieces: new Map() };
  const all = everyColour(mesh, near, figure, colours, D.shapeParts.every, D.shapeParts, D.manyColours);
  every = { ...plan, figure: all, shownOf: () => all.of, made: new Map(), pieces: new Map() };
  items = planAt(plan, figure.natural).items;
  objects = items.map((i) => i.object);
}, 240_000);
const G = D.planGroup;
const owners = (list: readonly string[]): Int32Array => ownersOf(list.map((o) => (o ? unpackChoice(doll.mesh, o) : null)), doll.truth.length);
const at = (name: string): number => { const i = items.findIndex((q) => q.name === name); if (i < 0) throw new Error(`${name}: ${items.map((q) => q.name).join()}`); return i; };
const mm2 = (has: (t: number) => boolean): number => { let a = 0; for (let t = 0; t < doll.truth.length; t++) if (has(t)) a += triangleArea(doll.mesh.positions, doll.mesh.indices, t); return a; };
/** Every triangle is seen on the same part as before, but for those of `free`, which are on one of `now`. */
function othersStay(was: Int32Array, is: Int32Array, name: (i: number) => number, free: readonly number[], now: readonly number[]): void {
  let wrong = 0;
  was.forEach((o, t) => { if (free.includes(o) ? !now.includes(is[t]!) : is[t] !== name(o)) wrong++; });
  expect(wrong).toBe(0);
}
const had = (list: readonly string[]): HadPart[] => list.map((object) => ({ object, keep: false, off: false }));

describe('parts made one', () => {
  it.each([['Hair', 'Face'], ['Face', 'Left eye'], ['Face', 'Left eye', 'Right eye'], ['Hair', 'Face', 'Bodice']])('has the skin of all of them: %s, %s', (...names: string[]) => {
    const its = names.filter(Boolean).map(at), r = groupObjects(doll.mesh, objects, its, G);
    expect(its).toContain(r.at);
    expect(r.objects.filter((o, i) => !o && objects[i])).toHaveLength(its.length - 1);
    othersStay(owners(objects), owners(r.objects), (i) => i, its, [r.at]);
  });
  it('is not made of parts that do not touch, and says which', () => {
    try { groupObjects(doll.mesh, objects, [at('Left sleeve'), at('Right sleeve')], G); expect.unreachable(); } catch (e) { expect(e).toBeInstanceOf(Apart); expect((e as Apart).apart).toHaveLength(1); }
  });
  it('comes apart into exactly the parts from before', () => {
    const its = [at('Hair'), at('Face')], r = groupObjects(doll.mesh, objects, its, G), order = objects.map((_, i) => (its.includes(i) ? -1 - its.indexOf(i) : i));
    expect(ungroupObjects(doll.mesh, r.objects, r.at, order, objects)).toEqual(objects);
  });
  it('comes apart with what it got and lost since, and takes nothing of the others', () => {
    const its = [at('Hair'), at('Face')], r = groupObjects(doll.mesh, objects, its, G), b = at('Bodice'), seen = owners(r.objects), top = unpackChoice(doll.mesh, objects[b]!), on = unpackChoice(doll.mesh, r.objects[r.at]!), z = (t: number): number => doll.mesh.positions[3 * doll.mesh.indices[3 * t]! + 2]!;
    let high = -Infinity;
    seen.forEach((o, t) => { if (o === b) high = Math.max(high, z(t)); });
    // The upper edge of the bodice was given to the group.
    seen.forEach((o, t) => { if (o === b && z(t) > high - 4) { top[t] = 0; on[t] = 1; } });
    const now = r.objects.slice();
    now[b] = packChoice(doll.mesh, top); now[r.at] = packChoice(doll.mesh, on);
    const order = objects.map((_, i) => (its.includes(i) ? -1 - its.indexOf(i) : i)), back = ungroupObjects(doll.mesh, now, r.at, order, now.map((o, i) => (its.includes(i) ? objects[i]! : o)));
    othersStay(owners(now), owners(back), (i) => i, [r.at], its);
  });
  it('stays one with more and with fewer parts', () => {
    const its = [at('Hair'), at('Face')], r = groupObjects(doll.mesh, objects, its, G), list = r.objects.filter(Boolean), k = list.indexOf(r.objects[r.at]!);
    knowGroup(plan, r.objects[r.at]!, its.map((i) => objects[i]!));
    const known = list.map((object, i) => ({ object, keep: i === k, off: false }));
    for (const n of [2, 6, 14, plan.figure.most]) { const { items: now } = planAt(plan, n, known); expect(now.find((i) => i.had === k)?.object).toBe(r.objects[r.at]); expect(now.some((i) => i.object === objects[at('Hair')])).toBe(false); }
  });
});

describe('one part divided', () => {
  const box = (i: number): { mid: Vec3; lo: Vec3; hi: Vec3 } => { const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity], p = doll.mesh.positions; owners(objects).forEach((o, t) => { if (o === i) for (let k = 0; k < 3; k++) { const v = 3 * doll.mesh.indices[3 * t + k]!; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, p[v + a]!); hi[a] = Math.max(hi[a]!, p[v + a]!); } } }); return { lo, hi, mid: lo.map((v, a) => (v + hi[a]!) / 2) as Vec3 }; };
  it('along a straight line and along a bent one, in two, and touches no other', () => {
    const b = at('Bodice'), { lo, hi, mid } = box(b), z = mid[2];
    for (const line of [[[lo[0] - 5, 0, z], [hi[0] + 5, 0, z]], [[lo[0] - 5, 0, z], [mid[0], 0, z + 3], [hi[0] + 5, 0, z]]] as Vec3[][]) {
      const two = acrossObjects(doll.mesh, objects, b, line, [0, 1, 0], G)!, list = objects.flatMap((o, i) => (i === b ? two : [o]));
      expect(two).toHaveLength(2);
      othersStay(owners(objects), owners(list), (i) => (i > b ? i + 1 : i), [b], [b, b + 1]);
      const now = owners(list), [a, c] = [mm2((t) => now[t] === b), mm2((t) => now[t] === b + 1)];
      expect(a).toBeLessThanOrEqual(c);
      expect(a).toBeGreaterThan(20);
    }
  });
  it('gives nothing for a line beside the part, and one part more for the body', () => {
    const b = at('Bodice'), { lo, hi } = box(b);
    expect(acrossObjects(doll.mesh, objects, b, [[lo[0] - 5, 0, hi[2] + 20], [hi[0] + 5, 0, hi[2] + 20]], [0, 1, 0], G)).toBeNull();
    const { lo: l, hi: h, mid } = box(-1), one = acrossObjects(doll.mesh, objects, -1, [[l[0] - 5, 0, mid[2]], [h[0] + 5, 0, mid[2]]], [0, 1, 0], G)!;
    expect(one).toHaveLength(1);
    othersStay(owners(objects), owners([...objects, ...one]), (i) => i, [-1], [-1, objects.length]);
  });
  it('by colour: every colour that can be printed, and no other part changes', () => {
    items.forEach((_, k) => {
      const { items: got, narrow } = byColour(every, had(objects), k, G);
      if (narrow) expect(narrow.mm).toBeLessThanOrEqual(G.narrowMm);
      if (!got.length) return;
      expect(got.length).toBeGreaterThan(1);
      const list = objects.flatMap((o, i) => (i === k ? got.map((g) => g.object) : [o]));
      othersStay(owners(objects), owners(list), (i) => (i > k ? i + got.length - 1 : i), [k], got.map((_g, i) => k + i));
      const now = owners(list);
      got.forEach((_g, i) => expect(mm2((t) => now[t] === k + i)).toBeGreaterThan(G.leastMm2 / 2));
    });
    // The hair and the face made one have at least two colours again.
    const its = [at('Hair'), at('Face')], r = groupObjects(doll.mesh, objects, its, G), list = r.objects.filter(Boolean), k = list.indexOf(r.objects[r.at]!), { items: got } = byColour(every, had(list), k, G);
    expect(got.length).toBeGreaterThan(1);
    othersStay(owners(list), owners(list.flatMap((o, i) => (i === k ? got.map((g) => g.object) : [o]))), (i) => (i > k ? i + got.length - 1 : i), [k], got.map((_g, i) => k + i));
  });
});

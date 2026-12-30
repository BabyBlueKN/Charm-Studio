/** Parts of a plan made one, taken apart again and divided, on a made-up doll: what is asked for happens, and no other part gets or loses skin. */
import { beforeAll, describe, expect, it } from 'vitest';
import { figureParts, loadEngine, neighboursOf, ownersOf, packChoice, paletteOf, triangleArea, unpackChoice, withoutSpecks, type Vec3 } from '@charm-studio/mesh';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { makeDoll, type Doll } from '../../../../packages/mesh/test/doll';
import { everyColour } from './everyColour';
import { acrossObjects, Apart, asOne, byColour, groupObjects, scrapsTo, ungroupObjects, type GroupSizes } from './groupJob';
import { knowRows, planAt, planFurther, type HadPart, type ShapeItem, type ShapePlan } from './shapeLevels';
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
const G: GroupSizes = D.planGroup;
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
  it('names what lies between them, which makes them one when it goes along', () => {
    const its = [at('Left sleeve'), at('Right sleeve')], between = (list: number[], sizes = G): number[] => { try { groupObjects(doll.mesh, objects, list, sizes); return []; } catch (e) { return (e as Apart).between; } }, take = between(its);
    expect(take.map((i) => items[i]!.name)).toEqual(['Arms']);
    expect(groupObjects(doll.mesh, objects, [...its, ...take], G).mm2).toHaveLength(3);
    // Never more than so many.
    expect(between(its, { ...G, mostBetween: 0 })).toEqual([]);
    // Two things that have to go along, each only once.
    const far = [at('Hair'), at('Left sleeve'), at('Right sleeve')], more = between(far, { ...G, mostBetween: 5 });
    expect(more.length).toBeGreaterThan(1);
    expect(new Set(more).size).toBe(more.length);
    expect(() => groupObjects(doll.mesh, objects, [...far, ...more], G)).not.toThrow();
    expect(between(far, { ...G, mostBetween: 1 })).toEqual([]);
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
    knowRows(plan, r.objects);
    expect(plan.pieces.has(r.objects[r.at]!)).toBe(true);
    const known = list.map((object, i) => ({ object, keep: i === k, off: false }));
    for (const n of [2, 6, 14, plan.figure.most]) { const { items: now } = planAt(plan, n, known); expect(now.find((i) => i.had === k)?.object).toBe(r.objects[r.at]); expect(now.some((i) => i.object === objects[at('Hair')])).toBe(false); }
  });
});

describe('a part changed by hand, with other numbers of parts', () => {
  const middle = (t: number, a: number): number => [0, 1, 2].reduce((s, k) => s + doll.mesh.positions[3 * doll.mesh.indices[3 * t + k]! + a]!, 0) / 3;
  const ends = (i: number, a: number): [number, number] => { const v = [...owners(objects)].flatMap((o, t) => (o === i ? [middle(t, a)] : [])); return [v.reduce((x, y) => Math.min(x, y)), v.reduce((x, y) => Math.max(x, y))]; };
  /** The list after a line straight across a part, and after a brush took some triangles off it: by name, with what was changed. */
  const across = (name: string): { list: string[]; hand: number[] } => {
    const k = at(name), [x0, x1] = ends(k, 0), [z0, z1] = ends(k, 2), z = (z0 + z1) / 2, two = acrossObjects(doll.mesh, objects, k, [[x0 - 5, 0, z], [x1 + 5, 0, z]], [0, 1, 0], G)!;
    return { list: objects.flatMap((o, i) => (i === k ? two : [o])), hand: [k, k + 1] };
  };
  const brushed = (name: string): { list: string[]; hand: number[] } => {
    const k = at(name), on = unpackChoice(doll.mesh, objects[k]!), seen = owners(objects);
    let n = 0;
    on.forEach((v, t) => { if (v && seen[t] === k && n < 5) { on[t] = 0; n++; } });
    return { list: objects.map((o, i) => (i === k ? packChoice(doll.mesh, on) : o)), hand: [k] };
  };
  it.each([['a line', 'Face'], ['a line', 'Hair'], ['a line', 'Bodice'], ['the brush', 'Face'], ['the brush', 'Hair'], ['the brush', 'Bodice']])('after %s on %s no row vanishes or loses skin', (how, name) => {
    const { list, hand } = how === 'a line' ? across(name) : brushed(name), seen = owners(list), known = list.map((object, i) => ({ object, keep: hand.includes(i), off: false })), eyes = ['Left eye', 'Right eye'].map((e) => list.indexOf(objects[at(e)]!));
    for (let n = 2; n <= plan.figure.most + 2; n++) {
      const { items: now } = planAt(plan, n, known), is = owners(now.map((i) => i.object));
      // What was changed by hand has exactly the skin it had, or with fewer parts also what joined it.
      for (const i of hand) { const k = now.findIndex((q) => q.had === i); expect(k, `${n}`).toBeGreaterThanOrEqual(0); expect(mm2((t) => seen[t] === i && is[t] !== k), `${n}`).toBe(0); if (n > list.length) expect(mm2((t) => seen[t] !== i && is[t] === k), `${n}`).toBe(0); }
      now.forEach((_q, k) => expect(mm2((t) => is[t] === k), `${n}: ${now[k]!.name}`).toBeGreaterThan(0));
      if (n <= list.length) continue;
      for (const e of eyes) { const on = new Set([...is].filter((_o, t) => seen[t] === e)); expect([...on].some((k) => k < 0 || hand.includes(now[k]!.had ?? -1)), `${n}`).toBe(false); }
    }
  });
  it('keeps the eyes that were renamed or locked as well', () => {
    const { list, hand } = across('Face'), eye = list.indexOf(objects[at('Left eye')]!), { items: now } = planAt(plan, list.length + 2, list.map((object, i) => ({ object, keep: hand.includes(i) || i === eye, off: false }))), k = now.findIndex((i) => i.had === eye), is = owners(now.map((i) => i.object)), seen = owners(list);
    expect(mm2((t) => is[t] === k)).toBeCloseTo(mm2((t) => seen[t] === eye), 6);
  });
  it('an eye that is not ticked stays before the face that was divided, so that it is there when it is ticked again', () => {
    const { list, hand } = across('Face'), eye = list.indexOf(objects[at('Left eye')]!), { items: now } = planAt(plan, list.length + 1, list.map((object, i) => ({ object, keep: hand.includes(i) || i === eye, off: i === eye })));
    expect(now.findIndex((i) => i.had === eye)).toBeLessThan(Math.min(...hand.map((h) => now.findIndex((i) => i.had === h))));
  });
  it('a plan that is opened again divides a group in the same places, with the same names', () => {
    const its = [at('Hair'), at('Face')], r = groupObjects(doll.mesh, objects, its, G), list = r.objects.filter(Boolean), k = list.indexOf(r.objects[r.at]!), was: ShapePlan = { ...plan, made: new Map(), pieces: new Map() }, again: ShapePlan = { ...plan, made: new Map(), pieces: new Map() };
    planAt(was, was.figure.natural);
    knowRows(was, list);
    knowRows(again, list);
    const [a, b] = [was, again].map((p) => planFurther(p, had(list), k)!.map((i) => [i.name, i.object]));
    expect(a).toHaveLength(2);
    expect(a!.every(([n]) => n)).toBe(true);
    expect(b).toEqual(a);
    // Fewer parts joins the others as before; nothing was changed by hand.
    expect(planAt(again, 4, had(list)).items.map((i) => i.name)).toEqual(planAt(was, 4, had(list)).items.map((i) => i.name));
  });
  it('a part that was brushed is not taken for its pieces when it is opened again', () => {
    const { list, hand } = brushed('Face'), again: ShapePlan = { ...plan, made: new Map(), pieces: new Map() };
    knowRows(again, list);
    expect(list.map((o) => again.pieces.has(o)).filter((v) => !v)).toHaveLength(1);
    expect(again.pieces.has(list[hand[0]!]!)).toBe(false);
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
    // What is smaller than a scrap goes with the part beside it and is told of, with no skin of any other part changed; what is in a face never does.
    const its0 = [at('Hair'), at('Face')], one = groupObjects(doll.mesh, objects, its0, G), here = one.objects.filter(Boolean), q = here.indexOf(one.objects[one.at]!), all = byColour(every, had(here), q, { ...G, scrapMm2: 0 }), sizes = ((now) => all.items.map((_g, i) => mm2((t) => now[t] === q + i)))(owners(here.flatMap((o, i) => (i === q ? all.items.map((g) => g.object) : [o]))));
    const least = Math.min(...sizes.filter((_v, i) => i < sizes.length - 1 && !/ eye$| eyebrow$|^Mouth$/.test(all.items[i]!.name))), less = byColour(every, had(here), q, { ...G, scrapMm2: least + 0.01 });
    expect(less.items.length).toBeLessThan(all.items.length);
    expect(less.stays.some((m) => m.why === 'small' && Math.abs(m.mm2 - least) < 0.5)).toBe(true);
    if (less.items.length) othersStay(owners(here), owners(here.flatMap((o, i) => (i === q ? less.items.map((g) => g.object) : [o]))), (i) => (i > q ? i + less.items.length - 1 : i), [q], less.items.map((_g, i) => q + i));
    // The hair and the face made one have at least two colours again.
    const its = [at('Hair'), at('Face')], r = groupObjects(doll.mesh, objects, its, G), list = r.objects.filter(Boolean), k = list.indexOf(r.objects[r.at]!), { items: got } = byColour(every, had(list), k, G);
    expect(got.length).toBeGreaterThan(1);
    othersStay(owners(list), owners(list.flatMap((o, i) => (i === k ? got.map((g) => g.object) : [o]))), (i) => (i > k ? i + got.length - 1 : i), [k], got.map((_g, i) => k + i));
  });
});

/** A flat sheet of squares of 1 mm with a part drawn on each: a letter for each square, `.` for none. */
function sheet(rows: readonly string[]): { mesh: Doll['mesh']; objects: string[]; names: string[] } {
  const w = rows[0]!.length, h = rows.length, positions: number[] = [], indices: number[] = [], on: string[] = [];
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) positions.push(x, y, 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = y * (w + 1) + x, b = a + 1, c = a + w + 1, d = c + 1; indices.push(a, b, d, a, d, c); on.push(rows[y]![x]!, rows[y]![x]!); }
  const mesh = { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), source: Int32Array.from(on, (_, t) => t) } as unknown as Doll['mesh'], names = [...new Set(on)].filter((n) => n !== '.').sort();
  return { mesh, names, objects: names.map((n) => packChoice(mesh, Uint8Array.from(on, (o) => (o === n ? 1 : 0)))) };
}
it('offers the one part that joins four, though three smaller ones would join them one by one', () => {
  // A, B, C and D are chosen. P, Q and R are the shortest way from A to each of the others; X touches all four.
  const { mesh, objects: list, names } = sheet([
    'XXXXXXXXXXXXXXXXXXXXXX',
    'BBBBB..CCCCC..DDDDD.XX',
    'BBBBB..CCCCC..DDDDD.XX',
    'PP.....QQ.....RR....XX',
    'AAAAAAAAAAAAAAAAAAAAAA',
    'AAAAAAAAAAAAAAAAAAAAAA',
  ]), between = (ids: string, mostBetween = 2): string => { try { groupObjects(mesh, list, [...ids].map((c) => names.indexOf(c)), { ...G, touchMm: 1, mostBetween }); return 'one'; } catch (e) { if (!(e instanceof Apart)) throw e; return e.between.map((k) => names[k]).join(''); } };
  expect(between('ABCD')).toBe('X');
  // For two of them the smaller one between is enough, for three the two smaller ones are more than the one.
  expect(between('AB')).toBe('P');
  expect(between('ABC')).toBe('X');
  expect(between('ABCD', 0)).toBe('');
  expect(between('ABCDX')).toBe('one');
});
it('keeps scraps that lie side by side together', () => {
  const touch = (o: Record<number, Record<number, number>>): Map<number, Map<number, number>> => new Map(Object.entries(o).map(([k, m]) => [+k, new Map(Object.entries(m).map(([j, mm]) => [+j, mm]))]));
  // 0 is the part itself, 1 another one; the smaller scrap 2 touches only 3, which lies mostly on 1.
  expect([...scrapsTo([2, 3], touch({ 2: { 3: 4 }, 3: { 2: 4, 1: 9, 0: 2 } }), 0)].sort()).toEqual([[2, 1], [3, 1]]);
  // Two that touch each other the most go where one of them touches a part the furthest; a chain follows its end; one that touches nothing goes to the part itself.
  expect([...scrapsTo([2, 3], touch({ 2: { 3: 9, 0: 1 }, 3: { 2: 9, 1: 2 } }), 0)].sort()).toEqual([[2, 1], [3, 1]]);
  expect([...scrapsTo([2, 3, 4, 5], touch({ 2: { 3: 1 }, 3: { 2: 1, 4: 2 }, 4: { 3: 2, 1: 5 } }), 0)].sort()).toEqual([[2, 1], [3, 1], [4, 1], [5, 0]]);
});
it('tells spots of one colour that stay on for one reason in one line', () => {
  const small = { on: 2, why: 'small' as const, rgb: [172, 122, 92] as Rgb, mm2: 1, sizeMm: 1.5, pieces: [4] }, other = { ...small, why: 'thin' as const, pieces: [9] };
  expect(asOne([small, other, { ...small, mm2: 2, sizeMm: 2.5, pieces: [4, 7] }])).toEqual([{ ...small, mm2: 3, sizeMm: 2.5, pieces: [4, 7] }, other]);
});

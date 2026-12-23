/** Sizes typed on a drawing (W-63, slice 3): which end stays, what scales, and that a clash changes nothing. */
import { describe, expect, it } from 'vitest';
import { addConstraint, addEntity, addPoint, addRectangle, changeSize, emptySketch, entitySize, isRound, letGo, resizeShape, scaleSketch, setEntitySize, shapeOf, sketchExtent, sketchProfile, solveSketch, type SketchData, type Sized } from '../src';

const at = (s: SketchData, id: string) => { const p = s.points.find((q) => q.id === id)!; return [p.x, p.y]; };
const near = (x: number, y: number) => [expect.closeTo(x, 6), expect.closeTo(y, 6)];
const done = (r: Sized): SketchData => { if (!r.ok) throw new Error(`refused, clash ${r.clash}`); expect(solveSketch(r.sketch).status).toBe('ok'); return r.sketch; };
const box = () => addRectangle(emptySketch(), 2, 3, 32, 23); // l1 bottom, l2 right, l3 top, l4 left
function lineOf(ax: number, ay: number, bx: number, by: number) {
  const a = addPoint(emptySketch(), ax, ay), b = addPoint(a.sketch, bx, by);
  return addEntity(b.sketch, { kind: 'line', a: a.id, b: b.id }).sketch;
}
function circle(s: SketchData, x: number, y: number, r: number) {
  const c = addPoint(s, x, y);
  return addEntity(c.sketch, { kind: 'circle', c: c.id, r });
}

describe('a size typed on a line', () => {
  it('30 to 45: the left end stays, the rest of the box follows, and the size is kept', () => {
    const s = done(setEntitySize(box(), 'l1', 45));
    expect(s.points.map((p) => [p.x, p.y])).toEqual([near(2, 3), near(47, 3), near(47, 23), near(2, 23)]);
    expect(entitySize(s, 'l1')).toEqual({ mm: expect.closeTo(45, 6), typed: expect.any(String) });
    expect(entitySize(s, 'l3')!.typed).toBeNull();
    // Typed again, it is the same size that changes.
    const again = done(setEntitySize(s, 'l1', 20));
    expect(again.constraints).toHaveLength(s.constraints.length);
    expect(at(again, 'p1')).toEqual(near(2, 3));
  });

  it('the left or lower end stays, whichever way the line was drawn, and the direction too', () => {
    for (const [a, b, stays] of [[[0, 0], [30, 0], 'p1'], [[30, 0], [0, 0], 'p2'], [[0, 20], [0, 0], 'p2'], [[0, 0], [-1, 20], 'p1'], [[30, 40], [0, 0], 'p2']] as Array<[number[], number[], string]>) {
      const s0 = lineOf(a[0]!, a[1]!, b[0]!, b[1]!), s = done(setEntitySize(s0, 'l1', 70));
      expect(at(s, stays)).toEqual(near(...(at(s0, stays) as [number, number])));
      const other = stays === 'p1' ? 'p2' : 'p1', [x, y] = at(s0, other), [sx, sy] = at(s0, stays), k = 70 / Math.hypot(x! - sx!, y! - sy!);
      expect(at(s, other)).toEqual(near(sx! + (x! - sx!) * k, sy! + (y! - sy!) * k));
    }
  });

  it('an end that is pinned stays instead', () => {
    const s = done(setEntitySize(addConstraint(box(), { kind: 'fixed', point: 'p2', x: 32, y: 3 }).sketch, 'l1', 45));
    expect(at(s, 'p2')).toEqual(near(32, 3));
    expect(at(s, 'p1')).toEqual(near(-13, 3));
  });

  it('a circle keeps its middle and is typed across', () => {
    const { sketch, id } = circle(emptySketch(), 5, 6, 10);
    const s = done(setEntitySize(sketch, id, 45));
    expect(at(s, 'p1')).toEqual(near(5, 6));
    expect(entitySize(s, id)).toEqual({ mm: expect.closeTo(45, 6), typed: expect.any(String) });
    expect(s.constraints[0]).toMatchObject({ kind: 'radius', value: 22.5 });
  });

  it('a clash changes nothing, names the size in the way, and works once that is let go of', () => {
    const s = done(setEntitySize(done(setEntitySize(box(), 'l2', 20)), 'l1', 30)), before = structuredClone(s);
    const r = setEntitySize(s, 'l3', 45);
    expect(r).toEqual({ ok: false, clash: entitySize(s, 'l1')!.typed });
    expect(s).toEqual(before);
    const free = done(setEntitySize(letGo(s, (r as { clash: string }).clash), 'l3', 45));
    expect(entitySize(free, 'l1')).toEqual({ mm: expect.closeTo(45, 6), typed: null });
    expect(entitySize(free, 'l2')!.mm).toBeCloseTo(20, 6);
  });

  it('a clash with rules only names the newest rule in the way, and no size', () => {
    let s = box();
    for (const [p, x, y] of [['p1', 2, 3], ['p2', 32, 3]] as const) s = addConstraint(s, { kind: 'fixed', point: p, x, y }).sketch;
    expect(setEntitySize(s, 'l1', 45)).toEqual({ ok: false, clash: null, rule: s.constraints.at(-1)!.id });
  });

  it('a size the others already give is not kept twice, also when typed as it is shown', () => {
    const s = done(setEntitySize(box(), 'l1', 30));
    expect(setEntitySize(s, 'l3', 30)).toEqual({ ok: true, sketch: s });
    const odd = done(setEntitySize(box(), 'l1', 18.0278));
    expect(setEntitySize(odd, 'l3', 18.03)).toEqual({ ok: true, sketch: odd });
    // The same number on a free line is kept.
    expect(entitySize(done(setEntitySize(box(), 'l1', 30)), 'l1')!.typed).not.toBeNull();
  });

  it('changing a size in the list keeps the same end', () => {
    const s = done(setEntitySize(box(), 'l1', 30));
    expect(at(done(changeSize(s, entitySize(s, 'l1')!.typed!, 45)), 'p1')).toEqual(near(2, 3));
  });
});

describe('wide and high', () => {
  it('evenly: rules hold, typed sizes and circles scale, the lower left corner stays', () => {
    let s = done(setEntitySize(box(), 'l1', 30));
    const c = circle(s, 17, 13, 4);
    s = done(setEntitySize(c.sketch, c.id, 8));
    s = addConstraint(s, { kind: 'angle', l1: 'l1', l2: 'l2', value: 90 }).sketch;
    const big = done(resizeShape(s, 'wide', 45, true));
    expect(sketchExtent(big)).toEqual({ min: near(2, 3), max: near(47, 33) });
    expect(entitySize(big, 'l1')).toEqual({ mm: expect.closeTo(45, 6), typed: entitySize(s, 'l1')!.typed });
    expect(entitySize(big, c.id)!.mm).toBeCloseTo(12, 6);
    expect(big.constraints.map((k) => k.kind)).toEqual(s.constraints.map((k) => k.kind));
    expect(big.constraints.find((k) => k.kind === 'angle')).toMatchObject({ value: 90 });
    expect(sketchProfile(big).regions[0]!.holes).toHaveLength(1);
  });

  it('one side only: the other stays, and a sloping typed size becomes what it measures', () => {
    let s = lineOf(0, 0, 30, 0);
    const p = addPoint(s, 15, 20);
    s = addEntity(addEntity(p.sketch, { kind: 'line', a: 'p2', b: p.id }).sketch, { kind: 'line', a: p.id, b: 'p1' }).sketch;
    s = done(setEntitySize(s, 'l2', 25));
    const wide = done(resizeShape(s, 'wide', 60, false));
    expect(sketchExtent(wide)).toEqual({ min: near(0, 0), max: near(60, 20) });
    expect(entitySize(wide, 'l2')).toEqual({ mm: expect.closeTo(Math.hypot(30, 20), 6), typed: entitySize(s, 'l2')!.typed });
  });

  it('a rule that needs even sides refuses one side only', () => {
    const s = addConstraint(addRectangle(emptySketch(), 0, 0, 20, 20), { kind: 'equal', e1: 'l1', e2: 'l2' }).sketch;
    expect(resizeShape(s, 'wide', 40, false)).toEqual({ ok: false, clash: null, rule: s.constraints.at(-1)!.id });
    expect(sketchExtent(done(resizeShape(s, 'wide', 40, true)))!.max).toEqual(near(40, 40));
  });

  it('only the chosen shape changes, and one it is tied to follows its rule', () => {
    const two = addRectangle(box(), 50, 0, 60, 10);
    const first = shapeOf(two, ['l1']);
    expect([...first]).toEqual(['l1', 'l2', 'l3', 'l4']);
    const s = done(resizeShape(two, 'wide', 15, true, first));
    expect(sketchExtent(s, first)!.max).toEqual(near(17, 13));
    expect(s.points.slice(4)).toEqual(two.points.slice(4));
    const tied = done(resizeShape(addConstraint(two, { kind: 'equal', e1: 'l1', e2: 'l5' }).sketch, 'wide', 15, true, first));
    expect(sketchExtent(tied, first)!.max).toEqual(near(17, 13));
    expect(entitySize(tied, 'l5')!.mm).toBeCloseTo(15, 6);
  });

  it('a size of another shape in the way is named, and nothing changes', () => {
    let s = addConstraint(addRectangle(box(), 50, 0, 80, 10), { kind: 'equal', e1: 'l1', e2: 'l5' }).sketch;
    s = done(setEntitySize(s, 'l5', 30));
    const before = structuredClone(s);
    expect(resizeShape(s, 'wide', 45, true, shapeOf(s, ['l1']))).toEqual({ ok: false, clash: entitySize(s, 'l5')!.typed });
    expect(s).toEqual(before);
  });

  it('a pinned point stays where it is', () => {
    const s = done(resizeShape(addConstraint(box(), { kind: 'fixed', point: 'p3', x: 32, y: 23 }).sketch, 'high', 40, true));
    expect(at(s, 'p3')).toEqual(near(32, 23));
    expect(sketchExtent(s)!.min).toEqual(near(-28, -17));
  });

  it('curves count as far as they bulge, and keep a shape even', () => {
    let s = lineOf(-10, 0, 10, 0);
    const c = addPoint(s, 0, 0);
    s = addEntity(c.sketch, { kind: 'arc', c: c.id, a: 'p2', b: 'p1' }).sketch;
    expect(sketchExtent(s)).toEqual({ min: near(-10, 0), max: near(10, 10) });
    expect(isRound(s)).toBe(true);
    expect(sketchExtent(done(resizeShape(s, 'high', 20, false)))).toEqual({ min: near(-10, 0), max: near(30, 20) });
  });

  it('scaling there and back gives the drawing again', () => {
    const s = done(setEntitySize(box(), 'l1', 30)), back = scaleSketch(scaleSketch(s, 1.7, 1.7), 1 / 1.7, 1 / 1.7);
    back.points.forEach((p, i) => expect([p.x, p.y]).toEqual(near(s.points[i]!.x, s.points[i]!.y)));
    expect(back.constraints.at(-1)).toMatchObject({ value: expect.closeTo(30, 6) });
  });
});

/** Rules offered for a choice (W-63, slice 5): what, never more than three, never one that is so already or clashes. */
import { describe, expect, it } from 'vitest';
import { addConstraint, addEntity, addPoint, addReadyShape, addRectangle, addRules, dropRule, drawnRules, emptySketch, entitySize, offersFor, READY_SHAPES, roundCorner, setCorner, setEntitySize, sketchProfile, solveSketch, type SketchData, type Sized } from '../src';

/** Lines through the given places; `closed` joins the last to the first. Lines l1, l2…, points p1, p2… */
function path(pts: Array<[number, number]>, closed = false, s0 = emptySketch()): SketchData {
  let s = s0;
  const ids = pts.map(([x, y]) => { const r = addPoint(s, x, y); s = r.sketch; return r.id; });
  for (let i = 0; i + 1 < ids.length + (closed ? 1 : 0); i++) s = addEntity(s, { kind: 'line', a: ids[i]!, b: ids[(i + 1) % ids.length]! }).sketch;
  return s;
}
function circle(s: SketchData, x: number, y: number, r: number): SketchData {
  const c = addPoint(s, x, y);
  return addEntity(c.sketch, { kind: 'circle', c: c.id, r }).sketch;
}
const names = (s: SketchData, ...ids: string[]) => offersFor(s, ids).map((o) => o.name);
const take = (s: SketchData, name: string, ...ids: string[]) => { const o = offersFor(s, ids).find((k) => k.name === name); if (!o) throw new Error(`${name} is not offered`); expect(solveSketch(o.sketch).status).toBe('ok'); return o.sketch; };
const done = (r: Sized) => { if (!r.ok) throw new Error('refused'); return r.sketch; };
const at = (s: SketchData, id: string) => { const p = s.points.find((q) => q.id === id)!; return [p.x, p.y]; };
const near = (x: number, y: number) => [expect.closeTo(x, 6), expect.closeTo(y, 6)];
const box = () => addRectangle(emptySketch(), 0, 0, 30, 20);

describe('what is offered', () => {
  it('nothing for one thing, for something unknown, or for a rounding', () => {
    expect(names(box(), 'l1')).toEqual([]);
    expect(names(box(), 'l1', 'nothing')).toEqual([]);
    const s = done(setCorner(box(), 'p2', 5));
    expect(names(s, 'l1', s.entities.find((e) => e.kind === 'arc')!.id)).toEqual([]);
  });

  it('two sides of a box: the same length only, for the corner is square already; opposite sides: nothing', () => {
    expect(names(box(), 'l1', 'l2')).toEqual(['sameLength']);
    expect(names(box(), 'l1', 'l3')).toEqual([]);
    const s = take(box(), 'sameLength', 'l1', 'l2');
    // The one chosen first stays.
    expect(s.points.map((p) => [p.x, p.y])).toEqual([near(0, 0), near(30, 0), near(30, 30), near(0, 30)]);
    expect(names(s, 'l1', 'l2')).toEqual([]);
  });

  it('two lines at a corner: square, the same length, and mirror image for a roof', () => {
    const corner = path([[30, 0], [0, 0], [3, 20]]);
    expect(names(corner, 'l1', 'l2')).toEqual(['squareCorner', 'sameLength']);
    const s = take(corner, 'squareCorner', 'l1', 'l2');
    expect(at(s, 'p3')).toEqual(near(0, Math.hypot(3, 20)));
    const roof = path([[0, 20], [14, 31], [30, 21]]);
    expect(names(roof, 'l1', 'l2')).toContain('mirror');
    const m = take(roof, 'mirror', 'l1', 'l2');
    const [a, b, c] = ['p1', 'p2', 'p3'].map((p) => at(m, p)) as [number[], number[], number[]];
    expect(a[1]).toBeCloseTo(c[1]!, 6);
    expect(b[0]! - a[0]!).toBeCloseTo(c[0]! - b[0]!, 6);
    // One rule, with one sign, and taken away as one.
    expect(drawnRules(m).map((r) => [r.name, r.of])).toEqual([['mirror', ['l1', 'l2']]]);
    expect(dropRule(m, drawnRules(m)[0]!.ids).constraints).toEqual([]);
  });

  it('two lines apart: side by side when nearly so, level when nearly level', () => {
    const apart = path([[0, 30], [28, 42]], false, path([[0, 0], [30, 20]]));
    expect(names(apart, 'l1', 'l2')).toEqual(['sameLength', 'sideBySide']);
    const flat = path([[0, 10], [25, 9]], false, path([[0, 0], [30, 2]]));
    expect(names(flat, 'l1', 'l2')).toEqual(['sameLength', 'level', 'sideBySide']);
    const s = take(flat, 'level', 'l1', 'l2');
    expect(at(s, 'p1')[1]).toBeCloseTo(at(s, 'p2')[1]!, 6);
    expect(at(s, 'p3')[1]).toBeCloseTo(at(s, 'p4')[1]!, 6);
  });

  it('two eyes: the same size and level; a circle in a circle: the same middle', () => {
    const eyes = circle(circle(emptySketch(), 0, 0, 3), 20, 1, 4);
    // Above each other they would overlap: that is not offered.
    expect(names(eyes, 'c1', 'c2')).toEqual(['sameSize', 'level']);
    const s = take(take(eyes, 'level', 'c1', 'c2'), 'sameSize', 'c1', 'c2');
    expect(at(s, 'p1')).toEqual(near(0, 0));
    expect(at(s, 'p2')).toEqual(near(20, 0));
    expect(entitySize(s, 'c2')!.mm).toBeCloseTo(6, 6);
    expect(drawnRules(s).map((r) => r.name)).toEqual(['level', 'sameSize']);
    expect(names(circle(circle(emptySketch(), 0, 0, 20), 2, 1, 5), 'c1', 'c2')).toEqual(['sameMiddle', 'level', 'upright']);
  });

  it('points: join two loose ends, or put them in a row; a point and a line; a line and a circle', () => {
    expect(names(path([[0, 0], [30, 0], [30, 20], [1, 3]]), 'p1', 'p4')).toEqual(['join', 'upright', 'level']);
    expect(names(circle(path([[0, 0], [30, 0]]), 10, 8, 2), 'p3', 'l1')).toEqual(['onLine']);
    expect(names(circle(path([[0, 0], [30, 0]]), 10, 8, 6), 'l1', 'c1')).toEqual(['smooth']);
  });
});

describe('never', () => {
  it('one that clashes with typed sizes; asked for all the same, the size in the way is named', () => {
    let s = done(setEntitySize(box(), 'l1', 30));
    s = done(setEntitySize(s, 'l2', 20));
    expect(names(s, 'l1', 'l2')).toEqual([]);
    const r = addRules(s, [{ kind: 'equal', e1: 'l1', e2: 'l2' }]);
    expect(r).toEqual({ ok: false, clash: entitySize(s, 'l2')!.typed });
  });

  it('one that clashes with a rule; that rule is named', () => {
    const s = path([[0, 0], [30, 0], [30, 20]]), level = addConstraint(addConstraint(s, { kind: 'horizontal', line: 'l1' }).sketch, { kind: 'perpendicular', l1: 'l1', l2: 'l2' }).sketch;
    expect(addRules(level, [{ kind: 'horizontal', line: 'l2' }])).toEqual({ ok: false, clash: null, rule: level.constraints.at(-1)!.id });
  });

  it('a line with no length: level and upright do not go together', () => {
    expect(addRules(box(), [{ kind: 'vertical', line: 'l1' }])).toEqual({ ok: false, clash: null });
    const one = addConstraint(path([[0, 0], [30, 0]]), { kind: 'horizontal', line: 'l1' }).sketch;
    expect(addRules(one, [{ kind: 'vertical', line: 'l1' }])).toEqual({ ok: false, clash: null, rule: one.constraints[0]!.id });
    const up = done(addRules(dropRule(one, [one.constraints[0]!.id]), [{ kind: 'vertical', line: 'l1' }]));
    expect(at(up, 'p2')).toEqual(near(0, 30));
  });

  it('more than three, one that is so, or one that spoils the drawing, for every pair of many drawings', () => {
    const drawings = [box(), path([[0, 0], [30, 1], [31, 20], [15, 33], [-1, 21]], true), circle(circle(box(), 8, 12, 2), 21, 13, 3), done(setCorner(box(), 'p3', 6)),
      ...READY_SHAPES.slice(0, 4).map((r) => addReadyShape(emptySketch(), r.id, 0, 0, 60)!.sketch)];
    for (const s of drawings) {
      const ids = [...s.entities.map((e) => e.id).slice(0, 7), ...s.points.map((p) => p.id).slice(0, 4)];
      for (const a of ids) for (const b of ids) {
        if (a === b) continue;
        const offers = offersFor(s, [a, b]);
        expect(offers.length).toBeLessThanOrEqual(3);
        expect(new Set(offers.map((o) => o.name)).size).toBe(offers.length);
        for (const o of offers) {
          expect(solveSketch(o.sketch).status, `${o.name} for ${a} and ${b}`).toBe('ok');
          const moved = Math.max(...o.sketch.points.map((p, i) => Math.hypot(p.x - s.points[i]!.x, p.y - s.points[i]!.y)), ...o.sketch.entities.map((e, i) => { const f = s.entities[i]!; return e.kind === 'circle' && f.kind === 'circle' ? Math.abs(e.r - f.r) : 0; }));
          expect(moved, `${o.name} for ${a} and ${b} is so already`).toBeGreaterThan(1e-7);
          expect(sketchProfile(o.sketch).regions.length).toBeGreaterThanOrEqual(sketchProfile(s).regions.length);
          expect(offersFor(o.sketch, [a, b]).map((k) => k.name), 'offered again').not.toContain(o.name);
        }
      }
    }
  }, 60_000);
});

it('the signs of a drawing: rules of a rounding and typed sizes have none', () => {
  const s = done(setEntitySize(done(setCorner(box(), 'p2', 5)), 'l1', 40));
  expect(drawnRules(s).map((r) => r.name)).toEqual(['level', 'upright', 'level', 'upright']);
  const r = roundCorner(s, 'p2', 0);
  expect(r.ok && drawnRules(r.sketch)).toHaveLength(4);
});

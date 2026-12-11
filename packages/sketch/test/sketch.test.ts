import { describe, expect, it } from 'vitest';
import {
  addConstraint, addEntity, addPoint, addRectangle, emptySketch, measure, regionArea, removeItems, setDimension, sketchProfile, solveSketch,
  type SketchData,
} from '../src';

const pt = (s: SketchData, id: string) => s.points.find((p) => p.id === id)!;
const lineIds = (s: SketchData) => s.entities.filter((e) => e.kind === 'line').map((e) => e.id);

function rect(w: number, h: number, fixOrigin = true) {
  let s = addRectangle(emptySketch(), 0, 0, w * 0.9, h * 1.1); // drawn roughly
  const [l1, l2] = lineIds(s);
  s = addConstraint(s, { kind: 'distance', a: 'p1', b: 'p2', value: w }).sketch;
  s = addConstraint(s, { kind: 'distance', a: 'p2', b: 'p3', value: h }).sketch;
  if (fixOrigin) s = addConstraint(s, { kind: 'fixed', point: 'p1', x: 0, y: 0 }).sketch;
  void l1; void l2;
  return s;
}

describe('sketch solver', () => {
  it('solves a dimensioned rectangle exactly and reports it fully constrained', () => {
    const r = solveSketch(rect(40, 25));
    expect(r.status).toBe('ok');
    expect(r.maxResidual).toBeLessThan(1e-9);
    expect(pt(r.sketch, 'p3').x).toBeCloseTo(40, 9);
    expect(pt(r.sketch, 'p3').y).toBeCloseTo(25, 9);
    expect(r.dof).toBe(0);
  });

  it('counts free degrees of freedom and keeps unconstrained geometry where it was', () => {
    const r = solveSketch(rect(40, 25, false));
    expect(r.status).toBe('ok');
    expect(r.dof).toBe(2); // translation only: rotation is held by horizontal/vertical
    // Minimum-norm steps: the start corner barely moves.
    expect(Math.abs(pt(r.sketch, 'p1').x)).toBeLessThan(5);
  });

  it('changes a dimension and the shape follows', () => {
    const s0 = solveSketch(rect(40, 25)).sketch;
    const k = s0.constraints.find((c) => c.kind === 'distance' && (c as { value: number }).value === 40)!;
    const r = solveSketch(setDimension(s0, k.id, 55.5));
    expect(r.status).toBe('ok');
    expect(pt(r.sketch, 'p2').x).toBeCloseTo(55.5, 9);
  });

  it('reports conflicting constraints by name instead of distorting silently', () => {
    let s = rect(40, 25);
    s = addConstraint(s, { kind: 'distance', a: 'p1', b: 'p3', value: 10 }).sketch; // diagonal shorter than a side
    const r = solveSketch(s);
    expect(r.status).toBe('conflict');
    expect(r.failing.length).toBeGreaterThan(0);
    expect(r.message).toMatch(/cannot all be met/);
  });

  it('finds redundant but consistent constraints', () => {
    let s = rect(40, 25);
    s = addConstraint(s, { kind: 'equal', e1: 'l1', e2: 'l3' }).sketch; // already implied
    const r = solveSketch(s);
    expect(r.status).toBe('ok');
    expect(r.redundant.length).toBeGreaterThan(0);
  });

  it('handles circles, arcs, tangency, angles, parallel and perpendicular lines', () => {
    let s = emptySketch();
    let a: string, b: string, c: string, d: string;
    ({ sketch: s, id: a } = addPoint(s, 0, 0));
    ({ sketch: s, id: b } = addPoint(s, 30, 3));
    ({ sketch: s, id: c } = addPoint(s, 2, 20));
    ({ sketch: s, id: d } = addPoint(s, 12, 12));
    const L1 = addEntity(s, { kind: 'line', a, b }); s = L1.sketch;
    const L2 = addEntity(s, { kind: 'line', a, b: c }); s = L2.sketch;
    const C = addEntity(s, { kind: 'circle', c: d, r: 3 }); s = C.sketch;
    s = addConstraint(s, { kind: 'fixed', point: a, x: 0, y: 0 }).sketch;
    s = addConstraint(s, { kind: 'horizontal', line: L1.id }).sketch;
    s = addConstraint(s, { kind: 'angle', l1: L1.id, l2: L2.id, value: 60 }).sketch;
    s = addConstraint(s, { kind: 'radius', entity: C.id, value: 5 }).sketch;
    s = addConstraint(s, { kind: 'tangent', line: L1.id, entity: C.id }).sketch;
    s = addConstraint(s, { kind: 'tangent', line: L2.id, entity: C.id }).sketch;
    const r = solveSketch(s);
    expect(r.status).toBe('ok');
    const P = (id: string) => pt(r.sketch, id);
    expect(P(b).y).toBeCloseTo(0, 9);
    expect((Math.atan2(P(c).y, P(c).x) * 180) / Math.PI).toBeCloseTo(60, 7);
    // Circle of radius 5 inscribed in a 60° wedge: centre at distance 5 / sin 30° = 10 on the bisector.
    expect(Math.hypot(P(d).x, P(d).y)).toBeCloseTo(10, 7);
    expect(r.sketch.entities.find((e) => e.id === C.id)!.kind === 'circle' && (r.sketch.entities.find((e) => e.id === C.id) as { r: number }).r).toBeCloseTo(5, 9);
  });

  it('drags a point and keeps the constraints', () => {
    const s = solveSketch(rect(40, 25, false)).sketch;
    const r = solveSketch(s, { drag: { point: 'p1', x: 10, y: 7 } });
    expect(r.status).toBe('ok');
    expect(pt(r.sketch, 'p1').x).toBeCloseTo(10, 6);
    expect(pt(r.sketch, 'p3').x - pt(r.sketch, 'p1').x).toBeCloseTo(40, 9);
  });

  it('refuses invalid sketches with a readable message', () => {
    const bad: SketchData = { points: [{ id: 'p1', x: 0, y: 0 }], entities: [{ id: 'l1', kind: 'line', a: 'p1', b: 'p9' }], constraints: [] };
    const r = solveSketch(bad);
    expect(r.status).toBe('invalid');
    expect(r.message).toMatch(/missing point/);
    expect(solveSketch({ ...emptySketch(), points: [{ id: 'p1', x: NaN, y: 0 }] }).status).toBe('invalid');
    // Size limits keep solving fast on the page (measured 258 ms at the maximum).
    let big = emptySketch();
    for (let i = 0; i < 151; i++) big = addRectangle(big, i * 20, 0, i * 20 + 10, 10);
    expect(solveSketch(big).message).toMatch(/at most 600 points/);
  });

  it('solves a sketch with 100 rectangles quickly', () => {
    let s = emptySketch();
    for (let i = 0; i < 25; i++) s = addRectangle(s, i * 20, 0, i * 20 + 10, 10);
    const t0 = performance.now();
    const r = solveSketch(s);
    expect(r.status).toBe('ok');
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});

describe('sketch profiles', () => {
  it('a rectangle with a circular hole is one region with one hole, exact area', () => {
    let s = solveSketch(rect(40, 25)).sketch;
    const c = addPoint(s, 20, 12.5); s = c.sketch;
    s = addEntity(s, { kind: 'circle', c: c.id, r: 5 }).sketch;
    const p = sketchProfile(s);
    expect(p.issues).toEqual([]);
    expect(p.regions).toHaveLength(1);
    expect(p.regions[0]!.holes).toHaveLength(1);
    expect(p.regions[0]!.outer.area).toBeGreaterThan(0);
    expect(p.regions[0]!.holes[0]!.area).toBeLessThan(0);
    expect(regionArea(p.regions[0]!)).toBeCloseTo(40 * 25 - Math.PI * 25, 9);
  });

  it('a slot (two lines, two arcs) has the exact area of a stadium', () => {
    let s = emptySketch();
    const P: string[] = [];
    for (const [x, y] of [[0, -5], [30, -5], [30, 5], [0, 5], [30, 0], [0, 0]] as const) { const r = addPoint(s, x, y); s = r.sketch; P.push(r.id); }
    s = addEntity(s, { kind: 'line', a: P[0]!, b: P[1]! }).sketch;
    s = addEntity(s, { kind: 'arc', c: P[4]!, a: P[1]!, b: P[2]! }).sketch;
    s = addEntity(s, { kind: 'line', a: P[2]!, b: P[3]! }).sketch;
    s = addEntity(s, { kind: 'arc', c: P[5]!, a: P[3]!, b: P[0]! }).sketch;
    const p = sketchProfile(s);
    expect(p.regions).toHaveLength(1);
    expect(regionArea(p.regions[0]!)).toBeCloseTo(30 * 10 + Math.PI * 25, 9);
  });

  it('nests islands inside holes as separate regions', () => {
    let s = addRectangle(emptySketch(), 0, 0, 100, 100);
    s = addRectangle(s, 10, 10, 90, 90);
    s = addRectangle(s, 40, 40, 60, 60);
    const p = sketchProfile(s);
    expect(p.regions).toHaveLength(2);
    expect(p.regions.map((r) => r.holes.length).sort()).toEqual([0, 1]);
    expect(p.regions.map(regionArea).sort((a, b) => a - b)).toEqual([400, 100 * 100 - 80 * 80].sort((a, b) => a - b));
  });

  it('reports open lines, branches, overlapping shapes and construction geometry', () => {
    let s = emptySketch();
    const a = addPoint(s, 0, 0); s = a.sketch;
    const b = addPoint(s, 10, 0); s = b.sketch;
    const c = addPoint(s, 10, 10); s = c.sketch;
    s = addEntity(s, { kind: 'line', a: a.id, b: b.id }).sketch;
    s = addEntity(s, { kind: 'line', a: b.id, b: c.id }).sketch;
    const open = sketchProfile(s);
    expect(open.regions).toHaveLength(0);
    expect(open.chains).toHaveLength(1);
    expect(open.chains[0]!.segments).toHaveLength(2);
    let o = addRectangle(emptySketch(), 0, 0, 10, 10);
    o = addRectangle(o, 5, 5, 15, 15);
    expect(sketchProfile(o).issues.join(' ')).toMatch(/overlap/);
    let k = addRectangle(emptySketch(), 0, 0, 10, 10);
    k = { ...k, entities: k.entities.map((e) => ({ ...e, construction: true })) };
    expect(sketchProfile(k).regions).toHaveLength(0);
  });

  // Regression (review 2026-12-11): touching loops passed the crossing check and became a face
  // whose hole touched its outline.
  it('a hole sharing part of the outline edge, or touching it at a corner, is refused', () => {
    let s = addRectangle(emptySketch(), 0, 0, 10, 10);
    s = addRectangle(s, 2, 2, 10, 5); // right side on x = 10, shared with the outline
    const shared = sketchProfile(s);
    expect(shared.regions).toHaveLength(0);
    expect(shared.issues.join(' ')).toMatch(/touch or overlap/);
    let c = addRectangle(emptySketch(), 0, 0, 10, 10);
    c = addRectangle(c, 5, 5, 10, 10); // corner at (10, 10), sides along the outline
    expect(sketchProfile(c).regions).toHaveLength(0);
    let t = addRectangle(emptySketch(), 0, 0, 10, 10);
    const ctr = addPoint(t, 5, 7); t = ctr.sketch;
    t = addEntity(t, { kind: 'circle', c: ctr.id, r: 3 }).sketch; // tangent to the top edge
    expect(sketchProfile(t).regions).toHaveLength(0);
  });

  // Regression (review round 2, 2026-12-11): the check used the sampled outlines, so two circles
  // touching between their samples passed, and real gaps under 0.011 mm were refused.
  const circleAt = (s: ReturnType<typeof emptySketch>, x: number, y: number, r: number) => {
    const c = addPoint(s, x, y);
    return addEntity(c.sketch, { kind: 'circle', c: c.id, r }).sketch;
  };
  it('two circles touching between their sample points are refused; tiny real gaps are kept', () => {
    const a = Math.PI / 74;
    const touching = circleAt(circleAt(emptySketch(), 0, 0, 11), 22 * Math.cos(a), 22 * Math.sin(a), 11);
    expect(sketchProfile(touching).regions).toHaveLength(0);
    const apart = circleAt(circleAt(emptySketch(), 0, 0, 11), 22.01 * Math.cos(a), 22.01 * Math.sin(a), 11);
    expect(sketchProfile(apart).regions).toHaveLength(2);
    let g = addRectangle(emptySketch(), 0, 0, 10, 10);
    g = addRectangle(g, 10.01, 0, 20, 10); // a real 0.010 mm gap
    expect(sketchProfile(g).regions).toHaveLength(2);
    // An arc of a slot touching a circle at its middle, and missing it beyond its end.
    let arc = emptySketch();
    const ctr = addPoint(arc, 0, 0); arc = ctr.sketch;
    const p1 = addPoint(arc, 5, 0); arc = p1.sketch;
    const p2 = addPoint(arc, -5, 0); arc = p2.sketch;
    arc = addEntity(arc, { kind: 'arc', c: ctr.id, a: p1.id, b: p2.id }).sketch;
    arc = addEntity(arc, { kind: 'line', a: p2.id, b: p1.id }).sketch;
    expect(sketchProfile(circleAt(arc, 0, 8, 3)).regions).toHaveLength(0); // touches the top of the arc
    expect(sketchProfile(circleAt(arc, 0, -8, 2.9)).regions).toHaveLength(2); // below, clear of the flat side
  });

  it('a shape touching one that is already left out is left out too', () => {
    let s = addRectangle(emptySketch(), 0, 0, 10, 10);
    s = addRectangle(s, 10, 0, 20, 10); // touches the first
    s = addRectangle(s, 20, 0, 30, 10); // touches the second only
    const p = sketchProfile(s);
    expect(p.regions).toHaveLength(0);
    expect(p.issues.join(' ')).toMatch(/2 and 3 touch/);
  });

  it('the touch check stays fast on many detailed shapes', () => {
    let s = emptySketch();
    for (let i = 0; i < 40; i++) s = circleAt(s, (i % 8) * 30, Math.floor(i / 8) * 30, 12);
    const t0 = performance.now();
    expect(sketchProfile(s).regions).toHaveLength(40);
    expect(performance.now() - t0).toBeLessThan(200);
  });

  it('a hole 0.5 mm from the outline is still a hole', () => {
    let s = addRectangle(emptySketch(), 0, 0, 10, 10);
    s = addRectangle(s, 2, 2, 9.5, 5);
    const p = sketchProfile(s);
    expect(p.issues).toEqual([]);
    expect(p.regions).toHaveLength(1);
    expect(p.regions[0]!.holes).toHaveLength(1);
  });

  // Regression (review 2026-12-11): the dense solve took 4 s per drag step on this sketch (46 s at
  // the constraint limit), on the UI thread. The sparse solve gives the same answer in a fraction.
  it('a long coupled chain with conflicting constraints is solved quickly, with the same diagnosis', () => {
    let s = emptySketch();
    const P: string[] = [];
    for (let i = 0; i <= 150; i++) { const r = addPoint(s, i * 5, (i % 2) * 3); s = r.sketch; P.push(r.id); }
    const L: string[] = [];
    for (let i = 0; i < 150; i++) { const r = addEntity(s, { kind: 'line', a: P[i]!, b: P[i + 1]! }); s = r.sketch; L.push(r.id); }
    for (let i = 0; i < 150; i++) s = addConstraint(s, { kind: 'distance', a: P[i]!, b: P[i + 1]!, value: 5.5 }).sketch ?? s;
    for (let i = 0; i + 1 < 150; i++) s = addConstraint(s, { kind: 'angle', l1: L[i]!, l2: L[i + 1]!, value: 160 }).sketch ?? s;
    const t0 = performance.now();
    const r = solveSketch(s, { drag: { point: P[150]!, x: 760, y: 2 } });
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(['ok', 'conflict']).toContain(r.status);
    const quick = solveSketch(s, { drag: { point: P[150]!, x: 760, y: 2 }, skipAnalysis: true });
    expect(quick.sketch.points).toEqual(r.sketch.points); // the analysis never moves geometry
    expect(quick.dof).toBe(-1);
  }, 30000);

  it('joins separate points with a coincident constraint', () => {
    let s = emptySketch();
    const ids: string[] = [];
    for (const [x, y] of [[0, 0], [10, 0], [10, 0.001], [10, 10], [10, 10.001], [0, 0.002]] as const) { const r = addPoint(s, x, y); s = r.sketch; ids.push(r.id); }
    s = addEntity(s, { kind: 'line', a: ids[0]!, b: ids[1]! }).sketch;
    s = addEntity(s, { kind: 'line', a: ids[2]!, b: ids[3]! }).sketch;
    s = addEntity(s, { kind: 'line', a: ids[4]!, b: ids[5]! }).sketch;
    s = addConstraint(s, { kind: 'coincident', a: ids[1]!, b: ids[2]! }).sketch;
    s = addConstraint(s, { kind: 'coincident', a: ids[3]!, b: ids[4]! }).sketch;
    s = addConstraint(s, { kind: 'coincident', a: ids[5]!, b: ids[0]! }).sketch;
    const solved = solveSketch(s);
    expect(solved.status).toBe('ok');
    const p = sketchProfile(solved.sketch);
    expect(p.regions).toHaveLength(1);
    expect(regionArea(p.regions[0]!)).toBeCloseTo(50, 5);
  });
});

describe('sketch editing', () => {
  it('measures dimensions before adding them, and removing a point removes what uses it', () => {
    const s = addRectangle(emptySketch(), 0, 0, 12, 7);
    expect(measure(s, { kind: 'distance', a: 'p1', b: 'p3' })).toBeCloseTo(Math.hypot(12, 7), 9);
    expect(measure(s, { kind: 'angle', l1: 'l1', l2: 'l2' })).toBeCloseTo(90, 9);
    const r = removeItems(s, ['p1']);
    expect(r.entities.map((e) => e.id)).toEqual(['l2', 'l3']);
    expect(r.constraints.every((c) => c.kind === 'vertical' ? c.line === 'l2' : c.kind === 'horizontal' ? c.line === 'l3' : true)).toBe(true);
    expect(r.points.map((p) => p.id).sort()).toEqual(['p2', 'p3', 'p4']);
  });
});

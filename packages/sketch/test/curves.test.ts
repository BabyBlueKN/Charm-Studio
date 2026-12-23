/** Bending lines and rounding corners (W-63, slice 6). */
import { describe, expect, it } from 'vitest';
import { addConstraint, addEntity, addPoint, addRectangle, bendBy, bendOf, bendThrough, cornerAt, distanceToEntity, dropUnused, emptySketch, entitySize, middleOf, moveLines, movePoint, removeItems, resizeShape, roundCorner, roundedCorners, setCorner, setEntitySize, sketchProfile, solveSketch, type ArcEntity, type SketchData } from '../src';

const box = () => addRectangle(emptySketch(), 0, 0, 30, 20);
const at = (s: SketchData, id: string) => { const p = s.points.find((q) => q.id === id)!; return [p.x, p.y] as const; };
const lines = (...pts: Array<[number, number]>) => {
  let s = emptySketch();
  for (const [x, y] of pts) s = addPoint(s, x, y).sketch;
  pts.forEach((_, i) => { s = addEntity(s, { kind: 'line', a: `p${i + 1}`, b: `p${((i + 1) % pts.length) + 1}` }).sketch; });
  return s;
};
const good = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Extract<T, { ok: true }>; };
/** How far a drawing is from being smooth where a rounding meets its lines, as an angle in radians. */
const kink = (s: SketchData): number => {
  const E = new Map(s.entities.map((e) => [e.id, e]));
  return Math.max(0, ...roundedCorners(s).flatMap((c) => c.on.map((id, i) => {
    const t = at(s, c.ends[i]!), o = at(s, c.centre), e = E.get(id)!, r = [t[0] - o[0], t[1] - o[1]];
    const n = e.kind === 'line' ? [at(s, e.b)[0] - at(s, e.a)[0], at(s, e.b)[1] - at(s, e.a)[1]] : e.kind === 'arc' ? [-(t[1] - at(s, e.c)[1]), t[0] - at(s, e.c)[0]] : [0, 1];
    return Math.abs(r[0]! * n[0]! + r[1]! * n[1]!) / (Math.hypot(...r) * Math.hypot(...n));
  })));
};
const isWhole = (s: SketchData) => {
  expect(solveSketch(s).status).toBe('ok');
  expect(solveSketch(s).maxResidual).toBeLessThan(1e-7);
  const p = sketchProfile(s);
  expect([p.regions.length, p.issues, p.chains.length]).toEqual([1, [], 0]);
  expect(kink(s)).toBeLessThan(1e-6);
};

describe('bending a line', () => {
  it.each([[15, 26], [15, 14], [8, 31], [28, 20.5], [40, 30]] as Array<[number, number]>)('goes through both ends and (%d, %d)', (x, y) => {
    const b = bendThrough(box(), 'l3', [x, y], 0.1)!, arc = b.sketch.entities.find((e) => e.id === 'l3') as ArcEntity;
    expect(arc.kind).toBe('arc');
    const c = at(b.sketch, arc.c), r = [at(b.sketch, 'p3'), at(b.sketch, 'p4'), [x, y] as const].map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
    expect(r[1]).toBeCloseTo(r[0]!, 9);
    expect(r[2]).toBeCloseTo(r[0]!, 9);
    // On the side that was pulled.
    expect(Math.sign(middleOf(b.sketch, 'l3')![1] - 20)).toBe(Math.sign(y - 20));
    for (const p of ['p1', 'p2', 'p3', 'p4']) expect(at(b.sketch, p)).toEqual(at(box(), p));
    expect(b.lost).toEqual([]);
  });

  it.each([6, -3, 0.5, 25])('by a number, %d mm outwards, and it says the same number back', (mm) => {
    for (const [id, out] of [['l1', [0, -1]], ['l2', [1, 0]], ['l3', [0, 1]], ['l4', [-1, 0]]] as const) {
      const from = middleOf(box(), id)!, b = bendBy(box(), id, mm, out)!, m = middleOf(b.sketch, id)!;
      expect([m[0] - from[0], m[1] - from[1]]).toEqual([expect.closeTo(out[0] * mm, 9), expect.closeTo(out[1] * mm, 9)]);
      expect(bendOf(b.sketch, id, out)).toBeCloseTo(mm, 9);
      const back = bendBy(b.sketch, id, 0, out)!.sketch;
      expect(back.entities.find((e) => e.id === id)!.kind).toBe('line');
      expect(bendOf(back, id, out)).toBe(0);
    }
  });

  it('a circle and a rounding have no bend to type', () => {
    const c = addPoint(emptySketch(), 0, 0), circle = addEntity(c.sketch, { kind: 'circle', c: c.id, r: 5 });
    expect([bendOf(circle.sketch, circle.id, [0, 1]), bendBy(circle.sketch, circle.id, 3, [0, 1])]).toEqual([null, null]);
    const r = good(roundCorner(box(), 'p1', 4)).sketch;
    expect(bendOf(r, roundedCorners(r)[0]!.arc, [0, 1])).toBeNull();
  });

  it('pulled straight again it is the line it was, with its rule and its typed size', () => {
    const s = good(setEntitySize(box(), 'l3', 45)).sketch;
    const bent = bendThrough(s, 'l3', [20, 30], 0.1)!.sketch;
    // Still level, and the size between its ends is still 45.
    const high = movePoint(bent, 'p3', 45, 25)!;
    expect(at(high, 'p4')[1]).toBeCloseTo(at(high, 'p3')[1], 7);
    expect(Math.abs(at(high, 'p3')[0] - at(high, 'p4')[0])).toBeCloseTo(45, 7);
    const back = bendThrough(bent, 'l3', [20, 20.05], 0.1)!.sketch;
    expect(back.entities).toEqual(s.entities);
    expect([...back.constraints].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...s.constraints].sort((a, b) => a.id.localeCompare(b.id)));
    expect(back.points).toHaveLength(4);
    expect(bendThrough(s, 'l3', [20, 20.05], 0.1)!.sketch).toBe(s);
  });

  it('says which rules a curve cannot keep, and does not bend a curve with a typed size', () => {
    const s = addConstraint(box(), { kind: 'angle', l1: 'l1', l2: 'l3', value: 180 }).sketch;
    expect(bendThrough(s, 'l3', [15, 26], 0.1)!.lost).toEqual(['angle']);
    const bent = bendThrough(box(), 'l3', [15, 26], 0.1)!.sketch;
    const sized = good(setEntitySize(bent, 'l3', 50)).sketch;
    expect(entitySize(sized, 'l3')!.mm).toBeCloseTo(50, 7);
    expect(bendThrough(sized, 'l3', [15, 29], 0.1)).toBeNull();
    // Its corners stay: only the bend changes.
    for (const p of ['p1', 'p2', 'p3', 'p4']) at(sized, p).forEach((v, i) => expect(v).toBeCloseTo(at(box(), p)[i]!, 7));
  });

  it('moving a corner next to a curve leaves the other corners and the look of the curve', () => {
    const s = bendThrough(lines([0, 0], [30, 0], [30, 20], [0, 20]), 'l3', [15, 26], 0.1)!.sketch;
    const m = movePoint(s, 'p3', 36, 24)!;
    for (const p of ['p1', 'p2', 'p4']) expect(at(m, p).map((v) => +v.toFixed(7))).toEqual([...at(s, p)]);
    const bend = (k: SketchData) => { const a = at(k, 'p3'), b = at(k, 'p4'), q = middleOf(k, 'l3')!; return Math.hypot(q[0] - (a[0] + b[0]) / 2, q[1] - (a[1] + b[1]) / 2) / Math.hypot(a[0] - b[0], a[1] - b[1]); };
    expect(bend(m)).toBeCloseTo(bend(s), 7);
  });
});

describe('rounding a corner', () => {
  it('is smooth, keeps its corner, and 0 makes it sharp again', () => {
    const s = box(), r = good(setCorner(s, 'p3', 5)).sketch;
    isWhole(r);
    expect(at(r, 'p3')).toEqual([30, 20]);
    expect(cornerAt(r, 'p3')).toMatchObject({ point: 'p3', r: 5 });
    // Sizes are those of the box, not of what is left of its lines.
    expect(entitySize(r, 'l3')!.mm).toBeCloseTo(30, 9);
    expect(solveSketch(r).redundant).toEqual([]);
    expect(solveSketch(r).dof).toBe(solveSketch(s).dof);
    expect(good(setCorner(r, 'p3', 0)).sketch).toEqual(s);
    expect(good(setCorner(good(setCorner(r, 'p3', 8)).sketch, 'p3', 5)).sketch).toEqual(r);
  });

  it('says how far it can go', () => {
    const r = roundCorner(box(), 'p3', 25);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.most).toBeCloseTo(20, 1);
    // Beside another rounded corner there is less.
    const one = good(setCorner(box(), 'p2', 12)).sketch, two = roundCorner(one, 'p3', 9);
    expect(two.ok).toBe(false);
    if (!two.ok) expect(two.most).toBeCloseTo(8, 1);
    expect(cornerAt(addPoint(box(), 5, 5).sketch, 'p5')).toBeNull();
    // A smooth place is not a corner.
    expect(cornerAt(lines([0, 0], [10, 0], [20, 0], [10, 9]), 'p2')).toBeNull();
  });

  it('stays smooth when its corner, a line or the shape is moved, and when it is sized and scaled', () => {
    let s = lines([0, 0], [40, 2], [35, 30], [3, 24]);
    s = good(setCorner(s, 'p2', 6)).sketch;
    s = good(setCorner(s, 'p3', 4)).sketch;
    isWhole(s);
    const p = movePoint(s, 'p3', 41, 36)!;
    isWhole(p);
    expect(at(p, 'p3')).toEqual([41, 36]);
    // The other corners do not go along.
    for (const k of ['p1', 'p2', 'p4']) at(p, k).forEach((v, i) => expect(v).toBeCloseTo(at(s, k)[i]!, 7));
    const l = moveLines(s, new Set(['l2']), 5, 1, false)!;
    isWhole(l);
    at(l, 'p2').forEach((v, i) => expect(v).toBeCloseTo([45, 3][i]!, 9));
    at(l, 'p1').forEach((v, i) => expect(v).toBeCloseTo(at(s, 'p1')[i]!, 7));
    const w = moveLines(s, new Set(s.entities.map((e) => e.id)), 7, -3, true)!;
    isWhole(w);
    expect(at(w, 'p2')).toEqual([47, -1]);
    const big = good(resizeShape(s, 'wide', 80, true, new Set(s.entities.map((e) => e.id)))).sketch;
    isWhole(big);
    expect(cornerAt(big, 'p2')!.r / cornerAt(big, 'p3')!.r).toBeCloseTo(1.5, 6);
    const sized = good(setEntitySize(s, 'l1', 50)).sketch;
    isWhole(sized);
    expect(entitySize(sized, 'l1')).toMatchObject({ mm: expect.closeTo(50, 6), typed: expect.any(String) });
    expect(cornerAt(sized, 'p2')!.r).toBeCloseTo(6, 7);
  });

  it('typed sizes and rules of a box hold with all its corners rounded', () => {
    let s = good(setEntitySize(good(setEntitySize(box(), 'l1', 30)).sketch, 'l2', 20)).sketch;
    s = addConstraint(s, { kind: 'equal', e1: 'l2', e2: 'l4' }).sketch;
    for (const k of ['p1', 'p2', 'p3', 'p4']) s = good(setCorner(s, k, 3)).sketch;
    isWhole(s);
    const big = good(setEntitySize(s, 'l1', 45)).sketch;
    isWhole(big);
    expect([entitySize(big, 'l1')!.mm, entitySize(big, 'l2')!.mm, entitySize(big, 'l4')!.mm].map((v) => +v.toFixed(6))).toEqual([45, 20, 20]);
    // One side cannot get shorter than its two roundings.
    expect(setEntitySize(s, 'l2', 5).ok).toBe(false);
  });

  it('works between a line and a curve and between two curves, also when they are bent further', () => {
    let s = bendThrough(box(), 'l3', [15, 28], 0.1)!.sketch;
    s = good(setCorner(s, 'p3', 3)).sketch;
    isWhole(s);
    s = bendThrough(s, 'l2', [34, 10], 0.1)!.sketch;
    isWhole(s);
    expect(cornerAt(s, 'p3')!.r).toBeCloseTo(3, 7);
    isWhole(movePoint(s, 'p3', 33, 22)!);
    s = bendThrough(s, 'l3', [15, 32], 0.1)!.sketch;
    isWhole(s);
    const sharp = good(setCorner(s, 'p3', 0)).sketch;
    expect(sharp.points).toHaveLength(6);
    expect(sharp.constraints.map((c) => c.kind).sort()).toEqual(['distanceX', 'distanceY', 'horizontal', 'vertical']);
  });

  it('the corner stays when something else is deleted', () => {
    let s = good(setCorner(box(), 'p3', 5)).sketch;
    const n = addPoint(addPoint(s, 5, 5).sketch, 9, 9);
    s = addEntity(n.sketch, { kind: 'line', a: s.points.length ? n.sketch.points.at(-2)!.id : '', b: n.id }).sketch;
    const left = removeItems(s, [s.entities.at(-1)!.id]);
    expect(cornerAt(left, 'p3')!.r).toBe(5);
    isWhole(left);
  });
});

it('a line or circle that was begun and left leaves no point behind', () => {
  const s = addPoint(box(), 9, 9);
  expect(dropUnused(s.sketch, [s.id])).toEqual(box());
  expect(dropUnused(box(), ['p1', 'p9'])).toEqual(box());
});

it('a curve is only where it is drawn, not on the rest of its circle', () => {
  const s = bendThrough(box(), 'l3', [15, 26], 0.1)!.sketch, arc = s.entities.find((e) => e.id === 'l3') as ArcEntity, P = new Map(s.points.map((p) => [p.id, p])), c = P.get(arc.c)!, r = 26 - c.y;
  expect(distanceToEntity(arc, [15, 27], P)).toBeCloseTo(1, 9);
  expect(distanceToEntity(arc, [15, c.y - r], P)).toBeGreaterThan(20);
  expect(distanceToEntity(arc, [31, 20], P)).toBeCloseTo(1, 9);
});

/** The list of shapes and dragging a line or a whole shape (W-63, slice 4). */
import { describe, expect, it } from 'vitest';
import { addConstraint, addEntity, addPoint, addRectangle, drawnShapes, emptySketch, moveLines, movePoints, removeItems, resizeShape, setEntitySize, shapeAt, sketchExtent, solveSketch, wholeShape, type SketchData } from '../src';

const circle = (s: SketchData, x: number, y: number, r: number) => {
  const c = addPoint(s, x, y);
  return addEntity(c.sketch, { kind: 'circle', c: c.id, r }).sketch;
};
const box = () => addRectangle(emptySketch(), 0, 0, 30, 20); // l1 bottom, l2 right, l3 top, l4 left
const at = (s: SketchData, id: string) => { const p = s.points.find((q) => q.id === id)!; return [p.x, p.y]; };
const near = (x: number, y: number) => [expect.closeTo(x, 6), expect.closeTo(y, 6)];
const sized = (s: SketchData, id: string, mm: number) => { const r = setEntitySize(s, id, mm); if (!r.ok) throw new Error('refused'); return r.sketch; };
const ok = (s: SketchData | null): SketchData => { expect(s && solveSketch(s).status).toBe('ok'); return s!; };

describe('the list of shapes', () => {
  it('one for each outline with its holes, one for each open line, in the order they were begun', () => {
    let s = circle(addRectangle(box(), 5, 5, 12, 12), 20, 10, 4); // two holes
    s = circle(s, 60, 10, 5);
    const a = addPoint(s, 80, 0), b = addPoint(a.sketch, 90, 0), c = addPoint(b.sketch, 90, 9);
    s = addEntity(addEntity(c.sketch, { kind: 'line', a: a.id, b: b.id }).sketch, { kind: 'line', a: b.id, b: c.id }).sketch;
    const list = drawnShapes(s);
    expect(list.map((d) => [d.state, d.circle, d.holes.length, d.outline.length])).toEqual([['closed', false, 2, 4], ['closed', true, 0, 1], ['open', false, 0, 2]]);
    expect(list[0]!.ids.size).toBe(9);
  });

  it('nothing for an empty drawing or a helper line; what cannot be a shape says so', () => {
    expect(drawnShapes(emptySketch())).toEqual([]);
    const s = box();
    expect(drawnShapes({ ...s, entities: s.entities.map((e) => ({ ...e, construction: true })) })).toEqual([]);
    // Overlapping boxes, and a box with a line on its corner.
    expect(drawnShapes(addRectangle(s, 10, 10, 50, 50)).map((d) => d.state)).toEqual(['bad', 'bad']);
    const p = addPoint(s, 50, 50);
    expect(drawnShapes(addEntity(p.sketch, { kind: 'line', a: 'p1', b: p.id }).sketch).map((d) => d.state)).toEqual(['bad']);
  });

  it('rings around one middle, and a circle with its middle on a corner, are shapes of their own', () => {
    let s = circle(emptySketch(), 0, 0, 20);
    s = addEntity(s, { kind: 'circle', c: 'p1', r: 10 }).sketch;
    s = addEntity(s, { kind: 'circle', c: 'p1', r: 5 }).sketch;
    const list = drawnShapes(s);
    expect(list.map((d) => [d.outline, [...d.ids], d.holes.length])).toEqual([[['c1'], ['c1', 'c2', 'c3'], 1], [['c3'], ['c3'], 0]]);
    expect(shapeAt(list, [15, 0])).toEqual(new Set(['c1', 'c2', 'c3']));
    expect(shapeAt(list, [7, 0])).toEqual(new Set(['c2', 'c3']));
    expect(shapeAt(list, [1, 0])).toEqual(new Set(['c3']));
    expect(shapeAt(list, [30, 0])).toBeNull();
  });

  it('points joined by a rule are one corner', () => {
    let s = removeItems(box(), ['l4']);
    const a = addPoint(s, 0, 20), b = addPoint(a.sketch, 0, 0);
    s = addEntity(b.sketch, { kind: 'line', a: a.id, b: b.id }).sketch;
    expect(drawnShapes(s).map((d) => d.state)).toEqual(['open', 'open']);
    s = addConstraint(addConstraint(s, { kind: 'coincident', a: a.id, b: 'p4' }).sketch, { kind: 'coincident', a: b.id, b: 'p1' }).sketch;
    expect(drawnShapes(s).map((d) => [d.state, d.outline.length])).toEqual([['closed', 4]]);
  });

  it('a hole is sized with its shape, and also alone', () => {
    const s = addRectangle(box(), 10, 5, 20, 15); // hole l5 to l8
    const whole = resizeShape(s, 'wide', 60, true, wholeShape(s, ['l1']));
    if (!whole.ok) throw new Error('refused');
    expect(sketchExtent(whole.sketch, new Set(['l5', 'l6', 'l7', 'l8']))).toEqual({ min: near(20, 10), max: near(40, 30) });
    const hole = wholeShape(s, ['l5']);
    expect([...hole]).toEqual(['l5', 'l6', 'l7', 'l8']);
    const alone = resizeShape(s, 'wide', 5, true, hole);
    expect(alone.ok && sketchExtent(alone.sketch, new Set(['l1', 'l2', 'l3', 'l4']))).toEqual({ min: near(0, 0), max: near(30, 20) });
  });
});

describe('dragging a line', () => {
  const l = new Set(['l3']);
  it('the top of a box goes up, and sideways the box goes along', () => {
    const s = ok(moveLines(box(), l, 5, 7, false));
    expect(s.points.map((p) => [p.x, p.y])).toEqual([near(5, 0), near(35, 0), near(35, 27), near(5, 27)]);
  });

  it('a typed size is kept: the other side comes along', () => {
    const s = ok(moveLines(sized(box(), 'l2', 20), l, 0, 7, false));
    expect([at(s, 'p1'), at(s, 'p3')]).toEqual([near(0, 7), near(30, 27)]);
  });

  it('pinned on one side it goes only where the rules let it', () => {
    const pinned = addConstraint(box(), { kind: 'fixed', point: 'p1', x: 0, y: 0 }).sketch;
    const s = ok(moveLines(pinned, l, 5, 7, false));
    expect([at(s, 'p1'), at(s, 'p3')]).toEqual([near(0, 0), near(30, 27)]);
  });

  it('a circle keeps its size', () => {
    const s = ok(moveLines(circle(emptySketch(), 3, 4, 5), new Set(['c1']), 2, 1, false));
    expect(at(s, 'p1')).toEqual(near(5, 5));
    expect(s.entities[0]).toMatchObject({ r: 5 });
  });
});

describe('dragging a whole shape', () => {
  const all = new Set(['l1', 'l2', 'l3', 'l4']);
  it('moves it with its rules and sizes as it is, and nothing else', () => {
    const s = sized(circle(box(), 60, 10, 5), 'l1', 30);
    const r = ok(moveLines(s, all, 3, -4, true));
    expect(r.points.map((p) => [p.x, p.y])).toEqual([near(3, -4), near(33, -4), near(33, 16), near(3, 16), near(60, 10)]);
    expect(r.constraints).toBe(s.constraints);
  });

  it('a pinned one stays', () => {
    const s = addConstraint(box(), { kind: 'fixed', point: 'p2', x: 30, y: 0 }).sketch;
    expect(moveLines(s, all, 3, 0, true)).toBeNull();
  });

  it('what a rule ties to it follows; against a pin it goes the way that is left', () => {
    let s = addConstraint(circle(box(), 60, 0, 5), { kind: 'distanceY', a: 'p2', b: 'p5', value: 0 }).sketch;
    const r = ok(moveLines(s, all, 3, 8, true));
    expect([at(r, 'p1'), at(r, 'p3'), at(r, 'p5')]).toEqual([near(3, 8), near(33, 28), near(60, 8)]);
    s = addConstraint(s, { kind: 'fixed', point: 'p5', x: 60, y: 0 }).sketch;
    const t = ok(moveLines(s, all, 3, 8, true));
    expect([at(t, 'p1'), at(t, 'p3'), at(t, 'p5')]).toEqual([near(3, 0), near(33, 20), near(60, 0)]);
  });
});

describe('several corners at once', () => {
  it('go together, with level and upright lines kept, or not at all when one is pinned', () => {
    const s = addRectangle(emptySketch(), 0, 0, 30, 20), at = (k: typeof s, id: string) => { const p = k.points.find((q) => q.id === id)!; return [p.x, p.y]; };
    const up = movePoints(s, ['p3', 'p4'], 0, 5)!;
    expect(['p1', 'p2', 'p3', 'p4'].map((id) => at(up, id).map((v) => Number(v!.toFixed(6))))).toEqual([[0, 0], [30, 0], [30, 25], [0, 25]]);
    const pinned = addConstraint(s, { kind: 'fixed', point: 'p4', x: 0, y: 20 }).sketch;
    expect(movePoints(pinned, ['p3', 'p4'], 0, 5)).toBeNull();
  });
});

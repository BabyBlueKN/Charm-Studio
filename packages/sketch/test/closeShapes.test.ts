import { describe, expect, it } from 'vitest';
import { addConstraint, addEntity, addPoint, addRectangle, closeShapes, emptySketch, openLines, sketchProfile, type SketchData } from '../src';

/** Connected lines through the points; each call adds points of its own. */
function line(s: SketchData, ...pts: Array<[number, number]>): SketchData {
  let prev = '';
  for (const [x, y] of pts) {
    const p = addPoint(s, x, y);
    s = prev ? addEntity(p.sketch, { kind: 'line', a: prev, b: p.id }).sketch : p.sketch;
    prev = p.id;
  }
  return s;
}
const shapes = (s: SketchData) => { const p = sketchProfile(s); return { closed: p.regions.length, open: p.chains.length, issues: p.issues }; };

describe('closing a shape that was left open', () => {
  it('joins the two loose ends of one line', () => {
    const s = line(emptySketch(), [0, 0], [30, 0], [30, 20], [15, 32], [0, 20]);
    expect(openLines(s)[0]!.ends.map((p) => [p.x, p.y])).toEqual([[0, 0], [0, 20]]);
    const r = closeShapes(s)!;
    expect(r.lines).toHaveLength(1);
    expect(shapes(r.sketch)).toEqual({ closed: 1, open: 0, issues: [] });
  });

  it('closes two shapes far apart each on its own', () => {
    const r = closeShapes(line(line(emptySketch(), [0, 0], [10, 0], [10, 10]), [100, 0], [110, 0], [110, 10]))!;
    expect(shapes(r.sketch)).toEqual({ closed: 2, open: 0, issues: [] });
  });

  it('joins two halves with small gaps between them into one shape', () => {
    const r = closeShapes(line(line(emptySketch(), [9, 0], [0, 0], [0, 20], [9, 20]), [10, 0], [20, 0], [20, 20], [10, 20]))!;
    expect(r.lines).toHaveLength(2);
    expect(shapes(r.sketch)).toEqual({ closed: 1, open: 0, issues: [] });
  });

  it('joins ends that lie on each other without a line of no length', () => {
    const r = closeShapes(line(emptySketch(), [0, 0], [10, 0], [10, 10], [0, 0]))!;
    expect(r.lines).toHaveLength(0);
    expect(r.sketch.constraints.map((c) => c.kind)).toEqual(['coincident']);
    expect(shapes(r.sketch)).toEqual({ closed: 1, open: 0, issues: [] });
  });

  it('makes single separate lines into one shape', () => {
    const r = closeShapes(line(line(line(emptySketch(), [0, 0], [10, 0]), [11, 1], [11, 9]), [10, 10], [0, 10]))!;
    expect(shapes(r.sketch)).toEqual({ closed: 1, open: 0, issues: [] });
  });

  it('closes a single curve with its straight side', () => {
    let s = emptySketch();
    for (const [x, y] of [[0, 0], [10, 0], [-10, 0]] as const) s = addPoint(s, x, y).sketch;
    s = addEntity(s, { kind: 'arc', c: 'p1', a: 'p2', b: 'p3' }).sketch;
    expect(shapes(closeShapes(s)!.sketch)).toEqual({ closed: 1, open: 0, issues: [] });
  });

  it('leaves alone what cannot be closed: one line, a straight run, a branch, a finished shape', () => {
    expect(closeShapes(line(emptySketch(), [0, 0], [10, 0]))).toBeNull();
    expect(closeShapes(line(emptySketch(), [0, 0], [10, 0], [20, 0]))).toBeNull();
    let s = line(emptySketch(), [0, 0], [10, 0], [20, 10]);
    const p = addPoint(s, 20, -10);
    s = addEntity(p.sketch, { kind: 'line', a: 'p2', b: p.id }).sketch;
    expect(closeShapes(s)).toBeNull();
    expect(closeShapes(addRectangle(emptySketch(), 0, 0, 10, 10))).toBeNull();
    expect(closeShapes(emptySketch())).toBeNull();
  });

  it('counts points joined by a rule as one corner', () => {
    const s = addConstraint(line(line(emptySketch(), [0, 0], [10, 0]), [10, 0], [10, 10]), { kind: 'coincident', a: 'p2', b: 'p3' }).sketch;
    expect(openLines(s)).toHaveLength(1);
    expect(shapes(closeShapes(s)!.sketch).closed).toBe(1);
  });
});

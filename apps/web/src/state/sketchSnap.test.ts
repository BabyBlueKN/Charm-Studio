import { describe, expect, it } from 'vitest';
import { addConstraint, addEntity, addPoint, addRectangle, emptySketch, type SketchData } from '@charm-studio/sketch';
import { snapSketchPoint } from './sketchSnap';
import type { SnapOptions, XY } from './snapping';

const opts = (o: Partial<SnapOptions> = {}): SnapOptions => ({ kinds: { edges: true, points: true, spacing: true, inset: true }, gridMm: 1, insetMm: 2, toleranceMm: 0.5, ...o });
const NONE = { edges: false, points: false, spacing: false, inset: false };
/** One line from (10.3, 4.2) to (30.3, 14.2): middle (20.3, 9.2). */
function line(): { s: SketchData; a: string; b: string; l: string } {
  const a = addPoint(emptySketch(), 10.3, 4.2), b = addPoint(a.sketch, 30.3, 14.2), l = addEntity(b.sketch, { kind: 'line', a: a.id, b: b.id });
  return { s: l.sketch, a: a.id, b: b.id, l: l.id };
}
const near = (p: XY, q: XY) => p.forEach((v, i) => expect(v).toBeCloseTo(q[i]!, 9));

describe('points of a sketch', () => {
  it('land on other points, the middle of a line and the origin', () => {
    const { s } = line();
    near(snapSketchPoint(s, null, [10.5, 4.4], opts()).at, [10.3, 4.2]);
    const m = snapSketchPoint(s, null, [20.1, 9.4], opts());
    near(m.at, [20.3, 9.2]);
    near(m.guides.point!, [20.3, 9.2]);
    near(snapSketchPoint(s, null, [0.2, -0.3], opts({ gridMm: null })).at, [0, 0]);
  });

  it('come straight above and level with other points, exactly, with the grid on the other axis', () => {
    const { s } = line(), r = snapSketchPoint(s, null, [10.6, 22.1], opts());
    expect(r.at).toEqual([10.3, 22]);
    expect(r.guides).toMatchObject({ guideX: 10.3, guideY: null });
    expect(snapSketchPoint(s, null, [40.2, 14.4], opts()).at).toEqual([40, 14.2]);
    // The origin's own lines count without the grid.
    expect(snapSketchPoint(s, null, [45, 0.3], opts({ gridMm: null })).at).toEqual([45, 0]);
  });

  it('go where the pointer is with Alt, or out of reach', () => {
    const { s } = line();
    expect(snapSketchPoint(s, null, [10.5, 4.4], opts({ off: true }))).toMatchObject({ at: [10.5, 4.4], guides: { point: null } });
    expect(snapSketchPoint(s, null, [16.31, 40.77], opts({ gridMm: null })).at).toEqual([16.31, 40.77]);
  });

  it('follow the choices of the snap menu, but a new line always joins the end of another', () => {
    const { s, b } = line(), off = opts({ kinds: NONE });
    expect(snapSketchPoint(s, null, [20.1, 9.4], off).at).toEqual([20, 9]);
    near(snapSketchPoint(s, null, [30.5, 14.4], off).at, [30.3, 14.2]);
    // Dragging a point onto another one is snapping, not joining.
    expect(snapSketchPoint(s, b, [10.4, 4.4], off).at).toEqual([10, 4]);
    near(snapSketchPoint(s, b, [10.5, 4.4], opts()).at, [10.3, 4.2]);
  });

  it('a dragged point does not snap to itself, to the middle of its own line, or to what moves along', () => {
    const { s, b } = line();
    expect(snapSketchPoint(s, b, [30.45, 14.35], opts({ gridMm: null })).at).toEqual([30.45, 14.35]);
    expect(snapSketchPoint(s, b, [20.1, 9.4], opts({ gridMm: null })).at).toEqual([20.1, 9.4]);
    // A rectangle: dragging the corner (30, 20) takes the sides through it along, not the corner (0.25, 0.25).
    const r = addRectangle(emptySketch(), 0.25, 0.25, 30, 20), corner = r.points.find((p) => p.x === 30 && p.y === 20)!.id;
    expect(snapSketchPoint(r, corner, [30.2, 20.2], opts({ gridMm: null })).at).toEqual([30.2, 20.2]);
    expect(snapSketchPoint(r, corner, [0.4, 12.7], opts({ gridMm: null })).at[0]).toBe(0.25);
  });

  it('a joined point moves along with all that is joined to it', () => {
    const { s, a, b } = line(), c = addPoint(s, 30.3, 14.2), j = addConstraint(c.sketch, { kind: 'coincident', a: b, b: c.id }).sketch;
    expect(snapSketchPoint(j, c.id, [30.45, 14.35], opts({ gridMm: null })).at).toEqual([30.45, 14.35]);
    near(snapSketchPoint(j, c.id, [10.4, 4.3], opts()).at, [j.points.find((p) => p.id === a)!.x, 4.2]);
  });
});

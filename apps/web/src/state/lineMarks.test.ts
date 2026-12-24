import { describe, expect, it } from 'vitest';
import { designFromOutlines } from '@charm-studio/document';
import { totalArea, type Region, type Ring } from '@charm-studio/contours';
import { applyLineMarks, asRegions, changeMarks, lineFacts, lineView, pieceShape, previewLineMarks, type LineChange, type LineMark } from './designOps';

const box = (x0: number, y0: number, x1: number, y1: number): Ring => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const disc = (x: number, y: number, r: number): Ring => Array.from({ length: 48 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 24), y + r * Math.sin((i * Math.PI) / 24)]);
const eye: Region = { outer: disc(0, 0, 3), holes: [disc(-1, 1, 0.7).reverse()] };
const line: Region = { outer: box(-8, -8, 8, -7), holes: [] };

function setup(...rs: Region[]) {
  const d = designFromOutlines(rs, { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
  const start: Record<string, LineMark> = Object.fromEntries(d.entities.map((e) => [e.id, { was: pieceShape(e), byMm: 0, smooth: 0, inside: 'drawn' as const, ringMm: 0 }]));
  const facts = lineFacts(d, start);
  const after = (...changes: LineChange[]) => {
    const marks = changes.reduce((m, c) => changeMarks(m, facts, c), start), now = structuredClone(d);
    applyLineMarks(now, marks);
    return { marks, d: now, view: lineView(marks, lineFacts(d, marks)), area: totalArea(now.entities.flatMap(asRegions)) };
  };
  return { d, start, facts, after };
}
const points = (d: ReturnType<typeof setup>['d']) => d.entities.map((e) => asRegions(e));

describe('line thickness, smooth lines and the inside together (W-66)', () => {
  it('shows the real thickness, sets that thickness, and goes back to the very same points', () => {
    const { d, start, facts, after } = setup(line, { outer: box(-8, -12, 8, -11), holes: [] });
    expect(lineView(start, facts)).toMatchObject({ widthMm: 1, about: false, smooth: 0, note: null });
    expect(lineView(changeMarks(start, facts, { smooth: 1 }), facts)).toMatchObject({ smooth: 1, note: 'even' });
    const thick = after({ widthMm: 1.4 });
    expect(thick.view.widthMm).toBe(1.4);
    const b = asRegions(thick.d.entities[0]!)[0]!.outer.map((q) => q[1]);
    expect(Math.max(...b) - Math.min(...b)).toBeCloseTo(1.4, 2);
    expect(points(after({ widthMm: 1.4 }, { widthMm: 0.6 }, { smooth: 0.5 }, { smooth: 0 }, { widthMm: 1 }).d)).toEqual(points(d));
  });

  it('gives the same whatever is moved first', () => {
    const { after } = setup(eye, line);
    expect(points(after({ widthMm: 1.3 }, { smooth: 0.6 }).d)).toEqual(points(after({ smooth: 0.6 }, { widthMm: 1.3 }).d));
  });

  it('fills an eye, makes it hollow and gives its highlight back', () => {
    const { d, start, facts, after } = setup(eye);
    expect(lineView(start, facts)).toMatchObject({ widthMm: null, inside: 'drawn', choices: ['drawn', 'filled', 'hollow'], tooSmall: false, note: 'filled' });
    expect(after({ inside: 'filled' }).d.entities[0]).toMatchObject({ holes: [] });
    // An untouched picture is as drawn, also when only some of its pieces have something cut out; after a change of one they differ.
    const [id, mark] = Object.entries(start)[0]!, whole = 'outer' in mark.was ? { ...mark, was: { ...mark.was, holes: [] } } : mark;
    expect(lineView({ ...start, other: whole }, facts).inside).toBe('drawn');
    expect(lineView({ [id]: { ...mark, inside: 'hollow' }, other: whole }, facts).inside).toBeNull();
    const ring = after({ inside: 'hollow' }, { widthMm: 0.8 });
    expect(ring.view).toMatchObject({ widthMm: 0.8, inside: 'hollow' });
    expect(ring.area).toBeCloseTo(Math.PI * (9 - 2.2 ** 2), 0);
    expect(points(after({ inside: 'hollow' }, { widthMm: 1.2 }, { inside: 'drawn' }).d)).toEqual(points(d));
  });

  it('never makes a ring thinner than the thinnest line, or thicker than its shape', () => {
    const { after } = setup(eye);
    expect(after({ inside: 'hollow' }, { widthMm: 0.1 }).view.widthMm).toBe(0.5);
    const most = after({ inside: 'hollow' }, { widthMm: 9 });
    expect(most.d.entities[0]).toMatchObject({ holes: [expect.anything()] });
  });

  it('says when a part is too small to be hollow, and leaves it as it is', () => {
    const { d, start, facts, after } = setup({ outer: disc(0, 0, 0.6), holes: [] });
    expect(lineView(start, facts).tooSmall).toBe(true);
    expect(points(after({ inside: 'hollow' }).d)).toEqual(points(d));
  });

  it('draws the shapes a slider would give', () => {
    const { d, start, facts, after } = setup(eye, line);
    for (const c of [{ widthMm: 1.3 }, { widthMm: 0.7 }, { smooth: 1 }] satisfies LineChange[])
      expect(Math.abs(totalArea(previewLineMarks(d, changeMarks(start, facts, c))) - after(c).area)).toBeLessThan(0.3);
  });
});

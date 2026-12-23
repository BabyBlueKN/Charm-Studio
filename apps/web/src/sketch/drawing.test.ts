import { describe, expect, it } from 'vitest';
import { addConstraint, addEntity, addPoint, addRectangle, emptySketch, type SketchData } from '@charm-studio/sketch';
import { cookieOutline, outlineNotes } from './cookieOutline';
import { canUndo, hold, HISTORY_STEPS, NOTHING_PENDING, record, redo, startHistory, undo } from './drawingHistory';
import { CLASH, describeSketch, freedomWords, shapeNames } from './words';

describe('undo in the drawing window', () => {
  const line = (...at: string[]) => ({ tool: 'line', at });

  it('steps back a line being drawn, corner by corner, and forward again', () => {
    let h = startHistory('');
    h = record(h, 'a', line('p1'));
    h = record(h, 'ab', line('p1', 'p2'));
    h = record(h, 'abc', line('p1', 'p2', 'p3'));
    const back = undo(h).history;
    expect(back.now).toEqual({ data: 'ab', pending: line('p1', 'p2') });
    expect(redo(back).history.now).toEqual(h.now);
    // Another corner instead: what was undone is gone.
    expect(record(back, 'abd', line('p1', 'p2', 'p4')).future).toEqual([]);
    expect(undo(undo(back).history).history.now).toEqual({ data: '', pending: NOTHING_PENDING });
  });

  it('lets go of the first corner of a box without taking away what was there', () => {
    const h = hold(record(startHistory('x'), 'xy', NOTHING_PENDING), { tool: 'rect', at: ['0,0'] });
    const back = undo(h);
    expect(back.history.now).toEqual({ data: 'xy', pending: NOTHING_PENDING });
    expect(undo(back.history).history.now.data).toBe('x');
    expect(canUndo(hold(startHistory('x'), { tool: 'rect', at: ['0,0'] }))).toBe(true);
  });

  it('makes no step of a change that changes nothing, and keeps a limited number', () => {
    const h = startHistory({ a: 1 });
    expect(canUndo(record(h, { a: 1 }, NOTHING_PENDING))).toBe(false);
    expect(undo(h).history).toBe(h);
    expect(redo(h).history).toBe(h);
    let long = startHistory(0);
    for (let i = 1; i <= HISTORY_STEPS + 20; i++) long = record(long, i, NOTHING_PENDING);
    expect(long.past).toHaveLength(HISTORY_STEPS);
  });

  it('tells where a change was made, so that outline can be shown', () => {
    const h = record(record(startHistory(0), 1, NOTHING_PENDING, 2), 2, NOTHING_PENDING, 0);
    const one = undo(h), two = undo(one.history);
    expect([one.place, two.place, undo(two.history).place]).toEqual([0, 2, null]);
    expect(redo(two.history).place).toBe(2);
  });
});

describe('what is said about a drawing', () => {
  const lines = (...pts: Array<[number, number]>): SketchData => {
    let s = emptySketch();
    for (const [x, y] of pts) s = addPoint(s, x, y).sketch;
    for (let i = 1; i < pts.length; i++) s = addEntity(s, { kind: 'line', a: `p${i}`, b: `p${i + 1}` }).sketch;
    return s;
  };
  const say = (s: SketchData, path = false) => { const d = describeSketch(s, undefined, path); return [d.text, d.tone, d.open]; };
  const box = addRectangle(emptySketch(), 0, 0, 30, 20);

  it('an open shape is not said to be fine', () => {
    expect(say(emptySketch())).toEqual(['Nothing drawn yet.', 'none', false]);
    expect(say(lines([0, 0], [10, 0], [10, 10]))).toEqual(['Not closed yet.', 'warn', true]);
    expect(say(box)).toEqual(['The shape is closed.', 'ok', false]);
    expect(say(addRectangle(box, 5, 5, 10, 10))).toEqual(['The shape is closed, with a hole.', 'ok', false]);
    expect(say(addRectangle(box, 50, 5, 60, 10))).toEqual(['2 closed shapes.', 'ok', false]);
  });

  it('a path may be open, but is one line', () => {
    expect(say(lines([0, 0], [10, 0], [10, 10]), true)).toEqual(['The path is one line.', 'ok', false]);
    expect(say(addRectangle(box, 50, 5, 60, 10), true)[1]).toBe('warn');
  });

  it('says what is wrong without the words of the solver', () => {
    const clash = addConstraint(addConstraint(lines([0, 0], [10, 0]), { kind: 'distance', a: 'p1', b: 'p2', value: 5 }).sketch, { kind: 'distance', a: 'p1', b: 'p2', value: 9 }).sketch;
    expect(say(clash)).toEqual([CLASH, 'error', false]);
    expect(say(addRectangle(box, 10, 10, 50, 50))[0]).toBe('Two shapes touch or overlap. Keep a gap between them, or draw them as one.');
    for (const text of [say(clash)[0], say(addRectangle(box, 10, 10, 50, 50))[0], freedomWords(0), freedomWords(4)]) expect(text).not.toMatch(/constrain|degree|coincident|profile|redundant/i);
  });
});

describe('a drawing as the edge of a cookie', () => {
  const box = (s: SketchData, x: number, y: number, w: number, h: number) => addRectangle(s, x, y, x + w, y + h);
  const problem = (s: SketchData) => { const o = cookieOutline(s); return 'problem' in o ? o.problem : null; };
  const good = (s: SketchData) => { const o = cookieOutline(s); if ('problem' in o) throw new Error(o.problem); return o; };

  it('takes the outer edge and tells when something else was drawn', () => {
    const plain = good(box(emptySketch(), 5, 5, 40, 30));
    expect([plain.longestMm, plain.extra, plain.outline.length, plain.outline[0]!.outer.length]).toEqual([40, false, 1, 4]);
    // A shape inside, and one inside that.
    const inside = good(box(box(box(emptySketch(), 0, 0, 40, 30), 5, 5, 20, 20), 8, 8, 5, 5));
    expect([inside.longestMm, inside.extra, inside.outline[0]!.holes]).toEqual([40, true, []]);
    const loose = addPoint(addPoint(box(emptySketch(), 0, 0, 40, 30), 10, 10).sketch, 20, 10).sketch;
    expect(good(addEntity(loose, { kind: 'line', a: 'p5', b: 'p6' }).sketch).extra).toBe(true);
  });

  it('draws a circle as finely as a ready one, whatever its size on the paper', () => {
    const s = addPoint(emptySketch(), 3, 4).sketch;
    const o = good(addEntity(s, { kind: 'circle', c: 'p1', r: 2 }).sketch);
    const n = o.outline[0]!.outer.length;
    expect(o.longestMm).toBeCloseTo(4, 2);
    expect(n).toBeGreaterThan(90);
    expect(n).toBeLessThan(400);
  });

  it('says in plain words why a drawing is not a cookie yet', () => {
    expect(problem(emptySketch())).toBe('Draw the edge of your cookie first.');
    const open = addEntity(addPoint(addPoint(emptySketch(), 0, 0).sketch, 9, 0).sketch, { kind: 'line', a: 'p1', b: 'p2' }).sketch;
    expect(problem(open)).toBe('The shape is not closed yet.');
    expect(problem(box(box(emptySketch(), 0, 0, 20, 20), 40, 0, 20, 20))).toBe('There are 2 separate shapes. A cookie is one piece: draw them as one shape, or delete the others.');
    expect(problem(box(box(emptySketch(), 0, 0, 20, 20), 10, 10, 20, 20))).toContain('touch or overlap');
  });

  it('only a shape without room for a cookie stops it', () => {
    const len = (mm: number) => `${mm} mm`;
    const notes = outlineNotes([{ code: 'narrow', mm: 8 }, { code: 'bulge', mm: 2 }, { code: 'neck', mm: 1 }, { code: 'tip', mm: 4 }, { code: 'thin', mm: 2.2 }], true, len);
    expect(notes.map((n) => n.tone)).toEqual(['stop', 'look', 'look', 'look', 'look', 'look']);
    expect(notes[4]!.text).toContain('about 2 mm wide');
    expect(outlineNotes([], false, len)).toEqual([]);
  });
});

describe('the rows of the list of shapes', () => {
  it('shapes and circles are counted apart, and a single circle has no number', () => {
    const shape = (state: 'closed' | 'open' | 'bad', circle = false) => ({ state, circle });
    expect(shapeNames([shape('closed'), shape('closed', true), shape('open'), shape('closed'), shape('bad')])).toEqual(['Shape 1', 'Circle', 'Not closed yet', 'Shape 2', 'Lines cross or touch']);
    expect(shapeNames([shape('closed', true), shape('closed', true)])).toEqual(['Circle 1', 'Circle 2']);
  });
});

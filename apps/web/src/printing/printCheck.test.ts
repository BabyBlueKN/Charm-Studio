import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@charm-studio/core';
import { printCheckDefaults } from '@charm-studio/defaults';
import { printCheck, TRI_CLASS, type PrintIssue, type TriMesh } from '@charm-studio/mesh';
import { lengthsFor } from '../state/units';
import { fixesOf, focusBox, freeMiddle, issueLine, legendOf, lookFrom, PAINT, PAINT_FALLBACK, PAINT_TOKENS, paintOf, shownCheck, verdictOf } from './printCheck';

/**
 * A profile in x and z (counter-clockwise, with its triangles), stretched along y from 0 to `depth`: one closed shell. The T of
 * the browser test: a stem 6 wide and 20 high under a bar 30 wide and 6 thick, its arms 12 out on both sides.
 */
function prism(profile: readonly (readonly [number, number])[], caps: readonly number[], depth = 6): TriMesh {
  const n = profile.length, positions: number[] = [], indices: number[] = [];
  for (const y of [0, depth]) for (const [a, b] of profile) positions.push(a, y, b);
  // Counter-clockwise in x and z faces -y, the front.
  for (let t = 0; t < caps.length; t += 3) indices.push(caps[t]!, caps[t + 1]!, caps[t + 2]!, n + caps[t]!, n + caps[t + 2]!, n + caps[t + 1]!);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(i, n + j, j, i, n + i, n + j);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
const T: [number, number][] = [[0, 0], [6, 0], [6, 20], [18, 20], [18, 26], [-12, 26], [-12, 20], [0, 20]];
const tee = prism(T, [0, 1, 2, 0, 2, 7, 5, 6, 7, 5, 7, 2, 5, 2, 3, 5, 3, 4]);
/** The T turned over, standing on its bar. */
const turned = prism(T.map(([x, z]) => [-x + 6, 26 - z] as [number, number]), [0, 1, 2, 0, 2, 7, 5, 6, 7, 5, 7, 2, 5, 2, 3, 5, 3, 4]);

const issue = (kind: PrintIssue['kind'], severity: PrintIssue['severity'], extra: Partial<PrintIssue> = {}) =>
  ({ kind, severity, areaMm2: 72, zMm: 20, triangles: new Uint32Array(), note: '', inside: false, centre: [0, 0, 0] as Vec3, ...extra });
const mm = lengthsFor('mm'), inch = lengthsFor('in');

describe('print check in Get ready to print', () => {
  it('colours overhangs amber, bridges that hold calm, and bridges that sag and islands red; the rest stays as it prints', () => {
    const classes = Uint8Array.from([TRI_CLASS.fine, TRI_CLASS.overhang, TRI_CLASS.bridge, TRI_CLASS.bridge, TRI_CLASS.island, TRI_CLASS.onPlate, TRI_CLASS.overhang]);
    const paint = paintOf(classes, [issue('bridge', 'warn', { triangles: Uint32Array.of(3) }), issue('overhang', 'fail', { triangles: Uint32Array.of(6) }), issue('island', 'fail', { triangles: Uint32Array.of(4, 99) })]);
    expect([...paint]).toEqual([PAINT.fine, PAINT.overhang, PAINT.bridge, PAINT.problem, PAINT.problem, PAINT.fine, PAINT.overhang]);
    expect(legendOf(paint)).toEqual([PAINT.fine, PAINT.overhang, PAINT.bridge, PAINT.problem]);
    expect(legendOf(new Uint8Array(3))).toEqual([PAINT.fine]);
    // One theme colour per class, and a fallback for each.
    expect(PAINT_TOKENS.length).toBe(4);
    expect(PAINT_FALLBACK.length).toBe(4);
  });

  it('says in one line whether it prints without support', () => {
    expect(verdictOf([])).toEqual({ text: 'Prints without support', tone: 'ok' });
    expect(verdictOf([issue('overhang', 'fail'), issue('island', 'fail'), issue('bridge', 'warn')])).toEqual({ text: 'Needs support in 2 places', tone: 'fail' });
    expect(verdictOf([issue('bridge', 'fail')]).text).toBe('Needs support in 1 place');
    expect(verdictOf([issue('bridge', 'warn')])).toEqual({ text: 'Prints without support, but 1 place may sag', tone: 'warn' });
    expect(verdictOf([issue('overhang', 'warn'), issue('overhang', 'warn')]).text).toBe('Prints without support, but 2 places may droop');
    expect(verdictOf([issue('overhang', 'warn'), issue('bridge', 'warn')]).text).toBe('Prints without support, but 2 places may sag or droop');
  });

  it('names each place with its size and height, in the units chosen', () => {
    expect(issueLine(issue('overhang', 'fail'), (q) => mm.len(q, 1))).toEqual({ title: 'Hangs over', badge: 'Needs support', facts: '72 mm² · 20 mm above the plate' });
    expect(issueLine(issue('overhang', 'warn', { areaMm2: 3.25, zMm: 12.5 }), (q) => mm.len(q, 1))).toEqual({ title: 'Hangs over', badge: 'May droop', facts: '3.3 mm² · 12.5 mm above the plate' });
    expect(issueLine(issue('bridge', 'warn', { spanMm: 15.04 }), (q) => mm.len(q, 1))).toEqual({ title: 'Bridge', badge: 'May sag', facts: 'Span 15 mm · 20 mm above the plate' });
    expect(issueLine(issue('island', 'fail', { areaMm2: 100, zMm: 25.4 }), (q) => inch.len(q, 1)).facts).toBe('100 mm² · 1 in above the plate');
  });

  it('offers another way up for any part with a problem, and a chamfer in words for an overhang on a part made here', () => {
    expect(fixesOf([], true)).toEqual({ turn: false, chamfer: false });
    expect(fixesOf([issue('overhang', 'warn')], true)).toEqual({ turn: true, chamfer: true });
    expect(fixesOf([issue('overhang', 'fail')], false)).toEqual({ turn: true, chamfer: false });
    expect(fixesOf([issue('bridge', 'fail')], true)).toEqual({ turn: true, chamfer: false });
  });

  it('finds the two arms of a T, where they are and that they face down, and nothing once it is turned over', () => {
    const r = shownCheck(printCheck(tee, [0, 0, -1], printCheckDefaults), tee.positions, tee.indices, 3);
    expect(r).toMatchObject({ ok: false, triangles: tee.indices.length / 3, ms: 3, box: { min: [-12, 0, 0], max: [18, 6, 26] } });
    expect(r.issues.map((i) => [i.kind, i.severity])).toEqual([['overhang', 'fail'], ['overhang', 'fail']]);
    expect(verdictOf(r.issues).text).toBe('Needs support in 2 places');
    const arms = r.issues.map((i) => [i.box.min[0], i.box.max[0], i.box.min[2], i.box.max[2]]).sort((a, b) => a[0]! - b[0]!);
    expect(arms).toEqual([[-12, 0, 20, 20], [6, 18, 20, 20]]);
    for (const i of r.issues) i.facing.forEach((q, k) => expect(q).toBeCloseTo([0, 0, -1][k]!, 9));
    expect([...r.paint].filter((p) => p === PAINT.overhang).length).toBe(4);
    expect([...r.paint].filter((p) => p === PAINT.problem).length).toBe(0);
    const over = shownCheck(printCheck(turned, [0, 0, -1], printCheckDefaults), turned.positions, turned.indices);
    expect(over).toMatchObject({ ok: true, issues: [] });
    expect(verdictOf(over.issues).text).toBe('Prints without support');
    expect(legendOf(over.paint)).toEqual([PAINT.fine]);
  });

  it('frames a place with room around it, and looks at an underside from below', () => {
    const part = { min: [0, 0, 0] as Vec3, max: [30, 6, 26] as Vec3 };
    const small = focusBox({ min: [1, 1, 10], max: [1, 1, 10] }, { min: [0, 0, 0], max: [2, 2, 2] });
    small.min.forEach((q, k) => expect(q).toBeCloseTo([1, 1, 10][k]! - 8 / Math.sqrt(3), 9));
    // Half the part at least, or more than the place itself.
    const arm = focusBox({ min: [6, 0, 20], max: [18, 6, 20] }, part), r = (b: typeof part) => Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2;
    expect(r(arm)).toBeCloseTo(Math.max(1.4 * Math.hypot(12, 6) / 2, 0.5 * r(part), 8), 9);
    arm.min.forEach((q, k) => expect((q + arm.max[k]!) / 2).toBeCloseTo([12, 3, 20][k]!, 9));
    const now: Vec3 = [0.5, -0.5, 0.7071];
    expect(lookFrom([0, 0.2, 0.98], now)).toBe(now);
    const below = lookFrom([0, 0, -1], now);
    expect(below[2]).toBeCloseTo(-Math.sin((35 * Math.PI) / 180), 9);
    // From the same side as now, below.
    expect(below[0]).toBeGreaterThan(0);
    expect(below[0]).toBeCloseTo(-below[1], 9);
    expect(Math.hypot(...below)).toBeCloseTo(1, 9);
    expect(lookFrom([0, 0, -1], [0, 0, 1])[2]).toBeLessThan(0);
  });

  it('puts what it shows in the middle of the view that the dialog leaves free', () => {
    const view = { left: 200, top: 50, right: 1300, bottom: 850 };
    expect(freeMiddle(view, null)).toEqual([550, 400]);
    // The dialog at the right: the free part is on the left.
    expect(freeMiddle(view, { left: 1100, top: 100, right: 1560, bottom: 800 })).toEqual([450, 400]);
    // At the left: on the right.
    expect(freeMiddle(view, { left: 0, top: 100, right: 500, bottom: 800 })).toEqual([700, 400]);
    // Beside the view, or leaving too little: the middle.
    expect(freeMiddle(view, { left: 1310, top: 0, right: 1500, bottom: 900 })).toEqual([550, 400]);
    expect(freeMiddle(view, { left: 250, top: 0, right: 1250, bottom: 900 })).toEqual([550, 400]);
  });
});

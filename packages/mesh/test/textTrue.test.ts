/** What is said of a text is measured on the finished shape, whatever triangles it is made of (hunt of 2026-12-29). */
import { beforeAll, describe, expect, it } from 'vitest';
import { modelTextDefaults as D } from '@charm-studio/defaults';
import { checkMesh, loadEngine, makeTexts, withTexts, type Engine, type TextOn, type TextOnMade, type TextOnSizes, type TriMesh, type Vec3 } from '../src/index';
import { box, join } from './shapes';

const sizes: TextOnSizes = { ...D, ...D.map };
type P2 = [number, number];
const rect = (x: number, y: number, w: number, h: number): P2[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], hole = (x: number, y: number, w: number, h: number): P2[] => rect(x, y, w, h).reverse();
const SQUARE: TextOn['regions'] = [{ outer: rect(-2, -2, 4, 4), holes: [] }];
const text = (point: Vec3, more: Partial<TextOn> = {}): TextOn => ({ regions: SQUARE, point, normal: [0, 0, 1], turnDeg: 0, raised: true, depthMm: 0.5, letterMm: 4, ...more });
const problems = (m: TextOnMade) => m.problems.map((p) => p.problem);
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

/** A plate of 12 x 12 mm. Its underside, or its top, is `n` strips from side to side, as a program that drew it line by line leaves them. `band`: only so wide in the middle, mm, with one strip on either side. */
function striped(high: number, n: number, top = false, band = 12): TriMesh {
  const p: number[] = [], x: number[] = [], at = (u: number, v: number, w: number): number => p.push(u, v, w) / 3 - 1, z = (a: boolean): number => (a === top ? high : 0), along = (i: number): number => (band === 12 ? (12 * i) / n : i === 0 ? 0 : i === n ? 12 : 6 - band / 2 + (band * (i - 1)) / (n - 2));
  const left = Array.from({ length: n + 1 }, (_, i) => at(0, along(i), z(true))), right = Array.from({ length: n + 1 }, (_, i) => at(12, along(i), z(true)));
  const [a, b, c, d] = [at(0, 0, z(false)), at(12, 0, z(false)), at(12, 12, z(false)), at(0, 12, z(false))], face = (i: number, j: number, k: number) => (top ? x.push(i, j, k) : x.push(i, k, j));
  for (let i = 0; i < n; i++) { face(left[i]!, right[i]!, right[i + 1]!); face(left[i]!, right[i + 1]!, left[i + 1]!); face(a, left[i]!, left[i + 1]!); face(b, right[i + 1]!, right[i]!); }
  face(a, left[n]!, d); face(b, c, right[n]!); face(a, c, b); face(a, d, c); face(a, b, right[0]!); face(a, right[0]!, left[0]!); face(d, left[n]!, right[n]!); face(d, right[n]!, c);
  return { positions: Float32Array.from(p), indices: Uint32Array.from(x) };
}

describe('text, measured on the finished shape', () => {
  it('says that the wall behind sunken letters is thin, however narrow the triangles of its two sides are', () => {
    for (const n of [10, 1000, 15_000, 60_000]) {
      const base = striped(1, n), about = `${n} strips`;
      if (n === 1000) expect(checkMesh(engine, base).ready, about).toBe(true);
      expect(problems(makeTexts(base, [text([6, 6, 1], { raised: false, depthMm: 0.6 })], sizes, engine)), about).toEqual(['thin']);
    }
    // The floor of a letter is made of the triangles of the skin over it, and can be as narrow.
    const small = (high: number, raised = false) => problems(makeTexts(striped(high, 300, true, 0.22), [text([6, 6, high], { regions: [{ outer: rect(-0.5, -0.09, 1, 0.18), holes: [] }], raised, depthMm: 0.6, letterMm: 1 })], sizes, engine));
    expect(small(1)).toEqual(['thin']);
    expect(small(0.6)).toEqual(['through']);
    expect(small(3)).toEqual([]);
    expect(small(3, true)).toEqual([]);
    // And nothing where there is enough.
    for (const n of [10, 15_000]) expect(problems(makeTexts(striped(3, n), [text([6, 6, 3], { raised: false, depthMm: 0.6 })], sizes, engine)), `${n} strips, 3 mm`).toEqual([]);
  }, 120_000);

  it('sees another body that lies on the letters, also in the middle of one, and not one that is just free of them', () => {
    const made = (from: number, wide = 1, more: Partial<TextOn> = {}, by = 0) => makeTexts(join(box(12, 12, 4), box(wide, wide, 1, 6 - wide / 2 + by, 6 - wide / 2, from)), [text([6, 6, 4], more)], sizes, engine);
    for (const wide of [0.2, 1, 4, 8]) for (const from of [4.49, 4.4999, 4.5]) { expect(problems(made(from, wide)), `${wide} mm from ${from}`).toEqual(['hits']); expect(made(from, wide).faces).toHaveLength(0); }
    for (const from of [4.501, 4.55]) expect(problems(made(from)), String(from)).not.toContain('hits');
    // One that stands against the side of a letter, and one a little way from it.
    expect(problems(made(4.1, 1, {}, 2.5))).toEqual(['hits']);
    expect(problems(made(4.1, 1, {}, 2.51))).not.toContain('hits');
  });

  it('may end at the edge of the model it stands on, and two texts may stand beside each other', () => {
    expect(problems(makeTexts(join(box(12, 12, 4), box(12, 12, 4, 20)), [text([6, 6, 4]), text([10.5, 6, 4], { regions: [{ outer: rect(-1, -2, 2, 4), holes: [] }] })], sizes, engine))).toEqual([]);
  });

  it('says when a gap or a line of a drawing is too fine to be made', () => {
    const said = (regions: TextOn['regions'], raised = true) => { const base = box(12, 12, 4), m = makeTexts(base, [text([6, 6, 4], { regions, raised })], sizes, engine); expect(checkMesh(engine, withTexts(base, m)).ready).toBe(true); return [problems(m), m.faces.length > 0] as const; };
    for (const raised of [true, false]) {
      expect(said([{ outer: rect(-2, -2, 4, 4), holes: [hole(-1, 0, 2, 0.0019)] }], raised)).toEqual([['lost'], true]);
      expect(said([{ outer: rect(-2, -2, 1.5, 4), holes: [] }, { outer: rect(1, -2, 0.0019, 4), holes: [] }], raised)).toEqual([['lost'], true]);
      // A speck nobody would see, and a line that goes there and back again, are none.
      expect(said([{ outer: rect(-2, -2, 4, 4), holes: [hole(0, 0, 0.004, 0.004)] }], raised)).toEqual([[], true]);
      expect(said([{ outer: rect(-2, -2, 4, 4), holes: [[[-1, 0], [1, 0], [0, 0]]] }], raised)).toEqual([[], true]);
    }
    expect(said([{ outer: rect(-2, -2, 4, 4), holes: [hole(-1, 0, 2, 0.0021)] }], false)[0]).toEqual(['between']);
  });
});

/** Standing safely, on made-up shapes like two parts that really failed on tree support, and on plain ones that stand. */
import { describe, expect, it } from 'vitest';
import { holdDefaults as H, safeDefaults as S } from '@charm-studio/defaults';
import { holdOf } from '../src';
import { riskOf } from '../src/safe';

type M = { positions: number[]; indices: number[] };
/** Rings of `n` points, each an oval of a by b round a middle, joined one to the next and closed at both ends. `across`: the two directions a ring lies in. */
function tube(rings: readonly { at: [number, number, number]; a: number; b: number; across: [[number, number, number], [number, number, number]] }[], n = 24): M {
  const positions = rings.flatMap(({ at, a, b, across: [u, v] }) => Array.from({ length: n }, (_, j) => { const w = (2 * Math.PI * j) / n; return [0, 1, 2].map((k) => at[k]! + a * Math.cos(w) * u[k]! + b * Math.sin(w) * v[k]!); }).flat()), indices: number[] = [], last = (rings.length - 1) * n;
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < n; j++) { const q = (j + 1) % n, p = i * n; indices.push(p + j, p + q, p + n + q, p + j, p + n + q, p + n + j); }
  for (let j = 1; j + 1 < n; j++) indices.push(0, j + 1, j, last, last + j, last + j + 1);
  return { positions, indices };
}
/** Ovals over each other: how high, and how wide each way. */
const stack = (list: readonly (readonly [number, number, number])[]): M => tube(list.map(([z, w, d]) => ({ at: [0, 0, z], a: w / 2, b: d / 2, across: [[1, 0, 0], [0, 1, 0]] })));
/** Half a ring that stands on its two ends, thick in the middle and as thin as `tip` at the ends. */
const arch = (r: number, thick: number, tip: number): M => tube(Array.from({ length: 33 }, (_, i) => { const w = Math.PI - (Math.PI * i) / 32, t = tip + (thick - tip) * Math.sin(w) ** 0.5; return { at: [r * Math.cos(w), 0, r * Math.sin(w)] as [number, number, number], a: t / 2, b: t / 2, across: [[0, 1, 0], [Math.cos(w), 0, Math.sin(w)]] as [[number, number, number], [number, number, number]] }; }));
const risk = (m: M, has = { brimMm: 0, foot: false }) => riskOf([m], holdOf([m], has, H), S);

describe('what cannot stand while it prints', () => {
  /** 99 mm high, nothing of it on the plate but the end of a tail, a neck of 9 by 7 mm at 20 mm, the widest part at 96 mm. */
  const tail: readonly (readonly [number, number, number])[] = [[0, 0.2, 0.2], [0.6, 3, 3], [20, 9, 7], [45, 13, 11], [75, 16, 14], [96, 20, 16], [99, 16, 13]];
  it('names a tall part on the tip of its tail, whatever brim it has', () => {
    expect(risk(stack(tail))).toMatchObject({ why: 'tip', heightMm: expect.closeTo(99, 0) as number });
    expect(risk(stack(tail))!.footMm2).toBeLessThan(10);
    expect(risk(stack(tail), { brimMm: 6, foot: false })!.why).toBe('tip');
    // The tip in a joined foot: then it is the neck over it that carries too much.
    const footed = risk(stack(tail), { brimMm: 6, foot: true })!;
    expect(footed.why).toBe('neck');
    expect(footed.neck!.wideMm).toBeLessThan(9);
  });
  it('names a band on the two thin tips of its curls', () => {
    const m = arch(22, 5, 1);
    expect(risk(m)).toMatchObject({ why: 'tip' });
    expect(risk(m)!.footMm2).toBeLessThan(15);
  });
  it('names a thin neck under a heavy top that stands on a wide foot', () => {
    const r = risk(stack([[0, 30, 30], [3, 30, 30], [4, 6, 6], [40, 6, 6], [41, 24, 24], [60, 24, 24]]))!;
    expect(r).toMatchObject({ why: 'neck', neck: { wideMm: expect.closeTo(5.2, 0) as number } });
    expect(r.neck!.atMm).toBeLessThan(10);
  });
  it('names a tall one that is not wide enough for its height, until it has what holds it', () => {
    const post = stack([[0, 12, 12], [60, 12, 12]]);
    expect(risk(post)!.why).toBe('top');
    expect(risk(post, { brimMm: 6, foot: true })).toBeNull();
  });
  it('tells a tip as small as those that failed in a print from one that only may', () => {
    // Prints failed on 0.18 to 1.44 mm² of first layer; the smallest that held had 1.80 mm².
    expect(risk(stack(tail))!.failed).toBe(true);
    expect(risk(stack(tail), { brimMm: 6, foot: false })!.failed, 'a brim did not hold them either').toBe(true);
    expect(risk(stack(tail), { brimMm: 6, foot: true })!.failed, 'in a joined foot it is no tip').toBeUndefined();
    const [, ...rest] = tail, wide = risk(stack([[0, 1.8, 1.8], ...rest]))!;
    expect(wide.why).toBe('tip');
    expect(wide.failed).toBeUndefined();
    // A neck has not failed in a print.
    expect(risk(stack([[0, 30, 30], [3, 30, 30], [4, 6, 6], [40, 6, 6], [41, 24, 24], [60, 24, 24]]))!.failed).toBeUndefined();
  });
  it('leaves alone what stands: a block, a skirt on its hem, a low piece on little, a figure on two feet, and that tail turned over', () => {
    for (const m of [
      stack([[0, 20, 20], [30, 20, 20]]), stack([[0, 60, 60], [40, 20, 20], [65, 14, 14]]), stack([[0, 2, 2], [6, 12, 12]]),
      { positions: [...stack([[0, 14, 20], [30, 12, 12]]).positions.map((v, i) => (i % 3 ? v : v - 9)), ...stack([[0, 14, 20], [30, 12, 12]]).positions.map((v, i) => (i % 3 ? v : v + 9)), ...stack([[29.5, 34, 20], [44, 28, 18]]).positions], indices: [0, 1, 2].flatMap((k) => stack([[0, 1, 1], [1, 1, 1]]).indices.map((i) => i + 48 * k)) },
    ]) expect(risk(m)).toBeNull();
    // Turned over it stands on its wide top; as tall as it is, a brim or foot is still asked for.
    expect(risk(stack(tail.map(([z, w, d]) => [99 - z, w, d] as const).reverse()), { brimMm: 6, foot: true })).toBeNull();
  });
});

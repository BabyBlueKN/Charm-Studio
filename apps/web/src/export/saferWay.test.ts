/** Another way up for a part that cannot stand while it prints, on made-up shapes like the two hairs that failed. */
import { describe, expect, it } from 'vitest';
import { laid, layDown } from '@charm-studio/mesh';
import { gradeOf, shakyWords, holdSaysIt, worstFirst } from '../print/standWords';
import { riskAs, roughOf, saferWay, type Shape } from './saferWay';
import { turnedAway, type SheetPart } from './sheetParts';

/** Ovals over each other, closed at both ends: how high, and how wide each way. */
function stack(list: readonly (readonly [number, number, number])[], n = 24): Shape {
  const positions = list.flatMap(([z, w, d]) => Array.from({ length: n }, (_, j) => [(w / 2) * Math.cos((2 * Math.PI * j) / n), (d / 2) * Math.sin((2 * Math.PI * j) / n), z]).flat()), indices: number[] = [], last = (list.length - 1) * n;
  for (let i = 0; i + 1 < list.length; i++) for (let j = 0; j < n; j++) { const q = (j + 1) % n, p = i * n; indices.push(p + j, p + q, p + n + q, p + j, p + n + q, p + n + j); }
  for (let j = 1; j + 1 < n; j++) indices.push(0, j + 1, j, last, last + j, last + j + 1);
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
/** 99 mm high on the end of a tail, the widest and heaviest at the top, which is cut flat. */
const tail = stack([[0, 0.2, 0.2], [0.6, 3, 3], [20, 9, 7], [45, 13, 11], [75, 16, 14], [96, 24, 20], [99, 24, 20]]), block = stack([[0, 20, 20], [30, 20, 20]]);
const high = (p: ArrayLike<number>): number => { let lo = Infinity, hi = -Infinity; for (let i = 2; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); } return hi - lo; };
const part = (m: Shape): SheetPart => ({ name: 'Tail', part: { name: 'Tail', filament: 1, positions: m.positions, indices: m.indices }, hexes: ['#FFCC00'], flat: false });

describe('another way up on which it stands', () => {
  it('leaves alone what stands', () => {
    expect(riskAs(block)).toBeNull();
    expect(saferWay(block)).toBeNull();
    expect(turnedAway(part(block), true)).toBeNull();
  });
  it('turns a tall part off its tip, and back', () => {
    expect(gradeOf(riskAs(tail))).toBe(2);
    const turned = turnedAway(part(tail), true)!;
    expect(gradeOf(riskAs({ positions: Float32Array.from(turned.part.positions), indices: tail.indices }))).toBeLessThan(2);
    // It lies on the plate, in the middle.
    expect(Math.min(...Array.from(turned.part.positions).filter((_, i) => i % 3 === 2))).toBeCloseTo(0, 3);
    const back = turnedAway(turned, false)!;
    expect([back.was, high(back.part.positions)]).toEqual([undefined, high(tail.positions)]);
    expect(turnedAway(back, false)).toBeNull();
  });
  it('looks at what shows: a face that is hidden may hang', () => {
    const down = saferWay(tail)!, some = saferWay({ ...tail, hidden: new Uint8Array(tail.indices.length / 3).fill(1) })!;
    for (const d of [down, some]) expect(gradeOf(riskAs({ positions: laid(tail.positions, layDown(tail.positions, d)), indices: tail.indices }))).toBeLessThan(2);
    // As it lies already, there is nothing better.
    expect(saferWay(tail, down)).toBeNull();
    // Where nothing shows, only the height is left.
    const high = (d: [number, number, number]): number => layDown(tail.positions, d).size[2];
    expect(high(some)).toBeLessThanOrEqual(high(down) + 1e-6);
  });
  it('counts seen skin by how far it leans out: not upright, not on the plate, not hidden, a ceiling in full', () => {
    // One face of 100 mm2 on the plate, and one 30 mm above it that looks another way each time.
    const face = (n: [number, number, number], z: number): Shape => { const [u, v] = layDown(new Float32Array(3), n).turn; return { positions: Float32Array.from([[0, 0], [0, 10], [20, 0]].flatMap(([a, b]) => [0, 1, 2].map((k) => a! * u![k]! + b! * v![k]! + (k === 2 ? z : 0)))), indices: Uint32Array.from([0, 1, 2]) }; };
    const both = (a: Shape, b: Shape): Shape => ({ positions: Float32Array.from([...a.positions, ...b.positions]), indices: Uint32Array.from([...a.indices, ...Array.from(b.indices, (i) => i + 3)]) }), on = face([0, 0, -1], 0), of = (n: [number, number, number], hidden?: Uint8Array): number => { return roughOf({ ...both(on, face(n, 30)), ...(hidden && { hidden }) })([0, 0, -1]); }, half = Math.SQRT1_2;
    expect(roughOf(on)([0, 0, -1])).toBe(0);
    expect(of([0, 0, -1])).toBeCloseTo(100, 3);
    expect(of([0, 0, -1], Uint8Array.of(0, 1))).toBe(0);
    expect([of([1, 0, 0]), of([half, 0, half])]).toEqual([0, 0]);
    expect(of([half, 0, -half])).toBeCloseTo(26, 1);
  });
  it('goes back to the size it has by then, where it has the points of its file', () => {
    const turned = turnedAway({ ...part(tail), stood: tail.positions }, true)!, twice = { ...turned, stood: tail.positions.map((v) => 2 * v) };
    expect(high(turnedAway(twice, false)!.part.positions)).toBeCloseTo(198, 1);
  });
});
describe('what is said of it', () => {
  const tip = { why: 'tip' as const, heightMm: 99, footMm2: 7 }, neck = { why: 'neck' as const, heightMm: 60, footMm2: 700, neck: { atMm: 20.4, wideMm: 6 } }, top = { why: 'top' as const, heightMm: 70, footMm2: 90, footHelps: true as const };
  it('in plain words, the worst first', () => {
    expect(worstFirst([{ risk: top }, { risk: neck }, { risk: tip }]).map((p) => p.risk.why)).toEqual(['tip', 'neck', 'top']);
    expect(shakyWords({ name: 'Hair', risk: tip })).toBe('Hair stands on a tip, 99 mm tall. It may fall over.');
    expect(shakyWords({ name: 'Hair', risk: neck })).toBe('Hair has a thin neck under a heavy top. It may break off or fall over at about 20 mm up.');
    expect(shakyWords({ name: 'Hair', risk: top })).toBe('Hair is top-heavy, 70 mm tall. It may fall over.');
  });
  it('is not said twice where a joined foot is offered already', () => {
    expect([holdSaysIt(top, { fine: false }), holdSaysIt(top, { fine: true }), holdSaysIt(tip, { fine: false }), holdSaysIt(top, undefined)]).toEqual([true, false, false, false]);
  });
});

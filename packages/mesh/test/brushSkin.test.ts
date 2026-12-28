/** The skin under the brushes: sides that are halved leave the shape as it is, and are whole again as if nothing had been. */
import { expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { BrushSkin } from '../src/brushSkin';
import { foldLengths, foldsOf, netOf } from '../src/folds';
import { Sculptor, type BrushStroke } from '../src/brush';
import { volume } from '../src/topology';
import { noise, slab } from './brushShapes';
import { box } from './shapes';
import { TriTree } from '../src/tree';
import type { TriMesh, Vec3 } from '../src/types';

const skinOf = (m: TriMesh): BrushSkin => { const net = netOf(m), folds = foldsOf(m, net, splitterDefaults.folds); return new BrushSkin(m, net, folds.held, foldLengths(m.positions, net, folds), new Uint8Array(m.positions.length / 3)); };
const now = (s: BrushSkin): TriMesh => ({ positions: s.p.slice(0, 3 * s.points), indices: s.x.slice(0, 3 * s.triangles) });
/** Every list of a point, in its order. */
const lists = (s: BrushSkin): number[][] => Array.from({ length: s.points }, (_, v) => [...s.to.slice(s.first[v]!, s.last[v]!), -1, ...s.at.slice(s.start[v]!, s.end[v]!)]);
/** How many sides have not just one triangle on the other side that runs the other way. */
function open({ indices: x }: TriMesh): number {
  const sides = new Map<string, number>();
  for (let i = 0; i < x.length; i++) { const k = `${x[i]} ${x[i % 3 === 2 ? i - 2 : i + 1]}`; sides.set(k, (sides.get(k) ?? 0) + 1); }
  return [...sides].filter(([k, n]) => n !== 1 || sides.get(k.split(' ').reverse().join(' ')) !== 1).length;
}

it('halves sides without a gap, keeps the shape and the triangle each piece is of, and takes all of it back exactly', () => {
  const m = box(20, 14, 9), s = skinOf(m), before = now(s), had = lists(s), full = volume(m);
  for (let i = 0; i < 400; i++) expect(s.halveLongest((i * 37) % s.triangles)).toBe(true);
  expect(s.triangles).toBeGreaterThan(800);
  expect(open(now(s))).toBe(0);
  expect(volume(now(s))).toBeCloseTo(full, 3);
  expect(new Set(s.of.slice(0, s.triangles))).toEqual(new Set(Array.from({ length: m.indices.length / 3 }, (_, t) => t)));
  // The lists say what the triangles say.
  const { x } = s;
  for (let v = 0; v < s.points; v++) {
    const at = [...s.at.slice(s.start[v]!, s.end[v]!)], round = new Set(at.flatMap((c) => { const t = 3 * ((c / 3) | 0); return [x[t]!, x[t + 1]!, x[t + 2]!]; }));
    expect(at.every((c) => x[c] === v)).toBe(true);
    round.delete(v);
    expect(new Set(s.to.slice(s.first[v]!, s.last[v]!))).toEqual(round);
  }
  const after = now(s), order = lists(s), again = s.wholeAgain(0);
  expect(now(s)).toEqual(before);
  expect(lists(s)).toEqual(had);
  for (const h of again) s.halve(h);
  expect(now(s)).toEqual(after);
  expect(lists(s)).toEqual(order);
});
it('divides under a brush only, and a stroke undone, or done again after others were, comes out the same', () => {
  const m = box(20, 20, 20), net = netOf(m), hand = (): Sculptor => new Sculptor(m, net, foldsOf(m, net, splitterDefaults.folds), splitterDefaults.brush.sizes), s = hand();
  const top = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].find((t) => [0, 1, 2].every((k) => m.positions[3 * m.indices[3 * t + k]! + 2]! === Math.max(...m.positions.filter((_, i) => i % 3 === 2))))!, z = Math.max(...m.positions.filter((_, i) => i % 3 === 2)), mid = [0, 1].map((k) => [0, 1, 2].reduce((n, c) => n + m.positions[3 * m.indices[3 * top + c]! + k]! / 3, 0));
  const puff: BrushStroke = { kind: 'puff', radiusMm: 3, strength: 0.7, dabs: [[top, mid[0]!, mid[1]!, z]] };
  s.stroke(puff);
  const one = [s.positions.slice(), s.indices.slice()];
  expect(one[1]!.length).toBeGreaterThan(300);
  expect(open({ positions: one[0] as Float32Array, indices: one[1] as Uint32Array })).toBe(0);
  s.step('back');
  expect([s.positions, s.indices]).toEqual([m.positions, m.indices]);
  s.step('forth');
  expect([s.positions, s.indices]).toEqual(one);
  s.stroke(puff);
  const two = [s.positions.slice(), s.indices.slice()], other = hand();
  // Something else in between that is taken back.
  other.stroke(puff);
  other.stroke({ ...puff, kind: 'press', radiusMm: 5 });
  other.step('back');
  other.stroke(puff);
  expect([other.positions, other.indices]).toEqual(two);
  expect(() => s.stroke({ ...puff, dabs: [[1e6, 0, 0, 0]] })).toThrow(RangeError);
});
it('goes smoothly on where the skin turns away from the brush: in a steep groove no point is left behind beside one that goes', () => {
  // 3.5 mm deep with walls of up to 72 degrees: from one wall the other faces away.
  const m = slab((x) => -3.5 * Math.exp(-((x / 1) ** 2))), net = netOf(m), s = new Sculptor(m, net, foldsOf(m, net, splitterDefaults.folds), splitterDefaults.brush.sizes);
  let worst = 0;
  for (const kind of ['press', 'puff'] as const) for (const x of [-1.6, -0.8, -0.2, 0.3, 0.9]) {
    const near = new TriTree(s.positions, s.indices), at: Vec3 = [x, 0, -3.5 * Math.exp(-(x ** 2))], was = s.positions.slice();
    s.dab({ kind, radiusMm: 3, strength: 1, free: true }, [near.nearestTriangle(...at, 5), ...at]);
    const p = s.positions, i = s.indices, went = (v: number): number => (3 * v < was.length ? Math.hypot(p[3 * v]! - was[3 * v]!, p[3 * v + 1]! - was[3 * v + 1]!, p[3 * v + 2]! - was[3 * v + 2]!) : NaN);
    for (let k = 0; k < i.length; k++) { const a = i[k]!, b = i[k % 3 === 2 ? k - 2 : k + 1]!, d = Math.abs(went(a) - went(b)); if (d > worst) worst = d; }
    s.dropStroke();
  }
  // One dab goes 0.15 mm.
  // One dab goes 0.15 mm. Left out by turns, neighbours were 0.14 mm apart.
  expect(worst).toBeLessThan(0.08);
});
it('sharpens without throwing a point back beside one that goes: it goes less there', () => {
  // A worn crest of long thin triangles, rubbed eight times ten times as hard as the brush does: some of them would be turned over.
  const m = slab((x, y) => -0.5 * Math.sqrt(x * x + 0.05) + 0.05 * noise(Math.round(5 * x), Math.round(5 * y), 4), 8, 0.4, 0.45), net = netOf(m), s = new Sculptor(m, net, foldsOf(m, net, splitterDefaults.folds), { ...splitterDefaults.brush.sizes, crisp: 3, crispMost: 0.12 });
  let worst = 0;
  for (let round = 0; round < 8; round++) for (const y of [-2, 0, 2]) {
    const near = new TriTree(s.positions, s.indices), at: Vec3 = [0, y, -0.1], was = s.positions.slice(), beside = new Map<number, number[]>();
    s.dab({ kind: 'sharpen', radiusMm: 3, strength: 1 }, [near.nearestTriangle(...at, 5), ...at]);
    const p = s.positions, i = s.indices, n = was.length / 3, went = (v: number): number => p[3 * v + 2]! - was[3 * v + 2]!;
    for (let c = 0; c < i.length; c++) { const a = i[c]!, b = i[c % 3 === 2 ? c - 2 : c + 1]!, l = beside.get(a) ?? []; if (b < n) l.push(b); beside.set(a, l); }
    for (const [v, l] of beside) if (v < n && l.length > 3) worst = Math.max(worst, Math.abs(went(v) - l.reduce((sum, o) => sum + went(o), 0) / l.length));
    s.endStroke();
  }
  // How far a point goes otherwise than those round it, in one dab: 0.15 mm when they were thrown back.
  expect(worst).toBeGreaterThan(0.02);
  expect(worst).toBeLessThan(0.1);
});

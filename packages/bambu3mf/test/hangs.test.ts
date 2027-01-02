/** Skin that hangs out over nothing, on made-up shapes: a hem, a chin, and what only looks like one. */
import { describe, expect, it } from 'vitest';
import { dangerDefaults, hangDefaults as H } from '@charm-studio/defaults';
import { inAir } from '../src/danger';
import { hangsOut } from '../src/hangs';

type M = { positions: number[]; indices: number[] };
const box = (x: number, y: number, z: number, w: number, d: number, h: number): M => ({ positions: [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => [x + (k & 1 ? w : 0), y + (k & 2 ? d : 0), z + (k & 4 ? h : 0)]), indices: [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5] });
/** A round body, as wide at each height as the list says. */
const turned = (rings: readonly (readonly [r: number, z: number])[], n = 64): M => {
  const positions = rings.flatMap(([r, z]) => Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), z]).flat()), indices: number[] = [];
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + ((i + 1) % n); indices.push(a, b, a + n, b, b + n, a + n); }
  const low = positions.length / 3, top = low + 1;
  positions.push(0, 0, rings[0]![1], 0, 0, rings.at(-1)![1]);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, k = (rings.length - 1) * n; indices.push(low, j, i, top, k + i, k + j); }
  return { positions, indices };
};
const LINE = 0.42, LAYER = 0.2, of = (m: M, ours: M[] = [], layers: number | number[] = LAYER, hidden: number[] | null = null) => hangsOut(m, ours, LINE, layers, hidden, H);
/** A shirt: it stands on its waist, and its hem reaches 3 mm out at 5 mm up, rising 1 mm on its way. */
const hem = turned([[8, 0], [8, 5], [11, 6], [11, 15]]), HEM = Math.PI * (8 + 11) * Math.hypot(3, 1);

describe('skin that hangs out over nothing', () => {
  it('is a hem, all the way round and where it begins, though nothing of it starts in the air', () => {
    expect(inAir([hem], dangerDefaults)).toMatchObject({ count: 0, leg: null });
    const found = of(hem)!;
    expect(Math.abs(found.mm2 / HEM - 1)).toBeLessThan(0.02);
    expect(Math.abs(found.atMm - 5.5)).toBeLessThan(0.3);
  });
  it('depends on the layers: what reaches out less than a line in each is laid on the one before', () => {
    // 45 degrees, as a taper has: 0.2 mm out a layer. And the hem with layers so thin that each reaches out by 0.24 mm.
    expect(of(turned([[8, 0], [8, 5], [11, 8], [11, 15]]))).toBeNull();
    expect(of(hem, [], 0.08)).toBeNull();
    expect(of(hem, [], [...Array.from({ length: 60 }, (_, i) => 0.08 * (i + 1)), ...Array.from({ length: 51 }, (_, i) => 4.8 + 0.2 * (i + 1))])!.mm2).toBeGreaterThan(0.9 * HEM);
  });
  it('is not held by a single thin post, but by support of ours below all of it', () => {
    const post = box(9, -0.5, 0, 1, 1, 5.3);
    expect(of(hem, [post])!.mm2).toBeGreaterThan(0.95 * HEM);
    // Support that follows the skin 0.3 mm below it and keeps half a millimeter beside the waist, as ours does; without its ends, which lie inside the shirt.
    const ring = (from: number): M => { const all = turned([[11.5, 0], [11.5, 5.7], [11, 5.7], [from, 5 + (from - 8) / 3 - 0.3]]); return { ...all, indices: all.indices.slice(0, -6 * 64) }; }, under = ring(8.5);
    expect(of(hem, [under])).toBeNull();
    expect(of(hem, [ring(10)])!.mm2, 'only below its outer edge').toBeGreaterThan(20);
  });
  it('leaves out what nobody sees, what is near the plate, and small curls', () => {
    expect(of(hem, [], LAYER, Array.from({ length: hem.indices.length / 3 }, () => 1))).toBeNull();
    expect(of(turned([[8, 0], [8, 0.4], [11, 1.4], [11, 15]]))).toBeNull();
    expect(of(turned([[8, 0], [8, 5], [8.03, 5.005], [8.03, 15]]))).toBeNull();
  });
  /** A block with a ledge 1 mm wide that stands out from one side, 10 mm up. One mesh: its side has a hole where the ledge begins. */
  const ledge = (out: number, z = 10): M => {
    const a = box(0, 0, 0, 22, 20, 24), n = a.positions.length / 3, hole = [[9, z], [10, z], [10, z + 3], [9, z + 3]] as const, q = (...v: number[]): number[] => [v[0]!, v[1]!, v[2]!, v[0]!, v[2]!, v[3]!];
    // The side at x = 22: corners 1, 3, 7, 5 of the box, seen from outside.
    const keep: number[] = [], rim = [1, 3, 7, 5];
    for (let t = 0; t < a.indices.length; t += 3) if (a.indices.slice(t, t + 3).some((i) => !rim.includes(i))) keep.push(...a.indices.slice(t, t + 3));
    const inner = [0, 1, 2, 3].map((i) => n + i), outer = inner.map((i) => i + 4);
    return { positions: [...a.positions, ...hole.flatMap(([y, h]) => [22, y, h]), ...hole.flatMap(([y, h]) => [22 + out, y, h])], indices: [...keep, ...[0, 1, 2, 3].flatMap((i) => { const j = (i + 1) % 4; return [...q(rim[i]!, rim[j]!, inner[j]!, inner[i]!), ...q(inner[i]!, inner[j]!, outer[j]!, outer[i]!)]; }), ...q(outer[0]!, outer[1]!, outer[2]!, outer[3]!)] };
  };
  it('leaves out the top of a window that is a straight bridge, as the check of the sliced layers does, but not a longer one', () => {
    // A wall 2 mm thick and 10 mm more on each side, from two posts and the wall over them: one shape from the side, pushed 2 mm deep.
    const window = (wide: number): M => { const x = [0, 10, 10 + wide, 20 + wide], out: readonly (readonly [number, number])[] = [[x[0]!, 0], [x[1]!, 0], [x[1]!, 12], [x[2]!, 12], [x[2]!, 0], [x[3]!, 0], [x[3]!, 20], [x[0]!, 20]], n = out.length, face = [[0, 1, 2], [0, 2, 7], [2, 3, 6], [2, 6, 7], [3, 4, 5], [3, 5, 6]];
      return { positions: [0, 2].flatMap((y) => out.flatMap(([a, z]) => [a, y, z])), indices: [...face.flat(), ...face.flatMap(([a, b, c]) => [n + a!, n + c!, n + b!]), ...out.flatMap((_, i) => { const j = (i + 1) % n; return [i, n + j, j, i, n + i, n + j]; })] }; };
    expect(of(window(20))).toBeNull();
    expect(of(window(30))!.mm2).toBeCloseTo(60, 0);
  });
  it('names a ledge that stands out further than two lines hold, however small it is', () => {
    // 1.6 mm2, less than any patch that counts, and nothing of it begins by itself: no check said a word about it, and the slicer laid it over nothing.
    expect(inAir([ledge(1.6)], dangerDefaults)).toMatchObject({ count: 0, leg: null });
    for (const z of [10, 10.13, 10.35]) expect(of(ledge(1.6, z))?.ledgeMm, `${z} mm up`).toBeCloseTo(z, 1);
    for (const layer of [0.08, 0.12, 0.28]) expect(of(ledge(1.6), [], layer)?.ledgeMm, `layers of ${layer} mm`).toBeCloseTo(10, 1);
    expect(of(ledge(0.8))).toBeNull();
    expect(of(ledge(1.6, 0.6)), 'right above the plate').toBeNull();
    expect(of(ledge(1.6), [box(22.5, 8.5, 0, 2, 2, 9.8)]), 'with support of ours below it').toBeNull();
  });
  it('does not take the strands of a braid for ledges', () => {
    // Three round strands of 3 mm, wound into each other. Their undersides are full of small level places that begin by themselves or lie near the strand below.
    const R = 1.5, N = 10, strand = (s: number): M => {
      const rows = 240, at = (i: number): number[] => { const u = (i / rows) * 4 * Math.PI + (s * 2 * Math.PI) / 3; return [1.6 * R * Math.sin(u), 0.8 * R * Math.sin(2 * u), 3 + (i / rows) * 30]; }, positions: number[] = [], indices: number[] = [];
      for (let i = 0; i <= rows; i++) {
        const [a, b] = [at(i - 1), at(i + 1)], d = b.map((v, k) => v - a[k]!), l = Math.hypot(...d), t = d.map((v) => v / l), e = Math.hypot(t[2]!, t[0]!), u = [t[2]! / e, 0, -t[0]! / e], w = [t[1]! * u[2]!, t[2]! * u[0]! - t[0]! * u[2]!, -t[1]! * u[0]!], c = at(i);
        for (let k = 0; k < N; k++) { const g = (2 * Math.PI * k) / N; positions.push(...c.map((v, m) => v + R * (Math.cos(g) * u[m]! + Math.sin(g) * w[m]!))); }
        if (i < rows) for (let k = 0; k < N; k++) { const j = (k + 1) % N, p = i * N; indices.push(p + k, p + j, p + k + N, p + j, p + j + N, p + k + N); }
      }
      return { positions, indices };
    }, all = [box(-8, -6, 0, 16, 12, 4), strand(0), strand(1), strand(2)], one: M = { positions: [], indices: [] };
    for (const m of all) { const n = one.positions.length / 3; one.positions.push(...m.positions); one.indices.push(...m.indices.map((i) => i + n)); }
    expect(of(one)?.ledgeMm).toBeUndefined();
  });
  /** Turned on the plate. */
  const turn = ({ positions: p, indices }: M, deg: number): M => { const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180); return { positions: p.map((v, i) => (i % 3 === 0 ? c * v - s * p[i + 1]! : i % 3 === 1 ? s * p[i - 1]! + c * v : v)), indices }; };
  /** A block `deep` mm deep with a round hole lying through it, 6 mm of it on each side. One mesh, each face of the block a ring of strips round the hole. */
  const holed = (wide: number, deep: number, n = 96): M => {
    const h = wide / 2 + 6, ring = Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * (i + 0.5)) / n, c = Math.cos(a), s = Math.sin(a), k = h / Math.max(Math.abs(c), Math.abs(s)); return [[h + (wide / 2) * c, h + (wide / 2) * s], [h + k * c, h + k * s]] as const; });
    const positions = [0, deep].flatMap((y) => [0, 1].flatMap((o) => ring.flatMap((r) => [r[o]![0]!, y, r[o]![1]!]))), indices: number[] = [], [inA, outA, inB, outB] = [0, n, 2 * n, 3 * n] as const;
    const strip = (a: number, b: number): void => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(a + i, b + j, b + i, a + i, a + j, b + j); } };
    strip(outA, inA); strip(inA, inB); strip(inB, outB); strip(outB, outA);
    return { positions, indices };
  };
  it('leaves out a round hole that closes over a narrow gap, in any layers, but not a wide one', () => {
    // Sliced (2027-01-01): up to 8 mm a layer or two reach out, then the next is a bridge. From 12 mm on whole walls lie over nothing; 10 mm deep that one is right at the bar.
    for (const wide of [3, 5, 8]) for (const layer of [0.08, 0.12, 0.2, 0.28]) for (const deep of [2, 10]) expect(hangsOut(holed(wide, deep), [], LINE, layer, null, H, 0.2)?.mm2 ?? 0, `${wide} mm wide, ${deep} deep, layers of ${layer}`).toBeLessThan(H.saidMm2);
    for (const wide of [3, 5, 7, 8]) for (const deg of [0, 7, 30, 45, 60]) {
      const found = hangsOut(turn(holed(wide, 20), deg), [], LINE, LAYER, null, H);
      expect(found?.ledgeMm, `${wide} mm wide, turned by ${deg}`).toBeUndefined();
      expect(found?.mm2 ?? 0, `${wide} mm wide, turned by ${deg}`).toBeLessThan(H.saidMm2);
    }
    for (const wide of [12, 20, 30]) expect(hangsOut(holed(wide, 25), [], LINE, LAYER, null, H)!.mm2, `${wide} mm wide`).toBeGreaterThan(H.saidMm2);
  });
  it('leaves out a level ceiling that is laid straight across from side to side, but not a wide one, nor a shelf', () => {
    const gate = (wide: number, rise = 0, deep = 6): M => {
      // One mesh: an outline in x and z, 6 mm deep, or as said.
      const o = [[0, 0], [4, 0], [4, 8 + rise], [4 + wide, 8], [4 + wide, 0], [8 + wide, 0], [8 + wide, 12], [0, 12]] as const, n = o.length, faces = [[0, 1, 2], [0, 2, 7], [2, 3, 6], [2, 6, 7], [3, 4, 5], [3, 5, 6]] as const;
      return { positions: [...o.flatMap(([x, z]) => [x, 0, z]), ...o.flatMap(([x, z]) => [x, deep, z])], indices: [...faces.flatMap(([a, b, c]) => [a, b, c, n + a, n + c, n + b]), ...o.flatMap((_, i) => { const j = (i + 1) % n; return [i, n + i, j, j, n + i, n + j]; })] };
    };
    // However it lies on the plate.
    for (const deg of [0, 7, 20, 45, 70, 90, 135]) {
      for (const wide of [6, 8]) expect(of(turn(gate(wide), deg)), `${wide} mm, turned by ${deg}`).toBeNull();
      expect(of(turn(gate(30), deg))!.mm2, `30 mm, turned by ${deg}`).toBeGreaterThan(100);
    }
    expect(of(turned([[8, 0], [8, 5], [11, 5], [11, 15]]))!.mm2).toBeGreaterThan(170);
    // As narrow as the top of a small hole, but it comes over from one side, 0.6 mm in each of six layers: so does a chin over a chest, and it came out in loops.
    for (const deg of [0, 20, 45]) expect(of(turn(gate(3.5, 1.2), deg))!.mm2, `a fold, turned by ${deg}`).toBeGreaterThan(H.saidMm2);
    // One lock of a fringe is small, 3 mm2. What is left of it counts, though that is less than a patch must have: together they came out torn in a real print.
    expect(of(gate(3.5, 1.2, 0.8))!.mm2, 'a small fold').toBeGreaterThan(1);
  });
});

/** Parts by shape (`shapeParts.ts`) and what is painted on a face (`faceParts.ts`), on shapes made here. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { connect, faceParts, grooveDepths, loadEngine, neighboursOf, shapeSplit, strayBits, triangleArea, twoTones, type Engine, type TriMesh, type Vec3 } from '../src/index';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const S = D.shapeParts.shape;
type Solid = InstanceType<Engine['Manifold']>;
/** A solid as triangles no longer than about 2 mm. */
function skin(solid: Solid): { mesh: TriMesh; near: Int32Array; groove: Float32Array; at: (t: number) => Vec3; area: (t: number) => number } {
  const m = solid.refineToLength(2).getMesh(), p = new Float32Array(3 * m.triVerts.length);
  m.triVerts.forEach((v, i) => { for (let k = 0; k < 3; k++) p[3 * i + k] = m.vertProperties[m.numProp * v + k]!; });
  const mesh = connect({ positions: p, indices: Uint32Array.from(m.triVerts, (_, i) => i) }), near = Int32Array.from(neighboursOf(mesh.indices, mesh.positions.length / 3)), { positions, indices } = mesh;
  return { mesh, near, groove: grooveDepths(mesh, near, D.manyColours.groove, 1), at: (t) => [0, 1, 2].map((k) => (positions[3 * indices[3 * t]! + k]! + positions[3 * indices[3 * t + 1]! + k]! + positions[3 * indices[3 * t + 2]! + k]!) / 3) as Vec3, area: (t) => triangleArea(positions, indices, t) };
}
const ball = (r: number, at: Vec3): Solid => engine.Manifold.sphere(r, 64).translate(at);
/** A tall body so that sizes are those of a figure 150 mm tall. */
const body = (): Solid => engine.Manifold.cylinder(150, 16, 16, 64);
const one = (s: ReturnType<typeof skin>): Int32Array => new Int32Array(s.near.length / 3);
const mirror = { left: [1, 0, 0] as Vec3, centre: [0, 0, 75] as Vec3 };
/** How much of the skin that `is` says is in this piece, and how much of the piece is that skin. */
function match(s: ReturnType<typeof skin>, of: Int32Array, piece: number, is: (p: Vec3) => boolean): [number, number] {
  let its = 0, all = 0, both = 0;
  of.forEach((v, t) => { const a = s.area(t), q = is(s.at(t)); if (v === piece) its += a; if (q) all += a; if (q && v === piece) both += a; });
  return [both / all, both / its];
}

describe('shapeSplit', () => {
  it('leaves a plain body whole', () => {
    const s = skin(body());
    expect(shapeSplit(s.mesh, s.near, s.groove, one(s), [1], S, mirror).cuts.filter((c) => c.apart > 0.3)).toEqual([]);
  });
  it('takes a ball off a body along the fold between them', () => {
    const s = skin(body().add(ball(12, [0, -24, 90]))), r = shapeSplit(s.mesh, s.near, s.groove, one(s), [1], S), cut = r.cuts[0]!;
    expect(cut).toMatchObject({ piece: 1, from: 0 });
    expect(cut.apart).toBeGreaterThan(0.5);
    const [found, right] = match(s, r.of, 1, (p) => Math.hypot(p[0], p[1]) > 16.05 && Math.hypot(p[0], p[1] + 24, p[2] - 90) < 12.1);
    expect(found).toBeGreaterThan(0.97);
    expect(right).toBeGreaterThan(0.97);
  });
  it('takes both of a pair, and gives the surest cut first', () => {
    const s = skin(body().add([ball(12, [-24, 0, 100]), ball(10.5, [23, 0, 100]), ball(8, [0, -19, 40])].reduce((a, b) => a.add(b)))), { cuts, of } = shapeSplit(s.mesh, s.near, s.groove, one(s), [1], S, mirror);
    expect(cuts.length).toBeGreaterThanOrEqual(3);
    cuts.slice(1).forEach((c, i) => expect(c.apart).toBeLessThanOrEqual(cuts[i]!.apart));
    const sides = [0, 1].map((k) => cuts.slice(0, 2).some((c) => { let x = 0; of.forEach((v, t) => { if (v === c.piece) x += s.at(t)[0]; }); return k ? x > 0 : x < 0; }));
    expect(sides).toEqual([true, true]);
  });
  it('keeps pleats and strands together', () => {
    const pleats = Array.from({ length: 12 }, (_, i) => engine.Manifold.cylinder(150, 5, 5, 32).translate([16 * Math.cos((i * Math.PI) / 6), 16 * Math.sin((i * Math.PI) / 6), 0]));
    const s = skin(pleats.reduce((a, b) => a.add(b), body())), r = shapeSplit(s.mesh, s.near, s.groove, one(s), [1], S);
    expect(r.cuts.filter((c) => c.apart > D.shapeParts.natural)).toEqual([]);
  });
  it('never cuts through a part that weighs nothing, nor across a border of colour', () => {
    const s = skin(body().add(ball(12, [0, -24, 90]))), parts = Int32Array.from(one(s), (_, t) => (s.at(t)[2] > 90 ? 1 : 0)), none = shapeSplit(s.mesh, s.near, s.groove, parts, [0, 0], S);
    expect(none.cuts).toEqual([]);
    expect([...none.of]).toEqual([...parts]);
    const r = shapeSplit(s.mesh, s.near, s.groove, parts, [1, 0], S), root = (v: number): number => { while (v > 1) v = r.cuts[v - 2]!.from; return v; };
    expect(r.cuts.length).toBeGreaterThan(0);
    r.of.forEach((v, t) => { if (root(v) !== parts[t]) throw new Error(`triangle ${t}`); });
  });
  it('leaves out what is in no part', () => {
    const s = skin(body()), parts = Int32Array.from(one(s), (_, t) => (s.at(t)[2] > 75 ? -1 : 0));
    shapeSplit(s.mesh, s.near, s.groove, parts, [1], S).of.forEach((v, t) => { if ((v < 0) !== (parts[t]! < 0)) throw new Error(`triangle ${t}`); });
  });
});

describe('strayBits', () => {
  const sizes = { ...D.shapeParts.stray, mm: 1 };
  it('gives a thin bit that runs over another part to that part, but not of one that keeps its thin bits', () => {
    const s = skin(body()), of = Int32Array.from(one(s), (_, t) => { const [x, y, z] = s.at(t); return z > 100 || (z > 82 && y < 0 && Math.abs(x) < 0.9) ? 1 : 0; }), at = (t: number): boolean => { const [x, y, z] = s.at(t); return z > 84 && z < 97 && y < 0 && Math.abs(x) < 0.9; }, was = of.slice();
    strayBits(s.mesh, s.near, was, { ...sizes, whole: [1] });
    expect([...was]).toEqual([...of]);
    strayBits(s.mesh, s.near, of, { ...sizes, whole: [] });
    of.forEach((v, t) => { if (at(t)) expect(v).toBe(0); else if (s.at(t)[2] > 102) expect(v).toBe(1); });
  });
});

describe('twoTones', () => {
  const T = { ...D.shapeParts.tones, leastMm2: 200 };
  it('tells two tones of one colour apart where they meet in a groove, and only there', () => {
    // A wide skirt over a narrower one: the line lies in the corner under the hem.
    const s = skin(body().add(engine.Manifold.cylinder(60, 26, 22, 64).translate([0, 0, 60]))), under = (t: number): boolean => s.at(t)[2] < 60.05 && Math.hypot(s.at(t)[0], s.at(t)[1]) < 16.05;
    const tone = Int32Array.from(one(s), (_, t) => (under(t) !== (t % 41 === 0) ? 1 : 0)), of = one(s);
    expect(twoTones(s.mesh, s.near, s.groove, of, 0, tone, 5, T, S, 1)).toBe(true);
    let wrong = 0, all = 0;
    const small = of.reduce((n, v, t) => n + (v === 5 && under(t) ? 1 : 0), 0) > 0 ? 5 : 0;
    of.forEach((v, t) => { all += s.area(t); if ((v === small) !== under(t)) wrong += s.area(t); });
    expect(wrong / all).toBeLessThan(0.02);
    // The same two tones on a plain body are shade.
    const p = skin(body()), plain = one(p);
    expect(twoTones(p.mesh, p.near, p.groove, plain, 0, Int32Array.from(plain, (_, t) => (p.at(t)[2] < 60 ? 1 : 0)), 5, T, S, 1)).toBe(false);
    expect(plain.every((v) => v === 0)).toBe(true);
  });
});

describe('faceParts', () => {
  it('finds the mouth, the eyebrows and lashes left beside an eye, and leaves blush alone', () => {
    const s = skin(ball(20, [0, 0, 120]).refine(3)), on = (t: number, x: number, z: number, rx: number, rz: number): boolean => { const q = s.at(t); return q[1] < 0 && ((q[0] - x) / rx) ** 2 + ((q[2] - z) / rz) ** 2 < 1; };
    const n = s.near.length / 3, all = Array.from({ length: n }, (_, t) => t), eyes = [all.filter((t) => on(t, 7, 120, 3, 4)), all.filter((t) => on(t, -7, 120, 3, 4))], face = Uint8Array.from(all, (t) => (eyes[0]!.includes(t) || eyes[1]!.includes(t) ? 0 : 1));
    const what = (t: number): 'mouth' | 'brow' | 'lash' | 'blush' | 'skin' => (on(t, 0, 111, 3.5, 1.6) ? 'mouth' : on(t, 7, 128, 3.4, 0.8) || on(t, -7, 128, 3.4, 0.8) ? 'brow' : on(t, 10.6, 122, 1.2, 1) ? 'lash' : on(t, 11, 113, 2.5, 2) ? 'blush' : 'skin');
    const rgb = { mouth: [190, 40, 50], brow: [70, 40, 30], lash: [15, 12, 12], blush: [250, 185, 175], skin: [252, 205, 185] } as const, found = faceParts(s.mesh, s.near, face, eyes, (t) => rgb[what(t)], [1, 0, 0], D.shapeParts.face), share = (ts: number[], k: string): number => ts.filter((t) => what(t) === k).length / ts.length;
    expect(found.mouth.length).toBeGreaterThan(0);
    expect(share(found.mouth, 'mouth')).toBe(1);
    for (const k of [0, 1] as const) { expect(found.brows[k].length).toBeGreaterThan(0); expect(share(found.brows[k], 'brow')).toBe(1); expect(Math.sign(s.at(found.brows[k][0]!)[0])).toBe(k ? -1 : 1); }
    expect(found.lashes[0]!.length).toBeGreaterThan(0);
    expect(share(found.lashes[0]!, 'lash')).toBe(1);
    expect(found.lashes[1]).toEqual([]);
  });
});

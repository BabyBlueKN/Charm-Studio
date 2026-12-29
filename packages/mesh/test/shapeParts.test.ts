/** Parts by shape (`shapeParts.ts`) and what is painted on a face (`faceParts.ts`), on shapes made here. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { connect, faceParts, goesOn, grooveDepths, loadEngine, neighboursOf, shapeSplit, strayBits, triangleArea, twoTones, type Engine, type GoesOnSizes, type TriMesh, type Vec3 } from '../src/index';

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
  it('keeps a band round the body that is thinner in front and behind one piece', () => {
    const band = Array.from({ length: 48 }, (_, i) => (i * Math.PI) / 24).map((a) => ball(6.5 + 1.5 * Math.abs(Math.cos(a)), [21 * Math.cos(a), 21 * Math.sin(a), 90])).reduce((a, b) => a.add(b)), s = skin(body().add(band));
    /** How much of the band is in its largest piece. */
    const most = (oneShare: number): number => { const { of } = shapeSplit(s.mesh, s.near, s.groove, one(s), [1], { ...S, oneShare }, mirror), by = new Map<number, number>(); let all = 0; of.forEach((v, t) => { const [x, y] = s.at(t); if (Math.hypot(x, y) > 18) { by.set(v, (by.get(v) ?? 0) + s.area(t)); all += s.area(t); } }); return Math.max(...by.values()) / all; };
    expect(most(0)).toBeLessThan(0.7);
    expect(most(S.oneShare)).toBeGreaterThan(0.95);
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

describe('goesOn', () => {
  const G = D.shapeParts.goesOn, run = (s: ReturnType<typeof skin>, of: Int32Array, paint: Uint8Array, still: number[] = [], sizes: GoesOnSizes = G): Int32Array => { const now = of.slice(); goesOn(s.mesh, s.near, s.groove, now, paint, new Set(still), sizes, S.seamFold, 1); return now; };
  const wrong = (s: ReturnType<typeof skin>, of: Int32Array, right: (t: number) => number): number => { let a = 0; of.forEach((v, t) => { if (v !== right(t)) a += s.area(t); }); return a; };
  it('gives the back stripes of a sleeve, in the colour of the bodice too, back to the sleeve', () => {
    const s = skin(body().add(ball(12, [24, 0, 100]))), sleeve = (t: number): boolean => { const [x, y, z] = s.at(t); return Math.hypot(x, y) > 16.05 && Math.hypot(x - 24, y, z - 100) < 12.1; };
    // Stripes of 0 and 1 over the ball, and what lies behind y = 4 was read as the body.
    const paint = Uint8Array.from(one(s), (_, t) => (sleeve(t) && Math.floor(s.at(t)[1] / 3) % 2 ? 1 : 0)), of = Int32Array.from(one(s), (_, t) => (sleeve(t) && s.at(t)[1] < 4 ? 1 : 0)), right = (t: number): number => (sleeve(t) ? 1 : 0);
    expect(wrong(s, of, right)).toBeGreaterThan(200);
    expect(wrong(s, run(s, of, paint), right)).toBeLessThan(25);
    // What must stay as it is stays.
    expect([...run(s, of, paint, [1])]).toEqual([...of]);
    // In a colour that the sleeve does not have it is something else.
    expect([...run(s, of, Uint8Array.from(paint, (c, t) => (sleeve(t) && !of[t] ? 2 : c)))]).toEqual([...of]);
  });
  it('gives the lining of a collar to the collar, not to the flower of its colour', () => {
    const tube = engine.Manifold.cylinder(14, 26, 26, 96).subtract(engine.Manifold.cylinder(12, 22, 22, 96).translate([0, 0, 2])).translate([0, 0, 95]), s = skin(body().add(tube).add(ball(8, [0, -26, 109])));
    const flower = (t: number): boolean => { const [x, y, z] = s.at(t); return Math.hypot(x, y + 26, z - 109) < 8.05; }, lining = (t: number): boolean => { const [x, y, z] = s.at(t), r = Math.hypot(x, y); return !flower(t) && r > 21.5 && r < 22.05 && z > 103 && z < 108.95 && y < -5; };
    const of = Int32Array.from(one(s), (_, t) => (flower(t) || lining(t) ? 1 : 0)), paint = Uint8Array.from(of), now = run(s, of, paint, [], { ...G, thing: 0.1 });
    expect(wrong(s, of, (t) => (flower(t) ? 1 : 0))).toBeGreaterThan(200);
    expect(wrong(s, now, (t) => (flower(t) ? 1 : 0))).toBeLessThan(40);
    // Of something large, of which this body has less skin than a figure, it is not told.
    expect([...run(s, of, paint)]).toEqual([...of]);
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

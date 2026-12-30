/** Repair and Simplify keep what is fine (2026-12-29): two walls stay two, no splinter where a hole was, a low ridge keeps its height, and the volume told is the real one. */
import { splitterDefaults as D } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, connect, lighten, likeOf, loadEngine, makeReady, mend, volume, type Engine, type ReadySizes, type TriMesh } from '../src/index';
import { edges } from '../src/topology';
import { TriTree } from '../src/tree';
import { box, join, ring, sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
type Local = TriMesh & { source: Int32Array };
const sizes: ReadySizes = { ...D.ready, enhance: D.enhance, colourLines: D.colourLines, mostColours: D.filaments.most, simplify: { ...D.lighten } }, now = D.ready.mend, before = { gapMm: now.gapMm };
/** Without two triangles, from this corner on. */
const open = (b: TriMesh, first: number): TriMesh => ({ ...b, indices: b.indices.filter((_, i) => i < first || i >= first + 6) });
/** How high a triangle is over its longest side, and how many times as long as that it is. */
function shapeOf({ positions: p, indices: x }: TriMesh, t: number): { high: number; times: number } {
  const [a, b, c] = [0, 1, 2].map((k) => [...p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)]) as [number[], number[], number[]], off = (u: number[], v: number[]): number[] => u.map((q, k) => q - v[k]!);
  const [u, v] = [off(b, a), off(c, a)] as [number[], number[]], long = Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(...off(c, b))), high = Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / long;
  return { high, times: long / high };
}
const splinters = (m: TriMesh): number => Array.from({ length: m.indices.length / 3 }, (_, t) => shapeOf(m, t)).filter((s) => s.high < now.thin.leastMm && s.times > now.thin.times).length;

describe('two open surfaces that nearly touch', () => {
  const two = (gap: number): Local => connect(join(open(box(10, 10, 5), 6), open(box(10, 10, 5, 0, 0, 5 + gap), 0)));
  it('are not joined by themselves: the model stays as it is, and the finding says where', () => {
    const m = two(0.015), r = mend(engine, m, now)!;
    expect(r).toMatchObject({ mesh: m, holes: 0, health: { ready: false, shells: 2 }, finding: { kind: 'near-shells' } });
    expect(r.finding!.at).toHaveLength(8);
    for (const q of r.finding!.at) expect(q[2]).toBeCloseTo(5, 1);
    expect(makeReady(engine, m, null, ['repair'], sizes)).toMatchObject({ mesh: null, health: { ready: false }, done: { left: ['repair'] } });
  });
  it('become one, or two closed ones, when that is chosen', () => {
    const one = mend(engine, two(0.015), { ...now, shells: 'join' })!, each = mend(engine, two(0.015), { ...now, shells: 'apart' })!;
    expect(one).toMatchObject({ holes: 0, health: { ready: true, shells: 1 } });
    expect(each).toMatchObject({ holes: 2, health: { ready: true, shells: 2 } });
    expect(each.health.volumeMm3).toBeCloseTo(1000, 2);
  });
  it('are found where their corners are not across from each other too, and joined there', () => {
    // The upper one has a point in the middle of each side of its rim.
    const up = open(box(10, 10, 5, 0, 0, 5.015), 0), p = [...up.positions], x = [...up.indices], rim = [[0, 1], [1, 3], [3, 2], [2, 0]] as const;
    for (const [a, b] of rim) {
      const t = Array.from({ length: x.length / 3 }, (_, i) => i).find((i) => [a, b].every((v) => x.slice(3 * i, 3 * i + 3).includes(v)))!, mid = p.length / 3, c = x.slice(3 * t, 3 * t + 3);
      p.push(...[0, 1, 2].map((k) => (p[3 * a + k]! + p[3 * b + k]!) / 2));
      x.splice(3 * t, 3, ...c.map((v) => (v === a ? mid : v)), ...c.map((v) => (v === b ? mid : v)));
    }
    const m = connect(join(open(box(10, 10, 5), 6), { positions: Float32Array.from(p), indices: Uint32Array.from(x) }));
    expect(mend(engine, m, now)!.finding!.kind).toBe('near-shells');
    expect(mend(engine, m, { ...now, shells: 'join' })).toMatchObject({ holes: 0, health: { ready: true, shells: 1 } });
  });
  it('are no question where they are further apart, and a crack in one surface is closed as before', () => {
    expect(mend(engine, two(0.05), now)).toMatchObject({ holes: 2, health: { ready: true, shells: 2 } });
    const crack = connect(sphere(10, 32)), p = [...crack.positions], x = Uint32Array.from(crack.indices);
    p.push(p[3 * x[600]!]! + 0.015, p[3 * x[600]! + 1]!, p[3 * x[600]! + 2]!);
    x[600] = p.length / 3 - 1;
    expect(mend(engine, { positions: Float32Array.from(p), indices: x, source: crack.source }, now)).toMatchObject({ holes: 0, health: { ready: true, shells: 1 } });
  });
  it('are joined in a step that was kept before there was a choice, as it was then', () => {
    expect(mend(engine, two(0.015), before)).toMatchObject({ holes: 0, health: { ready: true, shells: 1 } });
  });
});

describe('a hole as thin as a hair', () => {
  /** A triangle of the top is gone but for its half: what is open is 10 mm long and 0.001 mm high, `up` mm out of the plane. */
  const opening = (up = 0): Local => {
    const b = box(8, 6, 10);
    return connect({ positions: Float32Array.from([...b.positions, 4.0006, 2.9992, 10 + up]), indices: Uint32Array.from([...b.indices.slice(0, 6), 4, 5, 8, 5, 7, 8, ...b.indices.slice(9)]) });
  };
  it('left a triangle 10,000 times as long as it is high', () => {
    const { mesh } = mend(engine, opening(), before)!;
    expect(Math.max(...Array.from(mesh.source, (_, t) => shapeOf(mesh, t).times))).toBeGreaterThan(9000);
  });
  it.each([0, 0.001])('is closed by dividing the triangle beside it, each piece in its colour (%d mm out of the plane)', (up) => {
    const m = opening(up), r = mend(engine, m, now)!;
    expect(r.finding).toBeUndefined();
    expect(r.health).toMatchObject({ ready: true, shells: 1, issues: [] });
    expect(splinters(r.mesh)).toBe(0);
    expect(r.mesh.source.length).toBe(m.source.length + 1);
    // No point has moved, and nothing new was laid: every triangle is one of the model.
    expect([...r.mesh.positions].sort()).toEqual([...m.positions].sort());
    expect([...r.mesh.source].every((s) => s >= 0)).toBe(true);
    // The two pieces are of the one across the opening, corners 4, 7 and 6.
    const beside = [...m.source].find((_, t) => [4, 6, 7].every((v) => [...m.indices.subarray(3 * t, 3 * t + 3)].some((i) => [0, 1, 2].every((k) => m.positions[3 * i + k] === box(8, 6, 10).positions[3 * v + k]))))!;
    expect([...r.mesh.source].filter((s) => s === beside)).toHaveLength(2);
  });
  it('is closed along slits with other points on each side, all over a round surface', () => {
    const b = connect(sphere(20, 32)), p = [...b.positions], x: number[] = [], source: number[] = [], split = new Map<string, number[]>();
    // Every 40th side gets points of its own in each of its two triangles, up to 0.005 mm off it.
    const near = (a: number, c: number): number[] => split.get(`${a},${c}`) ?? [];
    let n = 0;
    for (let t = 0; t < b.source.length; t += 40) {
      const [a, c] = [b.indices[3 * t]!, b.indices[3 * t + 1]!], long = Math.hypot(...[0, 1, 2].map((k) => p[3 * a + k]! - p[3 * c + k]!));
      if (long < 1) continue;
      for (const [u, v, at] of [[a, c, [0.3, 0.62]], [c, a, [0.55]]] as const) split.set(`${u},${v}`, at.map((f) => { p.push(...[0, 1, 2].map((k) => p[3 * u + k]! + f * (p[3 * v + k]! - p[3 * u + k]!) + 0.005 * Math.sin(++n))); return p.length / 3 - 1; }));
    }
    for (let t = 0; t < b.source.length; t++) {
      const c = [...b.indices.subarray(3 * t, 3 * t + 3)], k = [0, 1, 2].find((i) => near(c[i]!, c[(i + 1) % 3]!).length) ?? 0, chain = [c[k]!, ...near(c[k]!, c[(k + 1) % 3]!), c[(k + 1) % 3]!];
      for (let i = 1; i < chain.length; i++) { x.push(chain[i - 1]!, chain[i]!, c[(k + 2) % 3]!); source.push(t); }
    }
    const m: Local = { positions: Float32Array.from(p), indices: Uint32Array.from(x), source: Int32Array.from(source) }, slits = edges(m.indices).open.length, was = mend(engine, m, before)!, r = mend(engine, m, now)!;
    expect(slits).toBeGreaterThan(200);
    expect(splinters(was.mesh)).toBeGreaterThan(20);
    expect(r).toMatchObject({ holes: 0, health: { ready: true, shells: 1, issues: [] } });
    expect(splinters(r.mesh)).toBe(0);
    expect(Math.abs(volume(r.mesh) - volume(b))).toBeLessThan(0.05);
    // Each piece lies where the triangle it is of was: no colour went over a border.
    const own = Array.from(b.source, (_, t) => new TriTree(b.positions, b.indices.slice(3 * t, 3 * t + 3)));
    r.mesh.source.forEach((s, t) => { for (let k = 0; k < 3; k++) { const v = 3 * r.mesh.indices[3 * t + k]!; expect(own[Math.max(s, likeOf(s))]!.nearest(r.mesh.positions[v]!, r.mesh.positions[v + 1]!, r.mesh.positions[v + 2]!)).toBeLessThan(0.02); } });
  });
  it('is filled even so when that leaves a splinter, and the splinter is told', () => {
    // A spike with three sides, two of them 0.001 mm apart at its foot: what is missing there is no wider, and the point in the middle has an edge to the top already.
    const p = [0, 0, 0, 10, 0, 0, 5, 0.001, 0, 5, 0, 8], m = connect({ positions: Float32Array.from(p), indices: Uint32Array.from([0, 1, 3, 1, 2, 3, 2, 0, 3]) });
    const r = mend(engine, m, now)!, { thin, ...rest } = r;
    expect(rest).toEqual(mend(engine, m, before));
    expect(r.health.ready).toBe(true);
    expect(thin).toHaveLength(1);
    expect(thin![0]![2]).toBeCloseTo(0, 5);
    expect(makeReady(engine, m, null, ['repair'], sizes).done).toMatchObject({ repair: { holes: 1 } });
  });
  it('leaves a hole that is wide enough to be filled as before', () => {
    const s = connect(sphere(10, 32)), gone = new Set(s.indices.subarray(600, 603)), rest = [...s.source.keys()].filter((t) => ![...s.indices.subarray(3 * t, 3 * t + 3)].some((v) => gone.has(v))), m: Local = { ...s, indices: Uint32Array.from(rest.flatMap((t) => [...s.indices.subarray(3 * t, 3 * t + 3)])), source: Int32Array.from(rest) };
    expect(mend(engine, m, now)!.mesh).toEqual(mend(engine, m, before)!.mesh);
  });
});

describe('holes that touch in a point', () => {
  const without = (m: Local, gone: readonly number[]): Local => { const keep = [...m.source.keys()].filter((t) => !gone.includes(t)); return { ...connect({ positions: m.positions, indices: Uint32Array.from(keep.flatMap((t) => [...m.indices.subarray(3 * t, 3 * t + 3)])) }), source: Int32Array.from(keep) }; };
  const corners = (m: Local, t: number): number[] => [...m.indices.subarray(3 * t, 3 * t + 3)];
  /** The triangles at a point, one after the other round it. */
  const round = (m: Local, v: number): number[] => {
    const all = [...m.source.keys()].filter((t) => corners(m, t).includes(v)), out = [all.shift()!];
    while (all.length) { const last = corners(m, out.at(-1)!), i = all.findIndex((t) => corners(m, t).filter((c) => last.includes(c)).length === 2); if (i < 0) break; out.push(...all.splice(i, 1)); }
    return out;
  };
  const crossed = (r: { health: { issues: { count: number }[] } } | null): number => r!.health.issues.reduce((n, i) => n + i.count, 0);
  const bodies = [['ball', () => connect(sphere(10, 24))], ['ring', () => connect(ring(10, 3, 24, 12))], ['box', () => connect(box(10, 8, 6))]] as const;
  /** The model as it was: each hole is one triangle, so there is one way only to fill it. */
  const asItWas = (m: Local, gone: readonly number[]): void => {
    const r = mend(engine, without(m, gone), now)!;
    expect(r).toMatchObject({ holes: gone.length, health: { ready: true, shells: 1, issues: [], triangles: m.source.length } });
    expect(r.thin).toBeUndefined();
    expect(splinters(r.mesh)).toBe(0);
    expect(r.health.volumeMm3).toBeCloseTo(volume(m), 6);
  };
  it.each(bodies)('two of them with one corner in common are filled each by itself: %s', (_, make) => {
    const m = make(), T = m.source.length;
    let n = 0;
    for (let t = 0; t < T && n < 24; t += T > 100 ? 7 : 1) {
      const other = [...m.source.keys()].find((o) => o !== t && corners(m, o).filter((v) => corners(m, t).includes(v)).length === 1);
      if (other === undefined) continue;
      n++;
      asItWas(m, [t, other]);
    }
    expect(n).toBeGreaterThan(5);
    // They were one hole before, and a triangle without height lay between.
    const two = [0, [...m.source.keys()].find((o) => o && corners(m, o).filter((v) => corners(m, 0).includes(v)).length === 1)!];
    expect(mend(engine, without(m, two), before)!.holes).toBe(1);
  });
  it('one of two triangles is filled along the surface, not across it, alone and beside another', () => {
    // Seen flat both ways to divide four corners are as good, and one in three made a dent before.
    for (const [, make] of bodies.slice(0, 2)) {
      const m = make(), T = m.source.length;
      let dents = 0;
      for (let t = 3; t < T; t += 61) {
        const other = [...m.source.keys()].find((o) => o !== t && corners(m, o).filter((v) => corners(m, t).includes(v)).length === 2)!, both = [...corners(m, t), ...corners(m, other)], third = [...m.source.keys()].find((o) => o !== t && o !== other && corners(m, o).filter((v) => both.includes(v)).length === 1)!;
        for (const gone of [[t, other], [t, other, third]]) expect(mend(engine, without(m, gone), now)!.health.volumeMm3).toBeCloseTo(volume(m), 4);
        if (Math.abs(volume(mend(engine, without(m, [t, other]), before)!.mesh) - volume(m)) > 1e-3) dents++;
      }
      expect(dents).toBeGreaterThan(1);
    }
  });
  it('three and more at one point, too', () => {
    // The end of the ball, where most triangles meet, and a point of its side.
    const m = connect(sphere(10, 24)), many = [...m.source.keys()].flatMap((t) => corners(m, t)).reduce((n, v) => n.set(v, (n.get(v) ?? 0) + 1), new Map<number, number>());
    const most = Math.max(...many.values());
    expect(most).toBeGreaterThan(10);
    for (const [want, every] of [[most, 2], [most, 3], [most, 4], [6, 2]] as const) {
      const at = round(m, [...many].find(([, c]) => c === want)![0]), gone = at.filter((_, i) => i % every === 0 && (i || at.length % every !== 1));
      expect(gone.length).toBeGreaterThan(2);
      asItWas(m, gone);
    }
  });
  it('one that touches itself with its own rim, round an island', () => {
    // All triangles round one triangle but for one of those that meet it in a corner only: the island hangs on that corner.
    for (const [, make] of bodies.slice(0, 2)) {
      const m = make(), island = 200, beside = [...m.source.keys()].filter((t) => t !== island && corners(m, t).some((v) => corners(m, island).includes(v))), only = beside.find((t) => corners(m, t).filter((v) => corners(m, island).includes(v)).length === 1)!, o = without(m, beside.filter((t) => t !== only)), r = mend(engine, o, now)!;
      expect(edges(o.indices).shells).toBeGreaterThan(1);
      expect(r).toMatchObject({ health: { ready: true, shells: 1, issues: [] } });
      expect(r.thin).toBeUndefined();
      expect(splinters(r.mesh)).toBe(0);
      expect(Math.abs(volume(r.mesh) - volume(m))).toBeLessThan(0.02 * volume(m));
    }
  });
  it('an island that touches the rim with its corners is not asked about: there is an opening along its sides', () => {
    // A triangle whose three neighbours are gone.
    const m = connect(sphere(10, 24)), island = 200, o = without(m, [...m.source.keys()].filter((t) => t !== island && corners(m, t).filter((v) => corners(m, island).includes(v)).length === 2));
    expect(edges(o.indices).shells).toBe(2);
    const r = mend(engine, o, now)!;
    expect(r).toMatchObject({ holes: 3, health: { ready: true, shells: 1, issues: [], triangles: m.source.length } });
    expect(r.health.volumeMm3).toBeCloseTo(volume(m), 6);
  });
  it('ragged holes: what was repaired before is repaired, and never goes through itself more', () => {
    let seed = 7, was = 0, is = 0, flatWas = 0, flatIs = 0;
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (const [, make] of bodies.slice(0, 2)) for (let i = 0; i < 24; i++) {
      const m = make(), at = Math.floor(rnd() * m.source.length), mid = (t: number, k: number): number => corners(m, t).reduce((s, v) => s + m.positions[3 * v + k]!, 0) / 3, share = 0.15 + 0.6 * rnd(), reach = 2 + 5 * rnd();
      const o = without(m, [...m.source.keys()].filter((t) => Math.hypot(...[0, 1, 2].map((k) => mid(t, k) - mid(at, k))) < reach && rnd() < share));
      if (!edges(o.indices).open.length) continue;
      const old = mend(engine, o, before), r = mend(engine, o, now);
      if (r?.health.ready) is++;
      if (!old?.health.ready) continue;
      was++;
      expect(r?.health.ready, `${i}`).toBe(true);
      expect(crossed(r)).toBeLessThanOrEqual(crossed(old));
      flatWas += splinters(old.mesh);
      flatIs += splinters(r!.mesh);
      expect(r!.thin?.length ?? 0).toBe(splinters(r!.mesh));
    }
    expect(was).toBeGreaterThan(20);
    expect(is).toBeGreaterThan(was);
    expect(flatIs).toBeLessThan(0.2 * flatWas);
  });
});

describe('simplifying', () => {
  /** A block 10 mm long with a ridge (or a groove) across it, in `rows` pieces. */
  function ridged(high: number, half: number, rows: number): Local {
    const p: number[] = [], x: number[] = [], n = 2 * (rows + 1);
    for (const a of [0, 1, 2, 3, 4, 5 - half, 5, 5 + half, 6, 7, 8, 9, 10]) {
      const i = p.length / 3, h = a === 5 ? 10 + high : 10;
      for (let r = 0; r <= rows; r++) p.push(a, (10 * r) / rows, 0);
      for (let r = rows; r >= 0; r--) p.push(a, (10 * r) / rows, h);
      if (i) for (let j = 0; j < n; j++) { const u = i + j, v = i + ((j + 1) % n); x.push(u - n, v - n, v, u - n, v, u); }
    }
    const end = p.length / 3 - n;
    for (let j = 1; j < n - 1; j++) x.push(0, j + 1, j, end, end + j, end + j + 1);
    return connect({ positions: Float32Array.from(p), indices: Uint32Array.from(x) });
  }
  it.each([[0.015, 0.01, 1], [0.015, 0.01, 20], [0.015, 0.05, 20], [-0.015, 0.01, 20]])('keeps a ridge or groove of %d mm, %d mm wide on each side, in %d pieces, all along it', (high, half, rows) => {
    const m = ridged(high, half, rows), r = makeReady(engine, m, null, ['simplify'], sizes), l = r.mesh!, tree = new TriTree(l.positions, l.indices);
    expect(l.source.length).toBeLessThan(0.6 * m.source.length);
    for (let y = 0; y <= 10; y += 0.25) expect(tree.nearest(5, y, 10 + high)).toBeLessThan(1e-4);
    expect(r.done.simplify!.movedMm).toBeLessThanOrEqual(D.lighten.moveMm);
    // Made again from what was kept: the very same, and the volume with it.
    const again = makeReady(engine, m, null, ['simplify'], sizes, { again: r.done });
    expect(again.mesh).toEqual(l);
    expect(again.health.volumeMm3).toBe(r.health.volumeMm3);
  });
  it('lost most of it before, and a step kept then is made again as it was', () => {
    const { crests: _, ...old } = D.lighten, m = ridged(0.015, 0.01, 1), r = lighten(engine, m, null, old), top = (l: TriMesh): number => Math.max(...l.positions.filter((_, i) => i % 3 === 2));
    expect(top(r.mesh!)).toBeLessThan(10.007);
    const { toleranceMm, frozen, print, movedMm } = r;
    expect(lighten(engine, m, null, { ...D.lighten, again: { toleranceMm, frozen, print, movedMm } }).mesh).toEqual(r.mesh);
  });
  it('takes no fewer triangles away where there is nothing so low', () => {
    const { crests: _, ...old } = D.lighten;
    for (const m of [connect(sphere(20, 100)), ridged(0.5, 0.3, 20)]) expect(lighten(engine, m, null, D.lighten).mesh).toEqual(lighten(engine, m, null, old).mesh);
  });
  it('does not take the roughness of a fine skin for ridges', () => {
    // Up to 0.01 mm up and down on triangles 0.05 mm wide: sharp and low nearly everywhere, but nowhere in a line.
    const { crests: _, ...old } = D.lighten, ball = connect(sphere(3, 180)), n = ball.positions.length / 3, high = Float32Array.from({ length: n }, (_, v) => 1 + (0.01 / 3) * Math.sin(12.9898 * v + 78.233 * ((v * v) % 97)));
    const m: Local = { ...ball, positions: ball.positions.map((q, i) => q * high[Math.floor(i / 3)]!) }, was = lighten(engine, m, null, old), r = lighten(engine, m, null, D.lighten);
    expect(was.reason).toBeUndefined();
    expect(r.after).toBeLessThan(1.15 * was.after);
  });
  it('tells the volume of the triangles that are there now', () => {
    const m = connect(ring(20, 5, 240, 120)), r = makeReady(engine, m, null, ['simplify'], sizes);
    expect(Math.abs(volume(r.mesh!) - volume(m))).toBeGreaterThan(0.01);
    expect(r.health).toEqual(checkMesh(engine, r.mesh!));
  });
});

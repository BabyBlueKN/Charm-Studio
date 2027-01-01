import { beforeAll, describe, expect, it } from 'vitest';
import { eachShell, pick } from '../src/bodies';
import { crossings } from '../src/crossings';
import type { Local } from '../src/cut';
import { shapesOf, type ShadowSizes, type Streak, type StreakShape } from '../src/foldShadow';
import { checkMesh, loadEngine, type Engine, type TriMesh } from '../src/index';
import { withoutSpecks, type SmallPatch } from '../src/palette';
import { groovesOf } from '../src/plates';
import { labOf, neighboursOf } from '../src/regions';
import { connect, edges, triangleArea } from '../src/topology';
import { toTriangle, TriTree } from '../src/tree';
import { box, join, ring, sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const drawn = (seed: number): (() => number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const own = (m: TriMesh): Local => connect(m);
/** The same surface with its points in any order, as a file may have them, and a little rough. */
const mixed = (m: Local, r: () => number, rough: number): Local => {
  const n = m.positions.length / 3, at = Array.from({ length: n }, (_, i) => i), positions = new Float32Array(3 * n);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [at[i], at[j]] = [at[j]!, at[i]!]; }
  for (let i = 0; i < 3 * n; i++) positions[3 * at[Math.floor(i / 3)]! + (i % 3)] = m.positions[i]! + rough * (r() - 0.5);
  return { positions, indices: m.indices.map((v) => at[v]!), source: m.source };
};

/** As it was done before: all of the model gone through again in every round. */
function plainSpecks({ positions: p, indices: x }: TriMesh, paint: Uint8Array, leastMm2: number, widthMm: number, stays: (patch: SmallPatch) => boolean): Uint8Array {
  const n = x.length / 3, near = neighboursOf(x, p.length / 3), side = (i: number): number => { const a = 3 * x[i]!, b = 3 * x[i - (i % 3) + ((i + 1) % 3)]!; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); };
  for (let round = 0; round < 8; round++) {
    const seen = new Uint8Array(n), small: { area: number; list: number[] }[] = [];
    for (let t = 0; t < n; t++) {
      if (seen[t] || paint[t] === 255) continue;
      const list = [t];
      let area = 0, perimeter = 0;
      seen[t] = 1;
      for (const u of list) {
        area += triangleArea(p, x, u);
        for (let k = 0; k < 3; k++) {
          const o = near[3 * u + k]!;
          if (widthMm && o >= 0 && paint[o] !== paint[t]) perimeter += side(3 * u + k);
          if (o >= 0 && !seen[o] && paint[o] === paint[t]) { seen[o] = 1; list.push(o); }
        }
      }
      if (area < leastMm2 || 2 * area < widthMm * perimeter) small.push({ area, list });
    }
    let changed = false;
    for (const { area, list } of small.sort((a, b) => a.area - b.area)) {
      const was = paint[list[0]!]!, edge = new Map<number, number>();
      let long = 0;
      for (const t of list) for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o >= 0 && paint[o] === was) continue;
        const l = side(3 * t + k);
        long += l;
        if (o >= 0 && paint[o] !== 255) edge.set(paint[o]!, (edge.get(paint[o]!) ?? 0) + l);
      }
      const to = [...edge].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      if (!to || stays({ list, is: was, mm2: area, edge, long })) continue;
      for (const t of list) paint[t] = to[0];
      changed = true;
    }
    if (!changed) break;
  }
  return paint;
}

/** As it was done before: with a list of its own for each walk, and the color of each triangle looked up by itself. */
function plainShape({ positions: p, indices: x }: Local, { triangles, to, mm2 }: Streak, paint: Uint8Array, near: Int32Array, own: Uint8Array, deep: Float32Array, z: Pick<ShadowSizes, 'deepMm' | 'edgeMm'>): StreakShape {
  const on = new Set(triangles), middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3, area = (l: readonly number[]): number => l.reduce((s, t) => s + triangleArea(p, x, t), 0);
  /** How far each triangle is from these, over those it may go on, up to `most`. */
  const from = (start: readonly number[], may: (t: number) => boolean, most: number): Map<number, number> => {
    const off = new Map(start.map((t) => [t, 0]));
    for (let ring = [...start]; ring.length;) {
      const next = new Set<number>();
      for (const t of ring) for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || !may(o)) continue;
        const d = off.get(t)! + Math.hypot(middle(t, 0) - middle(o, 0), middle(t, 1) - middle(o, 1), middle(t, 2) - middle(o, 2));
        if (d <= most && d < (off.get(o) ?? Infinity) - 1e-9) { off.set(o, d); next.add(o); }
      }
      ring = [...next];
    }
    return off;
  };
  const farthest = (t: number): [number, number] => [...from([t], (o) => on.has(o), Infinity)].reduce((a, b) => (b[1] > a[1] ? b : a)), long = farthest(farthest(triangles[0]!)[0])[1], wide = mm2 / (long || 1);
  // Across it, all that lies beside a point in the fold counts as in it.
  const along = area([...from(triangles.filter((t) => [0, 1, 2].some((k) => deep[x[3 * t + k]!]! >= z.deepMm)), (o) => on.has(o), Math.max(z.edgeMm / 2, wide)).keys()]) / mm2;
  // The color round it is read beyond its soft edge, not from the whole model: light and shade lie on that too.
  const round = from(triangles, (o) => paint[o] === to || on.has(o), 2 * z.edgeMm), beyond = [...round].filter(([, d]) => d > z.edgeMm).map(([t]) => t), rim = [...round].filter(([, d]) => d <= z.edgeMm).map(([t]) => t);
  if (!beyond.length) return { times: (long * long) / mm2, along, fadeMm: 0 };
  const its = new Map([...round.keys()].map((t) => [t, labOf(own.subarray(3 * t, 3 * t + 3))])), mean = (l: readonly number[]): number[] => { const all = area(l); return [0, 1, 2].map((k) => l.reduce((s, t) => s + its.get(t)![k]! * triangleArea(p, x, t), 0) / all); };
  const base = mean(beyond), off = (t: number): number => Math.hypot(...base.map((v, k) => its.get(t)![k]! - v)), sorted = [...triangles].sort((a, b) => off(b) - off(a)), core: number[] = [];
  for (let sum = 0, i = 0; sum < 0.25 * mm2 && i < sorted.length; i++) { core.push(sorted[i]!); sum += triangleArea(p, x, sorted[i]!); }
  const way = mean(core).map((v, k) => v - base[k]!), l = way.reduce((s, v) => s + v * v, 0) || 1, part = (t: number): number => way.reduce((s, v, k) => s + v * (its.get(t)![k]! - base[k]!), 0) / l;
  // How long its outline is, by the skin beside it: along the triangles it would be all teeth.
  const edge = area(rim.filter((t) => !on.has(t))) / z.edgeMm;
  return { times: (long * long) / mm2, along, fadeMm: area(rim.filter((t) => { const q = part(t); return q > 0.25 && q < 0.75; })) / (edge || 1) };
}

/** As it was done before, point by point in the order of the file. */
function plainSmooth({ first, to, square, points }: ReturnType<typeof groovesOf>['skin'], values: Float32Array, dim: number, mm: number): Float32Array {
  const usual = Float32Array.from(square).sort()[points >> 1]! || 1, time = (mm * mm) / 2, rounds = Math.max(4, Math.min(60, Math.ceil(time / (0.2 * usual)))), step = (4 * time) / rounds;
  let now = values;
  for (let i = 0; i < rounds; i++) {
    const next = new Float32Array(values.length);
    for (let v = 0; v < points; v++) for (let d = 0; d < dim; d++) {
      const from = first[v]!, end = first[v + 1]!, was = now[dim * v + d]!, part = Math.min(0.8, step / Math.max(1e-9, square[v]!));
      let sum = 0;
      for (let j = from; j < end; j++) sum += now[dim * to[j]! + d]!;
      next[dim * v + d] = end > from ? was + part * (sum / (end - from) - was) : was;
    }
    now = next;
  }
  return now;
}

describe('Prepare gives what it gave before it was made quicker', () => {
  it('specks: the same paint, asked about the same patches in the same order', () => {
    const r = drawn(3);
    for (const [colors, least, width, clump] of [[2, 1.5, 0, 0.3], [4, 6, 0, 0.6], [3, 2, 0.9, 0.8], [5, Infinity, 0, 0.5], [3, 0, 1.2, 0.9]] as const) for (let k = 0; k < 4; k++) {
      const mesh = mixed(own(ring(12, 4, 40, 18)), r, 0.2), n = mesh.source.length, near = neighboursOf(mesh.indices, mesh.positions.length / 3), paint = new Uint8Array(n);
      for (let t = 0; t < n; t++) { const o = near[3 * t]!; paint[t] = o >= 0 && o < t && r() < clump ? paint[o]! : r() < 0.03 ? 255 : Math.floor(r() * colors); }
      const asked: [SmallPatch[], SmallPatch[]] = [[], []], stays = (i: 0 | 1) => (q: SmallPatch): boolean => { asked[i].push({ ...q, list: [...q.list] }); return q.list[0]! % 7 === 0; };
      expect(withoutSpecks(mesh, paint.slice(), least, width, stays(0))).toEqual(plainSpecks(mesh, paint.slice(), least, width, stays(1)));
      expect(asked[0]).toEqual(asked[1]);
      expect(asked[0].length).toBeGreaterThan(0);
    }
  });

  it('grooves: the same depth at every point, whatever order the file has them in', () => {
    const r = drawn(9);
    for (const rough of [0, 0.3]) {
      const mesh = mixed(own(join(ring(14, 4, 60, 24), sphere(5, 24, [40, 0, 0]))), r, rough), { skin, deep } = groovesOf(mesh, { grooveMm: 1, aroundMm: 4 });
      const even = plainSmooth(skin, mesh.positions, 3, 1), h = new Float32Array(skin.points);
      for (let v = 0; v < skin.points; v++) for (let k = 0; k < 3; k++) h[v]! += (even[3 * v + k]! - mesh.positions[3 * v + k]!) * skin.normal[3 * v + k]!;
      const round = plainSmooth(skin, h, 1, 4);
      expect(deep).toEqual(h.map((v, i) => v - round[i]!));
    }
  });

  it('shadows: as long, as deep in the fold and as soft at the edge', () => {
    const r = drawn(17), mesh = mixed(own(ring(14, 5, 70, 36)), r, 0.1), n = mesh.source.length, near = neighboursOf(mesh.indices, mesh.positions.length / 3), paint = new Uint8Array(n), rgb = Uint8Array.from({ length: 3 * n }, () => 120 + Math.floor(r() * 100)), deep = Float32Array.from({ length: mesh.positions.length / 3 }, () => r() * 0.05), streaks: Streak[] = [], taken = new Uint8Array(n);
    for (const many of [1, 5, 40, 400, 1500]) {
      const list = [taken.findIndex((v, t) => !v && t >= streaks.length * 300)];
      taken[list[0]!] = 1;
      for (const t of list) for (let k = 0; k < 3 && list.length < many; k++) { const o = near[3 * t + k]!; if (o >= 0 && !taken[o] && r() < 0.8) { taken[o] = 1; list.push(o); } }
      for (const t of list) paint[t] = 1;
      streaks.push({ triangles: list, to: 0, mm2: list.reduce((s, t) => s + triangleArea(mesh.positions, mesh.indices, t), 0), wide: 1, ring: 1, fold: 1 });
    }
    const z = { deepMm: 0.02, edgeMm: 0.8 };
    expect(shapesOf(mesh, streaks, paint, near, rgb, deep, z)).toEqual(streaks.map((s) => plainShape(mesh, s, paint, near, rgb, deep, z)));
  });

  it('the nearest triangle is as near as when each is measured, and none is found beyond the limit', () => {
    const r = drawn(29);
    for (const count of [1, 9, 300]) {
      const p = Float32Array.from({ length: 9 * count }, () => r() * 20), tree = new TriTree(p, Uint32Array.from({ length: 3 * count }, (_, i) => i));
      for (let q = 0; q < 150; q++) {
        const at = [r() * 24, r() * 24, r() * 24] as const, all = Array.from({ length: count }, (_, t) => Math.sqrt(toTriangle(p, 9 * t, 9 * t + 3, 9 * t + 6, ...at))), least = Math.min(...all);
        expect(tree.nearest(...at)).toBe(least);
        expect(all[tree.nearestTriangle(...at)]).toBe(least);
        expect(tree.nearestTriangle(...at, least / 2)).toBe(-1);
      }
    }
  });

  it('a check that is handed a tree says the same, and tells what passes through each other', () => {
    for (const m of [ring(), box(10, 10, 10), join(ring(), ring(20, 5, 96, 48, 20)), join(box(10, 10, 10), box(4, 4, 4, 3, 3, 3), box(5, 5, 5, 40)), join(sphere(5), sphere(5, 64, [7, 0, 0]), sphere(2, 32, [30, 0, 0]))]) {
      const mesh = own(m), joined: Parameters<typeof checkMesh>[3] = { mesh, tree: new TriTree(mesh.positions, mesh.indices) };
      expect(checkMesh(engine, mesh, undefined, joined)).toEqual(checkMesh(engine, mesh));
      expect(joined!.cross!.length).toBe(crossings(mesh.positions, mesh.indices).filter((c) => c.depthMm > 1e-4).length);
    }
  });

  it('one shell after the other comes out as when each is picked by itself, either way round', () => {
    const mesh = own(join(sphere(5, 16), box(3, 3, 3, 20), ring(6, 2, 20, 10, 50))), e = edges(mesh.indices), part = eachShell(mesh, e);
    expect(e.shells).toBe(3);
    for (const s of [2, 0, 1, 0]) for (const flip of [false, true]) expect(part(s, flip)).toEqual(pick(mesh, e.shell, [s], flip));
  });
});

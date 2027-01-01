/** What makes a cut faster must not change it: the same numbers as the plain way, and a choice without a way says so at once the second time. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, cutPull, loadEngine, MeshError, PullTries, type Engine, type TriMesh, type Vec3 } from '../src';
import { Pairs } from '../src/pairs';
import * as pull from '../src/pull';
import { edges } from '../src/topology';

vi.mock('../src/pull', async (original) => { const real = await original<typeof pull>(); return { ...real, planPulls: vi.fn(real.planPulls) }; });
const sizes = { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

describe('how far each point of a grid is from the nearest 0', () => {
  /** Each point asks all the points before it, forth and back. */
  const plain = ([X, Y, Z]: Vec3, far: Float32Array): void => {
    for (const q of [1, -1]) for (let n = 0; n < far.length; n++) {
      const i = q > 0 ? n : far.length - 1 - n, h = i % X, j = Math.floor(i / X) % Y, k = Math.floor(i / (X * Y));
      if (!far[i]) continue;
      for (const c of [-1, 0]) for (const b of [-1, 0, 1]) for (const a of [-1, 0, 1]) {
        if (!(c < 0 || b < 0 || (b === 0 && a < 0))) continue;
        const [x, y, z] = [h + a * q, j + b * q, k + c * q];
        if (x < 0 || x >= X || y < 0 || y >= Y || z < 0 || z >= Z) continue;
        far[i] = Math.min(far[i]!, far[(z * Y + y) * X + x]! + Math.hypot(a, b, c));
      }
    }
  };
  it.each([[[1, 1, 1]], [[6, 1, 1]], [[1, 7, 3]], [[2, 2, 2]], [[31, 23, 1]], [[17, 14, 12]]] as [Vec3][])('is the same to the last digit on %j', (n) => {
    for (const share of [0, 0.01, 0.4]) {
      let seed = 7;
      const start = Float32Array.from({ length: n[0] * n[1] * n[2] }, () => ((seed = (seed * 48271) % 2147483647) / 2147483647 < share ? 0 : 1e6)), was = start.slice(), now = start.slice();
      plain(n, was);
      pull.farFrom(n, now);
      expect(now).toEqual(was);
    }
  });
});

describe('the sheet between the two', () => {
  /** Every place in every round. */
  const plain = ([X, Y]: Vec3, sheet: Float32Array, least: Float32Array, most: Float32Array, bulges: ArrayLike<number>, swell: number): void => {
    const many = X * Y;
    for (let round = 0, change = 1; round < 3000 && change > 1e-3; round++) {
      change = 0;
      for (let c = 0; c < many; c++) {
        const h = c % X, l = h ? c - 1 : c + 1, r = h < X - 1 ? c + 1 : c - 1, d = c >= X ? c - X : c + X, u = c < many - X ? c + X : c - X;
        const to = Math.min(most[c]!, Math.max(least[c]!, sheet[c]! + 1.9 * ((sheet[l]! + sheet[r]! + sheet[d]! + sheet[u]!) / 4 + (bulges[c] ? swell : 0) - sheet[c]!)));
        change = Math.max(change, Math.abs(to - sheet[c]!));
        sheet[c] = to;
      }
    }
  };
  it.each([[[2, 2, 9]], [[23, 31, 9]], [[40, 17, 9]]] as [Vec3][])('settles the same to the last digit on %j', (n) => {
    let seed = 5;
    const next = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (const [held, swell] of [[0.1, 0], [0.5, 0.02], [0.9, 0.3]] as const) {
      // Some lie fast, some have room, a few bounds are the wrong way round, as at a thin wall.
      const least = Float32Array.from({ length: n[0] * n[1] }, () => next() * 9), most = least.map((v) => (next() < held ? v - (next() < 0.1 ? next() : 0) : v + next() * 1e6 ** next())), bulges = least.map(() => Number(next() < 0.7));
      const was = least.map((v, i) => Math.min(most[i]!, Math.max(v, 4.5))), now = was.slice();
      plain(n, was, least, most, bulges, swell);
      pull.relax(n, now, least, most, bulges, swell);
      expect(now).toEqual(was);
    }
  });
});

describe('a choice that has no way', () => {
  const boxes = (list: readonly (readonly [Vec3, Vec3])[]): TriMesh => { const { Manifold: M } = engine, q = M.union(list.map(([a, b]) => M.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]]).translate(a))).refineToLength(1.5).getMesh(); return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }); };
  const pick = (m: TriMesh, yes: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes([0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as Vec3)));
  const says = (run: () => unknown): string => { try { run(); } catch (e) { return (e as MeshError).code ?? String((e as Error).stack); } return 'cut'; }, planned = (): number => vi.mocked(pull.planPulls).mock.calls.length;
  it('is told so again without working the ways out once more, and only where all is the same', () => {
    // A slab between two others: taken out, the upper one hangs on nothing.
    const m = boxes([[[-15, -10, 0], [15, 10, 10]], [[-12, -8, 10], [12, 8, 16]], [[-15, -10, 16], [15, 10, 26]]]), middle = pick(m, ([x, y, z]) => z > 10.01 && z < 15.99 && Math.abs(x) < 12.5 && Math.abs(y) < 8.5), before = planned();
    const first = says(() => cutPull(engine, m, middle, sizes));
    expect(['falls-apart', 'held']).toContain(first);
    expect(planned()).toBe(before + 1);
    expect(says(() => cutPull(engine, { ...m, positions: m.positions.slice() }, middle.slice(), sizes))).toBe(first);
    expect(says(() => cutPull(engine, m, middle, sizes, undefined, false, new Set()))).toBe(first);
    expect(planned()).toBe(before + 1);
    // One corner a little elsewhere, one triangle more, another size: asked anew.
    const moved = m.positions.slice();
    moved[0]! += 0.01;
    says(() => cutPull(engine, { ...m, positions: moved }, middle, sizes));
    says(() => cutPull(engine, m, middle.map((v, t) => (t === middle.indexOf(0) ? 1 : v)), sizes));
    says(() => cutPull(engine, m, middle, { ...sizes, looseSkin: sizes.looseSkin * 1.01 }));
    expect(planned()).toBe(before + 4);
  });
  it('is asked with the same ways when only a large loose piece may become a part of its own', () => {
    const m = boxes([[[-15, -10, 0], [15, 10, 10]], [[-12, -8, 10], [12, 8, 16]], [[-15, -10, 16], [15, 10, 26]]]), slab = pick(m, ([x, y, z]) => z > 10.01 && z < 15.99 && Math.abs(x) < 12.5 && Math.abs(y) < 8.5), asked = { ...sizes, looseSkin: sizes.looseSkin * 1.02 };
    const alone = says(() => cutPull(engine, m, slab, { ...asked, looseSkin: sizes.looseSkin * 1.03, own: true }, undefined, true, new Set())), before = planned();
    says(() => cutPull(engine, m, slab, asked));
    expect(says(() => cutPull(engine, m, slab, { ...asked, own: true }, undefined, true, new Set()))).toBe(alone);
    expect(planned()).toBe(before + 1);
  });
});

describe('a thin leaf of the rest that hangs on the part alone', () => {
  it('is no reason to refuse the cut when it is small; when it is large, the refusal asked for again is there at once', () => {
    const cut = (thick: number, wide: number, high: number, failed = new Set<number>()): { says: string; stages: Set<string> } => {
      const { Manifold: M } = engine, q = M.union([M.cube([40, 40, 10]).translate([-20, -20, -10]), M.cube([20, 20, 10]).translate([-10, -10, 0]), M.cube([wide, thick, high + 1]).translate([-wide / 2, 0, 9])]).refineToLength(1), { numProp: n, vertProperties: v, triVerts } = q.getMesh();
      q.delete();
      const m: TriMesh = { positions: Float32Array.from({ length: (v.length / n) * 3 }, (_, i) => v[Math.floor(i / 3) * n + (i % 3)]!), indices: Uint32Array.from(triVerts) }, stages = new Set<string>();
      const z = (t: number): number => [0, 1, 2].reduce((sum, c) => sum + m.positions[3 * m.indices[3 * t + c]! + 2]!, 0) / 3, chosen = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(z(t) > 0.01 && z(t) < 10.001));
      try { return { says: `${cutPull(engine, m, chosen, sizes, (stage) => void stages.add(stage), false, failed).parts.length} parts`, stages }; } catch (e) { return { says: (e as Error).message, stages }; }
    };
    const failed = new Set<number>(), failedAgain = new Set<number>(), large = cut(0.1, 14, 10, failed), again = cut(0.1, 14, 10, failedAgain), small = cut(0.12, 4, 3);
    expect(large.says).toContain('would not have been what you chose');
    expect(large.stages.has('shaping')).toBe(true);
    // With the ways that failed, as if they had been tried once more.
    expect(again).toEqual({ says: large.says, stages: new Set() });
    expect(failed.size).toBeGreaterThan(0);
    expect(failedAgain).toEqual(failed);
    expect(small.says).toBe('2 parts');
    expect(small.stages.has('checking')).toBe(true);
  }, 120_000);
});

it('a number for each pair is what a Map keeps, also when it grows and when numbers are taken away', () => {
  let seed = 7;
  const next = (n: number): number => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n), pairs = new Pairs(), map = new Map<string, number>();
  for (let i = 0; i < 40_000; i++) {
    const [a, b] = [next(150), next(3) ? next(150) : 2_000_000_000 + next(9)];
    expect(pairs.get(a, b)).toBe(map.get(`${a},${b}`) ?? -1);
    if (next(4)) { pairs.set(a, b, i); map.set(`${a},${b}`, i); } else { pairs.set(a, b, -1); map.delete(`${a},${b}`); }
  }
});

describe('the edges of a mesh', () => {
  /** By name of the edge: which way each triangle goes along it, the first one leading. */
  const plain = (x: Uint32Array): Omit<ReturnType<typeof edges>, 'shell'> & { shell: number[] } => {
    const at = new Map<string, number[]>(), end = (h: number): number => x[h % 3 === 2 ? h - 2 : h + 1]!, of = Array.from({ length: x.length / 3 }, (_, t) => t), root = (t: number): number => (of[t] === t ? t : root(of[t]!));
    x.forEach((a, h) => { const key = [a, end(h)].sort((q, r) => q - r).join(), list = at.get(key); if (list) list.push(h); else at.set(key, [h]); });
    const lists = [...at.values()], same = (g: number, h: number): boolean => x[g] === x[h], names = new Map<number, number>();
    for (const [g, ...more] of lists) for (const h of more) { const [q, r] = [Math.floor(g! / 3), Math.floor(h / 3)].map(root); of[r!] = q!; }
    const shell = of.map((_, t) => { const r = root(t); if (!names.has(r)) names.set(r, names.size); return names.get(r)!; });
    return { open: lists.filter((l) => l.length === 1).map((l) => l[0]!), nonManifold: lists.filter((l) => l.length > 2).map((l) => l[0]!), flipped: lists.filter((l) => l.length === 2 && same(l[0]!, l[1]!)).map((l) => l[0]!), shell, shells: names.size };
  };
  it('are the same as looked up one by one, with every kind of fault', () => {
    let seed = 11;
    const next = (n: number): number => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n);
    for (let round = 0; round < 400; round++) {
      const points = 1 + next(12), x = Uint32Array.from({ length: 3 * next(25) }, () => next(points)), { shell, ...rest } = edges(x), { shell: was, ...plainly } = plain(x);
      expect(rest).toEqual(plainly);
      expect([...shell]).toEqual(was);
    }
  });
});

describe('one search for the best way', () => {
  /** A ball with two short arms, both chosen; no way is straight for both, so each leaves something on the wrong side. */
  const body = (): { mesh: TriMesh; on: Uint8Array } => {
    const { Manifold: M } = engine, arm = (s: number) => M.hull([M.sphere(3, 24).translate([s * 8, 0, 2]), M.sphere(3, 24).translate([s * 17, -1, 6])]), q = M.union([M.sphere(11, 48), arm(1), arm(-1)]).refineToLength(1.2).getMesh();
    const mesh = { positions: Float32Array.from(q.vertProperties), indices: q.triVerts }, n = mesh.indices.length / 3;
    return { mesh, on: Uint8Array.from({ length: n }, (_, t) => { const m = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + mesh.positions[3 * mesh.indices[3 * t + c]! + k]! / 3, 0)); return Number(Math.hypot(...m) > 11.02); }) };
  };
  it('goes past the ways it knows without cutting them again, and every cut is the same to the last digit', () => {
    const { mesh, on } = body(), ask = { ...sizes, lumpMm2: 1e-9 }, tries = new PullTries();
    const row = (known?: PullTries) => {
      const not: number[] = [], stages: string[] = [], cuts = [0, 1, 2].map(() => { const cut = cutPull(engine, mesh, on, { ...ask, notWays: [...not] }, (stage) => stages.push(stage), false, undefined, () => true, false, known); not.push(cut.at); return cut; });
      return { not, cuts, many: stages.filter((s) => s === 'cutting').length };
    };
    const plain = row(), now = row(tries);
    expect(tries.lumps.size).toBeGreaterThan(0);
    tries.free();
    expect(now.not).toEqual(plain.not);
    expect(now.cuts).toEqual(plain.cuts);
    expect(now.many).toBeLessThan(plain.many - 2);
  }, 120_000);
  it('knows nothing of another choice', () => {
    const { mesh, on } = body(), other = Uint8Array.from(on, (yes, t) => Number(yes && mesh.positions[3 * mesh.indices[3 * t]!]! > 0)), tries = new PullTries(), cut = (known?: PullTries) => cutPull(engine, mesh, other, sizes, undefined, false, undefined, undefined, false, known);
    cutPull(engine, mesh, on, sizes, undefined, false, undefined, undefined, false, tries);
    expect(cut(tries)).toEqual(cut());
    tries.free();
  }, 120_000);
});

/** Regressions from the independent review of the first slice: touching, flush and level geometry, and what the gates must catch. */
import { beforeAll, describe, expect, it } from 'vitest';
import { checkCut, checkMesh, cutAtPlane, findPlaces, loadEngine, type CutPart, type Engine, type Plane, type TriMesh } from '../src/index';
import { box, cells, invert, join, sphere, table, turn } from './shapes';

let engine: Engine;
beforeAll(async () => {
  engine = await loadEngine();
});
const level = (z: number): Plane => ({ normal: [0, 0, 1], point: [0, 0, z] });
const volumes = (parts: CutPart[]): number[] => parts.map((p) => Math.round(p.volumeMm3));
const kinds = (m: TriMesh): string[] => checkMesh(engine, m).issues.map((i) => i.kind);

type Cell = [number, number, number];
const grid = (n: number): Cell[] => Array.from({ length: n ** 3 }, (_, i) => [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)]);

describe('bodies that touch', () => {
  it('an inlay that exactly fills its hole stays a body of its own', () => {
    const plate = grid(3).filter((c) => c[2] === 0 && !(c[0] === 1 && c[1] === 1));
    const m = join(cells(plate), cells([[1, 1, 0]]));
    const r = cutAtPlane(engine, m, level(4));
    expect(volumes(r.parts)).toEqual([4800, 3200, 600, 400]);
    expect(r.places).toHaveLength(2);
  });
  it('resting on each other is fine, at any angle', () => {
    const m = join(box(20, 20, 20), box(8, 8, 8, 6, 7, 20));
    for (let i = 0; i < 60; i++) expect(kinds(turn(m, i * 0.37, i * 0.61))).toEqual([]);
  });
  it('a body filling a hollow is fine', () => {
    expect(kinds(join(box(20, 20, 20), invert(box(8, 8, 8, 6, 6, 6)), box(8, 8, 8, 6, 6, 6)))).toEqual([]);
  });
});

describe('bodies that share space are refused, also with flush faces', () => {
  const cases: [string, TriMesh][] = [
    ['half over', join(box(10, 10, 10), box(10, 10, 10, 0, 0, 5))],
    ['thin overlap', join(box(20, 20, 10), box(20, 20, 10, 0, 0, 9))],
    ['identical', join(box(10, 10, 10), box(10, 10, 10))],
    ['hollow breaking through the skin', join(box(10, 10, 10), invert(box(4, 4, 12, 3, 3, 3)))],
  ];
  for (const [name, m] of cases) {
    it(name, () => {
      const h = checkMesh(engine, m);
      expect(h.ready).toBe(false);
      expect(h.issues.map((i) => i.kind)).toContain('overlapping-shells');
    });
  }
  it('beside a shell that crosses itself thousands of times', () => {
    let seed = 3;
    const noise = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5;
    const rough = sphere(20, 40);
    for (let i = 0; i < rough.positions.length; i++) rough.positions[i]! += 3.5 * noise();
    const h = checkMesh(engine, join(rough, sphere(5, 32, [60, 0, 0]), sphere(5, 32, [63, 0, 0])));
    expect(h.issues.find((i) => i.kind === 'self-intersecting')!.count).toBeGreaterThan(9000);
    expect(h.issues.map((i) => i.kind)).toContain('overlapping-shells');
  });
});

describe('a plane level with a flat face', () => {
  it('cuts the legs off a table, whatever the rounding of its height', () => {
    for (const z of [30, 30.1, 30.3, 12.7, 25.4]) {
      const m = table();
      for (let i = 2; i < m.positions.length; i += 3) if (m.positions[i] === 30) m.positions[i] = z;
      const r = cutAtPlane(engine, m, level(z));
      expect(r.parts, `at ${z}`).toHaveLength(3);
      expect(r.places.map((p) => Math.round(p.areaMm2))).toEqual([100, 100]);
      expect(Math.abs(r.planeMovedMm)).toBeLessThan(0.01);
      expect(r.planeMovedMm).not.toBe(0);
    }
  });
  it('leaves no closed hollow under a roof without thickness', () => {
    const r = cutAtPlane(engine, join(box(30, 30, 30), invert(box(10, 10, 10, 10, 10, 10))), level(20.0000001));
    expect(r.places).toHaveLength(1);
    expect(Math.round(r.places[0]!.areaMm2)).toBe(800);
    for (const p of r.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
  });
  it('does not move any other plane', () => {
    expect(cutAtPlane(engine, sphere(10), level(1.234)).planeMovedMm).toBe(0);
  });
});

describe('gates', () => {
  type Part = TriMesh & { source: Int32Array };
  const plane = (offset: number) => ({ normal: [0, 0, 1], offset });
  const whole = (m: TriMesh): Part => ({ ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) });
  it('the uncut model is not a result', () => {
    const m = sphere(10);
    expect(checkCut(m, [whole(m)], plane(1), true).failed).toEqual(['cut-face', 'side']);
  });
  it('a hollow in the wrong part', () => {
    const solid = box(30, 30, 30), hollow = invert(box(5, 5, 5, 10, 10, 22)), m = join(solid, hollow);
    const parts = cutAtPlane(engine, solid, level(15)).parts.map((p) => p.mesh as Part).sort((a, b) => Math.max(...a.positions) - Math.max(...b.positions));
    const low = parts.find((p) => !p.positions.some((v, i) => i % 3 === 2 && v > 16))!, high = parts.find((p) => p !== low)!;
    const add = (p: Part): Part => ({ ...join(p, hollow), source: Int32Array.from([...p.source, ...hollow.indices.slice(0, 12).map((_, t) => t + 12)]) });
    expect(checkCut(m, [low, add(high)], plane(15), true).failed).toEqual([]);
    expect(checkCut(m, [add(low), high], plane(15), true).failed).toContain('hollow');
  });
  it('a small body that went missing', () => {
    const large = sphere(50, 48), m = join(large, box(0.2, 0.2, 0.2, 80));
    const parts = cutAtPlane(engine, m, level(1)).parts;
    expect(parts).toHaveLength(3);
    expect(checkCut(m, parts.slice(0, 2).map((p) => p.mesh as Part), plane(1), true).failed).toContain('skin');
  });
});

it('flat debris is named before it blocks a cut', () => {
  const m = join(box(10, 10, 10), { positions: new Float32Array([100, 0, 0, 101, 0, 0, 100, 1, 0]), indices: new Uint32Array([0, 1, 2, 0, 2, 1]) });
  expect(checkMesh(engine, m)).toMatchObject({ ready: false });
  expect(kinds(m)).toContain('flat');
});

it('small models far from the origin can be cut', () => {
  for (const [r, x] of [[0.5, 500], [1, 1000], [2, 3000]] as const) {
    expect(cutAtPlane(engine, sphere(r, 32, [x, 0, 0]), { normal: [0.3, 0.2, 1], point: [x, 0.05, 0.05] }).parts).toHaveLength(2);
  }
});

describe('random models of cells against counted answers', () => {
  // Parts and places by flood fill over the cells, without any geometry.
  const groups = (list: Cell[], near: (a: Cell, b: Cell) => boolean): Cell[][] => {
    const left = [...list], out: Cell[][] = [];
    while (left.length) {
      const g = [left.pop()!];
      for (let i = 0; i < g.length; i++) for (let j = left.length - 1; j >= 0; j--) if (near(g[i]!, left[j]!)) g.push(...left.splice(j, 1));
      out.push(g);
    }
    return out;
  };
  const beside = (a: Cell, b: Cell): boolean => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) === 1;
  let seed = 11;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const sorted = (v: number[]): number[] => v.map((x) => Math.round(x)).sort((a, b) => b - a);

  it('between the layers and level with them', () => {
    let levelCuts = 0, sound = 0;
    for (let n = 0; n < 400; n++) {
      const all = grid(3).filter(() => random() < 0.55);
      if (!all.length) continue;
      // Bodies that meet only at edges are kept apart, each as its own shell set.
      const m = join(...groups(all, beside).map(cells));
      if (!checkMesh(engine, m).ready) continue; // a single body touching itself along an edge
      sound++;
      const isLevel = n % 2 === 0, z = isLevel ? (n % 4 ? 10 : 20) : 10 * (n % 3) + 4;
      const layer = (k: number): Cell[] => all.filter((c) => c[2] === k);
      let cut: Cell[];
      if (isLevel) {
        const k = z / 10, up = layer(k), down = layer(k - 1);
        cut = up.length < down.length ? up : down; // the side with less material; equal sides may go either way
        if (up.length === down.length || !cut.length) continue;
        levelCuts++;
        // The nudge leaves 0.005 mm of the cut layer on the other side: cells above and below separate at that layer's faces.
        const r = cutAtPlane(engine, m, level(z));
        expect(sorted(r.places.map((p) => p.areaMm2))).toEqual(sorted(groups(cut, beside).map((g) => g.length * 100)));
        expect(Math.abs(r.parts.reduce((s, p) => s + p.volumeMm3, 0) - all.length * 1000)).toBeLessThan(0.01);
        continue;
      }
      const k = Math.floor(z / 10);
      cut = layer(k);
      const call = () => cutAtPlane(engine, m, level(z));
      if (!cut.length) {
        expect(call).toThrow('does not pass');
        continue;
      }
      const size = (c: Cell, above: boolean): number => (c[2] === k ? (above ? 600 : 400) : 1000);
      const parts = [true, false].flatMap((above) => groups(all.filter((c) => (above ? c[2] >= k : c[2] <= k)), beside).map((g) => g.reduce((s, c) => s + size(c, above), 0)));
      const r = call();
      expect(sorted(r.parts.map((p) => p.volumeMm3))).toEqual(sorted(parts));
      expect(sorted(r.places.map((p) => p.areaMm2))).toEqual(sorted(groups(cut, beside).map((g) => g.length * 100)));
    }
    expect(sound).toBeGreaterThan(60);
    expect(levelCuts).toBeGreaterThan(20);
  });

  it('slanted cuts are not refused for rounding', () => {
    const refused: string[] = [];
    let tried = 0;
    for (let n = 0; n < 600; n++) {
      const all = groups(grid(3).filter(() => random() < 0.5), beside);
      if (!all.length) continue;
      const m = turn(join(...all.map(cells)), 6 * random(), 6 * random());
      if (!checkMesh(engine, m).ready) continue;
      const v = 3 * Math.floor((random() * m.positions.length) / 3);
      const plane: Plane = { normal: [random() - 0.5, random() - 0.5, random() - 0.5], point: [m.positions[v]! + random(), m.positions[v + 1]! + random(), m.positions[v + 2]! + random()] };
      tried++;
      try {
        cutAtPlane(engine, m, plane);
      } catch (e) {
        if (!/does not pass/.test((e as Error).message)) refused.push(`${n}: ${(e as Error).message}`);
      }
    }
    expect(tried).toBeGreaterThan(200);
    expect(refused).toEqual([]);
  });

  it('findPlaces and cutAtPlane name the same places', () => {
    const m = table();
    expect(findPlaces(engine, m, level(30.3))).toEqual(cutAtPlane(engine, m, level(30.3)).places);
  });
});

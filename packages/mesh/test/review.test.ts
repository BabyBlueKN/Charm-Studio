/** Regressions from the independent review of the first slice: touching, flush and level geometry, and what the gates must catch. */
import { beforeAll, describe, expect, it } from 'vitest';
import { checkCut, checkMesh, cutAtPlane, findPlaces, loadEngine, type CutPart, type Engine, type Plane, type TriMesh } from '../src/index';
import { box, cells, invert, join, ring, sphere, table, turn } from './shapes';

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
  it('a small overlap in a large model, crossing the skin or wholly inside', () => {
    const large = [box(200, 200, 200), box(200, 200, 200, 210), box(200, 200, 200, 0, 200)];
    expect(kinds(join(...large))).toEqual([]);
    expect(kinds(join(...large, box(10, 10, 10, 199.5, 50, 50)))).toContain('overlapping-shells');
    expect(kinds(join(...large, box(0.3, 0.3, 0.3, 50, 50, 50)))).toContain('overlapping-shells');
  });
  it('a peg pressed into a block that rests on its neighbour', () => {
    for (const [size, peg] of [[50, 0.2], [100, 0.5], [200, 1], [400, 2]] as const) {
      const low = join(box(size, size, 20)), up = box(size, size, 20, 0, 0, 20);
      const half = size / 2, solid = engine.Manifold.union([engine.Manifold.cube([size, size, 20]), engine.Manifold.cube([peg, peg, 10 + peg]).translate([half, half, 10])]), g = solid.getMesh();
      const pegged: TriMesh = { positions: Float32Array.from(g.vertProperties), indices: g.triVerts.slice() };
      for (let i = 0; i < 25; i++) {
        expect(kinds(turn(join(low, up), i * 0.37, i * 0.61)), `${size} plain ${i}`).toEqual([]);
        expect(kinds(turn(join(pegged, up), i * 0.37, i * 0.61)), `${size} pegged ${i}`).toContain('overlapping-shells');
      }
    }
  });
  it('faults that cancel out in the total volume', () => {
    const hollow = invert(box(8, 8, 8, 6, 6, 6)), filler = box(8, 8, 8, 6, 6, 6);
    expect(kinds(join(box(20, 20, 20), hollow, hollow, filler, filler))).toContain('overlapping-shells');
  });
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
      expect(Math.abs(r.planeMovedMm)).toBeLessThan(0.07);
      expect(r.planeMovedMm).not.toBe(0);
    }
  });
  it('leaves no closed hollow under a roof without thickness', () => {
    const r = cutAtPlane(engine, join(box(30, 30, 30), invert(box(10, 10, 10, 10, 10, 10))), level(20.0000001));
    expect(r.places).toHaveLength(1);
    expect(Math.round(r.places[0]!.areaMm2)).toBe(800);
    for (const p of r.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
  });
  it('decides for each body', () => {
    const stacked = join(box(10, 10, 30), box(20, 20, 30, 0, 0, 30));
    expect(() => cutAtPlane(engine, stacked, level(30))).toThrow('does not pass');
    const r = cutAtPlane(engine, join(table(), box(100, 100, 30, 100), box(5, 5, 5, 100, 200, 28)), level(30));
    expect(volumes(r.parts)).toEqual([300000, 4004, 2998, 2998, 75, 50]);
  });
  it('refuses when one body has a top and an underside there', () => {
    // Legs under a slab, joined to a wide base whose top is level with the slab's underside.
    const m = cells([[0, 0, 0], [0, 0, 1], [1, 0, 1], [2, 0, 1], [2, 0, 0], [3, 0, 0], [4, 0, 0]]);
    expect(checkMesh(engine, m).ready).toBe(true);
    expect(() => cutAtPlane(engine, m, level(10))).toThrow('Right at this height');
  });
  it('never leaves crumbs at the height of a tip or a ridge', () => {
    const tip = (z: number): TriMesh => ({ positions: new Float32Array([20, 0, 0, 30, 0, 0, 25, 9, 0, 25, 4, z]), indices: new Uint32Array([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]) });
    const roof = (z: number): TriMesh => ({ positions: new Float32Array([20, 0, 0, 30, 0, 0, 30, 9, 0, 20, 9, 0, 20, 4, z, 30, 4, z]), indices: new Uint32Array([0, 2, 1, 0, 3, 2, 0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 1, 2, 5, 3, 0, 4]) });
    for (let i = 2; i < 480; i++) {
      for (const m of [tip(i / 10), roof(i / 10)]) {
        const r = cutAtPlane(engine, join(box(10, 10, 50), m), level(i / 10));
        expect([r.parts.length, r.places.length], `at ${i / 10}`).toEqual([3, 1]);
      }
    }
  });
  /** An outline in x and z, 10 mm deep. */
  const slab = (outline: [number, number][]): TriMesh => {
    const solid = new engine.CrossSection([outline]).extrude(10), g = solid.getMesh();
    const positions = Float32Array.from(g.vertProperties), indices = g.triVerts.slice();
    solid.delete();
    for (let i = 0; i < positions.length; i += 3) [positions[i + 1], positions[i + 2]] = [-positions[i + 2]!, positions[i + 1]!];
    return { positions, indices };
  };
  const round = (m: TriMesh, digits: number): TriMesh => ({ positions: m.positions.map((v) => Number(v.toFixed(digits))), indices: m.indices });
  it('opens arches at their top and notches at their bottom', () => {
    const arch = slab([[0, 0], [10, 0], [20, 30], [30, 0], [40, 0], [40, 50], [0, 50]]);
    const arc = Array.from({ length: 25 }, (_, i): [number, number] => [20 - 12 * Math.cos((Math.PI * i) / 24), 15 + 12 * Math.sin((Math.PI * i) / 24)]);
    const roundArch = slab([[0, 0], [8, 0], ...arc, [32, 0], [40, 0], [40, 50], [0, 50]]);
    const notch = slab([[0, 0], [40, 0], [40, 50], [30, 50], [20, 20], [10, 50], [0, 50]]);
    for (const [m, z] of [[arch, 30], [roundArch, 27], [notch, 20]] as const) {
      for (const d of [0, 1e-6, -1e-6, 0.002, -0.002]) {
        expect(cutAtPlane(engine, m, level(z + d)).parts, `at ${z + d}`).toHaveLength(3);
        expect(cutAtPlane(engine, turn(m, 0.4, 0.7), tilt(z + d)).parts, `turned, at ${z + d}`).toHaveLength(3);
      }
    }
  });
  it('cuts a plain step cleanly, whatever the rounding of its height', () => {
    // An L lying on its back: the tread is a flat face, yet nothing begins or ends there.
    for (const z of [10, 10.1, 10.3, 12.7, 20.2]) {
      for (const d of [0, 1e-6, -1e-6, 0.004, -0.004]) {
        const step = slab([[0, 0], [20, 0], [20, z], [10, z], [10, 40], [0, 40]]), under = slab([[0, 0], [10, 0], [10, z], [20, z], [20, 40], [0, 40]]);
        for (const m of [step, under]) {
          const r = cutAtPlane(engine, m, level(z + d));
          expect([r.parts.length, r.places.map((p) => Math.round(p.areaMm2))], `at ${z + d}`).toEqual([2, [100]]);
        }
      }
    }
  });
  it('never jumps over a second flat face close to the first', () => {
    // A top at 10 and an underside just above it, then the same upside down. Right is 200 mm2, or a refusal.
    let cut = 0;
    for (let gap = 0.001; gap < 0.08; gap += 0.0017) {
      const m = slab([[-20, 0], [20, 0], [20, 10 + gap], [40, 10 + gap], [40, 40], [0, 40], [0, 10], [-20, 10]]);
      const over: TriMesh = { positions: m.positions.map((v, i) => (i % 3 ? -v : v)), indices: m.indices };
      for (const [model, z] of [[m, 10], [m, 10 + gap], [over, -10], [over, -10 - gap]] as const) {
        try {
          expect(cutAtPlane(engine, model, level(z)).places.map((p) => Math.round(p.areaMm2)), `${gap} at ${z}`).toEqual([200]);
          cut++;
        } catch (e) {
          if ((e as { code?: string }).code !== 'level') throw e;
        }
      }
    }
    expect(cut).toBeGreaterThan(80);
  });
  it('cuts a step that is not quite level', () => {
    const r = cutAtPlane(engine, slab([[0, 0], [20, 0], [20, 10.1], [10, 10.104], [10, 40], [0, 40]]), level(10.102));
    expect([r.parts.length, r.places.map((p) => Math.round(p.areaMm2))]).toEqual([2, [100]]);
  });
  it('is not misled when one thing ends where another begins', () => {
    // The legs meet at 30 and a point hanging beside them ends at 30: as many pieces above that height as below, but not the same ones.
    const both = (tip: number) => slab([[0, 0], [10, 0], [20, 30], [30, 0], [40, 0], [40, 40], [50, 40], [60, tip], [70, 40], [80, 40], [80, 60], [0, 60]]);
    for (const tip of [30, 30.001, 29.999]) {
      const r = cutAtPlane(engine, both(tip), level(30));
      expect([r.parts.length, r.places.length], `${tip}`).toEqual([3, 2]);
      expect(Math.min(...r.parts.map((p) => p.volumeMm3))).toBeGreaterThan(1000);
    }
  });
  const tilt = (z: number): Plane => ({ normal: [0, -Math.sin(0.7), Math.cos(0.7)], point: [0, -z * Math.sin(0.7), z * Math.cos(0.7)] });
  it('opens an arch that curves both ways, at any size', () => {
    for (let i = 0; i < 60; i++) {
      const n = 48, m = 24, whole = round(ring(20 + i / 10, 5, n, m), 1);
      const upper = cutAtPlane(engine, whole, level(0.33)).parts.find((p) => p.cutAt[0]!.side === 'above')!.mesh;
      // The legs meet at the lowest corner of the topmost cross-section.
      const top = Math.min(...Array.from({ length: m }, (_, k) => whole.positions[3 * (12 * m + k) + 2]!));
      for (const d of [0, 1e-6, -0.1]) expect(cutAtPlane(engine, upper, level(top + d)).parts.length, `${i} ${d}`).toBe(3);
    }
  });
  it('cuts table legs off in files with few decimals', () => {
    for (let i = 0; i < 150; i++) {
      const m = round(turn(table(), 0.4 + i, 0.7), 2 + (i % 3));
      expect(cutAtPlane(engine, m, tilt(30)).parts, `${i}`).toHaveLength(3);
    }
  });
  it('gives what hangs together just above and just below, at every height where something happens', () => {
    // Heights are those of the blob's own corners.
    let events = 0, refused = 0;
    for (let n = 0; n < 12; n++) {
      const m = sphere(20, 14);
      m.positions.forEach((v, i) => (m.positions[i] = Math.round(v * (1 + 0.35 * Math.sin(3 * Math.floor(i / 3) + n)) * 10) / 10)); // pushed in and out, so it never crosses itself
      if (!checkMesh(engine, m).ready) continue;
      const total = (z: number, side: 'above' | 'below'): number => cutAtPlane(engine, m, level(z)).parts.filter((p) => p.cutAt[0]!.side === side).length;
      for (let v = 5; v < m.positions.length; v += 3 * 11) {
        const z = m.positions[v]!;
        try {
          const r = cutAtPlane(engine, m, level(z));
          const want = [total(z + 0.02, 'above'), total(z - 0.02, 'below')];
          expect([r.parts.filter((p) => p.cutAt[0]!.side === 'above').length, r.parts.filter((p) => p.cutAt[0]!.side === 'below').length]).toEqual(want);
          if (r.planeMovedMm) events++;
        } catch (e) {
          if (!['level', 'misses-model'].includes((e as { code: string }).code)) throw e;
          refused++;
        }
      }
    }
    expect(events).toBeGreaterThan(100);
    expect(refused).toBeLessThan(events / 4);
  });
  it('does not mistake a grazed round top for a hollow', () => {
    for (const d of [-3e-6, -1e-6, 0, 1e-6, 3e-6]) expect(() => cutAtPlane(engine, sphere(10, 32, [60, 60, 60]), level(70 + d))).toThrow('does not pass');
  });
  it('does not move any other plane', () => {
    expect(cutAtPlane(engine, sphere(10), level(1.234)).planeMovedMm).toBe(0);
  });
});

describe('gates', () => {
  type Part = TriMesh & { source: Int32Array };
  const plane = (offset: number) => ({ normal: [0, 0, 1], offsets: [offset, offset, offset] });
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
  it('a film where a flat face lies in the cut', () => {
    const r = cutAtPlane(engine, box(10, 10, 20), level(10)), m = join(box(10, 10, 20), box(5, 5, 10, 50));
    // The same two halves, but the model now has a face level with the cut, carried along by the upper part.
    const film: Part = { positions: new Float32Array([50, 0, 10, 55, 0, 10, 55, 5, 10]), indices: new Uint32Array([0, 1, 2, 0, 2, 1]), source: new Int32Array([14, -1]) };
    const parts = r.parts.map((p) => p.mesh as Part);
    expect(checkCut(box(10, 10, 20), parts, plane(10), true).failed).toEqual([]);
    const carried: Part = { ...join(parts[0]!, film), source: Int32Array.from([...parts[0]!.source, ...film.source]) };
    expect(checkCut(m, [carried, parts[1]!], plane(10), true)).toMatchObject({ levelFaces: 1 });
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
      if (isLevel) {
        // Each body moves the plane for itself: below an underside, above a top, not at all when it has neither there.
        const k = z / 10, places: number[] = [], parts: number[] = [];
        let conflict = false;
        for (const body of groups(all, beside)) {
          const has = (c: Cell): boolean => body.some((d) => String(d) === String(c));
          const tops = body.some((c) => c[2] === k - 1 && !has([c[0], c[1], k])), undersides = body.some((c) => c[2] === k && !has([c[0], c[1], k - 1]));
          if (tops && undersides) conflict = true;
          const own = body.filter((c) => c[2] === (tops ? k : k - 1)), near = tops ? k : k - 1;
          if (!own.length || !body.some((c) => c[2] >= k) || !body.some((c) => c[2] < k)) {
            parts.push(body.length * 1000);
            continue;
          }
          places.push(...groups(own, beside).map((g) => g.length * 100));
          const part = (list: Cell[]): number[] => groups(list, beside).map((g) => 1000 * g.filter((c) => c[2] !== near || tops === c[2] >= k).length);
          parts.push(...part(body.filter((c) => c[2] >= k || (!tops && c[2] === near))), ...part(body.filter((c) => c[2] < k || (tops && c[2] === near))));
        }
        const call = () => cutAtPlane(engine, m, level(z));
        if (conflict) expect(call).toThrow('Right at this height');
        else if (!places.length) expect(call).toThrow('does not pass');
        else {
          levelCuts++;
          const r = call();
          expect(sorted(r.places.map((p) => p.areaMm2))).toEqual(sorted(places));
          expect(r.parts).toHaveLength(parts.length);
          for (const p of r.parts) expect(p.volumeMm3).toBeGreaterThan(900); // no wafer
        }
        continue;
      }
      const k = Math.floor(z / 10);
      const cut = layer(k);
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

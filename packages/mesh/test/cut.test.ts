import { beforeAll, describe, expect, it } from 'vitest';
import { checkCut, checkMesh, cutAtPlane, Cutter, findPlaces, loadEngine, type CutPart, type Engine, type Gate, type MeshError, type Plane, type TriMesh } from '../src/index';
import { box, invert, join, ring, soup, sphere, table } from './shapes';

let engine: Engine;
let memory: WebAssembly.Memory | undefined;
beforeAll(async () => {
  const start = WebAssembly.instantiate;
  // The library keeps its memory to itself, so catch it on the way in.
  WebAssembly.instantiate = (async (...args: Parameters<typeof start>) => {
    const r = (await start(...args)) as unknown as WebAssembly.WebAssemblyInstantiatedSource;
    memory = Object.values((r.instance ?? r).exports).find((e) => e instanceof WebAssembly.Memory);
    return r;
  }) as unknown as typeof start;
  engine = await loadEngine();
  WebAssembly.instantiate = start;
});

const level = (z: number): Plane => ({ normal: [0, 0, 1], point: [0, 0, z] });
const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    return (e as MeshError).code;
  }
  return 'none';
};

describe('cutAtPlane', () => {
  it('keeps a loose speck with the part beside it, not as a part of its own', () => {
    const r = cutAtPlane(engine, join(box(10, 20, 30), box(0.5, 0.5, 0.5, 10.3, 5, 20)), level(12));
    expect(r.parts).toHaveLength(2);
    expect(r.parts.reduce((s, p) => s + p.volumeMm3, 0)).toBeCloseTo(6000.125, 2);
    // Far from every part, it is a part of its own.
    expect(cutAtPlane(engine, join(box(10, 20, 30), box(0.5, 0.5, 0.5, 30, 5, 20)), level(12)).parts).toHaveLength(3);
  });
  it('cuts a box into exact parts', () => {
    const r = cutAtPlane(engine, box(10, 20, 30), level(12));
    expect(r.parts.map((p) => p.volumeMm3)).toEqual([expect.closeTo(3600, 3), expect.closeTo(2400, 3)]);
    expect(r.places).toHaveLength(1);
    expect(r.places[0]!.areaMm2).toBeCloseTo(200, 4);
    expect(r.places[0]!.centre.map((v) => Math.round(v * 1e4) / 1e4)).toEqual([5, 10, 12]);
    expect(r.parts.map((p) => p.cutAt)).toEqual([[{ place: 0, side: 'above' }], [{ place: 0, side: 'below' }]]);
  });

  it('cuts only the chosen leg and leaves the other whole', () => {
    const m = table();
    expect(checkMesh(engine, m)).toMatchObject({ ready: true, shells: 1 });
    const places = findPlaces(engine, m, level(10));
    expect(places).toHaveLength(2);
    const left = places.find((p) => p.centre[0] < 20)!.id;
    const r = cutAtPlane(engine, m, level(10), [left]);
    expect(r.parts.map((p) => p.volumeMm3)).toEqual([expect.closeTo(9000, 2), expect.closeTo(1000, 2)]);
    expect(r.gates.passed).toBe(true);
    const all = cutAtPlane(engine, m, level(10));
    expect(all.parts).toHaveLength(3);
  });

  it('says so when the model still hangs together elsewhere', () => {
    expect(code(() => cutAtPlane(engine, ring(), level(0.13), [0]))).toBe('still-joined');
    expect(cutAtPlane(engine, ring(), level(0.13)).parts).toHaveLength(2);
  });

  it('keeps hollow spaces: through them, and in the part they belong to', () => {
    const hollow = join(sphere(10), invert(sphere(8)));
    const through = cutAtPlane(engine, hollow, level(0.3));
    expect(through.parts).toHaveLength(2);
    expect(through.places).toHaveLength(1); // a ring, not two discs
    expect(through.places[0]!.areaMm2).toBeCloseTo(Math.PI * 36, 0);
    const beside = cutAtPlane(engine, join(sphere(10), invert(sphere(3))), level(6));
    expect(beside.parts).toHaveLength(2);
    expect(checkMesh(engine, beside.parts[0]!.mesh)).toMatchObject({ ready: true, shells: 2 });
  });

  it('leaves separate bodies alone and as parts of their own', () => {
    const r = cutAtPlane(engine, join(box(10, 10, 30), box(5, 5, 5, 40)), level(20));
    expect(r.parts.map((p) => Math.round(p.volumeMm3))).toEqual([2000, 1000, 125]);
    expect(r.parts[2]!.cutAt).toEqual([]);
  });

  it('remembers which triangle of the original each triangle came from, also after a second cut', () => {
    const m = soup(sphere(10));
    const first = cutAtPlane(engine, m, level(1));
    const second = cutAtPlane(engine, first.parts[0]!.mesh, { normal: [1, 0.2, 0], point: [1, 0, 0] });
    for (const { mesh } of second.parts) {
      mesh.source!.forEach((s, t) => {
        if (s < 0) return;
        const mid = (p: Float32Array, i: Uint32Array, f: number): number[] => [0, 1, 2].map((k) => (p[3 * i[3 * f]! + k]! + p[3 * i[3 * f + 1]! + k]! + p[3 * i[3 * f + 2]! + k]!) / 3);
        const a = mid(mesh.positions, mesh.indices, t), b = mid(m.positions, m.indices, s);
        expect(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)).toBeLessThan(0.6); // one triangle's size
      });
    }
  });

  it('keeps bodies apart that only touch along an edge', () => {
    // Joining points by position alone gives that edge four users and refuses a sound model.
    const m = join(box(10, 10, 10), box(10, 10, 10, 10, 10));
    expect(checkMesh(engine, m)).toMatchObject({ ready: true, shells: 2 });
    expect(cutAtPlane(engine, m, level(4)).parts.map((p) => Math.round(p.volumeMm3))).toEqual([600, 600, 400, 400]);
  });

  it('passes every gate on random slanted cuts, and the parts can be cut again', () => {
    let seed = 7;
    const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const models = [ring(), sphere(15), table(), join(sphere(12), invert(sphere(9)))];
    for (let i = 0; i < 40; i++) {
      const m = models[i % models.length]!;
      const at = 3 * Math.floor(random() * (m.positions.length / 3));
      const plane: Plane = { normal: [random() - 0.5, random() - 0.5, random() - 0.5], point: [m.positions[at]! * 0.8 + 0.1, m.positions[at + 1]! * 0.8 + 0.1, m.positions[at + 2]! * 0.8 + 0.1] };
      const r = cutAtPlane(engine, m, plane);
      expect(r.gates.passed).toBe(true);
      for (const p of r.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
    }
  });

  it('gives the same result twice', () => {
    const cut = (): CutPart[] => cutAtPlane(engine, ring(), level(3.3)).parts;
    expect(cut()).toEqual(cut());
  });

  it('refuses planes and models it cannot cut', () => {
    expect(code(() => cutAtPlane(engine, box(1, 1, 1), level(5)))).toBe('misses-model');
    expect(code(() => cutAtPlane(engine, box(1, 1, 1), { normal: [0, 0, 0], point: [0, 0, 0] }))).toBe('bad-pick');
    expect(code(() => cutAtPlane(engine, box(1, 1, 1), level(0.5), [3]))).toBe('bad-pick');
    expect(code(() => cutAtPlane(engine, box(1, 1, 1), level(0.5), []))).toBe('bad-pick');
    const b = box(1, 1, 1);
    expect(code(() => cutAtPlane(engine, { ...b, indices: b.indices.slice(3) }, level(0.5)))).toBe('not-closed');
  });

  it('frees its memory: 100 cuts do not grow it', () => {
    const size: number[] = [];
    for (let i = 0; i < 100; i++) {
      cutAtPlane(engine, ring(), level(i / 10 - 5.03));
      size.push(memory!.buffer.byteLength);
    }
    expect(size[99]).toBe(size[9]);
  });
});

describe('gates catch planted faults', () => {
  type Part = TriMesh & { source: Int32Array };
  const model = sphere(10);
  const plane = { normal: [0, 0, 1], offsets: [1, 1, 1] };
  const parts = (): Part[] => cutAtPlane(engine, model, level(1)).parts.map((p) => ({ positions: p.mesh.positions.slice(), indices: p.mesh.indices.slice(), source: p.mesh.source!.slice() }));
  const failed = (change: (p: Part[]) => Part[] | void): Gate[] => {
    const p = parts();
    return checkCut(model, change(p) ?? p, plane, true).failed;
  };
  const inner = (p: Part): number => p.source.findIndex((s) => s < 0);

  it('passes the untouched result', () => expect(failed(() => undefined)).toEqual([]));
  it('a missing triangle', () => {
    expect(failed(([a, b]) => [{ ...a!, indices: a!.indices.slice(3), source: a!.source.slice(1) }, b!])).toContain('closed');
  });
  it('a swapped face', () => {
    expect(failed(([a]) => void a!.indices.set([a!.indices[1]!, a!.indices[0]!]))).toContain('closed');
  });
  it('a lost part', () => expect(failed(([a]) => [a!])).toEqual(['volume', 'skin']));
  it('a part counted twice', () => expect(failed(([a, b]) => [a!, b!, b!])).toEqual(['volume', 'skin']));
  it('a cut face that bulges', () => {
    expect(failed(([a]) => void (a!.positions[3 * a!.indices[3 * inner(a!)]! + 2]! += 0.01))).toContain('cut-face');
  });
  it('skin moved by 0.01 mm', () => {
    expect(failed(([a]) => {
      const t = a!.source.findIndex((s) => s >= 0);
      a!.positions[3 * a!.indices[3 * t]! + 2]! -= 0.01;
    })).toContain('skin');
  });
  it('a cut face that pokes through the skin', () => {
    // One corner added to a cut triangle and pulled far out through the other side.
    expect(failed(([a]) => {
      const t = inner(a!), [i, j, k] = a!.indices.subarray(3 * t, 3 * t + 3) as unknown as [number, number, number];
      const v = a!.positions.length / 3;
      a!.positions = Float32Array.from([...a!.positions, 2, 3, -30]);
      a!.indices = Uint32Array.from([...a!.indices.slice(0, 3 * t), ...a!.indices.slice(3 * t + 3), i, j, v, j, k, v, k, i, v]);
      a!.source = Int32Array.from([...a!.source.slice(0, t), ...a!.source.slice(t + 1), -1, -1, -1]);
    })).toContain('crossing');
  });
});

it('a model kept ready gives the same as starting afresh, for one plane after another', () => {
  const m = sphere(10, 24), tool = new Cutter(engine, m), bytes = (r: ReturnType<typeof cutAtPlane>) => r.parts.map((p) => [[...p.mesh.positions], [...p.mesh.indices], [...p.mesh.source!], p.cutAt]);
  try {
    for (const z of [3, -2, 0, 3]) {
      const plane = { normal: [0.2, 0, 1] as [number, number, number], point: [0, 0, z] as [number, number, number] };
      expect(tool.places(plane)).toEqual(findPlaces(engine, m, plane));
      expect(bytes(tool.cut(plane))).toEqual(bytes(cutAtPlane(engine, m, plane)));
      expect(bytes(tool.cut(plane, [0]))).toEqual(bytes(cutAtPlane(engine, m, plane, [0])));
    }
    expect(() => tool.places({ normal: [0, 0, 1], point: [0, 0, 50] })).toThrow(/does not pass/);
    expect(tool.places({ normal: [0, 0, 1], point: [0, 0, 1.1] })).toHaveLength(1);
  } finally {
    tool.dispose();
  }
});

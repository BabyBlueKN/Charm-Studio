/** Solid plastic round threads, through the 3D Splitter: opened at another size, cut, and laid on another side. */
import { describe, expect, it, vi } from 'vitest';
import { solidPart } from '@charm-studio/bambu3mf';
import { readModel, writeGlb, type SolidPlace } from '@charm-studio/io';
import { loadEngine, type Vec3 } from '@charm-studio/mesh';
import { placesLaid, wayBetween } from './solid';
import { CLEANUP } from './recipe';
import type { ModelWorkerApi, ToSave } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

/** 60 x 20 x 10 mm, beside the middle, with a hole for an insert in its top at the right end. */
async function file(): Promise<{ bytes: Uint8Array; place: SolidPlace }> {
  const { Manifold } = await loadEngine(), place: SolidPlace = { at: [120, 50, 10], n: [0, 0, 1], holeMm: 4, wideMm: 9.2, depthMm: 6 };
  const g = Manifold.cube([60, 20, 10]).translate([70, 40, 0]).subtract(Manifold.cylinder(7, 2, 2, 48).translate([120, 50, 4])).getMesh();
  return { bytes: writeGlb([{ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), rgb: new Uint8Array(g.triVerts.length).fill(200) }], [place]), place };
}
const buffer = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe('solid places in a file of ours', () => {
  it('are read again in its units, and never from something damaged', async () => {
    const { bytes } = await file(), m = readModel('a.glb', bytes);
    expect(m.solid).toHaveLength(1);
    m.solid![0]!.at.forEach((v, k) => expect(v).toBeCloseTo([0.12, 0.01, -0.05][k]!, 9));
    expect(m.solid![0]!.depthMm).toBeCloseTo(0.006, 9);
    // The same length, so that the file is still whole.
    const broken = new TextDecoder('latin1').decode(bytes).replace('"charmSolid":[[0.12', '"charmSolid":[["ab"');
    expect(readModel('a.glb', Uint8Array.from(broken, (c) => c.charCodeAt(0))).solid).toBeUndefined();
  });
  it('are in the part with the hole alone, at its size, after a cut', async () => {
    const { bytes } = await file();
    await api.open('a.glb', buffer(bytes));
    // Twice as large, and up is y in the file.
    api.settle(2000, 1);
    await api.check();
    const parts = async (list: ToSave[]) => { const inks = (await api.inks(list.map((l) => l.key), 6))!; return api.painted(list, false, 6, inks.map((_, i) => i + 1), inks.map((i) => i.hex), false); };
    const [one] = await parts([{ key: '0', name: 'All' }]);
    expect(one!.solid).toHaveLength(1);
    expect(one!.solid![0]!.holeMm).toBeCloseTo(8, 4);
    one!.solid![0]!.at.forEach((v, k) => expect(v).toBeCloseTo([40, 0, 20][k]!, 3));
    const made = solidPart(one!, one!.solid![0]!, 15, 2)!, z = Array.from(made.mesh.positions).filter((_, i) => i % 3 === 2);
    expect(Math.max(...z)).toBeCloseTo(20, 1);
    // Back in Edit it is known in the half that has the hole, and there alone. Cut in the middle, and the right half laid on its other end: x is up there.
    const cut = (await api.cut('0', { normal: [1, 0, 0], point: [0, 0, 0] }, null, CLEANUP)).parts!, back = await api.bodies(cut.map((p) => p.key));
    cut.forEach((p, i) => expect(back[i]!.solid?.map((s) => s.at.map(Math.round)) ?? []).toEqual(p.max[0]! > 1 ? [[40, 0, 20]] : []));
    const lay = { turn: [[0, 0, -1], [0, 1, 0], [1, 0, 0]], move: [0, 0, 0] } as unknown as NonNullable<ToSave['lay']>;
    const two = await parts(cut.map((p) => ({ key: p.key, name: p.key, lay }))), there = two.map((p) => p.solid!.map((s) => solidPart(p, s, 15, 2)));
    expect(cut).toHaveLength(2);
    cut.forEach((p, i) => expect(there[i]!.filter(Boolean)).toHaveLength(p.max[0]! > 1 ? 1 : 0));
    const height = Array.from(there.flat().find(Boolean)!.mesh.positions).filter((_, i) => i % 3 === 2);
    expect((Math.min(...height) + Math.max(...height)) / 2).toBeCloseTo(40, 1);
  });
  it('turn with a part that is laid on its side', () => {
    const [p] = placesLaid([{ at: [1, 2, 3], n: [0, 0, 1], holeMm: 4, wideMm: 9, depthMm: 5 }], { turn: [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], move: [10, 0, 0] });
    expect(p).toMatchObject({ at: [13, 2, -1], n: [1, 0, 0] });
  });
  it('find their way however the model was sized, turned and stretched, and not between two different ones', () => {
    const points = [0, 0, 0, 5, 1, 0, 0, 7, 2, 3, 3, 9, 1, 1, 1], to = (p: Vec3): Vec3 => [2 * p[2] + 1, -3 * p[0] + p[1], p[1] - 4], b = Array.from({ length: 5 }, (_, i) => to(points.slice(3 * i, 3 * i + 3) as Vec3)).flat();
    wayBetween({ positions: points }, { positions: b })!([4, 5, 6]).forEach((v, k) => expect(v).toBeCloseTo(to([4, 5, 6])[k]!));
    expect(wayBetween({ positions: points }, { positions: b.slice(3) })).toBeNull();
    expect(wayBetween({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0] }, { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0] })).toBeNull();
  });
});

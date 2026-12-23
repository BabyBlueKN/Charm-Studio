/**
 * The parts as they are finished beside the model's own worker: pegs, pockets for magnets, rooms inside. Run here, on a figure made here:
 * a block with a head on top, an arm on each side and a foot below, cut off flat one after the other.
 */
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, cutAtPlane, loadEngine, type Engine, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { PegWorkerApi } from './pegs.worker';

let api!: PegWorkerApi;
vi.mock('comlink', () => ({ expose: (a: PegWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./pegs.worker');

type Mesh = TriMesh & { source: Int32Array };
let engine: Engine, parts: Mesh[];
/** Body, head, right arm, left arm, foot, and a small ear that touches the head and the right arm. */
beforeAll(async () => {
  engine = await loadEngine();
  const M = engine.Manifold, box = (x: number, y: number, z: number, at: Vec3) => M.cube([x, y, z], true).translate(at);
  const g = M.union([box(30, 24, 40, [0, 0, 0]), M.sphere(17, 48).translate([0, 0, 30]), box(26, 14, 14, [24, 0, 8]), box(26, 14, 14, [-24, 0, 8]), box(20, 20, 16, [0, 0, -26])]).getMesh();
  const whole = connect({ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }), cut = (part: Mesh, normal: Vec3, point: Vec3): Mesh[] =>
    cutAtPlane(engine, part, { normal, point }).parts.map(({ mesh, side }) => { const m = mesh as Mesh; return { side, m: { ...m, source: m.source.map((s) => (s < 0 ? -1 : part.source[s]!)) } }; }).sort((a, b) => a.side - b.side).map((p) => p.m);
  const start = { ...whole, source: Int32Array.from({ length: whole.indices.length / 3 }, (_, i) => i) } as Mesh;
  const [low, head] = cut(start, [0, 0, 1], [0, 0, 19]), [noRight, right] = cut(low!, [1, 0, 0], [14.5, 0, 0]), [left, noLeft] = cut(noRight!, [1, 0, 0], [-14.5, 0, 0]), [foot, body] = cut(noLeft!, [0, 0, 1], [0, 0, -19]);
  parts = [body!, head!, right!, left!, foot!];
}, 60_000);

const print = (list: readonly Mesh[]): string => { const h = createHash('sha256'); for (const p of list) h.update(Buffer.from(p.positions.slice().buffer)).update(Buffer.from(p.indices.slice().buffer)).update(Buffer.from(p.source.slice().buffer)); return h.digest('hex').slice(0, 16); };
const solid = (): null[] => parts.map(() => null);

describe('a split saved before there were magnets', () => {
  it('is finished exactly as before', async () => {
    const pegs = splitterDefaults.pegs, wall = { ...splitterDefaults.hollow }, out: Record<string, string> = {};
    for (const [name, f] of Object.entries({
      usual: () => api.make(parts, pegs, solid(), [], { joints: [], layout: 4 }),
      layout1: () => api.make(parts, pegs, solid(), [], { joints: [], layout: 1 }),
      layout3: () => api.make(parts, pegs, solid(), [], { joints: [], layout: 3 }),
      byHand: () => api.make(parts, { ...pegs, gapMm: 0.2 }, solid(), [3], { shape: 'round', joints: [[0, 1, { mode: 'on', shape: 'hex', widthMm: 8 }], [0, 2, { mode: 'off' }], [0, 3, { mode: 'on' }]], layout: 4 }),
      hollow: () => api.make(parts, pegs, parts.map((_, i) => (i === 0 ? wall : null)), [], { joints: [], layout: 4 }),
      noPegs: () => api.make(parts, null, solid()),
    })) { const r = await f(); out[name] = `${print(r.parts)} ${r.joints.map((j) => j.pegs.length || j.why).join()} ${r.shapes.length}`; }
    // What the code before (25f23c82) gave.
    expect(out).toEqual({
      usual: '51245bd1541e0ca2 1,1,1,1,held,held,held,held 4', layout1: '7ae07544e85f2bfe 1,1,2,2,held,held,held,held 6', layout3: '51245bd1541e0ca2 1,1,1,1,held,held,held,held 4',
      byHand: 'c8b7914d4e350b2d off,1,1,1,seated,no-room,no-room,seated 3', hollow: '492afb8b4622b5ec 1,1,1,1,held,held,held,held 4', noPegs: '3d855bd4a4dd5d0e  0',
    });
  }, 60_000);
});

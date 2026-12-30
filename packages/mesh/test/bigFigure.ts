/**
 * A figure as a 3D generator makes it: one GLB in metres with one picture for all its colours, so its points are there twice or more where two
 * places of the picture meet. For measuring large models (`e2e/big-models.perf.spec.ts`). Made here, never an owner's file.
 */
import { deflateSync } from 'node:zlib';
import type { Engine } from '../src/index';
import { figureMesh } from './figure';

/** Edge lengths in mm that give about so many million triangles. */
export const BIG = { '0.2': 0.74, '0.3': 0.54, '0.6': 0.363, '1': 0.274, '1.5': 0.213, '2': 0.193 } as const;
const PX = 2048, CELLS = 4;

/** A PNG with a square for each colour, not quite even, as a painted picture is. */
function picture(colours: readonly (readonly number[])[]): Uint8Array {
  const rows = Buffer.alloc(PX * (3 * PX + 1)), side = PX / CELLS;
  for (let y = 0, seed = 7; y < PX; y++) for (let x = 0; x < PX; x++) {
    const c = colours[CELLS * Math.floor(y / side) + Math.floor(x / side)] ?? [0.8, 0.8, 0.8];
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    for (let k = 0; k < 3; k++) rows[y * (3 * PX + 1) + 1 + 3 * x + k] = Math.min(255, Math.round(255 * c[k]! ** (1 / 2.2)) + ((seed >> 16) & 3));
  }
  const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  const chunk = (name: string, data: Uint8Array): Buffer => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(name, 4, 'latin1');
    out.set(data, 8);
    let crc = 0xffffffff;
    for (let i = 4; i < 8 + data.length; i++) crc = table[(crc ^ out[i]!) & 255]! ^ (crc >>> 8);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + data.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(PX, 0);
  head.writeUInt32BE(PX, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 1 })), chunk('IEND', new Uint8Array())]);
}

/** `broken`: with twenty holes of one triangle each, for measuring how long a repair takes. */
export function bigFigure(engine: Engine, edgeMm: number, broken = false): { glb: Uint8Array; triangles: number } {
  const { points: p, colours, triangles: all } = figureMesh(engine, edgeMm, 'limbs'), hole = Math.floor(all.length / 3 / 20);
  const x = broken ? Uint32Array.from(all).filter((_, i) => Math.floor(i / 3) % hole !== 7) : all;
  const known: number[][] = [], names = new Map<string, number>(), of = colours.map((c) => {
    const name = c.join(' '), had = names.get(name);
    if (had !== undefined) return had;
    names.set(name, known.length);
    return known.push(c) - 1;
  });
  // A corner is told by its point, the square of the picture and the side it is looked at from.
  const at = new Map<number, number>(), positions: number[] = [], uv: number[] = [], indices = new Uint32Array(x.length);
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!].map(Math.abs), side = n[0]! > n[1]! && n[0]! > n[2]! ? 0 : n[1]! > n[2]! ? 1 : 2, cell = of[x[t]!]!;
    for (let k = 0; k < 3; k++) {
      const i = x[t + k]!, name = 3 * (CELLS * CELLS * i + cell) + side;
      let to = at.get(name);
      if (to === undefined) {
        at.set(name, (to = positions.length / 3));
        // y up, in metres; inside its square, a little off the edge.
        positions.push(p[3 * i]! / 1000, p[3 * i + 2]! / 1000, -p[3 * i + 1]! / 1000);
        const [q, r] = side === 0 ? [1, 2] : side === 1 ? [0, 2] : [0, 1], share = (w: number): number => 0.05 + 0.9 * Math.min(1, Math.max(0, (p[3 * i + w]! + 100) / 200));
        uv.push(((cell % CELLS) + share(q!)) / CELLS, (Math.floor(cell / CELLS) + share(r!)) / CELLS);
      }
      indices[t + k] = to;
    }
  }
  const parts = [Float32Array.from(positions), Float32Array.from(uv), indices, picture(known)].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)), views: { buffer: 0; byteOffset: number; byteLength: number }[] = [];
  let long = 0;
  for (const b of parts) { views.push({ buffer: 0, byteOffset: long, byteLength: b.length }); long += Math.ceil(b.length / 4) * 4; }
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ source: 0 }], images: [{ bufferView: 3, mimeType: 'image/png' }],
    accessors: [{ bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: uv.length / 2, type: 'VEC2' }, { bufferView: 2, componentType: 5125, count: indices.length, type: 'SCALAR' }],
    bufferViews: views, buffers: [{ byteLength: long }],
  })), head = Math.ceil(json.length / 4) * 4, glb = Buffer.alloc(28 + head + long);
  glb.writeUInt32LE(0x46546c67, 0);
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(head, 12);
  glb.writeUInt32LE(0x4e4f534a, 16);
  glb.fill(0x20, 20, 20 + head);
  glb.set(json, 20);
  glb.writeUInt32LE(long, 20 + head);
  glb.writeUInt32LE(0x004e4942, 24 + head);
  parts.forEach((b, i) => glb.set(b, 28 + head + views[i]!.byteOffset));
  return { glb, triangles: x.length / 3 };
}

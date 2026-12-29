/** A model that is painted by a picture, made here. */
import { crc32, deflateSync } from 'node:zlib';
import { sphere } from '../../../packages/mesh/test/shapes';

type Rgb = readonly [number, number, number];
/** A round black spot, a white one in it, and orange around them. */
const spots = (off: (turn: number, up: number) => number): ((turn: number, up: number) => Rgb) => (turn, up) => { const d = off(turn, up); return d < 4 ? [245, 245, 245] : d < 9 ? [15, 15, 18] : [220, 110, 40]; };
/** A ball of 40 mm, of large triangles, whose colours are only in its picture. `paint`: the colour at a place, by its turn round the ball and its height, both as angles. `waves`: how far the surface goes out at a height, mm, on triangles of about 1 mm. */
export function pictureBall(paint?: (turn: number, up: number) => Rgb, waves?: (highMm: number) => number): Buffer {
  const W = 1024, H = 512, { positions: p, indices: x } = sphere(20, waves ? 70 : 24), rows = Buffer.alloc((3 * W + 1) * H), n = x.length, pos = new Float32Array(3 * n), uv = new Float32Array(2 * n);
  const off = (a: number, b: number): number => 20 * Math.acos(Math.min(1, Math.cos(b) * Math.cos(a - Math.PI)));
  const colour = paint ?? spots(off);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) rows.set(colour((2 * Math.PI * (c + 0.5)) / W, Math.PI * ((r + 0.5) / H - 0.5)), r * (3 * W + 1) + 1 + 3 * c);
  for (let t = 0; t < n; t += 3) {
    const q = [0, 1, 2].map((k) => [...p.subarray(3 * x[t + k]!, 3 * x[t + k]! + 3)] as [number, number, number]), mid = Math.atan2(q[0]![1] + q[1]![1] + q[2]![1], q[0]![0] + q[1]![0] + q[2]![0]);
    q.forEach(([a, b, c], k) => {
      const turn = Math.hypot(a, b) < 1e-6 ? mid : Math.atan2(b, a), near = turn + 2 * Math.PI * Math.round((mid - turn) / (2 * Math.PI));
      pos.set([a, c, -b], 3 * (t + k));
      uv.set([near / (2 * Math.PI), 0.5 + Math.asin(Math.max(-1, Math.min(1, c / 20))) / Math.PI], 2 * (t + k));
    });
  }
  // After its colours, so that they lie as on the round one.
  if (waves) for (let v = 0; v < pos.length; v += 3) { const s = 1 + waves(pos[v + 1]!) / 20; for (let k = 0; k < 3; k++) pos[v + k]! *= s; }
  const chunk = (type: string, data: Uint8Array): Buffer => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0);
  head.writeUInt32BE(H, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
  const pad = (b: Buffer, by: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, by)]), at = [0, pos.byteLength, pos.byteLength + uv.byteLength], bin = pad(Buffer.concat([Buffer.from(pos.buffer), Buffer.from(uv.buffer), png]), 0);
  const text = pad(Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ source: 0 }], images: [{ bufferView: 2, mimeType: 'image/png' }], buffers: [{ byteLength: bin.length }],
    bufferViews: [pos.byteLength, uv.byteLength, png.length].map((byteLength, i) => ({ buffer: 0, byteOffset: at[i], byteLength })),
    accessors: [{ bufferView: 0, componentType: 5126, count: n, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: n, type: 'VEC2' }],
  })), 32), top = Buffer.alloc(20), mid = Buffer.alloc(8);
  [0x46546c67, 2, 28 + text.length + bin.length, text.length, 0x4e4f534a].forEach((v, i) => top.writeUInt32LE(v, 4 * i));
  mid.writeUInt32LE(bin.length, 0);
  mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([top, text, mid, bin]);
}

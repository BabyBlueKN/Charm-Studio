/**
 * Triangles with a colour each as a GLB file, for a model that goes from one tab of the app to another. In millimetres, z up, as they are
 * given; the file says metres and y up, as its kind asks for. Points of coloured triangles are not shared, so each keeps its own colour.
 */
import { writeSolid, type SolidPlace } from './solidPlaces';

export interface ColouredBody { positions: Float32Array; indices: Uint32Array; /** Red, green and blue of each triangle, as on the screen. */ rgb?: Uint8Array }

const linear = Uint16Array.from({ length: 256 }, (_, i) => Math.round(65535 * (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4)));

/** `solid`: places round threads that are printed solid, in the coordinates of the bodies. */
export function writeGlb(bodies: readonly ColouredBody[], solid: readonly SolidPlace[] = []): Uint8Array {
  const some = bodies.filter((b) => b.indices.length), coloured = some.some((b) => b.rgb), n = some.reduce((s, b) => s + b.indices.length, 0);
  if (!n) throw new Error('There is nothing to write.');
  // 12 bytes a point, and 8 for its colour: three numbers of 16 bits and two bytes that keep each on a whole step.
  const points = new Float32Array(3 * n), colours = coloured ? new Uint16Array(4 * n) : null, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let at = 0;
  for (const { positions: p, indices, rgb } of some) for (let i = 0; i < indices.length; i++, at++) {
    const v = 3 * indices[i]!, here = [p[v]! / 1000, p[v + 2]! / 1000, -p[v + 1]! / 1000];
    for (let k = 0; k < 3; k++) {
      const x = (points[3 * at + k] = here[k]!, points[3 * at + k]!);
      if (x < min[k]!) min[k] = x;
      if (x > max[k]!) max[k] = x;
      if (colours) colours[4 * at + k] = linear[rgb ? rgb[3 * Math.floor(i / 3) + k]! : 204]!;
    }
  }
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0', generator: 'Charm Studio', ...(solid.length && { extras: { charmSolid: writeSolid(solid) } }) }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, ...(colours && { COLOR_0: 1 }) } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min, max }, ...(colours ? [{ bufferView: 1, componentType: 5123, normalized: true, count: n, type: 'VEC3' }] : [])],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: points.byteLength, target: 34962 }, ...(colours ? [{ buffer: 0, byteOffset: points.byteLength, byteLength: colours.byteLength, byteStride: 8, target: 34962 }] : [])],
    buffers: [{ byteLength: points.byteLength + (colours?.byteLength ?? 0) }],
  }));
  const words = Math.ceil(json.length / 4) * 4, bin = points.byteLength + (colours?.byteLength ?? 0), out = new Uint8Array(28 + words + bin), head = new DataView(out.buffer);
  [0x46546c67, 2, out.length, words, 0x4e4f534a].forEach((v, i) => head.setUint32(4 * i, v, true));
  out.fill(0x20, 20, 20 + words);
  out.set(json, 20);
  head.setUint32(20 + words, bin, true);
  head.setUint32(24 + words, 0x004e4942, true);
  out.set(new Uint8Array(points.buffer), 28 + words);
  if (colours) out.set(new Uint8Array(colours.buffer), 28 + words + points.byteLength);
  return out;
}

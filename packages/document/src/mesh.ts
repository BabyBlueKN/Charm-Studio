import { fromBase64, toBase64 } from './imported';
import type { MeshNode } from './types';

// JSON snapshots without millions of boxed numbers. Each xyz triple occupies 16 base64 characters.
export function packed(data: Float32Array | Uint32Array): string {
  return toBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
}

function unpack(text: string): ArrayBuffer {
  if (typeof text !== 'string' || !text.length || text.length % 16) throw Error('Invalid triangle data');
  return fromBase64(text).buffer;
}

export function triangles(node: Pick<MeshNode, 'positions' | 'indices'>) {
  const positions = new Float32Array(unpack(node.positions)), indices = new Uint32Array(unpack(node.indices));
  if (!positions.length || !indices.length || positions.length % 3 || indices.length % 3) throw Error('Invalid mesh');
  for (let i = 0; i < positions.length; i++) if (!Number.isFinite(positions[i])) throw Error('Invalid mesh');
  const points = positions.length / 3;
  for (let i = 0; i < indices.length; i++) if (indices[i]! >= points) throw Error('Invalid mesh');
  return { positions, indices };
}

/** How many triangles there are, by the length of the text alone: quick for a large model that was looked over already. */
export function trianglesIn({ indices }: Pick<MeshNode, 'indices'>): number {
  const bytes = (indices.length / 4) * 3 - (indices.endsWith('==') ? 2 : indices.endsWith('=') ? 1 : 0);
  if (!bytes || bytes % 12) throw Error('Invalid mesh');
  return bytes / 12;
}

/** Sizes an opened mesh can have, mm. Beyond them its 24 bit coordinates or a printer make no sense of it. */
export const MESH_SIDE_MM = { min: 0.01, max: 10_000 } as const;

const sides = new WeakMap<object, readonly [number, number, number]>();
/** How big a mesh is along its own directions, mm. Read once for each state of the part, so it is never the size from before a change. */
export function meshSize(node: Pick<MeshNode, 'positions' | 'indices'>): readonly [number, number, number] {
  let size = sides.get(node);
  if (!size) {
    const { positions, indices } = triangles(node);
    size = surfaceSize(positions, indices);
    sides.set(node, size);
  }
  return size;
}

// Older designs can have unused points. Keep their numbering and measure only triangle corners.
function surfaceSize(p: Float32Array, indices: Uint32Array): [number, number, number] {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const i of indices) for (let d = 0; d < 3; d++) {
    const v = p[3 * i + d]!;
    if (v < min[d]!) min[d] = v;
    if (v > max[d]!) max[d] = v;
  }
  return [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!];
}

/** For a part made in a worker, which has read its size already: it is not read again here. */
export const knownSize = (node: MeshNode, size: readonly [number, number, number]): void => void sides.set(node, size);

/**
 * The points of a mesh made larger or smaller about its own origin, for each of its directions. The triangles and their
 * colours keep their order. The size is in the points themselves: there is no scale beside them that a reader could miss.
 */
export function scaledPositions(node: Pick<MeshNode, 'positions' | 'indices'>, factors: readonly [number, number, number]): string {
  const { positions, indices } = triangles(node);
  if (!factors.every((f) => Number.isFinite(f) && f > 0)) throw new Error('Type a size above 0.');
  const out = positions.map((v, i) => v * factors[i % 3]!);
  if (!out.every(Number.isFinite)) throw Error('The shape is too large.');
  const size = surfaceSize(out, indices), long = Math.max(...size);
  if (!(long <= MESH_SIDE_MM.max)) throw new Error(`A part can be ${MESH_SIDE_MM.max / 1000} m long at most.`);
  if (long < MESH_SIDE_MM.min || size.some((s, d) => s === 0 && indices.some(i => positions[3 * i + d] !== positions[3 * indices[0]! + d]))) throw new Error('This is too small for the part.');
  return packed(out);
}

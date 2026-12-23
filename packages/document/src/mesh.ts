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
  if (!positions.length || !indices.length || positions.length % 3 || indices.length % 3 ||
      !positions.every(Number.isFinite) || indices.some(i => i >= positions.length / 3)) throw Error('Invalid mesh');
  return { positions, indices };
}

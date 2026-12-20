import type { MeshNode } from './types';

// JSON snapshots without millions of boxed numbers. Each xyz triple occupies 16 base64 characters.
export function packed(data: Float32Array | Uint32Array): string {
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const native = bytes as Uint8Array & { toBase64?(): string };
  if (native.toBase64) return native.toBase64();
  let out = '';
  for (let i = 0; i < bytes.length; i += 12288) out += btoa(String.fromCharCode(...bytes.subarray(i, i + 12288)));
  return out;
}

function unpack(text: string): ArrayBuffer {
  if (typeof text !== 'string' || !text.length || text.length % 16) throw Error('Invalid triangle data');
  const factory = Uint8Array as typeof Uint8Array & { fromBase64?(s: string): Uint8Array<ArrayBuffer> };
  return factory.fromBase64?.(text).buffer ?? Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;
}

export function triangles(node: Pick<MeshNode, 'positions' | 'indices'>) {
  const positions = new Float32Array(unpack(node.positions)), indices = new Uint32Array(unpack(node.indices));
  if (!positions.length || !indices.length || positions.length % 3 || indices.length % 3 ||
      !positions.every(Number.isFinite) || indices.some(i => i >= positions.length / 3)) throw Error('Invalid mesh');
  return { positions, indices };
}

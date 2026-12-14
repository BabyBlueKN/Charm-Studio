/**
 * Binary STL (little-endian). Units are millimetres by convention (STL has no unit field).
 * Facet normals are computed from vertex winding (counter-clockwise = outward).
 */
export interface StlBody {
  positions: Float32Array | readonly number[];
  indices: Uint32Array | readonly number[];
}

export function writeBinaryStl(bodies: readonly StlBody[], header = 'Charm Studio binary STL, units: mm'): Uint8Array {
  const triCount = bodies.reduce((s, b) => s + b.indices.length / 3, 0);
  const buf = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const h = new TextEncoder().encode(header.slice(0, 79));
  bytes.set(h, 0);
  view.setUint32(80, triCount, true);
  let o = 84;
  for (const b of bodies) {
    const p = b.positions;
    const idx = b.indices;
    for (let t = 0; t < idx.length; t += 3) {
      const ia = idx[t]! * 3, ib = idx[t + 1]! * 3, ic = idx[t + 2]! * 3;
      const ax = p[ia]!, ay = p[ia + 1]!, az = p[ia + 2]!;
      const bx = p[ib]!, by = p[ib + 1]!, bz = p[ib + 2]!;
      const cx = p[ic]!, cy = p[ic + 1]!, cz = p[ic + 2]!;
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      view.setFloat32(o, nx, true); view.setFloat32(o + 4, ny, true); view.setFloat32(o + 8, nz, true);
      view.setFloat32(o + 12, ax, true); view.setFloat32(o + 16, ay, true); view.setFloat32(o + 20, az, true);
      view.setFloat32(o + 24, bx, true); view.setFloat32(o + 28, by, true); view.setFloat32(o + 32, bz, true);
      view.setFloat32(o + 36, cx, true); view.setFloat32(o + 40, cy, true); view.setFloat32(o + 44, cz, true);
      view.setUint16(o + 48, 0, true);
      o += 50;
    }
  }
  return bytes;
}

/** Minimal binary STL reader (used by tests and future import). Validates sizes before reading. */
export function readBinaryStl(data: Uint8Array): { triangles: Float32Array; count: number } {
  if (data.byteLength < 84) throw new Error('STL file is too small');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint32(80, true);
  if (84 + count * 50 !== data.byteLength) throw new Error('STL size does not match triangle count (ASCII or corrupt file)');
  const triangles = new Float32Array(count * 9);
  for (let i = 0; i < count; i++) {
    const base = 84 + i * 50 + 12;
    for (let k = 0; k < 9; k++) triangles[i * 9 + k] = view.getFloat32(base + k * 4, true);
  }
  return { triangles, count };
}

import { crc32, deflateSync } from 'node:zlib';
import { TriTree } from '../../src/tree';
import { likeOf, type TriMesh, type Vec3 } from '../../src/types';
import type { Figure } from './figures';

// Inline PNGs keep the six views in one portable, script-free HTML report.
const size = 288;
function png(pixels: Buffer) {
  const chunk = (tag: string, bytes: Buffer) => {
    const out = Buffer.alloc(bytes.length + 12);
    out.writeUInt32BE(bytes.length);
    out.write(tag, 4);
    bytes.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header.set([8, 2], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
  chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}

export function views(label: string, input: Figure, m: TriMesh & { source: Int32Array }, chosen: boolean) {
  const tree = new TriTree(m.positions, m.indices);
  const names = ['front', 'right', 'back', 'left', 'top', 'bottom'];
  // Signed one-based axes for screen right, screen up, and towards viewer.
  const frames = [[1, 3, -2], [2, 3, 1], [-1, 3, 2], [-2, 3, -1], [1, 2, 3], [1, -2, -3]] as const;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  input.positions.forEach((v, i) => {
    const k = i % 3;
    lo[k] = Math.min(lo[k]!, v);
    hi[k] = Math.max(hi[k]!, v);
  });
  const centre = lo.map((v, k) => (v + hi[k]!) / 2);
  const radius = Math.max(...lo.map((v, k) => centre[k]! - v));
  const step = radius * 2.1 / size;
  const images = frames.map(([right, up, eye], i) => {
    const pixels = Buffer.alloc(size * (1 + size * 3));
    const dir: Vec3 = [0, 0, 0];
    dir[Math.abs(eye) - 1] = -Math.sign(eye);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const p: Vec3 = [0, 0, 0];
      p[Math.abs(right) - 1] = (x + 0.5 - size / 2) * step * Math.sign(right);
      p[Math.abs(up) - 1] = (size / 2 - y - 0.5) * step * Math.sign(up);
      p[Math.abs(eye) - 1] = 2 * radius * Math.sign(eye);
      for (let k = 0; k < 3; k++) p[k] = p[k]! + centre[k]!;
      let t = -1, best = Infinity;
      tree.ray(p, dir, (face, d) => { if (d < best) { best = d; t = face; } });
      const s = m.source[t]!, paint = m.shown?.[t] ?? s;
      const j = 3 * (paint < 0 ? likeOf(paint) : paint);
      const rgb = t < 0 ? [247, 247, 247] : s === -1 ? [95, 160, 195] :
        s >= 0 && !!input.truth[s] !== chosen ? [240, 24, 77] : input.rgb.subarray(j, j + 3);
      pixels.set(rgb, 1 + y * (1 + size * 3) + 3 * x);
    }
    return '<figure><img src="data:image/png;base64,' + png(pixels) + '"><figcaption>' + names[i] + '</figcaption></figure>';
  });
  return '<h2>' + label + '</h2><section>' + images.join('') + '</section>';
}

/**
 * Marching squares on a scalar field sampled at pixel centres, with linear interpolation along cell
 * edges (sub-pixel accuracy on anti-aliased images). Values above `iso` are inside. The field is
 * padded with "outside" so every contour closes. Saddles are resolved by the cell-centre average.
 *
 * Output rings are in pixel coordinates (x right, y down; pixel (i, j) covers [i, i+1] × [j, j+1]).
 * Rings never cross each other or themselves; orientation is consistent (outer and hole opposite).
 */
import type { Ring } from './types';

export function marchingSquares(field: ArrayLike<number>, w: number, h: number, iso: number): Ring[] {
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? -Infinity : field[j * w + i]!);
  const W = w + 2; // node columns including padding (i = -1 .. w)
  // Edge keys: horizontal edge from node (i, j) to (i+1, j) → 2·k, vertical (i, j)→(i, j+1) → 2·k+1,
  // with k = (j+1)·W + (i+1).
  const hKey = (i: number, j: number) => ((j + 1) * W + (i + 1)) * 2;
  const vKey = (i: number, j: number) => ((j + 1) * W + (i + 1)) * 2 + 1;
  const next = new Map<number, number>();
  const px = new Map<number, number>();
  const py = new Map<number, number>();

  const cross = (key: number, ax: number, ay: number, va: number, bx: number, by: number, vb: number) => {
    if (px.has(key)) return;
    // Against the padding the boundary is the image edge, half a pixel beyond the last sample.
    const t = va === -Infinity || vb === -Infinity ? 0.5 : Math.min(1, Math.max(0, (iso - va) / (vb - va)));
    px.set(key, ax + (bx - ax) * t + 0.5);
    py.set(key, ay + (by - ay) * t + 0.5);
  };

  for (let j = -1; j < h; j++) {
    let leftTop = -Infinity, leftBottom = -Infinity;
    const upper = j * w + 1, lower = upper + w, inner = j >= 0 && j < h - 1;
    for (let i = -1; i < w; i++) {
      // Empty space, most of a fine raster of thin lines: on to the first sample that is not.
      if (inner && !(leftTop > iso) && !(leftBottom > iso)) {
        const from = i;
        while (i < w - 1 && !(field[upper + i]! > iso) && !(field[lower + i]! > iso)) i++;
        if (i > from) {
          leftTop = field[upper + i - 1]!;
          leftBottom = field[lower + i - 1]!;
        }
      }
      // Corners clockwise on screen: tl, tr, br, bl.
      // Reuse the previous cell's right pair as the left pair.
      const v0 = leftTop, v3 = leftBottom;
      const v1 = leftTop = at(i + 1, j), v2 = leftBottom = at(i + 1, j + 1);
      const b0 = v0 > iso, b1 = v1 > iso, b2 = v2 > iso, b3 = v3 > iso;
      const c = (b0 ? 1 : 0) | (b1 ? 2 : 0) | (b2 ? 4 : 0) | (b3 ? 8 : 0);
      if (c === 0 || c === 15) continue;
      // Edges in clockwise order: top (tl→tr), right (tr→br), bottom (br→bl), left (bl→tl).
      const keys = [hKey(i, j), vKey(i + 1, j), hKey(i, j + 1), vKey(i, j)];
      const ins = [b0, b1, b2, b3];
      const order: Array<{ e: number; enter: boolean }> = [];
      for (let e = 0; e < 4; e++) {
        const a = ins[e]!, b = ins[(e + 1) % 4]!;
        if (a === b) continue;
        order.push({ e, enter: !a && b });
      }
      // Interpolated crossing points.
      if (b0 !== b1) cross(keys[0]!, i, j, v0, i + 1, j, v1);
      if (b1 !== b2) cross(keys[1]!, i + 1, j, v1, i + 1, j + 1, v2);
      // Bottom and left edges share their key with the neighbouring cell's top/right edge, so they
      // are interpolated in the same (left→right, top→bottom) direction.
      if (b2 !== b3) cross(keys[2]!, i, j + 1, v3, i + 1, j + 1, v2);
      if (b3 !== b0) cross(keys[3]!, i, j, v0, i, j + 1, v3);
      if (order.length === 2) {
        const enter = order.find((o) => o.enter)!, exit = order.find((o) => !o.enter)!;
        next.set(keys[enter.e]!, keys[exit.e]!);
        continue;
      }
      // Saddle: connect through the centre if the centre is inside.
      const finite = [v0, v1, v2, v3].map((v) => (v === -Infinity ? iso - 1 : v));
      const centreInside = (finite[0]! + finite[1]! + finite[2]! + finite[3]!) / 4 > iso;
      for (let p = 0; p < 4; p++) {
        if (!order[p]!.enter) continue;
        const q = centreInside ? (p + 3) % 4 : (p + 1) % 4;
        next.set(keys[order[p]!.e]!, keys[order[q]!.e]!);
      }
    }
  }

  const rings: Ring[] = [];
  const seen = new Set<number>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const ring: Ring = [];
    let k: number | undefined = start;
    let guard = 0;
    while (k !== undefined && !seen.has(k)) {
      seen.add(k);
      ring.push([px.get(k)!, py.get(k)!]);
      k = next.get(k);
      if (++guard > 50_000_000) throw new Error('Contour tracing did not terminate.');
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

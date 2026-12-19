/** Where words go on a shape cookie's stamp: pure geometry, so it runs anywhere. */
import type { Region } from '@charm-studio/contours';

type XY = readonly [number, number];
type Ring = readonly XY[];

const area = (r: Ring) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]!; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
function inside(r: Ring, [x, y]: XY) {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i]!, [xj, yj] = r[j]!;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** The area words may use on a shape stamp: inside the border ring (its largest hole), else the outline. */
export function wordArea(detail: readonly Region[], silhouette: readonly Region[]): { ring: Ring; marginMm: number } | null {
  const holes = detail.flatMap((r) => r.holes);
  if (holes.length) return { ring: holes.reduce((a, b) => (area(b) > area(a) ? b : a)), marginMm: 1.5 };
  const outer = silhouette.map((r) => r.outer).sort((a, b) => area(b) - area(a))[0];
  return outer ? { ring: outer, marginMm: 6 } : null;
}

/**
 * The largest capital height (3 to 20 mm) and the centre at which a block of words `size` mm wide and
 * high at a 10 mm capital height fits inside `ring` with `marginMm` all round. Tries the middle,
 * then a little above and below it, where hearts and stars are wider. Null when even 3 mm letters do not fit.
 */
export function fitWords(ring: Ring, size: XY, marginMm: number): { capMm: number; centre: XY } | null {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const fits = (cap: number, c: XY) => {
    const hw = (size[0] * cap) / 20 + marginMm, hh = (size[1] * cap) / 20 + marginMm;
    for (let k = 0; k <= 8; k++) {
      const t = -1 + k / 4;
      for (const p of [[c[0] + t * hw, c[1] - hh], [c[0] + t * hw, c[1] + hh], [c[0] - hw, c[1] + t * hh], [c[0] + hw, c[1] + t * hh]] as XY[])
        if (!inside(ring, p)) return false;
    }
    return true;
  };
  for (let cap = Math.min(20, (10 * 0.9 * (x1 - x0)) / size[0], (10 * 0.6 * h) / size[1]); cap >= 3; cap *= 0.94)
    for (const dy of [0, 0.08, 0.16, -0.08, 0.24]) {
      const c: XY = [cx, cy + dy * h];
      if (fits(cap, c)) return { capMm: Math.round(cap * 10) / 10, centre: c };
    }
  return null;
}

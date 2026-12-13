import type { Region, Ring } from '@charm-studio/contours';

/** Minimum separation between distinct, already disjoint root envelopes.
 * In 2D a closest pair includes a segment endpoint. Check both directions,
 * including counter edges and the reserved interiors of transfer regions. */
export function minimumRootGap(roots: Region[]) {
  if (roots.length < 2) return undefined;
  const loops = roots.map(r => [r.outer,...r.holes]);
  let best = Infinity;
  function scan(points: Ring, boundary: Ring) {
    for (let i=0;i<boundary.length;i++) {
      const [x,y] = boundary[i]!, [u,v] = boundary[(i+1)%boundary.length]!;
      const lo = Math.min(x,u)-best, hi = Math.max(x,u)+best;
      const bottom = Math.min(y,v)-best, top = Math.max(y,v)+best;
      const dx = u-x, dy = v-y, l2 = dx*dx+dy*dy;
      for (const p of points) {
        if (p[0]<lo || p[0]>hi || p[1]<bottom || p[1]>top) continue;
        const a = p[0]-x, b = p[1]-y;
        const t = l2 ? Math.min(1,Math.max(0,(a*dx+b*dy)/l2)) : 0;
        best = Math.min(best,Math.hypot(a-t*dx,b-t*dy));
      }
    }
  }
  for (let i=0;i<loops.length;i++) for (let j=0;j<i;j++) {
    for (const a of loops[i]!) for (const b of loops[j]!) { scan(a,b); scan(b,a); }
  }
  return best;
}

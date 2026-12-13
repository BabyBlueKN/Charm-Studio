import { ringArea, type P3, type Ring } from '@charm-studio/contours';

/**
 * A convex opening is the intersection of inward-facing half spaces.
 * Clip each swept edge by every other draft plane. A short chamfer can end
 * above the root without reducing the angle on either neighbouring wall.
 * Only for straight, positive draft from a clockwise crown hole.
 */
export function convexCounter(ring: Ring, height: number, inset: number) {
  if (ring.length < 3 || ring.length > 512 || ringArea(ring) >= 0) return null;
  const planes = ring.map(([x,y], i) => {
    const [u,v] = ring[(i+1)%ring.length]!;
    const length = Math.hypot(u-x,v-y);
    return { x,y, nx: (v-y)/length, ny: (x-u)/length };
  });
  const eps = 1e-8;
  const walls: P3[][] = [];
  const base: Ring = [];
  const equal = (a: P3,b: P3) => a.every((v,j) => Math.abs(v-b[j]!) < eps);
  // Use a common vertex for the same crossing found on two or three different planes.
  const vertices: P3[] = [];
  const shared = (point: P3) => {
    const match = vertices.find(v => equal(v,point));
    if (match) return match;
    vertices.push(point);
    return point;
  };
  for (const { x,y,nx,ny } of planes) {
    if (!Number.isFinite(nx) || ring.some(([u,v]) => (u-x)*nx+(v-y)*ny < -eps)) return null;
  }
  for (const [i,plane] of planes.entries()) {
    const { x,y,nx,ny } = plane;
    const [u,v] = ring[(i+1)%ring.length]!;
    let face: P3[] = [[x,y,height],[x+nx*inset,y+ny*inset,0],
      [u+nx*inset,v+ny*inset,0],[u,v,height]];
    for (const other of planes) {
      if (plane === other) continue;
      const distance = ([a,b,z]: P3) =>
        (a-other.x)*other.nx + (b-other.y)*other.ny - inset*(1-z/height);
      const clipped: P3[] = [];
      for (const [j,a] of face.entries()) {
        const b = face[(j+1)%face.length]!;
        const da = distance(a), db = distance(b);
        if (da >= -eps) clipped.push(a);
        if ((da < -eps && db > eps) || (da > eps && db < -eps)) {
          const t = da/(da-db);
          clipped.push([a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1]), a[2]+t*(b[2]-a[2])]);
        }
      }
      face = clipped;
    }
    face = [...new Set(face.map(shared))];
    if (face.length < 3) return null;
    walls.push(face);
    const foot = face.filter(p => p[2] === 0);
    if (foot.length === 2) base.push([foot[0]![0],foot[0]![1]]);
  }
  if (base.length < 3 || ringArea(base) >= 0) return null;
  return { base, walls };
}

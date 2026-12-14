import { sweepLimits, ringArea, type P3, type Ring } from '@charm-studio/contours';

/**
 * Straight draft of a simple oriented ring. Advance adjacent line intersections
 * at constant velocity until an edge disappears. The two surviving neighbours
 * then share the event vertex. A nonlocal collision would split a loop and
 * needs a different topology, so reject it before emitting the affected walls.
 */
export function sweepRing(ring: Ring, height: number, run: number,
  report?: (event: {at: [number,number]; width: number; edge: number; vertex: number}) => void) {
  const eps = 1e-8;
  if (!(run > 0 && height > 0) || ring.length < 3 || ring.length > 8192) return null;
  const faces = ring.map(([x,y],i) => {
    const [u,v] = ring[(i+1)%ring.length]!;
    const len = Math.hypot(u-x,v-y);
    return { index:i, nx:(v-y)/len, ny:(x-u)/len, left:[[x,y,height] as P3], right:[[u,v,height] as P3] };
  });
  let active = faces.slice();
  let points = active.map(f => f.left[0]!);
  let offset = 0;
  let budget = 16_000_000;
  while (offset < run) {
    const n = active.length;
    budget -= n * Math.ceil(Math.log2(n + 1));
    if (n < 3 || budget < 0) return null;
    const speed = active.map((e,i) => {
      const prev = active[(i+n-1)%n]!;
      const denom = 1 + prev.nx*e.nx + prev.ny*e.ny;
      return { x:(prev.nx+e.nx)/denom, y:(prev.ny+e.ny)/denom };
    });
    // Reject near-reversals rather than create long miter spikes.
    if (speed.some((p,i) => {
      const prev = active[(i+n-1)%n]!, next = active[i]!;
      const expanding = prev.nx*next.ny-prev.ny*next.nx > 0;
      // A rapidly shrinking notch can close early. A projecting tip would
      // instead extend material outside the supported miter envelope.
      return !(Math.hypot(p.x,p.y) <= (expanding ? sweepLimits.expanding : sweepLimits.shrinking));
    })) return null;
    const lengths = active.map((e,i) => {
      const a = points[i]!, b = points[(i+1)%n]!;
      return (b[1]-a[1])*e.nx - (b[0]-a[0])*e.ny;
    });
    if (lengths.some(l => !(l > eps))) return null;
    const times = active.map((e,i) => {
      const a = speed[i]!, b = speed[(i+1)%n]!;
      const rate = (a.y-b.y)*e.nx - (a.x-b.x)*e.ny;
      return rate > eps ? lengths[i]!/rate : Infinity;
    });
    const step = Math.min(run-offset,...times);
    if (!(step > eps)) return null;
    const last = step === run-offset;
    const z = last ? 0 : height*(1-(offset+step)/run);
    const end = points.map(([x,y],i): P3 => [x+step*speed[i]!.x,y+step*speed[i]!.y,z]);
    const gone = times.map(t => t <= step+1e-10);
    // Measure the original crown, never the already advanced wavefront.
    // Clamp to the segment for collinear endpoints at a slot mouth.
    const collision = (i: number,k: number) => {
      const edge = active[i]!.index, vertex = active[k]!.index;
      const a = ring[edge]!, b = ring[(edge+1)%ring.length]!, p = ring[vertex]!;
      const dx=b[0]-a[0], dy=b[1]-a[1];
      const u=Math.max(0, Math.min(1, ((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));
      if (Number.isFinite(u)) {
        const x=a[0]+u*dx, y=a[1]+u*dy;
        const width=Math.hypot(p[0]-x,p[1]-y);
        if (width>eps) report?.({edge,vertex,width,at:[(x+p[0])/2,(y+p[1])/2]});
      }
      return null;
    };
    const start = gone.indexOf(false);
    if (start < 0) return null;
    for (let k=1;k<n;k++) {
      const i = (start+k)%n;
      if (gone[i]) end[(i+1)%n] = end[i]!;
    }
    // Every point and both edge endpoints move linearly over this step.
    // Expand both sides by their maximum travel, including time tolerance.
    const reach = 2 * ((step + eps) * Math.max(...speed.map(v => Math.abs(v.x))) + eps);
    const order = points.map((_, i) => i).sort((i,j) => points[i]![0] - points[j]![0]);
    for (let i=0;i<n;i++) {
      const e = active[i]!, a = points[i]!, j = (i+1)%n;
      const low = Math.min(a[0], points[j]![0]) - reach;
      const high = Math.max(a[0], points[j]![0]) + reach;
      let l = 0, r = n;
      while (l < r) {
        const mid = (l+r) >>> 1;
        if (points[order[mid]!]![0] < low) l = mid+1;
        else r = mid;
      }
      for (;l<n;l++) {
        const k = order[l]!;
        if (points[k]![0] > high) break;
        if (--budget < 0) return null;
        if (k === i || k === j) continue;
        const p = points[k]!, v = speed[k]!;
        const dx = p[0]-a[0], dy = p[1]-a[1];
        const distance = dx*e.nx+dy*e.ny;
        const rate = 1-v.x*e.nx-v.y*e.ny;
        if (Math.abs(rate) < 1e-12) {
          if (Math.abs(distance) > eps) continue;
          // Collinear segments can first touch only at an endpoint.
          const s = dy*e.nx-dx*e.ny;
          const t = (end[k]![1]-end[i]![1])*e.nx-(end[k]![0]-end[i]![0])*e.ny;
          const len = (end[j]![1]-end[i]![1])*e.nx-(end[j]![0]-end[i]![0])*e.ny;
          if (s < -eps && t < -eps || s > lengths[i]!+eps && t > len+eps) continue;
          if (end[k] === end[i] || end[k] === end[j]) continue;
          return collision(i,k);
        }
        const time = distance/rate;
        if (time < -eps || time > step+eps) continue;
        const s = (dy+time*(v.y-speed[i]!.y))*e.nx-(dx+time*(v.x-speed[i]!.x))*e.ny;
        const len = lengths[i]! + time*((speed[j]!.y-speed[i]!.y)*e.nx-(speed[j]!.x-speed[i]!.x)*e.ny);
        if (s < -eps || s > len+eps) continue;
        if (Math.abs(time-step) <= eps && (end[k] === end[i] || end[k] === end[j])) continue;
        return collision(i,k);
      }
      if (last || gone[i] || gone[(i+n-1)%n]) e.left.push(end[i]!);
      if (last || gone[i] || gone[j]) e.right.push(end[j]!);
    }
    active = active.filter((_,i) => !gone[i]);
    points = end.filter((_,i) => !gone[i]);
    offset = last ? run : offset+step;
  }
  const base: Ring = points.map(([x,y]) => [x,y]);
  if (base.length < 3 || ringArea(base)*ringArea(ring) <= 0) return null;
  const walls = faces.map(f => [...new Set([...f.left,...f.right.reverse()])]);
  return { base, walls };
}

import type { Bounds2, Region, Ring, Vec2 } from '@charm-studio/contours';
import type { Sheet } from './model';

export type Obstacle = { box: Bounds2; regions: Region[]; spacing: number };

export function rotate(angle: number) {
  const r = angle*Math.PI/180, c = Math.cos(r), s = Math.sin(r);
  return ([x,y]: Vec2): Vec2 => [x*c-y*s,x*s+y*c];
}

function contains(r: Ring, x: number, y: number) {
  let inside = false;
  for (let i = 0,j = r.length-1; i < r.length; j = i++) {
    const a = r[i]!, b = r[j]!;
    if ((a[1] > y) !== (b[1] > y) && x < a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1])) inside = !inside;
  }
  return inside;
}

// Both inputs are solid outer rings. Translate during the test to avoid allocating
// a polygon for every rejected candidate. The final placement also goes through Clipper.
function overlaps(a: Ring,b: Ring,x: number,y: number) {
  if (contains(a,b[0]![0]-x,b[0]![1]-y) || contains(b,a[0]![0]+x,a[0]![1]+y)) return true;
  for (let i = 0; i < a.length; i++) {
    const u = a[i]!, v = a[(i+1)%a.length]!;
    const ax = u[0]+x, ay = u[1]+y, bx = v[0]+x, by = v[1]+y;
    for (let j = 0; j < b.length; j++) {
      const c = b[j]!, d = b[(j+1)%b.length]!;
      if (Math.max(ax,bx) < Math.min(c[0],d[0]) || Math.min(ax,bx) > Math.max(c[0],d[0])
        || Math.max(ay,by) < Math.min(c[1],d[1]) || Math.min(ay,by) > Math.max(c[1],d[1])) continue;
      const f = (bx-ax)*(c[1]-ay)-(by-ay)*(c[0]-ax);
      const g = (bx-ax)*(d[1]-ay)-(by-ay)*(d[0]-ax);
      const h = (d[0]-c[0])*(ay-c[1])-(d[1]-c[1])*(ax-c[0]);
      const k = (d[0]-c[0])*(by-c[1])-(d[1]-c[1])*(bx-c[0]);
      if (f*g <= 0 && h*k <= 0) return true;
    }
  }
  return false;
}

function candidates(min: number,max: number,anchors: number[]) {
  const values = new Set([min,max,...anchors.filter(v => v >= min && v <= max)]);
  const step = Math.max(1,(max-min)/100);
  for (let v = min+step; v < max; v += step) values.add(v);
  return [...values].sort((a,b) => a-b);
}

export function findPosition(regions: Region[],box: Bounds2,sheet: Sheet,obstacles: Omit<Obstacle,'spacing'>[]) {
  const { min: [l,t],max: [r,b] } = box;
  const w = r-l, h = b-t, m = sheet.margin;
  const right = sheet.width-m-w, bottom = sheet.height-m-h;
  if (right < m-1e-8 || bottom < m-1e-8) return;
  const xs = candidates(m,Math.max(m,right),obstacles.map(o => o.box.max[0]));
  const ys = candidates(m,Math.max(m,bottom),obstacles.map(o => o.box.max[1]));
  for (const top of ys) for (const left of xs) {
    const x = left-l, y = top-t;
    const blocked = obstacles.some(({ box: other,regions: occupied }) => {
      if (left >= other.max[0] || top >= other.max[1] || left+w <= other.min[0] || top+h <= other.min[1]) return false;
      return regions.some(a => occupied.some(b => overlaps(a.outer,b.outer,x,y)));
    });
    if (!blocked) return { x,y };
  }
}

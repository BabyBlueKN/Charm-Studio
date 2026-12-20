import * as Comlink from 'comlink';
import { mat4, type Vec3 } from '@charm-studio/core';
import { wayChoices, type WayGoal } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { rotationOnto, turnedDown } from './wayUp';
import { transformToMatrix, type Transform } from '@charm-studio/document';

// Orthographic view from above the front right. Paint rear triangles first.
async function picture(positions: Float32Array, indices: Uint32Array, down: Vec3) {
  const canvas = new OffscreenCanvas(180, 144);
  const ctx = canvas.getContext('2d')!;
  const r = rotationOnto(down, [0, 0, -1]);
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  const points: Vec3[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = mat4.transformPoint(r, [positions[i]!, positions[i+1]!, positions[i+2]!]);
    const u = .8*x + .6*y, v = .3*x - .4*y - Math.sqrt(.75)*z;
    points.push([u, v, Math.sqrt(.75)*(.6*x - .8*y) + .5*z]);
    left = Math.min(left,u);
    right = Math.max(right,u);
    top = Math.min(top,v);
    bottom = Math.max(bottom,v);
  }
  const scale = Math.min(166/(right-left), 130/(bottom-top));
  ctx.translate(90,72);
  ctx.scale(scale,scale);
  ctx.translate(-(left+right)/2,-(top+bottom)/2);
  const point = (i: number) => points[indices[i]!]!;
  const depth = (i: number) => point(i)[2]+point(i+1)[2]+point(i+2)[2];
  const faces = Array.from({ length: indices.length/3 }, (_, i) => i*3);
  faces.sort((a,b) => depth(a)-depth(b));
  for (const i of faces) {
    const a = point(i), b = point(i+1), c = point(i+2);
    const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
    const vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
    if (nz >= 0) continue;
    const light = (.35*nx+.75*ny-.45*nz)/Math.hypot(nx,ny,nz);
    ctx.fillStyle = ctx.strokeStyle = 'hsl(204 62% ' + (48+30*light) + '%)';
    ctx.lineWidth = .65/scale;
    ctx.beginPath();
    ctx.moveTo(a[0],a[1]);
    ctx.lineTo(b[0],b[1]);
    ctx.lineTo(c[0],c[1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  const blob = await canvas.convertToBlob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const api = {
  async choices(positions: Float32Array, indices: Uint32Array, transform: Transform, goal: WayGoal) {
    const world = typeof goal === 'object' ? { force: mat4.transformDirection(transformToMatrix(transform), goal.force) } : goal;
    const result = wayChoices({ positions, indices }, splitterDefaults.wayUp, world);
    const picks = await Promise.all(result.picks.map(async p => ({
      ...p, image: await picture(positions, indices, p.down), transform: turnedDown(transform, p.down, positions),
    })));
    return { ...result, picks };
  },
};

Comlink.expose(api);
export type WayUpApi = typeof api;

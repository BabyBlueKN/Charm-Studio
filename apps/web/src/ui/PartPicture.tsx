/**
 * A small picture of one part, drawn from its display mesh (W-16d). For looking at only: sizes and
 * files always come from the exact geometry. Drawn after the page is on screen, in software, so it
 * needs no second WebGL context.
 */
import { useEffect, useRef } from 'react';
import type { MeshData } from '@charm-studio/kernel/browser';

const W = 220;
const H = 150;
/** Drawn at twice the size and scaled down by the browser, for smooth edges. */
const SCALE = 2;
const AZIMUTH = (-28 * Math.PI) / 180;
const ELEVATION = (48 * Math.PI) / 180;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [150, 160, 175];
};

/** Shaded orthographic picture of a mesh, seen from the front and above, with a depth buffer. */
export function drawPart(mesh: Pick<MeshData, 'positions' | 'indices'>, colour: string, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const { positions: p, indices: ix } = mesh;
  const n = p.length / 3;
  const ca = Math.cos(AZIMUTH), sa = Math.sin(AZIMUTH), ce = Math.cos(ELEVATION), se = Math.sin(ELEVATION);
  // View axes: x to the right, y up, z towards the viewer.
  const v = new Float32Array(n * 3);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = p[i * 3]!, y = p[i * 3 + 1]!, z = p[i * 3 + 2]!;
    const away = -x * sa + y * ca;
    const vx = x * ca + y * sa, vy = z * ce + away * se;
    v[i * 3] = vx;
    v[i * 3 + 1] = vy;
    v[i * 3 + 2] = z * se - away * ce;
    if (vx < x0) x0 = vx;
    if (vx > x1) x1 = vx;
    if (vy < y0) y0 = vy;
    if (vy > y1) y1 = vy;
  }
  const out = new Uint8ClampedArray(w * h * 4);
  if (!n || !ix.length) return out;
  const k = 0.88 * Math.min(w / Math.max(x1 - x0, 1e-6), h / Math.max(y1 - y0, 1e-6));
  const ox = w / 2 - (k * (x0 + x1)) / 2, oy = h / 2 + (k * (y0 + y1)) / 2;
  const depth = new Float32Array(w * h).fill(-Infinity);
  const [r, g, b] = rgb(colour);
  for (let t = 0; t < ix.length; t += 3) {
    const i = ix[t]! * 3, j = ix[t + 1]! * 3, l = ix[t + 2]! * 3;
    const ax = v[i]! * k + ox, ay = oy - v[i + 1]! * k, az = v[i + 2]!;
    const bx = v[j]! * k + ox, by = oy - v[j + 1]! * k, bz = v[j + 2]!;
    const cx = v[l]! * k + ox, cy = oy - v[l + 1]! * k, cz = v[l + 2]!;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    // Triangles turned away from the viewer are behind the part itself.
    if (area >= 0) continue;
    const ux = (v[j]! - v[i]!), uy = (v[j + 1]! - v[i + 1]!), uz = bz - az;
    const wx = (v[l]! - v[i]!), wy = (v[l + 1]! - v[i + 1]!), wz = cz - az;
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    // Light from the upper left, with enough left over to keep every side readable.
    const lit = 0.5 + 0.62 * Math.max(0, -0.42 * nx + 0.62 * ny + 0.66 * nz);
    const yTop = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), yEnd = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    const xLeft = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), xEnd = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    for (let y = yTop; y <= yEnd; y++) {
      for (let x = xLeft; x <= xEnd; x++) {
        const px = x + 0.5, py = y + 0.5;
        const e0 = (bx - ax) * (py - ay) - (px - ax) * (by - ay);
        const e1 = (cx - bx) * (py - by) - (px - bx) * (cy - by);
        const e2 = area - e0 - e1;
        if (e0 > 0 || e1 > 0 || e2 > 0) continue;
        const z = (e1 * az + e2 * bz + e0 * cz) / area;
        const at = y * w + x;
        if (z <= depth[at]!) continue;
        depth[at] = z;
        const o = at * 4;
        out[o] = r * lit;
        out[o + 1] = g * lit;
        out[o + 2] = b * lit;
        out[o + 3] = 255;
      }
    }
  }
  return out;
}

export function PartPicture({ mesh, colour, label }: { mesh: MeshData | undefined; colour: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !mesh) return;
    // After the page has been painted: opening it never waits for the pictures.
    const t = setTimeout(() => {
      const w = W * SCALE, h = H * SCALE;
      c.getContext('2d')?.putImageData(new ImageData(drawPart(mesh, colour, w, h), w, h), 0, 0);
      c.dataset.drawn = 'true';
    }, 0);
    return () => clearTimeout(t);
  }, [mesh, colour]);
  return <canvas ref={ref} className="part-picture" width={W * SCALE} height={H * SCALE} role="img" aria-label={label} />;
}

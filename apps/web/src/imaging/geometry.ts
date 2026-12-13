/**
 * Offline geometric correction of a picture before tracing (assignment §4): manual 4-point
 * perspective correction and orientation (quarter turns, mirroring). Pure and deterministic; runs in
 * a worker. Pixel coordinates: x right, y down, pixel centres at +0.5.
 */
import type { Raster, Vec2 } from '@charm-studio/contours';

/** 3×3 homography, row-major: [x', y', w'] = H · [x, y, 1]. */
export type Homography = [number, number, number, number, number, number, number, number, number];

/** Solve A·x = b (n×n) by Gaussian elimination with partial pivoting. Throws when singular. */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length, m = a.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r;
    if (Math.abs(m[p]![c]!) < 1e-12) throw new Error('The four corners must form a proper quadrilateral (no three in a line)');
    [m[c], m[p]] = [m[p]!, m[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]! / m[c]![c]!;
      for (let k = c; k <= n; k++) m[r]![k]! -= f * m[c]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** Homography mapping the four `from` points onto the four `to` points (in order). */
export function homography(from: readonly Vec2[], to: readonly Vec2[]): Homography {
  if (from.length !== 4 || to.length !== 4) throw new Error('Perspective correction needs exactly four corners');
  const a: number[][] = [], b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i]!, [u, v] = to[i]!;
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solve(a, b);
  return [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1];
}

export function applyHomography(h: Homography, [x, y]: Vec2): Vec2 {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

/** True when the four corners, in order, form a proper (non-degenerate) convex quadrilateral. */
export function convex(q: readonly Vec2[]): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!, b = q[(i + 1) % 4]!, c = q[(i + 2) % 4]!;
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-9) return false;
    if (sign && Math.sign(z) !== sign) return false;
    sign = Math.sign(z);
  }
  return true;
}

/** Bilinear RGBA sample at a continuous pixel position; outside the picture is transparent. */
function sample(img: Raster, x: number, y: number, out: Uint8ClampedArray, o: number): void {
  const fx = x - 0.5, fy = y - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const acc = [0, 0, 0, 0];
  for (const [dx, dy, w] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]] as const) {
    if (w === 0) continue;
    const px = x0 + dx, py = y0 + dy;
    if (px < 0 || py < 0 || px >= img.width || py >= img.height) continue;
    const i = (py * img.width + px) * 4, a = img.data[i + 3]! * w;
    // Premultiplied so transparent neighbours do not darken edges.
    acc[0]! += img.data[i]! * a; acc[1]! += img.data[i + 1]! * a; acc[2]! += img.data[i + 2]! * a; acc[3]! += a;
  }
  out[o + 3] = acc[3]!;
  if (acc[3]! > 0) for (let k = 0; k < 3; k++) out[o + k] = acc[k]! / acc[3]!;
}

/**
 * Rectify the quadrilateral `corners` (source pixels, order: top-left, top-right, bottom-right,
 * bottom-left of the artwork as it should read) into an upright `width` × `height` picture.
 */
export function rectify(img: Raster, corners: readonly Vec2[], width: number, height: number): Raster {
  if (!(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 && width * height <= 16e6))
    throw new Error('The corrected picture size is invalid');
  if (corners.length !== 4 || !convex(corners)) throw new Error('Place the four corners as a convex shape, in order around the artwork');
  // Inverse map: output pixel centre → source position.
  const h = homography([[0, 0], [width, 0], [width, height], [0, height]], corners);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [sx, sy] = applyHomography(h, [x + 0.5, y + 0.5]);
      sample(img, sx, sy, data, (y * width + x) * 4);
    }
  return { width, height, data };
}

/** Output size that keeps the quad's average edge lengths (a reasonable default for the dialog). */
export function naturalSize(corners: readonly Vec2[]): { width: number; height: number } {
  const d = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [tl, tr, br, bl] = corners as [Vec2, Vec2, Vec2, Vec2];
  return { width: Math.max(1, Math.round((d(tl, tr) + d(bl, br)) / 2)), height: Math.max(1, Math.round((d(tl, bl) + d(tr, br)) / 2)) };
}

/** Rotate clockwise by `quarterTurns` × 90° and optionally mirror horizontally (after rotation). Exact, no resampling. */
export function orient(img: Raster, quarterTurns: number, mirror = false): Raster {
  const q = ((Math.round(quarterTurns) % 4) + 4) % 4;
  const w = q % 2 ? img.height : img.width, h = q % 2 ? img.width : img.height;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      let u = x, v = y;
      if (q === 1) { u = img.height - 1 - y; v = x; }
      else if (q === 2) { u = img.width - 1 - x; v = img.height - 1 - y; }
      else if (q === 3) { u = y; v = img.width - 1 - x; }
      if (mirror) u = w - 1 - u;
      const s = (y * img.width + x) * 4, o = (v * w + u) * 4;
      for (let k = 0; k < 4; k++) data[o + k] = img.data[s + k]!;
    }
  return { width: w, height: h, data };
}

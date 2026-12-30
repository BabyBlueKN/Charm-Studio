/**
 * The foot under a figure that is printed tilted (brief 70, point 9). Tilted, a figure stands on the edge of its dress, a few mm2. So a body of our own goes under the face it stands on when it is upright, up to
 * a small gap, and reaches out over the plate as far as the weight above it needs. It is printed in the filament of the figure and only touches it. Sizes: `tiltDefaults`. Nothing of it is proven by a print.
 */
import { WEAK_BODY } from './cradle';
import { boundsOf, farFrom, holdOf, type HoldRules } from './hold';
import type { Mesh, PartInput } from './writer';

type V3 = [number, number, number];
type Shape = Pick<Mesh, 'positions' | 'indices'>;
export interface TiltRules {
  sole: { flatMm: number; leastMm2: number; leastDeg: number; mostDeg: number; deepMm: number; leastDown: number; alike: number };
  foot: { lever: number; cellMm: number; sheetMm: number; rise: number; mostMm: number; clearMm: number; leastMm: number; ringMm: number; reachMm: number; spare: number; again: number; tries: number };
}
/** The face a figure stands on when it is upright, as it lies now. `deg`: how far from flat on the plate. `on`: 1 for each triangle of it, also where it is a little hollow. */
export interface Sole { down: V3; deg: number; mm2: number; on: Uint8Array }

/** The largest flat face on the outside that looks down, more or less. Null: there is none. */
export function soleOf({ positions: p, indices: t }: Shape, r: TiltRules['sole']): Sole | null {
  const n = t.length / 3, N = new Float32Array(3 * n), mm2 = new Float32Array(n), least = Math.cos(((r.mostDeg + 5) * Math.PI) / 180), alike = new Map<string, V3>();
  for (let q = 0; q < n; q++) {
    const [a, b, c] = [3 * t[3 * q]!, 3 * t[3 * q + 1]!, 3 * t[3 * q + 2]!] as V3, u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as V3, v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as V3, w: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...w);
    if (!l) continue;
    mm2[q] = l / 2;
    for (let k = 0; k < 3; k++) N[3 * q + k] = w[k]! / l;
    if (-w[2] / l < least) continue;
    const key = `${Math.round((20 * w[0]) / l)} ${Math.round((20 * w[1]) / l)}`, sum = alike.get(key) ?? alike.set(key, [0, 0, 0]).get(key)!;
    for (let k = 0; k < 3; k++) sum[k]! += w[k]! / 2;
  }
  let best: { down: V3; mm2: number; far: number } | null = null;
  const facing = (q: number, d: V3): number => N[3 * q]! * d[0] + N[3 * q + 1]! * d[1] + N[3 * q + 2]! * d[2], deep = (q: number, d: V3): number => [0, 1, 2].reduce((s, k) => s + p[3 * t[3 * q + k]!]! * d[0] + p[3 * t[3 * q + k]! + 1]! * d[1] + p[3 * t[3 * q + k]! + 2]! * d[2], 0) / 3;
  for (const sum of [...alike.values()].sort((a, b) => Math.hypot(...b) - Math.hypot(...a)).slice(0, 8)) {
    let l = Math.hypot(...sum), down = sum.map((v) => v / l) as V3;
    // Once more with all that looks the same way: the first guess is as coarse as its squares.
    const near: V3 = [0, 0, 0];
    for (let q = 0; q < n; q++) if (facing(q, down) > r.alike) for (let k = 0; k < 3; k++) near[k]! += mm2[q]! * N[3 * q + k]!;
    l = Math.hypot(...near);
    if (l) down = near.map((v) => v / l) as V3;
    let far = -Infinity, area = 0;
    for (let i = 0; i < p.length; i += 3) far = Math.max(far, p[i]! * down[0] + p[i + 1]! * down[1] + p[i + 2]! * down[2]);
    for (let q = 0; q < n; q++) if (facing(q, down) > r.alike && far - deep(q, down) < r.flatMm) area += mm2[q]!;
    if (area >= r.leastMm2 && area > (best?.mm2 ?? 0)) best = { down, mm2: area, far };
  }
  if (!best) return null;
  const { down, far } = best, on = Uint8Array.from({ length: n }, (_, q) => Number(facing(q, down) > r.leastDown && far - deep(q, down) < r.deepMm));
  return { down, deg: (Math.acos(Math.min(1, -down[2])) * 180) / Math.PI, mm2: best.mm2, on };
}

/** `lever`: as `Hold.lever`, on this foot alone and with nothing but the figure weighing. `held`: the triangles above it. `reachMm`: how far it comes out from under the face, at most. */
export interface TiltFoot { part: PartInput; lever: number; held: number[]; reachMm: number; deg: number; mm3: number }
/** The middle of the weight, seen from above. */
function weightOf({ positions: p, indices: t }: Shape): [number, number] {
  let sum = 0, x = 0, y = 0;
  const [ox, oy, oz] = [p[0]!, p[1]!, p[2]!];
  for (let q = 0; q < t.length; q += 3) {
    const [a, b, c] = [3 * t[q]!, 3 * t[q + 1]!, 3 * t[q + 2]!] as V3, A = [p[a]! - ox, p[a + 1]! - oy, p[a + 2]! - oz] as V3, B = [p[b]! - ox, p[b + 1]! - oy, p[b + 2]! - oz] as V3, C = [p[c]! - ox, p[c + 1]! - oy, p[c + 2]! - oz] as V3;
    const v = A[0] * (B[1] * C[2] - B[2] * C[1]) + A[1] * (B[2] * C[0] - B[0] * C[2]) + A[2] * (B[0] * C[1] - B[1] * C[0]);
    sum += v; x += (v * (A[0] + B[0] + C[0])) / 4; y += (v * (A[1] + B[1] + C[1])) / 4;
  }
  return sum ? [ox + x / sum, oy + y / sum] : [ox, oy];
}
/** `gapMm`: the empty layers between the two. `known`: the face it stands on when it is upright, where that was looked for already. Null: it lies flat, has no flat face to stand on, or there is no room for a foot. */
export function tiltFootFor(part: Mesh & { filament: number; paint?: ArrayLike<number>; name?: string }, gapMm: number, r: TiltRules, hold: HoldRules, known?: Pick<Sole, 'deg' | 'on'>): TiltFoot | null {
  const F = r.foot, { positions: p, indices: t } = part, sole = known ?? soleOf(part, r.sole);
  if (!sole || sole.deg < r.sole.leastDeg || sole.deg > r.sole.mostDeg) return null;
  const { lo, hi } = boundsOf([part]), z0 = lo[2]!, high = hi[2]! - z0, h = F.cellMm, out = F.reachMm + 3 * h, x0 = lo[0]! - out, y0 = lo[1]! - out, nx = Math.ceil((hi[0]! + out - x0) / h), ny = Math.ceil((hi[1]! + out - y0) / h), size = nx * ny;
  // The lowest face over each square, and whose it is.
  const under = new Float32Array(size).fill(Infinity), whose = new Int32Array(size).fill(-1);
  for (let q = 0; q < t.length / 3; q++) {
    const [a, b, c] = [3 * t[3 * q]!, 3 * t[3 * q + 1]!, 3 * t[3 * q + 2]!] as V3, [ax, ay, bx, by, cx, cy] = [p[a]! - x0, p[a + 1]! - y0, p[b]! - x0, p[b + 1]! - y0, p[c]! - x0, p[c + 1]! - y0] as const, A = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    // Only what looks down can be the lowest.
    if (A > -1e-12) continue;
    for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy) / h - 0.5)); j <= Math.min(ny - 1, Math.floor(Math.max(ay, by, cy) / h - 0.5)); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx) / h - 0.5)); i <= Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx) / h - 0.5)); i++) {
      const x = (i + 0.5) * h - ax, y = (j + 0.5) * h - ay, v = (x * (cy - ay) - (cx - ax) * y) / A, w = ((bx - ax) * y - x * (by - ay)) / A;
      if (v < -1e-6 || w < -1e-6 || v + w > 1 + 1e-6) continue;
      const z = p[a + 2]! + v * (p[b + 2]! - p[a + 2]!) + w * (p[c + 2]! - p[a + 2]!) - z0;
      if (z < under[j * nx + i]!) { under[j * nx + i] = z; whose[j * nx + i] = q; }
    }
  }
  const round = [-nx - 1, -nx, -nx + 1, -1, 0, 1, nx - 1, nx, nx + 1], inner = (c: number): boolean => c % nx > 0 && c % nx < nx - 1 && c >= nx && c < size - nx, least = (c: number): number => round.reduce((m, d) => Math.min(m, under[c + d]!), Infinity);
  // A little in from the edge of the face, which is seen.
  const below = Uint8Array.from({ length: size }, (_, c) => Number(inner(c) && round.every((d) => whose[c + d]! >= 0 && sole.on[whose[c + d]!])));
  if (!below.some(Boolean)) return null;
  // How far each square is from there. A ring all round joins what comes out behind with the rest, past the edge that is on the plate.
  const away = farFrom((c) => !!below[c], { x0, y0, w: nx, h: ny, cell: h }), [wx, wy] = weightOf(part), paint = new Map<number, number>();
  for (let c = 0; c < size; c++) if (below[c]) { const f = part.paint?.[whose[c]!] || part.filament; paint.set(f, (paint.get(f) ?? 0) + 1); }
  const filament = [...paint].sort((a, b) => b[1] - a[1])[0]![0];
  for (let tries = 0, wide = (F.spare * high) / (2 * F.lever); tries < F.tries; tries++, wide *= F.again) {
    const top = new Float32Array(size), far = (c: number): number => Math.hypot(((c % nx) + 0.5) * h + x0 - wx, (Math.floor(c / nx) + 0.5) * h + y0 - wy);
    for (let c = 0; c < size; c++) {
      if (!inner(c)) continue;
      const inside = Math.max(wide - far(c), F.ringMm - away[c]!), low = least(c), z = below[c] ? low - gapMm : inside > 0 ? Math.min(F.sheetMm + F.rise * inside, F.mostMm, low - F.clearMm) : 0;
      if (z >= F.leastMm) top[c] = z;
    }
    const kept = oneBody(top, nx);
    if (!kept) return null;
    let reachMm = 0, mm3 = 0;
    for (let c = 0; c < size; c++) if (top[c]) { mm3 += top[c]! * h * h; reachMm = Math.max(reachMm, away[c]!); }
    if (reachMm > F.reachMm) return null;
    const mesh = bodyOf(top, nx, ny, h, x0, y0, z0), lever = holdOf([part, mesh], { brimMm: 0, foot: false }, hold, false, 1).lever;
    if (lever > F.lever && tries < F.tries - 1) continue;
    const held = new Set<number>();
    for (let c = 0; c < size; c++) if (below[c] && top[c]) held.add(whose[c]!);
    for (let q = 0; q < sole.on.length; q++) if (sole.on[q]) held.add(q);
    return { part: { name: `${part.name ?? 'Part'}, foot`, filament, settings: { ...WEAK_BODY }, mesh }, lever, held: [...held], reachMm, deg: sole.deg, mm3 };
  }
  return null;
}
/** Only the largest piece stays, and no squares that meet at a corner alone, as four walls would share that edge. False: nothing is left. */
function oneBody(top: Float32Array, nx: number): boolean {
  for (let again = true; again;) {
    again = false;
    for (let c = 0; c < top.length - nx - 1; c++) {
      const [a, b, d, e] = [top[c]!, top[c + 1]!, top[c + nx]!, top[c + nx + 1]!];
      if (a && e && !b && !d) { top[c] = 0; again = true; }
      if (b && d && !a && !e) { top[c + 1] = 0; again = true; }
    }
  }
  const of = new Int32Array(top.length), sizes = [0];
  for (let s = 0; s < top.length; s++) {
    if (!top[s] || of[s]) continue;
    const id = sizes.length, list = [s];
    of[s] = id;
    for (let k = 0; k < list.length; k++) for (const d of [-1, 1, -nx, nx]) { const c = list[k]! + d; if (top[c] && !of[c]) { of[c] = id; list.push(c); } }
    sizes.push(list.length);
  }
  const largest = sizes.indexOf(Math.max(...sizes));
  for (let c = 0; c < top.length; c++) if (of[c] !== largest) top[c] = 0;
  return largest > 0;
}
/** The squares as a closed body from the plate up, each corner as high as the lowest square beside it. */
function bodyOf(top: Float32Array, nx: number, ny: number, h: number, x0: number, y0: number, z0: number): Shape {
  const positions: number[] = [], indices: number[] = [], ids = new Map<number, number>();
  const corner = (i: number, j: number): number => {
    const key = j * (nx + 1) + i, known = ids.get(key);
    if (known !== undefined) return known;
    const z = Math.min(...[[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].flatMap(([a, b]) => top[b! * nx + a!] || [])), id = positions.length / 3;
    positions.push(x0 + i * h, y0 + j * h, z0, x0 + i * h, y0 + j * h, z0 + z);
    ids.set(key, id);
    return id;
  };
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = j * nx + i;
    if (!top[s]) continue;
    const a = corner(i, j), b = corner(i + 1, j), c = corner(i + 1, j + 1), d = corner(i, j + 1), wall = (u: number, v: number): void => void indices.push(u, v, v + 1, u, v + 1, u + 1);
    indices.push(a, c, b, a, d, c, a + 1, b + 1, c + 1, a + 1, c + 1, d + 1);
    if (!top[s - nx]) wall(a, b);
    if (!top[s + 1]) wall(b, c);
    if (!top[s + nx]) wall(c, d);
    if (!top[s - 1]) wall(d, a);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

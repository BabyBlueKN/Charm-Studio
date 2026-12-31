/**
 * The closed lid below a real part: the kind of support of ours that came off best and left the cleanest underside in the second support test
 * (`belowDefaults`, packages/defaults). A block from the plate up to ONE EMPTY LAYER below every face that hangs, with an ironed top; it touches the
 * part nowhere, so the part is lifted off it.
 * - One empty layer, whatever the layers are. The lid ends one layer height and a hair below the lowest skin near it. Layers lie one height apart, so
 *   between the last layer of the lid and the first of the part there is exactly one, wherever the layers happen to begin. A hair more, so that a
 *   flat face that lies exactly on a layer does not get none.
 * - Only from the plate. What hangs over the part itself has nothing below it (`leftMm2`): that is said, and no other support is made for it here.
 * - It stands by itself (belowStand.ts): a tall narrow post gets a flat foot or a tie to a wider piece.
 * Tested on made-up shapes and read from sliced layers. Printed so far: the test samples, not a lid made by this file.
 */
import { ceiling, lidMesh, lidTops, type BelowRules, type Skin } from './below';
import { steadied, type StandRules } from './belowStand';
import { boundsOf } from './hold';
import { RedArea } from './redArea';
import type { Mesh } from './writer';

export interface LidRules extends BelowRules {
  cellMm: number;
  /** A face nearer to flat than this hangs; lower than `fromMm` above the plate it needs nothing. */
  hangDeg: number; fromMm: number;
  /** Nothing stands nearer than this, seen from above, to what was painted against support. */
  redMm: number;
  /** More than a layer by this: a face that lies exactly on a layer keeps its empty layer too. */
  hairMm: number;
  /** Less than this that hangs is not worth a lid; a triangle counts as held with this share of it over the lid. */
  leastMm2: number; leastHeld: number;
  stand: StandRules;
}
export interface LidWish {
  /** The layers the part is printed with, and its first one. */
  layerMm: number; firstMm: number;
  /** Only these triangles are asked for; without: all. */
  wanted?: (q: number) => boolean;
  /** The triangles that nothing may stand below. */
  red?: (q: number) => boolean;
}
export interface LidMade {
  mesh: Mesh;
  mm3: number;
  /** What it takes of the plate, mm². */
  footMm2: number;
  /** Of what hangs, seen from the plate, and of that what lies over the lid, mm². */
  hangMm2: number; heldMm2: number;
  /** The triangles that lie over the lid, all but a little of each; and of all that hangs, also over the part itself, what does not, mm². */
  held: number[]; leftMm2: number;
  highMm: number;
  /** The area of its sides, every step of its top counted: the line round it follows them, and most of its time goes there. */
  sideMm2: number;
  /** How its worst piece stands: height against narrow width (belowStand.ts). */
  lever: number;
  ties: number; feet: number;
  /** The underside of the part and the top of the lid on one grid, heights above the lowest point of the part: to read the sliced layers against (belowRead.ts). */
  drawn: Skin & { top: Float32Array };
}

/** The underside of a part on a grid, with what of it hangs. */
function skinOf({ positions: p, indices: t }: Mesh, wish: LidWish, r: LidRules): Skin & { lowest: Float32Array; hangs: Uint8Array; low: number; over: (q: number, each: (k: number, z: number) => void) => void } {
  const { lo, hi } = boundsOf([{ positions: p }]), c = r.cellMm, x0 = lo[0]! - 2 * c, y0 = lo[1]! - 2 * c, nx = Math.ceil((hi[0]! - x0) / c) + 3, ny = Math.ceil((hi[1]! - y0) / c) + 3, low = lo[2]!;
  const lowest = new Float32Array(nx * ny).fill(Infinity), hangs = new Uint8Array(nx * ny), deep = -Math.cos((r.hangDeg * Math.PI) / 180);
  /** Calls for each cell that a triangle covers seen from above, with its height there above the plate. */
  const over = (q: number, each: (k: number, z: number) => void): void => {
    const a = 3 * t[3 * q]!, b = 3 * t[3 * q + 1]!, d = 3 * t[3 * q + 2]!, ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!, ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - az, vx = p[d]! - ax, vy = p[d + 1]! - ay, vz = p[d + 2]! - az, n = ux * vy - uy * vx;
    if (Math.abs(n) < 1e-12) return;
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + ux, ax + vx) - x0) / c)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, ax + ux, ax + vx) - x0) / c)), j0 = Math.max(0, Math.floor((Math.min(ay, ay + uy, ay + vy) - y0) / c)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, ay + uy, ay + vy) - y0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + i * c - ax, y = y0 + j * c - ay, u = (x * vy - y * vx) / n, v = (ux * y - uy * x) / n;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) each(j * nx + i, az + u * uz + v * vz - low);
    }
  };
  for (let q = 0; q < t.length / 3; q++) {
    const a = 3 * t[3 * q]!, b = 3 * t[3 * q + 1]!, d = 3 * t[3 * q + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[d]! - p[a]!, vy = p[d + 1]! - p[a + 1]!, vz = p[d + 2]! - p[a + 2]!, n = ux * vy - uy * vx;
    // Seen from the plate only what looks down is lowest.
    if (n >= -1e-9) continue;
    const l = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, n), hang = n / l < deep && (wish.wanted?.(q) ?? true);
    over(q, (k, z) => { if (z < lowest[k]! - 1e-6) { lowest[k] = z; hangs[k] = Number(hang && z > r.fromMm); } });
  }
  return { x0, y0, nx, ny, cellMm: c, lowest, hangs, low, over };
}

/** The lid for all of a part that hangs, or null where there is too little of it or no room. The part lies as it is printed; its lowest point is on the plate. */
export function lidFor(part: Mesh, wish: LidWish, r: LidRules): LidMade | null {
  const s = skinOf(part, wish, r), { nx, ny, cellMm: c } = s, n = nx * ny, p = part.positions, t = part.indices;
  if (wish.red) {
    // Where the part is seen at all within a step, the highest of it: a stroke in a narrow gap counts as seen.
    const seen = (x: number, y: number): number => { const i = Math.round((x - s.x0) / c), j = Math.round((y - s.y0) / c); let z = -Infinity; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) z = Math.max(z, s.lowest[(j + b) * nx + i + a] ?? Infinity); return z + s.low; };
    const red = new RedArea(part, wish.red, seen);
    if (red.pieces.length) for (let k = 0; k < n; k++) if (s.hangs[k] && red.near(s.x0 + (k % nx) * c, s.y0 + Math.floor(k / nx) * c, r.redMm)) s.hangs[k] = 0;
  }
  let hang = 0;
  for (let k = 0; k < n; k++) hang += s.hangs[k]!;
  if (hang * c * c < r.leastMm2) return null;
  // Below the second layer the layers are not one height apart: nothing so low.
  const gap = wish.layerMm + r.hairMm, least = Math.max(r.lid.leastMm, wish.firstMm + wish.layerMm / 2 + r.hairMm), rules = { ...r, gapMm: gap, lid: { ...r.lid, leastMm: least } };
  const tops = lidTops(s, s.hangs, rules), cols = new Float32Array(n);
  for (let k = 0; k < n; k++) cols[k] = Math.max(0, tops[k]!);
  // Ties and feet keep half their width more from the part.
  const stood = steadied({ nx, ny, cellMm: c, top: cols, room: ceiling(s, gap, r.sideMm + r.stand.tie.thickMm / 2) }, r.stand), top = stood.top;
  let held = 0, high = 0, foot = 0;
  for (let k = 0; k < n; k++) { if (top[k]! > 0) { foot++; high = Math.max(high, top[k]!); } if (s.hangs[k] && tops[k]! > 0 && top[k]! > 0) held++; }
  if (!held) return null;
  let side = 0;
  const at = (i: number, j: number): number => (i < 0 || j < 0 || i >= nx || j >= ny ? 0 : Math.max(0, top[j * nx + i]!));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const a = at(i, j); side += (Math.abs(a - at(i - 1, j)) + Math.abs(a - at(i, j - 1))) * c; }
  const lid = lidMesh(s, Float32Array.from(top, (z) => (z > 0 ? z : -1))), positions = Float64Array.from(lid.mesh.positions);
  for (let i = 2; i < positions.length; i += 3) positions[i] = positions[i]! + s.low;
  // Of every triangle that hangs, how much lies over the lid: not what hangs higher up, over the part itself, which the lid never sees.
  const deep = -Math.cos((r.hangDeg * Math.PI) / 180), over: number[] = [];
  let leftMm2 = 0;
  for (let q = 0; q < t.length / 3; q++) {
    if (wish.wanted && !wish.wanted(q)) continue;
    const a = 3 * t[3 * q]!, b = 3 * t[3 * q + 1]!, d = 3 * t[3 * q + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[d]! - p[a]!, vy = p[d + 1]! - p[a + 1]!, vz = p[d + 2]! - p[a + 2]!;
    const nz = ux * vy - uy * vx, l = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz), mid = [0, 1, 2].map((k) => (p[a + k]! + p[b + k]! + p[d + k]!) / 3) as [number, number, number];
    if (!l || nz / l >= deep || mid[2] - s.low <= r.fromMm) continue;
    let all = 0, on = 0;
    const ask = (k: number, z: number): void => { all++; if (tops[k]! > 0 && top[k]! > 0 && Math.abs(s.lowest[k]! - z) < 1) on++; };
    s.over(q, ask);
    // Smaller than a cell.
    if (!all) ask(Math.min(ny - 1, Math.max(0, Math.round((mid[1] - s.y0) / c))) * nx + Math.min(nx - 1, Math.max(0, Math.round((mid[0] - s.x0) / c))), mid[2] - s.low);
    if (on >= r.leastHeld * all) over.push(q);
    leftMm2 += (l / 2) * (1 - on / all);
  }
  return { mesh: { positions, indices: Uint32Array.from(lid.mesh.indices) }, mm3: lid.mm3, footMm2: foot * c * c, hangMm2: hang * c * c, heldMm2: held * c * c, held: over, leftMm2, highMm: high, sideMm2: side, lever: stood.pieces[0]?.lever ?? 0, ties: stood.ties, feet: stood.feet, drawn: { x0: s.x0, y0: s.y0, nx, ny, cellMm: c, lowest: s.lowest, top: Float32Array.from(top, (z) => (z > 0 ? z : -1)) } };
}

/**
 * What a lid costs, said before the file is sliced. Measured on sliced lids (`r`, see `belowDefaults.cost`): its plastic is the line round it, the closed
 * layers below its top and a share of what it holds. Its time is the line round it, layer after layer: that line follows every step of its top, so the time
 * goes with the area of its sides and with how thin the layers are, and hardly with what fills it.
 */
export function lidCost(l: Pick<LidMade, 'mm3' | 'footMm2' | 'sideMm2'>, gramsPerCm3: number, layerMm: number, r: { fill: number; skinMm: number; wallMm: number; minPerM: number; minPerCm2: number }): { grams: number; minutes: number } {
  const cm3 = (l.sideMm2 * r.wallMm + l.footMm2 * r.skinMm + r.fill * l.mm3) / 1000;
  return { grams: cm3 * gramsPerCm3, minutes: (l.sideMm2 / layerMm / 1000) * r.minPerM + (l.footMm2 / 100) * r.minPerCm2 };
}

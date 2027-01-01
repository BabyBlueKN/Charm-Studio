/**
 * Cradles of our own (W-65): solid support from the plate up to just below the HIDDEN faces of a part, never against a face that shows, with thin necks that hold it and
 * end at the face: nothing is fused. The body is hollow, one line round (`WEAK_BODY`). Where skin that shows is in the way below, a buttress leans in from the plate beside the part. Every cradle gets a joined foot; the brim round it is a setting.
 * Only a part that would tip over all the same is also held where it shows (`seen`): by posts whose tips are a volume of their own that ends at the face (`TOUCHES`), so that
 * no line runs from one into the other. Such a contact may let go early: it never counts as holding (`sure`).
 * How large things are and why: `cradleDefaults`. NOT YET PROVEN BY A PRINT.
 */
import { boundsOf, joinedFoot, type HoldRules, type JoinedFoot } from './hold';
import type { FanCost } from './fan';
import { RedArea } from './redArea';
import type { Mesh, PartInput } from './writer';

/** What makes a volume of an object only touch the others: with another number of walls the slicer draws its outline by itself, so no line runs from one into the other. */
export const TOUCHES = { wall_loops: '3' } as const;
/**
 * The same for support of our own, and weak on purpose, so that it can be crushed by hand (owner, 2026-12-28): one line round it, never as many as the part, and nothing inside but in the one layer of its foot, which the walls stand on. A thin
 * rib is that one line: without `detect_thin_wall` it would be gone along twice, there and back. A body is hollow but for a thin lid, which the part needs to lie over, and few lines that carry the lid.
 */
export const WEAK = { wall_loops: '1', detect_thin_wall: '1', sparse_infill_density: '0%', top_shell_layers: '0', bottom_shell_layers: '1' } as const;
export const WEAK_BODY = { ...WEAK, sparse_infill_density: '10%', top_shell_layers: '2' } as const;

export interface CradleRules {
  /** Below what was painted against support nothing stands, nor nearer to it than this seen from above. */
  redMm: number;
  cellMm: number; gapMm: number; clearMm: number; besideMm: number; edgeMm: number; hangDeg: number; steepNz: number; leastMm: number; leastMm2: number; worthMm2: number; rimMm: number; leftMm2: number;
  neck: { mm: number; flatNz: number; everyMm: number; most: number; intoMm: number; belowMm: number; least: number };
  liftMm: number; footMm: number; lowerMm: number; leastHighMm: number; leastBodyMm: number; fromMm: number; postEndMm: number;
  taper: { fromMm: number; perMm: number; mostMm: number };
  seen: { offMm: number; postMm: number; borderMm: number; flatNz: number; most: number; apartMm: number; leastUpMm: number; slope: number; freeBelowMm: number };
  buttress: { reachMm: number; evenMm: number; overMm: number; splitMm: number; halfMm: number; widerPerMm: number; tipMm: number; steep: number; leanDeg: number; leastTouchMm2: number; leastFootMm2: number; ways: number; most: number };
}
export interface Cradled {
  /** So far above the plate the part is held; 0: it stands on the plate itself. The coordinates below are those of the part as it was given, so the foot reaches lower. */
  liftMm: number;
  parts: PartInput[];
  foot: JoinedFoot;
  necks: number;
  /** Contacts on faces that show. They only touch. */
  touches: number;
  /** Whether it stands without counting on those. */
  sure: boolean;
  buttresses: number;
  /** The hidden triangles that are held. */
  held: number[];
  /** Hidden faces that hang and are held, and that are left. */
  heldMm2: number;
  leftMm2: number;
  /** The nearest it comes to a face that shows, mm. */
  clearMm: number;
}
/** Support of our own for a part: whether it could be of use (`can`), and what there is. */
/**
 * How the brim was decided for a part with the smooth support below it. `one`: the part does not stand by its own foot, so one brim runs round part and
 * support and joins them; `clear`: it keeps clear of a face that shows and lies on the plate; `wider`: the part does stand by itself, but apart the two
 * would stand less wide than joined. `apart`: the part stands by itself, so nothing joins the
 * two; `own`: the part has a brim, clear of the support; `pieces`: so many pieces of the support have a brim of their own, clear of the part.
 */
export interface LidBrim { how: 'one' | 'apart'; clear?: true; /** That brim lies against less of the part's own foot than counts as a brim: it holds the support, hardly the part. */ bare?: true; wider?: true; own?: true; pieces?: number }
export interface CradleSaid { /** Support of ours can be made for it, the smooth one or another: it has a row to switch it on and off. */ can: boolean; /** The hollow support with small touches could be made: the only one of ours that holds a part that would tip over. */ cradle?: true; /** The slicer makes no support, so what ours does not reach has none. */ alone?: true; /** Nothing hidden hangs: only the thin rib against tipping is of use. */ only?: 'ribs'; /** Small, and flat on one side: it needs none lying on that. */ flat?: true; /** So small that support was very hard to take off a piece like it. */ small?: true; /** Some of it is painted against support, which ours keeps to. */ red?: true; asked: boolean; /** Ours was asked for, but nothing hidden hangs: it got a wide foot instead, or nothing. */ idle?: 'foot' | 'none'; /** The thin ribs that let go (fan.ts) were asked for: what they cost, or why there are none. */ fan?: FanCost & { points: number; /** What of it touches the part, mm². */ touchMm2: number; /** Bambu Studio supports what the ribs do not reach. */ slicerToo?: true; /** Not used: the slicer's support takes less, too little of what hangs could be reached, or one line would have to stand too high. */ not?: 'heavier' | 'no-room' | 'tall' };
  /** It leans, and there is no rib against tipping: that could only touch what shows, or it is painted red where the rib would hold. */ leans?: 'shows' | 'red'; /** One thin rib beside a part that leans, against tipping over, and at how many points it touches. Asked for with the ribs. */ stay?: { nubs: number; grams: number; footMm2: number; touchMm2: number }; made: (Pick<Cradled, 'necks' | 'touches' | 'sure' | 'buttresses' | 'liftMm'> & { /** Bambu Studio supports what is left. */ slicerToo: boolean }) | null;
  /** The closed lid (lidSupport.ts): what it costs, what of the area that hangs it lies below and what hangs with nothing below (mm²), and how its worst piece stands. `self`: made without being asked for. `not`: asked for, but there is none. `layers`: the layers of the part change in height, so the empty room is not one layer everywhere. `kind`: the closed block or the thin lid on thin walls, and `other` what the other one would cost. `offered`: it would add so much time that it is not made unless asked for. */
  lid?: { grams: number; minutes: number; footMm2: number; hangMm2: number; heldMm2: number; leftMm2: number; lever: number; self?: true; not?: 'no-room'; layers?: 'own'; kind?: 'lid' | 'legs'; other?: { grams: number; minutes: number }; offered?: true; /** How its brim was decided. */ brim?: LidBrim } }
type V3 = [number, number, number];
type Shape = Pick<Mesh, 'positions' | 'indices'>;

/** Of each triangle: how far its outside looks up (-1 is straight down), its area and its middle height. */
function looksOf({ positions: p, indices: t }: Shape): { nz: Float32Array; mm2: Float32Array; z: Float32Array } {
  const n = t.length / 3, nz = new Float32Array(n), mm2 = new Float32Array(n), z = new Float32Array(n);
  for (let q = 0; q < n; q++) {
    const a = 3 * t[3 * q]!, b = 3 * t[3 * q + 1]!, c = 3 * t[3 * q + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, w = ux * vy - uy * vx, l = Math.hypot(x, y, w);
    nz[q] = l ? w / l : 0;
    mm2[q] = l / 2;
    z[q] = (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3;
  }
  return { nz, mm2, z };
}
/** What is asked for: 1 for each triangle that counts. Those that hang free above the plate, mm². Of the hidden ones: whether a cradle is worth asking for. `onPlate`: with those that lie on the plate, under which a part can be lifted. */
export function hangingHidden(part: Shape, hidden: ArrayLike<number>, r: Pick<CradleRules, 'hangDeg'>, onPlate = false): number {
  const { nz, mm2, z } = looksOf(part), low = boundsOf([part]).lo[2]!, deep = -Math.cos((r.hangDeg * Math.PI) / 180);
  let sum = 0;
  for (let q = 0; q < nz.length; q++) if (hidden[q] && nz[q]! < deep && (onPlate || z[q]! > low + 0.5)) sum += mm2[q]!;
  return sum;
}

/** Points on what shows, close enough together that nothing gets by between them, to ask how near something comes. */
class Skin {
  private readonly at = new Map<number, number[]>();
  static readonly STEP = 0.25;
  constructor({ positions: p, indices: t }: Shape, hidden: ArrayLike<number>, private readonly cell: number) {
    for (let q = 0; q < t.length / 3; q++) {
      if (hidden[q]) continue;
      const c = [0, 1, 2].map((k): V3 => { const o = 3 * t[3 * q + k]!; return [p[o]!, p[o + 1]!, p[o + 2]!]; }) as [V3, V3, V3], far = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), n = Math.max(1, Math.ceil(Math.max(far(c[0], c[1]), far(c[1], c[2]), far(c[2], c[0])) / Skin.STEP));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n; this.put(c[0][0] + u * (c[1][0] - c[0][0]) + v * (c[2][0] - c[0][0]), c[0][1] + u * (c[1][1] - c[0][1]) + v * (c[2][1] - c[0][1]), c[0][2] + u * (c[1][2] - c[0][2]) + v * (c[2][2] - c[0][2])); }
    }
  }
  private key(x: number, y: number, z: number): number { return ((Math.floor(x / this.cell) + 4096) * 8192 + Math.floor(y / this.cell) + 4096) * 8192 + Math.floor(z / this.cell) + 4096; }
  private put(x: number, y: number, z: number): void { const k = this.key(x, y, z), l = this.at.get(k); if (l) l.push(x, y, z); else this.at.set(k, [x, y, z]); }
  /** The nearest within one cell of this one, else Infinity. */
  near(x: number, y: number, z: number): number {
    let best = Infinity;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const l = this.at.get(this.key(x + a * this.cell, y + b * this.cell, z + c * this.cell));
      if (l) for (let i = 0; i < l.length; i += 3) best = Math.min(best, (l[i]! - x) ** 2 + (l[i + 1]! - y) ** 2 + (l[i + 2]! - z) ** 2);
    }
    return Math.sqrt(best);
  }
}

/** Squares seen from above, with a border. */
interface Field { x0: number; y0: number; nx: number; ny: number; h: number }
const disc = (r: number, { ny, h }: Field): { by: number; d: number }[] => { const R = Math.ceil(r / h), out: { by: number; d: number }[] = []; for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const d = Math.hypot(i, j) * h; if (d <= r + 1e-9) out.push({ by: i * ny + j, d }); } return out; };
const xOf = (f: Field, c: number): number => f.x0 + (Math.floor(c / f.ny) + 0.5) * f.h, yOf = (f: Field, c: number): number => f.y0 + ((c % f.ny) + 0.5) * f.h;
/** Calls for each square that a triangle covers, with its height there. */
function over(f: Field, p: ArrayLike<number>, a: number, b: number, c: number, each: (cell: number, z: number) => void): void {
  const A = (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (p[b + 1]! - p[a + 1]!);
  if (Math.abs(A) < 1e-12) return;
  const to = (v: number, o: number, n: number): number => Math.max(0, Math.min(n - 1, Math.floor((v - o) / f.h)));
  const i0 = to(Math.min(p[a]!, p[b]!, p[c]!), f.x0, f.nx), i1 = to(Math.max(p[a]!, p[b]!, p[c]!), f.x0, f.nx), j0 = to(Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!), f.y0, f.ny), j1 = to(Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!), f.y0, f.ny);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const x = f.x0 + (i + 0.5) * f.h - p[a]!, y = f.y0 + (j + 0.5) * f.h - p[a + 1]!, v = (x * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * y) / A, w = ((p[b]! - p[a]!) * y - x * (p[b + 1]! - p[a + 1]!)) / A;
    if (v >= -1e-6 && w >= -1e-6 && v + w <= 1 + 1e-6) each(i * f.ny + j, p[a + 2]! + v * (p[b + 2]! - p[a + 2]!) + w * (p[c + 2]! - p[a + 2]!));
  }
}
/** A solid over these squares, from `low` to `top`: closed, its corners at the lowest top and the highest bottom beside them, so that it is nowhere larger than was allowed. */
function solid(f: Field, on: Uint8Array, top: (c: number) => number, low: (c: number) => number): { positions: number[]; indices: number[] } {
  const { nx, ny, h } = f, positions: number[] = [], indices: number[] = [], ids = new Map<number, number>();
  // Squares that meet only at a corner get one of their own each, so that no edge is shared by four walls.
  const corner = (i: number, j: number, c: number): number => {
    const around = [i * ny + j, (i - 1) * ny + j, (i - 1) * ny + j - 1, i * ny + j - 1], has = around.map((q) => on[q] === 1), alone = (has[0] && has[2] && !has[1] && !has[3]) || (has[1] && has[3] && !has[0] && !has[2]), key = 2 * (i * (ny + 1) + j) + (alone && (c === around[2] || c === around[3]) ? 1 : 0);
    let id = ids.get(key);
    if (id === undefined) {
      const mine = alone ? [c] : around.filter((_, k) => has[k]);
      let t = Infinity, b = -Infinity;
      for (const q of mine) { t = Math.min(t, top(q)); b = Math.max(b, low(q)); }
      id = positions.length / 3;
      ids.set(key, id);
      positions.push(f.x0 + i * h, f.y0 + j * h, Math.min(b, t - 0.05), f.x0 + i * h, f.y0 + j * h, t);
    }
    return id;
  };
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) {
    const q = i * ny + j;
    if (!on[q]) continue;
    const a = corner(i, j, q), b = corner(i + 1, j, q), c = corner(i + 1, j + 1, q), d = corner(i, j + 1, q), wall = (u: number, v: number): void => void indices.push(u, v, v + 1, u, v + 1, u + 1);
    indices.push(a, c, b, a, d, c, a + 1, b + 1, c + 1, a + 1, c + 1, d + 1);
    if (!on[q - 1]) wall(a, b);
    if (!on[q + ny]) wall(b, c);
    if (!on[q + 1]) wall(c, d);
    if (!on[q - ny]) wall(d, a);
  }
  return { positions, indices };
}
const joined = (all: readonly { positions: number[]; indices: number[] }[]): { positions: number[]; indices: number[] } => { const positions: number[] = [], indices: number[] = []; for (const m of all) { const n = positions.length / 3; for (const v of m.positions) positions.push(v); for (const i of m.indices) indices.push(i + n); } return { positions, indices }; };
const bar = (x: number, y: number, z0: number, z1: number, r: number): { positions: number[]; indices: number[] } => ({
  positions: [z0, z1].flatMap((z) => [x - r, y - r, z, x + r, y - r, z, x + r, y + r, z, x - r, y + r, z]),
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});
/** The separate islands of squares, side by side. */
function islands(on: Uint8Array, ny: number): number[][] {
  const seen = new Uint8Array(on.length), out: number[][] = [];
  for (let c = 0; c < on.length; c++) if (on[c] && !seen[c]) { const all = [c]; seen[c] = 1; for (let k = 0; k < all.length; k++) for (const e of [1, -1, ny, -ny]) { const q = all[k]! + e; if (on[q] && !seen[q]) { seen[q] = 1; all.push(q); } } out.push(all); }
  return out;
}

/** How a cradle is asked for. `lift`: hold the part above the plate, so that it stands on its support alone; only with necks that are one with the part (`neck.intoMm`), as else it would begin on a few loose dots. `weak`: it holds badly by itself, so one foot joins it to its support. */
export interface CradleWish { lift: boolean; weak?: boolean; /** 1 for each triangle that nothing may touch or stand below, though the part would tip over. */ never?: ArrayLike<number> }
/** Triangles near the line between two colours, where nothing may touch what shows. */
function atBorder({ positions: p, indices: t }: Shape, paint: ArrayLike<number> | undefined, mm: number): (x: number, y: number, z: number) => boolean {
  if (!paint) return () => false;
  const key = (x: number, y: number, z: number): string => `${Math.round(x * 1e3)} ${Math.round(y * 1e3)} ${Math.round(z * 1e3)}`, first = new Map<string, number>(), at: number[] = [];
  for (let k = 0; k < t.length; k++) { const o = 3 * t[k]!, id = key(p[o]!, p[o + 1]!, p[o + 2]!), f = paint[Math.floor(k / 3)]!, was = first.get(id); if (was === undefined) first.set(id, f); else if (was !== f) at.push(p[o]!, p[o + 1]!, p[o + 2]!); }
  return (x, y, z) => { for (let i = 0; i < at.length; i += 3) if (Math.hypot(at[i]! - x, at[i + 1]! - y, at[i + 2]! - z) < mm) return true; return false; };
}
/** How far the weight lies inside what carries it, mm: the least over all ways; below 0 it tips over. */
const inside = (at: readonly (readonly [number, number])[], x: number, y: number): { mm: number; way: readonly [number, number] } => {
  let mm = Infinity, way: readonly [number, number] = [1, 0];
  for (let k = 0; k < 24; k++) { const c = Math.cos((k * Math.PI) / 12), s = Math.sin((k * Math.PI) / 12); let far = -Infinity; for (const [u, v] of at) far = Math.max(far, (u - x) * c + (v - y) * s); if (far < mm) { mm = far; way = [c, s]; } }
  return { mm, way };
};

/**
 * The cradle for a part as it lies, in its coordinates. Null: nothing hangs that is worth it, or no
 * cradle can be made that keeps clear of what shows, or that carries the weight.
 */
export function cradleFor(part: Mesh & { filament: number }, hidden: ArrayLike<number>, { lift, weak = false, never }: CradleWish, r: CradleRules, hold: HoldRules): Cradled | null {
  if (lift && r.neck.intoMm <= 0) return null;
  const { positions: p, indices: t } = part, n = t.length / 3, { lo, hi } = boundsOf([part]), z0 = lo[2]! - (lift ? r.liftMm : 0), look = looksOf(part), h = r.cellMm, pad = Math.ceil((r.buttress.reachMm / 4 + 2) / h), f: Field = { x0: lo[0]! - pad * h, y0: lo[1]! - pad * h, nx: Math.ceil((hi[0]! - lo[0]!) / h) + 2 * pad, ny: Math.ceil((hi[1]! - lo[1]!) / h) + 2 * pad, h };
  const size = f.nx * f.ny, low = new Float64Array(size).fill(Infinity), who = new Int32Array(size).fill(-1);
  let volume = 0, mx = 0, my = 0;
  for (let q = 0; q < n; q++) {
    const a = 3 * t[3 * q]!, b = 3 * t[3 * q + 1]!, c = 3 * t[3 * q + 2]!, w = look.nz[q]! * look.mm2[q]! * (look.z[q]! - z0);
    volume += w; mx += (w * (p[a]! + p[b]! + p[c]!)) / 3; my += (w * (p[a + 1]! + p[b + 1]! + p[c + 1]!)) / 3;
    if (look.nz[q]! < -1e-6) over(f, p, a, b, c, (k, z) => { if (z < low[k]!) { low[k] = z; who[k] = q; } });
  }
  mx /= volume; my /= volume;
  // As far as the plate sees it: the highest of the part within a step.
  const seen = (x: number, y: number): number => { const i = Math.floor((x - f.x0) / h), j = Math.floor((y - f.y0) / h); let z = -Infinity; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) z = Math.max(z, low[(i + a) * f.ny + j + b] ?? Infinity); return z; };
  const red = never?.length ? new RedArea(part, (q) => !!never[q], seen) : null, barred = (x: number, y: number, more = 0): boolean => !!red?.near(x, y, r.redMm + more);
  // A point of what shows is at most this far from the nearest of those that are kept.
  const skin = new Skin(part, hidden, r.clearMm + 0.65 * Skin.STEP), clear = r.clearMm + 0.6 * Skin.STEP, inner = 2 * f.ny + 2;
  const edge = disc(r.edgeMm, f), beside = disc(r.besideMm, f), top = new Float64Array(size).fill(-Infinity), on = new Uint8Array(size), floor = z0 + hold.atMm;
  for (let c = inner; c < size - inner; c++) {
    const q = who[c]!;
    if (q < 0 || !hidden[q] || look.nz[q]! > -r.steepNz || barred(xOf(f, c), yOf(f, c))) continue;
    if (beside.some(({ by }) => { const w = who[c + by]!; return w >= 0 && !hidden[w] && low[c + by]! < low[c]! + r.lowerMm; })) continue;
    let z = Infinity;
    for (const { by } of edge) z = Math.min(z, low[c + by]!);
    if (z - r.gapMm > floor + r.leastHighMm) { top[c] = z - r.gapMm; on[c] = 1; }
  }
  const free = (x: number, y: number, from: number, to: number): boolean => { for (let z = to; z > from; z -= Skin.STEP) if (skin.near(x, y, z) < clear) return false; return true; };
  for (let c = 0; c < size; c++) if (on[c] && !free(xOf(f, c), yOf(f, c), z0, top[c]!)) on[c] = 0;
  // No shards: what is thinner than two lines goes, and islands too small to stand.
  const core = disc(r.leastMm / 2, f), back = disc(r.leastMm / 2 + h / 2, f), thick = Uint8Array.from(on, (v, c) => (v && core.every(({ by }) => on[c + by]) ? 1 : 0));
  for (let c = inner; c < size - inner; c++) if (on[c] && !back.some(({ by }) => thick[c + by])) on[c] = 0;
  for (const all of islands(on, f.ny)) if (all.length * h * h < r.leastMm2) for (const c of all) on[c] = 0;
  // What carries it: where it stands on the plate itself, unless it is lifted, and the necks. Where that is not enough, posts that touch what shows.
  const stands: [number, number][] = [], posts: number[] = [], held: [number, number][] = [];
  if (!lift) for (let c = 0; c < size; c++) if (low[c]! < lo[2]! + hold.atMm) stands.push([xOf(f, c), yOf(f, c)]);
  const flat = (c: number, nz: number): boolean => who[c]! >= 0 && look.nz[who[c]!]! < -nz;
  for (let c = inner; c < size - inner; c++) if (on[c] && flat(c, r.neck.flatNz) && [1, -1, f.ny, -f.ny].every((e) => on[c + e])) held.push([xOf(f, c), yOf(f, c)]);
  if (inside([...stands, ...held], mx, my).mm < 0) {
    if (lift) return null;
    const S = r.seen, border = atBorder(part, part.paint, S.borderMm), foot = disc(S.postMm / 2, f), can: number[] = [];
    for (let c = inner; c < size - inner; c++) {
      if (!flat(c, S.flatNz) || hidden[who[c]!] || never?.[who[c]!] || low[c]! < z0 + S.leastUpMm || foot.some(({ by }) => who[c + by]! < 0 || low[c + by]! < low[c]! - S.slope * S.postMm)) continue;
      const x = xOf(f, c), y = yOf(f, c);
      if (!border(x, y, low[c]!) && !barred(x, y, S.postMm / 2) && free(x, y, z0, low[c]! - S.freeBelowMm)) can.push(c);
    }
    // As few as carry it: always the one that reaches farthest the way it would tip.
    while (posts.length < S.most) {
      const { mm, way } = inside([...stands, ...held, ...posts.map((c): [number, number] => [xOf(f, c), yOf(f, c)])], mx, my);
      if (mm >= 0) break;
      const far = (c: number): number => (xOf(f, c) - mx) * way[0] + (yOf(f, c) - my) * way[1], left = can.filter((c) => far(c) > 0 && posts.every((q) => Math.hypot(xOf(f, c) - xOf(f, q), yOf(f, c) - yOf(f, q)) >= S.apartMm));
      if (!left.length) return null;
      posts.push(left.reduce((b, c) => (far(c) > far(b) ? c : b)));
    }
    if (inside([...stands, ...held, ...posts.map((c): [number, number] => [xOf(f, c), yOf(f, c)])], mx, my).mm < 0) return null;
    for (const c of posts) for (const { by } of foot) { let z = Infinity; for (const { by: e } of edge) z = Math.min(z, low[c + by + e]!); const v = z - S.offMm; top[c + by] = on[c + by] ? Math.min(top[c + by]!, v) : v; on[c + by] = 1; }
  }
  const cells = Array.from(on.keys()).filter((c) => on[c]);
  const made: { positions: number[]; indices: number[] }[] = [], tips: { positions: number[]; indices: number[] }[] = [];
  let necks = 0;
  if (cells.length) {
    made.push(solid(f, on, (c) => top[c]!, () => z0));
    // Necks spread out over what lies flat enough, the first nearest to the middle of the weight.
    const good = cells.filter((c) => hidden[who[c]!] && !posts.some((q) => Math.hypot(xOf(f, c) - xOf(f, q), yOf(f, c) - yOf(f, q)) < r.seen.postMm) && look.nz[who[c]!]! < -r.neck.flatNz && [1, -1, f.ny, -f.ny].every((e) => on[c + e])), picked: number[] = [], far = new Float64Array(good.length).fill(Infinity);
    let next = good.reduce((b, c, k) => (Math.hypot(xOf(f, c) - mx, yOf(f, c) - my) < Math.hypot(xOf(f, good[b]!) - mx, yOf(f, good[b]!) - my) ? k : b), 0);
    while (good.length && picked.length < r.neck.most) {
      const c = good[next]!;
      picked.push(c);
      // It ends at the lowest of the face over its width, so on a slope it goes nowhere into it.
      let z = Infinity;
      for (const { by } of disc(r.neck.mm * 0.71, f)) z = Math.min(z, low[c + by]!);
      made.push(bar(xOf(f, c), yOf(f, c), Math.max(z0, top[c]! - r.neck.belowMm), z + r.neck.intoMm, r.neck.mm / 2));
      good.forEach((g, k) => { far[k] = Math.min(far[k]!, Math.hypot(xOf(f, g) - xOf(f, c), yOf(f, g) - yOf(f, c))); });
      next = far.reduce((b, d, k) => (d > far[b]! ? k : b), 0);
      if (far[next]! < r.neck.everyMm) break;
    }
    necks = picked.length;
    // It ends where the face is, over the whole width of the tip.
    for (const c of posts) { let z = Infinity; for (const { by } of disc(r.neck.mm * 0.71, f)) z = Math.min(z, low[c + by]!); tips.push(bar(xOf(f, c), yOf(f, c), top[c]! - r.neck.belowMm, z, r.neck.mm / 2)); }
    // Lifted, the necks carry it alone: the weight has to lie between them.
    if (lift && (necks < r.neck.least || inside(picked.map((c): [number, number] => [xOf(f, c), yOf(f, c)]), mx, my).mm < 0)) return null;
    // A tall thin post gets wider towards the plate.
    const T = r.taper, wide = disc(T.mostMm, f), flare = new Float64Array(size).fill(-Infinity), taper = new Uint8Array(size);
    for (const c of cells) if (top[c]! - z0 > T.fromMm) for (const { by, d } of wide) if (!on[c + by]) flare[c + by] = Math.max(flare[c + by]!, top[c]! - 1 - T.perMm * d);
    for (let c = inner; c < size - inner; c++) {
      if (flare[c] === -Infinity || barred(xOf(f, c), yOf(f, c))) continue;
      let v = flare[c]!;
      for (const { by } of edge) v = Math.min(v, low[c + by]! - r.gapMm - h);
      const x = xOf(f, c), y = yOf(f, c);
      let z = z0;
      while (z < v && skin.near(x, y, z) >= clear) z += Skin.STEP;
      v = Math.min(v, z - Skin.STEP);
      if (v > z0 + 1) { taper[c] = 1; flare[c] = v; }
    }
    // Overlaps the post by a square, so that the two are one.
    const both = Uint8Array.from(taper);
    for (let c = inner; c < size - inner; c++) if (taper[c]) for (const e of [1, -1, f.ny, -f.ny]) if (on[c + e] && !both[c + e]) { both[c + e] = 1; flare[c + e] = Math.min(top[c + e]!, flare[c]!); }
    if (both.some(Boolean)) made.push(solid(f, both, (c) => flare[c]!, () => z0));
  }

  // What hangs hidden and has no cradle: skin that shows lies below it.
  const deep = -Math.cos((r.hangDeg * Math.PI) / 180), spot = 2, loose = new Map<string, { mm2: number; tip: V3 }>();
  const heldOnes: number[] = [];
  let heldMm2 = 0, leftMm2 = 0;
  const reach = disc(r.rimMm, f), heldAt = (c: number, z: number): boolean => reach.some(({ by }) => on[c + by] === 1 && Math.abs(low[c + by]! - z) < 1);
  const outer = (q: V3): number => Math.hypot(q[0] - mx, q[1] - my);
  for (let q = 0; q < n; q++) {
    if (!hidden[q] || look.nz[q]! >= deep || look.z[q]! < z0 + r.fromMm) continue;
    const before = heldMm2;
    over(f, p, 3 * t[3 * q]!, 3 * t[3 * q + 1]!, 3 * t[3 * q + 2]!, (c, z) => {
      const mm2 = (h * h) / -look.nz[q]!;
      if (heldAt(c, z)) { heldMm2 += mm2; return; }
      leftMm2 += mm2;
      const at: V3 = [xOf(f, c), yOf(f, c), z];
      // Not at the edge of what shows: nothing could reach it there.
      if (skin.near(at[0], at[1], z - r.gapMm) < clear) return;
      const k = at.map((v) => Math.floor(v / 2 / spot)).join(), was = loose.get(k);
      if (!was) loose.set(k, { mm2, tip: at });
      else { was.mm2 += mm2; if (z < was.tip[2] - 0.05 || (z < was.tip[2] + 0.05 && outer(at) > outer(was.tip))) was.tip = at; }
    });
    if (heldMm2 > before) heldOnes.push(q);
  }
  let buttresses = 0;
  const props: V3[] = [];
  for (const { tip } of [...loose.values()].filter((l) => l.mm2 >= r.buttress.leastTouchMm2).sort((a, b) => b.mm2 - a.mm2)) {
    if (buttresses >= r.buttress.most) break;
    if (props.some((q) => Math.hypot(q[0] - tip[0], q[1] - tip[1], q[2] - tip[2]) < 4)) continue;
    const b = buttressFor(part, hidden, look.nz, tip, z0, skin, clear, r, barred);
    if (!b) continue;
    made.push(b.mesh);
    props.push(tip);
    buttresses++;
    heldMm2 += b.touchMm2;
    leftMm2 = Math.max(0, leftMm2 - b.touchMm2);
  }
  if (!made.length || (!posts.length && heldMm2 < Math.min(r.worthMm2, 0.5 * (heldMm2 + leftMm2)))) return null;
  const body = joined(made), low0 = boundsOf([body]).lo[2]!;
  // Stands on the plate, all of it, or it is no support.
  if (low0 > z0 + 1e-6) return null;
  // One foot for both when the part holds badly by itself; thin then, as it lies against what shows.
  const foot = weak && !lift ? joinedFoot({ ...joined([{ positions: Array.from(p), indices: Array.from(t) }, body]), filament: part.filament }, hold, undefined, undefined, barred) : joinedFoot({ ...body, filament: part.filament }, hold, r.footMm, part, barred);
  if (!foot) return null;
  foot.part.name = 'Joined foot of the support';
  let clearMm = Infinity;
  // The posts end nearer to what they are to touch.
  for (let i = 0; i < body.positions.length; i += 3) if (!posts.some((c) => Math.hypot(xOf(f, c) - body.positions[i]!, yOf(f, c) - body.positions[i + 1]!) < r.seen.postMm / 2 + h && body.positions[i + 2]! > top[c]! - r.postEndMm)) clearMm = Math.min(clearMm, skin.near(body.positions[i]!, body.positions[i + 1]!, body.positions[i + 2]!));
  return { liftMm: lift ? r.liftMm : 0, parts: [{ name: 'Support of our own', mesh: body, filament: part.filament, settings: { ...WEAK_BODY } }, ...(tips.length ? [{ name: 'Tips that only touch', mesh: joined(tips), filament: part.filament, settings: { ...TOUCHES } }] : [])], foot, necks, touches: posts.length, sure: false, buttresses, held: heldOnes, heldMm2, leftMm2, clearMm };
}

/** One buttress for a hidden place with skin below it: from the plate beside the part, over the skin without touching it, to just below the place. The lightest of several ways round. */
function buttressFor({ positions: p, indices: t }: Shape, hidden: ArrayLike<number>, nz: Float32Array, tip: V3, z0: number, skin: Skin, clear: number, r: CradleRules, barred: (x: number, y: number) => boolean): { mesh: { positions: number[]; indices: number[] }; touchMm2: number } | null {
  const B = r.buttress, h = r.cellMm, m = 2 * Math.ceil(B.reachMm / h), f: Field = { x0: tip[0] - (m / 2) * h, y0: tip[1] - (m / 2) * h, nx: m, ny: m, h }, size = m * m, split = tip[2] - B.splitMm;
  /** The highest of what lies below the place, and the lowest above it. */
  const below = new Float64Array(size).fill(-Infinity), above = new Float64Array(size).fill(Infinity), hid = new Uint8Array(size);
  for (let q = 0; q < t.length / 3; q++) over(f, p, 3 * t[3 * q]!, 3 * t[3 * q + 1]!, 3 * t[3 * q + 2]!, (c, z) => { if (z < split) below[c] = Math.max(below[c]!, z); else if (z < above[c]!) { above[c] = z; hid[c] = hidden[q] && nz[q]! < 0 ? 1 : 0; } });
  const around = disc(clear + h, f), edge = disc(r.edgeMm, f), rise = h / Math.tan((B.leanDeg * Math.PI) / 180), inner = (c: number): boolean => { const i = Math.floor(c / m), j = c % m, g = Math.ceil((clear + 2 * h) / h) + 1; return i > g && j > g && i < m - g && j < m - g; };
  const bottom = new Float64Array(size).fill(z0), roof = new Float64Array(size), under = new Uint8Array(size);
  for (let c = 0; c < size; c++) {
    if (!inner(c)) continue;
    let b = -Infinity, z = Infinity, shows = false;
    for (const { by } of around) b = Math.max(b, below[c + by]!);
    for (const { by } of edge) if (above[c + by]! < Infinity) { z = Math.min(z, above[c + by]!); if (!hid[c + by]) shows = true; }
    if (b > -Infinity) bottom[c] = Math.max(z0, b + clear + h);
    under[c] = above[c]! < Infinity && hid[c] && !shows && skin.near(xOf(f, c), yOf(f, c), z - r.gapMm) >= clear ? 1 : 0;
    roof[c] = under[c] ? z - r.gapMm : z - clear - h;
  }
  /** Asked once for each square: 1 free, 2 below red. */
  const red = new Uint8Array(size);
  let best: { mesh: { positions: number[]; indices: number[] }; touchMm2: number; mm3: number } | null = null;
  for (let w = 0; w < B.ways; w++) {
    const a = (2 * Math.PI * w) / B.ways, ux = Math.cos(a), uy = Math.sin(a), on = new Uint8Array(size), top = new Float64Array(size), base = new Float64Array(size).fill(Infinity), todo: number[] = [];
    for (let c = 0; c < size; c++) {
      if (!inner(c)) continue;
      const x = xOf(f, c) - tip[0], y = yOf(f, c) - tip[1], out = x * ux + y * uy, off = Math.abs(y * ux - x * uy);
      if (out < -B.tipMm || off > B.halfMm + Math.max(0, out - B.evenMm) * B.widerPerMm) continue;
      top[c] = Math.min(roof[c]!, tip[2] + B.overMm - Math.max(0, out - B.tipMm) * B.steep);
      if (top[c]! - bottom[c]! < r.leastBodyMm || (red[c] ||= barred(xOf(f, c), yOf(f, c)) ? 2 : 1) === 2) continue;
      on[c] = 1;
      if (bottom[c]! <= z0) { base[c] = z0; todo.push(c); }
    }
    // It grows from the plate: nowhere does it lean out more than it may, so its underside is lifted where the skin below lies too flat.
    for (let k = 0; k < todo.length; k++) for (const [e, d] of [[1, 1], [-1, 1], [m, 1], [-m, 1], [m + 1, Math.SQRT2], [m - 1, Math.SQRT2], [-m + 1, Math.SQRT2], [-m - 1, Math.SQRT2]] as const) { const c = todo[k]!, q = c + e, z = Math.max(bottom[q]!, base[c]! + d * rise); if (on[q] && z < base[q]! - 1e-9) { base[q] = z; todo.push(q); } }
    let foot = 0, touch = 0, mm3 = 0, tight = false;
    for (let c = 0; c < size; c++) if (on[c]) {
      if (top[c]! - base[c]! < r.leastBodyMm) { on[c] = 0; continue; }
      mm3 += (top[c]! - base[c]!) * h * h;
      if (base[c] === z0) foot += h * h;
      if (under[c] && roof[c]! - top[c]! < 1e-6) touch += h * h;
    }
    const all = islands(on, m), main = all.sort((x, y) => y.length - x.length)[0];
    if (!main || foot < B.leastFootMm2 || touch < B.leastTouchMm2 || (best && mm3 >= best.mm3)) continue;
    for (const isle of all.slice(1)) for (const c of isle) on[c] = 0;
    const mesh = solid(f, on, (c) => top[c]!, (c) => base[c]!);
    for (let i = 0; i < mesh.positions.length && !tight; i += 6) { const x = mesh.positions[i]!, y = mesh.positions[i + 1]!; for (let z = mesh.positions[i + 2]!; z < mesh.positions[i + 5]! && !tight; z += 2 * Skin.STEP) tight = skin.near(x, y, z) < r.clearMm; tight ||= skin.near(x, y, mesh.positions[i + 5]!) < r.clearMm; }
    if (!tight) best = { mesh, touchMm2: touch, mm3 };
  }
  return best;
}

/** The three sizes of a part, the largest first. */
export function sizesOf(p: ArrayLike<number>): number[] {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { low[i % 3] = Math.min(low[i % 3]!, p[i]!); high[i % 3] = Math.max(high[i % 3]!, p[i]!); }
  return high.map((v, k) => v - low[k]!).sort((a, b) => b - a);
}
/** Whether a small piece has a flat side that it can lie on by itself. */
export function liesFlat({ positions: p, indices: t }: { positions: ArrayLike<number>; indices: ArrayLike<number> }, r: { wideMm: number; share: number; offMm: number }): boolean {
  if (!(sizesOf(p)[1]! <= r.wideMm)) return false;
  const sides = new Map<string, { n: number[]; area: number }>(), faces: { n: number[]; area: number; at: number[] }[] = [];
  for (let q = 0; q < t.length; q += 3) {
    const at = [t[q]!, t[q + 1]!, t[q + 2]!], [a, b, c] = at.map((i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
    const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n);
    if (!l) continue;
    faces.push({ n: n.map((v) => v / l), area: l / 2, at });
    const key = n.map((v) => Math.round((10 * v) / l)).join(), s = sides.get(key) ?? { n: [0, 0, 0], area: 0 };
    n.forEach((v, k) => (s.n[k]! += v)); s.area += l / 2; sides.set(key, s);
  }
  return [...sides.values()].sort((a, b) => b.area - a.area).slice(0, 8).some((s) => {
    const l = Math.hypot(...s.n), n = s.n.map((v) => v / l), out = (i: number): number => p[3 * i]! * n[0]! + p[3 * i + 1]! * n[1]! + p[3 * i + 2]! * n[2]!;
    let far = -Infinity;
    for (let i = 0; i < p.length / 3; i++) far = Math.max(far, out(i));
    const on = faces.reduce((sum, f) => (f.at.every((i) => out(i) > far - r.offMm) ? sum + f.area : sum), 0), shadow = faces.reduce((sum, f) => sum + f.area * Math.max(0, f.n[0]! * n[0]! + f.n[1]! * n[1]! + f.n[2]! * n[2]!), 0);
    return on >= r.share * shadow;
  });
}

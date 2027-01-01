/**
 * Skin that hangs out over nothing while it is printed: a hem, the underside of a sleeve, a chin, the edge of hair. Nothing of it starts in the air, as each layer touches the one before, so
 * `inAir` does not see it; but where a layer reaches further out than one line is wide, that line lies on nothing and sags in loops. So came out a real figure that every check had called good.
 * Support of ours counts where it really is below the skin, not where it only touches it at a point. Measured on the shape, before anything is sliced; `lookFor.ts` finds the same in the sliced layers.
 */
import { farAt, filledAt, narrowAt, WAYS } from './across';
import { boundsOf, gridOf, sectionAt, type Grid } from './hold';
import type { Mesh } from './writer';

type Shape = Pick<Mesh, 'positions' | 'indices'>;
export interface HangRules {
  /** Squares of this size, or of a line where that is finer. */
  cellMm: number; mostCells: number;
  /** Lower than this nothing is counted: the plate is near. */
  fromMm: number;
  /** Support with its top so near below holds the skin. */
  nearMm: number;
  /** And sideways: our support keeps free of the part beside it, and over so narrow a gap a line is held by its neighbors on both sides. */
  asideMm: number;
  /** Smaller patches are not counted. */
  patchMm2: number;
  /** A level ceiling is laid straight across a gap up to this wide, where both sides hold it. Level: no further from it than `levelDeg`. */
  bridgeMm: number; levelDeg: number;
  /** A ceiling that slopes, as the top of a round hole does, holds where its opening is up to so many lines wide and closed so many layers further up: a layer or two reach out, then one is laid across. In a fold under a chin they go on. */
  archLines: number; archLayers: number;
  /** A ledge that stands out further than so many lines hangs, however small it is. */
  outLines: number;
}
/** `mm2`: all of it, in patches worth counting. `atMm`: how high its largest patch begins. `ledgeMm`: how high the lowest ledge begins that stands out too far, whatever its size. */
export interface Hangs { mm2: number; atMm: number; ledgeMm?: number }

/** The cells a triangle covers, seen from above, with its height there; where it covers no middle of one, the cell of its own middle. */
function cellsOf(p: ArrayLike<number>, [a, b, d]: readonly [number, number, number], g: Grid, each: (k: number, z: number) => void): void {
  const ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!, ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - az, vx = p[d]! - ax, vy = p[d + 1]! - ay, vz = p[d + 2]! - az, n = ux * vy - uy * vx, at = (v: number, from: number): number => Math.floor((v - from) / g.cell);
  let some = false;
  if (Math.abs(n) > 1e-12) for (let j = at(Math.min(ay, ay + uy, ay + vy), g.y0); j <= at(Math.max(ay, ay + uy, ay + vy), g.y0); j++) for (let i = at(Math.min(ax, ax + ux, ax + vx), g.x0); i <= at(Math.max(ax, ax + ux, ax + vx), g.x0); i++) {
    const x = g.x0 + (i + 0.5) * g.cell - ax, y = g.y0 + (j + 0.5) * g.cell - ay, u = (x * vy - y * vx) / n, v = (ux * y - uy * x) / n;
    if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue;
    some = true;
    each(j * g.w + i, az + u * uz + v * vz);
  }
  if (!some) each(at(ay + (uy + vy) / 3, g.y0) * g.w + at(ax + (ux + vx) / 3, g.x0), az + (uz + vz) / 3);
}

/** `part` as it is printed; `lineMm`: how wide a line of it is; `ours`: the support of ours that is printed with it; `layers`: the top of each of its layers, or the height all of them have; `hidden`: of its triangles, those that nobody sees; `judgedMm`: finer layers are judged as if they were so thick. */
export function hangsOut(part: Shape, ours: readonly Shape[], lineMm: number, layers: number | readonly number[], hidden: ArrayLike<number> | null | undefined, r: HangRules, judgedMm = 0): Hangs | null {
  const { positions: p, indices: t } = part, { lo, hi } = boundsOf([part, ...ours]), low = lo[2]!, cell = Math.max(Math.min(r.cellMm, lineMm), Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / r.mostCells), g = gridOf(lo, hi, 2 * cell, cell), steep = -Math.cos((r.levelDeg * Math.PI) / 180), outMm = r.outLines * lineMm;
  const corners = (i: ArrayLike<number>, q: number): [number, number, number] => [3 * i[q]!, 3 * i[q + 1]!, 3 * i[q + 2]!];
  const look = (m: Shape, q: number): { nz: number; mm2: number; z: number; of: [number, number, number] } => {
    const P = m.positions, of = corners(m.indices, q), [a, b, d] = of, ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[d]! - P[a]!, vy = P[d + 1]! - P[a + 1]!, vz = P[d + 2]! - P[a + 2]!, n = ux * vy - uy * vx, l = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, n);
    return { nz: l ? n / l : 0, mm2: l / 2, z: (P[a + 2]! + P[b + 2]! + P[d + 2]!) / 3 - low, of };
  };
  const layerAt = (z: number): number => { if (typeof layers === 'number') return layers; const k = layers.findIndex((top) => top >= z - 1e-6), i = k < 0 ? layers.length - 1 : k; return layers[i]! - (i ? layers[i - 1]! : 0); };
  /** The faces that hang, each with its patch: those that share a corner. */
  const faces: { mm2: number; z: number; flat: boolean; far: boolean; of: [number, number, number]; v: number }[] = [], up = new Map<number, number>(), root = (v: number): number => { let i = v; while (up.get(i) !== i) i = up.get(i)!; up.set(v, i); return i; };
  for (let q = 0; q < t.length; q += 3) {
    if (hidden?.[q / 3]) continue;
    const { nz, mm2, z, of } = look(part, q);
    if (nz >= 0 || z < r.fromMm || Math.max(judgedMm, layerAt(z)) * -nz <= lineMm * Math.sqrt(Math.max(0, 1 - nz * nz))) continue;
    for (const v of of) if (!up.has(v)) up.set(v, v);
    const v = root(of[0]);
    for (const o of [of[1], of[2]]) up.set(root(o), v);
    // So level that one layer alone may stand out further than a ledge may.
    faces.push({ mm2, z, flat: nz <= steep, far: Math.max(judgedMm, layerAt(z)) * -nz > outMm * Math.sqrt(Math.max(0, 1 - nz * nz)), of, v });
  }
  // Small patches first, as the rest takes time: an edge or a curl of a few lines is no hem. Only a ledge that stands out far counts at any size.
  const size = new Map<number, number>();
  for (const f of faces) { const id = root(f.v); size.set(id, (size.get(id) ?? 0) + f.mm2); }
  const worth = faces.filter((f) => f.far || size.get(root(f.v))! >= r.patchMm2);
  if (!worth.length) return null;
  // The tops of our support, as heights in each cell.
  const tops = new Map<number, number[]>();
  for (const m of ours) for (let q = 0; q < m.indices.length; q += 3) { const { nz, of } = look(m, q); if (nz > 0) cellsOf(m.positions, of, g, (k, z) => { const l = tops.get(k); if (l) l.push(z); else tops.set(k, [z]); }); }
  // Just below each level ceiling: where the part is there. The triangles are sorted to the heights once, as a part may have very many.
  const keyOf = (z: number): number => Math.floor(z / layerAt(z)), heightOf = new Map<number, number>();
  const slopes = new Set<number>();
  for (const f of worth) {
    if (f.flat || f.far) heightOf.set(keyOf(f.z), (keyOf(f.z) - 0.5) * layerAt(f.z));
    // A slope is asked about at each height it goes through.
    if (!f.flat) { const zs = f.of.map((v) => p[v + 2]! - low), top = Math.max(...zs); for (let z = Math.min(...zs); ; z += layerAt(z)) { const at = Math.min(z, top); slopes.add(keyOf(at)); heightOf.set(keyOf(at), (keyOf(at) - 0.5) * layerAt(at)); if (z >= top) break; } }
  }
  /** Where the part is at each of these heights. */
  const cutsAt = (at: ReadonlyMap<number, number>): Map<number, Uint8Array> => {
    const levels = [...at].sort((m, n) => m[1] - n[1]), cutBy: number[][] = levels.map(() => []);
    if (levels.length) for (let q = 0; q < t.length; q += 3) {
      const [a, b, d] = corners(t, q), za = p[a + 2]! - low, zb = p[b + 2]! - low, zd = p[d + 2]! - low, top = Math.max(za, zb, zd), least = Math.min(za, zb, zd);
      let i = 0, n = levels.length;
      while (i < n) { const m = (i + n) >> 1; if (levels[m]![1] < least) i = m + 1; else n = m; }
      for (; i < levels.length && levels[i]![1] <= top; i++) cutBy[i]!.push(t[q]!, t[q + 1]!, t[q + 2]!);
    }
    return new Map(levels.map(([key, z], i) => [key, sectionAt([{ positions: p, indices: cutBy[i]! }], low + z, g)]));
  };
  const slices = cutsAt(heightOf);
  const isOn = (cut: Uint8Array) => (i: number, j: number): boolean => i >= 0 && j >= 0 && i < g.w && j < g.h && cut[j * g.w + i]! > 0;
  /** As each of these slices, where the part is when so many more layers are laid. */
  const closes = new Map<Uint8Array, Uint8Array>();
  { const later = cutsAt(new Map([...slopes].map((key) => { const z = heightOf.get(key)!, one = layerAt(z); return [key, z + one + r.archLayers * Math.max(judgedMm, one)]; }))); for (const [key, cut] of later) closes.set(slices.get(key)!, cut); }
  const narrow = (k: number, cut: Uint8Array, most: number): boolean => { const x = k % g.w, y = Math.floor(k / g.w), a = narrowAt(isOn(cut), x, y, most), then = closes.get(cut); return !!a && !!then && filledAt(isOn(then), x, y, a); };
  /** Both ends of a straight line through this cell, in any direction, lie on the part just below the ceiling: a part may lie turned on the plate. */
  const crosses = (k: number, cut: Uint8Array, most: number): boolean => {
    const on = isOn(cut), far = (dx: number, dy: number, upTo: number): number => farAt(on, k % g.w, Math.floor(k / g.w), dx, dy, upTo);
    // The nearer end lies within half of it: so most ways of a wide ceiling are done with soon.
    const half = most >> 1;
    return WAYS.some(([dx, dy]) => { const one = far(dx, dy, half), other = far(-dx, -dy, one <= half ? most - one : half); return other < Infinity && (one <= half || far(dx, dy, most - other) < Infinity); });
  };
  /** Asked once for each cell, as a ceiling may be made of very many small triangles. */
  const bridges = (wideMm: number, by: typeof crosses) => {
    const asked = new Map<Uint8Array, Uint8Array>(), most = Math.ceil(wideMm / g.cell);
    return { asked, over: (k: number, cut: Uint8Array): boolean => {
      const known = asked.get(cut) ?? new Uint8Array(cut.length);
      asked.set(cut, known);
      return (known[k] ||= by(k, cut, most) ? 2 : 1) === 2;
    } };
  }, level = bridges(r.bridgeMm, crosses), arch = bridges(r.archLines * lineMm, narrow);
  const aside = Math.ceil(r.asideMm / g.cell - 1e-9), onOurs = (k: number, z: number): boolean => {
    for (let b = -aside; b <= aside; b++) for (let a = -aside; a <= aside; a++) if (Math.hypot(a, b) * g.cell <= r.asideMm + 1e-9 && tops.get(k + b * g.w + a)?.some((h) => z - h <= r.nearMm && z - h > -g.cell)) return true;
    return false;
  };
  const patches = new Map<number, Hangs & { whole: number }>(), reach = Math.ceil(outMm / g.cell), /** Cells of each height that stand out too far. */ out = new Map<number, Map<number, number>>();
  const nearPart = (k: number, cut: Uint8Array): boolean => { for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) if (Math.hypot(a, b) * g.cell <= outMm && cut[k + b * g.w + a]) return true; return false; };
  const arched = (k: number, z: number): boolean => { const cut = slices.get(keyOf(z - low)); return !!cut && arch.over(k, cut); };
  for (const f of worth) {
    const key = keyOf(f.z), cut = f.flat || f.far ? slices.get(key) : undefined;
    let all = 0, held = 0, closed = 0;
    cellsOf(p, f.of, g, (k, z) => {
      all++;
      if ((tops.size && onOurs(k, z)) || (cut && f.flat && level.over(k, cut))) held++;
      else if (!f.flat && arched(k, z)) closed++;
      else if (cut && f.far && !nearPart(k, cut)) out.set(key, (out.get(key) ?? new Map<number, number>()).set(k, z));
    });
    const mm2 = f.mm2 * (1 - (held + closed) / all), whole = f.mm2 * (1 - held / all), id = root(f.v), was = patches.get(id);
    if (whole > 0) patches.set(id, { mm2: mm2 + (was?.mm2 ?? 0), whole: whole + (was?.whole ?? 0), atMm: mm2 > 0 ? Math.min(f.z, was?.atMm ?? Infinity) : (was?.atMm ?? Infinity) });
  }
  // A ledge is joined to the rest in its own layer: looked for just above the highest place that counts to that height. What begins there by itself, such as the tip of a curl, is for `inAir` to name.
  const above = cutsAt(new Map([...out.keys()].map((key) => [key, heightOf.get(key)! + 1.55 * layerAt(heightOf.get(key)!)]))), ways = [1, -1, g.w, -g.w];
  let ledgeMm = Infinity;
  for (const [key, cells] of out) {
    const here = above.get(key)!, below = slices.get(key)!, crossed = [level.asked.get(below), arch.asked.get(below)], seen = new Uint8Array(here.length);
    for (const [from, z] of cells) {
      // The last squares in the corner of a bridge are one with it.
      if (seen[from] || z >= ledgeMm || crossed.some((known) => known && [-2, -1, 0, 1, 2].some((b) => [-2, -1, 0, 1, 2].some((a) => known[from + b * g.w + a] === 2)))) continue;
      const todo = [from];
      let joined = false;
      seen[from] = 1;
      for (let i = 0; i < todo.length; i++) for (const way of ways) { const k = todo[i]! + way; if (below[k] && here[k]) joined = true; else if (here[k] && !seen[k]) { seen[k] = 1; todo.push(k); } }
      if (joined) ledgeMm = z;
    }
  }
  // Whether a patch counts goes by all of it: the underside of a fringe is many small ones, and each that closes in part was dropped whole.
  const large = [...patches.values()].filter((h) => h.mm2 > 0 && h.whole >= r.patchMm2), ledge = ledgeMm < Infinity ? { ledgeMm } : null;
  return large.length ? { mm2: large.reduce((n, h) => n + h.mm2, 0), atMm: large.reduce((a, h) => (h.mm2 > a.mm2 ? h : a)).atMm, ...ledge } : ledge && { mm2: 0, atMm: ledgeMm, ...ledge };
}

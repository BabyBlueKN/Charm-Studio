/**
 * Where the filling of a part should be denser than elsewhere (W-83 c): in pegs and thin necks, which break first, and under flat tops, which sink in over a light filling. The part is
 * looked at in cells of about a millimetre; each place is a box, which goes into the file as a helper shape with a filling of its own (`figure.ts`).
 */
import { hullOf } from './byColour';

export interface DenseRules { /** A cell, mm, and the most of them along the longest side. */ cellMm: number; mostCells: number; /** A cross-section up to this is thin, mm², where it stays so for `longMm`; the place goes on for `rootMm` into what it stands on. */ thinMm2: number; longMm: number; rootMm: number; /** How level a top is, how large, how thick the part is under it, and how far down the filling is denser; the solid layers of `shellMm` come first. */ flatNz: number; topMm2: number; leastMm: number; topMm: number; shellMm: number; /** The most places in one part, and how much of a place may lie in another before it is left out. */ most: number; inOther: number }
/** `mm3`: room for filling in it, without walls; what lies in a place before it is not counted again. */
export interface DensePlace { lo: [number, number, number]; hi: [number, number, number]; mm3: number }
type Mesh = { positions: ArrayLike<number>; indices: ArrayLike<number> };

interface Cells { n: [number, number, number]; c: number; /** From the lowest point to the highest, mm. */ high: number; at: [number, number, number]; full: Uint8Array; /** 1 where a level top is in the cell, over a part that is thick enough. */ top: Uint8Array }
function cellsOf({ positions: p, indices: x }: Mesh, r: DenseRules): Cells {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3]!, p[i]!); hi[i % 3] = Math.max(hi[i % 3]!, p[i]!); }
  const c = Math.max(r.cellMm, Math.max(...hi.map((h, k) => h - lo[k]!)) / r.mostCells), n = hi.map((h, k) => Math.max(1, Math.ceil((h - lo[k]!) / c))) as Cells['n'];
  const [nx, ny, nz] = n, full = new Uint8Array(nx * ny * nz), top = new Uint8Array(nx * ny * nz), columns: { z: number; up: number; level: boolean }[][] = Array.from({ length: nx * ny }, () => []);
  // Not quite through the middle of a cell, so that a line of cells hardly ever runs along an edge.
  const mx = lo[0]! + c * 0.50013, my = lo[1]! + c * 0.49971;
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, d] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!] as const, ax = p[a]!, ay = p[a + 1]!, bx = p[b]!, by = p[b + 1]!, dx = p[d]!, dy = p[d + 1]!, area = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    if (Math.abs(area) < 1e-12) continue;
    const uz = p[b + 2]! - p[a + 2]!, vz = p[d + 2]! - p[a + 2]!, level = area / Math.hypot(area, (by - ay) * vz - uz * (dy - ay), uz * (dx - ax) - (bx - ax) * vz) > r.flatNz;
    const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, dx) - mx) / c)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, dy) - my) / c));
    for (let j = Math.max(0, Math.ceil((Math.min(ay, by, dy) - my) / c)); j <= j1; j++) for (let i = Math.max(0, Math.ceil((Math.min(ax, bx, dx) - mx) / c)); i <= i1; i++) {
      const qx = mx + i * c, qy = my + j * c, s = ((bx - ax) * (qy - ay) - (by - ay) * (qx - ax)) / area, w = ((qx - ax) * (dy - ay) - (qy - ay) * (dx - ax)) / area;
      if (s < 0 || w < 0 || s + w >= 1) continue;
      columns[i + nx * j]!.push({ z: p[a + 2]! + w * uz + s * vz, up: area > 0 ? 1 : -1, level });
    }
  }
  columns.forEach((list, k) => {
    list.sort((a, b) => a.z - b.z);
    let deep = 0, from = 0;
    for (const { z, up, level } of list) {
      const was = deep;
      deep -= up;
      if (was <= 0 && deep > 0) from = z;
      if (was <= 0 || deep > 0) continue;
      const k0 = Math.max(0, Math.ceil((from - lo[2]!) / c - 0.5)), k1 = Math.min(nz - 1, Math.ceil((z - lo[2]!) / c - 0.5) - 1);
      for (let h = k0; h <= k1; h++) full[k + nx * ny * h] = 1;
      if (level && z - from >= r.leastMm && k1 >= k0) top[k + nx * ny * k1] = 1;
    }
  });
  return { n, c, high: hi[2]! - lo[2]!, at: lo as Cells['at'], full, top };
}

interface Box { lo: [number, number, number]; hi: [number, number, number] }
const grow = (b: Box, q: readonly number[]): void => { for (let a = 0; a < 3; a++) { b.lo[a] = Math.min(b.lo[a]!, q[a]!); b.hi[a] = Math.max(b.hi[a]!, q[a]! + 1); } };
const empty = (): Box => ({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
const sizeOf = ({ lo, hi }: Box): number => [0, 1, 2].reduce((v, a) => v * Math.max(0, hi[a]! - lo[a]!), 1);
/** Runs of thin cross-sections along one of the three ways, in cells. */
function thinAlong({ n, c, full }: Cells, axis: number, r: DenseRules): { box: Box; long: number }[] {
  const [u, v] = [(axis + 1) % 3, (axis + 2) % 3] as [number, number], step = [1, n[0], n[0] * n[1]], nu = n[u]!, nv = n[v]!, most = r.thinMm2 / (c * c), out: { box: Box; long: number }[] = [];
  let before = new Int32Array(nu * nv).fill(-1), runs: { box: Box; from: number; to: number; into: number }[] = [];
  const root = (i: number): number => { while (runs[i]!.into !== i) i = runs[i]!.into; return i; };
  for (let s = 0; s < n[axis]!; s++) {
    const here = new Int32Array(nu * nv).fill(-1), seen = new Uint8Array(nu * nv);
    for (let q = 0; q < nu * nv; q++) {
      const isFull = (k: number): boolean => full[(k % nu) * step[u]! + Math.floor(k / nu) * step[v]! + s * step[axis]!] === 1;
      if (seen[q] || !isFull(q)) continue;
      const list = [q];
      seen[q] = 1;
      for (let i = 0; i < list.length; i++) { const k = list[i]!, a = k % nu; for (const [ok, to] of [[a > 0, k - 1], [a < nu - 1, k + 1], [k >= nu, k - nu], [k < nu * (nv - 1), k + nu]] as const) if (ok && !seen[to] && isFull(to)) { seen[to] = 1; list.push(to); } }
      if (list.length > most) continue;
      // Goes on from the ones it lies on.
      const under = [...new Set(list.flatMap((k) => (before[k]! >= 0 ? [root(before[k]!)] : [])))];
      let run = under[0] ?? -1;
      if (run < 0) { run = runs.length; runs.push({ box: empty(), from: s, to: s, into: run }); }
      for (const o of under.slice(1)) { const b = runs[o]!; b.into = run; const a = runs[run]!; a.from = Math.min(a.from, b.from); for (let k = 0; k < 3; k++) { a.box.lo[k] = Math.min(a.box.lo[k]!, b.box.lo[k]!); a.box.hi[k] = Math.max(a.box.hi[k]!, b.box.hi[k]!); } }
      runs[run]!.to = s;
      for (const k of list) { here[k] = run; const at: number[] = []; at[axis] = s; at[u] = k % nu; at[v] = Math.floor(k / nu); grow(runs[run]!.box, at); }
    }
    before = here;
  }
  for (const [i, { box, from, to, into }] of runs.entries()) if (into === i && (to + 1 - from) * c >= r.longMm - 1e-9) {
    const more = r.rootMm / c;
    box.lo[axis]! -= more; box.hi[axis]! += more;
    out.push({ box, long: to + 1 - from });
  }
  runs = [];
  return out;
}
/** Level tops, each with what is right under it, in cells. */
function underTops({ n: [nx, ny, nz], c, top }: Cells, r: DenseRules): { box: Box; cells: number }[] {
  const out: { box: Box; cells: number }[] = [], seen = new Uint8Array(top.length), deep = (r.shellMm + r.topMm) / c;
  for (let q = 0; q < top.length; q++) {
    if (!top[q] || seen[q]) continue;
    const list = [q], box = empty();
    seen[q] = 1;
    for (let i = 0; i < list.length; i++) {
      const k = list[i]!, x = k % nx, y = Math.floor(k / nx) % ny, z = Math.floor(k / (nx * ny));
      grow(box, [x, y, z]);
      for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) if (a >= 0 && a < nx && b >= 0 && b < ny) for (const h of [z - 1, z, z + 1]) { const to = a + nx * (b + ny * h); if (h >= 0 && h < nz && top[to] && !seen[to]) { seen[to] = 1; list.push(to); } }
    }
    if (list.length * c * c < r.topMm2) continue;
    box.lo[2] = Math.max(0, box.lo[2] + 1 - deep);
    out.push({ box, cells: list.length });
  }
  return out;
}
/** The room for filling in a box: cells with others round them on their layer, one layer or more under a top. */
function roomIn({ n: [nx, ny, nz], c, full }: Cells, { lo, hi }: Box, taken: Uint8Array): number {
  let n = 0;
  const [x0, y0, z0] = lo.map((v) => Math.max(0, Math.round(v))) as [number, number, number], x1 = Math.min(nx - 1, Math.round(hi[0])), y1 = Math.min(ny - 1, Math.round(hi[1])), z1 = Math.min(nz - 1, Math.round(hi[2]));
  for (let z = z0; z < z1; z++) for (let y = Math.max(1, y0); y < y1; y++) for (let x = Math.max(1, x0); x < x1; x++) { const k = x + nx * (y + ny * z); if (full[k] && !taken[k] && full[k - 1] && full[k + 1] && full[k - nx] && full[k + nx] && full[k + nx * ny]) { taken[k] = 1; n++; } }
  return n * c * c * c;
}

/** The weak places of a part as it stands. `range`: heights over its foot that were chosen by hand; what lies there is counted for it first. */
export function densePlaces(mesh: Mesh, r: DenseRules, range?: readonly [number, number] | null, auto = true): { auto: DensePlace[]; range: DensePlace | null } {
  const g = cellsOf(mesh, r), taken = new Uint8Array(g.full.length), all: Box = { lo: [0, 0, 0], hi: [...g.n] };
  const real = (b: Box): DensePlace => ({ lo: b.lo.map((v, a) => g.at[a]! + g.c * Math.max(0, v)) as DensePlace['lo'], hi: b.hi.map((v, a) => g.at[a]! + g.c * Math.min(g.n[a]!, v)) as DensePlace['hi'], mm3: roomIn(g, b, taken) });
  // One that begins at the top or over it is no place in the part.
  const own = range && range[0] < g.high - 1e-3 ? real({ lo: [0, 0, range[0] / g.c], hi: [g.n[0], g.n[1], range[1] / g.c] }) : null;
  if (!auto) return { auto: [], range: own };
  const thin = [0, 1, 2].flatMap((a) => thinAlong(g, a, r)).sort((a, b) => b.long - a.long).map((t) => t.box), tops = underTops(g, r).sort((a, b) => b.cells - a.cells).map((t) => t.box), kept: Box[] = [];
  const both = (a: Box, b: Box): Box => ({ lo: a.lo.map((v, k) => Math.max(v, b.lo[k]!)) as Box['lo'], hi: a.hi.map((v, k) => Math.min(v, b.hi[k]!)) as Box['hi'] });
  for (const b of [...thin, ...tops]) { const now = both(b, all); if (kept.length < r.most && !kept.some((o) => sizeOf(both(o, now)) > r.inOther * sizeOf(now))) kept.push(now); }
  return { auto: kept.map(real), range: own };
}

/** What a place is in the file: a prism over the outline of the part, so that it does not reach into the part beside it. Null: they do not meet. */
export function prismIn(mesh: Mesh, { lo, hi }: Pick<DensePlace, 'lo' | 'hi'>): { positions: Float64Array; indices: number[] } | null {
  const xy: number[] = [];
  for (let i = 0; i < mesh.positions.length; i += 3) xy.push(mesh.positions[i]!, mesh.positions[i + 1]!);
  let poly = hullOf(xy);
  for (const [a, at, way] of [[0, lo[0], 1], [0, hi[0], -1], [1, lo[1], 1], [1, hi[1], -1]] as const) {
    poly = poly.flatMap((p, i): [number, number][] => { const q = poly[(i + 1) % poly.length]!, s = way * (p[a] - at), t = way * (q[a] - at), cross = (s > 0 && t < 0) || (s < 0 && t > 0) ? [[p[0] + (s / (s - t)) * (q[0] - p[0]), p[1] + (s / (s - t)) * (q[1] - p[1])] as [number, number]] : []; return [...(s >= 0 ? [p] : []), ...cross]; });
    if (poly.length < 3) return null;
  }
  const n = poly.length, turn = poly.reduce((v, p, i) => { const q = poly[(i + 1) % n]!; return v + p[0] * q[1] - q[0] * p[1]; }, 0), round = turn < 0 ? poly.reverse() : poly;
  if (Math.abs(turn) < 1e-3 || hi[2] - lo[2] < 1e-3) return null;
  const positions = Float64Array.from([lo[2], hi[2]].flatMap((z) => round.flatMap(([x, y]) => [x, y, z]))), indices: number[] = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(i, j, n + j, i, n + j, n + i); if (i > 0 && i + 1 < n) indices.push(0, i + 1, i, n, n + i, n + i + 1); }
  return { positions, indices };
}

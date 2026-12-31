/**
 * The kinds of support of ours that the second support test compares: a closed lid, a thin lid on thin walls, a wall with teeth and a wall with a gap.
 * THE CLOSED LID IS CHOSEN (`belowDefaults.kind`): that test is printed and rated, and the lid came off best and left the cleanest underside. The Print
 * page makes it by itself (lidSupport.ts). Here are the rules that all four share, found in the sliced layers of that test, and the lid itself:
 * - Room. A support ends one empty layer below the part AND keeps `sideMm` from it sideways. Layers are steps: with room upward alone, below a skin that
 *   rose at about 20 degrees, the step of the support came within 0.14 mm of the step of the part one layer higher.
 * - Teeth. A tooth is a stretch of the wall itself, two lines wide from the foot up. The slicer left out a block of 0.8 by 0.6 mm on top of a wall, and of
 *   teeth one line wide and 1.4 mm long it printed all below a flat skin but one of four below a round one.
 * - No needles. A lid is nowhere narrower than `lid.thinMm`, and stands nowhere more than `lid.spikeMm` higher than a round piece that wide could.
 * How large things are, and what the print said of each kind: `belowDefaults` (packages/defaults).
 */
import type { Mesh } from './writer';

export const BELOW_KINDS = ['lid', 'legs', 'teeth', 'gap'] as const;
/** `lid`: a closed block with an ironed top. `legs`: a thin lid on thin walls. `teeth`: thin walls that touch the part with a few teeth. `gap`: thin walls, nothing joined. */
export type BelowKind = (typeof BELOW_KINDS)[number];

export interface BelowRules {
  /** Left empty between a support and the part: upward, and sideways below a skin that slopes. */
  gapMm: number; sideMm: number;
  /** One line of the nozzle, as wide as the slicer draws it. */
  lineMm: number;
  /** A single line shorter than this is left out by the slicer. */
  shortestMm: number;
  tooth: { longMm: number; thickMm: number };
  lid: {
    /** It reaches this far round every place that needs something below it. */
    roundMm: number;
    /** Nowhere narrower, no piece smaller, nowhere lower than this above the plate. */
    thinMm: number; smallMm2: number; leastMm: number;
    /** How much higher than a round piece `thinMm` wide it may stand. */
    spikeMm: number;
    /** The thin lid of `legs`: so thick, and it reaches this far out from the wall that carries it. */
    thickMm: number; reachMm: number;
  };
}

/** The underside of a part seen from the plate, on a grid: the middle of cell i, j lies at x0 + i * cellMm, y0 + j * cellMm. `Field` of fan.ts is one. */
export interface Skin {
  x0: number; y0: number; nx: number; ny: number; cellMm: number;
  /** The lowest face that looks down over each cell, above the plate; Infinity where there is none. */
  lowest: ArrayLike<number>;
}

/** The cells within `mm` of the middle of a cell, as steps in x and y. */
function round(mm: number, cellMm: number): [number, number][] {
  const n = Math.ceil(mm / cellMm), out: [number, number][] = [];
  for (let v = -n; v <= n; v++) for (let u = -n; u <= n; u++) if (Math.hypot(u, v) * cellMm <= mm + 1e-9) out.push([u, v]);
  return out;
}
/** For every cell the lowest (or, `most`, the highest) of `of` within the steps of `k`; what lies outside the grid counts as `outside`. */
function within(of: ArrayLike<number>, { nx, ny }: Pick<Skin, 'nx' | 'ny'>, k: readonly [number, number][], most: boolean, outside: number): Float32Array {
  const out = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let z = most ? -Infinity : Infinity;
    for (const [u, v] of k) { const x = i + u, y = j + v, q = x >= 0 && y >= 0 && x < nx && y < ny ? of[y * nx + x]! : outside; z = most ? Math.max(z, q) : Math.min(z, q); }
    out[j * nx + i] = z;
  }
  return out;
}

/**
 * How high a support may stand in each cell: `gapMm` below the lowest skin within `sideMm` of it. Infinity where no skin is that near.
 * For a wall, give `sideMm` with half its thickness added: the room is kept from its edge.
 */
export function ceiling(s: Skin, gapMm: number, sideMm: number): Float32Array {
  const low = within(s.lowest, s, round(sideMm, s.cellMm), false, Infinity);
  for (let k = 0; k < low.length; k++) if (Number.isFinite(low[k]!)) low[k] = low[k]! - gapMm;
  return low;
}

/** Whether the slicer prints a short stretch of our support: `kept` two lines wide and as long as a tooth; `left out` narrower than two lines and no longer than the shortest line; else `unsure`: it printed some and left out others. */
export function stretch(longMm: number, wideMm: number, r: Pick<BelowRules, 'lineMm' | 'shortestMm' | 'tooth'>): 'kept' | 'unsure' | 'left out' {
  if (wideMm >= 2 * r.lineMm - 1e-9 && longMm >= r.tooth.longMm - 1e-9) return 'kept';
  return wideMm < 2 * r.lineMm - 1e-9 && longMm <= r.shortestMm + 1e-9 ? 'left out' : 'unsure';
}

/** Joined cells of a mask, four ways. */
function pieces(m: Uint8Array, nx: number): number[][] {
  const seen = new Uint8Array(m.length), out: number[][] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    const q = [s];
    seen[s] = 1;
    for (let h = 0; h < q.length; h++) { const j = q[h]!, x = j % nx; for (const t of [j - nx, j + nx, x ? j - 1 : -1, x < nx - 1 ? j + 1 : -1]) if (t >= 0 && t < m.length && m[t] && !seen[t]) { seen[t] = 1; q.push(t); } }
    out.push(q);
  }
  return out;
}

/**
 * How high a lid stands in each cell, -1 where there is none: below every cell of `need` and `lid.roundMm` round it, as high as `ceiling` allows,
 * without what is too narrow, too small or too low, and without needles.
 */
export function lidTops(s: Skin, need: ArrayLike<number>, r: BelowRules): Float32Array {
  const n = s.nx * s.ny, c = s.cellMm, room = ceiling(s, r.gapMm, r.sideMm), wanted = within(need, s, round(r.lid.roundMm, c), true, 0), thin = round(r.lid.thinMm / 2, c);
  const on = new Uint8Array(n);
  for (let k = 0; k < n; k++) on[k] = Number(wanted[k]! > 0 && Number.isFinite(room[k]!) && room[k]! >= r.lid.leastMm);
  // Nowhere narrower: what a round piece `thinMm` wide cannot cover goes.
  const core = within(on, s, thin, false, 0), wide = within(core, s, round(r.lid.thinMm / 2 + c / 2, c), true, 0), keep = new Uint8Array(n);
  for (let k = 0; k < n; k++) keep[k] = Number(on[k]! && wide[k]! > 0);
  for (const p of pieces(keep, s.nx)) if (p.length * c * c < r.lid.smallMm2) for (const k of p) keep[k] = 0;
  // No needles: no higher than such a piece could stand there, and a little.
  const tops = new Float32Array(n).fill(-1), high = new Float32Array(n);
  for (let k = 0; k < n; k++) high[k] = keep[k] ? room[k]! : 0;
  const flat = within(within(high, s, thin, false, 0), s, round(r.lid.thinMm / 2 + c / 2, c), true, 0);
  for (let k = 0; k < n; k++) { if (!keep[k]) continue; const z = Math.min(high[k]!, flat[k]! + r.lid.spikeMm); if (z >= r.lid.leastMm) tops[k] = z; }
  return tops;
}

/** Of a thin lid, what a wall carries: the cells within `lid.reachMm`, through the lid, of one where `wallTop` stands up into it. The others become -1. */
export function carried(tops: ArrayLike<number>, wallTop: ArrayLike<number>, s: Pick<Skin, 'nx' | 'ny' | 'cellMm'>, r: BelowRules): Float32Array {
  const n = s.nx * s.ny, far = new Int32Array(n).fill(-1), q: number[] = [], out = new Float32Array(n).fill(-1), most = r.lid.reachMm / s.cellMm;
  for (let k = 0; k < n; k++) if (tops[k]! > 0 && wallTop[k]! >= tops[k]! - r.lid.thickMm - 1e-6) { far[k] = 0; q.push(k); }
  for (let h = 0; h < q.length; h++) {
    const k = q[h]!, x = k % s.nx;
    if (far[k]! >= most) continue;
    for (const t of [k - s.nx, k + s.nx, x ? k - 1 : -1, x < s.nx - 1 ? k + 1 : -1]) if (t >= 0 && t < n && tops[t]! > 0 && far[t]! < 0) { far[t] = far[k]! + 1; q.push(t); }
  }
  for (let k = 0; k < n; k++) if (far[k]! >= 0) out[k] = tops[k]!;
  return out;
}

export interface Lid { mesh: Mesh; mm2: number; mm3: number }
/**
 * The lid as one closed body: a block from the plate up to `tops` or, with `thickMm`, a thin lid that thick, or, with `bottoms`, from there up in each
 * cell (a thin lid on walls: 0 where a wall stands). Every cell is a column; where two of them
 * meet, only what one has more than the other is a wall, and the walls are cut where a neighbour's corner lies, so that every edge has its partner.
 */
export function lidMesh(s: Skin, tops: ArrayLike<number>, thickMm?: number, bottoms?: ArrayLike<number>): Lid {
  const { nx, ny, cellMm: c } = s, positions: number[] = [], indices: number[] = [], ids = new Map<string, number>();
  const has = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < nx && j < ny && tops[j * nx + i]! > 0;
  // Heights in steps of a ten-thousandth, the same everywhere: a height kept as a short number is not found again among the corners otherwise.
  const step = (z: number): number => Math.round(z * 1e4) / 1e4, span = (i: number, j: number): [number, number] => { const t = step(tops[j * nx + i]!); return [bottoms ? step(Math.max(0, Math.min(t, bottoms[j * nx + i]!))) : thickMm === undefined ? 0 : step(Math.max(0, t - thickMm)), t]; };
  /** Corner i, j is the lower left one of cell i, j. */
  const at = (i: number, j: number, z: number): number => {
    const key = `${i} ${j} ${Math.round(z * 1e4)}`;
    let id = ids.get(key);
    if (id === undefined) { id = positions.length / 3; ids.set(key, id); positions.push(s.x0 + (i - 0.5) * c, s.y0 + (j - 0.5) * c, z); }
    return id;
  };
  /** The heights at which something ends at a corner. */
  const levels = new Map<number, number[]>(), corner = (i: number, j: number): number => j * (nx + 1) + i;
  let mm2 = 0, mm3 = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!has(i, j)) continue;
    const [b, t] = span(i, j);
    mm2 += c * c; mm3 += c * c * (t - b);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) { const l = levels.get(corner(i + u, j + v)) ?? []; l.push(b, t); levels.set(corner(i + u, j + v), l); }
  }
  for (const [k, l] of levels) levels.set(k, [...new Set(l.map((z) => Math.round(z * 1e4)))].sort((a, b) => a - b).map((z) => z / 1e4));
  const between = (i: number, j: number, z0: number, z1: number): number[] => levels.get(corner(i, j))!.filter((z) => z >= z0 - 1e-6 && z <= z1 + 1e-6);
  /** A wall from corner a to corner b between two heights, seen from its outside with a on the left. */
  const wall = (a: readonly [number, number], b: readonly [number, number], z0: number, z1: number): void => {
    const L = between(a[0], a[1], z0, z1).map((z) => at(a[0], a[1], z)), R = between(b[0], b[1], z0, z1).map((z) => at(b[0], b[1], z));
    let l = 0, r = 0;
    if (!L.length || !R.length) return;
    while (l < L.length - 1 || r < R.length - 1) {
      // Go up on the side whose next corner is lower.
      const left = r === R.length - 1 || (l < L.length - 1 && positions[3 * L[l + 1]! + 2]! <= positions[3 * R[r + 1]! + 2]!);
      if (left) { indices.push(L[l]!, R[r]!, L[l + 1]!); l++; } else { indices.push(L[l]!, R[r]!, R[r + 1]!); r++; }
    }
  };
  /** What of from..to is not in the other's from..to. */
  const bare = ([b, t]: [number, number], other: [number, number] | null): [number, number][] => (!other ? [[b, t]] : ([[b, Math.min(t, other[0])], [Math.max(b, other[1]), t]] as [number, number][]).filter(([p, q]) => q - p > 1e-6));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!has(i, j)) continue;
    const [b, t] = span(i, j), q = [at(i, j, t), at(i + 1, j, t), at(i + 1, j + 1, t), at(i, j + 1, t)], p = [at(i, j, b), at(i + 1, j, b), at(i + 1, j + 1, b), at(i, j + 1, b)];
    indices.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!, p[0]!, p[2]!, p[1]!, p[0]!, p[3]!, p[2]!);
    // Its four sides, each seen from outside: front, right, back, left.
    for (const [u, v, a, e] of [[0, -1, [i, j], [i + 1, j]], [1, 0, [i + 1, j], [i + 1, j + 1]], [0, 1, [i + 1, j + 1], [i, j + 1]], [-1, 0, [i, j + 1], [i, j]]] as const)
      for (const [z0, z1] of bare([b, t], has(i + u, j + v) ? span(i + u, j + v) : null)) wall(a, e, z0, z1);
  }
  return { mesh: { positions, indices }, mm2, mm3 };
}

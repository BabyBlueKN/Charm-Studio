/**
 * The closed lid below a real part: the kind of support of ours that came off best and left the cleanest underside in the second support test
 * (`belowDefaults`, packages/defaults). A block from the plate up to ONE EMPTY LAYER below every face that hangs, with an ironed top; it touches the
 * part nowhere, so the part is lifted off it.
 * - One empty layer, counted in layers as they are printed. For every cell: the lowest layer in which the part prints anything within the free room and
 *   half a line sideways; the lid ends where a layer ends, one whole layer below that. Taken from the smooth skin at the middle of each cell, as before,
 *   the lid was joined to real hair in specks (0.6 to 8.5 mm² in sliced layers): a strand or a tip between two middles was missed. Now 0.
 *   Below a skin that rises this gives two or three empty layers: loose is better than joined there.
 * - Only from the plate. What hangs over the part itself has nothing below it (`leftMm2`): that is said, and no other support is made for it here.
 * - It stands by itself (belowStand.ts): a tall narrow post gets a flat foot or a tie to a wider piece.
 * - Where the block takes long, the same lid as a thin lid on thin walls (`legs`, `legsBelow`): both are made, and Print chooses (figure.ts).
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
  /** Where the part begins in the air and stays apart for this height, it hangs, however steep or low it is there. */
  tipMm: number;
  /** The lid reaches this far round such a place, so that one alone is no smaller than `lid.smallMm2`. */
  tipRoundMm: number;
  /** Nothing stands nearer than this, seen from above, to what was painted against support. */
  redMm: number;
  /** Less than this that hangs is not worth a lid; a triangle counts as held with this share of it over the lid. */
  leastMm2: number; leastHeld: number;
  /** The thin lid on walls: so thick, on walls `wallMm` wide every `pitchMm`, with short walls across them every `crossMm`; lower than `solidMm` it stays a block; a lid thinner than `leastMm` gets a wall below it; every layer of it is `wideMm` wide at least; a piece of wall smaller than `standMm2` carries nothing. */
  legs: { thickMm: number; wallMm: number; pitchMm: number; crossMm: number; solidMm: number; leastMm: number; wideMm: number; standMm2: number };
  stand: StandRules;
}
export interface LidWish {
  /**
   * The layers of the part change in height, or it is one object with a part whose layers do: the list of layers is made after the support and is not known here.
   * The room is then the thickest layer the part may get (`thickMm`, the usual layer at least) below the skin: between the top of the lid and the skin there is
   * the middle of a layer for every list whose layers are no thicker, and that layer stays empty.
   */
  vary?: boolean; thickMm?: number;
  /** The tops of the layers its object really gets, from the plate up, where they are known: the room is counted in them, and one whole layer of that list stays empty. Goes before `vary`. */
  tops?: readonly number[];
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
  /** The same lid as a thin lid on thin walls (`legs`), for where the block takes long: its body, volume and the area of its sides, both sides of every wall. Null where it would be the same block. */
  legs: { mesh: Mesh; mm3: number; sideMm2: number } | null;
  /** The underside of the part and the top of the lid on one grid, heights above the lowest point of the part: to read the sliced layers against (belowRead.ts). */
  drawn: Skin & { top: Float32Array };
}

/**
 * The cells where the part begins in the air: from the lowest of them all that is joined to it within `tipMm` of height, where no way leads to anything lower.
 * What the slicer prints there has nothing below it, also where it comes to a point that is too steep to count as hanging. Lower than `fromMm` no lid has room.
 */
export function tipsOf({ nx, lowest }: Pick<Skin, 'nx' | 'lowest'>, tipMm: number, fromMm: number): number[] {
  const out: number[] = [], seen = new Int32Array(lowest.length).fill(-1), before = (a: number, b: number): boolean => lowest[a]! < lowest[b]! || (lowest[a] === lowest[b] && a < b), round = [-nx - 1, -nx, -nx + 1, -1, 1, nx - 1, nx, nx + 1];
  for (let s = 0; s < lowest.length; s++) {
    // The rim of the grid is empty, so each cell of the part has all its neighbors.
    if (!Number.isFinite(lowest[s]!) || lowest[s]! < fromMm || round.some((d) => before(s + d, s))) continue;
    const q = [s], most = lowest[s]! + tipMm;
    seen[s] = s;
    let low = false;
    for (let h = 0; h < q.length && !low; h++) for (const d of round) { const t = q[h]! + d; if (seen[t] === s || !(lowest[t]! <= most)) continue; if (before(t, s)) { low = true; break; } seen[t] = s; q.push(t); }
    if (!low) for (const t of q) out.push(t);
  }
  return out;
}

/** The underside of a part on a grid, with what of it hangs. */
function skinOf({ positions: p, indices: t }: Mesh, wish: LidWish, r: LidRules): Skin & { lowest: Float32Array; hangs: Uint8Array; tips: number[]; low: number; over: (q: number, each: (k: number, z: number) => void) => void } {
  const { lo, hi } = boundsOf([{ positions: p }]), c = r.cellMm, x0 = lo[0]! - 2 * c, y0 = lo[1]! - 2 * c, nx = Math.ceil((hi[0]! - x0) / c) + 3, ny = Math.ceil((hi[1]! - y0) / c) + 3, low = lo[2]!;
  const lowest = new Float32Array(nx * ny).fill(Infinity), hangs = new Uint8Array(nx * ny), asked = new Uint8Array(nx * ny), deep = -Math.cos((r.hangDeg * Math.PI) / 180);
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
    const l = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, n), hang = n / l < deep, may = wish.wanted?.(q) ?? true;
    over(q, (k, z) => { if (z < lowest[k]! - 1e-6) { lowest[k] = z; hangs[k] = Number(hang && may && z > r.fromMm); asked[k] = Number(may); } });
  }
  const tips = tipsOf({ nx, lowest }, r.tipMm, r.lid.leastMm + wish.layerMm).filter((k) => asked[k]);
  for (const k of tips) hangs[k] = 1;
  return { x0, y0, nx, ny, cellMm: c, lowest, hangs, tips, low, over };
}

/** So many times finer than the cells the underside is looked at, and so little above the middle of a layer a face still counts as printed in it. */
const FINE = 5, NEAR = 0.001;
/**
 * The lowest of the part over ALL of each cell. Taken at the middle of a cell only, a strand or a tip that lies between two middles was missed, and the
 * lid stood up into it: that is where sliced lids were joined to the part in specks. Looked at `FINE` times finer, and at every corner of a face.
 */
function lowestOver({ positions: p, indices: t }: Mesh, s: Pick<Skin, 'x0' | 'y0' | 'nx' | 'ny' | 'cellMm'>, low: number): Float32Array {
  const { nx, ny, cellMm: c } = s, f = c / FINE, fx = s.x0 - c / 2, fy = s.y0 - c / 2, out = new Float32Array(nx * ny).fill(Infinity);
  const put = (i: number, j: number, z: number): void => { if (i >= 0 && j >= 0 && i < nx && j < ny && z < out[j * nx + i]!) out[j * nx + i] = z; };
  for (let q = 0; q < t.length; q += 3) {
    const a = 3 * t[q]!, b = 3 * t[q + 1]!, d = 3 * t[q + 2]!, ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]! - low, ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - p[a + 2]!, vx = p[d]! - ax, vy = p[d + 1]! - ay, vz = p[d + 2]! - p[a + 2]!, n = ux * vy - uy * vx;
    // What looks up is never the lowest; a face that stands upright has its corners.
    if (n > 1e-9) continue;
    for (const [x, y, z] of [[ax, ay, az], [ax + ux, ay + uy, az + uz], [ax + vx, ay + vy, az + vz]] as const) put(Math.floor((x - fx) / c), Math.floor((y - fy) / c), z);
    if (n > -1e-12) continue;
    const i0 = Math.floor((Math.min(ax, ax + ux, ax + vx) - fx) / f), i1 = Math.floor((Math.max(ax, ax + ux, ax + vx) - fx) / f), j0 = Math.floor((Math.min(ay, ay + uy, ay + vy) - fy) / f), j1 = Math.floor((Math.max(ay, ay + uy, ay + vy) - fy) / f);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = fx + (i + 0.5) * f - ax, y = fy + (j + 0.5) * f - ay, u = (x * vy - y * vx) / n, v = (ux * y - uy * x) / n;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) put(Math.floor(i / FINE), Math.floor(j / FINE), az + u * uz + v * vz);
    }
  }
  return out;
}
/**
 * How high a lid may stand in each cell so that exactly one layer stays empty: it ends where a layer ends, one whole layer below the lowest layer in
 * which the part prints anything within `reachMm` sideways. The slicer prints the part in whole layers and a thin tip as wide as a line, so the room is
 * counted in layers as they are printed, not from the smooth skin. Infinity where no part is that near, 0 where a lid has no room.
 */
function roomInList(lowest: Float32Array, s: Skin, reachMm: number, tops: readonly number[]): Float32Array {
  const room = ceiling({ ...s, lowest }, 0, reachMm), n = tops.length, mid = (k: number): number => (tops[k]! + (k ? tops[k - 1]! : 0)) / 2;
  for (let k = 0; k < room.length; k++) {
    if (!Number.isFinite(room[k]!)) continue;
    // The first layer whose middle is not below the skin prints the part; the one before it stays empty, and the lid ends where that one begins.
    let a = 0, b = n;
    while (a < b) { const m = (a + b) >> 1; if (mid(m) >= room[k]! - NEAR) b = m; else a = m + 1; }
    room[k] = a < 2 ? 0 : tops[Math.min(a, n) - 2]!;
  }
  return room;
}
/** The same for even layers, without a list. */
function roomInLayers(lowest: Float32Array, s: Skin, reachMm: number, layerMm: number, firstMm: number): Float32Array {
  const room = ceiling({ ...s, lowest }, 0, reachMm);
  for (let k = 0; k < room.length; k++) {
    if (!Number.isFinite(room[k]!)) continue;
    // Layer j, counted from the second, has its middle at firstMm + (j + 0.5) layers; the part prints from the first middle that is not below it.
    const j = Math.ceil((room[k]! - NEAR - firstMm) / layerMm - 0.5);
    room[k] = j < 1 ? 0 : firstMm + (j - 1) * layerMm;
  }
  return room;
}

/**
 * Where a thin lid on walls begins in each cell of a lid that stands as columns `top`: 0 where a wall stands or the lid is low anyway, else so far below
 * its top that it is `thickMm` thick, and never lower than its neighbour towards a wall: every layer of it is then printed onto something beside it
 * that is there already, and nothing begins in the air. Where that would leave it too thin (a dip between walls), a wall goes below the dip.
 */
export function legsBelow(top: ArrayLike<number>, nx: number, ny: number, c: number, r: LidRules['legs']): Float32Array {
  const n = nx * ny, P = Math.max(4, Math.round(r.pitchMm / c)), Q = Math.max(P, Math.round(r.crossMm / c)), W = Math.max(1, Math.round(r.wallMm / c)), wide = Math.max(1, Math.round(r.wideMm / c)), wall = new Uint8Array(n), wish = new Float32Array(n), out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    if (!(top[k]! > 0)) continue;
    const i = k % nx, j = Math.floor(k / nx);
    // Long walls one way, and short ones across them like the joints of bricks: they hold each other up with less wall than a square grid.
    wall[k] = Number(j % P < W || (i + (Math.floor(j / P) % 2) * (Q >> 1)) % Q < W || top[k]! <= r.solidMm);
    // As thick as asked below the lowest top within `wideMm`: a step in the top does not cut it through, and below a steep skin every layer of it is that wide.
    let low = top[k]!;
    for (let v = -wide; v <= wide; v++) for (let u = -wide; u <= wide; u++) { const x = i + u, y = j + v, q = x >= 0 && y >= 0 && x < nx && y < ny ? top[y * nx + x]! : 0; if (q > 0 && q < low) low = q; }
    wish[k] = Math.max(0, low - r.thickMm);
  }
  for (let pass = 0; pass < 3; pass++) {
    // From the walls outwards, the lowest first: a cell begins no lower than the lowest way to a wall lets it.
    out.fill(-1);
    const heap: number[] = [], key = (k: number): number => out[k]!, push = (k: number): void => { heap.push(k); let a = heap.length - 1; while (a > 0) { const b = (a - 1) >> 1; if (key(heap[b]!) <= key(heap[a]!)) break; [heap[a], heap[b]] = [heap[b]!, heap[a]!]; a = b; } };
    const pop = (): number => { const first = heap[0]!, last = heap.pop()!; if (heap.length) { heap[0] = last; let a = 0; for (;;) { const l = 2 * a + 1, g = l + 1; let m = a; if (l < heap.length && key(heap[l]!) < key(heap[m]!)) m = l; if (g < heap.length && key(heap[g]!) < key(heap[m]!)) m = g; if (m === a) break; [heap[a], heap[m]] = [heap[m]!, heap[a]!]; a = m; } } return first; };
    // Only walls that the slicer prints and that stand carry a lid: not a stub smaller than `standMm2`, alone below the edge of the lid.
    const seen = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      if (!wall[k] || seen[k]) continue;
      const piece = [k]; seen[k] = 1;
      for (let a = 0; a < piece.length; a++) { const w = piece[a]!, i = w % nx; for (const q of [w - nx, w + nx, i ? w - 1 : -1, i < nx - 1 ? w + 1 : -1]) if (q >= 0 && q < n && wall[q] && !seen[q]) { seen[q] = 1; piece.push(q); } }
      if (piece.length * c * c >= r.standMm2) for (const w of piece) { out[w] = 0; push(w); }
    }
    while (heap.length) {
      const k = pop(), i = k % nx;
      for (const q of [k - nx, k + nx, i ? k - 1 : -1, i < nx - 1 ? k + 1 : -1]) if (q >= 0 && q < n && top[q]! > 0 && out[q]! < 0) { out[q] = Math.max(wish[q]!, out[k]!); push(q); }
    }
    // No wall reaches it, or it would be too thin: a wall below it, and once more.
    let more = 0;
    for (let k = 0; k < n; k++) if (top[k]! > 0 && !wall[k] && (out[k]! < 0 || top[k]! - out[k]! < r.leastMm)) { wall[k] = 1; more++; }
    if (!more) break;
  }
  for (let k = 0; k < n; k++) if (top[k]! > 0 && (wall[k] || out[k]! < 0)) out[k] = 0;
  return out;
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
  // The room in whole layers, taken from all of the underside and half a line further than the free room: a thin tip is printed as wide as a line.
  const under = lowestOver(part, s, s.low), reach = r.sideMm + r.lineMm / 2, room = wish.tops ? roomInList(under, s, reach, wish.tops) : wish.vary ? ceiling({ ...s, lowest: under }, Math.max(wish.layerMm, wish.thickMm ?? 0) + 2 * NEAR, reach) : roomInLayers(under, s, reach, wish.layerMm, wish.firstMm);
  // Below the second layer the layers are not one height apart: nothing so low.
  const inLayers = { ...s, lowest: room }, rules = { ...r, gapMm: 0, sideMm: 0, lid: { ...r.lid, leastMm: Math.max(r.lid.leastMm, wish.firstMm + wish.layerMm / 2) } };
  const need = Uint8Array.from(s.hangs), wider = Math.round((r.tipRoundMm - r.lid.roundMm) / c + 0.2);
  for (const k of s.tips) if (s.hangs[k]) for (let b = -wider; b <= wider; b++) for (let a = -wider; a <= wider; a++) if (a * a + b * b <= wider * wider && need[k + b * nx + a] === 0) need[k + b * nx + a] = 1;
  const tops = lidTops(inLayers, need, rules), cols = new Float32Array(n);
  for (let k = 0; k < n; k++) cols[k] = Math.max(0, tops[k]!);
  // Ties and feet keep half their width more from the part.
  const stood = steadied({ nx, ny, cellMm: c, top: cols, room: ceiling(inLayers, 0, r.stand.tie.thickMm / 2) }, r.stand), top = stood.top;
  let held = 0, high = 0, foot = 0;
  for (let k = 0; k < n; k++) { if (top[k]! > 0) { foot++; high = Math.max(high, top[k]!); } if (s.hangs[k] && tops[k]! > 0 && top[k]! > 0) held++; }
  if (!held) return null;
  /** The area of the upright faces, which the line round each layer follows. `from`: where each column begins, for the thin lid. */
  const sides = (from?: ArrayLike<number>): number => {
    const at = (i: number, j: number): [number, number] => { if (i < 0 || j < 0 || i >= nx || j >= ny) return [0, 0]; const z = Math.max(0, top[j * nx + i]!); return [z, z > 0 && from ? Math.min(z, from[j * nx + i]!) : 0]; };
    let mm2 = 0;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const [a, b] = at(i, j); for (const [u, v] of [[i - 1, j], [i, j - 1]] as const) { const [e, g] = at(u, v); mm2 += (a - b + e - g - 2 * Math.max(0, Math.min(a, e) - Math.max(b, g))) * c; } }
    return mm2;
  };
  const shown = Float32Array.from(top, (z) => (z > 0 ? z : -1)), lifted = (m: Mesh): Mesh => { const positions = Float64Array.from(m.positions); for (let i = 2; i < positions.length; i += 3) positions[i] = positions[i]! + s.low; return { positions, indices: Uint32Array.from(m.indices) }; };
  const lid = lidMesh(s, shown), from = legsBelow(top, nx, ny, c, r.legs), thin = from.some((z) => z > 0) ? lidMesh(s, shown, undefined, from) : null;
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
  return { mesh: lifted(lid.mesh), legs: thin && { mesh: lifted(thin.mesh), mm3: thin.mm3, sideMm2: sides(from) }, mm3: lid.mm3, footMm2: foot * c * c, hangMm2: hang * c * c, heldMm2: held * c * c, held: over, leftMm2, highMm: high, sideMm2: sides(), lever: stood.pieces[0]?.lever ?? 0, ties: stood.ties, feet: stood.feet, drawn: { x0: s.x0, y0: s.y0, nx, ny, cellMm: c, lowest: s.lowest, top: shown } };
}

/**
 * Which lid Print makes: the one that was asked for; by itself the thin lid on walls only where the block takes long or stands tall, and where the thin
 * one is clearly quicker by the estimate (`gainMin`), since it came off less easily in the test print. `thinMin` null: there is no thin one.
 */
export function lidKind(closedMin: number, thinMin: number | null, highMm: number, asked: false | 'lid' | 'legs', r: { fromMin: number; fromHighMm: number; gainMin: number }): 'lid' | 'legs' {
  if (thinMin === null) return 'lid';
  if (asked) return asked;
  return (closedMin > r.fromMin || highMm > r.fromHighMm) && thinMin <= closedMin - r.gainMin ? 'legs' : 'lid';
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

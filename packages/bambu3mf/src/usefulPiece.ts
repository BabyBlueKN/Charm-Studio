/**
 * A purge piece for a whole figure in many filaments that is worth keeping: a pencil cup, a castle tower or a plant pot in place of the prime tower. Its wall is made of
 * rings, one for each filament of a layer and each as wide as that filament needs after a change. A layer with fewer filaments has a thinner wall, one without a change just the outermost
 * ring, so there is never a gap. The wall grows inwards no faster than 45 degrees, so nothing needs support. NOT TESTED in print.
 */
import type { Config, Mesh, PartInput } from './writer';

export type UsefulShape = 'cup' | 'castle' | 'planter';
export const isUseful = (s: string | undefined): s is UsefulShape => s === 'cup' || s === 'castle' || s === 'planter';
export interface UsefulRules {
  /** Lower than this it is of no use, mm. */
  leastMm: number;
  /** Half the width of the body: the one that takes least is chosen, mm. */
  radiusMm: readonly number[];
  /** What each filament gives to it at least on a layer with a change, mm³. */
  volumeMm3: number;
  /** What is left open at least, across, mm. */
  openMm: number;
  /** How wide a ring can be, mm: the first that takes enough. The first is two lines. */
  ringMm: readonly number[];
  floorMm: number;
  /** The outermost ring goes over to another filament after so many mm, where there is one: that makes the stripes. */
  bandMm: number;
  /** Corners of an outline. */
  points: number;
  /** Waves around the cup, and how deep they are, mm. */
  waves: number; waveMm: number;
  /** The castle: how far its base and its top stand out, how high these are, and its battlements. All mm. */
  castle: { baseMm: number; baseHighMm: number; topMm: number; topHighMm: number; merlons: number; merlonMm: number; merlonThickMm: number };
  /** The pot is so much narrower at the plate, as a share. */
  narrow: number;
}
interface Ring { filament: number; /** From the outside inwards, mm. */ from: number; to: number }
export interface UsefulPiece { parts: PartInput[]; wide: number; deep: number; topMm: number; mm3: number; /** The least that a filament gives to it on a layer with a change, mm³. */ leastMm3: number }
export interface UsefulInput {
  /** The filaments of each layer, and whether it takes the first plastic after a change. Up to the last layer of the piece. */
  uses: readonly (readonly number[])[];
  takes: (k: number) => boolean;
  border: (k: number) => number;
  settings: Config;
}

/** How far the outline is from the middle at each corner, less the waves, at a height; and where that bends. */
function profile(shape: UsefulShape, R: number, topMm: number, r: UsefulRules): { at: (z: number) => number; knots: number[]; most: number } {
  const { castle: C } = r;
  if (shape === 'cup') return { at: () => R, knots: [], most: R };
  if (shape === 'planter') return { at: (z) => R * (1 - r.narrow * (1 - Math.min(1, z / topMm))), knots: [topMm], most: R };
  // Out at 45 degrees at most, below what is around the battlements.
  const low = C.baseHighMm, high = topMm - C.topHighMm, out = high - C.topMm;
  return { at: (z) => R + (z < low ? C.baseMm * (1 - z / low) : 0) + (z > out ? C.topMm * Math.min(1, (z - out) / C.topMm) : 0), knots: [low, out, high, topMm], most: R + Math.max(C.baseMm, C.topMm) };
}

/** Null where it would be too low, or no size has room for the filaments of a layer. */
export function usefulPiece(shape: UsefulShape, { uses, takes, border, settings }: UsefulInput, r: UsefulRules): UsefulPiece | null {
  const { volumeMm3 } = r;
  const count = uses.length, topMm = border(count);
  if (topMm < r.leastMm) return null;
  const rings = uses.map((u, k) => (takes(k) ? u.length : 1)), high = (k: number): number => border(k + 1) - border(k), n = r.points;
  const wave = Array.from({ length: n }, (_, i) => (shape === 'cup' ? r.waveMm * Math.cos((2 * Math.PI * r.waves * i) / n) : 0));
  /** Area between two distances from the outline, whose mean radius is `m`. The waves add next to nothing. */
  const area = (m: number, from: number, to: number): number => (n / 2) * Math.sin((2 * Math.PI) / n) * ((m - from) ** 2 - (m - to) ** 2);
  let found: { R: number; w: number[]; p: ReturnType<typeof profile>; least: number; cost: number } | null = null;
  for (const R of r.radiusMm) {
    const p = profile(shape, R, topMm, r), w: number[] = [], known = new Map<string, number>();
    let least = Infinity, cost = 0;
    for (let k = 0; k < count; k++) {
      const m = Math.min(p.at(border(k)), p.at(border(k + 1))), c = rings[k]!, enough = (v: number): boolean => !takes(k) || area(m, (c - 1) * v, c * v) * high(k) >= volumeMm3, key = `${takes(k)} ${m.toFixed(1)} ${c} ${high(k).toFixed(3)}`;
      // The innermost ring is the shortest: so wide that it takes enough.
      const v = known.get(key) ?? r.ringMm.find((v) => 2 * (m - r.waveMm - c * v) >= r.openMm && enough(v)) ?? 0;
      if (!v) { cost = Infinity; break; }
      known.set(key, v);
      w.push(v);
      if (takes(k)) least = Math.min(least, area(m, (c - 1) * v, c * v) * high(k));
      cost += area(m, 0, c * v) * high(k);
    }
    if (cost < Infinity && (!found || cost < found.cost)) found = { R, w, p, least, cost };
  }
  if (!found) return null;
  const { w, p } = found, mid = p.most + (shape === 'cup' ? r.waveMm : 0);

  // How thick the wall is on every layer: as its rings need, and so that the layer above does not hang.
  const thick = rings.map((c, k) => c * w[k]!);
  if (shape === 'castle') thick[count - 1] = Math.max(thick[count - 1]!, r.castle.merlonThickMm);
  for (let k = count - 2; k >= 0; k--) thick[k] = Math.max(thick[k]!, thick[k + 1]! - high(k) - (p.at((border(k + 1) + border(k + 2)) / 2) - p.at((border(k) + border(k + 1)) / 2)));
  // Which filament has which ring: each keeps its place as long as it is there, but the outermost one gives way after a while.
  const layers: Ring[][] = [];
  let order: number[] = [], since = 0;
  for (let k = 0; k < count; k++) {
    const now = uses[k]!, was = order[0];
    order = [...order.filter((f) => now.includes(f)), ...now.filter((f) => !order.includes(f))];
    if (order.length > 1 && order[0] === was && border(k) - since >= r.bandMm) order.push(order.shift()!);
    if (order[0] !== was) since = border(k);
    // Without a change there is one filament that is there anyway.
    layers.push(order.slice(0, rings[k]).map((filament, i, all) => ({ filament, from: i * w[k]!, to: i === all.length - 1 ? thick[k]! : (i + 1) * w[k]! })));
  }

  const made = new Map<number, { positions: number[]; indices: number[] }>();
  let mm3 = 0;
  const meshOf = (f: number) => { let m = made.get(f); if (!m) made.set(f, (m = { positions: [], indices: [] })); return m; };
  const point = (i: number, z: number, d: number): [number, number, number] => { const a = (2 * Math.PI * i) / n, q = p.at(z) + wave[i % n]! - d; return [mid + q * Math.cos(a), mid + q * Math.sin(a), z]; };
  /** From corner `a` to corner `b` of the outline, all around where they are `n` apart. */
  const wall = (f: number, from: number, to: number, z0: number, z1: number, a = 0, b = n, still = false): void => {
    const { positions, indices } = meshOf(f), whole = b - a === n, m = whole ? n : b - a + 1, o = positions.length / 3, z = still ? topMm : null;
    for (const h of [z0, z1]) for (const d of [to, from]) for (let i = 0; i < m; i++) { const [x, y] = point(a + i, z ?? h, d); positions.push(x, y, h); }
    const quad = (p0: number, p1: number, p2: number, p3: number): void => void indices.push(o + p0, o + p1, o + p2, o + p0, o + p2, o + p3);
    // The places: inside below, outside below, inside above, outside above.
    for (let i = 0; i < (whole ? n : m - 1); i++) { const j = (i + 1) % m; quad(i, j, m + j, m + i); quad(2 * m + i, 3 * m + i, 3 * m + j, 2 * m + j); quad(m + i, m + j, 3 * m + j, 3 * m + i); quad(i, 2 * m + i, 2 * m + j, j); }
    if (!whole) { const e = m - 1; quad(0, m, 3 * m, 2 * m); quad(e, 2 * m + e, 3 * m + e, m + e); }
    mm3 += ((area(p.at(z ?? z0), from, to) + area(p.at(z ?? z1), from, to)) / 2) * (z1 - z0) * ((b - a) / n);
  };
  // Layers that are alike become one ring, as far as the outline goes straight up or down.
  const open = new Map<string, number>(), close = (key: string, from: number, to: number): void => {
    const [f, a, b] = key.split(' ').map(Number) as [number, number, number], z0 = border(from), z1 = border(to), cuts = [z0, ...p.knots.filter((z) => z > z0 + 1e-6 && z < z1 - 1e-6), z1];
    for (let i = 1; i < cuts.length; i++) wall(f, a, b, cuts[i - 1]!, cuts[i]!);
  };
  for (let k = 0; k <= count; k++) {
    const now = new Set((layers[k] ?? []).map((g) => `${g.filament} ${g.from} ${g.to}`));
    for (const [key, from] of open) if (!now.has(key)) { close(key, from, k); open.delete(key); }
    for (const key of now) if (!open.has(key)) open.set(key, k);
  }
  // The floor, in the filament of the innermost ring.
  for (let k = 0; k < count && border(k) < r.floorMm - 1e-6; k++) {
    const last = layers[k]!.at(-1)!, { positions, indices } = meshOf(last.filament), o = positions.length / 3, z = [border(k), border(k + 1)];
    for (const h of z) for (let i = 0; i < n; i++) positions.push(...point(i, h, last.to));
    for (let i = 1; i < n - 1; i++) indices.push(o, o + i + 1, o + i, o + n, o + n + i, o + n + i + 1);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(o + i, o + j, o + n + j, o + i, o + n + j, o + n + i); }
    mm3 += area(p.at(z[0]!), last.to, p.at(z[0]!)) * (z[1]! - z[0]!);
  }
  // Battlements stand on the last layer, where no filament changes any more.
  let end = topMm;
  if (shape === 'castle') {
    const { merlons, merlonMm, merlonThickMm } = r.castle, each = n / merlons, f = layers[count - 1]![0]!.filament;
    end = topMm + merlonMm;
    for (let i = 0; i < merlons; i++) wall(f, 0, merlonThickMm, topMm, end, Math.round(i * each), Math.round((i + 0.55) * each), true);
  }
  return { parts: [...made].sort((a, b) => a[0] - b[0]).map(([filament, mesh]): PartInput => ({ name: 'Purge piece', filament, settings, mesh: mesh as Mesh, strip: true })), wide: 2 * mid, deep: 2 * mid, topMm: end, mm3, leastMm3: found.least };
}

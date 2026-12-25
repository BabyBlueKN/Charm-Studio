/**
 * A dome printed standing on its edge, with a brace (CX-58; owner, 2026-12-23: "whichever degree that makes it self supported without relying on
 * support, and the brace is to keep it secured").
 *
 * HOW FAR IT LEANS is searched by one degree. Counted is what hangs, in places wide enough to matter (`wideMm`): flatter than `failDeg` from upright, where the
 * outer line of a layer has nothing under it, and flatter than `roughDeg`, where it prints but gets rough. Finished skin that would fail counts most; then what hangs just above
 * the plate, which nothing round that stands on its edge can avoid; then hidden faces, which may come out rough. No support of the slicer is meant to be used.
 *
 * THE BRACE only keeps it steady. It stands on the hidden side:
 * - a thin fin, a triangle upright on the plate: its long side follows the hidden face a gap away, and it gets narrower to the top;
 * - a narrow strip along that side, and further out a second thin triangle across it, wide at the plate: so it bends neither way;
 * - small necks from the strip into flat places of the hidden face, thinnest at the face, that break off by hand;
 * - a flat base under all of it, one piece with one layer round the points the part stands on, so that it holds from the first layer.
 * What it carries besides: finished skin just above the plate that would fail gets a low thin wall on that base, one empty layer below it.
 * And a pin of the hidden face that sticks out over the brace gets a thin rib from the strip, one empty layer below it, so that its underside does not sag.
 * All walls are upright, narrower to the top or lean 45° at most, so the brace prints without support. NOTHING HERE HAS BEEN PRINTED.
 */
import type { Manifold } from 'manifold-3d';
import { prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { goodPlace, type PropSizes } from './props';
import { CELL, chain, connected, facesOf, halfDisc, normalOf, opening, RAD, tidy, Under, volumeGrams, wallsUnder, type Faces, type Post, type ShellWaySizes } from './shellWay';
import { growthOf, judge, type Standing, type StandSizes } from './stand';
import { turnedTo } from './standWay';
import { edges } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface BraceSizes {
  /** How far the opening may look up from level, degrees: from and to, by one. And how many ways round are tried before those beside the best. */
  leanDeg: readonly [number, number];
  ways: number;
  /** What leans more than this from upright gets rough, or fails; and what is narrower than this holds itself, mm. */
  roughDeg: number;
  failDeg: number;
  wideMm: number;
  /** Below this height what hangs can be carried from the base, mm. */
  lowMm: number;
  /** One mm2 of finished skin above that which fails counts as much as this many of low skin that gets rough; the same of a hidden face that fails. */
  failCosts: number;
  hiddenCosts: number;
  /** And of each mm its weight lies beyond the points it stands on, away from the brace. */
  aheadCosts: number;
  /** So much finished skin above the plate may lean more than `failDeg` before it is said that the part does not carry itself, mm2. */
  leftMm2: number;
  /** Walls: whole lines wide, mm. */
  wallMm: number;
  /** So far the strip goes on above its highest neck to a pin that it can carry, mm. */
  stripUpMm: number;
  /** The strip along the part, across, and how wide the fin is at its top, mm. */
  stripMm: number;
  tipMm: number;
  /** Tried from the smallest on: how far the fin reaches out on the plate, how wide the triangle across it is there, and from neck to neck upward, mm. */
  steps: readonly { outMm: number; acrossMm: number; neckEveryMm: number }[];
  /** The triangle across it: how high, as a share of its width. */
  acrossHigh: number;
  /** The base: bars this wide, and one layer round where the part stands, this far out, mm. */
  barMm: number;
  toeMm: number;
  /** The brace is worth it when it takes at most this share of what the part weighs. */
  gramsShare: number;
  /** The best `tries` ways up are tried with a brace; when none of them can be held, those that cost at most `nearCost` times the best one too. */
  tries: number;
  nearCost: number;
}

/** What hangs as a part lies, mm2 seen from below: finished skin near the plate and above that, and hidden faces. */
export interface Hangs { low: number; high: number; hidden: number }
/** How a part looks standing up one way, before it is held. */
export interface StandLook {
  /** What points down, in the part as it was given; and how far it leans, degrees. */
  down: Vec3;
  leanDeg: number;
  /** Gets rough, and fails (which is part of it). */
  rough: Hangs;
  fails: Hangs;
  /** Finished skin that lies nearly level, mm2. */
  flatMm2: number;
  /** How far its weight lies beyond the points it stands on, away from its hidden side, mm. */
  aheadMm: number;
  heightMm: number;
  cost: number;
}
export interface Brace {
  /** The part as it lies, with its brace, in one piece; `source` of the brace is -1. And the brace alone. */
  mesh: Local;
  support: TriMesh;
  necks: { at: Vec3; normal: Vec3 }[];
  /** As in `ShellSupport`: finished skin with a wall one empty layer below it, hidden face with necks, and finished skin that lies on the plate. */
  marks: { finishedMm2: number; hiddenMm2: number; plateMm2: number };
  /** Low walls under finished skin near the plate that would fail. */
  lowWalls: number;
  /** Pins with a rib below them: the middle of the rib's top; and those that would sag and cannot be reached. */
  ribs: Vec3[];
  unreached: Vec3[];
  grams: number;
  stands: Standing;
  outMm: number;
  acrossMm: number;
}
export interface Upright {
  worth: boolean;
  /** Every finished place above the lowest edge carries itself. */
  carriesItself: boolean;
  words: string;
  look: StandLook | null;
  made: Brace | null;
  /** All that were looked at, to say why this one. */
  tried: StandLook[];
}

/** What sticks out farther than this without anything below it gets a rib, mm. */
const STICKS_MM = 2;
/** A rib is this wide at its top, mm. */
const SHELF_MM = 3.2;
const POST_MM = 0.5, STEP_MM = 1, SPECK_MM3 = 0.5;
/** The strip follows the part inward and outward no faster than this, mm for each mm up. */
const FOLLOW = 0.7;
/** A neck longer than this is a stick, mm. */
const LONGEST_MM = 1.6;
/** A face that looks this much toward the brace can be held. */
const FACING = 0.8;
/** Two hanging places over one another belong together when they are no farther apart in height, mm. */
const SAME_MM = 2;
/** How far to either side is looked, one after the other, degrees. */
const FINER_DEG = [12, 8, 5, 3, 2, 1];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The offsets of a disc `wideMm` across on the grid. */
const disc = (wideMm: number): [number, number][] => {
  const r = Math.max(1, Math.round(wideMm / 2 / CELL)), out: [number, number][] = [];
  for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (i * i + j * j <= r * r) out.push([i, j]);
  return out;
};

/** How wide a spot of `hanging` is, mm. */
export const HANGING_CELL_MM = CELL;
/** What leans more than `deg` from upright in places at least `wideMm` wide, at every height, not only the lowest: as spots of a grid, each `CELL` square. */
export function hanging(laid: TriMesh, hidden: Uint8Array, deg: number, wideMm: number): { x: number; y: number; z: number; hidden: boolean }[] {
  const { positions: p, indices: x } = laid, over = Math.sin(deg * RAD), OFF = 1 << 14, WIDE = 1 << 15, key = (i: number, j: number): number => (i + OFF) * WIDE + j + OFF, cells = new Map<number, { z: number; hidden: boolean }[]>();
  for (let t = 0; t < hidden.length; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!;
    const ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - az, vx = p[c]! - ax, vy = p[c + 1]! - ay, vz = p[c + 2]! - az, nz = ux * vy - uy * vx, long = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz);
    if (!(-nz > over * long)) continue;
    for (let i = Math.ceil((ax + Math.min(0, ux, vx)) / CELL); i * CELL <= ax + Math.max(0, ux, vx); i++) for (let j = Math.ceil((ay + Math.min(0, uy, vy)) / CELL); j * CELL <= ay + Math.max(0, uy, vy); j++) {
      const qx = i * CELL - ax, qy = j * CELL - ay, s = (qx * vy - qy * vx) / nz, r = (ux * qy - uy * qx) / nz;
      if (s < 0 || r < 0 || s + r > 1) continue;
      const k = key(i, j), all = cells.get(k), spot = { z: az + s * uz + r * vz, hidden: !!hidden[t] };
      if (all) all.push(spot);
      else cells.set(k, [spot]);
    }
  }
  const near = disc(wideMm), kept: { x: number; y: number; z: number; hidden: boolean }[] = [], has = (k: number, z: number): boolean => !!cells.get(k)?.some((q) => Math.abs(q.z - z) < SAME_MM);
  const inner = new Map<number, number[]>();
  for (const [k, all] of cells) { const z = all.filter((q) => near.every(([i, j]) => has(k + i * WIDE + j, q.z))).map((q) => q.z); if (z.length) inner.set(k, z); }
  for (const [k, all] of cells) for (const q of all) if (near.some(([i, j]) => inner.get(k + i * WIDE + j)?.some((z) => Math.abs(z - q.z) < SAME_MM))) kept.push({ x: (Math.floor(k / WIDE) - OFF) * CELL, y: ((k % WIDE) - OFF) * CELL, ...q });
  return kept;
}

/** What does not change when the part is turned: its faces, the middle of its weight, and the way its hidden face looks. */
interface Known { hidden: Uint8Array; faces: Faces; middle: Vec3; open: Vec3 }
function known(part: Local): Known {
  const { positions: p, indices: x } = part, hidden = Uint8Array.from(part.source, (q) => Number(q === -1)), faces = facesOf(part), middle: Vec3 = [0, 0, 0], open: Vec3 = [0, 0, 0];
  let volume = 0;
  for (let t = 0; t < hidden.length; t++) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], v = p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
    volume += v;
    for (let k = 0; k < 3; k++) { middle[k]! += (v * (p[a + k]! + p[b + k]! + p[c + k]!)) / 4; if (hidden[t]) open[k]! += faces.area[t]! * faces.normal[3 * t + k]!; }
  }
  return { hidden, faces, middle: middle.map((v) => v / volume) as Vec3, open };
}

function look(part: Local, { hidden, faces, middle, open }: Known, down: Vec3, leanDeg: number, flatDeg: number, firstMm: number, s: BraceSizes): StandLook {
  const laid = turnedTo(part, down), flat = Math.cos(flatDeg * RAD), p = part.positions;
  const sums = (deg: number): Hangs => {
    const h: Hangs = { low: 0, high: 0, hidden: 0 };
    for (const q of hanging(laid, hidden, deg, s.wideMm)) if (q.z > firstMm) h[q.hidden ? 'hidden' : q.z < s.lowMm ? 'low' : 'high'] += CELL * CELL;
    return h;
  };
  const rough = sums(s.roughDeg), fails = sums(s.failDeg), n = faces.normal, back = dot(open, down), side = unit(open.map((v, k) => v - back * down[k]!) as Vec3);
  let flatMm2 = 0, low = -Infinity, high = Infinity, stood = -Infinity;
  for (let t = 0; t < hidden.length; t++) if (!hidden[t] && -(n[3 * t]! * down[0] + n[3 * t + 1]! * down[1] + n[3 * t + 2]! * down[2]) > flat) flatMm2 += faces.area[t]!;
  for (let i = 0; i < p.length; i += 3) { const d = p[i]! * down[0] + p[i + 1]! * down[1] + p[i + 2]! * down[2]; low = Math.max(low, d); high = Math.min(high, d); }
  for (let i = 0; i < p.length; i += 3) if (p[i]! * down[0] + p[i + 1]! * down[1] + p[i + 2]! * down[2] > low - firstMm) stood = Math.max(stood, -(p[i]! * side[0] + p[i + 1]! * side[1] + p[i + 2]! * side[2]));
  const aheadMm = -dot(middle, side) - stood;
  return { down, leanDeg, rough, fails, flatMm2, aheadMm, heightMm: low - high, cost: rough.low + s.failCosts * fails.high + s.hiddenCosts * fails.hidden + s.aheadCosts * Math.max(0, aheadMm) };
}

/**
 * The brace for a part as it stands on the plate, its lowest point at z = 0, on the side `out` (across the plate) where its hidden face looks. Null when none of `steps`
 * makes it stand, or no flat hidden place is high enough to hold it. `keepOff`: 1 for each triangle where no neck may go. `offSkin`: the layer round the points it stands on lies on its hidden side only, not along what shows.
 */
export function braceFor(engine: Engine, part: Local, out: readonly [number, number], keepOff: Uint8Array | null, stand: StandSizes, shell: ShellWaySizes, s: BraceSizes, props: PropSizes, offSkin = false): Brace | null {
  const hidden = Uint8Array.from(part.source, (q) => Number(q === -1)), faces = facesOf(part), p = part.positions, tree = new TriTree(p, part.indices), u = new Under(part, faces, CELL);
  const o: Vec3 = [out[0], out[1], 0], side: Vec3 = [-out[1], out[0], 0];
  /* Seen from where the brace stands: how far out the part reaches at each spot across and up. */
  const seen: Local = { ...part, positions: new Float32Array(p.length) };
  for (let i = 0; i < p.length; i += 3) seen.positions.set([-(side[0] * p[i]! + side[1] * p[i + 1]!), p[i + 2]!, -(o[0] * p[i]! + o[1] * p[i + 1]!)], i);
  const front = new Under(seen, facesOf(seen), CELL), reach = (a: number, z: number, r: number): number => -front.near(-a, z, r);
  let height = 0, left = Infinity, right = -Infinity;
  for (let i = 0; i < p.length; i += 3) { const a = side[0] * p[i]! + side[1] * p[i + 1]!; height = Math.max(height, p[i + 2]!); left = Math.min(left, a); right = Math.max(right, a); }
  const mid = (left + right) / 2;
  const good = (a: number, z: number): { at: Vec3; normal: Vec3 } | null => {
    const c = front.over(-a, z), t = c < 0 ? -1 : front.tri[c]!;
    if (t < 0 || !hidden[t] || keepOff?.[t]) return null;
    const normal = normalOf(faces, t), facing = dot(normal, o), far = -front.low[c]!, at: Vec3 = [side[0] * a + o[0] * far, side[1] * a + o[1] * far, z];
    if (facing < FACING) return null;
    // On the face itself, not at the middle of its cell.
    const i = 3 * part.indices[3 * t]!, off = dot(normal, [p[i]! - at[0], p[i + 1]! - at[1], p[i + 2]! - at[2]]) / facing;
    const spot = { at: [at[0] + o[0] * off, at[1] + o[1] * off, z] as Vec3, normal, hidden: true };
    return goodPlace(tree, (k) => normalOf(faces, k), hidden, keepOff, spot, props) ? spot : null;
  };
  /* Pins and the like that stick out toward the brace: with a free way below them, farther than they hold themselves. */
  const pins = sagging(part, hidden, o, side, s).flatMap((q) => {
    const z = q.at[2], out = Math.max(...q.low.keys()) * POST_MM, behind = reach(q.a, z - 1, props.rootMm / 2);
    return Number.isFinite(behind) && out - behind > STICKS_MM ? [{ ...q, from: behind + props.sideGapMm, to: out }] : [];
  });
  /* Where the fin goes: along the line across which the most necks fit, near the middle of the part. */
  const pair = s.stripMm / 2 - props.rootMm, levels = Array.from({ length: Math.floor(height / 3) }, (_, i) => props.leastMm + 3 * i);
  const under = (fin: number, a: number): boolean => Math.abs(a - fin) <= (s.stripMm - SHELF_MM) / 2;
  let line = 0, best = 0;
  for (let d = -24; d <= 24; d += 2) {
    const a = mid + d, score = levels.reduce((n, z) => n + (good(a - pair, z) ? 1 : 0) + (good(a + pair, z) ? 1 : 0), 0) + 2 * pins.filter((q) => under(a, q.a)).length - 0.15 * Math.abs(d);
    if (score > best) [line, best] = [a, score];
  }
  if (best < 4) return null;
  const highest = Math.max(...levels.filter((z) => good(line - pair, z) || good(line + pair, z))), gap = props.gapLayers * props.layerMm, first = stand.firstLayerMm;
  /* As high as its highest neck, or on to the next pin above that. */
  const carried = pins.filter((q) => under(line, q.a)), above = carried.filter((q) => q.at[2] > highest && q.at[2] - highest < s.stripUpMm).sort((q, r) => q.at[2] - r.at[2])[0];
  const rows = above ? Math.floor((above.at[2] - gap) / STEP_MM) : Math.ceil((highest + props.rootMm / 2) / STEP_MM), topZ = rows * STEP_MM, ribs = carried.filter((q) => q.at[2] - gap >= STEP_MM && (q === above || q.at[2] < topZ));
  /* The side toward the part: a gap from everything the strip passes, and no steeper than it can print. */
  const near = Array.from({ length: rows + 1 }, (_, i) => { let far = -Infinity; for (let a = -s.stripMm / 2; a <= s.stripMm / 2 + 1e-6; a += s.stripMm / 20) for (const z of [-0.5, 0, 0.5]) far = Math.max(far, reach(line + a, Math.min(topZ, i * STEP_MM + z * STEP_MM), 0)); return far + props.sideGapMm; });
  for (let i = 1; i <= rows; i++) near[i] = Math.max(near[i]!, near[i - 1]! - FOLLOW * STEP_MM);
  for (let i = rows - 1; i >= 0; i--) near[i] = Math.max(near[i]!, near[i + 1]! - FOLLOW * STEP_MM);
  if (!near.every(Number.isFinite)) return null;
  const nearAt = (z: number): number => { const i = Math.min(rows - 1, Math.max(0, Math.floor(z / STEP_MM))), f = z / STEP_MM - i; return near[i]! + f * (near[i + 1]! - near[i]!); };
  const at = (far: number, a: number, z: number): Vec3 => [o[0] * far + side[0] * a, o[1] * far + side[1] * a, z];
  /* Finished skin just above the plate that would fail is carried from the base; nothing else is. */
  const need = new Uint8Array(u.tri.length);
  for (const q of hanging(part, hidden, s.failDeg, s.wideMm)) if (!q.hidden && q.z > first && q.z < s.lowMm) { const c = u.over(q.x, q.y); if (c >= 0 && Math.abs(u.low[c]! - q.z) < SAME_MM) need[c] = 1; }
  const low = wallsUnder(u, faces, hidden, need, shell);

  return withSolids((own) => {
    const made = prepare(engine, part, own);
    if (made.bodies.length !== 1) return null;
    const whole = made.bodies[0]!.solid(), hull = (q: Vec3[]): Manifold => own(engine.Manifold.hull(q));
    const toeAt: { x: number; y: number }[] = [];
    for (let i = 0; i < p.length; i += 3) if (p[i + 2]! < first && !toeAt.some((q) => Math.hypot(q.x - p[i]!, q.y - p[i + 1]!) < s.toeMm / 2)) toeAt.push({ x: p[i]!, y: p[i + 1]! });
    const toes = toeAt.map(({ x, y }) => (offSkin ? hull(halfDisc(part, faces, hidden, x, y, first, s.toeMm)) : own(own(engine.Manifold.cylinder(first, s.toeMm, s.toeMm, 32)).translate([x, y, 0]))));
    let plateMm2 = 0, finishedMm2 = 0;
    u.low.forEach((z, i) => { if (z < first && u.tri[i]! >= 0 && !hidden[u.tri[i]!]) plateMm2 += CELL * CELL; });
    /** How thick the base can be at a spot: as a pad, one layer where the part is just above, or nothing. */
    const base = (x: number, y: number, wide: number): number => { const z = u.near(x, y, 0.71 * wide); return z - props.clearMm > props.padMm ? props.padMm : z - gap >= first ? first : 0; };
    const cradle: Manifold[] = [], kept: { x: number; y: number }[][] = toeAt.map((q) => [q]);
    const bars = (feet: { x: number; y: number }[][], posts: { x: number; y: number }[], wide: number): Manifold[] => {
      const all = posts.map(({ x, y }): Post => ({ x, y, z0: 0, z1: base(x, y, wide) })), some = all.filter((q) => q.z1 > 0);
      if (some.length) feet.push(some);
      return chain(engine, all, wide, own);
    };
    for (const { line: l } of low) {
      const crest = l.map(({ x, y }) => { const z = Math.min(u.near(x, y, 0.71 * shell.crestMm) - gap, u.near(x, y, shell.crestMm / 2 + props.sideGapMm)); return Number.isFinite(z) ? z : 0; });
      cradle.push(...chain(engine, l.map((q, i) => ({ ...q, z0: 0, z1: crest[i]! })), shell.crestMm, own), ...chain(engine, l.map((q, i) => ({ ...q, z0: 0, z1: Math.min(crest[i]! - shell.crestHighMm, u.near(q.x, q.y, 0.71 * shell.wallMm + props.clearMm) - props.clearMm) })), shell.wallMm, own), ...bars(kept, l, s.barMm));
      l.forEach((q, i) => { const c = u.over(q.x, q.y); if (c >= 0 && u.tri[c]! >= 0 && crest[i]! > 0.15 && u.low[c]! - crest[i]! < 2.5 * gap && !hidden[u.tri[c]!]) finishedMm2 += shell.crestMm * POST_MM; });
    }

    for (const step of s.steps) {
      const feet = kept.slice(), w = s.wallMm, outer = near[0]! + step.outMm, tip = near[rows]! + s.tipMm, edge = (z: number): number => Math.max(nearAt(z) + s.tipMm, outer + ((tip - outer) * z) / topZ), solids: Manifold[] = [];
      for (let i = 0; i < rows; i++) {
        const z = [i * STEP_MM, (i + 1) * STEP_MM];
        solids.push(hull(z.flatMap((h) => [nearAt(h), edge(h)].flatMap((f) => [-w / 2, w / 2].map((a) => at(f, line + a, h))))), hull(z.flatMap((h) => [nearAt(h), nearAt(h) + w].flatMap((f) => [-s.stripMm / 2, s.stripMm / 2].map((a) => at(f, line + a, h))))));
      }
      /* The triangle across: as near to the part as its width allows, where the fin still reaches it. */
      const half = step.acrossMm / 2;
      let high = Math.min(topZ, s.acrossHigh * step.acrossMm), far = near[0]! + s.stripMm / 2;
      for (let z = 0; z <= high; z += STEP_MM) for (let a = -half * (1 - z / high); a <= half * (1 - z / high); a += STEP_MM) far = Math.max(far, reach(line + a, z, 0.5) + props.clearMm);
      far = Math.min(far, outer - w);
      while (high > 5 && edge(high) < far + w) high -= STEP_MM;
      solids.push(hull([[-half, 0], [half, 0], [w / 2, high], [-w / 2, high]].flatMap(([a, z]) => [far, far + w].map((f) => at(f, line + a!, z!)))));
      /* A rib below each pin, from the strip outward and inward, its lower edge 45° at most. */
      for (const q of ribs) {
        const z = q.at[2] - gap, strip = nearAt(Math.min(z, topZ)), posts: { f: number; z0: number; z1: number }[] = [];
        for (let k = Math.ceil(Math.min(q.from, strip) / POST_MM); k * POST_MM <= Math.max(q.to, strip); k++) {
          const f = k * POST_MM, here = q.low.get(k) ?? q.at[2], z1 = Math.min(here, ...[k - 1, k + 1].map((n) => (here + (q.low.get(n) ?? here)) / 2)) - gap;
          if (f < q.from) continue;
          let z0 = z1 - w - Math.abs(f - strip);
          // Where the strip leans out below the pin, the rib stands on it.
          if (f < strip) while (z0 > 0 && nearAt(z0) > f) z0 -= STEP_MM;
          posts.push({ f, z0: Math.max(0, z0), z1 });
        }
        const wide = SHELF_MM / 2, flare = wide - w / 2;
        posts.forEach((a, i) => {
          const b = posts[i + 1];
          if (!b) return;
          solids.push(hull([a, b].flatMap(({ f, z0, z1 }) => [-w / 2, w / 2].flatMap((d) => [at(f, q.a + d, z0), at(f, q.a + d, z1)]))));
          // Wider at its top, where the first lines of the pin lie.
          if (Math.min(a.z1, b.z1) > flare) solids.push(hull([a, b].flatMap(({ f, z1 }) => [...[-w / 2, w / 2].map((d) => at(f, q.a + d, z1 - flare)), ...[-wide, wide].map((d) => at(f, q.a + d, z1))])));
        });
      }
      /* The necks, from the lowest place on, on both sides of the fin where they can. */
      const necks: Manifold[] = [], held: { at: Vec3; normal: Vec3 }[] = [];
      let last = -Infinity;
      for (let z = props.leastMm; z <= highest + 1e-6; z += POST_MM) {
        if (z - last < step.neckEveryMm && !(highest - z < POST_MM && z - last > step.neckEveryMm / 2)) continue;
        const both = [line - pair, line + pair].flatMap((a) => { const q = good(a, z), long = q ? nearAt(z) - dot(o, q.at) : 0; return q && long <= LONGEST_MM && long > 0 ? [{ q, a, long }] : []; });
        for (const { q, a, long } of both) {
          const f = dot(o, q.at), n = props.neckMm, tall = Math.max(n, 3 * props.layerMm), box = (f0: number, f1: number, wide: number, z0: number, z1: number): Vec3[] => [f0, f1].flatMap((v) => [-wide / 2, wide / 2].flatMap((b) => [z0, z1].map((h) => at(v, a + b, h))));
          necks.push(hull([...box(f + long, f + long + w / 2, props.rootMm, z - tall - 1.05 * long, z), ...box(f, f + 0.01, n, z - tall, z)]), hull(box(f - props.intoMm, f + 0.02, n, z - tall, z)));
          held.push(q);
        }
        if (both.length) last = z;
      }
      if (held.length < 3) return null;
      // The necks alone against the push of the nozzle at full height, about the point the part stands on.
      const turn = (stand.pushN + stand.knockN) * height + ((volumeGrams(whole, stand) * stand.shakeMmS2) / 1e6) * (height / 2), carry = 0.5 * props.neckMm ** 2 * props.neckMPa * held.reduce((sum, q) => sum + q.at[2], 0);
      if (carry < stand.sure * turn) continue;
      /* One base: under the fin, under the triangle across it, and bars to what the part stands on, the shortest first. */
      const row = (a: readonly number[], b: readonly number[]): { x: number; y: number }[] => { const n = Math.max(1, Math.ceil(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) / POST_MM)); return Array.from({ length: n + 1 }, (_, i) => ({ x: a[0]! + ((b[0]! - a[0]!) * i) / n, y: a[1]! + ((b[1]! - a[1]!) * i) / n })); };
      solids.push(...bars(feet, row(at(near[0]!, line, 0), at(outer, line, 0)), s.barMm), ...bars(feet, row(at(far + w / 2, line - half, 0), at(far + w / 2, line + half, 0)), s.barMm));
      const group = feet.map((_, i) => i), root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!))), pairs = feet.flatMap((a, i) => feet.slice(i + 1).map((b, k) => {
        let d = Infinity, ends = [a[0]!, b[0]!];
        for (const q of a) for (const r of b) { const l = Math.hypot(q.x - r.x, q.y - r.y); if (l < d) [d, ends] = [l, [q, r]]; }
        return { i, j: i + 1 + k, d, ends };
      })).sort((a, b) => a.d - b.d);
      for (const { i, j, d, ends: [a, b] } of pairs) {
        if (root(i) === root(j)) continue;
        const bar = row([a!.x, a!.y], [b!.x, b!.y]).map((q): Post => ({ ...q, z0: 0, z1: base(q.x, q.y, s.barMm) }));
        if (bar.some((q) => !q.z1 && !toeAt.some((r) => Math.hypot(q.x - r.x, q.y - r.y) < s.toeMm))) continue;
        group[root(i)] = root(j);
        if (d > 0.1) solids.push(...chain(engine, bar, s.barMm, own));
      }
      const rest = own(engine.Manifold.union([...solids, ...cradle])), stands = judge(growthOf(connected(own(engine.Manifold.union([whole, ...toes, ...solids, ...necks]))), stand), stand);
      if (stands.verdict !== 'stands') continue;
      /* On the exact shapes: cut free wherever a corner comes too near, so that only the necks touch the part; and nothing may be left in the air by that. */
      const clear = 0.75 * props.sideGapMm, shifts: Vec3[] = [[0, 0, -0.75 * gap], [o[0] * clear, o[1] * clear, 0], [side[0] * clear, side[1] * clear, 0], [-side[0] * clear, -side[1] * clear, 0]];
      // One after the other: the part five times over in one shape would take ten times as long.
      const pieces = shifts.reduce((m, v) => own(m.subtract(own(whole.translate(v)))), own(rest.subtract(whole))).decompose().map(own).filter((m) => m.volume() > SPECK_MM3);
      if (!pieces.length || pieces.some((m) => m.boundingBox().min[2]! > 0.01)) continue;
      const support = own(engine.Manifold.union([...pieces, ...toes, ...necks])), outside = own(support.subtract(whole)), joined = tidy(read(own(engine.Manifold.union([whole, support])), made.originalId)), fault = edges(joined.indices);
      if (fault.open.length || fault.nonManifold.length || fault.flipped.length || fault.shells !== 1) continue;
      return {
        mesh: { ...joined, source: joined.source.map((q) => (q < 0 ? -1 : part.source[q]!)) }, support: connected(outside), necks: held, marks: { finishedMm2, hiddenMm2: held.length * props.neckMm * Math.max(props.neckMm, 3 * props.layerMm), plateMm2 },
        lowWalls: low.length, ribs: ribs.map((q) => [q.at[0], q.at[1], q.at[2] - gap] as Vec3), unreached: pins.filter((q) => !ribs.includes(q)).map((q) => q.at), grams: (outside.volume() * stand.gramsPerCm3) / 1000, stands, outMm: step.outMm, acrossMm: step.acrossMm,
      };
    }
    return null;
  });
}

/** An underside of the hidden face that would sag: `a` across the way the brace looks, and its height at each half mm outward. */
interface Sag { a: number; at: Vec3; low: Map<number, number> }
function sagging(part: TriMesh, hidden: Uint8Array, o: Vec3, side: Vec3, s: BraceSizes): Sag[] {
  const spots = hanging(part, hidden, s.failDeg, s.wideMm).filter((q) => q.hidden && q.z > s.lowMm), key = (x: number, y: number): string => `${Math.round(x / CELL)},${Math.round(y / CELL)}`, group = spots.map((_, i) => i);
  const root = (i: number): number => { while (group[i] !== i) i = group[i] = group[group[i]!]!; return i; };
  const layers: Map<string, number[]> = new Map();
  spots.forEach((q, i) => {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of layers.get(key(q.x + dx * CELL, q.y + dy * CELL)) ?? []) if (Math.abs(spots[j]!.z - q.z) < SAME_MM / 2) group[root(i)] = root(j);
    const k = key(q.x, q.y);
    layers.set(k, [...(layers.get(k) ?? []), i]);
  });
  const all = new Map<number, typeof spots>();
  spots.forEach((q, i) => { const k = root(i), have = all.get(k); if (have) have.push(q); else all.set(k, [q]); });
  return [...all.values()].map((qs) => {
    const n = qs.length, mean = (f: (q: (typeof qs)[number]) => number): number => qs.reduce((sum, q) => sum + f(q), 0) / n, low = new Map<number, number>();
    for (const q of qs) { const k = Math.round((o[0] * q.x + o[1] * q.y) / POST_MM); low.set(k, Math.min(low.get(k) ?? Infinity, q.z)); }
    return { a: mean((q) => side[0] * q.x + side[1] * q.y), at: [mean((q) => q.x), mean((q) => q.y), Math.min(...low.values())], low };
  });
}

/** Which way the hidden face looks across the plate, as a part lies; null when it looks up or down. */
export function hiddenSide(part: Local): [number, number] | null {
  const faces = facesOf(part);
  let x = 0, y = 0, all = 0;
  part.source.forEach((q, t) => { if (q === -1) { x += faces.area[t]! * faces.normal[3 * t]!; y += faces.area[t]! * faces.normal[3 * t + 1]!; all += faces.area[t]!; } });
  const l = Math.hypot(x, y);
  return l > 0.2 * all ? [x / l, y / l] : null;
}

/** The ways up to try with a brace, the best first: `tried` in the order of what they cost. The best few lie within a degree of each other, so what is in the way of a brace in one of them, such as a round pin, often is in all. */
export const waysToHold = (tried: readonly StandLook[], s: Pick<BraceSizes, 'tries' | 'nearCost'>): StandLook[] => tried.filter((t, i) => i < s.tries || t.cost <= s.nearCost * tried[0]!.cost);

/** A dome standing up with a brace: which end down and how far it leans is what lets it carry itself best, of those that can be held. */
export function uprightWay(engine: Engine, part: Local, stand: StandSizes, shell: ShellWaySizes, s: BraceSizes, props: PropSizes, keepOff: Uint8Array | null = null): Upright {
  const have = known(part), gate = opening(part, have.faces, have.hidden), no = (words: string, tried: StandLook[] = []): Upright => ({ worth: false, carriesItself: false, words, look: null, made: null, tried });
  if (!gate || gate.share < shell.openShare) return no('Not worth standing up: this part has no wide hidden face that a brace could hold.');
  const a = unit(cross(gate.out, Math.abs(gate.out[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), b = cross(gate.out, a), tried: StandLook[] = [];
  const seen = (turnDeg: number, leanDeg: number): StandLook => {
    const c = Math.cos(leanDeg * RAD), n = Math.sin(leanDeg * RAD), down = gate.out.map((v, k) => c * (Math.cos(turnDeg * RAD) * a[k]! + Math.sin(turnDeg * RAD) * b[k]!) - n * v) as Vec3, r = look(part, have, down, leanDeg, shell.flatDeg, stand.firstLayerMm, s);
    tried.push(r);
    return r;
  };
  const [from, to] = s.leanDeg, seenAt = new Set<string>();
  let turn = 0, tilt = Math.round((from + to) / 2), least = Infinity;
  const at = (deg: number, lean: number): void => {
    const key = `${(deg + 360) % 360} ${lean}`;
    if (lean < from || lean > to || seenAt.has(key)) return;
    seenAt.add(key);
    const { cost } = seen(deg, lean);
    if (cost < least) [turn, tilt, least] = [deg, lean, cost];
  };
  // Roughly all round, then nearer and nearer to the best, down to one degree both ways.
  for (let i = 0; i < s.ways; i++) at((i * 360) / s.ways, tilt);
  for (const step of FINER_DEG) {
    const [t, l] = [turn, tilt];
    for (const d of [-1, 1]) { at(t + d * step, l); at(t, l + d * step); }
    if (step === 1) for (const d of [-2, 2]) { at(turn + d, tilt); at(turn, tilt + d); }
  }
  tried.sort((p, q) => p.cost - q.cost);
  let heavy = false;
  for (const way of waysToHold(tried, s)) {
    const laid = turnedTo(part, way.down) as Local, out = hiddenSide(laid), made = out && braceFor(engine, laid, out, keepOff, stand, shell, s, props);
    if (!made) continue;
    if (made.grams > (s.gramsShare * made.stands.grams) / stand.filled) { heavy = true; continue; }
    const carriesItself = way.fails.high <= s.leftMm2;
    return { worth: true, carriesItself, look: way, made, tried, words: `Standing on its edge: ${carriesItself ? `above its lowest ${s.lowMm} mm it carries itself, without support` : `${Math.round(way.fails.high)} mm² of its surface still hang and may sag`}. A brace on its hidden side (${made.grams.toFixed(0)} g) keeps it steady. Not tested in print.` };
  }
  return no(heavy ? 'Not worth standing up: its brace would take too much filament.' : 'Not worth standing up: no brace was found that holds it.', tried);
}

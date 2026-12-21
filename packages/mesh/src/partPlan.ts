/**
 * Plans a split of a part for printing: of all the cuts that could be made (straight across, a limb at its joint, an area of one colour
 * with what lies inside it) the one that helps most. Printing comes first: what a cut saves is support, above all support that rests on the
 * finished surface, and the filament changes of a part of several colours. What it costs is the seam that is seen and one part more to glue.
 * Every number is an estimate, judged on a copy with far fewer triangles; the cut itself is made and checked like any other.
 */
import type { Manifold } from 'manifold-3d';
import { prepare, read, type Local, type Plane } from './cut';
import { withSolids, type Engine } from './engine';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import type { TriMesh, Vec3 } from './types';
import { bestWayUp, type WayUp } from './wayUp';
import { seamsOf, suggestCut, type PlateBox, type SplitSizes } from './autoSplit';

export interface PlanSizes extends SplitSizes {
  /** How much more support counts that rests on the finished surface than on a face that will be hidden. */
  visibleTimes: number;
  /** What one change of filament costs, in mm3 of support: the filament flushed, and the time. */
  changeMm3: number;
  /** Layer height that changes are counted at, mm. */
  layerMm: number;
  /** A seam along the edge of a colour shows less than one through a colour: this share of it. */
  colourSeamShare: number;
  /** An area of colours smaller than this is not split off by itself, mm2. */
  leastAreaMm2: number;
  /** Nor one larger than this share of the part. */
  mostAreaShare: number;
  /** What share of the space under overhangs a slicer fills with support. */
  supportShare: number;
  /** Teeth in the outline of an area of colour smaller than this are smoothed away before it is cut, mm. */
  outlineMm: number;
  /** How thick an area of colour is taken to be, to judge how it prints, mm. */
  skinMm: number;
}

/** Something that could be cut off a part along its own edge: a limb, or an area of colours. 1 for each triangle of the part. */
export interface PartCandidate {
  kind: 'limb' | 'colour';
  name: string;
  triangles: Uint8Array;
  /** A limb's joint: the cut is flat there, its normal toward the limb. */
  plane?: Plane;
  /** An area of colour as it was before its outline was smoothed. */
  raw?: Uint8Array;
  /** Candidates with the same pair are a mirrored pair, two arms or two eyes: the plan takes both or neither. */
  pair?: string;
}

export interface PartIdea {
  kind: 'plane' | 'limb' | 'colour';
  name: string;
  why: 'size' | 'support' | 'colours';
  plane?: Plane;
  triangles?: Uint8Array;
  /** What printing the part costs now, and its pieces after the cut, in mm3 of support: estimates. */
  beforeMm3: number;
  afterMm3: number;
  /** What is saved after the seam and the extra part are paid. */
  gainMm3: number;
  /** In the plan; else it is offered, but does not pay. What it saves is that of it and its pair, if it has one. */
  chosen: boolean;
  /** Of that, support, and filament changes. */
  supportBeforeMm3: number;
  supportAfterMm3: number;
  changesBefore: number;
  changesAfter: number;
}

/** The copy keeps the shape to about this share of its size. */
const COARSE = 1 / 400;
/** How closely the best ways up are looked for. */
const CLOSE = 0.5;
/** A limb is taken with this much room around it, mm, so that its own surface is inside. */
const ROOM_MM = 1.5;
/** At most this many points of a limb make its outline. */
const POINTS = 4000;

/**
 * Filament changes when these triangles are printed as one piece with `down` to the plate: in each layer, one change fewer than the
 * colours in it. `paint`: a colour for each triangle, 255 for none (a cut face takes whatever is next to it).
 */
export function colourChanges({ positions: p, indices: x }: TriMesh, paint: Uint8Array, on: ((t: number) => boolean) | null, down: Vec3, layerMm: number): number {
  let lo = Infinity;
  const tris = x.length / 3, h = (v: number): number => -(p[3 * v]! * down[0] + p[3 * v + 1]! * down[1] + p[3 * v + 2]! * down[2]);
  for (let t = 0; t < tris; t++) if (!on || on(t)) for (let k = 0; k < 3; k++) lo = Math.min(lo, h(x[3 * t + k]!));
  if (!Number.isFinite(lo)) return 0;
  const layers = new Map<number, number>();
  for (let t = 0; t < tris; t++) {
    const c = paint[t]!;
    if (c === 255 || (on && !on(t))) continue;
    const a = h(x[3 * t]!), b = h(x[3 * t + 1]!), d = h(x[3 * t + 2]!), from = Math.floor((Math.min(a, b, d) - lo) / layerMm), to = Math.floor((Math.max(a, b, d) - lo) / layerMm);
    for (let l = from; l <= to; l++) layers.set(l, (layers.get(l) ?? 0) | (1 << (c % 31)));
  }
  let changes = 0;
  for (const bits of layers.values()) {
    let n = 0;
    for (let b = bits; b; b &= b - 1) n++;
    changes += Math.max(0, n - 1);
  }
  return changes;
}

/**
 * Areas of colours that could be split off: what is not the main colour, joined where it touches, so that an eye comes with its pupil and
 * its light and a shell with its rim. Too small, too large, or the cut faces of earlier cuts, and it is left.
 */
export function colourCandidates(mesh: Local, paint: Uint8Array, sizes: Pick<PlanSizes, 'leastAreaMm2' | 'mostAreaShare' | 'outlineMm'>): PartCandidate[] {
  const { positions: p, indices: x } = mesh, n = x.length / 3, near = neighboursOf(x, p.length / 3), area = new Float64Array(64);
  let all = 0;
  for (let t = 0; t < n; t++) {
    const a = triangleArea(p, x, t);
    all += a;
    if (paint[t]! !== 255) area[paint[t]! % 64]! += a;
  }
  const main = mainColour(mesh, paint), seen = new Uint8Array(n), out: PartCandidate[] = [];
  const other = (t: number): boolean => paint[t] !== 255 && paint[t] !== main;
  for (let t = 0; t < n; t++) {
    if (seen[t] || !other(t)) continue;
    const todo = [t], mask = new Uint8Array(n), colours = new Map<number, number>();
    let sum = 0;
    seen[t] = 1;
    for (let i = 0; i < todo.length; i++) {
      const u = todo[i]!, a = triangleArea(p, x, u);
      mask[u] = 1;
      sum += a;
      colours.set(paint[u]!, (colours.get(paint[u]!) ?? 0) + a);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * u + k]!;
        if (o >= 0 && !seen[o] && other(o)) {
          seen[o] = 1;
          todo.push(o);
        }
      }
    }
    if (sum < sizes.leastAreaMm2 || sum > sizes.mostAreaShare * all) continue;
    out.push({ kind: 'colour', name: '', triangles: smoothOutline(mesh, mask, sizes.outlineMm, near), raw: mask });
  }
  return out;
}

/**
 * A choice with its outline smoothed: teeth and notches smaller than about `radiusMm` are taken away, so the cut along it looks clean even
 * where the colours of the model meet in a ragged line. The choice is blurred over the surface and taken where it is more than half; of
 * what that gives, the piece with most of the choice in it is kept. Nothing smaller than one triangle changes when `radiusMm` is 0.
 */
export function smoothOutline({ positions: p, indices: x }: TriMesh, on: Uint8Array, radiusMm: number, near = neighboursOf(x, p.length / 3)): Uint8Array {
  const n = x.length / 3;
  if (!(radiusMm > 0)) return on;
  // Only near the edge can anything change: work on the triangles within reach of it.
  let edge = 0, count = 0;
  for (let t = 0; t < n; t++) {
    if (!on[t]) continue;
    for (let k = 0; k < 3; k++) {
      const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
      edge += Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!);
      count++;
    }
  }
  if (!count) return on;
  const h = edge / count, steps = Math.min(400, Math.ceil((radiusMm / h) ** 2)), reach = Math.ceil(2 * Math.sqrt(steps)) + 2;
  const depth = new Int32Array(n).fill(-1), todo: number[] = [];
  for (let t = 0; t < n; t++) {
    if (!on[t]) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && !on[o]) { depth[t] = 0; todo.push(t); break; }
    }
  }
  for (let i = 0; i < todo.length; i++) {
    const u = todo[i]!;
    if (depth[u]! >= reach) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * u + k]!;
      if (o >= 0 && depth[o]! < 0) { depth[o] = depth[u]! + 1; todo.push(o); }
    }
  }
  let v = Float32Array.from(on), w = new Float32Array(n);
  const area = new Float32Array(n);
  for (const t of todo) area[t] = triangleArea(p, x, t);
  for (let s = 0; s < steps; s++) {
    w.set(v);
    for (const t of todo) {
      let sum = area[t]! * v[t]!, weight = area[t]!;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0) continue;
        const a = area[o] || area[t]!;
        sum += a * v[o]!;
        weight += a;
      }
      w[t] = weight > 0 ? sum / weight : v[t]!;
    }
    [v, w] = [w, v];
  }
  const out = Uint8Array.from(v, (q) => Number(q > 0.5));
  // The piece that holds most of the choice; specks the blur left go.
  const seen = new Int32Array(n).fill(-1), share: number[] = [];
  for (let t = 0; t < n; t++) {
    if (!out[t] || seen[t]! >= 0) continue;
    const id = share.length, stack = [t];
    let mine = 0;
    seen[t] = id;
    while (stack.length) {
      const u = stack.pop()!;
      if (on[u]) mine++;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * u + k]!;
        if (o >= 0 && out[o] && seen[o]! < 0) { seen[o] = id; stack.push(o); }
      }
    }
    share.push(mine);
  }
  if (!share.length) return on;
  const best = share.indexOf(Math.max(...share));
  return Uint8Array.from(out, (q, t) => Number(q && seen[t] === best));
}

/** The colour with most area, of all or of `on`; `not` is left out. -1 when there is none. */
function mainColour({ positions: p, indices: x }: TriMesh, paint: Uint8Array, on?: Uint8Array, not = -1): number {
  const area = new Map<number, number>();
  for (let t = 0; t < x.length / 3; t++) if ((!on || on[t]) && paint[t] !== 255 && paint[t] !== not) area.set(paint[t]!, (area.get(paint[t]!) ?? 0) + triangleArea(p, x, t));
  let best = -1, most = 0;
  for (const [c, a] of area) if (a > most) [best, most] = [c, a];
  return best;
}

/** Length of the edge of a choice on the finished surface, mm, the front (-y) counting `frontTimes`. */
function edgeOf({ positions: p, indices: x, source }: Local, mask: Uint8Array, frontTimes: number): number {
  const near = neighboursOf(x, p.length / 3);
  let sum = 0;
  for (let t = 0; t < x.length / 3; t++) {
    if (!mask[t]) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || mask[o] || source[o] === -1 || source[t] === -1) continue;
      const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!, c = 3 * x[3 * t + ((k + 2) % 3)]!;
      const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vz = p[c + 2]! - p[a + 2]!;
      // How much the triangle looks to the front.
      const ny = uz * vx - ux * vz, l = Math.hypot(uy * (p[c + 2]! - p[a + 2]!) - uz * (p[c + 1]! - p[a + 1]!), ny, ux * (p[c + 1]! - p[a + 1]!) - uy * vx) || 1;
      sum += Math.hypot(ux, uy, uz) * (ny < 0 ? 1 + ((frontTimes - 1) * -ny) / l : 1);
    }
  }
  return sum;
}

/**
 * The cuts that together make a part print best, in no particular order; none when none pays. A part too big for the printer gets the
 * straight cut that helps it fit, and only that. Parts are judged together, as they help together: an arm cut off does little while the
 * other arm still needs support, an eye cut off saves no changes while the mouth keeps its colour in the same layers. So all of them are
 * taken, and then, one at a time, the one whose leaving out saves most is left out, until leaving out any costs more. A straight cut
 * through the whole part is weighed against that plan; the better one is given.
 */
export function planCuts(engine: Engine, part: Local, plate: PlateBox, sizes: PlanSizes, paint: Uint8Array | null, candidates: readonly PartCandidate[], rgb?: Uint8Array | null): { ideas: PartIdea[]; fits: boolean } {
  const straight = suggestCut(engine, part, plate, sizes, rgb);
  if (!straight.fits) {
    const i = straight.idea;
    return { fits: false, ideas: !i ? [] : [{ kind: 'plane', name: '', chosen: true, why: 'size', plane: i.plane, beforeMm3: i.beforeMm3, afterMm3: i.afterMm3, gainMm3: Infinity, supportBeforeMm3: i.beforeMm3, supportAfterMm3: i.afterMm3, changesBefore: 0, changesAfter: 0 }] };
  }
  const n = part.indices.length / 3, P = part.positions, X = part.indices;
  const change = (on: ((t: number) => boolean) | null, down: Vec3, colours = paint): number => (colours ? colourChanges(part, colours, on, down, sizes.layerMm) : 0);
  // The main colour, and the colour each area is mostly: what its rim, smoothed into the main colour, is printed in.
  const main = paint ? mainColour(part, paint) : -1, mostly = candidates.map((c) => (paint && c.raw ? mainColour(part, paint, c.raw, main) : -1));
  const ways = { ...sizes, leastMm3: 0, leastShare: 0 };
  const coarse = withSolids((own) => {
    const all = prepare(engine, part, own), whole = own(engine.Manifold.union(all.bodies.map((b) => b.solid()))), box = whole.boundingBox();
    return own(whole.asOriginal()).simplify(Math.hypot(...[0, 1, 2].map((k) => box.max[k]! - box.min[k]!)) * COARSE);
  });
  try {
    const coarseId = coarse.originalID();
    /** What printing a piece costs, as the way-up search counts it (finished surface touched counting `visibleTimes`, too little to stand on), but only the share of the space under overhangs that a slicer fills. */
    const costOf = (w: WayUp): number => w.costMm3 - (1 - sizes.supportShare) * w.supportMm3;
    /** Support of a piece laid its best way, the faces of its cuts hidden. */
    const judge = (solid: Manifold): { cost: number; support: number; down: Vec3 } => {
      if (solid.isEmpty()) return { cost: 0, support: 0, down: [0, 0, -1] };
      const mesh = read(solid, coarseId), hidden = Uint8Array.from(mesh.source, (s) => Number(s === -1)), { best } = bestWayUp(mesh, ways, CLOSE, hidden);
      return { cost: costOf(best), support: best.supportMm3, down: best.down };
    };
    // What each candidate is on its own: the room a limb takes out of the part, or the cap an area of colour comes off as.
    const pieces = withSolids(() => candidates.map((c, at) => {
      const line = edgeOf(part, c.triangles, sizes.frontTimes) * sizes.seamMm3 * (c.kind === 'colour' ? sizes.colourSeamShare : 1);
      if (c.kind === 'limb' && c.plane) {
        const room = roomOf(engine, part, c);
        const limb = room && coarse.intersect(room);
        if (!room || !limb || limb.isEmpty() || limb.volume() < 1e-3 * coarse.volume()) { room?.delete(); limb?.delete(); return null; }
        const seen = judge(limb);
        limb.delete();
        return { c, at, line, room, cost: seen.cost, support: seen.support, down: seen.down };
      }
      const skin = skinOf(part, c.triangles, sizes.skinMm);
      if (!skin) return null;
      const { best } = bestWayUp(skin.mesh, ways, CLOSE, skin.hidden);
      return { c, at, line, room: null, cost: costOf(best), support: best.supportMm3, down: best.down };
    })).filter((x): x is NonNullable<typeof x> => !!x);
    // The straight cut too, made last, through what is left: a round body needs support whichever way it lies, its halves none.
    const across = straight.idea && (() => {
      const { normal, point } = straight.idea.plane, k = normal.findIndex((v) => Math.abs(v) > 0.999);
      return { plane: straight.idea.plane, at: normal[0] * point[0] + normal[1] * point[1] + normal[2] * point[2], line: k < 0 ? 0 : seamsOf(part, rgb ?? null, sizes)(k, point[k]!) * sizes.seamMm3 };
    })();
    const ACROSS = pieces.length, side = new Uint8Array(n);
    if (across) for (let t = 0; t < n; t++) {
      let h = 0;
      for (let k = 0; k < 3; k++) { const v = 3 * X[3 * t + k]!; h += P[v]! * across.plane.normal[0] + P[v + 1]! * across.plane.normal[1] + P[v + 2]! * across.plane.normal[2]; }
      side[t] = h / 3 > across.at ? 1 : 0;
    }
    interface Total { cost: number; support: number; changes: number }
    const memo = new Map<string, Total>();
    /** All of printing the part with these cut off. A triangle in two of them goes with the first. */
    const total = (take: readonly number[]): Total => {
      const name = take.join(',');
      const known = memo.get(name);
      if (known) return known;
      const owner = new Int16Array(n).fill(-1);
      const cut = take.includes(ACROSS) && across, some = take.filter((k) => k !== ACROSS);
      for (const k of some) pieces[k]!.c.triangles.forEach((v, t) => { if (v && owner[t]! < 0) owner[t] = k; });
      // Where a smoothed outline left a sliver of one colour in the other, the sliver is too small to print and takes the colour around it, as it does when the parts are saved.
      let colours = paint;
      if (paint && some.some((k) => pieces[k]!.c.raw)) {
        colours = paint.slice();
        for (const k of some) {
          const { raw } = pieces[k]!.c, d = mostly[pieces[k]!.at]!;
          if (!raw || d < 0) continue;
          for (let t = 0; t < n; t++) {
            if (owner[t] === k && colours[t] === main) colours[t] = d;
            else if (raw[t] && owner[t]! < 0) colours[t] = main;
          }
        }
      }
      const rests = withSolids((own) => {
        let r = coarse;
        for (const k of some) if (pieces[k]!.room) r = own(r.subtract(pieces[k]!.room!));
        return cut ? r.splitByPlane(cut.plane.normal, cut.at).map(own).map(judge) : [judge(r)];
      });
      let cost = sizes.partMm3 * take.length + (cut ? cut.line : 0), support = 0, changes = 0;
      rests.forEach((r, i) => {
        cost += r.cost;
        support += r.support;
        changes += change((t) => owner[t]! < 0 && (!cut || side[t] === 1 - i), r.down, colours);
      });
      for (const k of some) {
        const q = pieces[k]!, ch = change((t) => owner[t] === k, q.down, colours);
        cost += q.cost + q.line;
        support += q.support;
        changes += ch;
      }
      const out = { cost: cost + changes * sizes.changeMm3, support, changes };
      memo.set(name, out);
      return out;
    };
    const none = total([]), all = [...pieces.map((_, k) => k), ...(across ? [ACROSS] : [])];
    // What goes in or out of the plan in one move: a candidate, or a mirrored pair of them.
    const moves: number[][] = [], paired = new Map<string, number[]>();
    for (const k of all) {
      const pair = k === ACROSS ? undefined : pieces[k]!.c.pair;
      if (pair === undefined) moves.push([k]);
      else if (paired.has(pair)) paired.get(pair)!.push(k);
      else { const m = [k]; paired.set(pair, m); moves.push(m); }
    }
    // From all of them, leaving out one move at a time; and from none, adding one at a time. Parts help each other, so either can stop short.
    const search = (start: number[]): number[] => {
      let take = start, now = total(take);
      for (;;) {
        let best: number[] | null = null, bestCost = now.cost;
        for (const m of moves) {
          const t = take.includes(m[0]!) ? take.filter((j) => !m.includes(j)) : [...take, ...m].sort((a, b) => a - b), c = total(t).cost;
          if (c < bestCost - 1e-6) [best, bestCost] = [t, c];
        }
        if (!best) return take;
        take = best;
        now = total(take);
      }
    };
    const fromAll = search(all), fromNone = search([]);
    const take = total(fromAll).cost <= total(fromNone).cost ? fromAll : fromNone, now = total(take);
    const least = Math.max(sizes.leastSavedMm3, sizes.leastSavedShare * none.cost);
    const pays = none.cost - now.cost > least, plan = pays ? take : [];
    const ideas: PartIdea[] = all.map((k) => {
      // What this one adds to the rest of the plan, or would add to it.
      const m = moves.find((g) => g.includes(k))!, chosen = plan.includes(k);
      const [a, b] = chosen ? [total(plan.filter((j) => !m.includes(j))), total(plan)] : [total(plan), total([...plan, ...m].sort((x, y) => x - y))], q = k === ACROSS ? null : pieces[k]!;
      const why = a.changes - b.changes > (sizes.supportShare * (a.support - b.support)) / sizes.changeMm3 ? 'colours' as const : 'support' as const;
      const common = { chosen, why, beforeMm3: a.cost, afterMm3: b.cost, gainMm3: a.cost - b.cost, supportBeforeMm3: a.support, supportAfterMm3: b.support, changesBefore: a.changes, changesAfter: b.changes };
      return q ? { kind: q.c.kind, name: q.c.name, ...(q.c.plane && { plane: q.c.plane }), triangles: q.c.triangles, ...common } : { kind: 'plane' as const, name: '', plane: across!.plane, ...common };
    });
    for (const q of pieces) q.room?.delete();
    return { ideas, fits: true };
  } finally {
    coarse.delete();
  }
}

/** The solid a limb takes: its own surface a little larger all round, cut flat at the joint. Null when it has too few points. */
function roomOf(engine: Engine, part: Local, c: PartCandidate): Manifold | null {
  const points: Vec3[] = [], count = c.triangles.reduce((s, v) => s + v, 0), every = Math.max(1, Math.floor((count * 3) / POINTS)), { normal, point } = c.plane!, l = Math.hypot(...normal), nn = normal.map((v) => v / l) as Vec3;
  let i = 0;
  for (let t = 0; t < part.indices.length / 3; t++) {
    if (!c.triangles[t]) continue;
    for (let k = 0; k < 3; k++) {
      if (i++ % every) continue;
      const v = 3 * part.indices[3 * t + k]!;
      points.push([part.positions[v]! + ROOM_MM * nn[0], part.positions[v + 1]! + ROOM_MM * nn[1], part.positions[v + 2]! + ROOM_MM * nn[2]]);
    }
  }
  if (points.length < 4) return null;
  const mid = points.reduce((m, q) => m.map((v, k) => v + q[k]! / points.length) as Vec3, [0, 0, 0] as Vec3);
  const grown = points.map((q) => { const d = Math.hypot(...q.map((v, k) => v - mid[k]!)) || 1; return q.map((v, k) => v + ((v - mid[k]!) / d) * ROOM_MM) as Vec3; });
  const hull = engine.Manifold.hull(grown), room = hull.trimByPlane(nn, nn[0] * point[0] + nn[1] * point[1] + nn[2] * point[2]);
  hull.delete();
  return room;
}

/**
 * An area of colours as the piece it comes off as, for judging its printing: its own surface with a skin `depthMm` thick behind it. The back
 * and the sides are hidden faces (`hidden`). Only an estimate: the real piece is filled where it sat, and gets a connector.
 */
export function skinOf({ positions: p, indices: x }: TriMesh, on: Uint8Array, depthMm: number): { mesh: TriMesh; hidden: Uint8Array } | null {
  const at = new Map<number, number>(), normal: number[] = [], points: number[] = [], tris: number[] = [], hidden: number[] = [];
  const near = neighboursOf(x, p.length / 3);
  on.forEach((v, t) => {
    if (!v) return;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, d = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[d]! - p[a]!, vy = p[d + 1]! - p[a + 1]!, vz = p[d + 2]! - p[a + 2]!;
    const m = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let k = 0; k < 3; k++) {
      const q = x[3 * t + k]!;
      let i = at.get(q);
      if (i === undefined) {
        at.set(q, (i = points.length / 3));
        points.push(p[3 * q]!, p[3 * q + 1]!, p[3 * q + 2]!);
        normal.push(0, 0, 0);
      }
      for (let j = 0; j < 3; j++) normal[3 * i + j]! += m[j]!;
    }
  });
  const count = points.length / 3;
  if (!count) return null;
  for (let i = 0; i < count; i++) {
    const l = Math.hypot(normal[3 * i]!, normal[3 * i + 1]!, normal[3 * i + 2]!) || 1;
    for (let j = 0; j < 3; j++) points.push(points[3 * i + j]! - (depthMm * normal[3 * i + j]!) / l);
  }
  on.forEach((v, t) => {
    if (!v) return;
    const [a, b, c] = [0, 1, 2].map((k) => at.get(x[3 * t + k]!)!) as [number, number, number];
    tris.push(a, b, c, a + count, c + count, b + count);
    hidden.push(0, 1);
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && on[o]) continue;
      const u = at.get(x[3 * t + k]!)!, w = at.get(x[3 * t + ((k + 1) % 3)]!)!;
      tris.push(w, u, u + count, w, u + count, w + count);
      hidden.push(1, 1);
    }
  });
  return { mesh: { positions: Float32Array.from(points), indices: Uint32Array.from(tris) }, hidden: Uint8Array.from(hidden) };
}

/**
 * An inlay that cannot come out the way it faces, cut along a way that it can (cleanup 8). The inside of an open mouth faces up and
 * forward, at the upper jaw: cut straight back along that, it would take the jaw with it or be held under it. Seen from a little
 * below, between the lips, all of it is free. So the way out is leaned from the way it faces until as little of it as can be has
 * something else in front of it, and it is cut straight back along that way as any inlay is (`cutInlay`): flat back, slanted edge,
 * the hole deeper and wider by the same room. It has no rounded plug: its flat back is as large as its face.
 *
 * Its outline is what can be seen of it along that way: what it covers, less what the body covers in front of it and a little room
 * around that. So what still has something in front of it stays on the body: the strip of a mouth behind the rim of a lip, or the
 * place behind a tooth that is no part of it. Only so much of it may stay (`mostLeft`); more, and it is no inlay.
 *
 * Nothing is taken on trust. The part has to be its own skin and no more (`InlaySizes.mostAstray`); none of the skin that comes with
 * it may lie away from what was chosen, where its hole would have come out through the body (`rimMm`); the body has to stay in one
 * piece; and pulled straight out along its way the part may meet nothing of the body (`heldIn`). What was chosen in pieces that the
 * part cannot hold together is not cut: a tooth that hangs from the lip in front of a mouth belongs to it only together with the
 * roof between them.
 *
 * From cleanup 29 the inside of a wide open mouth, a pocket with walls all round, comes out through its opening too (`OutSizes.pocket`).
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import { heldIn } from './cleanSplit';
import { withSolids, type Engine } from './engine';
import { cutInlay, type InlayCut, type InlaySizes, type PlugSizes } from './inlay';
import { checkParts, type PartsCheckSizes } from './partsCheck';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface OutSizes {
  /** How far the way out may lean from the way the thing faces, and in what steps it is leaned, degrees. */
  mostTiltDeg: number;
  stepDeg: number;
  /** The ways are compared from at most this many places on the thing. */
  points: number;
  /** Ways that leave no more than the best of them by this share of the thing are as good as it: the middle one of them is taken. */
  sameLeft: number;
  /** Something counts as in front of the thing up to this far beyond its own length along the way out, mm. */
  beyondMm: number;
  /** Along the way taken, the thing is looked at from places this far apart, and its outline has its points this far apart, mm. */
  spaceMm: number;
  /**
   * What is in front of a place from further off than `nearMm` hangs over it: the outline stays clear of what that hides, seen along
   * the way out, by the first of `clearsMm` with which the cut passes its checks. What is nearer is the skin right beside the place,
   * and the outline runs along what that hides.
   */
  nearMm: number;
  clearsMm: readonly number[];
  /** What of the outline is narrower than this stays on the body, mm. */
  thinMm: number;
  /** At most this share of the thing may stay on the body. */
  mostLeft: number;
  /** As `InlaySizes.mostHigh`, for a thing cut along another way than it faces: seen from there it is narrower, and as long. */
  mostHigh: number;
  /** Skin that was not chosen may come with the part only within this of what was chosen, mm; and of skin further off, at most `mostFarMm2`. */
  rimMm: number;
  mostFarMm2: number;
  /**
   * A pocket, such as the inside of a wide open mouth, which lies behind its own rim: most of its skin may face the walls and stay on the body
   * behind the lips, where it is not seen from in front. At least this share of its opening has to come out with it. `ownInWay`:
   * what stands in front of some of it stays on the body though it was chosen itself, such as a lip with a hollow behind it. Missing: as any other thing.
   */
  pocket?: { openShare: number; ownInWay?: boolean; /** Before that is given up on, the hollow behind such a lip is filled, and both come out as one piece (`InlaySizes.behind`): all that is seen of it, and `pastMm` beyond its edge. */ behind?: { pastMm: number }; /** As `InlaySizes.leastWall`. */ leastWall?: { mm: number; highMm: number; layerMm: number } };
  /** The check before printing: a wall of a pocket is made thicker only where it finds one too thin. Missing: always. */
  check?: PartsCheckSizes;
}
export interface FreeWay {
  /** The way out. */
  way: Vec3;
  /** How far that leans from the way the thing faces, degrees. */
  tiltDeg: number;
  /** What can be seen of it along that way: its outline, as places on its skin in order. */
  outline: Vec3[];
  /** The area of what was chosen, and of what stays on the body, mm2. */
  areaMm2: number;
  leftMm2: number;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** The two ways across for a way out, as `cutInlay` takes them: across, across and out turn to the right. */
const across = (w: Vec3): [Vec3, Vec3] => { const u = unit(cross(w, Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); return [u, cross(w, u)]; };

/** A triangle is looked at from at most this many places along a side. */
const MOST_ALONG = 16;
/** A place on a triangle is looked from this share of the way to its middle. */
const INSIDE = 0.02;
/** A round corner of an outline has this many sides to a full turn. */
const ROUND = 24;
/** The skin at the outline is looked for this far inside it, mm: first the nearest. */
const INSIDE_MM = [0.05, 0.2, 0.5];
/** Along the outline its height changes by at most this many times the way gone: where it jumps, from a tooth to the skin behind it, the higher one counts. */
const STEEP = 2;

/** A thing as it is seen along its way out: what it covers there, and what of that is hidden. */
interface Seen {
  way: Vec3;
  tiltDeg: number;
  /** The two ways across, and how far the thing reaches along the way out, lowest and highest. */
  a: Vec3; b: Vec3; from: number; to: number;
  /** Of a lip that comes out with what lies behind it (`behind`): what is seen of it. */
  front: [number, number][][];
  /** Seen along the way out: all of it, what something hangs over, and what the skin right beside it hides, as triangles. */
  whole: [number, number][][]; under: [number, number][][]; beside: [number, number][][];
  /** The places it was looked at from, by the triangle each lies on (its number in `area`). */
  looks: { i: number; at: [number, number] }[];
  area: number[]; all: number;
  /** How large its opening is, for a pocket. */
  openMm2: number;
  /** How far in front of the thing, seen from `to + 1` along the way back, its skin lies at a place; null where there is none of it. */
  skinAt(c: number, d: number): number | null;
}

/**
 * The way along which what is chosen comes out of the body with the least of it left behind, and its outline seen along that way.
 * The way it faces is leaned over its long side and over its short side, never askew: a mouth that is the same on the left and on
 * the right is then cut the same on both. Of the ways that leave least, the middle one is taken: as far from what is in the way on
 * one side as on the other. Null when it faces every way, when too much of it would stay on the body along every way, or when the
 * way it faces is as good as any: then this is not what is in its way.
 */
export function freeWay(engine: Engine, mesh: TriMesh, chosen: Uint8Array, sizes: OutSizes): FreeWay | null {
  const seen = seenAlong(mesh, chosen, sizes);
  return seen && outlineOf(engine, seen, sizes.clearsMm[0]!, sizes);
}

/** Whether a thing lies behind its own rim, as a pocket does, and does not stand out in front of it. */
function behindRim(x: Uint32Array, p: Float32Array, which: readonly number[], area: readonly number[], at: readonly Vec3[], way: Vec3): boolean {
  const sides = new Map<string, [number, number]>();
  for (const t of which) for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, key = a < b ? `${a} ${b}` : `${b} ${a}`;
    if (!sides.delete(key)) sides.set(key, [a, b]);
  }
  let rim = 0, long = 0, skin = 0, all = 0;
  for (const [a, b] of sides.values()) {
    const q: Vec3 = [p[3 * a]!, p[3 * a + 1]!, p[3 * a + 2]!], o: Vec3 = [p[3 * b]!, p[3 * b + 1]!, p[3 * b + 2]!], l = Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]);
    rim += (l * (dot(q, way) + dot(o, way))) / 2;
    long += l;
  }
  at.forEach((q, i) => { skin += area[i]! * dot(q, way); all += area[i]!; });
  return long > 0 && all > 0 && skin / all < rim / long;
}

/** `straightOut`: seen the way it faces, whatever another way would leave. */
function seenAlong(mesh: TriMesh, chosen: Uint8Array, sizes: OutSizes, straightOut = false): Seen | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, corner = (t: number, k: number): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; };
  const at: Vec3[] = [], up: Vec3[] = [], area: number[] = [], which: number[] = [], sum: Vec3 = [0, 0, 0], middle: Vec3 = [0, 0, 0];
  for (let t = 0; t < n; t++) {
    if (!chosen[t]) continue;
    const a = corner(t, 0), b = corner(t, 1), c = corner(t, 2), normal = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), size = Math.hypot(...normal) / 2;
    if (!(size > 0)) continue;
    const centre: Vec3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    at.push(centre);
    up.push(unit(normal));
    area.push(size);
    which.push(t);
    for (let k = 0; k < 3; k++) {
      sum[k]! += normal[k]! / 2;
      middle[k]! += size * centre[k]!;
    }
  }
  const all = area.reduce((a, b) => a + b, 0), facing = Math.hypot(...sum);
  // All ways its skin faces, added up, are the size of its opening and the way that looks, however deep it is.
  if (!(facing > (sizes.pocket ? 1e-6 : 0.3 * all)) || (sizes.pocket && !behindRim(x, p, which, area, at, unit(sum)))) return null;
  const face = unit(sum), [u, v] = across(face);
  // Its long side and its short side, seen the way it faces: from how it is spread.
  let xx = 0, xy = 0, yy = 0;
  at.forEach((q, i) => {
    const d: Vec3 = [q[0] - middle[0] / all, q[1] - middle[1] / all, q[2] - middle[2] / all], a = dot(d, u), b = dot(d, v);
    xx += area[i]! * a * a;
    xy += area[i]! * a * b;
    yy += area[i]! * b * b;
  });
  const turn = Math.atan2(2 * xy, xx - yy) / 2, long: Vec3 = [Math.cos(turn) * u[0] + Math.sin(turn) * v[0], Math.cos(turn) * u[1] + Math.sin(turn) * v[1], Math.cos(turn) * u[2] + Math.sin(turn) * v[2]], short = cross(face, long);
  // Only what lies near it can be in its way: the rest of the model is left out of the search.
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const q of at) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k]!, q[k]!);
    hi[k] = Math.max(hi[k]!, q[k]!);
  }
  const reach = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) + sizes.beyondMm, some: number[] = [];
  for (let t = 0; t < n; t++) {
    let inside = true;
    for (let k = 0; k < 3 && inside; k++) {
      const a = p[3 * x[3 * t]! + k]!, b = p[3 * x[3 * t + 1]! + k]!, c = p[3 * x[3 * t + 2]! + k]!;
      inside = Math.max(a, b, c) >= lo[k]! - reach && Math.min(a, b, c) <= hi[k]! + reach;
    }
    if (inside) some.push(t);
  }
  const corners = new Uint32Array(3 * some.length);
  some.forEach((t, i) => corners.set(x.subarray(3 * t, 3 * t + 3), 3 * i));
  const tree = new TriTree(p, corners);
  // How far off a place has something of the body in front of it along a way, the furthest such thing: 0 when it has nothing. Only
  // up to as far as the thing is long along that way and a little more: once it has come that far it is out. The ray starts just off the skin.
  const inFront = (from: Vec3, off: Vec3, way: Vec3, far: number): number => {
    let most = 0;
    tree.ray([from[0] + 1e-3 * off[0], from[1] + 1e-3 * off[1], from[2] + 1e-3 * off[2]], way, (o, s) => { if (s > 1e-4 && s <= far && s > most && (sizes.pocket?.ownInWay || !chosen[some[o]!])) most = s; }, far);
    return most;
  };
  const lengthAlong = (way: Vec3): [number, number] => {
    let a = Infinity, b = -Infinity;
    for (const q of at) {
      const h = dot(q, way);
      [a, b] = [Math.min(a, h), Math.max(b, h)];
    }
    return [a, b];
  };
  // How much each way leaves, from places taken evenly over the thing: what has something hanging over it. What is nearer than
  // `nearMm` is the skin right beside a place, as at the edge of any inlay: that makes no way better than another.
  const every = Math.max(1, Math.ceil(at.length / sizes.points));
  const leftBy = (way: Vec3): number => {
    const [from, to] = lengthAlong(way), far = to - from + sizes.beyondMm;
    let left = 0, seen = 0;
    for (let i = 0; i < at.length; i += every) {
      seen += area[i]!;
      if (inFront(at[i]!, up[i]!, way, far) > sizes.nearMm) left += area[i]!;
    }
    return seen ? left / seen : 1;
  };
  const leaned = (side: Vec3, tilt: number): Vec3 => { const a = (tilt * Math.PI) / 180; return unit([Math.cos(a) * face[0] + Math.sin(a) * side[0], Math.cos(a) * face[1] + Math.sin(a) * side[1], Math.cos(a) * face[2] + Math.sin(a) * side[2]]); };
  const straight = leftBy(face), steps = Math.floor(sizes.mostTiltDeg / sizes.stepDeg + 1e-9);
  // Leaned to each of its four sides: how much is left at each step, the way it faces first.
  const sides = [short, [-short[0], -short[1], -short[2]] as Vec3, long, [-long[0], -long[1], -long[2]] as Vec3].map((side) => ({ side, left: [straight, ...Array.from({ length: steps }, (_, k) => leftBy(leaned(side, (k + 1) * sizes.stepDeg)))] }));
  const best = sides.reduce((a, b) => (Math.min(...b.left) < Math.min(...a.left) ? b : a)), least = Math.min(...best.left);
  if (!sizes.pocket && (straight <= least + sizes.sameLeft || least > sizes.mostLeft)) return null;
  // The steps around the best one that are as good as it, and the middle of those.
  let first = best.left.indexOf(least), last = first;
  while (best.left[first - 1]! <= least + sizes.sameLeft) first--;
  while (best.left[last + 1]! <= least + sizes.sameLeft) last++;
  const tiltDeg = straightOut ? 0 : Math.floor((first + last) / 2) * sizes.stepDeg, way = leaned(best.side, tiltDeg), [from, to] = lengthAlong(way), far = to - from + sizes.beyondMm, [a, b] = across(way);

  // Along that way the thing is looked at from many places, large triangles from more of them: how far off each has something in front
  // of it. Seen along the way out, what it covers there stays on the body, each small triangle between three places of which one is
  // hidden. What hides it from further off than `nearMm` hangs over it, and the outline keeps clear of that; what is nearer is the skin
  // right beside it, as at the edge of any inlay.
  const flat = (q: readonly Vec3[]): [number, number][] | null => {
    const c = q.map((r): [number, number] => [dot(r, a), dot(r, b)]), twice = (c[1]![0] - c[0]![0]) * (c[2]![1] - c[0]![1]) - (c[2]![0] - c[0]![0]) * (c[1]![1] - c[0]![1]);
    return Math.abs(twice) < 1e-9 ? null : twice > 0 ? c : c.reverse();
  };
  const ownFirst = (c: number, d: number): boolean => {
    let near = Infinity, own = false;
    const high = to + sizes.beyondMm;
    tree.ray([c * a[0] + d * b[0] + high * way[0], c * a[1] + d * b[1] + high * way[1], c * a[2] + d * b[2] + high * way[2]], [-way[0], -way[1], -way[2]], (o, s) => { if (s < near) { near = s; own = !!chosen[some[o]!]; } }, high - from + 1);
    return own;
  };
  const whole: [number, number][][] = [], front: [number, number][][] = [], under: [number, number][][] = [], beside: [number, number][][] = [], looks: { i: number; at: [number, number] }[] = [];
  which.forEach((t, i) => {
    const q = [corner(t, 0), corner(t, 1), corner(t, 2)] as const, most = Math.max(...q.map((c, k) => Math.hypot(c[0] - q[(k + 1) % 3]![0], c[1] - q[(k + 1) % 3]![1], c[2] - q[(k + 1) % 3]![2])));
    const along = Math.max(1, Math.min(MOST_ALONG, Math.ceil(most / sizes.spaceMm))), places: Vec3[] = [], off: number[] = [], index = (j: number, k: number): number => (j * (2 * along + 3 - j)) / 2 + k;
    // A place is looked from a little inside its triangle, so that the skin beside a corner is not taken for something in front of it.
    const look = (place: Vec3): number => {
      const c = dot(place, a), d = dot(place, b);
      looks.push({ i, at: [c, d] });
      // A wall of a pocket that lies behind another one takes nothing from the opening: there that other one is seen, and comes out.
      return sizes.pocket && !sizes.pocket.ownInWay && ownFirst(c, d) ? 0 : inFront([place[0] + INSIDE * (at[i]![0] - place[0]), place[1] + INSIDE * (at[i]![1] - place[1]), place[2] + INSIDE * (at[i]![2] - place[2])], up[i]!, way, far);
    };
    for (let j = 0; j <= along; j++) for (let k = 0; k <= along - j; k++) {
      const f = j / along, g = k / along, h = 1 - f - g, place: Vec3 = [f * q[0][0] + g * q[1][0] + h * q[2][0], f * q[0][1] + g * q[1][1] + h * q[2][1], f * q[0][2] + g * q[1][2] + h * q[2][2]];
      places.push(place);
      off.push(look(place));
    }
    if (along < 3) look(at[i]!);
    const all3 = flat(q);
    if (all3) whole.push(all3);
    const small = (c: number, d: number, e: number): void => {
      const furthest = Math.max(off[c]!, off[d]!, off[e]!);
      if (!furthest && !sizes.pocket?.behind) return;
      const r = flat([places[c]!, places[d]!, places[e]!]);
      // What is seen of a lip comes out up to its very edge, also where a wall behind it goes on under the skin beside it.
      if (r && sizes.pocket?.behind && dot(up[i]!, way) > 0 && ownFirst((r[0]![0] + r[1]![0] + r[2]![0]) / 3, (r[0]![1] + r[1]![1] + r[2]![1]) / 3)) front.push(r);
      if (!furthest) return;
      if (r) (furthest > sizes.nearMm ? under : beside).push(r);
    };
    for (let j = 0; j < along; j++) for (let k = 0; k < along - j; k++) {
      small(index(j, k), index(j + 1, k), index(j, k + 1));
      if (j + k < along - 1) small(index(j + 1, k), index(j + 1, k + 1), index(j, k + 1));
    }
  });
  const skinAt = (c: number, d: number): number | null => {
    let near = Infinity;
    tree.ray([c * a[0] + d * b[0] + (to + 1) * way[0], c * a[1] + d * b[1] + (to + 1) * way[1], c * a[2] + d * b[2] + (to + 1) * way[2]], [-way[0], -way[1], -way[2]], (o, s) => { if (chosen[some[o]!] && s < near) near = s; }, to - from + 2);
    return near < Infinity ? to + 1 - near : null;
  };
  return { way, tiltDeg, a, b, from, to, whole, front, under, beside, looks, area, all, openMm2: facing, skinAt };
}

/** The outline of a thing seen along its way out, `clearMm` clear of what hangs over it. Null when nothing is left of it, or too little. */
function outlineOf(engine: Engine, { way, tiltDeg, a, b, whole, front, under, beside, looks, area, all, openMm2, skinAt }: Seen, clearMm: number, sizes: OutSizes): FreeWay | null {
  const sections: CrossSection[] = [], keep = (c: CrossSection): CrossSection => (sections.push(c), c);
  try {
    // What it covers, less what something hangs over and the room around that; less what the skin beside it hides, where that is
    // no hairline: one narrower than the places are apart is closed again.
    const covered = keep(new engine.CrossSection(whole)), clear = under.length ? keep(covered.subtract(keep(keep(new engine.CrossSection(under)).offset(clearMm, 'Round', 2, ROUND)))) : covered;
    const open = beside.length ? keep(clear.subtract(keep(new engine.CrossSection(beside)))) : clear;
    const bare = beside.length ? keep(keep(keep(open.offset(sizes.spaceMm, 'Round', 2, ROUND)).offset(-sizes.spaceMm, 'Round', 2, ROUND)).intersect(clear)) : clear;
    // A lip that comes along comes whole: its edge is seldom even, and a thread of it would stay on the body.
    const free = front.length ? keep(keep(keep(bare.add(keep(new engine.CrossSection(front)))).offset((sizes.pocket?.behind?.pastMm ?? 0) + sizes.spaceMm, 'Round', 2, ROUND)).offset(-sizes.spaceMm, 'Round', 2, ROUND)) : bare;
    // Without what is too narrow to be a part of it; then its largest piece, by its outer edge.
    const pieces = keep(keep(free.offset(-sizes.thinMm / 2, 'Round', 2, ROUND)).offset(sizes.thinMm / 2, 'Round', 2, ROUND)).decompose().map(keep).sort((c, d) => d.area() - c.area());
    if (!pieces.length) return null;
    const twice = (ring: readonly (readonly [number, number])[]): number => ring.reduce((s, q, i) => { const o = ring[(i + 1) % ring.length]!; return s + q[0] * o[1] - o[0] * q[1]; }, 0);
    const edge = pieces[0]!.toPolygons().map((ring) => ring.map(([c, d]): [number, number] => [c, d])).sort((c, d) => twice(d) - twice(c))[0];
    if (!edge || !(twice(edge) > 0)) return null;
    // Its points evenly spaced.
    const lengths = edge.map((q, i) => { const o = edge[(i + 1) % edge.length]!; return Math.hypot(q[0] - o[0], q[1] - o[1]); }), round = lengths.reduce((s, l) => s + l, 0), count = Math.max(12, Math.round(round / sizes.spaceMm)), ring: [number, number][] = [];
    for (let i = 0, k = 0, done = 0; i < count; i++) {
      const want = (i * round) / count;
      while (k < edge.length - 1 && done + lengths[k]! < want) done += lengths[k++]!;
      const q = edge[k]!, o = edge[(k + 1) % edge.length]!, f = lengths[k]! ? (want - done) / lengths[k]! : 0;
      ring.push([q[0] + f * (o[0] - q[0]), q[1] + f * (o[1] - q[1])]);
    }
    // How high the skin of the thing lies at each point: looked for from in front, a little inside the outline, which goes round with
    // the inside on its left.
    const high = ring.map((q, i) => {
      const before = ring[(i + count - 1) % count]!, after = ring[(i + 1) % count]!, dx = after[0] - before[0], dy = after[1] - before[1], l = Math.hypot(dx, dy) || 1;
      for (const inside of INSIDE_MM) {
        const skin = skinAt(q[0] - (inside * dy) / l, q[1] + (inside * dx) / l);
        if (skin !== null) return skin;
      }
      return NaN;
    });
    if (!high.some((h) => h === h)) return null;
    // Where none was found, as at the point before; and no jump from one point to the next.
    for (let i = 0, before = high.reduce((s, h) => (h === h ? h : s), NaN); i < count; i++) before = high[i] = high[i]! === high[i]! ? high[i]! : before;
    for (let pass = 0; pass < 2; pass++) for (const step of [1, count - 1]) for (let i = 0, k = 0; i < 2 * count; i++, k = (k + step) % count) {
      const o = (k + step) % count;
      high[o] = Math.max(high[o]!, high[k]! - STEEP * Math.hypot(ring[o]![0] - ring[k]![0], ring[o]![1] - ring[k]![1]));
    }
    // What stays on the body: what lies outside that outline, by the places it was looked at from.
    const within = ([c, d]: readonly [number, number]): boolean => {
      let yes = false;
      for (let i = 0, k = count - 1; i < count; k = i++) {
        const q = ring[i]!, o = ring[k]!;
        if (q[1] > d !== o[1] > d && c < ((o[0] - q[0]) * (d - q[1])) / (o[1] - q[1]) + q[0]) yes = !yes;
      }
      return yes;
    };
    const seen = new Float64Array(area.length), out = new Float64Array(area.length);
    for (const look of looks) {
      seen[look.i]!++;
      if (!within(look.at)) out[look.i]!++;
    }
    let left = 0;
    for (let i = 0; i < area.length; i++) left += (area[i]! * out[i]!) / seen[i]!;
    if (sizes.pocket ? twice(ring) / 2 < sizes.pocket.openShare * openMm2 : left > sizes.mostLeft * all) return null;
    return { way, tiltDeg, outline: ring.map(([c, d], i): Vec3 => [c * a[0] + d * b[0] + high[i]! * way[0], c * a[1] + d * b[1] + high[i]! * way[1], c * a[2] + d * b[2] + high[i]! * way[2]]), areaMm2: all, leftMm2: left };
  } finally {
    for (const s of sections) s.delete();
  }
}

/** A cut along the way it comes out. `leftShare`: of what is seen of a pocket from in front, the share that stays on the body in its colour. */
export type AlongCut = InlayCut & { leftMm2: number; tiltDeg: number; leftShare?: number };

/**
 * Cuts what is chosen out as an inlay along the way it comes out by (`freeWay`), with what stays on the body left out. Throws when
 * there is no such way, when the body has no room behind it along that way, or when a part would fail its checks: then nothing is cut.
 */
export function cutInlayAlong(engine: Engine, mesh: TriMesh, chosen: Uint8Array, sizes: InlaySizes & { mostAstray: number }, ways: OutSizes): AlongCut {
  let last = new MeshError('bad-pick', 'What was chosen has something in front of it whichever way it would come out.');
  // A pocket straight out through its opening as well: leaned to where most of its walls come along, it can run into the jaw.
  for (const straight of ways.pocket ? [false, true] : [false]) {
    const seen = seenAlong(mesh, chosen, ways, straight);
    if (!seen) break;
    // Close to what hangs over it first: the closer, the less of it stays on the body.
    for (const clearMm of ways.clearsMm) {
      const found = outlineOf(engine, seen, clearMm, ways);
      if (!found) continue;
      try {
        return cutBy(engine, mesh, chosen, sizes, ways, found);
      } catch (e) {
        if (!(e instanceof MeshError)) throw e;
        last = e;
      }
    }
  }
  throw last;
}

/** How much of what was chosen is seen on a part along the way out, mm2 across that way: what lies behind something of the whole model is not. */
function seenOn(mesh: TriMesh, { positions: p, indices: x, source }: TriMesh & { source: Int32Array | number[] }, own: ReadonlySet<number>, w: Vec3): number {
  const tree = new TriTree(mesh.positions, mesh.indices);
  let sum = 0;
  for (let t = 0; t < source.length; t++) {
    if (source[t]! < 0 || !own.has(source[t]!)) continue;
    const [a, b, c] = [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }) as [Vec3, Vec3, Vec3], n = dot(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), w) / 2;
    if (n <= 0) continue;
    let hidden = false;
    tree.ray([0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3 + 0.02 * w[k]!) as Vec3, w, () => { hidden = true; }, Infinity);
    if (!hidden) sum += n;
  }
  return sum;
}

/** Whether the check before printing finds a place on a part that is too thin. */
function thinIn(part: TriMesh, sizes: PartsCheckSizes): boolean {
  const run = checkParts([{ mesh: part, ways: [] }], [], sizes);
  for (let step = run.next(); ; step = run.next()) if (step.done) return step.value.some((f) => f.kind === 'thin');
}

/** Whether a place lies inside an outline, as it is seen along a way. */
export function insideOutline(outline: readonly Vec3[], way: Vec3): (q: Vec3) => boolean {
  const [u, v] = across(unit(way)), ring = outline.map((q): [number, number] => [dot(q, u), dot(q, v)]);
  return (at) => {
    const a = dot(at, u), b = dot(at, v);
    let yes = false;
    ring.forEach((q, i) => { const o = ring[(i + 1) % ring.length]!; if (q[1] > b !== o[1] > b && a < ((o[0] - q[0]) * (b - q[1])) / (o[1] - q[1]) + q[0]) yes = !yes; });
    return yes;
  };
}

/** Whether a part pulled straight out along a way, twice as far as it is long, meets something of the body. */
function heldBack(engine: Engine, part: TriMesh, body: TriMesh, w: Vec3): boolean {
  const [u, v] = across(w);
  return withSolids((keep) => {
    const solid = (m: TriMesh): Manifold => keep(new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices })));
    let low = Infinity, top = -Infinity;
    for (let i = 0; i < part.positions.length; i += 3) {
      const h = part.positions[i]! * w[0] + part.positions[i + 1]! * w[1] + part.positions[i + 2]! * w[2];
      [low, top] = [Math.min(low, h), Math.max(top, h)];
    }
    return heldIn(engine, solid(part), solid(body), [u, v, w], 2 * (top - low));
  });
}

/** The skin that was not chosen which a part has further than `rimMm` from what was: how much, mm2, and the way it faces, as long as that. `beside`: only what runs within so many degrees of a way. */
function skinBeyond(mesh: TriMesh, chosen: Uint8Array, part: TriMesh & { source: Int32Array | number[] }, rimMm: number, beside?: { way: Vec3; withinDeg: number }): { mm2: number; faces: Vec3 } {
  const { positions: p, indices: x } = mesh, mine: number[] = [], own = new Set<number>(), q = part.positions, faces: Vec3 = [0, 0, 0];
  for (let t = 0; t < chosen.length; t++) if (chosen[t]) { mine.push(x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!); own.add(mesh.source ? mesh.source[t]! : t); }
  const tree = new TriTree(p, Uint32Array.from(mine));
  let mm2 = 0;
  for (let t = 0; t < part.source.length; t++) {
    if (part.source[t]! < 0 || own.has(part.source[t]!)) continue;
    const [a, b, c] = [0, 1, 2].map((k): Vec3 => { const i = 3 * part.indices[3 * t + k]!; return [q[i]!, q[i + 1]!, q[i + 2]!]; }) as [Vec3, Vec3, Vec3];
    const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    if (beside && Math.abs(dot(n, beside.way)) > Math.sin((beside.withinDeg * Math.PI) / 180) * Math.hypot(...n)) continue;
    if (tree.nearest((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3, rimMm) !== Infinity) continue;
    mm2 += triangleArea(q, part.indices, t);
    n.forEach((v, k) => { faces[k]! += v / 2; });
  }
  return { mm2, faces };
}

/** When an inlay is cut along a leaned way: see `inlayLean` in the defaults. */
export interface LeanSizes { rimMm: number; withinDeg: number; mostMm2: number; enough: number; share: number; stepsDeg: readonly number[] }
/**
 * An inlay that was cut the way it faces (`was`), cut again so that it leaves skin beside it alone. Where skin runs nearly along that way, as the underside of
 * an upper lip over a mouth does, a hair's breadth beside the edge is millimeters of it. Leaned to where that skin faces, the cut crosses it instead.
 * Null: it took next to none, or no lean is clearly better and comes out.
 */
export function cutInlayLeaned(engine: Engine, mesh: TriMesh, chosen: Uint8Array, sizes: InlaySizes, plug: PlugSizes | null, was: InlayCut, { rimMm, withinDeg, mostMm2, enough, share, stepsDeg }: LeanSizes): (InlayCut & { tiltDeg: number }) | null {
  const beyond = (cut: InlayCut): ReturnType<typeof skinBeyond> => skinBeyond(mesh, chosen, cut.parts.find((q) => q.chosen)!.mesh, rimMm, { way: was.way, withinDeg }), { mm2, faces } = beyond(was), w = was.way;
  if (mm2 <= mostMm2) return null;
  const along = dot(faces, w), side = faces.map((v, k) => v - along * w[k]!) as Vec3, long = Math.hypot(...side);
  if (!(long > 0)) return null;
  let best: (InlayCut & { tiltDeg: number }) | null = null, least = share * mm2;
  for (const tiltDeg of stepsDeg) {
    if (best && least <= enough * mm2) break;
    const a = (tiltDeg * Math.PI) / 180, way = unit(w.map((v, k) => Math.cos(a) * v + (Math.sin(a) * side[k]!) / long) as Vec3);
    try {
      const cut = cutInlay(engine, mesh, chosen, sizes, plug, { way, whole: true });
      const taken = cut.parts.length === was.parts.length ? beyond(cut).mm2 : Infinity;
      if (taken <= least && !heldBack(engine, cut.parts.find((q) => q.chosen)!.mesh, cut.parts.find((q) => !q.chosen)!.mesh, way)) [best, least] = [{ ...cut, tiltDeg }, taken];
    } catch (e) {
      if (!(e instanceof MeshError)) throw e;
    }
  }
  return best;
}

/** Cuts along one way and outline, and looks the two parts over. */
function cutBy(engine: Engine, mesh: TriMesh, chosen: Uint8Array, sizes: InlaySizes & { mostAstray: number }, ways: OutSizes, found: FreeWay): AlongCut {
  // As much of it may stay on the body as lies outside its outline, and no more than that by what any inlay may leave. Of a pocket any wall may stay
  // that lies behind another: what has to come out is what is seen in its opening, which is looked at below.
  const cut = cutInlay(engine, mesh, chosen, { ...sizes, mostHigh: ways.mostHigh, ...(ways.pocket?.behind && { behind: true }), ...(ways.pocket?.leastWall && { leastWall: { ...ways.pocket.leastWall, ...(ways.check && { thin: (part: TriMesh) => thinIn(part, ways.check!) }) } }), mostLeft: ways.pocket ? 1 : found.leftMm2 / found.areaMm2 + sizes.mostAstray }, null, found), w = found.way;
  if (cut.parts.length !== 2) throw new MeshError('cut-failed', 'Cut along the way it comes out, a piece of the body would come loose.');
  const part = cut.parts.find((q) => q.chosen)!.mesh, body = cut.parts.find((q) => !q.chosen)!.mesh;
  // Skin that was not chosen comes with it along its rim only, where its outline was made smooth. Anywhere else, its hole came out through the body.
  const own = new Set<number>();
  for (let t = 0; t < chosen.length; t++) if (chosen[t]) own.add(mesh.source ? mesh.source[t]! : t);
  if (ways.pocket) {
    // The skin of it that stayed on the body, seen along the way out, against the opening: the sum of the ways it faces, as in `seenAlong`. What a thicker wall covers did come along.
    const facing = (q: TriMesh, its: (t: number) => boolean): Vec3 => {
      const sum: Vec3 = [0, 0, 0], at = (t: number, k: number): Vec3 => { const i = 3 * q.indices[3 * t + k]!; return [q.positions[i]!, q.positions[i + 1]!, q.positions[i + 2]!]; };
      for (let t = 0; t < q.indices.length / 3; t++) if (its(t)) { const a = at(t, 0), b = at(t, 1), c = at(t, 2); cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]).forEach((v, k) => { sum[k]! += v / 2; }); }
      return sum;
    };
    const open = facing(mesh, (t) => chosen[t] === 1);
    if (dot(open, w) - dot(facing(body, (t) => body.source[t]! >= 0 && own.has(body.source[t]!)), w) < ways.pocket.openShare * Math.hypot(...open)) throw new MeshError('cut-failed', 'Cut along the way it comes out, too much of what is seen of it would stay on the body.');
  }
  // What the line itself divides belongs to both sides, and is not counted.
  const whole = new Set(own);
  if (mesh.source) for (let t = 0; t < chosen.length; t++) if (!chosen[t]) whole.delete(mesh.source[t]!);
  const leftSeen = ways.pocket ? seenOn(mesh, body, whole, w) : null, partSeen = leftSeen === null ? 0 : seenOn(mesh, part, whole, w);
  if (skinBeyond(mesh, chosen, part, ways.rimMm).mm2 > ways.mostFarMm2) throw new MeshError('cut-failed', 'Cut along the way it comes out, its hole would come out through the body somewhere else.');
  if (heldBack(engine, part, body, w)) throw new MeshError('cut-failed', 'Cut along the way it comes out, something of the body is still in its way.');
  return { ...cut, outline: found.outline, leftMm2: found.leftMm2, tiltDeg: found.tiltDeg, ...(leftSeen && { leftShare: leftSeen / (leftSeen + partSeen) }) };
}

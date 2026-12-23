/**
 * Props for a part that would fall over while it prints (CX-51): legs that are made with the part, stand on the plate beside it and
 * hold it with one small neck each, which breaks off by hand. NOTHING HERE HAS BEEN PRINTED: every size is a starting value.
 *
 * A prop is a cross of thin fins, wide at the plate and narrow at the top, on a thin round pad, so it prints without support itself. It ends a
 * small gap from the part, and only the neck goes across the gap and a little into the part, thinnest where it meets the skin, so that
 * it breaks there. Under a surface that looks down it stands below it; at an upright one beside it.
 *
 * Where: points all over the part, below the height where it stops standing. Each is judged with a prop there (`judge`), and the
 * lightest that makes the part stand is taken; when none does it alone, the one that helps most, and then another. Hidden faces go
 * first (cut faces: the stub that stays is not seen, but has to be cut flush before the parts are joined), then a brim alone, and
 * the finished skin last. A neck never sits
 * - in a hole or a recess, where a peg or another part goes in: a hidden face counts as open only when little of what is round it stands higher;
 * - within `keepMm` of an edge, such as the mouth of a hole or the seam, where the surface round it has to be the same flat face;
 * - on a triangle the caller keeps free (`keepOff`).
 * And a prop never stands inside a closed ring of the foot, where it could not be taken out.
 *
 * The part itself is not changed but where the neck goes into it. `mesh` is the part and its props in one piece, for the slicer.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import { concat, prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { standWords, footOf, growthOf, gripOf, judge, regionAt, stepOn, WAYS, type Growth, type Held, type Standing, type StandSizes } from './stand';
import { fairWay, RANK, rateWay, standingWay, turnedTo, type StandWay, type StandWaySizes } from './standWay';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';
import type { WaySizes, WayUp } from './wayUp';

export { standing, standWords, type Standing, type StandSizes, type StandVerdict } from './stand';
export { standingWay, turnedTo, turnTo, type StandWay, type StandWaySizes } from './standWay';

export interface PropSizes {
  /** The layers of the slicer after the first, mm: the gap above a prop is counted in whole ones. */
  layerMm: number;
  /** The neck: how wide it is where it meets a hidden face, and the finished skin, and at the prop, mm. */
  neckMm: number;
  skinNeckMm: number;
  rootMm: number;
  /** Between prop and part: layers left empty above it, and room beside it, mm. How far the neck goes into the part, mm. */
  gapLayers: number;
  sideGapMm: number;
  intoMm: number;
  /** Pad and fins stay this far from the part, mm. */
  clearMm: number;
  /** A neck stays this far from every edge, hole and seam, mm. */
  keepMm: number;
  /** Fins: how thick, how wide the cross is at its top, and how thick the pad is, mm. */
  thickMm: number;
  topMm: number;
  padMm: number;
  /** How wide a prop is at the plate: the narrowest that does it is taken, mm. */
  widthsMm: readonly number[];
  /** A neck lower than this is no use, mm. */
  leastMm: number;
  /** Props for one part at most, and points of the part that are tried. */
  most: number;
  points: number;
  /** What the neck carries, N/mm2. */
  neckMPa: number;
  /** The brim that is tried before the finished skin is touched, mm, and how much of it counts: one layer bends up, so the outer part of it holds nothing. */
  brimMm: number;
  brimCountsMm: number;
}

export interface Prop {
  /** Where its neck holds the part, and which way the part looks there. */
  at: Vec3;
  normal: Vec3;
  /** It holds a face that is not seen. */
  hidden: boolean;
  /** At the plate, and how high, mm. */
  widthMm: number;
  heightMm: number;
  grams: number;
  /** The prop with its neck, as it stands beside the part. */
  mesh: TriMesh;
}
export interface Steadied {
  /** How it stands with them, by the same estimate: read again from the finished shape. */
  stands: Standing;
  /** The brim this counts on, mm; 0 for none. */
  brimMm: number;
  props: Prop[];
  /** Filament that the props take, g. */
  grams: number;
  /** The part and its props in one piece. `source` of a prop is -1, as of a cut face. */
  mesh: Local;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** A surface leaning out at least this much (how much it looks down) is held from below, a steeper one from the side; one that looks up more than `UP` not at all. */
const BELOW = 0.64;
const UP = 0.17;
/** The surface round a neck may be this far from flat, mm, and look this differently: on a cut face, and on the skin. */
const FLAT = { hidden: { mm: 0.2, cos: 0.95 }, skin: { mm: 0.6, cos: 0.75 } } as const;
/** An open face: of `RAYS` looks round, 15 degrees off the face, at most this share meets the part within `REACH_MM`. */
const RAYS = 16;
const REACH_MM = 25;
const SHUT = 0.4;
/** Points that did best with one width are tried with all. */
const CLOSER = 16;
/** At least this share of its pad has to have room on the plate. */
const PAD = 0.5;
/** Exact shapes that are tried when one does not pass, for each prop; not again so near to one that did not, mm. */
const BUILDS = 12;
const OTHER_MM = 1.5;
/** Props lighter than each other by less than this are as light: the one that holds better is taken, g. */
const GRAMS = 0.1;
/** The part lies on the plate to within this, mm. */
const ON_PLATE_MM = 0.01;
/** A neck longer than this is a stick, mm. */
const LONGEST_MM = 1.6;

interface Point { at: Vec3; normal: Vec3; hidden: boolean }
/** A prop before it is built: where its middle is, how far its fins reach on the plate (outward, to the side, inward, to the other side; 0 for none) and what the estimate needs. */
interface Leg { point: Point; x: number; y: number; out: [number, number]; top: number; fins: readonly number[]; width: number; below: boolean; grams: number; held: Held }

/** Points spread over the part by area, below `under` mm, that a prop could reach and hold. */
function pointsOf(mesh: TriMesh, hidden: Uint8Array | null, keepOff: Uint8Array | null, sizes: PropSizes, under: number, skin: boolean): Point[] {
  const { positions: p, indices: x } = mesh, use: number[] = [], areas: number[] = [], faces: Vec3[] = [];
  let all = 0;
  for (let t = 0; t < x.length / 3; t++) {
    const hid = !!hidden?.[t];
    if (hid === skin || keepOff?.[t]) continue;
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!];
    if (Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) < sizes.leastMm || Math.min(p[a + 2]!, p[b + 2]!, p[c + 2]!) > under) continue;
    const n = cross([p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!]), l = Math.hypot(...n);
    if (!(l > 1e-9) || n[2] / l > UP) continue;
    const area = triangleArea(p, x, t);
    use.push(t);
    areas.push(area);
    faces.push([n[0] / l, n[1] / l, n[2] / l]);
    all += area;
  }
  // Evenly by area: always the same points for the same part.
  const out: Point[] = [], each = all / sizes.points;
  let next = each / 2, sum = 0;
  use.forEach((t, i) => {
    const end = sum + areas[i]!;
    for (; next < end; next += each) {
      const k = out.length + 1;
      let u = (0.7548776662 * k) % 1, v = (0.5698402909 * k) % 1;
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], at = [0, 1, 2].map((q) => p[a + q]! + u * (p[b + q]! - p[a + q]!) + v * (p[c + q]! - p[a + q]!)) as Vec3;
      if (at[2] >= sizes.leastMm && at[2] <= under) out.push({ at, normal: faces[i]!, hidden: !skin });
    }
    sum = end;
  });
  return out;
}

/** Whether a neck may sit there: a flat place, away from every edge and hole, and not in a recess. */
export function goodPlace(tree: TriTree, face: (t: number) => Vec3, hidden: Uint8Array | null, keepOff: Uint8Array | null, q: Point, sizes: PropSizes): boolean {
  const n = q.normal, side = unit(Math.abs(n[2]) > 0.8 ? cross(n, [1, 0, 0]) : cross(n, [0, 0, 1])), third = cross(n, side), flat = q.hidden ? FLAT.hidden : FLAT.skin;
  const far = sizes.keepMm + (q.hidden ? sizes.neckMm : sizes.skinNeckMm) / 2;
  for (const r of [far / 2, far]) for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, [d, t] = tree.near(...along(along(q.at, side, r * Math.cos(a)), third, r * Math.sin(a)), 2 * flat.mm);
    if (!(d <= flat.mm) || dot(face(t), n) < flat.cos || !!hidden?.[t] !== q.hidden || keepOff?.[t]) return false;
  }
  if (!q.hidden) return true;
  const from = along(q.at, n, 0.05);
  let shut = 0;
  for (let i = 0; i < RAYS; i++) {
    const a = (2 * Math.PI * i) / RAYS, way = along(along(along([0, 0, 0], n, Math.sin(Math.PI / 12)), side, Math.cos(Math.PI / 12) * Math.cos(a)), third, Math.cos(Math.PI / 12) * Math.sin(a));
    if (tree.blocks(from, along(from, way, REACH_MM))) shut++;
  }
  return shut <= SHUT * RAYS && !tree.blocks(from, along(from, n, REACH_MM));
}

/** The columns a prop can stand in: with room above the plate, and not shut in by the foot of the part. */
function openColumns({ grid: { wide, deep }, under }: Growth, room: number): Uint8Array {
  const open = new Uint8Array(under.length), list: number[] = [], add = (c: number): void => { if (!open[c] && under[c]! > room) { open[c] = 1; list.push(c); } };
  for (let x = 0; x < wide; x++) { add(x); add((deep - 1) * wide + x); }
  for (let y = 0; y < deep; y++) { add(y * wide); add(y * wide + wide - 1); }
  for (let c = list.pop(); c !== undefined; c = list.pop()) {
    const x = c % wide;
    if (x) add(c - 1);
    if (x < wide - 1) add(c + 1);
    if (c >= wide) add(c - wide);
    if (c < under.length - wide) add(c + wide);
  }
  return open;
}

/** The end of the last layer below a height, so that `empty` layers stay free under what begins there. */
function topBelow(z: number, first: number, layer: number, empty: number): number {
  // The slicer looks at the middle of each layer: the first one with the part in it.
  const k = z <= first / 2 ? 0 : Math.max(1, Math.ceil((z - first) / layer + 0.5 - 1e-6));
  return first + (k - 1 - empty) * layer;
}

/** A prop that holds a point, `width` wide at the plate: null where it has no room, or would not stand by itself. */
function legAt(g: Growth, open: Uint8Array, q: Point, width: number, s: StandSizes, sizes: PropSizes): Leg | null {
  const { grid, under, cellMm: cell } = g, { thickMm: t, topMm, clearMm: clear } = sizes, level = Math.hypot(q.normal[0], q.normal[1]), below = -q.normal[2] >= BELOW, u: [number, number] = level > 0.05 ? [q.normal[0] / level, q.normal[1] / level] : [1, 0], v: [number, number] = [-u[1], u[0]], w = topMm / 2;
  /** The part over a spot, by the columns round it; the plate beyond them is free. */
  const over = (x: number, y: number): number => {
    const gx = (x - grid.x) / cell, gy = (y - grid.y) / cell;
    let low = Infinity;
    for (const cy of [Math.floor(gy), Math.ceil(gy)]) for (const cx of [Math.floor(gx), Math.ceil(gx)]) if (cx >= 0 && cy >= 0 && cx < grid.wide && cy < grid.deep) low = Math.min(low, under[cy * grid.wide + cx]!);
    return low;
  };
  const isOpen = (x: number, y: number): boolean => {
    const gx = Math.round((x - grid.x) / cell), gy = Math.round((y - grid.y) / cell);
    return gx < 0 || gy < 0 || gx >= grid.wide || gy >= grid.deep || !!open[gy * grid.wide + gx];
  };
  // Below: as far out as the surface leans, so that no part of the top is higher than the point. Beside: a side gap away.
  const off = below ? w * Math.min(1, level / 0.7) : t / 2 + sizes.sideGapMm, x = q.at[0] + u[0] * off, y = q.at[1] + u[1] * off, spot = (a: number, b: number): [number, number] => [x + u[0] * a + v[0] * b, y + u[1] * a + v[1] * b];
  if (!isOpen(x, y)) return null;
  let top = below ? topBelow(q.at[2], s.firstLayerMm, sizes.layerMm, sizes.gapLayers) : q.at[2] + sizes.layerMm;
  const reach = below ? [[0, 0], [w, 0], [-w, 0], [0, w], [0, -w]] : [[0, 0], [w, 0], [0, w], [0, -w]];
  for (const [a, b] of reach) top = Math.min(top, topBelow(Math.min(1e6, over(...spot(a!, b!))), s.firstLayerMm, sizes.layerMm, sizes.gapLayers));
  if (top < sizes.leastMm / 2 || q.at[2] - top > LONGEST_MM) return null;
  const half = width / 2;
  // Each fin as wide as there is room for, down to a straight one.
  const fins = [0, 1, 2, 3].map((i) => (i === 2 && !below ? undefined : [half, (half + w) / 2, w].find((far) => {
    for (let a = 0; a <= far + 1e-9; a += Math.min(0.5, far / 8)) for (const b of [-t / 2, t / 2]) {
      const [X, Y] = i === 0 ? spot(a, b) : i === 1 ? spot(b, a) : i === 2 ? spot(-a, b) : spot(b, -a);
      if (over(X, Y) < (a > w ? Math.min((top * (far - a)) / (far - w) + clear, top) : top) + 1e-6 || !isOpen(X, Y)) return false;
    }
    return true;
  })) ?? 0);
  if (!fins[0] || !(fins[1] || fins[3]) || (below && !fins[2])) return null;
  /* The pad, where the part leaves room for it. */
  const foot = footOf(), step = Math.max(0.5, width / 20);
  for (let a = -half + step / 2; a < half; a += step) for (let b = -half + step / 2; b < half; b += step) if (a * a + b * b <= half * half) {
    const [X, Y] = spot(a, b);
    if (over(X, Y) > sizes.padMm + clear && isOpen(X, Y)) stepOn(foot, X, Y, step);
  }
  if (foot.area < PAD * Math.PI * half * half) return null;
  /* What it weighs and how it bends: a cross that gets narrower. */
  const gives: [number, number, number] = [0, 0, 0], parts = 24, solid = s.gramsPerCm3 / 1000;
  let grams = foot.area * sizes.padMm * solid, up = (grams * sizes.padMm) / 2;
  for (let i = 0; i < parts; i++) {
    const z0 = (top * i) / parts, z1 = (top * (i + 1)) / parts, l = fins.map((far) => far && w + (far - w) * (1 - (i + 0.5) / parts)), one = l[0]! + l[2]!, two = l[1]! + l[3]!, soft = 12 / (s.stiffMPa * Math.min(t * one ** 3 + two * t ** 3, t * two ** 3 + one * t ** 3));
    const m = (one + two) * t * (z1 - z0) * solid;
    grams += m;
    up += (m * (z0 + z1)) / 2;
    gives[0] += soft * (z1 - z0);
    gives[1] += (soft * (z1 ** 2 - z0 ** 2)) / 2;
    gives[2] += (soft * (z1 ** 3 - z0 ** 3)) / 3;
  }
  // It has to stand by itself until it holds the part.
  const turn = s.pushN * top + (s.shakeMmS2 / 1e6) * up;
  for (let d = 0; d < WAYS; d++) if (gripOf(foot, d, s.gripMPa) < s.sure * turn) return null;
  if (s.pushN * (top * top * gives[0] - 2 * top * gives[1] + gives[2]) > s.bendMm) return null;
  const inward = 0.7 * cell, region = below ? regionAt(g, q.at[0], q.at[1], (Math.ceil(q.at[2] / g.stepMm - 0.5) + 0.5) * g.stepMm) : regionAt(g, q.at[0] - u[0] * inward, q.at[1] - u[1] * inward, q.at[2]);
  if (region < 0) return null;
  const neck = q.hidden ? sizes.neckMm : sizes.skinNeckMm;
  return { point: q, x, y, out: u, top, fins, width, below, grams, held: { region, foot, grams, middle: [x, y, up / grams], at: q.at, neckN: neck * neck * sizes.neckMPa, gives } };
}

/** The prop as a solid: the fins and pad, kept clear of the part, and its neck. */
function build(engine: Engine, leg: Leg, near: () => CrossSection, sizes: PropSizes, own: <S extends Manifold>(m: S) => S): { body: Manifold; neck: Manifold } | null {
  const { thickMm: t, padMm, rootMm: root } = sizes, w = sizes.topMm / 2, half = leg.width / 2, [ux, uy] = leg.out, at = (a: number, b: number, z: number): Vec3 => [leg.x + ux * a - uy * b, leg.y + uy * a + ux * b, z];
  const hull = (points: Vec3[]): Manifold => own(engine.Manifold.hull(points));
  const fins = leg.fins.flatMap((far, i) => (far ? [hull([-t / 2, t / 2].flatMap((b) => ([[-t / 2, 0], [far, 0], [w, leg.top], [-t / 2, leg.top]] as const).map(([a, z]) => (i === 0 ? at(a, b, z) : i === 1 ? at(b, a, z) : i === 2 ? at(-a, b, z) : at(b, -a, z)))))] : []));
  const pad = own(own(engine.Manifold.cylinder(padMm, half, half, 48)).translate([leg.x, leg.y, 0]));
  // Where the pad would run into the part it is cut back; what that cuts off is left out.
  const shadow = own(own(near().extrude(padMm + 0.02)).translate([0, 0, -0.01])), cross = own(engine.Manifold.union(fins));
  if (own(cross.intersect(shadow)).volume() > 1e-3) return null; // a fin that is cut back would hang over
  const pieces = own(own(pad.subtract(shadow)).add(cross)).decompose().map(own).sort((a, b) => b.volume() - a.volume()), body = pieces[0];
  if (!body || own(body.intersect(pad)).volume() < 0.9 * PAD * pad.volume()) return null;
  const { at: q, hidden, normal } = leg.point, neck = hidden ? sizes.neckMm : sizes.skinNeckMm, into = sizes.intoMm;
  const box = (c: Vec3, a: number, b: number, z0: number, z1: number): Vec3[] => [-a / 2, a / 2].flatMap((i) => [-b / 2, b / 2].flatMap((j) => [z0, z1].map((z): Vec3 => [c[0] + ux * i - uy * j, c[1] + uy * i + ux * j, z])));
  if (leg.below) {
    const back = Math.hypot(q[0] - leg.x, q[1] - leg.y), from = at(-Math.min(back, w - root / 2), 0, 0), end = along(q, normal, -into / 2);
    return { body, neck: hull([...box(from, root, Math.min(root, t), leg.top - root / 2, leg.top), ...box(end, neck, neck, end[2] - into / 2, end[2] + into / 2)]) };
  }
  // Thinnest at the skin, and from there down to the prop at 45 degrees; then straight into the part.
  const high = Math.max(neck, 3 * sizes.layerMm), z1 = Math.min(leg.top, q[2] + sizes.layerMm), long = Math.hypot(q[0] - leg.x, q[1] - leg.y) - t / 2, end = (deep: number): Vec3 => [q[0] - ux * deep, q[1] - uy * deep, 0];
  return { body, neck: own(hull([...box(at(-t / 4, 0, 0), t / 2, root, z1 - high - 1.05 * long, z1), ...box(end(0), 0.01, neck, z1 - high, z1)]).add(hull(box(end(into / 2 - 0.01), into, neck, z1 - high, z1)))) };
}

interface Way { skin: boolean; brim: boolean; props: boolean }
/** In this order: a hidden face, a brim alone, both, the finished skin, all of it. */
const ORDER: readonly Way[] = [{ props: true, skin: false, brim: false }, { props: false, skin: false, brim: true }, { props: true, skin: false, brim: true }, { props: true, skin: true, brim: false }, { props: true, skin: true, brim: true }];

/**
 * What makes a part stand as it lies on the plate, its lowest point at z = 0: props, a brim, or both; null when nothing does. `part.source`: less than 0 for a cut
 * face, which is not seen; `keepOff`: 1 for each triangle where another part comes to lie, or that may not be marked for another reason.
 * `only`: the first so many of the ways to do it (see `ORDER`). A part that stands comes back with no prop.
 */
export function propsFor(engine: Engine, part: Local, stand: StandSizes, sizes: PropSizes, keepOff: Uint8Array | null = null, only = ORDER.length): (Steadied & { order: number }) | null {
  let low = Infinity;
  for (let i = 0; i < part.indices.length; i++) low = Math.min(low, part.positions[3 * part.indices[i]! + 2]!);
  if (Math.abs(low) > ON_PLATE_MM) throw new MeshError('bad-file', 'The part has to lie on the plate, its lowest point at z = 0.');
  const g = growthOf(part, stand), plain = judge(g, stand);
  if (plain.verdict === 'stands') return { stands: plain, brimMm: 0, props: [], grams: 0, mesh: part, order: 0 };
  const { positions: p, indices: x } = part, hidden = Uint8Array.from(part.source, (s) => Number(s < 0)), open = openColumns(g, sizes.leastMm / 2);
  const face = (t: number): Vec3 => { const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!]; return unit(cross([p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!])); };
  let tree: TriTree | undefined;
  const places = new Map<Point, boolean>(), good = (q: Point): boolean => {
    let ok = places.get(q);
    if (ok === undefined) places.set(q, (ok = goodPlace((tree ??= new TriTree(p, x)), face, hidden, keepOff, q, sizes)));
    return ok;
  };
  return withSolids((own) => {
    let made: ReturnType<typeof prepare> | undefined, foot: CrossSection | undefined;
    const bodies = () => (made ??= prepare(engine, { positions: p, indices: x }, own));
    const free: CrossSection[] = [], near = (): CrossSection => {
      if (!foot) {
        const low = bodies().bodies.map((b) => own(b.solid().trimByPlane([0, 0, -1], -(sizes.padMm + sizes.clearMm)))), flat = own(engine.Manifold.union(low)).project();
        foot = flat.offset(Math.min(sizes.clearMm, sizes.sideGapMm) - 0.01, 'Round');
        free.push(flat, foot);
      }
      return foot;
    };
    /** The prop, when its exact shape keeps clear of the part everywhere but at its neck, and holds it there. */
    const exact = (leg: Leg): { prop: Prop; solid: Manifold; body: number } | null => {
      const b = build(engine, leg, near, sizes, own);
      if (!b) return null;
      const gap = 0.6 * Math.min(sizes.gapLayers * sizes.layerMm, sizes.sideGapMm, sizes.clearMm);
      let holds = -1;
      for (const [i, whole] of bodies().bodies.entries()) {
        if (b.body.minGap(whole.solid(), 2 * gap) < gap) return null;
        const inside = own(b.neck.intersect(whole.solid())).volume();
        if (inside > 1e-3) {
          if (holds >= 0) return null;
          holds = i;
        }
      }
      if (holds < 0) return null;
      const solid = own(b.body.add(b.neck)), outside = own(solid.subtract(bodies().bodies[holds]!.solid())), m = solid.getMesh();
      return { solid, body: holds, prop: { at: leg.point.at, normal: leg.point.normal, hidden: leg.point.hidden, widthMm: leg.width, heightMm: leg.top, grams: (outside.volume() * stand.gramsPerCm3) / 1000, mesh: { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) } } };
    };
    const tried = (way: Way, order: number): (Steadied & { order: number }) | null => {
      const brimMm = way.brim ? sizes.brimMm : 0, counts = way.brim ? sizes.brimCountsMm : 0, legs: Leg[] = [], done: { prop: Prop; solid: Manifold; body: number }[] = [];
      let now = judge(g, stand, [], counts);
      while (way.props && now.verdict !== 'stands' && legs.length < sizes.most) {
        if (now.fromMm! < sizes.leastMm) return null; // it goes over before a neck could hold it
        let least = now.fromMm!;
        const held = legs.map((l) => l.held), points = [false, ...(way.skin ? [true] : [])].flatMap((skin) => pointsOf(part, hidden, keepOff, sizes, now.fromMm!, skin));
        const score = (leg: Leg): { leg: Leg; stands: Standing } => {
          const stands = judge(g, stand, [...held, leg.held], counts, least);
          least = Math.max(least, stands.fromMm ?? g.heightMm);
          return { leg, stands };
        };
        type Scored = ReturnType<typeof score>;
        // What makes it stand first: in balance before by the grip alone, and then the lightest; else what lets it grow furthest.
        const better = (a: Scored, b: Scored): number => Number(b.stands.verdict === 'stands') - Number(a.stands.verdict === 'stands') || (a.stands.verdict === 'stands' ? Number(b.stands.balanced) - Number(a.stands.balanced) || Math.ceil(a.leg.grams / GRAMS) - Math.ceil(b.leg.grams / GRAMS) || b.stands.safety - a.stands.safety : b.stands.fromMm! - a.stands.fromMm! || b.stands.safety - a.stands.safety);
        const clash = (leg: Leg): boolean => legs.some((l) => Math.hypot(l.x - leg.x, l.y - leg.y) < (l.width + leg.width) / 2 + sizes.clearMm);
        const middle = sizes.widthsMm[sizes.widthsMm.length >> 1]!, fit = (q: Point, width: number): Scored[] => {
          const leg = legAt(g, open, q, width, stand, sizes);
          return leg && !clash(leg) && good(q) ? [score(leg)] : [];
        };
        const first = points.flatMap((q) => sizes.widthsMm.slice(sizes.widthsMm.length >> 1).concat(sizes.widthsMm.slice(0, sizes.widthsMm.length >> 1).reverse()).map((width) => fit(q, width)).find((f) => f.length) ?? []).sort(better);
        const all = [...first, ...first.slice(0, CLOSER).flatMap(({ leg }) => sizes.widthsMm.filter((width) => width !== leg.width && (width !== middle || leg.width !== middle)).flatMap((width) => fit(leg.point, width)))].sort(better);
        const more = all.filter((a) => a.stands.verdict === 'stands' || a.stands.fromMm! > now.fromMm! + 1e-6 || a.stands.safety > now.safety * 1.05);
        const failed: Leg[] = [];
        let took = false;
        for (const { leg, stands } of more) {
          if (failed.some((f) => f.width === leg.width && Math.hypot(...f.point.at.map((v, k) => v - leg.point.at[k]!)) < OTHER_MM)) continue;
          const built = exact(leg);
          if (!built) {
            if (failed.push(leg) === BUILDS) break;
            continue;
          }
          legs.push(leg);
          done.push(built);
          now = stands;
          took = true;
          break;
        }
        if (!took) return null;
      }
      if (now.verdict !== 'stands') return null;
      if (!done.length) return { stands: now, brimMm, props: [], grams: 0, mesh: part, order };
      const { bodies: list, originalId } = bodies(), whole = concat(list.map((b, i) => {
        const mine = done.filter((d) => d.body === i).map((d) => d.solid);
        return mine.length ? read(own(engine.Manifold.union([b.solid(), ...mine])), originalId) : b.part;
      })), mesh: Local = { ...whole, source: whole.source.map((s) => (s < 0 ? -1 : part.source[s]!)) };
      // Read again from the finished shape, as a check on the estimate that the place was chosen by.
      const again = judge(growthOf(mesh, stand), stand, [], counts);
      if (RANK[again.verdict] > 0) return null;
      return { stands: again, brimMm, props: done.map((d) => d.prop), grams: done.reduce((sum, d) => sum + d.prop.grams, 0), mesh, order };
    };
    try {
      for (let i = 0; i < Math.min(only, ORDER.length); i++) {
        const got = tried(ORDER[i]!, i);
        if (got) return got;
      }
      return null;
    } finally {
      for (const c of free) c.delete();
    }
  });
}

/**
 * A test piece: three bars that stand well by themselves, each with a row of props under a slope of 45 degrees and one beside an upright
 * wall, to find by printing which neck and gap break off clean. Made by the same code as the props of a part. From one end of a bar to the other
 * the necks get wider (`necksMm`, one dot more on top each time); from bar to bar the gap grows (`gapLayers` below the slope, half as much
 * again beside the wall each time; one to three dots at the end of the bar).
 */
export function propTestPiece(engine: Engine, stand: StandSizes, sizes: PropSizes, necksMm: readonly number[], gapLayers: readonly number[]): { mesh: TriMesh; props: { bar: number; neckMm: number; gapMm: number; below: boolean; at: Vec3 }[] } {
  const pitch = 10, deep = 6, high = 12, low = 4, out = 7, long = pitch * necksMm.length + 7, apart = 24, width = 8, props: { bar: number; neckMm: number; gapMm: number; below: boolean; at: Vec3 }[] = [];
  return withSolids((own) => {
    const bars = gapLayers.map((layers, bar): Local => {
      // From the side: a foot with an upright back, and a front that leans out from `low` on. Turned up from a flat outline.
      const outline: [number, number][] = [[0, 0], [deep, 0], [deep, high], [-out, high], [-out, low + out], [0, low]], y = bar * apart;
      const block = own(own(engine.Manifold.extrude([outline], long)).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, y, 0, 1])), dot = (x: number, Y: number): Manifold => own(own(engine.Manifold.cylinder(2, 0.6, 0.6, 24)).translate([x, y + Y, high - 0.6]));
      const dots = [...necksMm.flatMap((_, i) => Array.from({ length: i + 1 }, (_, d) => dot((i + 0.5) * pitch + (d - i / 2) * 1.8, 0))), ...Array.from({ length: bar + 1 }, (_, d) => dot(long - 3.5, (d - bar / 2) * 2.5))];
      const whole = own(block.subtract(own(engine.Manifold.union(dots)))), m = whole.getMesh(), g = growthOf({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }, stand), open = openColumns(g, sizes.leastMm / 2);
      const near = whole.trimByPlane([0, 0, -1], -(sizes.padMm + sizes.clearMm)), flat = near.project(), foot = flat.offset(Math.min(sizes.clearMm, sizes.sideGapMm) - 0.01, 'Round'), side = sizes.sideGapMm * (1 + bar / 2), solids: Manifold[] = [whole];
      necksMm.forEach((neckMm, i) => {
        for (const below of [true, false]) {
          const x = (i + 0.5) * pitch, at: Vec3 = below ? [x, y - 4, low + 4] : [x, y + deep, 8], normal: Vec3 = below ? [0, -Math.SQRT1_2, -Math.SQRT1_2] : [0, 1, 0], mine = { ...sizes, neckMm, rootMm: Math.max(sizes.rootMm, neckMm), gapLayers: layers, sideGapMm: side };
          const leg = legAt(g, open, { at, normal, hidden: true }, width, stand, mine), built = leg && build(engine, leg, () => foot, mine, own);
          if (!built) continue;
          solids.push(built.body, built.neck);
          props.push({ bar, neckMm, gapMm: below ? layers * sizes.layerMm : side, below, at });
        }
      });
      const all = own(engine.Manifold.union(solids)).getMesh(), indices = Uint32Array.from(all.triVerts);
      for (const c of [near, flat, foot]) c.delete();
      return { positions: Float32Array.from(all.vertProperties), indices, source: new Int32Array(indices.length / 3).fill(-1) };
    });
    const { positions, indices } = concat(bars);
    return { mesh: { positions, indices }, props };
  });
}

export type SteadyWhat = 'nothing' | 'turn' | 'brim' | 'prop' | 'none';
export interface SteadyResult {
  /** What to do: nothing, turn it, print it with a brim, with props (and `brimMm`), or nothing that was tried helps. */
  what: SteadyWhat;
  /** How it lies now. */
  now: StandWay;
  /** The way up that goes with it: `now` unless it is turned. */
  down: Vec3;
  way: WayUp;
  /** How it stands then. */
  stands: Standing;
  /** The part as it lies then, with its props and brim: null when it is neither held nor turned. */
  made: Steadied | null;
}

/**
 * All of it for one part as it lies on the plate: whether it stands, else another way up that does, else a brim or props, as it lies or on another
 * side that costs little more. `ways`: how many other sides are tried with props, at most.
 */
export function steady(engine: Engine, part: Local, stand: StandSizes, way: WaySizes, waySizes: StandWaySizes, sizes: PropSizes, keepOff: Uint8Array | null = null, ways = 3): SteadyResult {
  const hidden = Uint8Array.from(part.source, (s) => Number(s < 0)), { now, better, tried } = standingWay(part, hidden, stand, way, waySizes);
  const base = { now, down: now.down, way: now.way, stands: now.stands, made: null };
  if (now.stands.verdict === 'stands') return { ...base, what: 'nothing' };
  if (better?.stands.verdict === 'stands') return { ...base, what: 'turn', down: better.down, way: better.way, stands: better.stands };
  type Found = { down: Vec3; way: WayUp; made: Steadied & { order: number } };
  const here = propsFor(engine, part, stand, sizes, keepOff);
  let best: Found | null = here && { down: now.down, way: now.way, made: here };
  // Another side is worth looking at when the way it lies now takes more than a prop on a hidden face.
  if (!here || here.order > 0) {
    const others = tried.map((w) => ({ down: w.down, way: w.way ?? { ...rateWay(turnedTo(part, w.down), hidden, way), down: w.down } })).filter((w) => fairWay(w.way, now.way, waySizes)).sort((a, b) => a.way.costMm3 - b.way.costMm3).slice(0, ways);
    for (const o of others) {
      const made = propsFor(engine, turnedTo(part, o.down) as Local, stand, sizes, keepOff, best ? best.made.order : undefined);
      if (made && (!best || made.order < best.made.order)) best = { down: o.down, way: o.way, made };
    }
  }
  if (!best) return { ...base, what: 'none' };
  const { order: _, ...made } = best.made;
  return { what: made.props.length ? 'prop' : 'brim', now, down: best.down, way: best.way, stands: made.stands, made };
}

const NEAR: readonly [number, number, string][] = [[1, 0, 'right'], [0, 1, 'back'], [-1, 0, 'left'], [0, -1, 'front']];
/** What was found and what to do, in plain words for one part. An estimate, and nothing in it has been printed. */
export function steadyWords(r: SteadyResult, len: (mm: number) => string = (mm) => `${Math.round(mm)} mm`): string {
  const why = standWords(r.now.stands, len), turned = dot(r.down, r.now.down) < 0.9998, turn = turned ? 'Turned on another side' : 'As it lies', props = r.made?.props ?? [], brim = r.made?.brimMm ?? 0;
  if (r.what === 'nothing') return why;
  if (r.what === 'turn') return `${why} Turned on another side it should stand by itself.`;
  if (r.what === 'none') return `${why} No side, brim or prop that was tried holds it${r.now.way.supportMm3 > 0 ? ': only the support of the slicer does, so leave that on' : ''}.`;
  if (r.what === 'brim') return `${why} ${turn} it should stand with a brim of ${len(brim)}.`;
  const sides = [...new Set(props.map((p) => NEAR.reduce((a, b) => (p.normal[0] * b[0] + p.normal[1] * b[1] > p.normal[0] * a[0] + p.normal[1] * a[1] ? b : a))[2]))].join(' and '), seen = props.filter((p) => !p.hidden).length;
  return `${why} ${turn} it should stand with ${props.length === 1 ? 'a prop' : `${props.length} props`} (${sides}, ${r.made!.grams.toFixed(1)} g)${brim ? ` and a brim of ${len(brim)}` : ''}. ${seen ? 'It leaves a small mark on the outside.' : 'Break it off and cut the stub flush before you join the parts.'}`;
}

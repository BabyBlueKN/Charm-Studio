import type { Manifold } from 'manifold-3d';
import { findBodies, roundingOf } from './bodies';
import { checkMesh } from './check';
import { prepare, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { connect, edges } from './topology';
import { TriTree } from './tree';
import type { Vec3 } from './types';

/**
 * What is no part of a figure. The two sides of a cut lie on one another but for the rounding of their corners, so that taking one from the other leaves
 * thousands of films: a shell is one up to `filmRoundings` steps of rounding thick (under a thousandth of a mm). A thicker one is real skin, however thin.
 * `crumbMm3`: a loose bit up to this size, which the library lost while it took rooms away, is none either. `offMm3`, `offMm2`: how far volume and skin of
 * the result may be from what the cuts say; more, and something was lost or is there twice. A cut face may lean by the hair at its rim, which comes on top.
 * `hairMm`: how far a room goes out through the skin; `onMm`: what lies this near to the skin lies on it.
 */
export interface RejoinSizes { hairMm: number; onMm: number; filmRoundings: number; crumbMm3: number; offMm3: number; offMm2: number }

/**
 * The triangles of the shells that are something. The cutting library goes through its stack when it has to take thousands of films apart itself (a
 * figure of 400,000 triangles).
 */
function real(p: ArrayLike<number>, x: Uint32Array, thinMm: number, crumbMm3: number): number[] | null {
  const { shell, shells } = edges(x), volumes = new Float64Array(shells), areas = new Float64Array(shells);
  if (shells < 2) return null;
  eachTriangle(p, x, (t, volume, area) => { volumes[shell[t]!]! += volume; areas[shell[t]!]! += area; });
  const kept: number[] = [];
  for (let t = 0; t < shell.length; t++) { const s = shell[t]!, v = Math.abs(volumes[s]!); if (2 * v > thinMm * areas[s]! && v > crumbMm3) kept.push(t); }
  return kept.length === shell.length ? null : kept;
}
function eachTriangle(p: ArrayLike<number>, x: Uint32Array, tell: (t: number, volume: number, area: number) => void): void {
  for (let t = 0; t < x.length / 3; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!;
    const ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - az, wx = p[c]! - ax, wy = p[c + 1]! - ay, wz = p[c + 2]! - az, nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    tell(t, (ax * nx + ay * ny + az * nz) / 6, Math.sqrt(nx * nx + ny * ny + nz * nz) / 2);
  }
}
/** How much there is of a part, and how much of its outside is skin of the model. */
function amount(m: Local): { mm3: number; mm2: number; cutMm2: number } {
  let mm3 = 0, mm2 = 0, cutMm2 = 0;
  eachTriangle(m.positions, m.indices, (t, volume, area) => { mm3 += volume; if (m.source[t]! >= 0) mm2 += area; else cutMm2 += area; });
  return { mm3, mm2, cutMm2 };
}
const cornersOf = (x: Uint32Array, kept: readonly number[]): Uint32Array => { const out = new Uint32Array(3 * kept.length); kept.forEach((t, i) => out.set(x.subarray(3 * t, 3 * t + 3), 3 * i)); return out; };

interface Room { p: Float64Array; x: Uint32Array }
/** What was cut away between a part and what is left of it, without the films along the cut. Null when that is nothing. */
function roomOf(cut: Manifold, thinMm: number): Room | null {
  const { vertProperties: p, triVerts: x } = cut.getMesh64(), kept = real(p, x, thinMm, 0);
  if (!x.length || (kept && !kept.length)) return null;
  const indices = kept ? cornersOf(x, kept) : x.slice(), at = new Int32Array(p.length / 3).fill(-1), corners: number[] = [];
  for (let i = 0; i < indices.length; i++) { const v = indices[i]!; if (at[v]! < 0) { at[v] = corners.length / 3; corners.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); } indices[i] = at[v]!; }
  return { p: Float64Array.from(corners), x: indices };
}
/**
 * The rooms worked out last, by the part each was cut in: putting the same part right once more, or another beside the same cuts, needs the same ones.
 * They hold for the very same meshes and sizes only, and a room worked out anew goes through the same numbers, so that the result is the same.
 */
const rooms = new WeakMap<Local, { whole: Local; left: readonly Local[]; sizes: string; room: Room | null }>();

/**
 * Moves what lies on the outside of a model out by a hair, all of it by one and the same field. A room that is taken away then goes out through the skin,
 * where its own skin lay on that of the model but for the rounding, and left flaps without thickness on it.
 */
function outOf(whole: Local, { hairMm, onMm }: RejoinSizes): (m: Local) => Local {
  const { positions: p, indices: x } = whole, normals = new Float64Array(p.length), tree = new TriTree(p, x), at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  for (let t = 0; t < x.length; t += 3) for (let k = 0; k < 3; k++) {
    const v = x[t + k]!, a = at(v), b = at(x[t + ((k + 1) % 3)]!), c = at(x[t + ((k + 2) % 3)]!), u = b.map((q, i) => q - a[i]!) as Vec3, w = c.map((q, i) => q - a[i]!) as Vec3;
    const n: Vec3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], long = Math.hypot(...n);
    // By the angle at the corner, so that how a face is cut into triangles does not count.
    if (long > 0) { const angle = Math.atan2(long, u[0] * w[0] + u[1] * w[1] + u[2] * w[2]); for (let i = 0; i < 3; i++) normals[3 * v + i]! += (angle * n[i]!) / long; }
  }
  for (let v = 0; v < normals.length; v += 3) { const long = Math.hypot(normals[v]!, normals[v + 1]!, normals[v + 2]!) || 1; for (let i = 0; i < 3; i++) normals[v + i]! /= long; }
  return (m) => {
    const out = m.positions.slice();
    for (let v = 0; v < out.length; v += 3) {
      const q: Vec3 = [m.positions[v]!, m.positions[v + 1]!, m.positions[v + 2]!], t = tree.nearestTriangle(...q, onMm);
      if (t < 0) continue;
      const [i, j, k] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], share = sharesOf(q, at(i), at(j), at(k));
      for (let c = 0; c < 3; c++) out[v + c] = q[c]! + hairMm * (share[0] * normals[3 * i + c]! + share[1] * normals[3 * j + c]! + share[2] * normals[3 * k + c]!);
    }
    return { ...m, positions: out };
  };
}
/** How much of each corner of a triangle a point in it is. */
function sharesOf(q: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const s = (u: Vec3, w: Vec3): number => u[0] * w[0] + u[1] * w[1] + u[2] * w[2], less = (u: Vec3, w: Vec3): Vec3 => [u[0] - w[0], u[1] - w[1], u[2] - w[2]];
  const u = less(b, a), w = less(c, a), e = less(q, a), uu = s(u, u), uw = s(u, w), ww = s(w, w), eu = s(e, u), ew = s(e, w), d = uu * ww - uw * uw;
  if (!(d > 0)) return [1, 0, 0];
  const j = Math.min(1, Math.max(0, (ww * eu - uw * ew) / d)), k = Math.min(1 - j, Math.max(0, (uu * ew - uw * eu) / d));
  return [1 - j - k, j, k];
}

interface Gap { before: Local; left: readonly Local[] }
/** Cuts made one after another, each in what the last one left, are one: from the part before the first to what the last one left. */
function inOne(gaps: readonly Gap[]): Gap[] {
  const out: Gap[] = [];
  for (const g of gaps) {
    const i = out.findIndex((o) => o.left.includes(g.before));
    if (i < 0) out.push(g);
    else out[i] = { before: out[i]!.before, left: [...out[i]!.left.filter((m) => m !== g.before), ...g.left] };
  }
  return out;
}

/**
 * A model as it was before some of its cuts, with the room that the other cuts took out of it: what they left is not touched, and those that are put
 * right can be made again from here. `whole`: the part before the first cut that goes. `gaps`: each cut that stays, as the part it was made in and what
 * was left of that beside the piece that came off: all between the two is taken away, the piece as well as the play and the pocket round it.
 */
export function rejoin(engine: Engine, whole: Local, gaps: readonly Gap[], sizes: RejoinSizes): { mesh: Local } | { mesh: null; why: /** The parts that stay hold the rest together. */ 'loose' | 'unsound' } {
  // Nothing was taken out of it by a cut that stays: it is that part.
  if (!gaps.length) return { mesh: { positions: whole.positions.slice(), indices: whole.indices.slice(), source: whole.source.slice() } };
  const thinMm = sizes.filmRoundings * roundingOf(whole.positions), no = { mesh: null, why: 'unsound' } as const;
  const asked = JSON.stringify(sizes);
  let field: ((m: Local) => Local) | null = null;
  const out = (m: Local): Local => (field ??= outOf(whole, sizes))(m);
  return withSolids((own) => {
    const all = prepare(engine, whole, own), solid = (m: Local) => own(engine.Manifold.union(prepare(engine, m, own).bodies.map((b) => b.solid()))), due = amount(whole);
    let faces = 0;
    // It keeps the numbers of the triangles it came with, so that colours and the parts of a plan are found on it again.
    let cut = own(engine.Manifold.union(all.bodies.map((b) => b.solid())));
    for (const { before, left } of inOne(gaps)) {
      const had = rooms.get(before), same = had?.whole === whole && had.sizes === asked && had.left.length === left.length && had.left.every((l, i) => l === left[i]);
      const room = same ? had.room : roomOf(left.length ? own(solid(out(before)).subtract(own(engine.Manifold.union(left.map((l) => solid(out(l))))))) : solid(out(before)), thinMm);
      if (!same) rooms.set(before, { whole, left, sizes: asked, room });
      if (room) cut = own(cut.subtract(own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: room.p, triVerts: room.x })))));
      for (const [m, sign] of [[before, -1], ...left.map((l) => [l, 1] as const)] as const) { const { mm3, mm2, cutMm2 } = amount(m); due.mm3 += sign * mm3; due.mm2 += sign * mm2; faces += cutMm2; }
    }
    const raw = cut.getMesh64(), at = new Int32Array(raw.triVerts.length / 3).fill(-1), kept = real(raw.vertProperties, raw.triVerts, thinMm, sizes.crumbMm3);
    for (let r = 0; r < raw.runOriginalID.length; r++) if (raw.runOriginalID[r] === all.originalId) for (let t = raw.runIndex[r]! / 3; t < raw.runIndex[r + 1]! / 3; t++) at[t] = whole.source[raw.faceID[t]!]!;
    // Only then are corners that rounding brings together made one; what that leaves without thickness goes too.
    const joined = connect({ positions: Float32Array.from(raw.vertProperties), indices: kept ? cornersOf(raw.triVerts, kept) : raw.triVerts, source: kept ? Int32Array.from(kept, (t) => at[t]!) : at });
    const flat = real(joined.positions, joined.indices, thinMm, sizes.crumbMm3), mesh = flat ? connect({ positions: joined.positions, indices: cornersOf(joined.indices, flat), source: Int32Array.from(flat, (t) => joined.source[t]!) }) : joined;
    if (!mesh.indices.length) return no;
    const got = amount(mesh);
    if (Math.abs(got.mm3 - due.mm3) > sizes.offMm3 + sizes.hairMm * faces || Math.abs(got.mm2 - due.mm2) > sizes.offMm2 || !checkMesh(engine, mesh).ready) return no;
    return findBodies(mesh, edges(mesh.indices)).bodies.length > all.bodies.length ? { mesh: null, why: 'loose' } : { mesh };
  });
}

/**
 * Room for the foot of a peg beside a tapered seat (cleanup 12). The strip under a tail ends where the flame was cut off, and the peg that
 * holds the flame stands on that same face (owner, 2026-12-23: "there could easily be a peg from the tail's end"). Where the seat of the
 * strip would take the material the peg stands on, the body keeps it and the back of the strip has one straight step there.
 */
import { closedParts, sealed } from './cleanSplit';
import { checkMesh } from './check';
import { prepare, read, type Local, type Plane } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import { neighboursOf } from './regions';
import { planeOf } from './seam';
import { triangleArea, volume } from './topology';
import { MeshError, type Vec3 } from './types';

/** What the foot of the smallest peg needs: `radiusMm` round its middle and `deepMm` behind the face. `leastMm`: how thick the piece stays over the step. */
export interface FootRoomSizes { radiusMm: number; deepMm: number; leastMm: number; gapMm: number }

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** How far a point lies from the piece of line between two others. */
function off(q: Vec3, a: Vec3, b: Vec3): number {
  const e: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: Vec3 = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], f = Math.max(0, Math.min(1, dot(v, e) / (dot(e, e) || 1)));
  return Math.hypot(v[0] - f * e[0], v[1] - f * e[1], v[2] - f * e[2]);
}
/** Faces this near one plane are one flat face, mm; and places for the peg are looked for this far apart. */
const FLAT_MM = 0.02, STEP_MM = 0.25;
/** The seam is followed this far past the step, mm. The step looks out of the body the way the piece comes off, at least by this (cosine). */
const BESIDE_MM = 0.5, LEVEL = 0.5;
const FURTHER_MM = [0, 0.03, 0.07, 0.12] as const, CRUMB_MM3 = 0.01;

interface FootPlace { at: Vec3; /** Into the body. */ into: Vec3 }
/** On each flat face of an earlier cut that chosen skin ends at, the place for a peg furthest from that skin. `end`: a face where the strip only goes on, which gets no peg. */
function placesOf(mesh: Local, chosen: Uint8Array, radiusMm: number, end: Plane | null): FootPlace[] {
  const { positions: p, indices: x, source } = mesh, near = neighboursOf(x, p.length / 3), seen = new Uint8Array(source.length), out: FootPlace[] = [];
  const at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  const normalOf = (t: number): Vec3 => { const [a, b, c] = [0, 1, 2].map((k) => at(x[3 * t + k]!)) as [Vec3, Vec3, Vec3]; return unit(cross(along(b, a, -1), along(c, a, -1))); };
  for (let s = 0; s < source.length; s++) {
    if (source[s] !== -1 || seen[s] || chosen[s] || !(triangleArea(p, x, s) > 0.05) || ![0, 1, 2].some((k) => near[3 * s + k]! >= 0)) continue;
    const n = normalOf(s), level = dot(n, at(x[3 * s]!)), list = [s];
    seen[s] = 1;
    for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) {
      const o = near[3 * list[i]! + k]!;
      if (o >= 0 && !seen[o] && source[o] === -1 && [0, 1, 2].every((j) => Math.abs(dot(n, at(x[3 * o + j]!)) - level) < FLAT_MM)) { seen[o] = 1; list.push(o); }
    }
    const mine = new Set(list), rim: [Vec3, Vec3, boolean][] = [];
    for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (!mine.has(o)) rim.push([at(x[3 * t + k]!), at(x[3 * t + ((k + 1) % 3)]!), o >= 0 && chosen[o] === 1 && source[o] !== -1]); }
    const shared = rim.filter((r) => r[2]);
    if (!shared.length || (end && Math.abs(dot(n, end.normal)) > 0.99 && Math.abs(dot(end.normal, along(shared[0]![0], end.point, -1))) < 1)) continue;
    const u = unit(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(n, u), us = rim.map((r) => dot(u, r[0])), vs = rim.map((r) => dot(v, r[0]));
    let best: { at: Vec3; far: number } | null = null;
    for (let a = Math.min(...us) + radiusMm; a <= Math.max(...us) - radiusMm; a += STEP_MM) for (let b = Math.min(...vs) + radiusMm; b <= Math.max(...vs) - radiusMm; b += STEP_MM) {
      const q = along(along(along([0, 0, 0], n, level), u, a), v, b);
      if (rim.some((r) => off(q, r[0], r[1]) < radiusMm)) continue;
      const far = Math.min(...shared.map((r) => off(q, r[0], r[1])));
      if (!best || far > best.far) best = { at: q, far };
    }
    if (best) out.push({ at: best.at, into: [-n[0], -n[1], -n[2]] });
  }
  return out;
}

/**
 * The two parts of a tapered seat, with the material for the foot of a peg left on the body at each flat face the piece ends at, where the
 * seat took it. `way`: out of the body for the piece. As they were where there is room already, or none for both.
 */
export function keepFeet<P extends { mesh: Local; volumeMm3: number }>(engine: Engine, whole: Local, chosen: Uint8Array, parts: readonly [P, P], way: Vec3, sizes: FootRoomSizes, end: Plane | null = null): [P, P] {
  const { radiusMm: r, deepMm, leastMm, gapMm } = sizes, w = unit(way);
  let [piece, rest] = parts, neighbours: Int32Array | null = null;
  // Where the step happens to lie decides about faults of a thousandth of a millimetre: then it is laid a little further in.
  for (const { at, into } of placesOf(whole, chosen, r, end)) for (const further of FURTHER_MM) {
    try {
      const made = withSolids((own): [Local, Local] | null => {
        const side = unit(cross(into, Math.abs(into[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), third = cross(into, side);
        const placed = (m: ReturnType<Engine['Manifold']['cylinder']>, from: number) => own(own(m).transform([...side, 0, ...third, 0, ...into, 0, ...along(at, into, from), 1]));
        const solids = [whole, piece.mesh, rest.mesh].map((m) => { const { originalId, bodies } = prepare(engine, m, own); return { originalId, solid: own(engine.Manifold.union(bodies.map((b) => b.solid()))) }; });
        const [all, one, other] = solids as [typeof solids[0], typeof solids[0], typeof solids[0]], foot = placed(engine.Manifold.cylinder(deepMm - FLAT_MM, r, r, 48), FLAT_MM), full = foot.volume() * (1 - 1e-4);
        if (own(foot.intersect(other.solid)).volume() >= full || own(foot.intersect(all.solid)).volume() < full) return null;
        // The step lies flat between the two sides of the seam, just further in than all of the skin of the piece: none of that is cut.
        const near = neighbours ??= neighboursOf(whole.indices, whole.positions.length / 3), skin: Vec3[] = [], seam: Vec3[] = [];
        for (let t = 0; t < chosen.length; t++) {
          if (!chosen[t] || whole.source[t] === -1) continue;
          const q = [0, 1, 2].map((k) => { const v = 3 * whole.indices[3 * t + k]!; return [whole.positions[v]!, whole.positions[v + 1]!, whole.positions[v + 2]!] as Vec3; }), inSlab = q.map((p) => { const d = dot(into, along(p, at, -1)); return d > -1 && d < deepMm + BESIDE_MM; });
          for (let k = 0; k < 3; k++) {
            if (inSlab[k]) skin.push(q[k]!);
            const o = near[3 * t + k]!;
            if (inSlab[k] && inSlab[(k + 1) % 3] && o >= 0 && !chosen[o] && whole.source[o] !== -1) seam.push(q[k]!, q[(k + 1) % 3]!);
          }
        }
        if (seam.length < 6) return null;
        const flat = planeOf(seam).plane.normal, g = unit(dot(flat, w) < 0 ? along([0, 0, 0], flat, -1) : flat), heights = skin.map((q) => dot(g, q)), low = heights.reduce((a, b) => Math.min(a, b), Infinity) - gapMm - FLAT_MM - further;
        if (dot(g, w) < LEVEL || heights.reduce((a, b) => Math.max(a, b), -Infinity) - low < leastMm + gapMm) return null;
        // The foot has to stand clear of it.
        for (const h of [0, deepMm]) for (let i = 0; i < 48; i++) if (dot(g, along(along(along(at, into, h), side, r * Math.cos((i * Math.PI) / 24)), third, r * Math.sin((i * Math.PI) / 24))) > low) return null;
        // All that lies within that depth behind the face and further in than the step, and what is straight in from it: so the piece still comes out.
        const block = (more: number) => {
          const slab = placed(engine.Manifold.cube([60, 60, deepMm + more + 1], true), (deepMm + more - 1) / 2), cut = own(slab.trimByPlane([-g[0], -g[1], -g[2]], -(low + more)));
          return own(engine.Manifold.hull([cut, own(cut.translate(along([0, 0, 0], w, -30)))]));
        };
        const stays = own(block(0).intersect(all.solid)), less = own(one.solid.subtract(block(gapMm))), more = own(other.solid.add(stays));
        // Without the crumbs that rounding leaves where two faces lie on each other. A part with a hollow stays as it is: that is a piece of its own here.
        const solidly = (m: typeof less) => { const list = m.decompose().map(own), stay = list.filter((q) => q.volume() > CRUMB_MM3); return stay.length === list.length || list.some((q) => q.volume() < 0) ? m : own(engine.Manifold.union(stay)); };
        // Points a few thousandths of a millimetre apart can fall on one place once saved: in a further try they are joined first.
        const tidy = (m: typeof less) => (further ? own(m.simplify(further / 20)) : m);
        const named = (m: Local, from: Local): Local => ({ ...m, source: m.source.map((s) => (s < 0 ? -1 : from.source[s]!)) });
        return [named(read(tidy(solidly(less)), one.originalId), piece.mesh), named(read(tidy(solidly(more)), other.originalId), rest.mesh)];
      });
      const closed = made && closedParts(whole, made.map((mesh) => ({ mesh })));
      if (!made) break;
      // Sound, and closed as it is saved wherever it was so before.
      const was = [piece, rest];
      if (!closed || !closed.every(({ mesh }, i) => checkMesh(engine, mesh).ready && (sealed(mesh) || !sealed(was[i]!.mesh)))) continue;
      [piece, rest] = [{ ...piece, mesh: closed[0]!.mesh, volumeMm3: volume(closed[0]!.mesh) }, { ...rest, mesh: closed[1]!.mesh, volumeMm3: volume(closed[1]!.mesh) }];
      break;
    } catch (e) {
      if (!(e instanceof MeshError) || isFatal(e)) throw e;
    }
  }
  return [piece, rest];
}

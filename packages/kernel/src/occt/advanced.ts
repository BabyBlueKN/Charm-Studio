/**
 * Exact geometry for Phase 8 modelling: sketch solids (extrude with draft, revolve), lofts,
 * sweeps, and the per-object feature history (fillet, chamfer, shell, patterns).
 *
 * Sketch segments become exact OCCT edges (lines, circular arcs, circles), so a drawn 10 mm
 * radius is a true cylinder after extrusion, never a polygon.
 */
import {
  assembleWire,
  basicFaceExtrusion,
  genericSweep,
  loft,
  makeCircle,
  makeFace,
  makeLine,
  makeOffset,
  measureVolume,
  makeThreePointArc,
  revolution,
  Vector,
  type Edge,
  type EdgeFinder,
  type Face,
  type Shape3D,
  type Wire,
} from 'replicad';
import type { Feature, LoftNode, SketchNode, SweepNode, EdgeSelector } from '@charm-studio/document';
import { reverseLoop, sketchProfile, type Loop, type Segment, type SketchData, type SketchRegion, type Vec2 } from '@charm-studio/sketch';

type V3 = [number, number, number];
type Map3 = (p: Vec2) => V3;

const freeAll = (xs: Array<{ delete(): void }>) => {
  for (const x of xs) {
    try {
      x.delete();
    } catch {
      /* already freed */
    }
  }
};

function arcMid(s: Extract<Segment, { kind: 'arc' }>): Vec2 {
  const c = s.centre;
  const r = Math.hypot(s.from[0] - c[0], s.from[1] - c[1]);
  const a0 = Math.atan2(s.from[1] - c[1], s.from[0] - c[0]);
  const a1 = Math.atan2(s.to[1] - c[1], s.to[0] - c[0]);
  let sw = s.ccw ? a1 - a0 : a0 - a1;
  while (sw <= 1e-12) sw += 2 * Math.PI;
  const am = a0 + (s.ccw ? sw : -sw) / 2;
  return [c[0] + r * Math.cos(am), c[1] + r * Math.sin(am)];
}

/** Exact wire of a loop (closed or open) in 3D through `map`. */
export function loopWire(l: Loop, map: Map3, normal: V3): Wire {
  const edges: Edge[] = [];
  try {
    for (const s of l.segments) {
      if (s.kind === 'line') edges.push(makeLine(map(s.from), map(s.to)));
      else if (s.kind === 'arc') edges.push(makeThreePointArc(map(s.from), map(arcMid(s)), map(s.to)));
      else {
        const e = makeCircle(s.r, map(s.centre), s.ccw === false ? [-normal[0], -normal[1], -normal[2]] : normal);
        edges.push(e);
      }
    }
    return assembleWire(edges);
  } finally {
    freeAll(edges);
  }
}

/** Exact planar face of a region. */
function regionFace(r: SketchRegion, map: Map3, normal: V3): Face {
  const outer = loopWire(r.outer, map, normal);
  const holes = r.holes.map((h) => loopWire(h, map, normal));
  try {
    return makeFace(outer, holes);
  } finally {
    freeAll([outer, ...holes]);
  }
}

/** Closed regions of a sketch, or a readable error. */
function regionsOf(sk: SketchData, what: string): SketchRegion[] {
  const p = sketchProfile(sk);
  if (!p.regions.length) {
    throw new Error(`${what} has no closed shape to make solid.${p.issues.length ? ' ' + p.issues[0] : ' Close the outline (its ends must meet).'}`);
  }
  return p.regions;
}

function fuseAll(parts: Shape3D[]): Shape3D {
  if (parts.length === 1) return parts[0]!;
  let acc = parts[0]!;
  try {
    for (let i = 1; i < parts.length; i++) {
      const next = acc.fuse(parts[i]!) as Shape3D;
      acc.delete();
      parts[i]!.delete();
      acc = next;
    }
    return acc;
  } catch (e) {
    freeAll([acc, ...parts.slice(1)]);
    throw e;
  }
}


/** Sketch → solid: extrude (optionally drafted, optionally symmetric) or revolve about local Z. */
export function buildSketchSolid(n: SketchNode): Shape3D {
  const regions = regionsOf(n.sketch, 'The sketch');
  const op = n.operation;
  if (op.kind === 'revolve') {
    // Drawn as radius (x) against height (y), in the XZ plane.
    const minX = Math.min(...regions.flatMap((r) => r.outer.polygon.map((q) => q[0])));
    if (minX < -1e-6) throw new Error('A revolved sketch must stay on one side of the axis (x ≥ 0).');
    const xz: Map3 = (p) => [p[0], 0, p[1]];
    const solids: Shape3D[] = [];
    try {
      for (const r of regions) {
        const f = regionFace(r, xz, [0, -1, 0]);
        try {
          solids.push(revolution(f, [0, 0, 0], [0, 0, 1], op.angleDeg));
        } finally {
          f.delete();
        }
      }
    } catch (e) {
      freeAll(solids);
      throw e;
    }
    return fuseAll(solids);
  }
  const z0 = op.symmetric ? -op.depthMm / 2 : 0;
  const solids: Shape3D[] = [];
  try {
    for (const r of regions) {
      const f = regionFace(r, (p) => [p[0], p[1], z0], [0, 0, 1]);
      try {
        solids.push(basicFaceExtrusion(f, new Vector([0, 0, op.depthMm])) as unknown as Shape3D);
      } finally {
        f.delete();
      }
    }
  } catch (e) {
    freeAll(solids);
    throw e;
  }
  let shape = fuseAll(solids);
  if (Math.abs(op.draftDeg) > 1e-9) {
    // Side faces tilt about the sketch plane (the neutral plane), narrowing above it.
    try {
      const drafted = shape.draft(op.draftDeg, (f) => f.not((g) => g.parallelTo('XY')), 'XY') as Shape3D;
      shape.delete();
      shape = drafted;
    } catch {
      // OCCT's face draft does not handle every surface (e.g. full cylinders): build the same
      // solid as ruled lofts between offset outlines instead (exact planes and cones).
      shape.delete();
      shape = draftedByLoft(regions, z0, op.depthMm, op.draftDeg);
    }
  }
  return shape;
}

/** Width of a wire's bounds in X. */
function widthX(w: Wire): number {
  const bb = w.boundingBox;
  const [min, max] = bb.bounds;
  bb.delete();
  return max[0] - min[0];
}

/** A CCW loop's outline at height z, grown outward by `grow` mm (negative shrinks). */
function offsetLoopWire(l: Loop, z: number, grow: number): Wire {
  const ccw = l.area >= 0 ? l : reverseLoop(l);
  const w = loopWire(ccw, (p) => [p[0], p[1], z], [0, 0, 1]);
  if (Math.abs(grow) < 1e-12) return w;
  const ref = widthX(w);
  const probe = w.clone().offset2D(grow, 'intersection');
  if ((widthX(probe) > ref) === grow > 0) {
    w.delete();
    return probe;
  }
  probe.delete();
  return w.offset2D(-grow, 'intersection');
}

function draftedByLoft(regions: SketchRegion[], z0: number, depth: number, draftDeg: number): Shape3D {
  const tan = Math.tan((draftDeg * Math.PI) / 180);
  const z1 = z0 + depth;
  /** Ruled solid between the outline at z0 and z1, offset by −z·tan (material side outward). */
  const loftLoop = (l: Loop, sign: 1 | -1): Shape3D => {
    const a = offsetLoopWire(l, z0, -sign * z0 * tan);
    const b = offsetLoopWire(l, z1, -sign * z1 * tan);
    try {
      return loft([a, b], { ruled: true });
    } finally {
      freeAll([a, b]);
    }
  };
  const solids: Shape3D[] = [];
  try {
    for (const r of regions) {
      let s = loftLoop(r.outer, 1);
      for (const h of r.holes) {
        // A hole's wall slopes the other way: it grows where the outline shrinks.
        const hs = loftLoop(h, -1);
        const next = s.cut(hs) as Shape3D;
        freeAll([s, hs]);
        s = next;
      }
      solids.push(s);
    }
  } catch (e) {
    freeAll(solids);
    throw new Error(`The draft angle could not be applied to this sketch (${e instanceof Error ? e.message : String(e)}). Try a smaller angle.`, { cause: e });
  }
  return fuseAll(solids);
}

/** One closed loop per section; smooth or ruled sides. */
export function buildLoft(n: LoftNode): Shape3D {
  const wires: Wire[] = [];
  try {
    n.sections.forEach((s, i) => {
      const regions = regionsOf(s.sketch, `Section ${i + 1}`);
      if (regions.length !== 1 || regions[0]!.holes.length) throw new Error(`Section ${i + 1} must be a single closed shape without holes.`);
      wires.push(loopWire(regions[0]!.outer, (p) => [p[0], p[1], s.zMm], [0, 0, 1]));
    });
    return loft(wires, { ruled: n.ruled });
  } finally {
    freeAll(wires);
  }
}

/** Sweep a closed profile along a path drawn in the XZ plane. */
export function buildSweep(n: SweepNode): Shape3D {
  const regions = regionsOf(n.profile, 'The profile');
  if (regions.length !== 1) throw new Error('The profile must be a single closed shape.');
  const pp = sketchProfile(n.path);
  const pathLoop = pp.chains.length === 1 && pp.regions.length === 0 ? pp.chains[0]! : pp.regions.length === 1 && !pp.chains.length && !pp.regions[0]!.holes.length ? pp.regions[0]!.outer : null;
  if (!pathLoop) throw new Error('The path must be one connected line (open or closed).');
  const xz: Map3 = (p) => [p[0], 0, p[1]];
  const first = pathLoop.segments[0]!;
  if (first.kind === 'circle') throw new Error('A full circle cannot be a sweep path; use arcs.');
  // Start point and tangent of the path.
  const start = first.from;
  let t: Vec2;
  if (first.kind === 'line') t = [first.to[0] - first.from[0], first.to[1] - first.from[1]];
  else {
    const r: Vec2 = [first.from[0] - first.centre[0], first.from[1] - first.centre[1]];
    t = first.ccw ? [-r[1], r[0]] : [r[1], -r[0]];
  }
  const tl = Math.hypot(t[0], t[1]);
  const T: V3 = [t[0] / tl, 0, t[1] / tl];
  // Profile frame square to the path: u × v = T with v = +Y.
  const U: V3 = [T[2], 0, -T[0]];
  const S: V3 = [start[0], 0, start[1]];
  const place: Map3 = (q) => [S[0] + q[0] * U[0], q[1], S[2] + q[0] * U[2]];
  const profile = loopWire(regions[0]!.outer, place, T);
  const spine = loopWire(pathLoop, xz, [0, -1, 0]);
  try {
    const shape = genericSweep(profile, spine, { frenet: true, transitionMode: 'round' });
    if (regions[0]!.holes.length) {
      // Hollow profiles: sweep each hole and cut it.
      let acc = shape;
      for (const h of regions[0]!.holes) {
        const hw = loopWire(h, place, T);
        try {
          const hs = genericSweep(hw, spine, { frenet: true, transitionMode: 'round' });
          const next = acc.cut(hs) as Shape3D;
          freeAll([acc, hs]);
          acc = next;
        } finally {
          hw.delete();
        }
      }
      return acc;
    }
    return shape;
  } finally {
    freeAll([profile, spine]);
  }
}

/* ------------------------------------------------------------------ features */

function boundsZ(shape: Shape3D): { min: V3; max: V3 } {
  const bb = shape.boundingBox;
  const [min, max] = bb.bounds as [V3, V3];
  bb.delete();
  return { min, max };
}

function edgeFilter(shape: Shape3D, sel: EdgeSelector) {
  if (sel === 'all') return undefined;
  if (sel === 'vertical') return (f: EdgeFinder) => f.inDirection('Z');
  // Edges lying entirely in the top (or bottom) plane of the object's own bounds.
  const { min, max } = boundsZ(shape);
  const top = (f: EdgeFinder) => f.inPlane('XY', max[2]);
  const bottom = (f: EdgeFinder) => f.inPlane('XY', min[2]);
  if (sel === 'top') return top;
  if (sel === 'bottom') return bottom;
  return (f: EdgeFinder) => f.either([top, bottom]);
}

/** Hollow without an opening: cut the solid offset inward by `t` (constant walls, closed void). */
function hollow(shape: Shape3D, t: number): Shape3D {
  const inner = makeOffset(shape as unknown as Face, -t);
  try {
    const v = measureVolume(inner);
    if (!(v > 1e-9)) throw new Error('no inner volume');
    return shape.cut(inner) as Shape3D;
  } finally {
    inner.delete();
  }
}

function applyOne(shape: Shape3D, f: Feature): Shape3D {
  switch (f.kind) {
    case 'fillet':
    case 'chamfer': {
      const filter = edgeFilter(shape, f.edges);
      const r = f.kind === 'fillet' ? f.radiusMm : f.distanceMm;
      try {
        const out = (f.kind === 'fillet' ? shape.fillet(r, filter) : shape.chamfer(r, filter)) as Shape3D;
        return out;
      } catch {
        throw new Error(`${f.kind === 'fillet' ? 'Fillet' : 'Chamfer'} of ${r} mm does not fit these edges. Use a smaller size or fewer edges.`);
      }
    }
    case 'shell': {
      try {
        if (f.open === 'none') return hollow(shape, f.thicknessMm);
        const { min, max } = boundsZ(shape);
        const z = f.open === 'top' ? max[2] : min[2];
        const out = shape.shell(f.thicknessMm, (ff) => ff.inPlane('XY', z)) as Shape3D;
        return out;
      } catch (e) {
        throw new Error(`A ${f.thicknessMm} mm shell does not fit this shape. Use thinner walls, or check that the ${f.open === 'none' ? 'object' : f.open + ' face'} is flat.`, { cause: e });
      }
    }
    case 'linearPattern': {
      const d: V3 = f.axis === 'x' ? [f.spacingMm, 0, 0] : f.axis === 'y' ? [0, f.spacingMm, 0] : [0, 0, f.spacingMm];
      const parts: Shape3D[] = [shape.clone() as Shape3D];
      for (let i = 1; i < f.count; i++) parts.push((shape.clone() as Shape3D).translate([d[0] * i, d[1] * i, d[2] * i]) as Shape3D);
      return fuseAll(parts);
    }
    case 'circularPattern': {
      const step = f.angleDeg >= 360 - 1e-9 ? 360 / f.count : f.angleDeg / (f.count - 1);
      const parts: Shape3D[] = [shape.clone() as Shape3D];
      for (let i = 1; i < f.count; i++) parts.push((shape.clone() as Shape3D).rotate(step * i, [f.centreX, f.centreY, 0], [0, 0, 1]) as Shape3D);
      return fuseAll(parts);
    }
  }
}

/** Apply the active features in order. Consumes `shape`; returns the new owned shape. */
export function applyFeatures(shape: Shape3D, features: readonly Feature[] | undefined): Shape3D {
  let s = shape;
  for (const [i, f] of (features ?? []).entries()) {
    if (f.suppressed) continue;
    try {
      const next = applyOne(s, f);
      if (next !== s) s.delete();
      s = next;
    } catch (e) {
      s.delete();
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`Feature ${i + 1}: ${msg}`, { cause: e });
    }
  }
  return s;
}

export const hasActiveFeatures = (features: readonly Feature[] | undefined): boolean => !!features?.some((f) => !f.suppressed);

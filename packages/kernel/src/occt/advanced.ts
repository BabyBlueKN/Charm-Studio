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
  cast,
  genericSweep,
  getOC,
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
import { modelingDefaults } from '@charm-studio/defaults';
import { FILLET_OVERHANG, type Feature, type LoftNode, type SketchNode, type SweepNode, type EdgeSelector } from '@charm-studio/document';
import { tightBox } from './bounds';
import { cutHardware } from './hardware';
import { isWasmFault } from './fault';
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
  const { min, max } = tightBox(shape.wrapped);
  return { min: [...min], max: [...max] };
}

function edgeFilter(shape: Shape3D, sel: Exclude<EdgeSelector, 'overhang'>) {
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

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const safeFree = (x: { delete(): void } | null | undefined) => {
  try {
    x?.delete();
  } catch {
    /* already freed */
  }
};

/** Both ends of an edge and three points between, on its exact curve; null for an edge without one. */
function edgeSamples(e: Edge): V3[] | null {
  const oc = getOC();
  const c = (() => {
    try {
      return new oc.BRepAdaptor_Curve(e.wrapped as never);
    } catch (err) {
      if (isWasmFault(err)) throw err;
      return null;
    }
  })();
  if (!c) return null;
  try {
    const a = c.FirstParameter(), b = c.LastParameter();
    return [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const q = c.Value(a + (b - a) * t);
      const v: V3 = [q.X(), q.Y(), q.Z()];
      q.delete();
      return v;
    });
  } finally {
    c.delete();
  }
}

function normalOf(face: Face, at: V3): V3 {
  const v = face.normalAt(at);
  try {
    const [x, y, z] = v.toTuple() as V3;
    const l = Math.hypot(x, y, z);
    return l > 0 ? [x / l, y / l, z / l] : [0, 0, 0];
  } finally {
    v.delete();
  }
}

/**
 * The lowest height of any sample point along `up`. A plain loop: spreading every point into
 * Math.min overflows the call stack on a part with many edges (long engraved text).
 */
export function lowestAlong(samples: ReadonlyArray<ReadonlyArray<V3>>, up: V3): number {
  let low = Infinity;
  for (const pts of samples) for (const q of pts) {
    const h = dot(q, up);
    if (h < low) low = h;
  }
  return low;
}

/**
 * The overhang edges of a solid lying with `up` (world +Z in the solid's own frame) pointing away
 * from the plate: every sharp edge between two faces where at least one of them points down more
 * steeply than `modelingDefaults.overhang.maxDeg` from vertical all along the edge, and that is not
 * on the plate. The plate is the lowest point of the part's edges: a part resting on a curved point
 * keeps its lowest edges as they are.
 *
 * `concave` marks an inside corner (the chamfer adds a gusset there). Where an inside corner and an
 * outside edge of this set meet at a corner, the outside edge is left out: OCCT cannot chamfer both
 * cleanly there (an invalid solid, found on a T of two boxes), and the gusset matters more, since it
 * holds the part up. The caller owns (and deletes) the edges.
 */
export function overhangEdges(shape: Shape3D, up: V3 = [0, 0, 1]): Array<{ edge: Edge; concave: boolean }> {
  const o = modelingDefaults.overhang;
  const oc = getOC();
  const steep = Math.sin((o.maxDeg * Math.PI) / 180) + 1e-9;
  const smooth = Math.cos((o.smoothEdgeDeg * Math.PI) / 180);
  const round = (v: V3) => v.map((c) => c.toFixed(5)).join(',');
  /** Per edge: its first face's oriented tangent at the middle, and every face's normals along it. */
  const byEdge = new Map<string, { edge: Edge; at: V3[]; ends: string[]; along: V3; faces: V3[][] }>();
  for (const face of shape.faces) {
    try {
      const planar = face.geomType === 'PLANE';
      let flat: V3 | null = null;
      for (const edge of face.edges) {
        let kept = false;
        try {
          const at = edgeSamples(edge);
          if (!at) continue;
          const ends = [round(at[0]!), round(at[4]!)].sort();
          const key = `${ends[0]}|${ends[1]}|${round(at[2]!)}`;
          const normals = planar ? at.map(() => (flat ??= normalOf(face, at[2]!))) : at.map((q) => normalOf(face, q));
          let entry = byEdge.get(key);
          if (!entry) {
            // The face lies to the left of its edge, seen from outside, in the edge's direction in that face.
            const chord: V3 = [at[3]![0] - at[1]![0], at[3]![1] - at[1]![1], at[3]![2] - at[1]![2]];
            const sign = edge.wrapped.Orientation() === oc.TopAbs_Orientation.TopAbs_REVERSED ? -1 : 1;
            entry = { edge, at, ends, along: [chord[0] * sign, chord[1] * sign, chord[2] * sign], faces: [] };
            byEdge.set(key, entry);
            kept = true;
          }
          entry.faces.push(normals);
        } finally {
          if (!kept) safeFree(edge);
        }
      }
    } finally {
      safeFree(face);
    }
  }
  const entries = [...byEdge.values()];
  const plate = lowestAlong(entries.map((e) => e.at), up);
  const found: Array<{ edge: Edge; concave: boolean; ends: string[] }> = [];
  for (const e of entries) {
    const [a, b] = e.faces;
    // Two faces meet at a real edge: a seam inside one face, or a loose edge, is never chamfered.
    const pick = e.faces.length === 2 && a && b &&
      (a.every((n) => dot(n, up) < -steep) || b.every((n) => dot(n, up) < -steep)) &&
      !e.at.every((q) => dot(q, up) <= plate + o.plateToleranceMm) &&
      dot(a[2]!, b[2]!) < smooth;
    if (!pick) {
      safeFree(e.edge);
      continue;
    }
    // Into the first face from the edge is n × t; an inside corner when that runs out along the second face's normal.
    const na = a[2]!, t = e.along;
    const into: V3 = [na[1] * t[2] - na[2] * t[1], na[2] * t[0] - na[0] * t[2], na[0] * t[1] - na[1] * t[0]];
    found.push({ edge: e.edge, concave: dot(into, b[2]!) > 0, ends: e.ends });
  }
  const inside = new Set(found.filter((f) => f.concave).flatMap((f) => f.ends));
  const out: Array<{ edge: Edge; concave: boolean }> = [];
  for (const f of found) {
    if (!f.concave && f.ends.some((k) => inside.has(k))) safeFree(f.edge);
    else out.push({ edge: f.edge, concave: f.concave });
  }
  return out;
}

/** OCCT's own check of a solid. */
function isValidSolid(s: Shape3D): boolean {
  const c = new (getOC().BRepCheck_Analyzer)(s.wrapped as never, true, false, false);
  try {
    return c.IsValid();
  } finally {
    c.delete();
  }
}

/**
 * Chamfer exactly these edges with OCCT (material is added in an inside corner, cut from an outside
 * edge). A result OCCT itself finds invalid is refused, never passed on.
 */
function chamferEdges(shape: Shape3D, d: number, edges: readonly Edge[]): Shape3D {
  const oc = getOC();
  const mk = new oc.BRepFilletAPI_MakeChamfer(shape.wrapped as never);
  try {
    for (const e of edges) mk.Add(d, e.wrapped as never);
    const made = mk.Shape();
    const out = (() => {
      try {
        return cast(made) as Shape3D;
      } finally {
        safeFree(made as { delete(): void });
      }
    })();
    if (!isValidSolid(out)) {
      safeFree(out);
      throw new Error('The chamfered solid is not valid.');
    }
    return out;
  } finally {
    mk.delete();
  }
}

/** The overhang chamfer: nothing to do (nothing sticks out) leaves the solid as it is. */
function overhangChamfer(shape: Shape3D, d: number, up: V3): Shape3D {
  const edges = overhangEdges(shape, up).map((f) => f.edge);
  try {
    if (!edges.length) return shape;
    try {
      return chamferEdges(shape, d, edges);
    } catch (e) {
      if (isWasmFault(e)) throw e;
      throw new Error(`Chamfer of ${d} mm does not fit the edges under the parts that stick out. Use a smaller size.`, { cause: e });
    }
  } finally {
    for (const e of edges) safeFree(e);
  }
}

function applyOne(shape: Shape3D, f: Feature, up: V3, mirrored: boolean): Shape3D {
  switch (f.kind) {
    case 'fillet':
    case 'chamfer': {
      if (f.edges === 'overhang') {
        if (f.kind === 'fillet') throw new Error(FILLET_OVERHANG);
        return overhangChamfer(shape, f.distanceMm, up);
      }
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
    case 'hardware':
      return cutHardware(shape, f, mirrored);
  }
}

/**
 * Apply the active features in order. Consumes `shape`; returns the new owned shape. `up` is world +Z
 * in the object's own frame (`localUp`), which the overhang chamfer needs: as the part lies on the plate.
 */
export function applyFeatures(shape: Shape3D, features: readonly Feature[] | undefined, up: V3 = [0, 0, 1], mirrored = false): Shape3D {
  let s = shape;
  for (const [i, f] of (features ?? []).entries()) {
    if (f.suppressed) continue;
    try {
      const next = applyOne(s, f, up, mirrored);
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

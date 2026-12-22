import {
  assembleWire,
  draw,
  drawCircle,
  drawEllipse,
  drawRectangle,
  drawRoundedRectangle,
  basicFaceExtrusion,
  makeCompound,
  makeEllipsoid,
  makeFace,
  makeLine,
  makePolygon,
  makeSphere,
  makeThreePointArc,
  Vector,
  type Shape3D,
  type Sketch,
} from 'replicad';
import { primitiveDefs, teardropSection, validatePrimitiveParams, validateProfile, type PrimitiveKind, type PrimitiveParams, type ProfileRegion } from '@charm-studio/document';

const p = (params: PrimitiveParams, k: string): number => params[k]!;

/**
 * Build an exact B-rep solid for a primitive in its local frame:
 * XY centred on the origin (polygons: circumcentre), Z from 0 to height.
 */
export function buildPrimitive(kind: PrimitiveKind, params: PrimitiveParams): Shape3D {
  const err = validatePrimitiveParams(kind, params);
  if (err) throw new Error(err);
  switch (kind) {
    case 'box':
      return drawRectangle(p(params, 'width'), p(params, 'depth')).sketchOnPlane('XY').extrude(p(params, 'height')) as Shape3D;
    case 'roundedBox': {
      const r = p(params, 'radius');
      const d = r > 1e-6
        ? drawRoundedRectangle(p(params, 'width'), p(params, 'depth'), r)
        : drawRectangle(p(params, 'width'), p(params, 'depth'));
      return d.sketchOnPlane('XY').extrude(p(params, 'height')) as Shape3D;
    }
    case 'cylinder': {
      const a = p(params, 'width') / 2;
      const b = p(params, 'depth') / 2;
      const d = Math.abs(a - b) < 1e-9 ? drawCircle(a) : a >= b ? drawEllipse(a, b) : drawEllipse(b, a).rotate(90, [0, 0]);
      return d.sketchOnPlane('XY').extrude(p(params, 'height')) as Shape3D;
    }
    case 'tube': {
      const ro = p(params, 'diameter') / 2;
      const ri = ro - p(params, 'wall');
      return drawCircle(ro).cut(drawCircle(ri)).sketchOnPlane('XY').extrude(p(params, 'height')) as Shape3D;
    }
    case 'sphere': {
      const a = p(params, 'width') / 2;
      const b = p(params, 'depth') / 2;
      const c = p(params, 'height') / 2;
      const s = Math.abs(a - b) < 1e-9 && Math.abs(b - c) < 1e-9 ? makeSphere(a) : makeEllipsoid(a, b, c);
      return s.translate([0, 0, c]) as Shape3D;
    }
    case 'cone': {
      const r1 = p(params, 'bottomDiameter') / 2;
      const r2 = p(params, 'topDiameter') / 2;
      const h = p(params, 'height');
      // Half profile in the XZ plane, revolved about Z: exact conical surface.
      let pen = draw([0, 0]);
      if (r1 > 0) pen = pen.lineTo([r1, 0]);
      pen = pen.lineTo([r2, h]);
      if (r2 > 0) pen = pen.lineTo([0, h]);
      return pen.close().sketchOnPlane('XZ').revolve([0, 0, 1]) as Shape3D;
    }
    case 'pyramid': {
      const h = p(params, 'height');
      const base = drawRectangle(p(params, 'width'), p(params, 'depth')).sketchOnPlane('XY') as Sketch;
      return base.loftWith([], { endPoint: [0, 0, h], ruled: true }) as Shape3D;
    }
    case 'torus': {
      const R = p(params, 'majorRadius');
      const r = p(params, 'minorRadius');
      return drawCircle(r).translate(R, r).sketchOnPlane('XZ').revolve([0, 0, 1]) as Shape3D;
    }
    case 'wedge': {
      const w = p(params, 'width');
      const d = p(params, 'depth');
      const h = p(params, 'height');
      // Triangle in XZ with the vertical face at -X; extrude along Y and centre on Y.
      const solid = draw([-w / 2, 0]).lineTo([w / 2, 0]).lineTo([-w / 2, h]).close()
        .sketchOnPlane('XZ', [0, -d / 2, 0])
        .extrude(-d) as Shape3D;
      return centreY(solid, d);
    }
    case 'polygon': {
      const n = p(params, 'sides');
      const r = p(params, 'diameter') / 2;
      let pen = draw([r, 0]);
      for (let i = 1; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        pen = pen.lineTo([r * Math.cos(a), r * Math.sin(a)]);
      }
      return pen.close().sketchOnPlane('XY').extrude(p(params, 'height')) as Shape3D;
    }
    case 'teardrop':
      return buildTeardrop(params);
  }
}

/**
 * Teardrop along X, from -length/2 to length/2, point up: an exact circular arc under the two
 * straight sides that touch it (so the round part is a true cylinder face, never a polygon).
 */
function buildTeardrop(params: PrimitiveParams): Shape3D {
  const { tipZ, touchY, touchZ } = teardropSection(params);
  const L = p(params, 'length');
  const x = -L / 2;
  // Counter-clockwise seen from +X (Y to the right, Z up): point, left touch, bottom, right touch.
  const tip: [number, number, number] = [x, 0, tipZ];
  const left: [number, number, number] = [x, -touchY, touchZ];
  const right: [number, number, number] = [x, touchY, touchZ];
  const edges = [makeLine(tip, left), makeThreePointArc(left, [x, 0, 0], right), makeLine(right, tip)];
  const temps: { delete(): void }[] = [...edges];
  try {
    const wire = assembleWire(edges);
    temps.push(wire);
    const face = makeFace(wire, []);
    temps.push(face);
    return basicFaceExtrusion(face, new Vector([L, 0, 0])) as unknown as Shape3D;
  } finally {
    for (const t of temps) {
      try {
        t.delete();
      } catch {
        /* already freed */
      }
    }
  }
}

/** Ensure a solid spanning `depth` in Y is centred on Y = 0 regardless of plane orientation conventions. */
function centreY(solid: Shape3D, depth: number): Shape3D {
  const bb = solid.boundingBox;
  const [min, max] = bb.bounds;
  bb.delete();
  const cy = (min[1] + max[1]) / 2;
  if (Math.abs(max[1] - min[1] - depth) > 1e-6) throw new Error('Wedge construction produced unexpected depth');
  return Math.abs(cy) > 1e-12 ? (solid.translate([0, -cy, 0]) as Shape3D) : solid;
}

export { primitiveDefs };

/**
 * Exact B-rep for an extruded outline: each region becomes a planar face (outer wire plus hole
 * wires), extruded along +Z by `height`. Disjoint regions are returned as one compound.
 */
export function buildProfile(regions: readonly ProfileRegion[], height: number): Shape3D {
  const err = validateProfile(regions, height);
  if (err) throw new Error(err);
  const temps: { delete(): void }[] = [];
  const solids: Shape3D[] = [];
  try {
    for (const g of regions) {
      const outerFace = makePolygon(g.outer.map(([x, y]) => [x, y, 0] as [number, number, number]));
      temps.push(outerFace);
      const holeFaces = g.holes.map((h) => {
        const f = makePolygon(h.map(([x, y]) => [x, y, 0] as [number, number, number]));
        temps.push(f);
        return f;
      });
      const outerWire = outerFace.outerWire();
      temps.push(outerWire);
      const holeWires = holeFaces.map((f) => {
        const w = f.outerWire();
        temps.push(w);
        return w;
      });
      const face = makeFace(outerWire, holeWires);
      temps.push(face);
      solids.push(basicFaceExtrusion(face, new Vector([0, 0, height])) as unknown as Shape3D);
    }
    if (solids.length === 1) return solids[0]!;
    const c = makeCompound(solids) as unknown as Shape3D;
    for (const s of solids) s.delete();
    return c;
  } catch (e) {
    for (const s of solids) s.delete();
    throw e;
  } finally {
    for (const t of temps) {
      try {
        t.delete();
      } catch {
        /* already freed */
      }
    }
  }
}

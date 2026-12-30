import { getOC } from 'replicad';
import { cleanNumber, type Aabb } from '@charm-studio/core';

type OC = ReturnType<typeof getOC>;
export type TopoShape = InstanceType<OC['TopoDS_Shape']>;

/** Every sub-shape of a kind, a shared one more than once. replicad's own walk compares each with all before it, which takes seconds from 1,000 faces on. */
export function* explore(shape: TopoShape, kind: 'solid' | 'face' | 'edge' | 'vertex', outside?: 'solid'): Generator<TopoShape> {
  const oc = getOC(), { TopAbs_SOLID, TopAbs_FACE, TopAbs_EDGE, TopAbs_VERTEX, TopAbs_SHAPE } = oc.TopAbs_ShapeEnum;
  const of = { solid: TopAbs_SOLID, face: TopAbs_FACE, edge: TopAbs_EDGE, vertex: TopAbs_VERTEX };
  const walk = new oc.TopExp_Explorer(shape, of[kind], outside ? of[outside] : TopAbs_SHAPE);
  try {
    for (; walk.More(); walk.Next()) {
      const item = walk.Current();
      try {
        yield item;
      } finally {
        item.delete();
      }
    }
  } finally {
    walk.delete();
  }
}

export function countFaces(shape: TopoShape): number {
  let n = 0;
  for (const _face of explore(shape, 'face')) n++;
  return n;
}

type Six = [number, number, number, number, number, number];
/** The box of one shape from the exact surfaces: `exact` as tight as the shape, else quick and never too small. */
export function boxOf(shape: TopoShape, exact: boolean): Six | null {
  const oc = getOC(), b = new oc.Bnd_Box();
  try {
    if (exact) oc.BRepBndLib.AddOptimal(shape, b, false, false);
    else oc.BRepBndLib.Add(shape, b, false);
    return b.IsVoid() ? null : [b.GetXMin(), b.GetYMin(), b.GetZMin(), b.GetXMax(), b.GetYMax(), b.GetZMax()];
  } finally {
    b.delete();
  }
}

/** How far the triangles of a free-form face may be off it when only its reach is asked, mm. */
const NEAR = 0.01;
/** Points on a free-form face, and never further than `NEAR` from any of it; null for a face of another kind. */
function pointsOn(shape: TopoShape): Six | null {
  const oc = getOC(), face = oc.TopoDS.Face(shape), kind = new oc.BRepAdaptor_Surface(face, false), free = kind.GetType() === oc.GeomAbs_SurfaceType.GeomAbs_BSplineSurface;
  kind.delete();
  if (!free) { face.delete(); return null; }
  const at = new oc.TopLoc_Location(), had = oc.BRep_Tool.Triangulation(face, at, 0);
  const mesh = new oc.BRepMesh_IncrementalMesh(face, NEAR, false, 0.5, false), made = oc.BRep_Tool.Triangulation(face, at, 0);
  try {
    if (!made) return null;
    const move = at.Transformation(), box: Six = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 1; i <= made.NbNodes(); i++) {
      const p = made.Node(i).Transformed(move);
      [p.X(), p.Y(), p.Z()].forEach((x, k) => { box[k] = Math.min(box[k]!, x); box[k + 3] = Math.max(box[k + 3]!, x); });
      p.delete();
    }
    move.delete();
    return box;
  } finally {
    // The shape is left without triangles that nobody asked for.
    if (!had) oc.BRepTools.Clean(face, true);
    mesh.delete(); made?.delete(); had?.delete(); at.delete(); face.delete();
  }
}
/**
 * How far a free-form face reaches past the box found so far, null when it does not. For a face that was cut, such as a turn of a thread, OCCT
 * answers with the whole surface it was cut from. So where no point inside goes further than its edges, the edges say it.
 */
function reach(shape: TopoShape, min: readonly number[], max: readonly number[]): Six | null | 'ask' {
  const on = pointsOn(shape);
  if (!on) return 'ask';
  const past = [0, 1, 2, 3, 4, 5].filter((k) => (k < 3 ? on[k]! - NEAR < min[k]! : on[k]! + NEAR > max[k - 3]!));
  if (!past.length) return null;
  const out: Six = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const e of explore(shape, 'edge')) boxOf(e, true)?.forEach((v, k) => { out[k] = k < 3 ? Math.min(out[k]!, v) : Math.max(out[k]!, v); });
  // A face that bulges past its edges on a side that counts: ask OCCT.
  return past.some((k) => (k < 3 ? on[k]! < Math.min(out[k]!, min[k]!) - SLACK : on[k]! > Math.max(out[k]!, max[k - 3]!) + SLACK)) ? 'ask' : out;
}

/** Below the 1e-6 mm the bounds are rounded to; above OCCT's 1e-7 mm margin on every quick box. */
const SLACK = 5e-7;

/**
 * Exact bounds, not rounded. AddOptimal is slow on every curved face (28 s for a plate with 1,174 faces),
 * so only faces that can reach past the corners of the shape are asked: the others lie inside them.
 */
export function tightBox(shape: TopoShape): Aabb {
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const oc = getOC();
  for (const v of explore(shape, 'vertex')) {
    const vertex = oc.TopoDS.Vertex(v), p = oc.BRep_Tool.Pnt(vertex);
    [p.X(), p.Y(), p.Z()].forEach((x, k) => {
      min[k] = Math.min(min[k]!, x);
      max[k] = Math.max(max[k]!, x);
    });
    p.delete();
    vertex.delete();
  }
  const add = (b: Six | null) => b && [0, 1, 2].forEach((k) => {
    min[k] = Math.min(min[k]!, b[k]!);
    max[k] = Math.max(max[k]!, b[k + 3]!);
  });
  let faces = 0;
  for (const f of explore(shape, 'face')) {
    faces++;
    const quick = boxOf(f, false);
    if (!quick || [0, 1, 2].some((k) => quick[k]! < min[k]! - SLACK || quick[k + 3]! > max[k]! + SLACK)) { const far = reach(f, min, max); add(far === 'ask' ? boxOf(f, true) : far); }
  }
  if (!faces) add(boxOf(shape, true)); // edges only
  return { min, max };
}

/**
 * Exact bounds (BRepBndLib::AddOptimal on the B-rep, not the mesh). OCCT can enlarge boxes by
 * its 1e-7 mm modelling tolerance; values are rounded to 1e-6 mm (1 nm), far below the 0.01 mm
 * manufacturing tolerance, so a box on the plate reports min Z = 0 rather than -1e-7.
 */
export function exactBounds(shape: TopoShape): Aabb {
  const { min, max } = tightBox(shape), r = (v: number) => cleanNumber(v, 6);
  return { min: [r(min[0]), r(min[1]), r(min[2])], max: [r(max[0]), r(max[1]), r(max[2])] };
}

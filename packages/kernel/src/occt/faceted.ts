/**
 * Exact solids from planar polygon faces (tapered walls, fillet rings, faces with holes) joined
 * into one closed shell. Every face is planar by construction, so the result is an exact B-rep of
 * the faceted geometry, not a mesh.
 */
import { cast, getOC, type Face, type Wire, type Shape3D } from 'replicad';
import type { Facet, P3, PolyFace, Region } from '@charm-studio/contours';

/** Walls + top (at zTop, facing up) + bottom (at zBottom, facing down) as one closed solid. */
export function buildFacetSolid(walls: Facet[], top: Region, zTop: number, base: Region, zBottom: number): Shape3D {
  const ring = (r: [number, number][], z: number): P3[] => r.map(([x, y]) => [x, y, z]);
  return buildPolySolid([
    { outer: ring(top.outer, zTop), holes: top.holes.map((h) => ring(h, zTop)) },
    { outer: ring(base.outer, zBottom).reverse(), holes: base.holes.map((h) => ring(h, zBottom).reverse()) },
    ...walls.map((f) => ({ outer: f as P3[], holes: [] })),
  ]);
}

/**
 * A closed solid from planar faces, each counter-clockwise seen from outside (holes the other
 * way), whose vertices match exactly where faces meet. Built with shared vertices and edges from
 * the start rather than sewn (15k faces: 1.4 s instead of 20 s), and every face is given its
 * outward plane explicitly, so no orientation pass is needed.
 */
export function buildPolySolid(faces: PolyFace[], seat?: { mouth: Wire; walls: Face[] }): Shape3D {
  const oc = getOC();
  // Only shared topology survives a face. Avoid retaining all builders and
  // reversed edge wrappers until the last face of a large relief.
  type Disposable = { delete(): void };
  const owned: Disposable[] = [];
  const scratch: Disposable[] = [];
  const temp = <T extends Disposable>(o: T): T => {
    scratch.push(o);
    return o;
  };
  const release = () => {
    while (scratch.length) scratch.pop()!.delete();
  };
  const vertices = new Map<string, unknown>();
  const edges = new Map<string, unknown>();
  const key = (p: P3) => `${p[0]},${p[1]},${p[2]}`;
  const vertex = (p: P3) => {
    const k = key(p);
    let v = vertices.get(k);
    if (!v) {
      const pnt = temp(new oc.gp_Pnt(p[0], p[1], p[2]));
      const mk = temp(new oc.BRepBuilderAPI_MakeVertex(pnt));
      v = mk.Vertex();
      owned.push(v as Disposable);
      vertices.set(k, v);
    }
    return v;
  };
  /** The shared edge between a and b, oriented from a to b. */
  const edge = (a: P3, b: P3) => {
    const ka = key(a), kb = key(b);
    const forward = ka < kb;
    const k = forward ? `${ka}|${kb}` : `${kb}|${ka}`;
    let e = edges.get(k) as { Reversed(): unknown } | undefined;
    if (!e) {
      const mk = forward ? new oc.BRepBuilderAPI_MakeEdge(vertex(a) as never, vertex(b) as never) : new oc.BRepBuilderAPI_MakeEdge(vertex(b) as never, vertex(a) as never);
      e = temp(mk).Edge() as never;
      owned.push(e as unknown as Disposable);
      edges.set(k, e);
    }
    if (forward) return e;
    const r = e!.Reversed() as { delete(): void };
    return temp(oc.TopoDS.Edge(temp(r) as never));
  };
  const wire = (pts: P3[]) => {
    const mk = new oc.BRepBuilderAPI_MakeWire();
    scratch.push(mk);
    for (let i = 0; i < pts.length; i++) mk.Add(edge(pts[i]!, pts[(i + 1) % pts.length]!) as never);
    if (!mk.IsDone()) throw new Error('A face boundary does not form a closed loop.');
    const w = mk.Wire();
    scratch.push(w);
    return w;
  };
  /** Plane through the polygon with its normal along the polygon's counter-clockwise side (Newell). */
  const plane = (pts: P3[]) => {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const p0 = temp(new oc.gp_Pnt(pts[0]![0], pts[0]![1], pts[0]![2]));
    const d = temp(new oc.gp_Dir(nx, ny, nz));
    return temp(new oc.gp_Pln(p0, d));
  };
  const builder = new oc.TopoDS_Builder();
  const shell = new oc.TopoDS_Shell();
  owned.push(builder, shell);
  try {
    builder.MakeShell(shell);
    const planar = (outer: P3[], holes: P3[][]) => {
      const mk = new oc.BRepBuilderAPI_MakeFace(plane(outer), wire(outer), true);
      scratch.push(mk);
      if (seat && outer === faces[0]!.outer) mk.Add(seat.mouth.wrapped);
      for (const h of holes) mk.Add(wire(h));
      if (!mk.IsDone()) throw new Error('A planar face could not be built.');
      const f = mk.Face();
      scratch.push(f);
      builder.Add(shell, f);
      release();
    };
    for (const f of faces) planar(f.outer, f.holes);
    if (seat) for (const wall of seat.walls) builder.Add(shell, wall.wrapped);
    shell.Closed(true);
    const solid = new oc.TopoDS_Solid();
    owned.push(solid);
    builder.MakeSolid(solid);
    builder.Add(solid, shell);
    return cast(solid) as Shape3D;
  } finally {
    release();
    // Every wrapper made here is freed; the solid holds its own references to the shared topology.
    for (const o of owned) {
      try {
        o.delete();
      } catch {
        /* already freed */
      }
    }
  }
}

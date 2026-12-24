/** The triangles of a large body, made some faces at a time. */
import { castAndDelete, getOC, type Shape3D } from 'replicad';
import { countFaces, explore } from './bounds';

type Meshed = ReturnType<Shape3D['mesh']>;

/** OCCT needs about 50 kB for each face while it makes triangles: two pieces of a finely drawn stamp (50,000 faces each) filled all the memory there is. */
export const FACES_AT_ONCE = 4000;

/**
 * As `shape.mesh`. Every edge is divided by its own curve and the same tolerance, whichever faces it is made with,
 * so the parts fit each other to the point.
 */
export function meshInParts(shape: Shape3D, options: { tolerance: number; angularTolerance: number }, atOnce = FACES_AT_ONCE): Pick<Meshed, 'vertices' | 'normals' | 'triangles' | 'faceGroups'> {
  if (countFaces(shape.wrapped) <= atOnce) return shape.mesh(options);
  const oc = getOC(), builder = new oc.TopoDS_Builder();
  const out: Pick<Meshed, 'vertices' | 'normals' | 'triangles' | 'faceGroups'> = { vertices: [], normals: [], triangles: [], faceGroups: [] };
  let some: InstanceType<typeof oc.TopoDS_Compound> | null = null, held = 0;
  const flush = () => {
    if (!some) return;
    const part = castAndDelete(some) as Shape3D;
    some = null;
    held = 0;
    try {
      const m = part.mesh(options), points = out.vertices.length / 3, corners = out.triangles.length;
      for (const v of m.vertices) out.vertices.push(v);
      for (const v of m.normals) out.normals.push(v);
      for (const i of m.triangles) out.triangles.push(i + points);
      for (const g of m.faceGroups) out.faceGroups.push({ ...g, start: g.start + corners });
    } finally {
      part.delete();
    }
  };
  try {
    for (const face of explore(shape.wrapped, 'face')) {
      if (!some) builder.MakeCompound((some = new oc.TopoDS_Compound()));
      builder.Add(some, face);
      if (++held >= atOnce) flush();
    }
    flush();
    return out;
  } finally {
    (some as { delete(): void } | null)?.delete();
    builder.delete();
  }
}

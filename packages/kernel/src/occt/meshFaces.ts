/**
 * Display mesh and exact volume straight from the planar faces a faceted solid was built from.
 * Every face is a flat polygon, so this mesh lies exactly on the B-rep (no deflection) and is
 * much faster than meshing thousands of faces through OCCT. Exports still tessellate the B-rep.
 * Face ids are the index in `faces` (the order the faces were added to the shell); nothing relies
 * on them matching OCCT's own face numbering.
 */
import earcut from 'earcut';
import type { P3, PolyFace } from '@charm-studio/contours';
import type { MeshData } from '../types';

type V3 = [number, number, number];
const sub = (a: P3, b: P3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Area-weighted normal of a face (Newell), holes included: its length is twice the face area. */
function newell(f: PolyFace): V3 {
  const n: V3 = [0, 0, 0];
  for (const r of [f.outer, ...f.holes])
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
  return n;
}

/** Exact enclosed volume (divergence theorem over the planar faces), mm³. */
export function polyVolume(faces: readonly PolyFace[]): number {
  let v = 0;
  for (const f of faces) {
    const n = newell(f);
    const p = f.outer[0]!;
    v += (n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) / 2;
  }
  return v / 3;
}

/**
 * Triangles for display. Convex triangles and quads (walls) are fanned; faces with holes or more
 * corners (tops, backing, lip) are triangulated in their own plane with earcut. Feature edges are
 * the edges between faces meeting at more than `sharpDeg` (the facets of a draft or fillet are
 * not drawn as lines).
 */
export function polyMesh(faces: readonly PolyFace[], sharpDeg = 25): MeshData {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [], groups: number[] = [];
  const unitNormals: V3[] = [];
  faces.forEach((f, faceId) => {
    const n = newell(f);
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    const u: V3 = [n[0] / l, n[1] / l, n[2] / l];
    unitNormals.push(u);
    const base = pos.length / 3;
    const start = idx.length;
    const rings = [f.outer, ...f.holes];
    for (const r of rings)
      for (const p of r) {
        pos.push(p[0], p[1], p[2]);
        nrm.push(u[0], u[1], u[2]);
      }
    if (f.holes.length === 0 && f.outer.length <= 4) {
      for (let i = 1; i + 1 < f.outer.length; i++) idx.push(base, base + i, base + i + 1);
    } else {
      // Project onto the plane's dominant axis; triangles are re-oriented to the face normal below.
      const ax = Math.abs(u[0]) >= Math.abs(u[1]) && Math.abs(u[0]) >= Math.abs(u[2]) ? 0 : Math.abs(u[1]) >= Math.abs(u[2]) ? 1 : 2;
      const [i0, i1] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
      const flat: number[] = [], holes: number[] = [];
      for (const r of rings) {
        if (r !== f.outer) holes.push(flat.length / 2);
        for (const p of r) flat.push(p[i0 as 0 | 1 | 2], p[i1 as 0 | 1 | 2]);
      }
      const tri = earcut(flat, holes, 2);
      for (let t = 0; t < tri.length; t += 3) {
        const a = base + tri[t]!, b = base + tri[t + 1]!, c = base + tri[t + 2]!;
        // earcut's winding is arbitrary: orient every triangle like the face.
        const pa = pos.slice(a * 3, a * 3 + 3) as unknown as P3, pb = pos.slice(b * 3, b * 3 + 3) as unknown as P3, pc = pos.slice(c * 3, c * 3 + 3) as unknown as P3;
        const e1 = sub(pb, pa), e2 = sub(pc, pa);
        const d = (e1[1] * e2[2] - e1[2] * e2[1]) * u[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * u[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * u[2];
        if (d >= 0) idx.push(a, b, c);
        else idx.push(a, c, b);
      }
    }
    groups.push(start, idx.length - start, faceId);
  });
  // Feature edges: each undirected edge with the faces on both sides.
  const key = (p: P3) => `${p[0]},${p[1]},${p[2]}`;
  const seen = new Map<string, { a: P3; b: P3; f: number }>();
  const lines: number[] = [];
  const cosSharp = Math.cos((sharpDeg * Math.PI) / 180);
  faces.forEach((f, fi) => {
    for (const r of [f.outer, ...f.holes])
      for (let i = 0; i < r.length; i++) {
        const a = r[i]!, b = r[(i + 1) % r.length]!;
        const ka = key(a), kb = key(b);
        const k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
        const other = seen.get(k);
        if (!other) {
          seen.set(k, { a, b, f: fi });
          continue;
        }
        seen.delete(k);
        const n1 = unitNormals[other.f]!, n2 = unitNormals[fi]!;
        if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < cosSharp) lines.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      }
  });
  for (const { a, b } of seen.values()) lines.push(a[0], a[1], a[2], b[0], b[1], b[2]); // open edges (none in a closed solid)
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nrm),
    indices: new Uint32Array(idx),
    faceGroups: new Uint32Array(groups),
    edges: new Float32Array(lines),
  };
}

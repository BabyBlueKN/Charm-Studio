import { deserializeShape, makeBox, makeCompound, measureShapeVolumeProperties, type Face, type Shape3D, type Wire } from 'replicad';
import type { P3, PolyFace } from '@charm-studio/contours';
import type { MeshData } from '../types';
import { twistLockParts } from './twistLockParts';
import { polyMesh } from './meshFaces';

interface Seat {
  mouth: Wire;
  walls: Face[];
  removed: number;
}

/**
 * The fit and web checks guarantee the V7 tool intersects only the rear plane.
 * Cut the identical half-space locally. The five faces reaching the block top
 * are disposable. Keep the recess and the rear face's inner wire together so
 * the assembled shell shares the actual OCCT edges, including the curved ones.
 */
export function withSeat<T>(x: number, y: number, diameter: number, use: (seat: Seat) => T): T {
  const owned: { delete(): void }[] = [];
  function own<U extends { delete(): void }>(o: U): U {
    owned.push(o);
    return o;
  }
  try {
    const d = diameter;
    const block = own(makeBox([x - d, y - d, 0], [x + d, y + d, d]));
    const tool = own(deserializeShape(twistLockParts('V7').tool) as Shape3D);
    const placed = tool.translate([x, y, 0]);
    owned.pop(); // translate consumed tool
    own(placed);
    const cut = own(block.cut(placed));
    const props = own(measureShapeVolumeProperties(cut));
    const faces = cut.faces;
    owned.push(...faces);
    const walls: Face[] = [];
    const mouths: Wire[] = [];
    for (const face of faces) {
      const box = own(face.boundingBox);
      const z = box.bounds[1][2];
      if (z < 1e-5) {
        const outer = own(face.clone().outerWire());
        for (const wire of face.wires) if (!own(wire).isSame(outer)) mouths.push(wire);
      } else if (z < d / 2) walls.push(face);
    }
    if (mouths.length !== 1 || walls.length !== faces.length - 6) throw new Error('Unexpected V7 seat topology.');
    return use({ walls, mouth: mouths[0]!, removed: 4 * d * d * d - props.volume });
  } finally {
    for (const o of owned.reverse()) o.delete();
  }
}

/** Display only. Match the rear polygon to the circular rim sampled by OCCT.
 * Neither this ring nor the triangles participate in solid construction or measurement. */
export function seatDisplay(faces: PolyFace[], walls: Face[], x: number, y: number, tessellate: (s: Shape3D) => MeshData): MeshData {
  const patch = makeCompound(walls.map(f => f.clone())) as Shape3D;
  let mesh: MeshData;
  try {
    mesh = tessellate(patch);
  } finally {
    patch.delete();
  }
  const rim = new Map<string, P3>();
  const p = mesh.positions;
  for (let i = 0; i < p.length; i += 3) {
    if (Math.abs(p[i + 2]!) < 1e-6) rim.set([p[i], p[i + 1]].join(), [p[i]!, p[i + 1]!, 0]);
  }
  const ring = [...rim.values()].sort((a, b) => Math.atan2(a[1] - y, a[0] - x) - Math.atan2(b[1] - y, b[0] - x));
  if (ring.length < 3) throw new Error('Missing V7 display rim.');
  const bottom = faces[0]!;
  const flat = polyMesh([{ outer: bottom.outer, holes: [...bottom.holes, ring] }, ...faces.slice(1)]);
  const append = <T extends Float32Array | Uint32Array>(a: T, b: T): T => {
    const out = new (a.constructor as new (n: number) => T)(a.length + b.length);
    out.set(a);
    out.set(b, a.length);
    return out;
  };
  return {
    positions: append(flat.positions, p),
    normals: append(flat.normals, mesh.normals),
    edges: append(flat.edges, mesh.edges),
    indices: append(flat.indices, mesh.indices.map(i => i + flat.positions.length / 3)),
    faceGroups: append(flat.faceGroups, mesh.faceGroups.map((v, i) => i % 3 === 0 ? v + flat.indices.length : i % 3 === 2 ? faces.length + (i - 2) / 3 : v)),
  };
}

import { deserializeShape, makeBox, makeCompound, measureShapeVolumeProperties, type Face, type Shape3D, type Wire } from 'replicad';
import type { P3, PolyFace } from '@charm-studio/contours';
import { twistLockSpec, type TwistLockRevision } from '@charm-studio/defaults';
import type { MeshData } from '../types';
import { twistLockParts } from './twistLockParts';
import { joined } from './joining';
import { polyMesh } from './meshFaces';

/** Revisions with a WedgeLock recess: the same faces at slightly different depths. */
export type SeatRevision = Extract<TwistLockRevision, 'V7' | 'V7.1'>;
export const isSeatRevision = (r: TwistLockRevision): r is SeatRevision => twistLockSpec(r).name === 'WedgeLock';

interface Seat {
  mouth: Wire;
  walls: Face[];
  removed: number;
}

/**
 * The fit and web checks guarantee the WedgeLock tool intersects only the rear plane.
 * Cut the identical half-space locally. The five faces reaching the block top
 * are disposable. Keep the recess and the rear face's inner wire together so
 * the assembled shell shares the actual OCCT edges, including the curved ones.
 */
export function withSeat<T>(revision: SeatRevision, size: number, x: number, y: number, use: (seat: Seat) => T): T {
  const owned: { delete(): void }[] = [];
  function own<U extends { delete(): void }>(o: U): U {
    owned.push(o);
    return o;
  }
  try {
    const d = size;
    const block = own(makeBox([x - d, y - d, 0], [x + d, y + d, d]));
    const tool = own(deserializeShape(twistLockParts(revision, size).tool) as Shape3D);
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
    if (mouths.length !== 1 || walls.length !== faces.length - 6) throw new Error(`Unexpected ${revision} seat topology.`);
    return use({ walls, mouth: mouths[0]!, removed: 4 * d * d * d - props.volume });
  } finally {
    for (const o of owned.reverse()) o.delete();
  }
}

/** The seat as a solid of its own, from the rear face inwards. The caller frees it. */
export function seatHollow(revision: SeatRevision, size: number, x: number, y: number): Shape3D {
  const block = makeBox([x - size, y - size, 0], [x + size, y + size, size]), tool = (deserializeShape(twistLockParts(revision, size).tool) as Shape3D).translate([x, y, 0]);
  try {
    return joined(block, tool, 'common');
  } finally {
    block.delete();
    tool.delete();
  }
}

/**
 * The seat's shape does not depend on where it sits (the handle follows the pressing balance point,
 * which moves with the artwork), so its removed volume and its tessellated walls are computed once
 * per revision and size at the origin and moved into place. That skips the OCCT cut (about 0.1 s) on every
 * artwork edit. The exported solid still cuts the seat at its real position (withSeat).
 */
const seats = new Map<string, { removed: number; walls: Map<string, MeshData> }>();
function seatEntry(revision: SeatRevision, size: number) {
  const id = `${revision}:${size}`;
  let e = seats.get(id);
  if (!e) {
    e = { removed: withSeat(revision, size, 0, 0, (seat) => seat.removed), walls: new Map() };
    seats.set(id, e);
  }
  return e;
}

/** Volume the WedgeLock seat removes from the rear (mm³); the same wherever it sits. */
export function seatRemoved(revision: SeatRevision, size: number): number {
  return seatEntry(revision, size).removed;
}

function moved(m: MeshData, x: number, y: number): MeshData {
  const shift = (a: Float32Array) => {
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i += 3) {
      out[i] = a[i]! + x;
      out[i + 1] = a[i + 1]! + y;
      out[i + 2] = a[i + 2]!;
    }
    return out;
  };
  return { ...m, positions: shift(m.positions), edges: shift(m.edges) };
}

/** Display only. Match the rear polygon to the circular rim sampled by OCCT.
 * Neither this ring nor the triangles participate in solid construction or measurement. */
export function seatDisplay(revision: SeatRevision, size: number, faces: PolyFace[], x: number, y: number, tessellate: (s: Shape3D) => MeshData, key: string): MeshData {
  const entry = seatEntry(revision, size);
  let atOrigin = entry.walls.get(key);
  if (!atOrigin) {
    atOrigin = withSeat(revision, size, 0, 0, (seat) => {
      const patch = makeCompound(seat.walls.map(f => f.clone())) as Shape3D;
      try {
        return tessellate(patch);
      } finally {
        patch.delete();
      }
    });
    entry.walls.set(key, atOrigin);
  }
  const mesh = moved(atOrigin, x, y);
  const rim = new Map<string, P3>();
  const p = mesh.positions;
  for (let i = 0; i < p.length; i += 3) {
    if (Math.abs(p[i + 2]!) < 1e-6) rim.set([p[i], p[i + 1]].join(), [p[i]!, p[i + 1]!, 0]);
  }
  const ring = [...rim.values()].sort((a, b) => Math.atan2(a[1] - y, a[0] - x) - Math.atan2(b[1] - y, b[0] - x));
  if (ring.length < 3) throw new Error('Missing seat display rim.');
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

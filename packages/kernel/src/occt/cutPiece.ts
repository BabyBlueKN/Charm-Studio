/** One piece of a stamp or a cutter that was cut straight (`commands.cutStraight`), from its flat faces. */
import { mat4 } from '@charm-studio/core';
import { transformToMatrix, type Transform } from '@charm-studio/document';
import type { P3, PolyFace } from '@charm-studio/contours';
import type { Shape3D } from 'replicad';
import { hollowMesh, keepInside, type Hollow, type Plane } from './cutFaces';
import { isWasmFault } from './fault';
import { buildPolySolid } from './faceted';
import { isSound, joined, volumeOf } from './joining';
import { polyVolume } from './meshFaces';
import type { NodeBuild } from './stampNodes';

interface Placed {
  transform: Transform;
}
export interface FlatPart extends Placed {
  faces: readonly PolyFace[];
  hollow?: Hollow<Shape3D> | undefined;
}
export interface KeepBox extends Placed {
  size: { width: number; depth: number; height: number };
}

/** Moves a shape to its place; frees the one it was given. */
type Place = (s: Shape3D, t: Transform) => Shape3D;

export type FlatPiece = Pick<NodeBuild, 'display' | 'hollow'> & { faces: PolyFace[]; volume: number; makeShape: () => Shape3D };

/**
 * The part inside the box. `slow` makes the same solid by OCCT alone, for a cut that comes too near to corners
 * to be built from its faces. Null if the cut cannot be worked out on the faces.
 */
export function cutPiece(part: FlatPart, box: KeepBox, place: Place, makeBox: () => Shape3D, slow: () => Shape3D): FlatPiece | null {
  const m = transformToMatrix(part.transform), b = transformToMatrix(box.transform), o = mat4.transformPoint(b, [0, 0, 0]) as P3;
  /** A direction, turned as the part or the box is; exact where that is not turned. */
  const turned = (q: typeof m, v: P3): P3 => [q[0]! * v[0] + q[4]! * v[1] + q[8]! * v[2], q[1]! * v[0] + q[5]! * v[1] + q[9]! * v[2], q[2]! * v[0] + q[6]! * v[1] + q[10]! * v[2]];
  const dot = (p: P3, q: P3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const { width, depth, height } = box.size;
  const sides: Plane[] = ([[[1, 0, 0], width / 2], [[-1, 0, 0], width / 2], [[0, 1, 0], depth / 2], [[0, -1, 0], depth / 2], [[0, 0, 1], height], [[0, 0, -1], 0]] as [P3, number][]).map(([v, far]) => {
    const n = turned(b, v);
    return { n, d: dot(n, o) + far };
  });

  const flips = part.transform.mirror.filter(Boolean).length % 2 === 1;
  const ring = (r: P3[]): P3[] => {
    const out = r.map((p) => mat4.transformPoint(m, p) as P3);
    return flips ? out.reverse() : out;
  };
  let faces: readonly PolyFace[] = part.faces.map((f) => ({ outer: ring(f.outer), holes: f.holes.map(ring) }));
  const cuts: Plane[] = [];
  for (const side of sides) {
    const kept = keepInside(faces, side);
    if (!kept) return null;
    if (kept !== faces) cuts.push(side);
    faces = kept;
  }
  const all = faces as PolyFace[];
  if (!all.length) return { faces: all, volume: 0, makeShape: slow };

  let hollow: Hollow<Shape3D> | undefined, removed = 0;
  if (part.hollow) {
    const { make, open } = part.hollow, at = mat4.transformPoint(m, [0, 0, 0]) as P3;
    const inBox = () => {
      const whole = place(make(), part.transform), keep = makeBox();
      try {
        return joined(whole, keep, 'common');
      } finally {
        whole.delete();
        keep.delete();
      }
    };
    const h = inBox();
    try {
      removed = volumeOf(h);
      if (removed > 1e-9) {
        if (!isSound(h)) return null;
        hollow = { make: inBox, open: [...open.map(({ n, d }) => { const q = turned(m, n); return { n: q, d: d + dot(q, at) }; }), ...cuts] };
      } else removed = 0;
    } finally {
      h.delete();
    }
  }

  const makeShape = () => {
    let solid: Shape3D | null = null, h: Shape3D | null = null;
    try {
      solid = buildPolySolid(all);
      if (!hollow) {
        const done = solid;
        solid = null;
        return done;
      }
      h = hollow.make();
      return joined(solid, h, 'cut', false);
    } catch (e) {
      if (isWasmFault(e)) throw e;
      return slow();
    } finally {
      solid?.delete();
      h?.delete();
    }
  };
  if (!hollow) return { faces: all, volume: polyVolume(all), makeShape };
  const { make, open } = hollow;
  return {
    faces: all, volume: polyVolume(all) - removed, makeShape, hollow,
    display: (tessellate) => {
      const h = make();
      try {
        return hollowMesh(all, tessellate(h), open);
      } catch (e) {
        if (isWasmFault(e)) throw e;
        const exact = makeShape();
        try {
          return tessellate(exact);
        } finally {
          exact.delete();
        }
      } finally {
        h.delete();
      }
    },
  };
}

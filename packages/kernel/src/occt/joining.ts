/**
 * Joining, cutting and keeping the common part of exact solids, with only truly flat neighbours made one face.
 *
 * replicad merges the faces of every result that lean apart by less than 0.001 rad. On a curved wall made of
 * many flat pieces (a stamp's line or edge) that puts one plane where there were several: its corners lie
 * beside it, the body is no longer closed, and the next cut of it gives nothing.
 */
import { castAndDelete, getOC, measureShapeVolumeProperties, type Shape3D } from 'replicad';
import { isWasmFault } from './fault';

/**
 * Faces that lean apart by less than this (radians) are one plane: over the 100 mm of a large part they part
 * by 1e-7 mm, the distance at which OCCT takes two points for one.
 */
const ONE_PLANE = 1e-9;

/** Merging faces leaves the body as it is: its volume changes by no more than this share. */
const SAME_BODY = 1e-6;

export type Joining = 'common' | 'cut' | 'fuse';

/** The result is new; both shapes stay the caller's. `merge` off: the faces stay as they are, which is faster. */
export function joined(a: Shape3D, b: Shape3D, how: Joining, merge = how !== 'common'): Shape3D {
  const oc = getOC(), Maker = { common: oc.BRepAlgoAPI_Common, cut: oc.BRepAlgoAPI_Cut, fuse: oc.BRepAlgoAPI_Fuse }[how];
  const made = new Maker(a.wrapped as never, b.wrapped as never);
  try {
    made.Build();
    if (made.HasErrors()) throw new Error('These two shapes could not be joined or cut. Move one of them a little.');
    const plain = castAndDelete(made.Shape()) as Shape3D;
    // What two shapes share has no faces that were not there before: nothing to merge.
    if (!merge) return plain;
    let merged: Shape3D | null = null;
    try {
      made.SimplifyResult(true, true, ONE_PLANE);
      merged = castAndDelete(made.Shape()) as Shape3D;
      const was = volumeOf(plain);
      // The merging can spoil a round body (a ring, a ball) without a word.
      if (Math.abs(volumeOf(merged) - was) <= SAME_BODY * Math.abs(was) && (isSound(merged) || !isSound(plain))) {
        plain.delete();
        return merged;
      }
    } catch (e) {
      if (isWasmFault(e)) throw e;
    }
    merged?.delete();
    return plain;
  } finally {
    made.delete();
  }
}

/** Exact volume; frees OCCT's mass-properties object at once (replicad's measureVolume leaves it to the GC). */
export function volumeOf(shape: Shape3D): number {
  const vp = measureShapeVolumeProperties(shape);
  try {
    return vp.volume;
  } finally {
    vp.delete();
  }
}

/** Whether every face of a solid lies on its surface and closes with the next ones. */
export function isSound(shape: Shape3D): boolean {
  const check = new (getOC().BRepCheck_Analyzer)(shape.wrapped as never, true, false, false);
  try {
    return check.IsValid();
  } finally {
    check.delete();
  }
}

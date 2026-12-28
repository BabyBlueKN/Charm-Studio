/**
 * Imported models as triangle meshes. Millimetres. Triangles wind counter-clockwise seen from outside.
 * Parts made in Charm stay exact OCCT solids (packages/kernel); this package is only for models that arrive as meshes.
 */
export type Vec3 = [number, number, number];

export interface TriMesh {
  /** x, y, z per vertex. */
  positions: Float32Array;
  /** Three vertex numbers per triangle. */
  indices: Uint32Array;
  /** Per triangle: the triangle of the original model it lies on, -1 for a face made by a cut, or what `madeLike` gives. */
  source?: Int32Array;
  /**
   * Per triangle: what it is shown as, where that is another triangle of the original than the one it lies on (`source`): along a smooth
   * seam a piece of skin shows the colour of the part it is on. Only parts as a cut hands them back have it, and only where the cut
   * gave one. `source` stays where the piece lies, which the checks of a cut go by; colours and what is chosen next go by `painted`.
   */
  shown?: Int32Array;
}

/** A part as it is shown and chosen from: `source` names what each triangle is shown as (`shown` where a cut gave one), and no `shown` is left. */
export function painted<M extends TriMesh & { source: Int32Array }>(mesh: M): Omit<M, 'shown'> & { source: Int32Array } {
  if (!mesh.shown) return mesh;
  const { shown, ...rest } = mesh;
  return { ...rest, source: shown };
}

/** `source` of a face made by a repair: it takes its colour from triangle `t` of the original. */
export const madeLike = (t: number): number => -2 - t;
/** The triangle of the original that lends a made face its colour, or -1. */
export const likeOf = (source: number): number => (source < -1 ? -2 - source : -1);

export type MeshIssueKind =
  | 'bad-numbers' // not finite, or a vertex number out of range
  | 'open' // edge used by one triangle only
  | 'non-manifold' // edge used by more than two triangles
  | 'flipped' // neighbours that disagree about which side is outside
  | 'duplicates' // the same three corners twice
  | 'inside-out' // a shell whose outside is inside
  | 'flat' // a closed shell without any thickness
  | 'overlapping-shells' // closed shells that share space: volumes and cuts would be wrong
  | 'self-intersecting'; // one shell passes through itself

export interface MeshIssue {
  kind: MeshIssueKind;
  count: number;
  /** Where to look, at most 200 points. */
  at: Vec3[];
}

export interface MeshHealth {
  /** Safe to cut: closed, consistently oriented, no shared space. Self-intersections are reported but do not block. */
  ready: boolean;
  triangles: number;
  shells: number;
  volumeMm3: number;
  issues: MeshIssue[];
}

export type MeshErrorCode = 'bad-file' | 'not-closed' | 'misses-model' | 'still-joined' | 'bad-pick' | 'too-deep' | 'level' | 'cut-failed' | 'falls-apart' | 'held';

export class MeshError extends Error {
  constructor(
    readonly code: MeshErrorCode,
    message: string,
    /** Where on the model, when one place is to blame. */
    readonly at?: Vec3,
  ) {
    super(message);
    this.name = 'MeshError';
  }
}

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
  /** Per triangle: the triangle of the original model it lies on, or -1 for a face made by a cut. */
  source?: Int32Array;
}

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

export type MeshErrorCode = 'bad-file' | 'not-closed' | 'misses-model' | 'still-joined' | 'bad-pick' | 'level' | 'cut-failed';

export class MeshError extends Error {
  constructor(
    readonly code: MeshErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'MeshError';
  }
}

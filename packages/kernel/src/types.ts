import type { Aabb } from '@charm-studio/core';
import type { FaceInfo, HoleAsk, NodeId, SceneNode } from '@charm-studio/document';

export type RenderQuality = 'performance' | 'quality';

export interface MeshData {
  /** Local-space vertex positions (mm), xyz interleaved. */
  positions: Float32Array;
  normals: Float32Array;
  colours?: Uint8Array;
  indices: Uint32Array;
  /** Triangle ranges per B-rep face: [startIndex, count, faceId] triples (index units). */
  faceGroups: Uint32Array;
  /** Feature edges as line-segment pairs, xyz interleaved. */
  edges: Float32Array;
}

export interface EvalRequest {
  filamentColours?: Record<string, string>;
  generation: number;
  nodes: Record<NodeId, SceneNode>;
  rootIds: NodeId[];
  quality: RenderQuality;
  /** Mesh keys the client already holds; their meshes are not re-sent. */
  knownMeshKeys: string[];
}

export interface NodeResult {
  id: NodeId;
  /** Geometry key (local shape identity). Stable across pure transform changes. */
  geomKey: string | null;
  /** Key for the display mesh: geomKey + quality. */
  meshKey: string | null;
  /** Present only for root nodes whose mesh the client does not already have. */
  mesh?: MeshData;
  /** Exact world-space bounds (OCCT optimal bounding box). */
  bounds: Aabb | null;
  /** Exact bounds of the node's shape in its own frame (before its own transform). */
  localBounds: Aabb | null;
  /** Exact volume, mm^3. */
  volume: number | null;
  error?: string;
  /** Warnings and notes from building (cookie-set parts). */
  issues?: { severity: 'info' | 'warning' | 'error'; code: string; message: string; /** Where it is, in the part's own coordinates (mm). */ at?: [number, number][]; pieces?: number[] }[];
  /** Measured values for display: sizes, clearance, remaining thickness, recess pose. */
  info?: Record<string, number>;
}

export interface EvalResponse {
  generation: number;
  /** Results for every evaluated node (roots and descendants). */
  results: NodeResult[];
  timings: { totalMs: number; built: number; cacheHits: number };
  cancelled?: boolean;
}

export interface ExportRequest {
  nodes: Record<NodeId, SceneNode>;
  rootIds: NodeId[];
  /** Restrict to these top-level ids (default: all visible solid roots). */
  only?: NodeId[];
}

export interface ExportMesh {
  /** The exported object's node. */
  id: string;
  name: string;
  color: string;
  /** World-space positions, xyz interleaved. */
  positions: Float32Array;
  indices: Uint32Array;
}

/** Resolve a display-mesh pick against the exact B-rep of a root object. */
export interface FaceQuery {
  nodes: Record<NodeId, SceneNode>;
  rootIds: NodeId[];
  /** Root node that was hit. */
  id: NodeId;
  /** World-space hit point and normal from the display mesh. */
  point: [number, number, number];
  normal: [number, number, number];
  /** Also measure the face itself (its middle, axes and size), for snapping to it. */
  describe?: boolean;
}

/** How much plastic is left round a hole for hardware. */
export interface WallsQuery {
  nodes: Record<NodeId, SceneNode>;
  id: NodeId;
  holeId: string;
  asks: HoleAsk[];
}

/** A straight cut that is set up but not made yet: the design with its two pieces, and the part inside the first. */
export interface CutQuery {
  nodes: Record<NodeId, SceneNode>;
  partId: NodeId;
  pieceIds: NodeId[];
}

/** Exact properties of top-level objects (Phase 8 measurement). */
export interface PropertiesQuery {
  nodes: Record<NodeId, SceneNode>;
  rootIds: NodeId[];
  /** One or two top-level objects; with two, their minimum distance is measured too. */
  ids: NodeId[];
}

export interface ObjectProperties {
  id: NodeId;
  /** mm³ and mm², from the exact B-rep. */
  volume: number;
  area: number;
  /** World-space centre of mass (uniform density). */
  centreOfMass: [number, number, number];
}

export interface PropertiesResult {
  objects: ObjectProperties[];
  /** Two objects: exact minimum distance between them (0 when they touch or overlap), with the closest points. */
  distance?: { mm: number; a: [number, number, number]; b: [number, number, number] };
}

export interface ExactFaceHit {
  /** World-space point on the exact surface and its outward unit normal. */
  point: [number, number, number];
  normal: [number, number, number];
  /** Distance moved from the display hit to the exact surface (mm). */
  correctionMm: number;
  /** The face in world space, when the query asked for it. */
  face?: FaceInfo;
}

export class CancelledError extends Error {
  constructor() {
    super('Evaluation superseded');
    this.name = 'CancelledError';
  }
}

import { buildFitCoupon } from './fitCoupon';
import { lockPart } from './duolock';
import { duolockParts } from './duolockParts';
import { exportSTEP, getOC, measureShapeSurfaceProperties, measureShapeVolumeProperties, type Face, type Shape3D } from 'replicad';
import { boxOf, countFaces, exactBounds } from './bounds';
import { exactWalls, type ExactWalls } from './holeWalls';
import { importedDisplay } from './importedDisplay';
import { loadImported } from './step';
import { cleanNumber, hashString, mat4, stableStringify, vec3, type Aabb, type Vec3 } from '@charm-studio/core';
import { boltDefaults, modelingDefaults } from '@charm-studio/defaults';
import { faceAxes, hasOverhangChamfer, isMirrored, isPiece, isThreaded, localUp, matrixToTransform, mechPoints, transformToMatrix, triangles, type FaceInfo, type GroupNode, type NodeId, type ProfileRegion, type SceneNode, type StampNode, type Transform } from '@charm-studio/document';
import { writeBinaryStl } from '@charm-studio/io';
import {
  CancelledError,
  type CutQuery,
  type EvalRequest,
  type EvalResponse,
  type ExactFaceHit,
  type ExportMesh,
  type ExportRequest,
  type FaceQuery,
  type MeshData,
  type NodeResult,
  type PropertiesQuery,
  type PropertiesResult,
  type WallsQuery,
} from '../types';
import { buildProfile, buildPrimitive } from './primitives';
import { type NodeBuild, borrowedLocks, BuildIssuesError, buildCutterNode, buildHandleNode, buildStampNode, stampParams } from './stampNodes';
import { backingInputs, stampBackingFit, type Issue, type PolyFace } from '@charm-studio/contours';
import { polyMesh, polyVolume } from './meshFaces';
import { loadHandleSize } from './twistLockParts';
import { applyFeatures, buildLoft, buildSketchSolid, buildSweep, hasActiveFeatures } from './advanced';
import { weldMesh } from '../meshClean';
import { cutPiece, type FlatPiece } from './cutPiece';
import { isSound, joined, volumeOf } from './joining';
import { buildMechanical } from './mechParts';
import { meshInParts } from './meshInParts';
import { isWasmFault } from './fault';

interface CacheEntry {
  shape: Shape3D | null;
  error?: string;
  /** Warnings and notes from building (cookie-set parts), and measured values for display. */
  issues?: Issue[];
  info?: Record<string, number>;
  /** Faceted parts: the planar faces of the solid, used for the display mesh. */
  faces?: PolyFace[];
  display?: NodeBuild['display'];
  hollow?: NodeBuild['hollow'];
  /** Mechanical parts: points that say their size in any position, without asking every turn of a thread. */
  outer?: Vec3[];
  volume: number | null;
  /** Local bounds (exact) used to short-cut translations. */
  localBounds: Aabb | null;
  /** Faceted parts: the exact solid is built from `faces` on first access of `shape`. */
  lazy?: { make: () => Shape3D; built: Shape3D | null };
}

/** Whether the entry has (or can build) a solid, without building it. */
const hasShape = (e: CacheEntry) => !!e.lazy || !!e.shape;
/** Free an entry's OCCT shape; a lazy solid that was never built costs nothing. */
const freeShape = (e: CacheEntry) => (e.lazy ? e.lazy.built?.delete() : e.shape?.delete());

/** The box round points, moved first. */
function boxRound(points: readonly Vec3[], m?: Parameters<typeof mat4.transformPoint>[0]): Aabb {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const q of points) (m ? mat4.transformPoint(m, q) : q).forEach((v, k) => { min[k] = Math.min(min[k]!, v); max[k] = Math.max(max[k]!, v); });
  return { min: min.map((v) => cleanNumber(v, 6)) as Vec3, max: max.map((v) => cleanNumber(v, 6)) as Vec3 };
}

/** Exact bounds of planar faces (their vertices are the solid's extreme points). */
function facesBounds(faces: readonly PolyFace[], m?: readonly number[]): Aabb {
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const f of faces)
    for (const p of f.outer) {
      const q = m ? [m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!, m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!, m[2]! * p[0] + m[6]! * p[1] + m[10]! * p[2] + m[14]!] : p;
      for (let k = 0; k < 3; k++) {
        if (q[k]! < min[k]!) min[k] = q[k]!;
        if (q[k]! > max[k]!) max[k] = q[k]!;
      }
    }
  const r = (v: number) => cleanNumber(v, 6);
  return { min: [r(min[0]), r(min[1]), r(min[2])], max: [r(max[0]), r(max[1]), r(max[2])] };
}

/** Small LRU that frees OCCT memory on eviction. */
class ShapeCache {
  private map = new Map<string, CacheEntry>();
  constructor(private readonly max: number) {}
  get(key: string): CacheEntry | undefined {
    const v = this.map.get(key);
    if (v) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }
  set(key: string, v: CacheEntry): void {
    const prior = this.map.get(key);
    if (prior && prior !== v) freeShape(prior);
    this.map.set(key, v);
    while (this.map.size > this.max) {
      const [k, old] = this.map.entries().next().value as [string, CacheEntry];
      this.map.delete(k);
      freeShape(old);
    }
  }
  retain(keys: Set<string>): void {
    for (const [k, v] of this.map) if (!keys.has(k)) {
      this.map.delete(k);
      freeShape(v);
    }
  }
  clear(): void {
    for (const v of this.map.values()) freeShape(v);
    this.map.clear();
  }
  get size(): number {
    return this.map.size;
  }
}

const isIdentity = (t: Transform) =>
  t.position.every((v) => v === 0) && t.rotation.every((v) => v === 0) && !t.mirror.some(Boolean);

/**
 * Apply a document Transform (T · R · M) to a shape. Consumes `shape` (replicad semantics).
 * Mirror first, then intrinsic XYZ rotation (= extrinsic Z, then Y, then X), then translation.
 */
export function applyTransform(shape: Shape3D, t: Transform): Shape3D {
  // Each replicad transform consumes its input and returns a new wrapper. If one throws, the
  // wrapper held at that moment is freed here, so the caller never owns anything after a failure.
  let s = shape;
  try {
    if (t.mirror[0]) s = s.mirror('YZ', [0, 0, 0]) as Shape3D;
    if (t.mirror[1]) s = s.mirror('XZ', [0, 0, 0]) as Shape3D;
    if (t.mirror[2]) s = s.mirror('XY', [0, 0, 0]) as Shape3D;
    if (t.rotation[2]) s = s.rotate(t.rotation[2], [0, 0, 0], [0, 0, 1]) as Shape3D;
    if (t.rotation[1]) s = s.rotate(t.rotation[1], [0, 0, 0], [0, 1, 0]) as Shape3D;
    if (t.rotation[0]) s = s.rotate(t.rotation[0], [0, 0, 0], [1, 0, 0]) as Shape3D;
    if (t.position.some((v) => v !== 0)) s = s.translate([...t.position]) as Shape3D;
    return s;
  } catch (e) {
    safeDelete(s);
    throw e;
  }
}

interface ExportItem {
  id: NodeId;
  name: string;
  color: string;
  shape?: Shape3D;
  faces?: PolyFace[];
  display?: NodeBuild['display'];
  matrix?: readonly number[];
  /** The same solid earlier in the list: its mesh is used again, moved by `matrix`. */
  like?: ExportItem;
}

/** Local mesh to world space (float64 maths); a mirroring placement reverses the triangles. */
function placeMesh(positions: Float32Array, indices: Uint32Array, m: readonly number[]): { positions: Float32Array; indices: Uint32Array } {
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const q = mat4.transformPoint(m as never, [positions[i]!, positions[i + 1]!, positions[i + 2]!]);
    out[i] = q[0];
    out[i + 1] = q[1];
    out[i + 2] = q[2];
  }
  const det = m[0]! * (m[5]! * m[10]! - m[9]! * m[6]!) - m[4]! * (m[1]! * m[10]! - m[9]! * m[2]!) + m[8]! * (m[1]! * m[6]! - m[5]! * m[2]!);
  if (det >= 0) return { positions: out, indices };
  const flipped = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    flipped[i] = indices[i]!;
    flipped[i + 1] = indices[i + 2]!;
    flipped[i + 2] = indices[i + 1]!;
  }
  return { positions: out, indices: flipped };
}

function safeDelete(s: { delete(): void } | null | undefined): void {
  try {
    s?.delete();
  } catch {
    /* already freed */
  }
}

/** Clone a cached shape and place it; the result is owned by the caller. */
function placedClone(shape: Shape3D, t: Transform): Shape3D {
  const c = shape.clone() as Shape3D;
  return isIdentity(t) ? c : applyTransform(c, t);
}

/** Exact distance from a point to a trimmed face (OCCT BRepExtrema), in the face's frame. */
function distanceToFace(p: Vec3, face: { wrapped: unknown }): number {
  const oc = getOC();
  const pnt = new oc.gp_Pnt(p[0], p[1], p[2]);
  const mv = new oc.BRepBuilderAPI_MakeVertex(pnt);
  const dist = new oc.BRepExtrema_DistShapeShape();
  const vertex = mv.Vertex();
  try {
    dist.LoadS1(vertex);
    dist.LoadS2(face.wrapped as Parameters<typeof dist.LoadS2>[0]);
    if (!dist.Perform() || !dist.IsDone()) return Infinity;
    return dist.Value();
  } finally {
    dist.delete();
    vertex.delete();
    mv.delete();
    pnt.delete();
  }
}

/**
 * A face's middle, axes and size in world space, from its exact edges and exact bounds (a round
 * face's middle is not the middle of its display polygon).
 */
function describeFace(face: Face, normal: Vec3, point: Vec3, world: readonly number[]): FaceInfo {
  const planar = face.geomType === 'PLANE';
  const boundsIn = (m: readonly number[]): Aabb => {
    const c = applyTransform(face.clone() as unknown as Shape3D, matrixToTransform(m));
    try {
      return boundsOf(c);
    } finally {
      safeDelete(c);
    }
  };
  if (!planar) {
    const b = boundsIn(mat4.identity());
    const mid: Vec3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
    return { planar, origin: mat4.transformPoint(world, mid), axes: faceAxes(normal), half: [0, 0] };
  }
  const lines: [Vec3, Vec3][] = [];
  for (const e of face.edges) {
    try {
      if (e.geomType !== 'LINE') continue;
      const a = e.startPoint, b = e.endPoint;
      lines.push([mat4.transformPoint(world, a.toTuple()), mat4.transformPoint(world, b.toTuple())]);
      a.delete();
      b.delete();
    } finally {
      e.delete();
    }
  }
  const axes = faceAxes(normal, lines);
  const { x, y, n } = axes;
  // The face seen from its own frame, with the resolved point at the origin.
  const frame = [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, n[0], n[1], n[2], 0, point[0], point[1], point[2], 1];
  const b = boundsIn(mat4.multiply(mat4.invertRigid(frame), world));
  return {
    planar, axes,
    origin: mat4.transformPoint(frame, [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, 0]),
    half: [(b.max[0] - b.min[0]) / 2, (b.max[1] - b.min[1]) / 2],
  };
}

const BOUNDS_MEMO_MAX = 2000;

class EmptyError extends Error {
  constructor() {
    super('Result is empty (zero volume)');
  }
}

const EMPTY_PIECE = 'Nothing of the part is left in this piece. Put the part back together and cut it in another place.';

/** The volumes of the pieces may miss the whole by this share: balls and rings are measured to about 2e-5, flat faces to 1e-8. */
const CUT_ROUNDING = 1e-4;

/** Between steps of a long build: yield if the slice is used up, stop if superseded. */
type Checkpoint = () => Promise<void>;
const noCheckpoint: Checkpoint = async () => undefined;

const boundsOf = (shape: Shape3D): Aabb => exactBounds(shape.wrapped);

/** Display tessellation for a part of the given size (adaptive; see modelingDefaults). */
export function displayTessellationFor(quality: 'performance' | 'quality', bounds: Aabb | null, detailed = false): { tolerance: number; angularTolerance: number } {
  const d = modelingDefaults.displayTessellation[quality];
  const diag = bounds ? Math.hypot(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]) : 0;
  const t = Math.min(d.maxTolerance, Math.max(d.minTolerance, diag * d.relative));
  // Round to 0.0005 mm so tiny size changes keep the same tessellation settings.
  return { tolerance: Math.round(t * 2000) / 2000, angularTolerance: detailed ? Math.max(d.angularTolerance, modelingDefaults.displayTessellation.detailed.angularTolerance) : d.angularTolerance };
}

/** Whether a part is, or is made with, a solid opened from a file. */
function holdsImported(nodes: Record<NodeId, SceneNode>, id: NodeId): boolean {
  const n = nodes[id];
  return n?.kind === 'imported' || (n?.kind === 'group' && n.childIds.some((c) => holdsImported(nodes, c)));
}

/** Whether it has a thread, its own or one cut into it. */
const ownThread = (n: SceneNode): boolean => (n.kind === 'mechanical' && isThreaded(n.part)) || !!n.features?.some((f) => f.kind === 'hardware' && f.type === 'threaded' && !f.suppressed);
/** Whether a part has a thread or slanted teeth: surfaces that turn on their way up. */
function hasThread(nodes: Record<NodeId, SceneNode>, id: NodeId): boolean {
  const n = nodes[id];
  if (!n) return false;
  return ownThread(n) || (n.kind === 'mechanical' && n.part.type === 'gear' && n.part.slant !== 'straight') || (n.kind === 'group' && n.childIds.some((c) => hasThread(nodes, c)));
}
const coarser = (a: { tolerance: number; angularTolerance: number }, b: typeof a): typeof a => ({ tolerance: Math.max(a.tolerance, b.tolerance), angularTolerance: Math.max(a.angularTolerance, b.angularTolerance) });

/** Faces that meet at less than this are one surface to the eye; `polyMesh` uses the same angle. */
const SMOOTH_DOT = Math.cos((25 * Math.PI) / 180);

/**
 * The outlines of a joined or cut part without the lines between faces that run on into each other. A
 * stamp or cutter has thousands of small wall faces; drawn one by one they hide its shape.
 */
function feature(lines: ArrayLike<number>, pos: ArrayLike<number>, tri: ArrayLike<number>): Float32Array {
  const f = Math.fround, at = (a: ArrayLike<number>, i: number) => `${f(a[i * 3]!)},${f(a[i * 3 + 1]!)},${f(a[i * 3 + 2]!)}`;
  const want = new Map<string, number[][]>(), name = (p: string, q: string) => (p < q ? `${p}|${q}` : `${q}|${p}`);
  for (let i = 0; i < lines.length / 3; i += 2) want.set(name(at(lines, i), at(lines, i + 1)), []);
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [tri[t]!, tri[t + 1]!, tri[t + 2]!];
    const [ka, kb, kc] = [at(pos, a), at(pos, b), at(pos, c)];
    let n: number[] | null = null;
    for (const k of [name(ka, kb), name(kb, kc), name(kc, ka)]) {
      const faces = want.get(k);
      if (!faces) continue;
      if (!n) {
        const u = [0, 1, 2].map((x) => pos[b * 3 + x]! - pos[a * 3 + x]!), v = [0, 1, 2].map((x) => pos[c * 3 + x]! - pos[a * 3 + x]!);
        n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        const l = Math.hypot(...n) || 1;
        n = n.map((x) => x / l);
      }
      faces.push(n);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < lines.length / 3; i += 2) {
    const n = want.get(name(at(lines, i), at(lines, i + 1)))!;
    if (n.length === 2 && n[0]![0]! * n[1]![0]! + n[0]![1]! * n[1]![1]! + n[0]![2]! * n[1]![2]! > SMOOTH_DOT) continue;
    for (let k = 0; k < 6; k++) out.push(lines[i * 3 + k]!);
  }
  return new Float32Array(out);
}

/** Lines round the flat faces only: along every turn of a thread they would paint it black. */
function flatLines(shape: Shape3D, how: { tolerance: number; angularTolerance: number }): { lines: number[] } {
  const lines: number[] = [];
  for (const f of shape.faces) { if (f.geomType === 'PLANE') for (const v of f.meshEdges(how).lines) lines.push(v); f.delete(); }
  return { lines };
}

/** `lines`: all, those of a joined or cut part, or those of one with surfaces that turn on their way up. */
function toMeshData(shape: Shape3D, tolerance: number, angularTolerance: number, lines: 'all' | 'joined' | 'turned' = 'all'): MeshData {
  const m = meshInParts(shape, { tolerance, angularTolerance });
  const e = lines === 'turned' ? flatLines(shape, { tolerance, angularTolerance }) : shape.meshEdges({ tolerance, angularTolerance });
  const faceGroups = new Uint32Array(m.faceGroups.length * 3);
  m.faceGroups.forEach((g: { start: number; count: number; faceId: number }, i: number) => {
    faceGroups[i * 3] = g.start;
    faceGroups[i * 3 + 1] = g.count;
    faceGroups[i * 3 + 2] = g.faceId;
  });
  return {
    positions: new Float32Array(m.vertices),
    normals: new Float32Array(m.normals),
    indices: new Uint32Array(m.triangles),
    faceGroups,
    edges: lines === 'joined' ? feature(e.lines, m.vertices, m.triangles) : new Float32Array(e.lines),
  };
}

/**
 * Yield to the event loop so newer requests (and cancellation) can arrive. setTimeout(0) is
 * clamped to >= 4 ms once nested, which cost ~200 ms per 50-node evaluation; a MessageChannel
 * task is not clamped. Callers yield only after a time slice, not after every node.
 */
const yieldResolvers: Array<() => void> = [];
let yieldChannel: MessageChannel | null = null;
function yieldToEventLoop(): Promise<void> {
  // Node (tests, fixture generator): setImmediate is unclamped and, unlike an open
  // MessageChannel port, does not keep the process alive after the work is done.
  if (typeof setImmediate === 'function') return new Promise((r) => setImmediate(r));
  if (typeof MessageChannel === 'undefined') return new Promise((r) => setTimeout(r, 0));
  if (!yieldChannel) {
    yieldChannel = new MessageChannel();
    yieldChannel.port1.onmessage = () => yieldResolvers.shift()?.();
  }
  return new Promise((r) => {
    yieldResolvers.push(r);
    yieldChannel!.port2.postMessage(null);
  });
}
const YIELD_SLICE_MS = 8;

/**
 * Evaluates the document's scene tree into exact OCCT solids.
 * Shapes are cached by geometry key (content hash), so pure transform edits never rebuild geometry.
 */
/** Content hash of outline regions, computed once per (immutable) regions array. */
const regionHashes = new WeakMap<object, string>();
function regionsHash(regions: readonly ProfileRegion[]): string {
  let h = regionHashes.get(regions);
  if (!h) {
    h = hashString(JSON.stringify(regions));
    regionHashes.set(regions, h);
  }
  return h;
}

/** A reference to a child of a group in a cached error: its place among the group's built children. */
const CHILD_REF = /\uE000([\d/]+)\uE000/g; // a private-use character, never in names or messages
const childRef = (path: string) => `\uE000${path}\uE000`;

export class Evaluator {
  private drafts = new Map<NodeId, NonNullable<Parameters<typeof buildStampNode>[2]>>();
  private draftsFor(id: NodeId) {
    let cache = this.drafts.get(id);
    if (!cache) this.drafts.set(id, cache = { pieces: new Map() });
    return cache;
  }
  private shapes = new ShapeCache(400);
  private meshes = new Map<string, MeshData>();
  /** Imported mesh parts: the key of the triangle strings they had last time. */
  private meshKeys = new Map<NodeId, { p: string; i: string; key: string }>();
  /** The same for solids opened from a STEP file. */
  private importedKeys = new Map<NodeId, { shape: string; key: string }>();
  /** World bounds of rotated/mirrored placements, keyed by geometry key + transform chain. */
  private boundsMemo = new Map<string, Aabb>();
  private latestGeneration = -1;
  /** What the last evaluation used, and what was built ahead of the next one (see `prepare`): geometry key to the drafts of a stamp. */
  private live = new Set<string>();
  private ahead = new Map<string, NonNullable<Parameters<typeof buildStampNode>[2]> | null>();

  /** Geometry key: depends only on geometry-defining content, never on the node's own place (an overhang chamfer reads its turn). */
  /** Stamp artwork + backing inputs → hash of the backing outline the cutter follows (recent ones kept). */
  private backingKeys = new Map<string, string>();
  private backingKey(st: StampNode): string {
    const params = stampParams(st.settings, st.artwork);
    const input = regionsHash(st.artwork.detail) + regionsHash(st.artwork.silhouette) + hashString(stableStringify(backingInputs(params)));
    let k = this.backingKeys.get(input);
    if (k === undefined) {
      try {
        const fit = stampBackingFit(st.artwork.detail, st.artwork.silhouette, params);
        // Identical plates can hide different openings. Keep those warnings current too.
        k = 'b' + regionsHash(fit.backing) + ':' + regionsHash(fit.closed) + ':' + fit.openings;
      } catch {
        k = 'i' + input; // the build reports the error; keep the old, input-based key
      }
      if (this.backingKeys.size >= 64) this.backingKeys.delete(this.backingKeys.keys().next().value!);
      this.backingKeys.set(input, k);
    }
    return k;
  }
  private geomKey(nodes: Record<NodeId, SceneNode>, id: NodeId, memo: Map<NodeId, string | null>): string | null {
    if (memo.has(id)) return memo.get(id)!;
    const n = nodes[id];
    let key: string | null = null;
    if (n) {
      if (n.kind === 'primitive') {
        key = 'p' + hashString(stableStringify({ k: n.primitive, p: n.params, fit: n.fitStep }));
      } else if (n.kind === 'imported') {
        const seen = this.importedKeys.get(id);
        const solid = seen?.shape === n.shape ? seen.key : hashString(n.shape);
        this.importedKeys.set(id, { shape: n.shape, key: solid });
        key = 'i' + solid + ':' + n.scale;
      } else if (n.kind === 'profile') {
        key = 'o' + regionsHash(n.regions) + ':' + n.height;
      } else if (n.kind === 'stamp') {
        key = 's' + regionsHash(n.artwork.detail) + regionsHash(n.artwork.silhouette) + hashString(stableStringify(n.settings)) + (n.artwork.detailHeights ? 'h' + hashString(stableStringify(n.artwork.detailHeights)) : '');
      } else if (n.kind === 'cutter') {
        // Follows its stamp's outline: the stamp's artwork and backing settings are part of the key.
        const st = n.stampId ? nodes[n.stampId] : undefined;
        // Only the stamp settings its backing reads (review 2026-12-11): a check-only or recess-wall edit
        // of the stamp leaves the cutter cached.
        // The cutter reads only the stamp's backing outline: key on that outline, so an artwork edit
        // that leaves the outline unchanged (a piece's height, a detail inside it) keeps the cutter.
        key = 'c' + hashString(stableStringify(n.settings)) + (st && st.kind === 'stamp' ? this.backingKey(st) : ':none')
          // The locks stand clear of the handle, whose place follows the whole picture.
          + (st?.kind === 'stamp' && (st.settings.duoLock || n.settings.keepLockHoles) ? ':' + this.geomKey(nodes, st.id, memo) + (borrowedLocks(nodes, n.id).length ? ':b' : '') : '');
      } else if (n.kind === 'handle') {
        key = 'h' + hashString(stableStringify(n.settings));
      } else if (n.kind === 'lockPart') {
        key = 'd' + duolockParts.revision + n.part;
      } else if (n.kind === 'text') {
        // The generated outlines define the geometry (the text settings only produced them).
        // With no outlines the cached error names the cause, which depends on the text and font.
        key = 't' + regionsHash(n.regions) + ':' + n.heightMm + (n.regions.length ? '' : ':' + hashString(stableStringify({ e: !n.text.content.trim(), f: n.text.fontName })));
      } else if (n.kind === 'sketch') {
        key = 'k' + hashString(stableStringify({ s: n.sketch, o: n.operation }));
      } else if (n.kind === 'loft') {
        key = 'l' + hashString(stableStringify({ s: n.sections, r: n.ruled }));
      } else if (n.kind === 'sweep') {
        key = 'w' + hashString(stableStringify({ p: n.profile, q: n.path }));
      } else if (n.kind === 'mechanical') {
        key = 'm' + hashString(stableStringify(n.part));
      } else {
        if (n.kind === 'mesh') return null;
        const parts = n.childIds
          .map((c) => {
            const cn = nodes[c];
            if (!cn || !cn.visible) return null;
            const ck = this.geomKey(nodes, c, memo);
            return ck ? { k: ck, t: cn.transform, r: cn.role } : null;
          })
          .filter(Boolean);
        key = 'g' + hashString(stableStringify({ op: n.op, c: parts }));
      }
    }
    // The feature history is part of the geometry (suppressed features are not). Each active
    // feature keeps its list position, which a cached "Feature N: ..." error refers to.
    if (key && n && hasActiveFeatures(n.features))
      key += '|f' + hashString(stableStringify(n.features!.map(({ id: _id, ...f }, i) => ({ ...f, i })).filter((f) => !f.suppressed)));
    // The overhang chamfer follows the way the part lies: its turn and mirroring (not its place) are geometry too.
    if (key && n && hasOverhangChamfer(n.features)) key += '|u' + localUp(nodes, id).join(',');
    // A thread is made the other way round where the part is mirrored, so that it still takes what is screwed into it.
    if (key && n && ownThread(n) && isMirrored(nodes, id)) key += '|m';
    memo.set(id, key);
    return key;
  }

  /** Replace the child references of a cached group error with the current names of those children. */
  private childNames(nodes: Record<NodeId, SceneNode>, id: NodeId, memo: Map<NodeId, string | null>, msg: string): string {
    return msg.replace(CHILD_REF, (_m, path: string) => {
      let cur: NodeId | undefined = id;
      for (const k of path.split('/')) {
        const n: SceneNode | undefined = cur ? nodes[cur] : undefined;
        cur = n && n.kind === 'group' ? n.childIds.filter((c) => nodes[c]?.visible && this.geomKey(nodes, c, memo))[Number(k)] : undefined;
      }
      return (cur && nodes[cur]?.name) || 'a part of the group';
    });
  }

  /**
   * Build (or fetch) the exact shape for a node. Groups pass `cp` between child builds and
   * boolean steps, so a superseded evaluation stops there (one OCCT call is the smallest
   * interruptible unit). Cancellation is never cached as an error.
   */
  private async build(nodes: Record<NodeId, SceneNode>, id: NodeId, key: string, memo: Map<NodeId, string | null>, stats: { built: number; hits: number }, cp: Checkpoint = noCheckpoint): Promise<CacheEntry> {
    const cached = this.shapes.get(key);
    if (cached) {
      stats.hits++;
      // A stamp built ahead: its next edit redraws only what changed, as if it had been built here.
      const drafts = this.ahead.get(key);
      if (drafts && !this.drafts.has(id)) this.drafts.set(id, drafts);
      return cached;
    }
    const n = nodes[id]!;
    let entry: CacheEntry;
    let extra: Pick<CacheEntry, 'issues' | 'info' | 'faces' | 'display' | 'hollow' | 'outer'> = {};
    let knownVolume: number | null = null;
    let lazyMake: (() => Shape3D) | null = null;
    let flat: FlatPiece | null;
    try {
      let shape!: Shape3D;
      if (n.kind === 'primitive') {
        shape = n.fitStep === undefined ? buildPrimitive(n.primitive, n.params) : buildFitCoupon(n.fitStep);
      } else if (n.kind === 'imported') {
        await cp();
        shape = await loadImported(n);
        // Its own size, before anything done to it, for the size fields.
        const { min, max } = boundsOf(shape);
        extra = { info: { widthMm: max[0] - min[0], depthMm: max[1] - min[1], heightMm: max[2] - min[2] } };
      } else if (n.kind === 'profile') {
        shape = buildProfile(n.regions, n.height);
      } else if (n.kind === 'text') {
        if (!n.regions.length) throw new Error(n.text.content.trim() ? `No letters could be drawn with ${n.text.fontName}.` : 'The text is empty.');
        shape = buildProfile(n.regions, n.heightMm);
      } else if (n.kind === 'stamp' || n.kind === 'cutter' || n.kind === 'handle') {
        await cp();
        await loadHandleSize(n);
        const b = n.kind === 'stamp' ? buildStampNode(n, true, this.draftsFor(id)) : n.kind === 'cutter' ? buildCutterNode(n, nodes) : buildHandleNode(n.settings);
        if (b.shape) shape = b.shape;
        else lazyMake = b.makeShape!;
        extra = { issues: b.issues, info: b.info, ...(b.faces ? { faces: b.faces, display: b.display, hollow: b.hollow } : {}) };
        // Exact blank volume minus the local OCCT cut, if present.
        if (b.faces) knownVolume = polyVolume(b.faces) - (b.removedVolume ?? 0);
      } else if (n.kind === 'lockPart') {
        shape = lockPart(n.part);
      } else if (n.kind === 'sketch') {
        shape = buildSketchSolid(n);
      } else if (n.kind === 'loft') {
        shape = buildLoft(n);
      } else if (n.kind === 'sweep') {
        shape = buildSweep(n);
      } else if (n.kind === 'mechanical') {
        await cp();
        const mirrored = isThreaded(n.part) && isMirrored(nodes, id);
        shape = buildMechanical(n.part, mirrored);
        extra = { outer: mirrored ? mechPoints(n.part).map(([x, y, z]) => [x, -y, z]) : mechPoints(n.part) };
      } else if (n.kind === 'mesh') {
        throw Error('Imported triangles are not exact solids.');
      } else if ((flat = await this.flatPiece(nodes, n, memo, stats, cp))) {
        const { makeShape, volume, ...rest } = flat;
        if (!rest.faces.length) throw new EmptyError();
        lazyMake = makeShape;
        extra = rest;
        knownVolume = volume;
      } else {
        // Every OCCT shape this group owns is in `owned` from the moment it exists until it is
        // handed on; `finally` frees whatever is left after a failure or cancellation.
        const owned = new Set<Shape3D>();
        try {
          const solids: Shape3D[] = [];
          const holes: Shape3D[] = [];
          let ki = -1;
          for (const c of n.childIds) {
            const cn = nodes[c];
            if (!cn || !cn.visible) continue;
            const ck = this.geomKey(nodes, c, memo);
            if (!ck) continue;
            ki++;
            const ce = await this.build(nodes, c, ck, memo, stats, cp);
            // The child is named by its place in the group, not its name: the cached error may be
            // shown for another group with the same geometry (review round 2, 2026-12-11).
            if (!ce.shape) throw new Error(`"${childRef(String(ki))}": ${(ce.error ?? 'no geometry').replace(CHILD_REF, (_m, p: string) => childRef(`${ki}/${p}`))}`);
            const placed = placedClone(ce.shape, cn.transform);
            owned.add(placed);
            (cn.role === 'hole' ? holes : solids).push(placed);
            await cp();
          }
          if (solids.length === 0) throw new Error('Group contains no solid objects');
          const consume = (a: Shape3D, b: Shape3D, next: Shape3D): Shape3D => {
            owned.add(next);
            owned.delete(a);
            safeDelete(a);
            owned.delete(b);
            safeDelete(b);
            return next;
          };
          let acc = solids[0]!;
          for (let i = 1; i < solids.length; i++) {
            const s = solids[i]!;
            acc = consume(acc, s, joined(acc, s, n.op === 'intersect' ? 'common' : 'fuse'));
            await cp();
          }
          for (const h of holes) {
            acc = consume(acc, h, joined(acc, h, 'cut'));
            await cp();
          }
          owned.delete(acc);
          shape = acc;
        } finally {
          for (const s of owned) safeDelete(s);
        }
      }
      if (lazyMake && hasActiveFeatures(n.features)) {
        // Features need the solid now.
        shape = lazyMake();
        lazyMake = null;
      }
      if (lazyMake && extra.faces) {
        // Planar-face parts: volume and bounds are exact from the faces; the B-rep waits until needed.
        const make = lazyMake;
        const lazy = { make, built: null as Shape3D | null };
        entry = { shape: null, volume: knownVolume!, localBounds: facesBounds(extra.faces), ...extra, lazy };
        Object.defineProperty(entry, 'shape', {
          enumerable: true,
          get: () => (lazy.built ??= lazy.make()),
        });
        stats.built++;
        this.shapes.set(key, entry);
        return entry;
      }
      if (hasActiveFeatures(n.features)) {
        try {
          await cp();
        } catch (e) {
          safeDelete(shape); // superseded: this shape is not cached anywhere yet
          throw e;
        }
        // Features change the solid: the planar-face shortcut and its exact volume no longer apply.
        shape = applyFeatures(shape, n.features, hasOverhangChamfer(n.features) ? localUp(nodes, id) : undefined, isMirrored(nodes, id));
        knownVolume = null;
        delete extra.faces;
        delete extra.display;
        delete extra.hollow;
        delete extra.outer;
      }
      try {
        const volume = knownVolume ?? volumeOf(shape);
        entry = volume > 1e-9 ? { shape, volume, localBounds: extra.outer ? boxRound(extra.outer) : boundsOf(shape), ...extra } : { shape, volume, localBounds: null, error: new EmptyError().message, ...extra };
      } catch (e) {
        safeDelete(shape);
        throw e;
      }
      stats.built++;
    } catch (e) {
      if (e instanceof CancelledError) throw e;
      // A WebAssembly fault is not this part's result: the kernel itself is broken (see fault.ts).
      if (isWasmFault(e)) throw e;
      entry = { shape: null, volume: e instanceof EmptyError ? 0 : null, localBounds: null, error: e instanceof Error ? e.message : String(e), ...(e instanceof BuildIssuesError ? { issues: e.issues, info: e.info } : {}) };
    }
    this.shapes.set(key, entry);
    return entry;
  }

  /** A piece of a straight cut whose part is made of flat faces (a stamp, a cutter), cut on those faces. */
  private async flatPiece(nodes: Record<NodeId, SceneNode>, n: GroupNode, memo: Map<NodeId, string | null>, stats: { built: number; hits: number }, cp: Checkpoint): Promise<FlatPiece | null> {
    const [part, keep] = n.childIds.map((c) => nodes[c]);
    if (!isPiece(n) || !part?.visible || part.role !== 'solid' || !keep?.visible || keep.role !== 'solid') return null;
    if (keep.kind !== 'primitive' || keep.primitive !== 'box' || keep.fitStep !== undefined || hasActiveFeatures(keep.features)) return null;
    const key = this.geomKey(nodes, part.id, memo);
    if (!key) return null;
    const { faces, lazy, display, hollow, error } = await this.build(nodes, part.id, key, memo, stats, cp);
    if (!faces || !lazy || error || (display && !hollow)) return null;
    await cp();
    const { width, depth, height } = keep.params, t = part.transform, make = lazy.make;
    const makeBox = () => applyTransform(buildPrimitive('box', keep.params), keep.transform);
    return cutPiece({ faces, hollow, transform: t }, { size: { width: width!, depth: depth!, height: height! }, transform: keep.transform }, applyTransform, makeBox, () => {
      const whole = applyTransform(make(), t), box = makeBox();
      try {
        return joined(whole, box, 'common');
      } finally {
        safeDelete(whole);
        safeDelete(box);
      }
    });
  }

  /** World bounds of a cached local shape under a chain of transforms (outermost first). */
  private worldBounds(key: string, entry: CacheEntry, chain: Transform[]): Aabb | null {
    if (!hasShape(entry) || !entry.localBounds) return null;
    const nonTrivial = chain.filter((t) => !isIdentity(t));
    if (nonTrivial.every((t) => t.rotation.every((v) => v === 0) && !t.mirror.some(Boolean))) {
      // Pure translations: exact shift without touching OCCT.
      const d = nonTrivial.reduce<[number, number, number]>((a, t) => [a[0] + t.position[0], a[1] + t.position[1], a[2] + t.position[2]], [0, 0, 0]);
      const b = entry.localBounds;
      return { min: [b.min[0] + d[0], b.min[1] + d[1], b.min[2] + d[2]], max: [b.max[0] + d[0], b.max[1] + d[1], b.max[2] + d[2]] };
    }
    const memoKey = key + '|' + stableStringify(nonTrivial);
    const hit = this.boundsMemo.get(memoKey);
    if (hit) return hit;
    if (entry.faces) {
      // Faceted parts: transform the vertices (exact) instead of building the solid.
      let m = mat4.identity();
      for (const t of chain) m = mat4.multiply(m, transformToMatrix(t));
      return this.rememberBounds(memoKey, facesBounds(entry.faces, m));
    }
    if (entry.outer) return this.rememberBounds(memoKey, boxRound(entry.outer, chain.reduce((m, t) => mat4.multiply(m, transformToMatrix(t)), mat4.identity())));
    let s = entry.shape!.clone() as Shape3D;
    for (let i = chain.length - 1; i >= 0; i--) s = applyTransform(s, chain[i]!); // frees s on failure
    let b: Aabb;
    try {
      b = boundsOf(s);
    } finally {
      safeDelete(s);
    }
    return this.rememberBounds(memoKey, b);
  }

  /** Bounded memo: the oldest entry goes once there are more than BOUNDS_MEMO_MAX. */
  private rememberBounds(memoKey: string, b: Aabb): Aabb {
    this.boundsMemo.set(memoKey, b);
    if (this.boundsMemo.size > BOUNDS_MEMO_MAX) this.boundsMemo.delete(this.boundsMemo.keys().next().value as string);
    return b;
  }

  /** Test hook: number of remembered transformed bounds. */
  boundsMemoSize(): number {
    return this.boundsMemo.size;
  }

  async evaluate(req: EvalRequest): Promise<EvalResponse> {
    this.evaluating++;
    try {
      return await this.evaluateNow(req);
    } finally {
      this.evaluating--;
    }
  }
  private evaluating = 0;

  private async evaluateNow(req: EvalRequest): Promise<EvalResponse> {
    const t0 = performance.now();
    this.latestGeneration = Math.max(this.latestGeneration, req.generation);
    const memo = new Map<NodeId, string | null>();
    const stats = { built: 0, hits: 0 };
    const results: NodeResult[] = [];
    const known = new Set(req.knownMeshKeys);
    // Yield once up front so a burst of requests collapses to the newest before any work.
    await yieldToEventLoop();
    if (req.generation < this.latestGeneration) {
      return { generation: req.generation, results: [], timings: { totalMs: performance.now() - t0, built: 0, cacheHits: 0 }, cancelled: true };
    }
    let lastYield = performance.now();
    const superseded = () => req.generation < this.latestGeneration;
    const cp: Checkpoint = async () => {
      this.onCheckpoint?.();
      if (superseded()) throw new CancelledError();
      if (performance.now() - lastYield > YIELD_SLICE_MS) {
        await yieldToEventLoop();
        lastYield = performance.now();
        if (superseded()) throw new CancelledError();
      }
    };

    const visit = async (id: NodeId, chain: Transform[], isRoot: boolean): Promise<void> => {
      const n = req.nodes[id];
      if (!n) return;
      if (superseded()) throw new CancelledError();
      if (n.kind === 'mesh') {
        // Hashing tens of megabytes on every change is slow: the same strings keep their key.
        const seen = this.meshKeys.get(id);
        const key = seen && seen.p === n.positions && seen.i === n.indices ? seen.key : 'mesh-' + hashString(n.positions) + '-' + hashString(n.indices);
        this.meshKeys.set(id, { p: n.positions, i: n.indices, key });
        const palette = n.paint?.colours.map(c => { const f = req.filamentColours?.[c.filamentId ?? '']; return f && f !== c.near ? f : c.hex; });
        const meshKey = key + ':triangles' + (n.texts || n.holes ? ':text' : '') + (n.paint ? hashString(n.paint.of) + palette!.join('') : '');
        const { mesh, bounds, localBounds } = importedDisplay(n, this.meshes.get(meshKey), palette);
        this.meshes.set(meshKey, mesh);
        results.push({ id, geomKey: key, meshKey, bounds, localBounds, volume: null, ...(!known.has(meshKey) && { mesh }) });
        await cp();
        return;
      }
      const key = this.geomKey(req.nodes, id, memo);
      const myChain = [...chain, n.transform];
      if (!key) {
        results.push({ id, geomKey: null, meshKey: null, bounds: null, localBounds: null, volume: null, error: 'No geometry' });
        return;
      }
      const entry = await this.build(req.nodes, id, key, memo, stats, cp);
      const result: NodeResult = {
        id,
        geomKey: key,
        meshKey: hasShape(entry) ? `${key}:${req.quality}` : null,
        bounds: this.worldBounds(key, entry, myChain),
        localBounds: entry.localBounds,
        volume: entry.volume,
      };
      if (entry.error) result.error = isPiece(n) && entry.volume !== null ? EMPTY_PIECE : this.childNames(req.nodes, id, memo, entry.error);
      if (entry.issues?.length) result.issues = entry.issues;
      if (entry.info) result.info = entry.info;
      // A mesh the client still holds (undo, redo) is not made again.
      if (isRoot && hasShape(entry) && result.meshKey && !known.has(result.meshKey)) result.mesh = this.displayMesh(req, id, result.meshKey, entry);
      results.push(result);
      await cp();
      if (n.kind === 'group') for (const c of n.childIds) await visit(c, myChain, false);
    };

    const cancelled = (): EvalResponse => ({ generation: req.generation, results: [], timings: { totalMs: performance.now() - t0, built: stats.built, cacheHits: stats.hits }, cancelled: true });
    try {
      for (const r of req.rootIds) {
        const n = req.nodes[r];
        if (!n || !n.visible) continue;
        await visit(r, [], true);
      }
    } catch (e) {
      if (e instanceof CancelledError) return cancelled();
      throw e;
    }
    // A newer state may have been requested during the last step: never report this one as current.
    if (superseded()) return cancelled();
    this.live = new Set(results.map(r => r.geomKey ?? ''));
    this.ahead.clear();
    this.keepOnly(this.live);
    for (const id of this.drafts.keys()) if (!memo.has(id)) this.drafts.delete(id);
    for (const id of this.importedKeys.keys()) if (!memo.has(id)) this.importedKeys.delete(id);
    return { generation: req.generation, results, timings: { totalMs: performance.now() - t0, built: stats.built, cacheHits: stats.hits } };
  }

  private displayMesh(req: Pick<EvalRequest, 'nodes' | 'quality'>, id: NodeId, meshKey: string, entry: CacheEntry): MeshData {
    let mesh = this.meshes.get(meshKey);
    if (!mesh) {
      const usual = displayTessellationFor(req.quality, entry.localBounds, holdsImported(req.nodes, id) && entry.shape !== null && countFaces(entry.shape.wrapped) > modelingDefaults.displayTessellation.detailed.faces), turned = hasThread(req.nodes, id), tess = turned ? coarser(usual, boltDefaults.mesh.display) : usual;
      mesh = entry.display ? entry.display(s => toMeshData(s, tess.tolerance, tess.angularTolerance), `${tess.tolerance}:${tess.angularTolerance}`) : entry.faces ? polyMesh(entry.faces) : toMeshData(entry.shape!, tess.tolerance, tess.angularTolerance, turned ? 'turned' : ['group', 'mechanical'].includes(req.nodes[id]!.kind) ? 'joined' : 'all');
      this.meshes.set(meshKey, mesh);
      if (this.meshes.size > 400) this.meshes.delete(this.meshes.keys().next().value as string);
    }
    return mesh;
  }

  private keepOnly(keys: Set<string>): void {
    this.shapes.retain(keys);
    for (const k of this.meshes.keys()) if (!keys.has(k.slice(0, k.lastIndexOf(':')))) this.meshes.delete(k);
  }

  /**
   * Build parts that will most likely be added next (a cookie set whose picture is ready), so that they are there
   * at once. Any evaluation asked for meanwhile goes first and finds what is finished by then: parts are found by
   * their content, not by their id. Only the newest of these is kept, and nothing of it once a design without it
   * is evaluated.
   */
  async prepare(req: Pick<EvalRequest, 'nodes' | 'rootIds' | 'quality'>): Promise<void> {
    // What an evaluation holds must not be cleared away under it.
    if (this.evaluating) return;
    const turn = ++this.turn, at = this.latestGeneration, memo = new Map<NodeId, string | null>();
    const cp: Checkpoint = async () => {
      await yieldToEventLoop();
      if (turn !== this.turn || at !== this.latestGeneration) throw new CancelledError();
    };
    try {
      await cp();
      const keys = req.rootIds.map((id) => [id, this.geomKey(req.nodes, id, memo)] as const);
      for (const k of this.ahead.keys()) if (!keys.some(([, x]) => x === k)) this.ahead.delete(k);
      this.keepOnly(new Set([...this.live, ...keys.map(([, k]) => k ?? '')]));
      for (const [id, key] of keys) {
        if (!key || req.nodes[id]!.kind === 'mesh') continue;
        const entry = await this.build(req.nodes, id, key, memo, { built: 0, hits: 0 }, cp);
        if (hasShape(entry)) this.displayMesh(req, id, `${key}:${req.quality}`, entry);
        if (!this.ahead.get(key)) this.ahead.set(key, this.drafts.get(id) ?? null);
        this.drafts.delete(id);
        await cp();
      }
    } catch (e) {
      if (!(e instanceof CancelledError)) throw e;
    }
  }
  private turn = 0;

  /** Test hook, called at every cancellation checkpoint. */
  onCheckpoint: (() => void) | undefined;

  /** Mark a newer document generation as requested, so an in-flight evaluation stops early. */
  supersede(generation: number): void {
    this.latestGeneration = Math.max(this.latestGeneration, generation);
  }

  /**
   * World-placed exact solids for export (visible solid roots, or `only`). Caller must delete.
   * Only error-free solids with positive volume are exportable: an empty intersection or a
   * failed boolean is reported by name instead of producing an empty file.
   */
  private async exportShapes(req: ExportRequest): Promise<Array<{ id: NodeId; name: string; color: string; shape: Shape3D }>> {
    return (await this.exportItems(req, false)).map((x) => ({ ...x, shape: x.shape! }));
  }

  /**
   * The parts to export. With `faceted`, a part whose exact solid is its planar faces (stamps,
   * cutters; CX-12 V7 seats included) is returned as those faces instead of a B-rep: building and
   * re-tessellating a 45k-face solid took ~40 s, while the faces are already its exact boundary.
   */
  private async exportItems(req: ExportRequest, faceted: boolean): Promise<ExportItem[]> {
    const memo = new Map<NodeId, string | null>();
    const stats = { built: 0, hits: 0 };
    const ids = req.only ?? req.rootIds;
    const out: ExportItem[] = [];
    const first = new Map<string, { item: ExportItem; back: number[] }>();
    try {
      for (const id of ids) {
        const n = req.nodes[id];
        if (!n || !n.visible || n.role === 'hole' || n.parentId) continue;
        if (n.kind === 'mesh') {
          // Imported triangles go out as they are, placed by the part's transform (W-26a).
          if (!faceted) throw new Error(`Cannot save "${n.name}" as STEP: it is an imported mesh, not an exact solid. Save it as 3MF or STL instead.`);
          const { positions, indices } = triangles(n);
          out.push({ id, name: n.name, color: n.color, display: () => ({ positions, indices }) as never, matrix: transformToMatrix(n.transform) });
          continue;
        }
        const key = this.geomKey(req.nodes, id, memo);
        if (!key) continue;
        const entry = await this.build(req.nodes, id, key, memo, stats);
        // Checked before `shape`, which would build a lazy exact solid.
        if (faceted && entry.faces && !entry.error && entry.volume !== null && entry.volume > 1e-9) {
          out.push({ id, name: n.name, color: n.color, faces: entry.faces, display: entry.display, matrix: transformToMatrix(n.transform) });
          continue;
        }
        if (!entry.shape || entry.error || !(entry.volume !== null && entry.volume > 1e-9)) {
          throw new Error(`Cannot export "${n.name}": ${entry.error ? this.childNames(req.nodes, id, memo, entry.error) : 'it has no solid volume'}`);
        }
        const own = transformToMatrix(n.transform), one = first.get(key);
        if (faceted && one) {
          out.push({ id, name: n.name, color: n.color, like: one.item, matrix: mat4.multiply(own as never, one.back as never) });
          continue;
        }
        const item: ExportItem = { id, name: n.name, color: n.color, shape: placedClone(entry.shape, n.transform) };
        first.set(key, { item, back: mat4.invertRigid(own as never) });
        out.push(item);
      }
    } catch (e) {
      for (const s of out) safeDelete(s.shape);
      throw e;
    }
    if (out.length === 0) throw new Error('Nothing to export: no visible solid objects');
    return out;
  }

  /**
   * Fine, manufacturing-grade tessellation in world space. Never the display mesh.
   * Float32 mesh formats lose precision far from the origin, so objects beyond
   * `maxExportCoordinateMm` are rejected with a message rather than exported inaccurately.
   */
  async exportMeshes(req: ExportRequest, tolerance: number = modelingDefaults.exportTessellation.tolerance, angularTolerance: number = modelingDefaults.exportTessellation.angularTolerance): Promise<ExportMesh[]> {
    const items = await this.exportItems(req, true);
    try {
      const limit = modelingDefaults.maxExportCoordinateMm;
      const tooFar = (name: string, far: number) => {
        if (far > limit) {
          throw new Error(
            `Cannot export "${name}" accurately: it lies ${Math.round(far)} mm from the origin. Mesh files store 32-bit coordinates, so move it within ${limit} mm of the origin first.`,
          );
        }
      };
      for (const { id, name, shape } of items) {
        if (!shape) continue;
        const quick = hasThread(req.nodes, id) && boxOf(shape.wrapped, false), b = quick ? { min: quick.slice(0, 3), max: quick.slice(3) } : boundsOf(shape);
        tooFar(name, Math.max(...b.min.map(Math.abs), ...b.max.map(Math.abs)));
      }
      // A plate of 169 equal handles took 18 s when each was meshed on its own (2026-12-16).
      const reused = new Set(items.flatMap((i) => (i.like ? [i.like] : [])));
      const meshed = new Map<ExportItem, { positions: Float32Array; indices: Uint32Array }>();
      return items.map((item) => {
        const { id, name, color, shape, faces, display, matrix, like } = item;
        let raw: { positions: Float32Array; indices: Uint32Array };
        if (shape) {
          const m = meshInParts(shape, hasThread(req.nodes, id) ? coarser({ tolerance, angularTolerance }, boltDefaults.mesh.file) : { tolerance, angularTolerance });
          raw = { positions: new Float32Array(m.vertices), indices: new Uint32Array(m.triangles) };
        } else if (like) {
          // Its own index list: the worker hands every mesh over with its memory.
          const m = meshed.get(like)!;
          raw = placeMesh(m.positions, m.indices.slice(), matrix!);
          let far = 0;
          for (const v of raw.positions) far = Math.max(far, Math.abs(v));
          tooFar(name, far);
        } else {
          // Planar faces triangulate exactly; only curved seat walls are tessellated (export tolerance).
          const m = display ? display((s) => toMeshData(s, tolerance, angularTolerance), `${tolerance}:${angularTolerance}`) : polyMesh(faces!);
          raw = placeMesh(m.positions, m.indices, matrix!);
          let far = 0;
          for (const v of raw.positions) far = Math.max(far, Math.abs(v));
          tooFar(name, far);
        }
        // A mesh used again was welded already. A painted mesh keeps its triangles exactly, one colour each
        // (welded when it was opened); every other mesh is welded here as before.
        const painted = ((n) => n?.kind === 'mesh' && !!n.paint)(req.nodes[id]);
        const welded = like || painted ? raw : weldMesh(raw.positions, raw.indices);
        if (reused.has(item)) meshed.set(item, welded);
        if (welded.indices.length === 0) throw new Error(`Cannot export "${name}": tessellation produced no triangles`);
        return { id, name, color, positions: welded.positions, indices: welded.indices };
      });
    } finally {
      for (const s of items) safeDelete(s.shape);
    }
  }

  /** A file for printing is not made with a part that is below its standard, also inside a group. */
  private async refuseFaults(req: ExportRequest): Promise<void> {
    const memo = new Map<NodeId, string | null>(), stats = { built: 0, hits: 0 };
    const look = async (id: NodeId): Promise<void> => {
      const n = req.nodes[id];
      if (!n?.visible || n.role === 'hole') return;
      if (n.kind === 'group') for (const c of n.childIds) await look(c);
      const key = n.kind === 'stamp' || n.kind === 'cutter' ? this.geomKey(req.nodes, id, memo) : null, wrong = key && (await this.build(req.nodes, id, key, memo, stats)).issues?.find((i) => i.severity === 'error');
      if (wrong) throw new Error(`"${n.name}" has a geometry problem: ${wrong.message}`);
    };
    for (const id of req.only ?? req.rootIds) if (!req.nodes[id]?.parentId) await look(id);
  }

  /** Binary STL bytes, encoded here in the worker so large exports never block the UI. */
  async exportStl(req: ExportRequest): Promise<{ bytes: Uint8Array; objects: number; triangles: number }> {
    await this.refuseFaults(req);
    const meshes = await this.exportMeshes(req);
    const bytes = writeBinaryStl(meshes);
    return { bytes, objects: meshes.length, triangles: meshes.reduce((s, m) => s + m.indices.length / 3, 0) };
  }

  /**
   * Snap a display-mesh hit to the exact B-rep surface: find the face of the root's shape whose
   * surface is nearest the hit (and faces the same way), project onto it, and return the exact
   * world point and outward normal. The projected point must lie on the trimmed face itself (not
   * just its underlying surface, e.g. not inside a tube's bore). Returns null if no face is
   * within 0.5 mm.
   */
  async resolveFace(q: FaceQuery): Promise<ExactFaceHit | null> {
    const n = q.nodes[q.id];
    if (!n || n.parentId) return null;
    const key = this.geomKey(q.nodes, q.id, new Map());
    if (!key) return null;
    const entry = await this.build(q.nodes, q.id, key, new Map(), { built: 0, hits: 0 });
    if (!entry.shape) return null;
    const world = transformToMatrix(n.transform);
    const inv = mat4.invertRigid(world);
    const p = mat4.transformPoint(inv, q.point);
    const dn = vec3.normalize(mat4.transformDirection(inv, q.normal));
    const slack = 0.25 + modelingDefaults.displayTessellation.performance.maxTolerance;
    let best: { d: number; point: Vec3; normal: Vec3 } | null = null;
    let bestFace: Face | null = null;
    for (const face of entry.shape.faces) {
      let keep = false;
      try {
        // The quick box is never smaller than the face: at worst a face too many is looked at.
        const box = boxOf(face.wrapped, false);
        if (!box || p.some((v, i) => v < box[i]! - slack || v > box[i + 3]! + slack)) continue;
        // uvCoordinates returns raw surface parameters; pointOnSurface expects them normalised
        // to the face's UV bounds (replicad 1.2), so convert before projecting back.
        const [u, v] = face.uvCoordinates(p);
        const { uMin, uMax, vMin, vMax } = face.UVBounds;
        const qv = face.pointOnSurface(uMax > uMin ? (u - uMin) / (uMax - uMin) : 0, vMax > vMin ? (v - vMin) / (vMax - vMin) : 0);
        const qp = qv.toTuple() as Vec3;
        qv.delete();
        const nv = face.normalAt(qp);
        const nn = vec3.normalize(nv.toTuple() as Vec3);
        nv.delete();
        if (vec3.dot(nn, dn) < 0.3) continue;
        const d = vec3.length(vec3.sub(qp, p));
        if (best && d >= best.d) continue;
        if (distanceToFace(qp, face) > 1e-6) continue; // outside the face's trimming boundary
        best = { d, point: qp, normal: nn };
        if (q.describe) {
          safeDelete(bestFace);
          bestFace = face;
          keep = true;
        }
      } catch {
        /* a face whose surface cannot be projected onto is skipped */
      } finally {
        if (!keep) face.delete();
      }
    }
    if (!best || best.d > 0.5) {
      safeDelete(bestFace);
      return null;
    }
    const wn = vec3.normalize(mat4.transformDirection(world, best.normal));
    const wp = mat4.transformPoint(world, best.point);
    const r = (x: number) => cleanNumber(x, 9);
    const hit: ExactFaceHit = { point: [r(wp[0]), r(wp[1]), r(wp[2])], normal: [r(wn[0]), r(wn[1]), r(wn[2])], correctionMm: best.d };
    if (bestFace) {
      try {
        hit.face = describeFace(bestFace, hit.normal, hit.point, world);
      } finally {
        safeDelete(bestFace);
      }
    }
    return hit;
  }

  /**
   * Exact mass properties of one or two placed top-level objects, and the minimum distance
   * between two (OCCT BRepGProp / BRepExtrema on the B-rep, never the display mesh).
   */
  async properties(q: PropertiesQuery): Promise<PropertiesResult> {
    if (q.ids.length < 1 || q.ids.length > 2) throw new Error('Pick one or two objects to measure.');
    const shapes = await this.exportShapes({ nodes: q.nodes, rootIds: q.rootIds, only: q.ids });
    try {
      const r = (x: number) => cleanNumber(x, 9);
      const objects = shapes.map(({ id, shape }) => {
        const vp = measureShapeVolumeProperties(shape);
        const sp = measureShapeSurfaceProperties(shape);
        try {
          const c = vp.centerOfMass;
          return { id, volume: r(vp.volume), area: r(sp.area), centreOfMass: [r(c[0]), r(c[1]), r(c[2])] as [number, number, number] };
        } finally {
          vp.delete();
          sp.delete();
        }
      });
      const out: PropertiesResult = { objects };
      if (shapes.length === 2) {
        const oc = getOC();
        const d = new oc.BRepExtrema_DistShapeShape();
        try {
          d.LoadS1(shapes[0]!.shape.wrapped as never);
          d.LoadS2(shapes[1]!.shape.wrapped as never);
          if (!d.Perform() || !d.IsDone() || d.NbSolution() < 1) throw new Error('The distance could not be measured.');
          const p1 = d.PointOnShape1(1), p2 = d.PointOnShape2(1);
          try {
            // Overlapping solids: BRepExtrema measures between boundaries; report 0 when they intersect.
            // intersect() leaves its operands to the caller: the placed shapes are freed below.
            const inter = shapes[0]!.shape.intersect(shapes[1]!.shape) as Shape3D;
            let overlap = 0;
            try {
              overlap = volumeOf(inter);
            } finally {
              safeDelete(inter);
            }
            out.distance = { mm: overlap > 1e-9 ? 0 : r(d.Value()), a: [r(p1.X()), r(p1.Y()), r(p1.Z())], b: [r(p2.X()), r(p2.Y()), r(p2.Z())] };
          } finally {
            p1.delete();
            p2.delete();
          }
        } finally {
          d.delete();
        }
      }
      return out;
    } finally {
      for (const s of shapes) safeDelete(s.shape);
    }
  }

  /** How much plastic is left round a hole for hardware, on the exact solid without it; null when the part or the hole is not there. */
  async holeWalls(q: WallsQuery): Promise<ExactWalls[] | null> {
    const n = q.nodes[q.id], had = n?.features?.find((f) => f.id === q.holeId);
    if (!n || had?.kind !== 'hardware') return null;
    const nodes = { ...q.nodes, [q.id]: { ...n, features: n.features!.filter((f) => f !== had) } as SceneNode }, memo = new Map<NodeId, string | null>(), key = this.geomKey(nodes, q.id, memo);
    if (!key) return null;
    const entry = await this.build(nodes, q.id, key, memo, { built: 0, hits: 0 });
    return entry.shape && !entry.error ? q.asks.map((ask) => exactWalls(entry.shape!, had, ask)) : null;
  }

  /**
   * Whether a straight cut can be made as `commands.cutStraight` set it up: every piece is a closed solid and
   * together they are the part. The pieces stay in the cache for the next evaluation.
   */
  async canCut(q: CutQuery): Promise<boolean> {
    const memo = new Map<NodeId, string | null>(), stats = { built: 0, hits: 0 };
    const built = async (id: NodeId) => {
      const key = this.geomKey(q.nodes, id, memo);
      return key ? this.build(q.nodes, id, key, memo, stats) : null;
    };
    const whole = await built(q.partId);
    if (!whole || !hasShape(whole) || whole.error || whole.volume === null) return false;
    const pieces: Shape3D[] = [];
    let sum = 0;
    for (const id of q.pieceIds) {
      const piece = await built(id);
      if (!piece || !hasShape(piece) || piece.error || piece.volume === null) return false;
      // Cut on its flat faces it was found closed when it was made.
      if (!piece.lazy) pieces.push(piece.shape!);
      sum += piece.volume;
    }
    if (Math.abs(sum - whole.volume) > CUT_ROUNDING * whole.volume) return false;
    // A solid from a file may have faults of its own, which are not the cut's. (Asked last: it is the slowest.)
    return pieces.every(isSound) || !isSound(whole.shape!);
  }

  /** STEP AP214 export of exact B-rep solids with names and colours. */
  async exportStep(req: ExportRequest): Promise<Uint8Array> {
    await this.refuseFaults(req);
    const shapes = await this.exportShapes(req);
    try {
      const blob = exportSTEP(shapes.map((s) => ({ shape: s.shape, name: s.name, color: s.color })), { unit: 'MM', modelUnit: 'MM' });
      return new Uint8Array(await blob.arrayBuffer());
    } finally {
      for (const s of shapes) safeDelete(s.shape);
    }
  }

  /** Release all cached OCCT memory. */
  reset(): void {
    this.drafts.clear();
    this.importedKeys.clear();
    this.shapes.clear();
    this.meshes.clear();
    this.boundsMemo.clear();
    this.live.clear();
    this.ahead.clear();
  }

  stats(): { shapes: number; meshes: number } {
    return { shapes: this.shapes.size, meshes: this.meshes.size };
  }
}

export { transformToMatrix };

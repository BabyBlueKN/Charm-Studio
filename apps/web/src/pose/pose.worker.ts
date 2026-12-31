/// <reference lib="webworker" />
/** Posing off the screen's thread: what goes along with a click, the exact shape once the pointer lets go, and painting what follows. */
import * as Comlink from 'comlink';
import { poseDefaults } from '@charm-studio/defaults';
import { packed, triangles, type MeshNode } from '@charm-studio/document';
import { importedDisplay } from '@charm-studio/kernel/display';
import { brushArea, neighboursOf, Pose, triangleAt, TriTree, type JointFacts, type PoseWhy, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { PosedShape } from '@charm-studio/render';

export interface PoseFound { joint: JointFacts; shape: Omit<PosedShape, 'id'> }
export interface PoseMade { positions: string; turn: Vec3; softMm: number; /** It would have gone through something, so it stopped before that. */ stopped: boolean }

let model: { node: Pick<MeshNode, 'positions' | 'indices'>; mesh: TriMesh; near: Int32Array } | null = null;
/** `paints`: what was painted after each stroke and how soft its edge is, the first one nothing. `of`: the point of the model behind each point that is shown. `now`: the shape as it was made last, and what is needed to brush on it. */
let open: { pose: Pose; of: Uint32Array; now: TriMesh; tree: TriTree | null; paints: { marks: Int8Array; softMm: number }[] } | null = null;

function read(node: MeshNode): NonNullable<typeof model> {
  if (model && model.node.positions === node.positions && model.node.indices === node.indices) return model;
  const mesh = triangles(node);
  return (model = { node: { positions: node.positions, indices: node.indices }, mesh, near: neighboursOf(mesh.indices, mesh.positions.length / 3) });
}
function followShown(): Float32Array {
  const { pose: { follow }, of } = open!, out = new Float32Array(3 * of.length);
  for (let i = 0; i < of.length; i++) { const v = 3 * of[i]!; out[3 * i] = follow[v]!; out[3 * i + 1] = follow[v + 1]!; out[3 * i + 2] = follow[v + 2]!; }
  return out;
}

const api = {
  /** Reads the model, so that the two clicks are answered sooner. */
  ready(node: MeshNode): void { read(node); },
  find(node: MeshNode, palette: string[] | undefined, start: Vec3, end: Vec3): PoseFound | { why: PoseWhy } {
    const { mesh, near } = read(node), at = (p: Vec3) => ({ triangle: triangleAt(mesh, p), at: p }), found = Pose.between(mesh, at(start), at(end), poseDefaults.sizes, near);
    if ('why' in found) return found;
    const { mesh: shown } = importedDisplay(node, undefined, palette), of = new Uint32Array(shown.positions.length / 3);
    shown.indices.forEach((q, i) => { of[q] = mesh.indices[i]!; });
    open = { pose: found.pose, of, now: mesh, tree: null, paints: [{ marks: found.pose.marks(), softMm: 0 }] };
    const shape = { positions: shown.positions, normals: shown.normals, indices: shown.indices, ...(shown.colours && { colours: shown.colours }), follow: followShown(), centre: found.pose.centre, middleWay: found.pose.middleWay };
    return Comlink.transfer({ joint: found.pose.facts(), shape }, [...new Set([shape.positions, shape.normals, shape.indices, shape.follow, ...(shape.colours ? [shape.colours] : [])].map((a) => a.buffer as ArrayBuffer))]);
  },
  make(turn: Vec3, soft: number | null, from: Vec3): PoseMade {
    const { pose } = open!, { positions, ...made } = pose.free(turn, soft, from);
    open!.now = { positions, indices: pose.mesh.indices };
    open!.tree = null;
    return { ...made, positions: packed(positions) };
  },
  /** The model as it was before it was posed, or as it was made another time: what is brushed on. `paint`: with what was painted then, which is given back for the screen; null when that is the same. */
  shown(turn: Vec3, soft: number | null, paint: number | null): { follow: Float32Array; some: boolean } | null {
    const { pose, paints } = open!, was = paint === null ? null : paints[paint]!;
    if (was) pose.setMarks(was.marks);
    const some = was ? pose.settlePaint(was.softMm) : false;
    open!.now = { positions: pose.bent(turn, pose.reach(turn, soft)), indices: pose.mesh.indices };
    open!.tree = null;
    if (!was) return null;
    const follow = followShown();
    return Comlink.transfer({ follow, some }, [follow.buffer]);
  },
  /** How low the shape reaches that was made last, along a direction of the part. */
  low([x, y, z]: Vec3): number {
    const p = open!.now.positions;
    let low = Infinity;
    for (let i = 0; i < p.length; i += 3) low = Math.min(low, x * p[i]! + y * p[i + 1]! + z * p[i + 2]!);
    return low;
  },
  /** `what`: 1 goes along, -1 stays, 0 as it was found. */
  paint(places: readonly Vec3[], radiusMm: number, what: 1 | 0 | -1): Float32Array {
    const { pose, now } = open!, { near } = model!, tree = (open!.tree ??= new TriTree(now.positions, now.indices)), on = new Uint8Array(now.indices.length / 3), points = new Set<number>();
    brushArea(now, near, tree, places.map((at) => ({ triangle: tree.nearestTriangle(...at), at })), radiusMm, on);
    on.forEach((yes, t) => { if (yes) for (let k = 0; k < 3; k++) points.add(now.indices[3 * t + k]!); });
    pose.paint(points, what);
    pose.settlePaint(0);
    const out = followShown();
    return Comlink.transfer(out, [out.buffer]);
  },
  /** The stroke is done: its edge gets soft. `clear`: nothing is painted any more. `paint`: by which `shown` finds it again. */
  painted(softMm: number, clear: boolean): { follow: Float32Array; some: boolean; paint: number } {
    const { pose, paints } = open!;
    if (clear) pose.paint(Array.from({ length: pose.mesh.positions.length / 3 }, (_, v) => v), 0);
    const paint = paints.push({ marks: pose.marks(), softMm }) - 1, some = pose.settlePaint(softMm), follow = followShown();
    return Comlink.transfer({ follow, some, paint }, [follow.buffer]);
  },
};
export type PoseApi = typeof api;
Comlink.expose(api);

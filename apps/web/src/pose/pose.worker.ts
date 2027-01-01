/// <reference lib="webworker" />
/** Posing off the screen's thread: what goes along with a click, the exact shape once the pointer lets go, and painting what follows. */
import * as Comlink from 'comlink';
import { poseDefaults } from '@charm-studio/defaults';
import { packed, triangles, type MeshNode } from '@charm-studio/document';
import { importedDisplay } from '@charm-studio/kernel/display';
import { brushArea, neighboursOf, Pose, triangleAt, TriTree, whatHolds, type JointFacts, type PoseWhy, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { PosedShape, PosedSkin } from '@charm-studio/render';

export interface PoseFound { joint: JointFacts; shape: Omit<PosedShape, 'id'>; /** It has grown to something, which is pulled along. */ pulls: { held: HeldBy | null } | null; left: LeftPieces | null }
/** Loose pieces beside the limb that stay although they may belong to it. */
export interface LeftPieces { count: number; hex: string | null }
export interface PoseMade { positions: string; turn: Vec3; softMm: number; /** It would have gone through something, so it stopped before that. */ stopped: boolean; /** It would have folded or got a notch, so it stopped before that. */ held: boolean }

/** What holds the limb: where, how wide it is there, whether that is another limb, and else the color of it when the limb has another one. */
export interface HeldBy { at: Vec3; halfMm: number; limb: boolean; hex: string | null }

let model: { node: Pick<MeshNode, 'positions' | 'indices'>; mesh: TriMesh; near: Int32Array } | null = null;
/** `paints`: what was painted after each stroke and how soft its edge is, the first one nothing. `of`: the point of the model behind each point that is shown. `now`: the shape as it was made last, and what is needed to brush on it. */
let open: { pose: Pose; of: Uint32Array; now: TriMesh; tree: TriTree | null; paints: { marks: Int8Array; softMm: number }[]; /** The color most of these triangles have. */ mostOf: (list: readonly number[]) => string | undefined } | null = null;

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

/** The skin of a shoulder with this softness and what is painted, for the points that are shown; nothing for any other joint. */
function skinShown(soft: number | null): PosedSkin | undefined {
  const { pose, of } = open!;
  if (!pose.bodyMm) return undefined;
  const { points, parts } = pose.skinOf(pose.reach([0, 0, 0], soft)), row = new Float32Array(pose.mesh.positions.length / 3).fill(-1);
  points.forEach((v, i) => { row[v] = i; });
  return { spots: Float32Array.from(of, (v) => row[v]!), parts: parts.slice() };
}
/** With it, how far a shoulder of this softness goes before a notch begins. */
interface Skinned { skin: PosedSkin | undefined; stops: number[] }
const skinned = (soft: number | null): Skinned => ({ skin: skinShown(soft), stops: [...open!.pose.settle(soft)] });
const sent = <T extends { follow?: Float32Array | null; skin?: PosedSkin | undefined }>(r: T): T => Comlink.transfer(r, [r.follow, r.skin?.spots, r.skin?.parts].flatMap((a) => (a ? [a.buffer as ArrayBuffer] : [])));
/** What stays beside the limb although it may belong to it, and has nothing painted on it. */
function leftNow(): LeftPieces | null { const { pose, mostOf } = open!, list = pose.leftNow(); return list.length ? { count: list.length, hex: mostOf(list.flat()) ?? null } : null; }

const api = {
  /** Reads the model, so that the two clicks are answered sooner. */
  ready(node: MeshNode): void { read(node); },
  find(node: MeshNode, palette: string[] | undefined, start: Vec3, end: Vec3, up: Vec3): PoseFound | { why: PoseWhy; held: HeldBy | null } {
    const { mesh, near } = read(node), at = (p: Vec3) => ({ triangle: triangleAt(mesh, p), at: p }), found = Pose.between(mesh, at(start), at(end), poseDefaults.sizes, near, up);
    const { of: paint, colours } = node.paint ?? { of: '', colours: [] }, colour = (t: number): string | undefined => { const i = parseInt(paint[t]!, 16); return palette?.[i] ?? colours[i]?.hex; };
    const mostOf = (list: readonly number[]): string | undefined => { const many = new Map<string, number>(); for (const t of list) { const c = colour(t); if (c) many.set(c, (many.get(c) ?? 0) + 1); } return [...many].sort((a, b) => b[1] - a[1])[0]?.[0]; };
    let pose = 'why' in found ? null : found.pose, pulls: PoseFound['pulls'] = null;
    if ('why' in found) {
      const by = found.why === 'grown' ? whatHolds(mesh, at(start), at(end), poseDefaults.sizes, near) : null, most = mostOf(by?.other ?? []);
      const held = by && { at: by.at, halfMm: by.halfMm, limb: by.limb, hex: most && most !== colour(triangleAt(mesh, end)) ? most : null };
      // A curl or a head moves all the same, and what it has grown to gives way. An arm that is joined to the other one would take the dress along.
      if (found.why === 'grown' && !held?.limb) pose = Pose.held(mesh, at(start), at(end), poseDefaults.sizes, near, up);
      if (!pose) return { ...found, held };
      pulls = { held };
    }
    if (!pose) return { why: 'grown', held: null };
    const { mesh: shown } = importedDisplay(node, undefined, palette), of = new Uint32Array(shown.positions.length / 3);
    shown.indices.forEach((q, i) => { of[q] = mesh.indices[i]!; });
    open = { pose, of, now: mesh, tree: null, paints: [{ marks: pose.marks(), softMm: 0 }], mostOf };
    const shape = { positions: shown.positions, normals: shown.normals, indices: shown.indices, ...(shown.colours && { colours: shown.colours }), follow: followShown(), centre: pose.centre, middleWay: pose.middleWay, skin: skinShown(null) };
    return Comlink.transfer({ joint: pose.facts(), shape, pulls, left: leftNow() }, [...new Set([shape.positions, shape.normals, shape.indices, shape.follow, ...(shape.colours ? [shape.colours] : []), ...(shape.skin ? [shape.skin.spots, shape.skin.parts] : [])].map((a) => a.buffer as ArrayBuffer))]);
  },
  /** The skin of a shoulder that is made softer or stiffer. */
  skin(soft: number | null): Skinned { return sent(skinned(soft)); },
  make(turn: Vec3, soft: number | null, from: Vec3): PoseMade {
    const { pose } = open!;
    pose.settle(soft);
    const asked = pose.allowed(turn), { positions, ...made } = pose.free(asked.turn, soft, from);
    open!.now = { positions, indices: pose.mesh.indices };
    open!.tree = null;
    return { ...made, held: asked.held, positions: packed(positions) };
  },
  /** The model as it was before it was posed, or as it was made another time: what is brushed on. `paint`: with what was painted then, which is given back for the screen; null when that is the same. The skin of a shoulder always comes with it. */
  shown(turn: Vec3, soft: number | null, paint: number | null): Skinned & { follow: Float32Array | null; some: boolean; left: LeftPieces | null } {
    const { pose, paints } = open!, was = paint === null ? null : paints[paint]!;
    if (was) pose.setMarks(was.marks);
    const some = was ? pose.settlePaint(was.softMm) : false;
    open!.now = { positions: pose.bent(turn, pose.reach(turn, soft)), indices: pose.mesh.indices };
    open!.tree = null;
    return sent({ follow: was && followShown(), some, left: leftNow(), ...skinned(soft) });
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
  /** The loose pieces that stayed go along, as if they were painted; not those somebody painted. */
  take(): Float32Array {
    const { pose } = open!, x = pose.mesh.indices;
    for (const list of pose.leftNow()) pose.paint(list.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!]), 1);
    pose.settlePaint(0);
    const out = followShown();
    return Comlink.transfer(out, [out.buffer]);
  },
  /** The stroke is done: its edge gets soft. `clear`: nothing is painted any more. `paint`: by which `shown` finds it again. */
  painted(softMm: number, clear: boolean, soft: number | null): Skinned & { follow: Float32Array; some: boolean; left: LeftPieces | null; paint: number } {
    const { pose, paints } = open!;
    if (clear) pose.paint(Array.from({ length: pose.mesh.positions.length / 3 }, (_, v) => v), 0);
    const paint = paints.push({ marks: pose.marks(), softMm }) - 1, some = pose.settlePaint(softMm);
    return sent({ follow: followShown(), some, left: leftNow(), paint, ...skinned(soft) });
  },
};
export type PoseApi = typeof api;
Comlink.expose(api);

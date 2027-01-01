/// <reference lib="webworker" />
/** Parting two hands off the screen's thread: which skin is whose, the brush that corrects it, and the new shape. */
import * as Comlink from 'comlink';
import { partHandsDefaults as D, poseDefaults } from '@charm-studio/defaults';
import { packed, triangles, type MeshNode } from '@charm-studio/document';
import { importedDisplay } from '@charm-studio/kernel/display';
import { brushArea, findHands, likeOf, loadEngine, MeshError, neighboursOf, partTwoHands, triangleAt, TriTree, type FoundHands, type HandsWhy, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { PosedShape } from '@charm-studio/render';
import wasmUrl from 'manifold-3d/manifold.wasm?url';

/** Whose skin: 1 and 2 the two hands, 3 nobody's, which is made new. */
export type HandMark = 1 | 2 | 3;
export interface HandsFound { shape: Omit<PosedShape, 'id'>; good: 1 | 2; made: boolean }
export interface HandsParted { positions: string; indices: string; of?: string; /** There was no room, so an arm or a hand reaches into something now. */ touches: boolean; /** A glove was turned at its seam, which does not fit any more. */ seam: boolean; /** How low it went along `up` before, and goes now. */ low: [number, number] }
/** Another part of the design. `at`: from its coordinates into those of the part with the hands. */
export interface PartBeside { shape: Pick<MeshNode, 'positions' | 'indices'>; at: readonly number[] }

let open: { node: MeshNode; mesh: TriMesh; near: Int32Array; found: FoundHands; of: Uint8Array; good: 1 | 2; tree: TriTree | null; /** The triangles that can be marked, in the order in which their corners come last on the screen. */ hands: Int32Array; points: number } | null = null;

/** Light, for the graphics card: the hand that stays, the one that is made anew, what is nobody's, and all the rest. */
const linear = (hex: string): number[] => [1, 3, 5].map((k) => { const s = parseInt(hex.slice(k, k + 2), 16) / 255; return Math.round(255 * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)); });
const [REST, KEEP, COPY, NEW] = [D.colours.rest, D.colours.keep, D.colours.copy, D.colours.made].map(linear) as [number[], number[], number[], number[]];

function colours(): Uint8Array {
  const { hands, points, of, good } = open!, out = new Uint8Array(3 * points), first = points - 3 * hands.length;
  for (let v = 0; v < first; v++) out.set(REST, 3 * v);
  hands.forEach((t, i) => { const c = of[t] === 0 ? REST : of[t] === 3 ? NEW : of[t] === good ? KEEP : COPY; for (let k = 0; k < 3; k++) out.set(c, 3 * (first + 3 * i + k)); });
  return Comlink.transfer(out, [out.buffer]);
}

function placed({ shape, at }: PartBeside): TriMesh {
  const { positions: p, indices } = triangles(shape), out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) for (let d = 0; d < 3; d++) out[i + d] = at[d]! * p[i]! + at[4 + d]! * p[i + 1]! + at[8 + d]! * p[i + 2]! + at[12 + d]!;
  return { positions: out, indices };
}

const lowest = ({ positions: p }: TriMesh, up: Vec3): number => { let low = Infinity; for (let i = 0; i < p.length; i += 3) low = Math.min(low, up[0] * p[i]! + up[1] * p[i + 1]! + up[2] * p[i + 2]!); return low; };

const api = {
  /** The hand at a place, and the one it has grown together with. */
  find(node: MeshNode, place: Vec3): HandsFound | { why: HandsWhy } {
    const mesh = triangles(node), near = neighboursOf(mesh.indices, mesh.positions.length / 3), found = findHands(mesh, triangleAt(mesh, place), D.sizes, near);
    if ('why' in found) return found;
    const { paint: _, ...plain } = node, { mesh: shown } = importedDisplay(plain), { wrists } = found, p = mesh.positions, x = mesh.indices;
    // The triangles near the hands stand alone, so that each can have its own color.
    const reach = wrists.map((w) => (D.sizes.handLong + 1) * w.wide), marks = (t: number): boolean => found.of[t] !== 0 || wrists.some((w, i) => Math.hypot(...w.centre.map((c, d) => p[3 * x[3 * t]! + d]! - c)) < reach[i]!);
    const hands: number[] = [], rest: number[] = [];
    for (let t = 0; t < x.length / 3; t++) (marks(t) ? hands : rest).push(t);
    const first = shown.positions.length / 3, points = first + 3 * hands.length, positions = new Float32Array(3 * points), normals = new Float32Array(3 * points), indices = new Uint32Array(x.length);
    positions.set(shown.positions); normals.set(shown.normals);
    rest.forEach((t, i) => { for (let k = 0; k < 3; k++) indices[3 * i + k] = shown.indices[3 * t + k]!; });
    hands.forEach((t, i) => { for (let k = 0; k < 3; k++) { const q = 3 * shown.indices[3 * t + k]!, to = first + 3 * i + k; positions.set(shown.positions.subarray(q, q + 3), 3 * to); normals.set(shown.normals.subarray(q, q + 3), 3 * to); indices[3 * (rest.length + i) + k] = to; } });
    open = { node, mesh, near, found, of: Uint8Array.from(found.of), good: found.good, tree: null, hands: Int32Array.from(hands), points };
    const shape = { positions, normals, indices, colours: colours(), follow: new Float32Array(3 * points), centre: [0, 0, 0], middleWay: [0, 0, 1] };
    return Comlink.transfer({ shape, good: found.good, made: found.of.includes(3) }, [positions, normals, indices, shape.colours, shape.follow].map((a) => a.buffer as ArrayBuffer));
  },
  /** The other hand stays. */
  keep(good: 1 | 2): Uint8Array { open!.good = good; return colours(); },
  paint(place: Vec3, radiusMm: number, what: HandMark): Uint8Array {
    const { mesh, near, of, hands } = open!, tree = (open!.tree ??= new TriTree(mesh.positions, mesh.indices)), on = new Uint8Array(of.length);
    brushArea(mesh, near, tree, [{ triangle: tree.nearestTriangle(...place), at: place }], radiusMm, on);
    for (const t of hands) if (on[t]) of[t] = what;
    return colours();
  },
  /** As it was found. */
  clear(): Uint8Array { open!.of.set(open!.found.of); return colours(); },
  async part(beside: readonly PartBeside[], up: Vec3): Promise<HandsParted | { why: string }> {
    const { node, mesh, found, of, good } = open!;
    try {
      const engine = await loadEngine(wasmUrl), { mesh: made, touches, seam } = partTwoHands(engine, mesh, { wrists: found.wrists, of }, good, D.sizes, D.open, poseDefaults.sizes, beside.map(placed), undefined, up), paint = node.paint?.of;
      return { positions: packed(made.positions), indices: packed(made.indices), touches, seam, low: [lowest(mesh, up), lowest(made, up)], ...(paint && { of: Array.from(made.source, (s) => paint[Math.max(0, s, likeOf(s))]).join('') }) };
    } catch (e) {
      if (e instanceof MeshError) return { why: e.message };
      throw e;
    }
  },
};
export type HandsApi = typeof api;
Comlink.expose(api);

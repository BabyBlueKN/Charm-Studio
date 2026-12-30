/**
 * Move a part with a soft edge (`SoftMover` in packages/mesh), in the worker: what is chosen, by clicks or with a brush, and the points that move
 * while it is dragged. Only when it is kept it is looked over and made a step of the model. Part of the worker's own API (`worker.ts`).
 */
import * as Comlink from 'comlink';
import { brushArea, choiceShape, neighboursOf, packChoice, seenPast, SoftMover, TriTree, unpackChoice, type CutAway, type PartPicture, type SoftMoveSizes, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { SkinMoved } from '@charm-studio/render';
import type { PickShape } from './pickJob';
import type { ShiftStep } from './recipe';
import type { PartData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
/** What is chosen, as the text it is kept with, and what lights up. */
export interface ShiftArea { text: string | null; shape: PickShape | null }
export interface ShiftOpened { /** One of its own, whose points may be moved. */ picture: PartPicture; /** The middle of what moves. */ middle: Vec3; furthestMm: number }
interface Tools {
  part: (key: string) => Mesh;
  picture: (mesh: Mesh, key: string) => PartPicture;
  /** Keeps what was made of a part and gives it as it is shown. `was`: where its points were before. */
  keep: (key: string, mesh: Mesh, was: Float32Array) => PartData;
  /** Whether all of what was made is as sound as it was before. */
  sound: (made: Mesh, before: Mesh) => Promise<boolean>;
  /** Why it may not become this: a place that is protected would change. */
  against: (from: Mesh, made: Mesh) => string | null;
  buffers: (d: PartData) => Transferable[];
}
const buffersOf = (...lists: ArrayBufferView[]): Transferable[] => lists.map((a) => a.buffer as ArrayBuffer);

export function shiftDesk({ part, picture, keep, sound, against, buffers }: Tools) {
  let known: { mesh: Mesh; near: Int32Array; tree: TriTree } | null = null;
  let open: { mover: SoftMover; /** Points of the picture, in order, and which of the moved ones each shows. */ at: Uint32Array; of: Uint32Array; /** The triangles round the moved points. */ round: Uint32Array; own: Int32Array } | null = null;
  const knownOf = (key: string): NonNullable<typeof known> => { const mesh = part(key); return known?.mesh === mesh ? known : (known = { mesh, near: neighboursOf(mesh.indices, mesh.positions.length / 3), tree: new TriTree(mesh.positions, mesh.indices) }); };
  function area(key: string, on: Uint8Array): ShiftArea {
    const { mesh, near } = knownOf(key);
    if (!on.includes(1)) return { text: null, shape: null };
    const shape = choiceShape(mesh, near, on);
    return Comlink.transfer({ text: packChoice(mesh, on), shape }, buffersOf(shape.positions, shape.indices, shape.edge));
  }
  const had = (key: string, text: string | null): Uint8Array => { const { mesh, near } = knownOf(key); return text ? unpackChoice(mesh, text, near) : new Uint8Array(mesh.indices.length / 3); };
  return {
    /** What was clicked goes along too; clicked once more it stays where it is. */
    shiftAdd(key: string, before: string | null, more: string): ShiftArea {
      const on = had(key, before), add = had(key, more), all = add.every((v, t) => !v || on[t]);
      add.forEach((v, t) => { if (v) on[t] = all ? 0 : 1; });
      return area(key, on);
    },
    /** What the brush went over goes along too. */
    shiftBrush(key: string, before: string | null, eye: Vec3, ways: Vec3[], wideMm: number, cut?: CutAway): ShiftArea {
      const { mesh, near, tree } = knownOf(key), touched = ways.flatMap((way) => {
        const from = seenPast(tree, eye, way, cut);
        let best = Infinity, triangle = -1;
        if (from) tree.ray(from, way, (t, d) => { if (d > 0 && d < best) { best = d; triangle = t; } });
        return triangle < 0 ? [] : [{ triangle, at: from!.map((v, k) => v + best * way[k]!) as Vec3 }];
      });
      return area(key, brushArea(mesh, near, tree, touched, wideMm / 2, had(key, before)));
    },
    /** Gets what is chosen ready to be moved. */
    shiftOpen(key: string, text: string): ShiftOpened {
      const { mesh, near } = knownOf(key), mover = new SoftMover(mesh, unpackChoice(mesh, text, near), near), shown = picture(mesh, key), own = new Int32Array(mesh.positions.length / 3).fill(-1), round: number[] = [], pairs = new Map<number, number>();
      mover.points.forEach((v, i) => { own[v] = i; });
      // Corner after corner the picture has the triangles of the model, but without faces of a cut.
      let drawn = 0;
      for (let t = 0; t < mesh.source.length; t++) {
        const cut = mesh.source[t] === -1, corners = [0, 1, 2].map((k) => own[mesh.indices[3 * t + k]!]!);
        if (corners.some((i) => i >= 0)) round.push(t);
        if (cut) continue;
        corners.forEach((i, k) => { if (i >= 0) pairs.set(shown.indices[3 * drawn + k]!, i); });
        drawn++;
      }
      const list = [...pairs].sort((a, b) => a[0] - b[0]);
      open = { mover, at: Uint32Array.from(list, (q) => q[0]), of: Uint32Array.from(list, (q) => q[1]), round: Uint32Array.from(round), own };
      return Comlink.transfer({ picture: shown, middle: mover.middle, furthestMm: mover.furthestMm }, buffersOf(shown.positions, shown.normals, shown.indices, shown.cut.positions, shown.cut.indices, ...(shown.colours ? [shown.colours] : []), ...(shown.uv ? [shown.uv] : [])));
    },
    /** The points on the screen that moved, and the way the surface faces there. */
    shiftTo(sizes: SoftMoveSizes): SkinMoved | null {
      if (!open) return null;
      const { mover: { mesh: { indices: x }, points }, at, of, round, own } = open, p = open.mover.moved(sizes), way = new Float32Array(3 * points.length);
      for (const t of round) {
        const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
        const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        for (const q of [a, b, c]) { const i = own[q / 3]!; if (i >= 0) for (let k = 0; k < 3; k++) way[3 * i + k]! += n[k]!; }
      }
      const positions = new Float32Array(3 * at.length), normals = new Float32Array(3 * at.length);
      of.forEach((i, n) => {
        const l = Math.hypot(way[3 * i]!, way[3 * i + 1]!, way[3 * i + 2]!) || 1, v = points[i]!;
        for (let k = 0; k < 3; k++) { positions[3 * n + k] = p[3 * v + k]!; normals[3 * n + k] = way[3 * i + k]! / l; }
      });
      const places = at.slice();
      return Comlink.transfer({ at: places, positions, normals }, buffersOf(places, positions, normals));
    },
    shiftClose(): void { open = null; known = null; },
    /** The step. It is called like the first part of a cut. */
    async shift(key: string, { object, softMm, offset }: ShiftStep['shift']): Promise<{ part: PartData; movedMm: number }> {
      const from = part(key), made: Mesh = { positions: new SoftMover(from, unpackChoice(from, object)).moved({ softMm, offset }), indices: from.indices.slice(), source: from.source.slice() }, why = against(from, made);
      if (why) throw new Error(why);
      if (!(await sound(made, from))) throw new Error('It would run into the rest of the model there, so nothing was changed. Move it less, or make the edge softer.');
      const d = keep(key, made, from.positions);
      return Comlink.transfer({ part: d, movedMm: Math.hypot(...offset) }, buffers(d));
    },
  };
}

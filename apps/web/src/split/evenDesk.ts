/**
 * Wide surfaces made even, in the worker (CX-82): how far each point goes is worked out once as the tool is opened, so that the page can show any
 * share of it at once while the slider is dragged. What is kept is one step (`EvenStep` in recipe.ts). Part of the worker's own API (`worker.ts`).
 */
import * as Comlink from 'comlink';
import { splitterDefaults } from '@charm-studio/defaults';
import { evened, evenWide, faceOf, surfaceMovement, type EvenWay, type HealPaint, type PartPicture, type TriMesh } from '@charm-studio/mesh';
import type { KeptDesk } from './keptDesk';
import type { EvenStep } from './recipe';
import { kindsOf } from './shapeWork';
import type { PartData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
type Step = EvenStep['even'];
/** For each point of the picture how far it goes, and what is added to the way the surface faces there: three numbers each, ready for the graphics card. */
export interface EvenShown { picture: PartPicture; by: Float32Array; turn: Float32Array; mm2: number; furthestMm: number; /** The model has one colour, or none: the face and the hair are found by theirs, so here they may move too. */ oneColour: boolean }
interface Tools {
  part: (key: string) => Mesh;
  paint: () => Promise<HealPaint | null>;
  picture: (mesh: Mesh, key: string) => PartPicture;
  /** Keeps what was made of a part and gives it as it is shown. `was`: where its points were before. */
  keep: (key: string, mesh: Mesh, was: Float32Array) => PartData;
  sound: (made: Mesh, before: Mesh) => Promise<boolean>;
  buffers: (d: PartData) => Transferable[];
  kept: KeptDesk;
}
/** Whether all of it is of one colour. */
export const oneColour = (kinds: ArrayLike<number> | null): boolean => { let one = -1; if (kinds) for (let t = 0; t < kinds.length; t++) { const k = kinds[t]!; if (k < 0 || k === one) continue; if (one >= 0) return false; one = k; } return true; };
/** The way the surface faces at each point. */
function facing(p: Float32Array, x: ArrayLike<number>): Float32Array {
  const n = new Float32Array(p.length);
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!], [ux, uy, uz, vx, vy, vz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!, p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const w = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v + k]! += w[k]!;
  }
  for (let v = 0; v < n.length; v += 3) { const l = Math.hypot(n[v]!, n[v + 1]!, n[v + 2]!) || 1; for (let k = 0; k < 3; k++) n[v + k]! /= l; }
  return n;
}

export function evenDesk({ part, paint, picture, keep, sound, buffers, kept }: Tools) {
  let last: { of: Mesh; by: string; way: EvenWay | null } | null = null;
  const nameOf = ({ share: _, ...rest }: Step): string => JSON.stringify(rest);
  async function wayOf(mesh: Mesh, step: Step): Promise<EvenWay | null> {
    if (last?.of === mesh && last.by === nameOf(step)) return last.way;
    const colours = await paint(), { eyeMm, inMm2, ...sizes } = step.sizes, still = new Uint8Array(mesh.positions.length / 3), { indices: x } = mesh;
    if (colours) faceOf(mesh, colours, eyeMm, inMm2).forEach((f, t) => { if (f) for (let k = 0; k < 3; k++) still[x[3 * t + k]!] = 1; });
    kept.of(mesh, step.protect)?.points(mesh).forEach((s, v) => { if (s) still[v] = 1; });
    const way = evenWide(mesh, sizes, step.folds, still, kindsOf(mesh, colours));
    last = { of: mesh, by: nameOf(step), way };
    return way;
  }
  function stepOf(key: string, share: number): Step {
    const now = kept.on(part(key)), { id: _, ...protect } = now ?? { id: 0, faces: [] };
    return { share, sizes: { ...splitterDefaults.evenWide }, folds: { ...splitterDefaults.folds }, ...(now && { protect }) };
  }
  return {
    evenStep: (key: string, share: number): Step => stepOf(key, share),
    /** What would move, and a picture of the part of its own that may be changed. Null when there is nothing to make even. */
    async evenOpen(key: string): Promise<EvenShown | null> {
      const mesh = part(key), way = await wayOf(mesh, stepOf(key, 1));
      if (!way) return null;
      const shape = picture(mesh, key), { positions: p, indices: x, source } = mesh, n = facing(p, x), m = facing(evened(p, way.by, 1), x), by = new Float32Array(shape.positions.length), turn = new Float32Array(by.length);
      // Corner after corner the picture has the triangles of the model, but without faces of a cut. Points beside one that moves turn, too.
      for (let t = 0, i = 0; t < source.length; t++) {
        if (source[t] === -1) continue;
        const goes = [0, 1, 2].some((k) => { const v = 3 * x[3 * t + k]!; return !!(way.by[v] || way.by[v + 1] || way.by[v + 2]); });
        for (let k = 0; k < 3; k++, i++) if (goes) for (let a = 0; a < 3; a++) { const q = 3 * shape.indices[i]! + a, v = 3 * x[3 * t + k]! + a; by[q] = way.by[v]!; turn[q] = m[v]! - n[v]!; }
      }
      return Comlink.transfer({ picture: shape, by, turn, mm2: way.mm2, furthestMm: way.furthestMm, oneColour: oneColour(kindsOf(mesh, await paint())) }, [shape.positions, shape.normals, shape.indices, shape.cut.positions, shape.cut.indices, ...(shape.colours ? [shape.colours] : []), ...(shape.uv ? [shape.uv] : []), by, turn].map((a) => a.buffer as ArrayBuffer));
    },
    /** The step. It is called like the first part of a cut. */
    async evenOut(key: string, step: Step): Promise<{ part: PartData; movedMm: number }> {
      const from = part(key), way = await wayOf(from, step);
      if (!way) throw new Error('There is no wide surface with waves on this model, so nothing was changed.');
      const made: Mesh = { positions: evened(from.positions, way.by, step.share), indices: from.indices.slice(), source: from.source.slice() };
      if (!(await sound(made, from))) throw new Error('The surface would go through itself, so nothing was changed. Try it with the slider lower.');
      const d = keep(key, made, from.positions);
      return Comlink.transfer({ part: d, movedMm: surfaceMovement(from, made) }, buffers(d));
    },
  };
}

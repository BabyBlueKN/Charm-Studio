/**
 * The areas of a plain figure between its grooves, an eye, an arm, a belly plate, to be painted one by one. They are the pieces of the split by
 * shape (`shapeSplit`), found on the whole skin at once and with nothing cut: what the split takes off as a part is an area here.
 */
import { grooveDepths } from './manyColours';
import { neighboursOf } from './regions';
import { goesOn, settleSeams, shapeSplit, type GoesOnSizes, type ShapeCut, type ShapeSizes } from './shapeParts';
import { triangleArea } from './topology';
import type { TriMesh } from './types';

/** `groove`: from how sharp on a fold counts, and in full (`grooveDepths`). `shape`: as for the split, with small areas let in. `usualMm`: an area is there from the start when its sureness times its width (the root of its skin), mm, comes to this: a large one with a faint groove is one, a crumb is not. `rest`: how the rest of a thing is found that was cut short (`wholeAreas`). `evenFold`: how much a border that is made even still keeps to its groove, 0 to 1. */
export interface GrooveAreaSizes { groove: readonly [number, number]; shape: ShapeSizes; usualMm: number; rest: GoesOnSizes; evenFold: number }
export interface GrooveAreas {
  /** The piece of each triangle, -1 for the face of a cut. */
  of: Int32Array;
  /** The large and sure ones first: without the last ones there are fewer areas, and a head of hair stays longer than a button. Only those that are still there. */
  cuts: ShapeCut[];
  /** So many of them are there from the start. */
  usual: number;
  near: Int32Array;
  groove: Float32Array;
  /** One mm of a figure 150 mm tall. */
  mm: number;
}

/** `source`: -1 for the faces of a cut, which have no grooves of their own. */
export function grooveAreas(mesh: TriMesh, source: Int32Array | null, sizes: GrooveAreaSizes): GrooveAreas {
  const { positions: p, indices: x } = mesh, n = x.length / 3, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3]!, p[i]!); hi[i % 3] = Math.max(hi[i % 3]!, p[i]!); }
  const mm = Math.max(1e-6, (hi[2]! - lo[2]!) / 150), near = Int32Array.from(neighboursOf(x, p.length / 3)), groove = grooveDepths(mesh, near, sizes.groove, mm);
  const { of, cuts } = shapeSplit(mesh, near, groove, Int32Array.from({ length: n }, (_, t) => (source && source[t]! === -1 ? -1 : 0)), [1], sizes.shape, { left: [1, 0, 0], centre: [0, 1, 2].map((k) => (lo[k]! + hi[k]!) / 2) as [number, number, number] });
  wholeAreas(mesh, near, groove, of, sizes, mm);
  // Two pieces that were one thing after all are joined again: a cut of nothing goes, and what came off it came off what it is in now.
  const there = new Set(of), from = new Map(cuts.map((c) => [c.piece, c.from])), still = (i: number): number => { while (i && !there.has(i)) i = from.get(i)!; return i; };
  const skin = areaSkin(mesh, of), worth = (c: ShapeCut): number => c.apart * Math.sqrt(skin.get(c.piece)!);
  const left = cuts.filter((c) => there.has(c.piece)).map((c) => ({ ...c, from: still(c.from) })).sort((a, b) => worth(b) - worth(a));
  return { of, cuts: left, usual: left.filter((c) => worth(c) >= sizes.usualMm).length, near, groove, mm };
}

/**
 * An area whose border runs over smooth skin takes the rest of itself from the larger one beside it, up to the groove, in place: the other half of
 * a mouth that stayed with the head (`goesOn`). Never the other way round: a face would lose its edge to the hair.
 */
export function wholeAreas(mesh: TriMesh, near: Int32Array, groove: Float32Array, of: Int32Array, { rest, shape }: Pick<GrooveAreaSizes, 'rest' | 'shape'>, mm: number): void {
  const now = of.slice(), skin = areaSkin(mesh, of);
  goesOn(mesh, near, groove, now, new Uint8Array(of.length), new Set(), rest, shape.seamFold, mm);
  now.forEach((a, t) => { if (a !== of[t] && skin.get(a)! < skin.get(of[t]!)!) of[t] = a; });
}

/** With so many areas, or as near to that as it goes; `evenMm`: a border may move so far to become shorter and smoother. The area of each triangle, by the number of its piece. */
export function areasWith(mesh: TriMesh, { of, cuts, near, groove, mm }: GrooveAreas, count: number, { evenFold }: Pick<GrooveAreaSizes, 'evenFold'>, evenMm = 0): Int32Array {
  const to = new Map(cuts.slice(Math.max(0, Math.round(count) - 1)).map((c) => [c.piece, c.from])), root = (i: number): number => { while (to.has(i)) i = to.get(i)!; return i; }, out = of.map((i) => (i < 0 ? i : root(i)));
  if (evenMm > 0) settleSeams(mesh, near, groove, of.map((i) => Math.min(i, 0)), out, { seamMm: evenMm / mm, seamFold: evenFold }, mm);
  return out;
}

/**
 * Which of `colours` colours each area gets, from 0: one that no other has as long as there are enough, and never that of an area beside it
 * unless all of them are there already. The areas in the order they came off, so that more of them do not change the ones there were.
 */
export function tintAreas(of: Int32Array, near: Int32Array, colours: number): Map<number, number> {
  const beside = new Map<number, Set<number>>();
  of.forEach((a, t) => {
    if (a < 0) return;
    let its = beside.get(a);
    if (!its) beside.set(a, (its = new Set()));
    for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && of[o]! >= 0 && of[o] !== a) its.add(of[o]!); }
  });
  const out = new Map<number, number>(), used = new Array<number>(colours).fill(0);
  for (const a of [...beside.keys()].sort((i, j) => i - j)) {
    const taken = new Set([...beside.get(a)!].map((o) => out.get(o))), all = used.map((_, c) => c), free = all.filter((c) => !taken.has(c)), pick = (free.length ? free : all).reduce((b, c) => (used[c]! < used[b]! ? c : b));
    out.set(a, pick);
    used[pick]!++;
  }
  return out;
}

/** The skin of each area, mm2. */
export function areaSkin(mesh: TriMesh, of: Int32Array): Map<number, number> {
  const out = new Map<number, number>();
  of.forEach((a, t) => { if (a >= 0) out.set(a, (out.get(a) ?? 0) + triangleArea(mesh.positions, mesh.indices, t)); });
  return out;
}

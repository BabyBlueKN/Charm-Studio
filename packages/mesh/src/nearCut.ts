/**
 * A body cut in two by a cutter that is small beside it, worked out from the skin round the cutter alone (`patch.ts`). The pieces of the cut that
 * end in the block are whole as they come. The one that goes on out of it is put back into the untouched rest: every triangle out there is that of
 * the body, with the same points. That is only done where the lid of the patch came through the cut as it was, triangle by triangle, so that
 * the piece has the very border that the rest was taken off at. Anything else, and the body is cut as a whole.
 */
import type { Manifold } from 'manifold-3d';
import type { Local, Own } from './cut';
import type { Engine } from './engine';
import { patchSolid } from './gained';
import { patchOf, type PatchSizes, type PatchTries } from './patch';
import { connect } from './topology';
import type { Vec3 } from './types';

/** A piece, with `solid` where it lies in the block whole. Of the one that goes on out of it `solid` is the patch of it: to be read by `whole` only. */
export interface NearPiece { mesh: Local; solid?: Manifold }
export interface NearCut {
  taken: NearPiece[];
  left: NearPiece[];
  /** The mesh of a solid made of the patch of the large piece and something in the block. Null where it cannot be put back. */
  whole: (solid: Manifold) => Local | null;
  /** The solid that `whole` is for. */
  patch: Manifold;
}

/** `originalId`: the number under which the faces of what is made are known, as triangles of the model (`part.source`). Null where the body has to be cut whole. */
export function cutNear(engine: Engine, own: Own, part: Local, originalId: number, cutter: Manifold, { marginMm, mostShare }: PatchTries): NearCut | null {
  if (cutter.isEmpty()) return null;
  for (const margin of marginMm) {
    const cut = cutIn(engine, own, part, originalId, cutter, { marginMm: margin, mostShare });
    if (cut) return cut;
  }
  return null;
}
function cutIn(engine: Engine, own: Own, part: Local, originalId: number, cutter: Manifold, sizes: PatchSizes): NearCut | null {
  const { min, max } = cutter.boundingBox(), found = patchOf([part], sizes, { min: [...min] as Vec3, max: [...max] as Vec3 });
  if (!found) return null;
  const n = part.source.length, patch = found.patches[0]!, lids = patch.from.reduce((sum, t) => sum + Number(t < 0), 0), points = part.positions.length / 3;
  // Where each point of the patch is in the body, by its place. Two points at one place there: which of them is meant cannot be told.
  const placed = new Map<string, number>(), name = (p: ArrayLike<number>, v: number): string => `${p[3 * v]! + 0},${p[3 * v + 1]! + 0},${p[3 * v + 2]! + 0}`, stays = new Uint8Array(n);
  for (let i = 0; i < patch.from.length; i++) {
    const t = patch.from[i]!;
    if (t < 0) continue;
    stays[t] = 1;
    for (let k = 0; k < 3; k++) {
      const v = part.indices[3 * t + k]!, key = name(part.positions, v), was = placed.get(key);
      if (was !== undefined && was !== v) return null;
      placed.set(key, v);
    }
  }
  /** What is read of a solid of the patch: its triangles by the body's, and how many of the lid's are on it. Null where one of the lid's is not what it was. */
  const readIn = (solid: Manifold): { mesh: Local; lids: number } | null => {
    const m = solid.getMesh64(), keep: number[] = [], source: number[] = [], seen = new Set<number>();
    for (let r = 0; r < m.runOriginalID.length; r++) for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) {
      const face = m.runOriginalID[r] === originalId ? m.faceID[t]! : -1;
      if (face >= n && face < n + patch.from.length) {
        if (seen.has(face) || !sameAs(m, t, face - n)) return null;
        seen.add(face);
        continue;
      }
      keep.push(m.triVerts[3 * t]!, m.triVerts[3 * t + 1]!, m.triVerts[3 * t + 2]!);
      source.push(face < 0 || face >= n ? -1 : part.source[face]!);
    }
    return { mesh: { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(keep), source: Int32Array.from(source) }, lids: seen.size };
  };
  const sameAs = (m: { vertProperties: Float64Array; triVerts: Uint32Array }, t: number, lid: number): boolean => [0, 1, 2].some((turn) => [0, 1, 2].every((k) => [0, 1, 2].every((c) => m.vertProperties[3 * m.triVerts[3 * t + k]! + c] === patch.positions[3 * patch.indices[3 * lid + ((k + turn) % 3)]! + c])));

  /** The far triangles with the few of `near`, in the numbers of the body's points; new points come after those. */
  const putBack = (near: Local): Local | null => {
    const fresh: number[] = [], now = new Map<string, number>(), at = Int32Array.from({ length: near.positions.length / 3 }, () => -1);
    const number = (v: number): number => {
      if (at[v]! >= 0) return at[v]!;
      const key = name(near.positions, v), known = placed.get(key) ?? now.get(key);
      if (known !== undefined) return (at[v] = known);
      fresh.push(near.positions[3 * v]!, near.positions[3 * v + 1]!, near.positions[3 * v + 2]!);
      now.set(key, points + fresh.length / 3 - 1);
      return (at[v] = points + fresh.length / 3 - 1);
    };
    const indices: number[] = [], source: number[] = [];
    for (let t = 0; t < near.source.length; t++) {
      const a = number(near.indices[3 * t]!), b = number(near.indices[3 * t + 1]!), c = number(near.indices[3 * t + 2]!);
      if (a === b || b === c || c === a) continue; // rounding to 32 bits brought two corners together, as in `read`
      indices.push(a, b, c);
      source.push(near.source[t]!);
    }
    const few = source.length, all = new Uint32Array(3 * (few + n - stays.reduce((s, v) => s + v, 0))), from = new Int32Array(all.length / 3);
    let at3 = 0;
    for (let t = 0; t < n; t++) if (!stays[t]) { all.set(part.indices.subarray(3 * t, 3 * t + 3), 3 * at3); from[at3++] = part.source[t]!; }
    all.set(indices, 3 * at3);
    from.set(source, at3);
    if (!closedNear(all, at3)) return null;
    // Only the points that are used, in their order.
    const total = points + fresh.length / 3, used = new Int32Array(total).fill(-1);
    for (const v of all) used[v] = 0;
    let count = 0;
    for (let v = 0; v < total; v++) if (!used[v]) used[v] = count++;
    const positions = new Float32Array(3 * count);
    for (let v = 0; v < total; v++) if (used[v]! >= 0) for (let c = 0; c < 3; c++) positions[3 * used[v]! + c] = v < points ? part.positions[3 * v + c]! : fresh[3 * (v - points) + c]!;
    return { positions, indices: all.map((v) => used[v]!), source: from };
  };
  /** Whether every side of the triangles from `first` on is met once, the other way round: by one of them or by one before them. */
  const closedNear = (x: Uint32Array, first: number): boolean => {
    const open = new Set<number>(), size = points + 3 * (x.length / 3 - first) + 1;
    for (let i = 3 * first; i < x.length; i++) {
      const a = x[i]!, b = x[i % 3 === 2 ? i - 2 : i + 1]!;
      if (open.delete(b * size + a)) continue;
      if (open.has(a * size + b)) return false;
      open.add(a * size + b);
    }
    // Of the far ones only those at the border have a side in common with these.
    const border = new Uint8Array(points);
    for (const side of open) for (const v of [Math.floor(side / size), side % size]) if (v < points) border[v] = 1; else return false;
    for (let i = 0; i < 3 * first; i++) {
      const a = x[i]!, b = x[i % 3 === 2 ? i - 2 : i + 1]!;
      if (border[a] && border[b]) open.delete(b * size + a);
    }
    return !open.size;
  };

  const base = patchSolid(engine, own, patch, { mesh: part, id: originalId }), [inside, outside] = base.split(cutter).map(own) as [Manifold, Manifold], taken: NearPiece[] = [], left: NearPiece[] = [], open: Manifold[] = [];
  for (const [half, to] of [[inside, taken], [outside, left]] as const) for (const s of half.decompose().map(own)) {
    const got = readIn(s);
    if (!got || (got.lids && half === inside)) return null;
    if (got.lids) open.push(s);
    else to.push({ mesh: connect(got.mesh), solid: s });
  }
  const rest = !open.length ? null : left.length ? own(together(engine, open)) : outside, whole = (solid: Manifold): Local | null => { const got = readIn(solid); return got && got.lids === lids ? putBack(got.mesh) : null; }, large = rest && whole(rest);
  if (!rest || !large) return null;
  // What is not joined to the rest in one: hollows and bodies out there have no part in the cut and are pieces as they were. Two pieces that both go on out of the block are not told apart here.
  const lumps = apart(large), near = lumps.filter((l) => l.near);
  if (near.length !== 1) return null;
  left.push({ mesh: near[0]!.mesh, solid: rest }, ...lumps.filter((l) => !l.near).map(({ mesh }) => ({ mesh })));
  return { taken, left, whole, patch: rest };

  /** The connected pieces of a mesh, and whether each has a triangle that is not one of the far ones, which come first. */
  function apart(m: Local): { mesh: Local; near: boolean }[] {
    const up = Int32Array.from({ length: m.positions.length / 3 }, (_, v) => v), root = (v: number): number => { while (up[v] !== v) v = up[v] = up[up[v]!]!; return v; }, far = n - stays.reduce((s, v) => s + v, 0);
    for (let t = 0; t < m.indices.length; t += 3) { const a = root(m.indices[t]!); up[root(m.indices[t + 1]!)] = a; up[root(m.indices[t + 2]!)] = root(a); }
    const lists = new Map<number, { list: number[]; near: boolean }>();
    let first = -1, one = true;
    for (let v = 0; v < up.length; v++) { const r = root(v); if (first < 0) first = r; else if (r !== first) { one = false; break; } }
    if (one) return [{ mesh: m, near: true }];
    for (let t = 0; t < m.source.length; t++) { const r = root(m.indices[3 * t]!), l = lists.get(r) ?? { list: [], near: false }; l.list.push(t); l.near ||= t >= far; lists.set(r, l); }
    return [...lists.values()].map(({ list, near: yes }) => {
      const now = new Map<number, number>(), positions: number[] = [], indices = new Uint32Array(3 * list.length);
      list.forEach((t, i) => { for (let k = 0; k < 3; k++) { const v = m.indices[3 * t + k]!; let w = now.get(v); if (w === undefined) { now.set(v, w = now.size); positions.push(m.positions[3 * v]!, m.positions[3 * v + 1]!, m.positions[3 * v + 2]!); } indices[3 * i + k] = w; } });
      return { mesh: { positions: Float32Array.from(positions), indices, source: Int32Array.from(list, (t) => m.source[t]!) }, near: yes };
    });
  }
}

/** Pieces of one solid in one solid again, each face known as it was. */
function together(engine: Engine, pieces: readonly Manifold[]): Manifold {
  const points: number[] = [], corners: number[] = [], faces: number[] = [], runs: number[] = [0], ids: number[] = [];
  for (const m of pieces.map((q) => q.getMesh64())) {
    const from = points.length / 3;
    for (const v of m.vertProperties) points.push(v);
    for (const v of m.triVerts) corners.push(v + from);
    for (const f of m.faceID) faces.push(f);
    for (let r = 0; r < m.runOriginalID.length; r++) { runs.push(corners.length - m.triVerts.length + m.runIndex[r + 1]!); ids.push(m.runOriginalID[r]!); }
  }
  return new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(points), triVerts: Uint32Array.from(corners), faceID: Uint32Array.from(faces), runIndex: Uint32Array.from(runs), runOriginalID: Uint32Array.from(ids) }));
}

/**
 * Letters over a pleat so tight that their sides would touch themselves or the skin (docs/design/TEXT_ON_MODEL.md). There the letters are
 * made as a solid of their own along the evened skin, from below the deepest fold to above the highest, and the cutting library joins it to
 * the model or takes it out. So no side can pass through anything. All triangles it does not touch stay the ones they were.
 */
import { isFatal, withSolids, type Engine } from './engine';
import { connect } from './topology';
import { crossingDepth, type Crossing } from './crossings';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';
import { cross, sub } from './textOnMap';
import { LETTER, SKIN, WALL } from './textOnCut';

/** What the triangles of a finished text are, next to `TextOnMade`. */
export interface Built { made: { drop: Uint32Array; points: Float32Array; faces: Uint32Array; from: Uint32Array; text: Int32Array }; kind: Uint8Array; owner: Int32Array }

/** The letters of one text as a solid. `far`: the faces that are seen in the end; `near`: the ones that vanish in the model, or in the air over it. */
export interface LetterSolid extends TriMesh { part: Uint8Array; from: Uint32Array }
const FAR = 0, NEAR = 1, SIDE = 2;

/** `faces`: the letter faces with their corners; `place`: a corner on the seen side, or on the other. */
export function letterSolid(faces: readonly { a: number; b: number; c: number; from: number }[], place: (v: number, far: boolean) => Vec3, raised: boolean): LetterSolid {
  const number = new Map<number, number>(), points: number[] = [], id = (v: number, far: boolean): number => {
    let k = number.get(v);
    if (k === undefined) { number.set(v, k = points.length / 3); points.push(...place(v, true), ...place(v, false)); }
    return k + (far ? 0 : 1);
  };
  const x: number[] = [], part: number[] = [], from: number[] = [], sides = new Set<string>();
  const add = (a: number, b: number, c: number, what: number, of: number): void => { x.push(a, b, c); part.push(what); from.push(of); };
  for (const f of faces) for (const [a, b] of [[f.a, f.b], [f.b, f.c], [f.c, f.a]] as const) sides.add(`${a} ${b}`);
  // The upper one is what is seen of raised letters; of sunken ones that is the lower one, the floor.
  for (const f of faces) {
    add(id(f.a, raised), id(f.b, raised), id(f.c, raised), raised ? FAR : NEAR, f.from);
    add(id(f.a, !raised), id(f.c, !raised), id(f.b, !raised), raised ? NEAR : FAR, f.from);
    for (const [a, b] of [[f.a, f.b], [f.b, f.c], [f.c, f.a]] as const) if (!sides.has(`${b} ${a}`)) {
      add(id(b, raised), id(a, raised), id(a, !raised), SIDE, f.from);
      add(id(b, raised), id(a, !raised), id(b, !raised), SIDE, f.from);
    }
  }
  return { positions: Float32Array.from(points), indices: Uint32Array.from(x), part: Uint8Array.from(part), from: Uint32Array.from(from) };
}

const areaOf = (p: ArrayLike<number>, a: number, b: number, c: number): number => { const P = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]; return Math.hypot(...cross(sub(P(b), P(a)), sub(P(c), P(a)))) / 2; };

/**
 * The model with the other texts (`built`) and this one. Null when it cannot be: the model is not closed, or the letters would come out
 * somewhere, run into another text, or lose a part of their faces.
 */
export function withLetterSolid(engine: Engine, base: TriMesh, built: Built, text: number, letters: LetterSolid, raised: boolean): Built | null {
  const { made } = built, n = base.positions.length, positions = new Float32Array(n + made.points.length), gone = new Set(made.drop), T = base.indices.length / 3;
  positions.set(base.positions); positions.set(made.points, n);
  /** The triangles as they are now: number of the model, or `T` and up for those of `built`. */
  const now: number[] = [], x: number[] = [];
  for (let t = 0; t < T; t++) if (!gone.has(t)) { now.push(t); x.push(base.indices[3 * t]!, base.indices[3 * t + 1]!, base.indices[3 * t + 2]!); }
  for (let f = 0; f < built.kind.length; f++) { now.push(T + f); x.push(made.faces[3 * f]!, made.faces[3 * f + 1]!, made.faces[3 * f + 2]!); }
  let out: { p: Float64Array; x: Uint32Array; model: Uint8Array; face: Uint32Array } | null;
  try {
    out = withSolids((own) => {
      const id = engine.Manifold.reserveIDs(2), solid = (mesh: TriMesh, as: number) => {
        const c = connect(mesh);
        return own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(c.positions), triVerts: c.indices, runIndex: new Uint32Array([0, c.indices.length]), runOriginalID: new Uint32Array([as]), faceID: Uint32Array.from(c.source) })));
      };
      const body = solid({ positions, indices: Uint32Array.from(x) }, id), tool = solid(letters, id + 1);
      if (body.status() !== 'NoError' || tool.status() !== 'NoError') return null;
      const m = own(raised ? body.add(tool) : body.subtract(tool)).getMesh64(), model = new Uint8Array(m.triVerts.length / 3);
      for (let r = 0; r < m.runOriginalID.length; r++) if (m.runOriginalID[r] === id) model.fill(1, m.runIndex[r]! / 3, m.runIndex[r + 1]! / 3);
      return { p: Float64Array.from(m.vertProperties), x: Uint32Array.from(m.triVerts), model, face: Uint32Array.from(m.faceID) };
    });
  } catch (e) { if (isFatal(e)) throw e; return null; }
  if (!out) return null;

  // Back to the numbers of the model: corners that were there keep theirs.
  const p32 = Float32Array.from(out.p), key = (p: ArrayLike<number>, v: number): string => `${p[3 * v]! + 0} ${p[3 * v + 1]! + 0} ${p[3 * v + 2]! + 0}`;
  const points = Array.from(made.points), fresh = new Map<string, number>(), number = (v: number, like: number): number => {
    if (like >= 0) for (let c = 0; c < 3; c++) { const q = x[3 * like + c]!; if (positions[3 * q] === p32[3 * v] && positions[3 * q + 1] === p32[3 * v + 1] && positions[3 * q + 2] === p32[3 * v + 2]) return q; }
    const k = key(p32, v);
    let o = fresh.get(k);
    if (o === undefined) { fresh.set(k, o = (n + points.length) / 3); points.push(p32[3 * v]!, p32[3 * v + 1]!, p32[3 * v + 2]!); }
    return o;
  };
  const whole = new Uint8Array(now.length), rows: { a: number; b: number; c: number; from: number; kind: number; owner: number; text: number }[] = [];
  let seen = 0, want = 0;
  for (let t = 0; t < out.model.length; t++) {
    const [u, v, w] = [out.x[3 * t]!, out.x[3 * t + 1]!, out.x[3 * t + 2]!], f = out.face[t]!;
    if (out.model[t]) {
      const a = number(u, f), b = number(v, f), c = number(w, f), q = x[3 * f]!, r = x[3 * f + 1]!, o = x[3 * f + 2]!;
      if (a === b || b === c || c === a) continue;
      if ((a === q || a === r || a === o) && (b === q || b === r || b === o) && (c === q || c === r || c === o)) { whole[f] = 1; continue; }
      const old = now[f]! - T;
      if (old >= 0 && built.owner[old]! >= 0) return null; // a letter of another text
      rows.push({ a, b, c, from: old >= 0 ? made.from[old]! : now[f]!, kind: SKIN, owner: -1, text: -1 });
    } else {
      const part = letters.part[f]!;
      if (part === NEAR) return null;
      const [a, b, c] = [number(u, -1), number(v, -1), number(w, -1)];
      if (a === b || b === c || c === a) continue;
      if (part === FAR) seen += areaOf(out.p, u, v, w);
      rows.push({ a, b, c, from: letters.from[f]!, kind: part === FAR ? LETTER : WALL, owner: text, text: part === FAR || raised ? text : -1 });
    }
  }
  for (let f = 0; f < letters.part.length; f++) if (letters.part[f] === FAR) want += areaOf(letters.positions, letters.indices[3 * f]!, letters.indices[3 * f + 1]!, letters.indices[3 * f + 2]!);
  if (Math.abs(seen - want) > 1e-3 * want) return null;
  const drop = Array.from(made.drop);
  now.forEach((t, i) => {
    if (t < T) { if (!whole[i]) drop.push(t); } else if (whole[i]) { const f = t - T; rows.push({ a: made.faces[3 * f]!, b: made.faces[3 * f + 1]!, c: made.faces[3 * f + 2]!, from: made.from[f]!, kind: built.kind[f]!, owner: built.owner[f]!, text: made.text[f]! }); }
  });
  if (rows.length < drop.length) return null; // new triangles stand where old ones went
  rows.sort((a, b) => a.kind - b.kind);
  return {
    made: { drop: Uint32Array.from(drop).sort(), points: Float32Array.from(points), faces: Uint32Array.from(rows.flatMap((r) => [r.a, r.b, r.c])), from: Uint32Array.from(rows, (r) => r.from), text: Int32Array.from(rows, (r) => r.text) },
    kind: Uint8Array.from(rows, (r) => r.kind), owner: Int32Array.from(rows, (r) => r.owner),
  };
}

/**
 * Coordinates are kept with about seven digits. Where a side meets the skin at a very flat angle, rounding alone can push an edge through its
 * neighbour by a millionth of a millimetre. No crossing is let be: the new corners there are moved by as little as that, by no more than
 * `most` in all, until nothing passes through anything. `pos` is changed. `find` counts all crossings that matter on the shape as it is; it has
 * the last word after every round, because a corner that moved can meet something new. Gives what is left, nothing when it worked, and the tree
 * of the shape as it is now. `slight`: a crossing that may be put right this way. `free`: corners that may move.
 */
export function settle(pos: Float32Array, idx: Uint32Array, find: (tree: TriTree) => Crossing[], slight: (c: Crossing) => boolean, free: (v: number) => boolean, most: number): { left: Crossing[]; tree: TriTree } {
  const from = pos.slice();
  for (let go = 0; ; go++) {
    const tree = new TriTree(pos, idx), left = find(tree);
    if (!left.length || go === ROUNDS || !left.every(slight)) return { left, tree };
    const was = pos.slice();
    if (!nudge(pos, from, idx, tree, left, free, most, 7 + go)) { pos.set(was); return { left, tree }; }
  }
}
const ROUNDS = 6;

/** One round: every pair of `pairs` is parted. What that brings about elsewhere is not looked at. */
function nudge(pos: Float32Array, from: Float32Array, idx: Uint32Array, tree: TriTree, pairs: readonly Crossing[], free: (v: number) => boolean, most: number, seed: number): boolean {
  const at = new Map<number, number[]>(), todo: { a: number; b: number }[] = [...pairs];
  const random = (): number => { seed = (seed * 16807) % 2147483647; return (2 * seed) / 2147483647 - 1; };
  const round = (v: number): number[] => {
    if (!at.has(v)) { const l: number[] = []; for (let i = 0; i < idx.length; i++) if (idx[i] === v) l.push((i / 3) | 0); at.set(v, l); }
    return at.get(v)!;
  };
  const crossed = (v: number): [number, number][] => {
    const out: [number, number][] = [], pad = 4 * most;
    for (const t of round(v)) {
      const c = [0, 1, 2].map((k) => 3 * idx[3 * t + k]!), lo = [0, 1, 2].map((d) => Math.min(...c.map((q) => pos[q + d]!)) - pad), hi = [0, 1, 2].map((d) => Math.max(...c.map((q) => pos[q + d]!)) + pad);
      tree.query(lo[0]!, lo[1]!, lo[2]!, hi[0]!, hi[1]!, hi[2]!, (u) => { if (u !== t && crossingDepth(pos, idx, t, u) > 0) out.push([t, u]); });
    }
    return out;
  };
  for (let left = 400; todo.length && left > 0; left--) {
    const { a, b } = todo[todo.length - 1]!;
    if (!(crossingDepth(pos, idx, a, b) > 0)) { todo.pop(); continue; }
    const corners = [...new Set([a, b].flatMap((t) => [0, 1, 2].map((k) => idx[3 * t + k]!)))].filter(free);
    if (!corners.length) return false;
    let better = false;
    for (let go = 0; go < 30 * corners.length && !better; go++) {
      const v = corners[go % corners.length]!, now = crossed(v), was = [...pos.subarray(3 * v, 3 * v + 3)], step = most * Math.min(1, 0.1 + go / (15 * corners.length));
      if (!now.length) continue;
      for (let d = 0; d < 3; d++) pos[3 * v + d] = from[3 * v + d]! + step * random();
      if (crossed(v).length < now.length) better = true; else pos.set(was, 3 * v);
    }
    if (!better) return false;
  }
  return !todo.length;
}

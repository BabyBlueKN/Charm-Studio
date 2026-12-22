/**
 * Make lighter (CX-45d): fewer triangles for a dense model, its shape, sharp edges and colours kept.
 *
 * Triangles that lie nearly in one plane become fewer, larger ones; the surface may move by `moveMm` at most, and how far it did move is
 * measured, not taken from the library's word. What must stay is told to the library as a number for each triangle (`faceID`): only
 * triangles of the same number are ever joined, so an edge between two numbers stays: its points may move like any other, and how far the
 * edge of a colour went is measured as well.
 * - Each colour has a number of its own, and so has each odd speck in a colour: a speck can not become the colour of a large triangle.
 * - A triangle with several colours painted on it (`keep`) and one that lies against another shell have a number nobody else has. The
 *   first would lose what is painted on it, and the second would no longer lie against its neighbour, or reach into it.
 *
 * (`asOriginal()`, which other places call before `simplify`, takes these numbers away: it is for copies whose colours do not matter.)
 *
 * It gives a sound mesh or none: closed, no fault the model did not have, as many shells, every colour with the area it had.
 */
import { checkMesh } from './check';
import type { Local } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import { sealed } from './cleanSplit';
import { paletteOf } from './palette';
import { labOf, neighboursOf } from './regions';
import { connect, edges, triangleArea } from './topology';
import { toTriangle, TriTree } from './tree';
import { likeOf, madeLike, type MeshHealth, type TriMesh } from './types';

export interface LightenSizes {
  /** How far the surface may move, mm. */
  moveMm: number;
  /** Colours nearer than this are one (as `paletteOf` measures it): light and shade within it may become one flat colour. */
  colour: number;
  /** Not worth it when more than this share of the triangles would stay. */
  mostLeft: number;
  /** Exactly this much for the library, instead of trying less and less: what a saved step was made with. */
  toleranceMm?: number;
}
export interface Paint {
  /** Red, green and blue of each triangle of the mesh. */
  rgb: Uint8Array;
  /** 1 for a triangle that has several colours on it: it stays as it is. */
  keep?: Uint8Array;
}
export interface Lightened {
  /** Null when it was refused, see `reason`. */
  mesh: Local | null;
  before: number;
  after: number;
  /** The farthest the surface or the edge of a colour moved, mm: measured from every point of the model to the new one, and from the points of the new one and places between them back. */
  movedMm: number;
  /** What the library was given. */
  toleranceMm: number;
  /** Tells this result from any other: a saved step made again must give the same. */
  print: string;
  /** `unsafe`: no try gave a sound mesh with its colours. `nothing`: there is hardly anything to take away. */
  reason?: 'unsafe' | 'nothing';
}

/** What is tried when the most does not come out sound, as shares of `moveMm`. */
const LESS = [1, 0.5, 0.25];
/** A colour may gain or lose this share of its area, and what moving its edge by `moveMm` explains. */
const AREA_SHARE = 0.02;

export function lighten(engine: Engine, mesh: Local, paint: Paint | null, sizes: LightenSizes): Lightened {
  const before = mesh.source.length, none = (reason: 'unsafe' | 'nothing'): Lightened => ({ mesh: null, before, after: before, movedMm: 0, toleranceMm: 0, print: '', reason });
  const colour = paint ? colourOf(mesh, paint.rgb, sizes.colour) : new Uint32Array(before);
  const tree = new TriTree(mesh.positions, mesh.indices), label = labels(mesh, tree, colour, paint?.keep, sizes.moveMm);
  const was = checkMesh(engine, mesh), closed = sealed(mesh), area = areas(mesh, (t) => colour[t]!), rim = rims(mesh, (t) => colour[t]!);
  let little = false;
  for (const toleranceMm of sizes.toleranceMm !== undefined ? [sizes.toleranceMm] : LESS.map((k) => k * sizes.moveMm)) {
    const raw = simplified(engine, mesh, label, toleranceMm);
    if (!raw) continue;
    const { source: from, ...shape } = raw, after = from.length;
    if (!after || from.some((l) => l < 0)) continue;
    // A number of its own stands for one triangle, so its colour is that triangle's.
    const kind = (t: number): number => (from[t]! < FIRST_OWN ? from[t]! : colour[from[t]! - FIRST_OWN]!);
    const now = areas(shape, kind);
    if (now.size !== area.size || [...area].some(([c, a]) => !now.has(c) || Math.abs(now.get(c)! - a) > AREA_SHARE * a + 2 * sizes.moveMm * (rim.long.get(c) ?? 0))) continue;
    const movedMm = Math.max(moved(mesh, tree, shape), apart(rim, rims(shape, kind)));
    if (!(movedMm <= sizes.moveMm)) continue;
    const source = sources(mesh, tree, colour, shape, from, kind);
    if (!source) continue;
    const made: Local = { ...shape, source };
    if (!sound(was, checkMesh(engine, made)) || (closed && !sealed(made))) continue;
    if (after > sizes.mostLeft * before && sizes.toleranceMm === undefined) {
      little = true;
      break; // less would take away even less
    }
    return { mesh: made, before, after, movedMm, toleranceMm, print: printOf(made) };
  }
  return none(little ? 'nothing' : 'unsafe');
}

/** Numbers from here on are of single triangles; below are colours. */
const FIRST_OWN = 2 ** 24;

/** A number for the colour of each triangle. A triangle that looks unlike the colour it was counted to, such as a speck, has one for its own look. */
function colourOf(mesh: Local, rgb: Uint8Array, one: number): Uint32Array {
  const { colours, of } = paletteOf(mesh, rgb, 255, one), lab = labOf(rgb), mean = labOf(Uint8Array.from(colours.flatMap((c) => c.rgb)));
  const odd = new Map<string, number>();
  return Uint32Array.from(of, (c, t) => {
    const d = [0, 1, 2].map((k) => lab[3 * t + k]! - mean[3 * c + k]!);
    if (Math.hypot(0.5 * d[0]!, d[1]!, d[2]!) <= 1.5 * one) return c;
    const look = [0, 1, 2].map((k) => Math.round(lab[3 * t + k]! / one)).join();
    if (!odd.has(look)) odd.set(look, 256 + odd.size);
    return odd.get(look)!;
  });
}

function labels(mesh: Local, tree: TriTree, colour: Uint32Array, keep: Uint8Array | undefined, moveMm: number): Uint32Array {
  const { positions: p, indices: x } = mesh, own = keep ? keep.slice() : new Uint8Array(colour.length), { shell, shells } = edges(x);
  if (shells > 1) {
    // Both could move towards each other.
    const reach = 2 * moveMm, seen = new Uint8Array(p.length / 3);
    for (let i = 0; i < x.length; i++) {
      const v = 3 * x[i]!, t = (i / 3) | 0;
      if (seen[x[i]!]) {
        if (seen[x[i]!] === 2) own[t] = 1;
        continue;
      }
      seen[x[i]!] = 1;
      const a = p[v]!, b = p[v + 1]!, c = p[v + 2]!;
      tree.query(a - reach, b - reach, c - reach, a + reach, b + reach, c + reach, (u) => {
        if (shell[u] === shell[t] || toTriangle(p, 3 * x[3 * u]!, 3 * x[3 * u + 1]!, 3 * x[3 * u + 2]!, a, b, c) > reach * reach) return;
        own[u] = own[t] = 1;
        seen[x[i]!] = 2;
      });
    }
  }
  return Uint32Array.from(colour, (c, t) => (own[t] ? FIRST_OWN + t : c));
}

/** The mesh with fewer triangles, `source` being the number of each; null when the library does not take it. */
function simplified(engine: Engine, mesh: Local, label: Uint32Array, toleranceMm: number): Local | null {
  try {
    return withSolids((own) => {
      const id = engine.Manifold.reserveIDs(1);
      const whole = own(new engine.Manifold(new engine.Mesh64({
        numProp: 3, vertProperties: Float64Array.from(mesh.positions), triVerts: mesh.indices, runIndex: new Uint32Array([0, mesh.indices.length]), runOriginalID: new Uint32Array([id]), faceID: label,
      })));
      const m = own(whole.simplify(toleranceMm)).getMesh64();
      return connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts), source: Int32Array.from(m.faceID) });
    });
  } catch (e) {
    if (isFatal(e)) throw e; // the library itself: said as it is, so the app can start it again
    return null;
  }
}

function areas({ positions, indices }: { positions: Float32Array; indices: Uint32Array }, kind: (t: number) => number): Map<number, number> {
  const out = new Map<number, number>();
  for (let t = 0; t < indices.length / 3; t++) out.set(kind(t), (out.get(kind(t)) ?? 0) + triangleArea(positions, indices, t));
  return out;
}
/** Where colours meet: each piece of that line as a triangle of no width (so a tree finds the way to it), and how long the edge of each colour is, mm. */
interface Rims { line: TriMesh; long: Map<number, number> }
function rims({ positions: p, indices: x }: TriMesh, kind: (t: number) => number): Rims {
  const near = neighboursOf(x, p.length / 3), long = new Map<number, number>(), pieces: number[] = [];
  for (let i = 0; i < x.length; i++) {
    const t = (i / 3) | 0, o = near[i]!;
    if (o < 0 || kind(o) === kind(t)) continue;
    const a = x[i]!, b = x[i - (i % 3) + ((i + 1) % 3)]!;
    long.set(kind(t), (long.get(kind(t)) ?? 0) + Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!));
    if (t < o) pieces.push(a, b, b);
  }
  return { line: { positions: p, indices: Uint32Array.from(pieces) }, long };
}
/** The farthest a point or the middle of a piece of one line is from the other, both ways. */
function apart(a: Rims, b: Rims): number {
  if (!a.line.indices.length && !b.line.indices.length) return 0;
  const from = ({ line: { positions: p, indices: x } }: Rims, { line }: Rims): number => {
    const tree = new TriTree(line.positions, line.indices);
    let far = 0;
    for (let i = 0; i < x.length; i += 3) for (const w of [0, 0.5, 1]) {
      const [u, v, k] = [0, 1, 2].map((j) => (1 - w) * p[3 * x[i]! + j]! + w * p[3 * x[i + 1]! + j]!) as [number, number, number];
      far = Math.max(far, tree.nearest(u, v, k));
    }
    return far;
  };
  return Math.max(from(a, b), from(b, a));
}

function moved(mesh: Local, tree: TriTree, { positions: q, indices: y }: { positions: Float32Array; indices: Uint32Array }): number {
  const p = mesh.positions, to = new TriTree(q, y);
  let far = 0;
  for (let i = 0; i < p.length; i += 3) far = Math.max(far, to.nearest(p[i]!, p[i + 1]!, p[i + 2]!));
  // And back, from its points, which the library may place anew, and from between them: the middle of each triangle and of its sides.
  for (let i = 0; i < q.length; i += 3) far = Math.max(far, tree.nearest(q[i]!, q[i + 1]!, q[i + 2]!));
  for (let t = 0; t < y.length; t += 3) for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]] as const) {
    const at = [0, 1, 2].map((k) => w[0] * q[3 * y[t]! + k]! + w[1] * q[3 * y[t + 1]! + k]! + w[2] * q[3 * y[t + 2]! + k]!);
    far = Math.max(far, tree.nearest(at[0]!, at[1]!, at[2]!));
  }
  return far;
}

/**
 * What each new triangle is on the model as it was opened. One with a number of its own, or that did not change, stays what it was, with all that is painted on it;
 * one made of several has the colour of the one nearest to its middle, of its own colour. Null when there is none: then it is not where it should be.
 */
function sources(mesh: Local, tree: TriTree, colour: Uint32Array, { positions: q, indices: y }: { positions: Float32Array; indices: Uint32Array }, from: Int32Array, kind: (t: number) => number): Int32Array | null {
  const { positions: p, indices: x, source } = mesh, out = new Int32Array(y.length / 3);
  const same = (t: number, u: number): boolean => [0, 1, 2].every((i) => [0, 1, 2].some((j) => [0, 1, 2].every((k) => q[3 * y[3 * t + i]! + k] === p[3 * x[3 * u + j]! + k])));
  for (let t = 0; t < out.length; t++) {
    if (from[t]! >= FIRST_OWN) {
      out[t] = source[from[t]! - FIRST_OWN]!;
      continue;
    }
    const [a, b, c] = [0, 1, 2].map((k) => (q[3 * y[3 * t]! + k]! + q[3 * y[3 * t + 1]! + k]! + q[3 * y[3 * t + 2]! + k]!) / 3) as [number, number, number];
    let found = tree.nearestTriangle(a, b, c);
    if (found >= 0 && same(t, found)) {
      out[t] = source[found]!;
      continue;
    }
    if (found < 0 || colour[found] !== kind(t)) {
      // Beside the edge of a colour the nearest can be across it: look around, as far as the triangle itself reaches.
      const size = Math.max(...[0, 1, 2].map((i) => Math.hypot(q[3 * y[3 * t + i]!]! - a, q[3 * y[3 * t + i]! + 1]! - b, q[3 * y[3 * t + i]! + 2]! - c)));
      found = -1;
      for (let r = size / 8; found < 0 && r <= 2 * size; r *= 2) {
        let best = Infinity;
        tree.query(a - r, b - r, c - r, a + r, b + r, c + r, (u) => {
          if (colour[u] !== kind(t)) return;
          const d = toTriangle(p, 3 * x[3 * u]!, 3 * x[3 * u + 1]!, 3 * x[3 * u + 2]!, a, b, c);
          if (d < best || (d === best && u < found)) [best, found] = [d, u];
        });
      }
      if (found < 0) return null;
    }
    const s = source[found]!;
    out[t] = s === -1 ? -1 : madeLike(Math.max(s, likeOf(s)));
  }
  return out;
}

/** No fault that was not there before, nor more of one that was, and as many shells: a thin one must not vanish. */
function sound(was: MeshHealth, now: MeshHealth): boolean {
  return now.ready && now.shells === was.shells && now.issues.every((i) => i.count <= (was.issues.find((w) => w.kind === i.kind)?.count ?? 0));
}

/** Two sums over every number of the mesh (FNV-1a), as 16 signs. */
function printOf({ positions, indices, source }: Local): string {
  let a = 0x811c9dc5, b = 0x01000193;
  for (const list of [positions, indices, source]) for (const v of new Uint32Array(list.buffer, list.byteOffset, list.length)) {
    a = Math.imul(a ^ v, 0x01000193);
    a ^= a >>> 15;
    b = Math.imul(b ^ v, 0x5bd1e995);
    b ^= b >>> 13;
  }
  return [a, b].map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

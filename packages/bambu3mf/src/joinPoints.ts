/**
 * Points that lie at one place become one point before a mesh is written into a file, for every way a mesh comes to be printed.
 *
 * A model can bring points doubled along its seams: where two colors or two pieces of its picture meet, each side has points of its own at the same
 * places. It looks closed, but its triangles are not joined there. Bambu Studio then cannot close the outline of some layers. On one whole figure it
 * refused to slice ("Object can't be printed for empty layer between ..."); on another it changed layers by itself, and 4.2 mm² of a support that
 * should touch nowhere came out joined to the figure (sliced 2026-12-31; both were right once the points were joined).
 *
 * Every triangle stays, in its place in the list and with its corners in the same order, so what is painted on a triangle stays on it. A triangle
 * whose corners would fall together keeps points of its own. A mesh that is closed as it is, and would not be once joined (two bodies that touch
 * along an edge), is left as it is, as `connect` of the mesh package does on import.
 */
import type { Mesh } from './writer';

/** As the file writes them: to a millionth of a millimetre. */
const STEP = 1e6;
/** Every edge has exactly one triangle on each side, and they run against each other. */
function isClosed(t: ArrayLike<number>, points: number): boolean {
  const seen = new Map<number, number>();
  for (let q = 0; q < t.length; q += 3) for (let k = 0; k < 3; k++) {
    const a = t[q + k]!, b = t[q + ((k + 1) % 3)]!, key = a * points + b;
    if (a === b || seen.has(key)) return false;
    seen.set(key, 1);
  }
  for (const key of seen.keys()) { const b = key % points, a = (key - b) / points; if (!seen.has(b * points + a)) return false; }
  return true;
}
/** The same mesh where no two points lie at one place; the mesh itself where none do. */
export function joinPoints<T extends Pick<Mesh, 'positions' | 'indices'>>(mesh: T): T {
  const p = mesh.positions, t = mesh.indices, n = p.length / 3, at = new Map<string, number>(), to = new Uint32Array(n), first: number[] = [];
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(p[3 * i]! * STEP)},${Math.round(p[3 * i + 1]! * STEP)},${Math.round(p[3 * i + 2]! * STEP)}`;
    let v = at.get(key);
    if (v === undefined) { v = first.length; at.set(key, v); first.push(i); }
    to[i] = v;
  }
  if (first.length === n) return mesh;
  const indices = new Uint32Array(t.length), own: number[] = [];
  for (let q = 0; q < t.length; q += 3) {
    const a = to[t[q]!]!, b = to[t[q + 1]!]!, c = to[t[q + 2]!]!;
    // Its corners would fall together: it keeps points of its own, so that no triangle is lost.
    if (a === b || b === c || a === c) { for (let k = 0; k < 3; k++) { indices[q + k] = first.length + own.length; own.push(t[q + k]!); } } else { indices[q] = a; indices[q + 1] = b; indices[q + 2] = c; }
  }
  const all = [...first, ...own];
  if (all.length >= n || (isClosed(t, n) && !isClosed(indices, all.length))) return mesh;
  const positions = new Float64Array(3 * all.length);
  all.forEach((i, v) => { positions[3 * v] = p[3 * i]!; positions[3 * v + 1] = p[3 * i + 1]!; positions[3 * v + 2] = p[3 * i + 2]!; });
  return { ...mesh, positions, indices };
}

/** Where a change made a surface pass through itself (CX-80), found quickly: only triangles that were not there before are gone through. */
import { crossings } from './crossings';
import type { TriMesh, Vec3 } from './types';

/** The triangles of a surface, by the places of their corners. */
export interface Known { count: number; points: ReadonlyMap<string, number>; /** The third corner by the first two, from the lowest on. */ third: ReadonlyMap<number, number> }
/** From its lowest corner on, turning the same way. */
const fromLowest = (a: number, b: number, c: number): Vec3 => (a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b]);
export function knownOf({ positions: p, indices: x }: TriMesh): Known {
  const points = new Map<string, number>(), third = new Map<number, number>(), ids = new Int32Array(p.length / 3);
  for (let v = 0; v < ids.length; v++) { const k = `${p[3 * v]},${p[3 * v + 1]},${p[3 * v + 2]}`; let id = points.get(k); if (id === undefined) points.set(k, (id = v)); ids[v] = id; }
  for (let t = 0; t < x.length; t += 3) { const [a, b, c] = fromLowest(ids[x[t]!]!, ids[x[t + 1]!]!, ids[x[t + 2]!]!); third.set(a * ids.length + b, c); }
  return { count: ids.length, points, third };
}
/** Where a surface passes through itself, only at triangles that are new, also those between points that were there: elsewhere it is as it was. */
export function metBeside(mesh: TriMesh, old: Known): Vec3[] {
  const { positions: p, indices: i } = mesh, ids = Int32Array.from({ length: p.length / 3 }, (_, v) => old.points.get(`${p[3 * v]},${p[3 * v + 1]},${p[3 * v + 2]}`) ?? -1);
  const fresh = Uint8Array.from({ length: i.length / 3 }, (_, t) => { const [a, b, c] = fromLowest(ids[i[3 * t]!]!, ids[i[3 * t + 1]!]!, ids[i[3 * t + 2]!]!); return a < 0 || old.third.get(a * old.count + b) !== c ? 1 : 0; });
  return crossings(p, i, (t) => !!fresh[t]).flatMap((c) => [c.a, c.b]).map((t) => [0, 1, 2].map((k) => (p[3 * i[3 * t]! + k]! + p[3 * i[3 * t + 1]! + k]! + p[3 * i[3 * t + 2]! + k]!) / 3) as Vec3);
}

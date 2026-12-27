/** The pieces of the quick preview of a plan, worked out in the model's worker: only those that changed since the last time. */
import { splitterDefaults } from '@charm-studio/defaults';
import { edges, ownersOf, piecesTouched, planPieces, type PlanPiece, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { maskOf, near } from './planShape';

type Mesh = TriMesh & { source: Int32Array };
/** What is left of the model has this id. */
export const BODY = 'body';
export interface QuickRef { id: string; /** The way it comes off; null: not known from its edge. */ out: Vec3 | null; /** Edges that are left open. */ open: number }
/** What the last preview was made of: whose each triangle was, by `ids`. */
export interface QuickHeld { mesh: Mesh; owner: Int32Array; ids: string[]; /** Which of the loose pieces of its part each triangle is on, and how many each part has. */ loose: Int32Array; count: Map<string, number> }
/** Of a part that comes as several pieces the largest has its name, the others that name with a number. */
export const pieceId = (id: string, k: number): string => (k ? `${id}~${k + 1}` : id);
export const partOfPiece = (id: string): string => id.split('~')[0]!;
/** Where the skin of a piece is on the model; undefined when there is no such piece. */
export function skinOfPiece(held: QuickHeld, piece: string): Uint8Array | undefined {
  const id = partOfPiece(piece), k = Number(piece.split('~')[1] ?? 1) - 1, at = id === BODY ? -1 : held.ids.indexOf(id);
  return (at < 0 && id !== BODY) || k >= (held.count.get(id) ?? 0) ? undefined : Uint8Array.from(held.owner, (o, t) => (o === at && held.loose[t] === k ? 1 : 0));
}
/** The pieces that hang together, the largest first. What is smaller than a crumb, and a hollow, stays with the largest. */
function apartOf(mesh: PlanPiece['mesh']): { of: Int32Array; count: number } {
  const { shell, shells } = edges(mesh.indices), p = mesh.positions, x = mesh.indices, size = new Float64Array(shells);
  if (shells < 2) return { of: new Int32Array(shell.length), count: 1 };
  shell.forEach((s, t) => { const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!]; size[s]! += (p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) + p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!)) / 6; });
  const order = [...size.keys()].sort((a, b) => size[b]! - size[a]!), least = splitterDefaults.planPieces.crumb * size[order[0]!]!, place = new Int32Array(shells);
  let count = 1;
  for (const s of order.slice(1)) if (size[s]! > least) place[s] = count++;
  return { of: Int32Array.from(shell, (s) => place[s]!), count };
}
function some({ positions: p, indices: x, source }: PlanPiece['mesh'], of: Int32Array, k: number): PlanPiece['mesh'] {
  const at = new Int32Array(p.length / 3).fill(-1), points: number[] = [], indices: number[] = [], from: number[] = [];
  of.forEach((o, t) => {
    if (o !== k) return;
    from.push(source[t]!);
    for (let i = 0; i < 3; i++) { const v = x[3 * t + i]!; if (at[v]! < 0) { at[v] = points.length / 3; points.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); } indices.push(at[v]!); }
  });
  return { positions: Float32Array.from(points), indices: Uint32Array.from(indices), source: Int32Array.from(from) };
}

/** `objects` as the plan has them, blank for a part that is not in it. `ids` that come back: all pieces there are now. */
export function quickPieces(mesh: Mesh, objects: readonly string[], ids: readonly string[], held: QuickHeld | null): { pieces: (QuickRef & { mesh: PlanPiece['mesh'] })[]; ids: string[]; held: QuickHeld } {
  const count = mesh.indices.length / 3, owner = ownersOf(objects.map((o) => (o ? maskOf(mesh, o) : null)), count), called = (i: number): string => (i < 0 ? BODY : ids[i]!);
  let only: Set<number> | undefined;
  if (held?.mesh === mesh) {
    // The same part may have another place in the plan by now, and one that is gone has none.
    const now = new Map(ids.map((id, i) => [id, i])), place = held.ids.map((id) => now.get(id) ?? -2);
    only = piecesTouched(mesh, held.owner.map((o) => (o < 0 ? -1 : place[o]!)), owner);
  }
  const there = new Set<number>(owner), pieces = only && !only.size ? [] : planPieces(mesh, near(mesh), owner, splitterDefaults.planPieces, only && new Set([...only].filter((i) => there.has(i))));
  const loose = only && held ? held.loose.slice() : new Int32Array(count), many = new Map(only && held ? [...held.count].filter(([id]) => id === BODY || ids.includes(id)) : []);
  const all = pieces.flatMap((p) => {
    const { of, count: n } = apartOf(p.mesh);
    // The skin comes first in a piece, in the order of the model.
    let i = 0;
    for (let t = 0; t < count; t++) if (owner[t] === p.part) loose[t] = of[i++]!;
    many.set(called(p.part), n);
    return Array.from({ length: n }, (_, k) => ({ id: pieceId(called(p.part), k), mesh: n > 1 ? some(p.mesh, of, k) : p.mesh, out: p.out, open: p.open }));
  });
  return { pieces: all, ids: [...there].sort((a, b) => a - b).flatMap((o) => Array.from({ length: many.get(called(o)) ?? 1 }, (_, k) => pieceId(called(o), k))), held: { mesh, owner, ids: [...ids], loose, count: many } };
}

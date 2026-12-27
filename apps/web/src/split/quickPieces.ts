/** The pieces of the quick preview of a plan, worked out in the model's worker: only those that changed since the last time. */
import { splitterDefaults } from '@charm-studio/defaults';
import { ownersOf, piecesTouched, planPieces, type PlanPiece, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { maskOf, near } from './planShape';

type Mesh = TriMesh & { source: Int32Array };
/** What is left of the model has this id. */
export const BODY = 'body';
export interface QuickRef { id: string; /** The way it comes off; null: not known from its edge. */ out: Vec3 | null; /** Edges that are left open. */ open: number }
/** What the last preview was made of: whose each triangle was, by `ids`. */
export interface QuickHeld { mesh: Mesh; owner: Int32Array; ids: string[] }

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
  return { pieces: pieces.map((p) => ({ id: called(p.part), mesh: p.mesh, out: p.out, open: p.open })), ids: [...there].sort((a, b) => a - b).map(called), held: { mesh, owner, ids: [...ids] } };
}

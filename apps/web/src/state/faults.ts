/**
 * Parts that must not be saved for printing: one that could not be made, and one that was made but is
 * below its standard, such as a cutter with a wall that is too thin in one place. Every way to a file asks here.
 */
import { mat4, type Vec3 } from '@charm-studio/core';
import { worldMatrix, type NodeId, type Project } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';

type Results = ReadonlyMap<NodeId, Pick<NodeResult, 'error' | 'issues'>>;

/** Why this part must not be saved, in the words of the engine; undefined when nothing is wrong. Also of the parts inside a group. */
export function faultOf(p: Pick<Project, 'nodes'>, results: Results, id: NodeId): string | undefined {
  const r = results.get(id), n = p.nodes[id], own = r?.error ?? r?.issues?.find((i) => i.severity === 'error')?.message;
  if (own || n?.kind !== 'group') return own;
  for (const c of n.childIds) {
    const part = p.nodes[c], inside = part?.visible && part.role === 'solid' ? faultOf(p, results, c) : undefined;
    if (inside) return inside;
  }
  return undefined;
}

/** The parts that would be in a file and must not be, each with the reason. `of`: only among these. */
export const faultyParts = (p: Pick<Project, 'nodes' | 'rootIds'>, results: Results, of: readonly NodeId[] = p.rootIds): { id: NodeId; name: string; why: string }[] =>
  of.flatMap((id) => { const n = p.nodes[id], why = n?.visible && n.role === 'solid' ? faultOf(p, results, id) : undefined; return why ? [{ id, name: n!.name, why }] : []; });

/** Said wherever such a part stops a file. */
export const faultSaid = ({ name, why }: { name: string; why: string }): string => `"${name}" has a geometry problem: ${why}`;

/** The spots that notes are about, on top of the parts in 3D: always of what stops a file, and of a warning while its part is chosen. */
export function notedPlaces(p: Project, results: ReadonlyMap<NodeId, NodeResult>, selection: readonly NodeId[]): Vec3[] {
  const out: Vec3[] = [];
  for (const [id, r] of results) {
    const places = (r.issues ?? []).flatMap((i) => (i.at && (i.severity === 'error' || (i.severity === 'warning' && selection.includes(id))) ? i.at : []));
    let shown = p.nodes[id];
    while (shown?.visible && shown.parentId) shown = p.nodes[shown.parentId];
    if (!places.length || !shown?.visible || !r.localBounds) continue;
    const m = worldMatrix(p, id), top = r.localBounds.max[2];
    for (const [x, y] of places) out.push(mat4.transformPoint(m, [x, y, top]));
  }
  return out;
}

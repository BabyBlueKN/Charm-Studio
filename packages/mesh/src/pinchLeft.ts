import { findBodies } from './bodies';
import type { Local } from './cut';
import { connect, edges, triangleArea } from './topology';

/** Shells smaller than this that are inside out or have no thickness are rounding of the cut, mm2 of surface. With one of them in it the part could not be cut again. */
const STRAY_MM2 = 1;
/** Without shells that have no thickness and hardly any skin, as a pinched place leaves them beside a cut. */
export function withoutStrays(mesh: Local): Local {
  const model = connect(mesh), e = edges(model.indices), { insideOut, flat } = findBodies(model, e), area = new Map([...insideOut, ...flat].map((s) => [s, 0]));
  if (!area.size) return mesh;
  e.shell.forEach((s, t) => { if (area.has(s)) area.set(s, area.get(s)! + triangleArea(model.positions, model.indices, t)); });
  const stays: number[] = [];
  e.shell.forEach((s, t) => { if ((area.get(s) ?? Infinity) >= STRAY_MM2) stays.push(t); });
  if (stays.length === e.shell.length) return mesh;
  const less = connect({ positions: model.positions, indices: Uint32Array.from(stays.flatMap((t) => [model.indices[3 * t]!, model.indices[3 * t + 1]!, model.indices[3 * t + 2]!])), source: Int32Array.from(stays, (t) => model.source[t]!) });
  // One that hangs on the rest by a point or an edge may have held the surface closed: then all stays as it is.
  const after = edges(less.indices);
  return after.open.length || after.nonManifold.length || after.flipped.length ? mesh : less;
}

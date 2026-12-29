/**
 * Whether an area of another colour that was cut off (`everyColour.ts`) is a part that can be used: it goes in again, and leaves no wall thinner
 * than one line of the nozzle beside it. A part by shape comes off in any case; a colour is worth no part that spoils another one.
 */
import { checkParts, type PartsCheckSizes, type PartsFinding, type TriMesh, type Vec3 } from '@charm-studio/mesh';

/** Around the piece, mm: more than a part is moved to be clear, and than a wall is thin. */
const AROUND_MM = 6;
/** A thin place that was there before is not this one's fault: its middle this near to the old one, mm. */
const SAME_MM = 2;
export type ColourFault = 'round' | 'thin';

/** The triangles of a part near a box. */
function nearTo({ positions: p, indices: x }: TriMesh, min: Vec3, max: Vec3): TriMesh {
  const keep: number[] = [];
  for (let t = 0; t < x.length; t += 3) {
    let near = true;
    for (let k = 0; near && k < 3; k++) { const a = p[3 * x[t]! + k]!, b = p[3 * x[t + 1]! + k]!, c = p[3 * x[t + 2]! + k]!; near = Math.max(a, b, c) > min[k]! - AROUND_MM && Math.min(a, b, c) < max[k]! + AROUND_MM; }
    if (near) keep.push(x[t]!, x[t + 1]!, x[t + 2]!);
  }
  return { positions: p, indices: Uint32Array.from(keep) };
}
function look(list: { mesh: TriMesh; ways: Vec3[] }[], sizes: PartsCheckSizes): PartsFinding[] {
  const run = checkParts(list, [], sizes);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}
/** `round`: it lies round the part it came off, or behind something, so it cannot be put on. `thin`: it, or what it came off, has a wall too thin to print now. Null: neither. */
export function colourFault(whole: TriMesh, piece: { mesh: TriMesh; way: Vec3 | null }, rest: TriMesh, sizes: PartsCheckSizes): ColourFault | null {
  const { positions: p, indices: x } = piece.mesh, min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const i of x) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, p[3 * i + k]!); max[k] = Math.max(max[k]!, p[3 * i + k]!); }
  const found = look([{ mesh: piece.mesh, ways: piece.way ? [piece.way] : [] }, { mesh: nearTo(rest, min, max), ways: [] }], sizes);
  if (found.some((f) => f.kind === 'stuck')) return 'round';
  const thin = found.filter((f) => f.kind === 'thin' && !f.flake);
  if (!thin.length) return null;
  const before = look([{ mesh: nearTo(whole, min, max), ways: [] }], sizes).filter((f) => f.kind === 'thin' && !f.flake);
  return thin.some((f) => !before.some((b) => Math.hypot(...b.centre.map((v, k) => v - f.centre[k]!)) < SAME_MM)) ? 'thin' : null;
}

/**
 * What was painted on a model, round a text on it or a hole for a screw in it (both are kept the same way). Letters take the place of whole triangles of the model; the skin that is left of each has
 * other triangles, and those get the painting it had there. What the letters stand on is theirs.
 */
import { modelTextDefaults } from '@charm-studio/defaults';
import { asTexted, fromBase64, packed, plainMesh, triangles, type MeshNode, type Plain } from '@charm-studio/document';
import { paintPieces, paintWithin } from '@charm-studio/io';
import { TriTree } from '@charm-studio/mesh';
import { MOST_MARKS, type MarkKind, type Marks } from '../state/marks';

type P = [number, number, number];
type Shares = Parameters<typeof paintWithin>[2];
/** So far off its plane a corner of what is left of a triangle may lie, from rounding, mm. */
const OFF_MM = 2e-3;

/** For each new triangle that is what is left of an old one: which, and its corners as shares of the old one's. */
function remains(n: MeshNode): { triangle: number; was: number; corners: Shares; longMm: number }[] {
  const plain = plainMesh(n);
  if (!plain) return [];
  const { positions: p, indices: x } = triangles(n), gone = new Uint32Array(fromBase64(n.texts!.plain.drop).buffer), drop = Array.from({ length: gone.length / 4 }, (_, i) => gone[4 * i]!), old = Uint32Array.from(drop.flatMap((t) => [...plain.indices.subarray(3 * t, 3 * t + 3)])), tree = new TriTree(plain.positions, old), out: ReturnType<typeof remains> = [];
  const at = (from: Float32Array, v: number): P => [from[3 * v]!, from[3 * v + 1]!, from[3 * v + 2]!], sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const look = (triangle: number): void => {
    const q = [0, 1, 2].map((k) => at(p, x[3 * triangle + k]!)) as [P, P, P], way = cross(sub(q[1], q[0]), sub(q[2], q[0])), size = Math.hypot(...way);
    const k = tree.nearestTriangle((q[0][0] + q[1][0] + q[2][0]) / 3, (q[0][1] + q[1][1] + q[2][1]) / 3, (q[0][2] + q[1][2] + q[2][2]) / 3, OFF_MM);
    if (k < 0 || !size) return;
    const [a, b, c] = [0, 1, 2].map((j) => at(plain.positions, old[3 * k + j]!)) as [P, P, P], n = cross(sub(b, a), sub(c, a)), all = Math.hypot(...n);
    // A side of a letter stands square on it, and its face lies over or under it.
    if (dot(way, n) < 0.9 * size * all || q.some((v) => Math.abs(dot(sub(v, a), n)) > OFF_MM * all)) return;
    const corners = q.map((v) => { const s = dot(cross(sub(c, b), sub(v, b)), n) / (all * all), t = dot(cross(sub(a, c), sub(v, c)), n) / (all * all); return [s, t, 1 - s - t]; }) as unknown as Shares;
    out.push({ triangle, was: drop[k]!, corners, longMm: Math.max(...q.map((v, i) => Math.hypot(...sub(v, q[(i + 1) % 3]!)))) });
  };
  drop.forEach(look);
  for (let t = n.texts!.plain.triangles; t < x.length / 3; t++) look(t);
  return out;
}

/** The part as it was before each time something was put on it, the first of them first: as if it all were texts. */
function layers(n: MeshNode): MeshNode[] {
  if (!n.holes) return [n];
  const bare = ({ positions, indices, of, colours }: Plain): MeshNode => ({ ...n, positions: packed(positions), indices: packed(indices), paint: of === null ? undefined : { of, colours } });
  // Letters over holes, or holes beside letters: what came last can be taken off, and what is under it after that.
  const words = n.texts && plainMesh(n), holed = asTexted(n);
  if (words) { const { texts: _, ...under } = bare(words); return [...layers(under), n]; }
  const solid = n.texts && plainMesh(holed);
  if (solid) { const { holes: _, ...under } = bare(solid); return [...layers(under), holed]; }
  return [holed];
}
export const leftOfPainted = (n: MeshNode): { n: MeshNode; left: ReturnType<typeof remains> }[] => layers(n).map((l) => ({ n: l, left: remains(l) }));

/** `marks` as they were painted on the model without any text or hole. */
export const marksOnText = (n: MeshNode, kind: MarkKind, marks: Marks, on = leftOfPainted(n)): Marks => on.reduce((m, l) => onLayer(l.n, kind, m, l.left), marks);
function onLayer(n: MeshNode, kind: MarkKind, marks: Marks, left: ReturnType<typeof remains>): Marks {
  if (!n.texts) return marks;
  const out = new Map(marks), gone = new Uint32Array(fromBase64(n.texts.plain.drop).buffer), back = !!n.filePrint?.marks?.mirrored, turned = (c: Shares): Shares => (back ? [c[2], c[1], c[0]].map(([a, b, d]) => [d, b, a]) as unknown as Shares : c);
  for (let i = 0; i < gone.length; i += 4) out.delete(gone[i]!);
  for (const { triangle, was, corners, longMm } of left) {
    const mark = marks.get(was);
    if (mark === undefined) continue;
    const now = paintPieces(mark, MOST_MARKS[kind])!.length === 1 ? mark : paintWithin(mark, MOST_MARKS[kind], turned(corners), longMm, modelTextDefaults.paintMm);
    if (now) out.set(triangle, now);
  }
  return out;
}

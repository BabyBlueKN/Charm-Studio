/** In the worker: the folds and colour lines of a part, which smoothing a spot and the brushes stop at. */
import { FOLD, foldLengths, foldsOf, likeOf, neighboursOf, netOf, staysOf, type Folds, type FoldSizes, type HealPaint, type Net, type TriMesh } from '@charm-studio/mesh';

type Mesh = TriMesh & { source: Int32Array };
/** The colour of each triangle as a number, or null for a model without colours. */
export function kindsOf({ source }: Mesh, paint: Pick<HealPaint, 'rgb' | 'kind'> | null): Int32Array | null {
  if (!paint) return null;
  const { rgb, kind } = paint, known = new Map<number, number>();
  return Int32Array.from(source, (s) => {
    const o = 3 * (s < 0 ? likeOf(s) : s);
    if (o < 0) return -1;
    const [r, g, b] = [rgb[o]!, rgb[o + 1]!, rgb[o + 2]!], c = (r << 16) | (g << 8) | b;
    let k = known.get(c);
    if (k === undefined) known.set(c, (k = kind(r, g, b)));
    return k;
  });
}
/** The colour of a triangle of the original, as a number. */
export const kindOf = ({ rgb, kind }: Pick<HealPaint, 'rgb' | 'kind'>) => (s: number): number => kind(rgb[3 * s]!, rgb[3 * s + 1]!, rgb[3 * s + 2]!);
const lines = new WeakMap<Mesh, { by: string; net: Net; folds: Folds; near: Int32Array }>();
/** Worked out once for a part. `had`: what is there already will do. */
export function linesOf(mesh: Mesh, paint: HealPaint | null, sizes: FoldSizes, had = false): { net: Net; folds: Folds; near: Int32Array } {
  const by = JSON.stringify(sizes), was = lines.get(mesh);
  if (was && (had || was.by === by)) return was;
  const net = netOf(mesh), made = { by, net, folds: foldsOf(mesh, net, sizes, kindsOf(mesh, paint)), near: neighboursOf(mesh.indices, mesh.positions.length / 3) };
  lines.set(mesh, made);
  return made;
}
/** A 1 for each point on a fold, a line between colours is none. */
export const foldedFor = (mesh: Mesh, paint: HealPaint | null, sizes: FoldSizes): Uint8Array => Uint8Array.from(linesOf(mesh, paint, sizes).folds.held, (h) => (h === FOLD ? 1 : 0));
export function staysFor(mesh: Mesh, paint: HealPaint | null, sizes: FoldSizes, spots: readonly { triangle: number; radiusMm: number }[] | null): Uint8Array {
  const { net, folds, near } = linesOf(mesh, paint, sizes);
  return staysOf(mesh, near, folds, spots, spots ? { long: foldLengths(mesh.positions, net, folds), wrinkle: sizes.wrinkle } : undefined);
}

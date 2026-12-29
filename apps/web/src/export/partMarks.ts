/**
 * Support painted on the parts of a split figure (W-83 d). A part is made anew for every look at the plates, so what was painted is kept beside it, by its key, with what the part
 * looked like then: the marks belong to its triangles. The same triangles lying another way were turned, and the marks go along; other triangles are another part, and they do not fit.
 */
import type { FigureInput } from '@charm-studio/bambu3mf';
import { paintPieces } from '@charm-studio/io';
import { asksSupport, type Marks } from './supportPaint';
import { withPainted } from './painting';

type Mesh = Pick<FigureInput['parts'][number], 'positions' | 'indices'>;
/** Which triangles, and how they lie. */
export interface PartShapeId { triangles: number; form: number; lies: number }
export interface PartMarks { marks: Marks; of: PartShapeId }
/** 'same': as it was painted; 'turned': it lies another way or is another size; 'other': it was cut or made another way. */
export type MarksFit = 'same' | 'turned' | 'other';

const mix = (h: number, v: number): number => Math.imul(h ^ v, 16777619) >>> 0;
/** Where it stands on the plate does not count. */
export function shapeIdOf({ positions: p, indices: x }: Mesh): PartShapeId {
  const low = [Infinity, Infinity, Infinity];
  for (let i = 0; i < p.length; i++) low[i % 3] = Math.min(low[i % 3]!, p[i]!);
  let form = 2166136261, lies = 2166136261;
  for (let i = 0; i < x.length; i++) form = mix(form, x[i]!);
  // To a tenth of a millimetre, that a last digit makes no difference.
  for (let i = 0; i < p.length; i++) lies = mix(lies, Math.round(10 * (p[i]! - low[i % 3]!)));
  return { triangles: x.length / 3, form, lies };
}
export function fitOf(was: PartShapeId, now: PartShapeId): MarksFit {
  return was.triangles !== now.triangles || was.form !== now.form ? 'other' : was.lies === now.lies ? 'same' : 'turned';
}
/** A part with what was painted on it, for the file. One that gets no support by itself gets it only where it is green. */
export function asPainted<T extends Pick<FigureInput['parts'][number], 'indices' | 'marks' | 'support'> & { painted?: Marks }>(part: T): Omit<T, 'painted'> {
  const { painted, ...plain } = part, { support, ...rest } = plain;
  if (!painted?.size) return plain;
  return withPainted((support === false && asksSupport(painted) ? rest : plain) as Omit<T, 'painted'>, painted, support === false);
}
/** How much of what shows is painted green, mm². */
export function greenSeen({ positions: p, indices: x }: Mesh, hidden: ArrayLike<number> | undefined, marks: Marks): number {
  let sum = 0;
  if (hidden) for (const [t, m] of marks) {
    if (hidden[t]) continue;
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as [number, number, number], v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as [number, number, number], mm2 = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    for (const { corners: [A, B, C], state } of paintPieces(m, 2) ?? []) if (state === 1) sum += mm2 * Math.abs((B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]));
  }
  return sum;
}

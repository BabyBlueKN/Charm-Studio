/** Shapes of a slicer's file that only cut ("negative parts"), taken out of the part they stand in. Every triangle that is left knows which one it was, so colours and painting stay. */
import { readTagged, solidOf, type Tag } from './cleanSplit';
import { withSolids, type Engine } from './engine';
import { connect } from './topology';
import type { TriMesh } from './types';

export type CutOut = { /** Indices of helpers that could not cut. */ skipped: number[] } & (
  /** `source`: the triangle of the part that each one was, -1 on the walls of the hole. Without any triangle: nothing is left of it. */
  | { mesh: TriMesh & { source: Int32Array } }
  /** `beside`: no usable helper meets the part. `open`: the part itself could not be cut. */
  | { not: 'beside' | 'open' });

/** A mirrored shape may be inside out. */
const outward = (m: TriMesh & { source: Int32Array }): TriMesh & { source: Int32Array } => {
  const { positions: p, indices: x } = m;
  let six = 0;
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!];
    six += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return six < 0 ? { ...m, indices: x.map((_, i) => x[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]!) } : m;
};
const whole = (m: TriMesh): TriMesh & { source: Int32Array } => outward(connect({ positions: m.positions, indices: m.indices }));

export function cutOut(engine: Engine, part: TriMesh, cutters: readonly TriMesh[]): CutOut {
  return withSolids((own): CutOut => {
    const tags: Tag[] = [], sound = (m: TriMesh & { source: Int32Array }, to: Tag[]) => { try { const s = solidOf(engine, own, m, to); return s.status() === 'NoError' && !s.isEmpty() ? s : null; } catch { return null; } };
    const body = sound(whole(part), tags), skipped: number[] = [];
    if (!body) return { not: 'open', skipped };
    const tools = cutters.flatMap((c, i) => {
      const tool = sound(whole(c), []);
      if (tool) return [tool];
      skipped.push(i);
      return [];
    });
    if (!tools.length) return { not: 'beside', skipped };
    const left = own(body.subtract(own(engine.Manifold.union(tools))));
    if (left.status() !== 'NoError') return { not: 'open', skipped };
    return body.volume() - left.volume() > 1e-6 ? { mesh: readTagged(left, tags), skipped } : { not: 'beside', skipped };
  });
}

/**
 * Room for the first layer of a part that is printed on a hidden flat face, as a head on its back: that layer comes out a little wider than
 * drawn, and then jams in the part it goes into, deep inside where nobody sees why the seam stays open. So the part itself is made smaller
 * there: its first layer is set back all round, and it comes back to its full size just above. Nothing is taken off the other part, and
 * nothing where the edge on the plate, or what is next to it, is seen.
 */
import { prepare, read, concat, type Local } from './cut';
import { closedParts, sealed } from './cleanSplit';
import { isFatal, withSolids, type Engine } from './engine';
import { atPeg, type KeptBox, type SourcedMesh } from './jointRoom';
import { triangleArea } from './topology';
import type { Vec3 } from './types';
import { laid, layDown } from './wayUp';

export interface FirstLayerSizes {
  /** So much is the first layer set back, mm. */
  backMm: number;
  /** All of it up to here, mm above the plate, and less and less up to there. */
  fullMm: number;
  goneMm: number;
  /** So far beside what is seen nothing goes, mm. */
  clearMm: number;
  /** A face on the plate that would keep less than this share of itself is left alone: it has to hold the part while it prints. */
  leastShare: number;
}
/** Triangles this near to the plate belong to the face on it, mm; how far beside a hidden edge the tool reaches, mm; steps on the way back to full size; the smallest face that counts, mm2; steps in the outline under `FINE_MM` go, as they would fall together when it is rounded. */
const ON_MM = 0.02, REACH_MM = 1.2, STEPS = 4, FINE_MM = 0.02, LEAST_MM2 = 2, ROUND = 16;
type Flat = [number, number];

/** The part with its first layer set back where that is hidden; null where there is nothing to do, or nothing safe. `plain`: as it was cut, before its pegs and holes; `keep`: pegs that are part of it. */
export function firstLayerBack<M extends SourcedMesh>(engine: Engine, mesh: M, down: Vec3, s: FirstLayerSizes, { plain = mesh, keep = [] }: { plain?: SourcedMesh; keep?: readonly KeptBox[] } = {}): { mesh: M; takenMm3: number } | null {
  const lay = layDown(plain.positions, down), p = laid(plain.positions, lay), { indices: x, source } = plain, n = p.length / 3;
  // On a peg that was put on it since it does not stand on this face.
  const own = laid(mesh.positions, lay);
  for (const v of mesh.indices) if (own[3 * v + 2]! < -ON_MM) return null;
  const at = (t: number, k: number): number => 3 * x[3 * t + (k % 3)]!, on = new Set<number>(), sides = new Set<number>(), edges: [Flat, Flat][] = [];
  source.forEach((from, t) => {
    if (from !== -1 || [0, 1, 2].some((k) => p[at(t, k) + 2]! > ON_MM)) return;
    on.add(t);
    for (let k = 0; k < 3; k++) sides.add(x[3 * t + k]! * n + x[3 * t + ((k + 1) % 3)]!);
  });
  source.forEach((from, t) => {
    if (from !== -1 || on.has(t) || keep.some((b) => atPeg(b, [0, 1, 2].map((c) => [0, 1, 2].reduce((sum, k) => sum + plain.positions[at(t, k) + c]! / 3, 0)) as Vec3))) return;
    for (let k = 0; k < 3; k++) if (sides.has(x[3 * t + ((k + 1) % 3)]! * n + x[3 * t + k]!)) edges.push([[p[at(t, k)]!, p[at(t, k) + 1]!], [p[at(t, k + 1)]!, p[at(t, k + 1) + 1]!]]);
  });
  if (!edges.length) return null;
  const flats: { delete(): void }[] = [], flat = <S extends { delete(): void }>(f: S): S => { flats.push(f); return f; };
  try {
    return withSolids((hold) => {
      const { CrossSection, Manifold } = engine, round = ([a, b]: Flat, r: number): Flat[] => Array.from({ length: ROUND }, (_, i) => [a + r * Math.cos((2 * Math.PI * i) / ROUND), b + r * Math.sin((2 * Math.PI * i) / ROUND)]);
      const size = (l: Flat[]): number => l.reduce((sum, [a, b], i) => { const [c, d] = l[(i + 1) % l.length]!; return sum + (a * d - c * b) / 2; }, 0), section = (l: Flat[][]) => flat(new CrossSection(l.flatMap((q) => { const a = size(q); return Math.abs(a) < 1e-9 ? [] : [a < 0 ? [...q].reverse() : q]; })));
      /** All within so far of these lines. */
      const along = (l: [Flat, Flat][], mm: number) => section(l.flatMap(([a, b]) => {
        const far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = (mm * (b[1] - a[1])) / far, v = (mm * (a[0] - b[0])) / far;
        return [round(a, mm), round(b, mm), [[a[0] + u, a[1] + v], [b[0] + u, b[1] + v], [b[0] - u, b[1] - v], [a[0] - u, a[1] - v]] as Flat[]];
      }));
      const beside = along(edges, REACH_MM), seen: Flat[][] = [];
      source.forEach((from, t) => { if (from !== -1 && [0, 1, 2].some((k) => p[at(t, k) + 2]! < s.goneMm + ON_MM)) seen.push([0, 1, 2].map((k): Flat => [p[at(t, k)]!, p[at(t, k) + 1]!])); });
      const lies = hold(new Manifold(new engine.Mesh({ numProp: 3, vertProperties: p, triVerts: x }))), foot = flat(lies.slice(ON_MM));
      let where = beside;
      // An upright wall has no size from above: so its sides, too.
      if (seen.length) where = flat(where.subtract(flat(section(seen).add(along(seen.flatMap(([a, b, c]): [Flat, Flat][] => [[a!, b!], [b!, c!], [c!, a!]]), s.clearMm)))));
      const ringOf = (f: typeof foot, mm: number) => flat(flat(f.offset(3 * REACH_MM, 'Round')).subtract(flat(f.offset(-mm, 'Round'))));
      for (const one of foot.decompose().map(flat)) {
        const left = one.area() - flat(flat(one.intersect(where)).intersect(ringOf(one, s.backMm))).area();
        if (one.area() < LEAST_MM2 || left < s.leastShare * one.area()) where = flat(where.subtract(flat(one.offset(REACH_MM, 'Round'))));
      }
      if (where.isEmpty()) return null;
      const step = (s.goneMm - s.fullMm) / STEPS, layers = [{ from: -1, to: s.fullMm, of: foot, mm: s.backMm }, ...Array.from({ length: STEPS }, (_, i) => ({ from: s.fullMm + i * step, to: s.fullMm + (i + 1) * step, of: flat(lies.slice(s.fullMm + (i + 0.5) * step)), mm: s.backMm * (1 - (i + 0.5) / STEPS) }))];
      const slabs = layers.flatMap(({ from, to, of, mm }) => { const ring = flat(flat(where.intersect(ringOf(of, mm))).simplify(FINE_MM)); return ring.isEmpty() ? [] : [hold(hold(ring.extrude(to - from)).translate([0, 0, from]))]; });
      if (!slabs.length) return null;
      const [a, b, c] = lay.turn, tool = hold(hold(hold(Manifold.union(slabs)).translate(lay.move.map((v) => -v) as Vec3)).transform([a[0], a[1], a[2], 0, b[0], b[1], b[2], 0, c[0], c[1], c[2], 0, 0, 0, 0, 1]));
      const { originalId, bodies } = prepare(engine, mesh, hold), was = bodies.reduce((sum, q) => sum + q.solid().volume(), 0), cut = bodies.map((q) => hold(q.solid().subtract(tool))), takenMm3 = was - cut.reduce((sum, q) => sum + q.volume(), 0);
      if (takenMm3 < 0.01) return null;
      const made = concat(cut.map((q): Local => { const l = read(q, originalId); return { ...l, source: l.source.map((t) => (t < 0 ? -1 : mesh.source[t]!)) }; })), skin = (m: SourcedMesh): number => m.source.reduce((sum, from, t) => (from === -1 ? sum : sum + triangleArea(m.positions, m.indices, t)), 0);
      const done = sealed(made) ? made : closedParts(mesh, [{ mesh: made }])?.[0]?.mesh;
      // Nothing that is seen may go, and it stays closed; else it is left as it was.
      return Math.abs(skin(made) - skin(mesh)) < 0.01 + 1e-6 * skin(mesh) && done ? { mesh: { ...mesh, ...done }, takenMm3 } : null;
    });
  } catch (e) {
    if (isFatal(e)) throw e;
    return null;
  } finally {
    for (const f of flats) f.delete();
  }
}

/**
 * Holes for hardware in an opened model (W-86, docs/design/MECHANICAL.md). Each is a solid turned about the line the screw goes along, with a
 * nut's own shape beside it, taken out by the cutting library. Every triangle that no hole touches stays the one it was, with its number, so
 * colours and painting stay where they are and the model without its holes can be put back.
 */
import { withSolids, type Engine } from './engine';
import { connect, edges } from './topology';
import type { TriMesh, Vec3 } from './types';

export interface HoleTool {
  point: Vec3;
  /** Unit vectors: `n` out of the part, `x` the way a nut slides out. */
  x: Vec3;
  y: Vec3;
  n: Vec3;
  /** Widest radius at the face, mm. */
  mouthMm: number;
  /** Radius and height from the axis over the face to the axis at the bottom; `up` over the face, `reach` for a hole through everything. */
  profile(up: number, reach: number): [number, number][];
  nut(up: number, slotMm: number): { ring: [number, number][]; top: number; bottom: number } | null;
  /** A thread: cut across, turned round once for each pitch upward, from `topMm` under the face. `deepMm` null: through everything. */
  thread?: { ring: [number, number][]; pitchMm: number; topMm: number; deepMm: number | null; /** The other way round, for a model that is mirrored. */ left?: boolean } | null;
}

/** The same as the cut of letters gives, so it goes into a design the same way. */
export interface HolesCut { drop: Uint32Array; points: Float32Array; faces: Uint32Array; from: Uint32Array; text: Int32Array }
/** `open`: the model is not closed. `beside`: this hole does not meet it. `failed`: the result would not be one closed surface. */
export type HoleProblem = { problem: 'open' | 'failed' } | { problem: 'beside'; hole: number };

/** Sides of a round hole: a circle of 8 mm is off by 0.002 mm. */
const SIDES = 96;
/** A tool stands so far out of the face, and out of the side a nut slides in from, mm. */
export const OUT_MM = 0.05;
/** Material that begins this close under the face belongs to it, mm. */
const SKIN_MM = 0.02;

type P2 = [number, number];
const clockwise = (r: readonly P2[]): boolean => r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]!; return s + x * v - u * y; }, 0) < 0;
const around = (r: P2[]): P2[] => (clockwise(r) ? [...r].reverse() : r);

export function cutHoles(engine: Engine, base: TriMesh, tools: readonly HoleTool[]): HolesCut | HoleProblem {
  const T = base.indices.length / 3, x = base.indices, positions = base.positions;
  const got = withSolids((own): HoleProblem | { p: Float32Array; x: Uint32Array; of: Int32Array; face: Uint32Array } => {
    const id = engine.Manifold.reserveIDs(1), c = connect(base);
    let body: InstanceType<Engine['Manifold']>;
    try {
      body = own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(c.positions), triVerts: c.indices, runIndex: new Uint32Array([0, c.indices.length]), runOriginalID: new Uint32Array([id]), faceID: Uint32Array.from(c.source) })));
    } catch { return { problem: 'open' }; }
    if (body.status() !== 'NoError' || body.isEmpty()) return { problem: 'open' };
    const box = body.boundingBox(), size = Math.hypot(...box.max.map((v, d) => v - box.min[d]!)), whole = body, holes: number[] = [];
    let now = body;
    for (const [k, t] of tools.entries()) {
      const there = [...t.x, 0, ...t.y, 0, ...t.n, 0, ...t.point, 1] as Parameters<typeof body.transform>[0];
      const back = [t.x[0], t.y[0], t.n[0], 0, t.x[1], t.y[1], t.n[1], 0, t.x[2], t.y[2], t.n[2], 0, ...[t.x, t.y, t.n].map((a) => -(a[0] * t.point[0] + a[1] * t.point[1] + a[2] * t.point[2])), 1] as Parameters<typeof body.transform>[0];
      const prism = (ring: P2[], top: number, bottom: number) => own(own(own(engine.Manifold.extrude([around(ring)], top - bottom)).translate([0, 0, bottom])).transform(there));
      /** How far the material that a try-out solid meets goes, in the hole's own frame, of the pieces that `touch`. */
      const reaches = (tool: InstanceType<Engine['Manifold']>, axis: 0 | 2, touch: (lo: Vec3) => boolean): number => {
        const met = own(own(whole.intersect(tool)).transform(back));
        return Math.max(-Infinity, ...met.decompose().map((s) => { const b = own(s).boundingBox(); return touch(b.min as Vec3) ? b.max[axis]! : -Infinity; }));
      };
      // On a hollow face the material rises beside the point; the tool reaches as far out as that, not into what is across a gap.
      const m = t.mouthMm, square: P2[] = [[-m, -m], [m, -m], [m, m], [-m, m]], up = Math.max(0, reaches(prism(square, m, -SKIN_MM), 2, (lo) => lo[2] < 0)) + OUT_MM;
      let tool = own(own(engine.Manifold.revolve([around(t.profile(up, 2 * size))], SIDES)).transform(there));
      const long = t.nut(up, 2 * size);
      if (long) {
        // A nut slides in from the nearest outside; what lies beyond that stays whole.
        const slot = reaches(prism(long.ring, long.top, long.bottom), 0, (lo) => lo[0] < m), n = t.nut(up, Number.isFinite(slot) ? slot + OUT_MM : m)!;
        tool = own(tool.add(prism(n.ring, n.top, n.bottom)));
      }
      if (t.thread) {
        const low = t.thread.deepMm === null ? own(whole.transform(back)).boundingBox().min[2]! - OUT_MM : -t.thread.deepMm, long = -t.thread.topMm - low, turns = long / t.thread.pitchMm;
        tool = own(tool.add(own(own(own(engine.Manifold.extrude([around(t.thread.ring)], long, Math.ceil(turns * t.thread.ring.length), (t.thread.left ? -360 : 360) * turns)).translate([0, 0, low])).transform(there))));
      }
      tool = own(tool.asOriginal());
      holes.push(tool.originalID());
      const was = now.volume();
      now = own(now.subtract(tool));
      if (!(was - now.volume() > 1e-6)) return { problem: 'beside', hole: k };
    }
    if (now.status() !== 'NoError' || now.isEmpty()) return { problem: 'failed' };
    const g = now.getMesh64(), of = new Int32Array(g.triVerts.length / 3).fill(-1);
    for (let r = 0; r < g.runOriginalID.length; r++) { const h = holes.indexOf(g.runOriginalID[r]!); if (h >= 0) of.fill(h, g.runIndex[r]! / 3, g.runIndex[r + 1]! / 3); }
    return { p: Float32Array.from(g.vertProperties), x: Uint32Array.from(g.triVerts), of, face: Uint32Array.from(g.faceID) };
  });
  if ('problem' in got) return got;

  // Back to the numbers of the model: corners that were there keep theirs.
  const { p, of, face } = got, points: number[] = [], fresh = new Map<string, number>(), n = positions.length, number = (v: number, like: number): number => {
    if (like >= 0) for (let c = 0; c < 3; c++) { const q = x[3 * like + c]!; if (positions[3 * q] === p[3 * v] && positions[3 * q + 1] === p[3 * v + 1] && positions[3 * q + 2] === p[3 * v + 2]) return q; }
    const key = `${p[3 * v]! + 0} ${p[3 * v + 1]! + 0} ${p[3 * v + 2]! + 0}`;
    let o = fresh.get(key);
    if (o === undefined) { fresh.set(key, o = (n + points.length) / 3); points.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); }
    return o;
  };
  const stays = new Uint8Array(T), rows: { a: number; b: number; c: number; from: number; hole: number }[] = [];
  for (let t = 0; t < of.length; t++) {
    const old = of[t]! < 0, f = old ? face[t]! : -1, [a, b, c] = [0, 1, 2].map((k) => number(got.x[3 * t + k]!, f)) as [number, number, number];
    // Corners that rounding brought together: the triangles on both sides of that edge vanish alike.
    if (a === b || b === c || c === a) continue;
    if (old && [a, b, c].every((v) => v === x[3 * f] || v === x[3 * f + 1] || v === x[3 * f + 2])) { stays[f] = 1; continue; }
    rows.push({ a, b, c, from: f, hole: of[t]! });
  }
  // The walls take the colour of the model at the mouth.
  const mouth = tools.map((t) => {
    let best = 0, far = Infinity;
    for (const r of rows) if (r.hole < 0) for (const v of [r.a, r.b, r.c]) { const d = Math.hypot(...[0, 1, 2].map((k) => (v < n / 3 ? positions[3 * v + k]! : points[3 * v + k - n]!) - t.point[k]!)); if (d < far) { far = d; best = r.from; } }
    return best;
  });
  for (const r of rows) if (r.hole >= 0) r.from = mouth[r.hole]!;
  const drop: number[] = [];
  for (let t = 0; t < T; t++) if (!stays[t]) drop.push(t);
  // New triangles stand where old ones went. Where a hole took more than it made, some of the new ones are divided about their middle.
  const at = (v: number, k: number): number => (v < n / 3 ? positions[3 * v + k]! : points[3 * v + k - n]!);
  if (rows.length < drop.length) {
    const area = (r: { a: number; b: number; c: number }): number => { const e = [0, 1, 2].map((k) => at(r.b, k) - at(r.a, k)), f = [0, 1, 2].map((k) => at(r.c, k) - at(r.a, k)); return Math.hypot(e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!); };
    while (rows.length < drop.length) {
      const order = rows.map((r, i) => [area(r), i] as const).sort((a, b) => b[0] - a[0]);
      for (const [, i] of order.slice(0, Math.max(1, Math.min(order.length >> 1, Math.ceil((drop.length - rows.length) / 2))))) {
        const r = rows[i]!, m = (n + points.length) / 3;
        for (let k = 0; k < 3; k++) points.push(Math.fround((at(r.a, k) + at(r.b, k) + at(r.c, k)) / 3));
        rows[i] = { ...r, c: m };
        rows.push({ ...r, a: r.b, b: r.c, c: m }, { ...r, a: r.c, b: r.a, c: m });
      }
    }
  }
  const out: HolesCut = { drop: Uint32Array.from(drop), points: Float32Array.from(points), faces: Uint32Array.from(rows.flatMap((r) => [r.a, r.b, r.c])), from: Uint32Array.from(rows, (r) => r.from), text: new Int32Array(rows.length).fill(-1) };
  return isClosed(withHoles(base, out)) ? out : { problem: 'failed' };
}

/** The model with its holes, as `bakeTexts` of the document puts it together. */
export function withHoles(base: TriMesh, { drop, points, faces }: HolesCut): TriMesh {
  const positions = new Float32Array(base.positions.length + points.length), count = base.indices.length, n = drop.length, indices = new Uint32Array(count + faces.length - 3 * n);
  positions.set(base.positions); positions.set(points, base.positions.length);
  indices.set(base.indices);
  for (let i = 0; i < n; i++) indices.set(faces.subarray(3 * i, 3 * i + 3), 3 * drop[i]!);
  indices.set(faces.subarray(3 * n), count);
  return { positions, indices };
}

/** Every edge has a triangle on each side. */
function isClosed(mesh: TriMesh): boolean {
  const e = edges(connect(mesh).indices);
  return !e.open.length && !e.nonManifold.length && !e.flipped.length;
}

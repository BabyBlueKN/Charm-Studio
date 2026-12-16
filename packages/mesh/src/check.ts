/** What is wrong with a model, before anything is cut. Reports only: never changes the mesh. */
import { findBodies, pick, roundingOf } from './bodies';
import { crossings } from './crossings';
import { withSolids, type Engine } from './engine';
import { connect, edges, triangleArea, volumes } from './topology';
import type { MeshHealth, MeshIssue, MeshIssueKind, TriMesh, Vec3 } from './types';

const SHOWN = 200;
/** Enough to say "this passes through itself"; the count is a lower bound beyond it. */
const MOST_CROSSINGS = 10000;

export function checkMesh(engine: Engine, input: TriMesh): MeshHealth {
  const issues: MeshIssue[] = [];
  const add = (kind: MeshIssueKind, count: number, at: Vec3[] = []): void => {
    if (count) issues.push({ kind, count, at: at.slice(0, SHOWN) });
  };
  const done = (ready: boolean, shells: number, volumeMm3: number, triangles = input.indices.length / 3): MeshHealth => ({ ready, triangles, shells, volumeMm3, issues });

  const n = input.positions.length / 3;
  let bad = input.indices.length % 3 || input.positions.length % 3 ? 1 : 0;
  for (const v of input.positions) if (!Number.isFinite(v)) bad++;
  for (const i of input.indices) if (i >= n) bad++;
  if (bad || !input.indices.length) {
    add('bad-numbers', bad || 1);
    return done(false, 0, 0);
  }

  const m = connect(input), { positions: p, indices: x } = m;
  const corner = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  const start = (h: number): Vec3 => corner(x[h]!);

  const e = edges(x), seen = new Set<string>(), twice: number[] = [];
  if (e.nonManifold.length) {
    // A doubled triangle always makes edges with more than two users, so the slow search runs only then.
    for (let t = 0; t < x.length / 3; t++) {
      const key = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!].sort((a, b) => a - b).join();
      if (seen.has(key)) twice.push(3 * t);
      seen.add(key);
    }
  }
  add('open', e.open.length, e.open.slice(0, SHOWN).map(start));
  add('duplicates', twice.length, twice.slice(0, SHOWN).map(start));
  add('non-manifold', e.nonManifold.length, e.nonManifold.slice(0, SHOWN).map(start));
  add('flipped', e.flipped.length, e.flipped.slice(0, SHOWN).map(start));

  const total = volumes(m)[0]!, rounding = roundingOf(p);
  const cross = crossings(p, x, undefined, MOST_CROSSINGS).filter((c) => c.depthMm > 4 * rounding);
  if (!e.open.length && !e.nonManifold.length && !e.flipped.length) {
    const b = findBodies(m, e);
    const shellStart = (s: number): Vec3 => start(3 * e.shell.indexOf(s));
    add('flat', b.flat.length, b.flat.slice(0, SHOWN).map(shellStart));
    add('inside-out', b.insideOut.length, b.insideOut.slice(0, SHOWN).map(shellStart));
    if (e.shells > 1 && !b.flat.length && !b.insideOut.length) {
      // Shared space is what the signed volumes count twice. Faces that only touch, also flush ones, share none.
      const real = withSolids((own) => {
        const solid = (shells: number[], flip = false) => {
          const s = pick(m, e.shell, shells, flip);
          return own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(s.positions), triVerts: s.indices })));
        };
        const parts = b.bodies.map(([outer, ...hollow]) => (hollow.length ? own(engine.Manifold.difference([solid([outer!]), ...hollow.map((s) => solid([s], true))])) : solid([outer!])));
        return own(engine.Manifold.union(parts)).volume();
      });
      const area = new Float64Array(e.shells);
      for (let t = 0; t < e.shell.length; t++) area[e.shell[t]!]! += triangleArea(p, x, t);
      const contact = area.reduce((s, a) => s + a, 0) - Math.max(...area); // at most this much surface can touch
      if (!(Math.abs(total - real) <= rounding * contact + 1e-9 * Math.abs(total))) {
        const between = cross.filter((c) => e.shell[c.a] !== e.shell[c.b]);
        add('overlapping-shells', Math.max(1, between.length), between.slice(0, SHOWN).map((c) => start(3 * c.a)));
      }
    }
  }
  const within = cross.filter((c) => e.shell[c.a] === e.shell[c.b]);
  add('self-intersecting', within.length, within.slice(0, SHOWN).map((c) => start(3 * c.a)));
  return done(issues.every((i) => i.kind === 'self-intersecting'), e.shells, total, x.length / 3);
}

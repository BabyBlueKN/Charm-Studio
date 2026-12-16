/** What is wrong with a model, before anything is cut. Reports only: never changes the mesh. */
import { crossings } from './crossings';
import { connect, edges, volumes } from './topology';
import { TriTree } from './tree';
import type { MeshHealth, MeshIssue, MeshIssueKind, TriMesh, Vec3 } from './types';

const SHOWN = 200;
// Slanted on purpose, so a ray rarely runs along an edge or a flat face.
const RAYS: Vec3[] = [[0.5773, 0.5211, 0.6286], [-0.4127, 0.7713, 0.4843], [0.2719, -0.6317, 0.7259]];

export function checkMesh(input: TriMesh): MeshHealth {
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

  const seen = new Set<string>(), twice: number[] = [];
  const e = edges(x);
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

  const vol = volumes(m, e.shell, e.shells);
  const total = vol.reduce((a, b) => a + b, 0);
  const tree = new TriTree(p, x);
  const cross = crossings(p, x, undefined, 10000, tree);
  const centre = (t: number): Vec3 => corner(x[3 * t]!);
  const between = cross.filter((c) => e.shell[c.a] !== e.shell[c.b]);
  const within = cross.filter((c) => e.shell[c.a] === e.shell[c.b]);

  let shared = between.length;
  const sharedAt = between.slice(0, SHOWN).map((c) => centre(c.a));
  const closed = !e.open.length && !e.nonManifold.length && !e.flipped.length;
  if (closed) {
    // A shell that crosses nothing is either free, a hollow space, or wrongly nested. Count how often its neighbours enclose it.
    const touched = new Set(between.flatMap((c) => [e.shell[c.a]!, e.shell[c.b]!]));
    const first = new Int32Array(e.shells).fill(-1);
    for (let t = e.shell.length - 1; t >= 0; t--) first[e.shell[t]!] = t;
    let inverted = 0;
    const invertedAt: Vec3[] = [];
    for (let s = 0; s < e.shells; s++) {
      if (touched.has(s) && vol[s]! > 0) continue;
      const at = centre(first[s]!);
      const votes = RAYS.map((d) => {
        let w = 0;
        tree.ray(at, d, (t, _d, side) => {
          if (e.shell[t] !== s) w += side;
        });
        return w;
      }).sort((a, b) => a - b);
      const around = votes[1]!;
      if (vol[s]! < 0 && around < 1) {
        inverted++;
        invertedAt.push(at);
      } else if (vol[s]! > 0 && around > 0) {
        shared++;
        sharedAt.push(at);
      }
    }
    add('inside-out', inverted, invertedAt);
  }
  add('overlapping-shells', shared, sharedAt);
  add('self-intersecting', within.length, within.slice(0, SHOWN).map((c) => centre(c.a)));
  return done(issues.every((i) => i.kind === 'self-intersecting'), e.shells, total, x.length / 3);
}

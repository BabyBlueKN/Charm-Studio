/** What is wrong with a model, before anything is cut. Reports only: never changes the mesh. */
import type { Manifold } from 'manifold-3d';
import { findBodies, pick, roundingOf, type Bodies } from './bodies';
import { crossings } from './crossings';
import { withSolids, type Engine } from './engine';
import { connect, distance, edges, volumes, type Edges } from './topology';
import { TriTree } from './tree';
import type { MeshHealth, MeshIssue, MeshIssueKind, TriMesh, Vec3 } from './types';

const SHOWN = 200;
/** Enough to say "this passes through itself"; the count is a lower bound beyond it. */
const MOST_CROSSINGS = 10000;

/** `only`: look for surfaces that cross only where one of the two is such a triangle; everything else is still checked whole. */
export function checkMesh(engine: Engine, input: TriMesh, only?: (source: number) => boolean): MeshHealth {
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
  const cross = crossings(p, x, only && ((t) => only(m.source[t]!)), MOST_CROSSINGS).filter((c) => c.depthMm > 4 * rounding);
  if (!e.open.length && !e.nonManifold.length && !e.flipped.length) {
    const b = findBodies(m, e);
    const shellStart = (s: number): Vec3 => start(3 * e.shell.indexOf(s));
    add('flat', b.flat.length, b.flat.slice(0, SHOWN).map(shellStart));
    add('inside-out', b.insideOut.length, b.insideOut.slice(0, SHOWN).map(shellStart));
    if (e.shells > 1 && !b.flat.length && !b.insideOut.length) {
      const s = sharedSpace(engine, m, e, b, rounding);
      const between = cross.filter((c) => e.shell[c.a] !== e.shell[c.b]);
      add('overlapping-shells', s.length, between.length ? between.slice(0, SHOWN).map((c) => start(3 * c.a)) : s);
    }
  }
  const within = cross.filter((c) => e.shell[c.a] === e.shell[c.b]);
  add('self-intersecting', within.length, within.slice(0, SHOWN).map((c) => start(3 * c.a)));
  return done(issues.every((i) => i.kind === 'self-intersecting'), e.shells, total, x.length / 3);
}

/** Whether a model that was changed is still ready, and runs through itself no more than before. All of it is looked at, whatever was changed. */
export function soundAs(engine: Engine, made: TriMesh, before: TriMesh): boolean {
  const crossed = (h: MeshHealth): number => h.issues.find((i) => i.kind === 'self-intersecting')?.count ?? 0, after = checkMesh(engine, made);
  return after.ready && (!crossed(after) || crossed(after) <= crossed(checkMesh(engine, before)));
}

/**
 * One point for every place where bodies share space, or a hollow breaks out of its body or into another hollow.
 * Faces that only touch can overlap by a film as thin as number rounding; anything thicker counts, however small.
 */
function sharedSpace(engine: Engine, m: TriMesh, e: Edges, { bodies }: Bodies, rounding: number): Vec3[] {
  let tree: TriTree | undefined;
  const reach = 4 * rounding;
  const touches = (q: ArrayLike<number>, shells: readonly number[]): boolean => {
    let yes = false;
    (tree ??= new TriTree(m.positions, m.indices)).query(q[0]! - reach, q[1]! - reach, q[2]! - reach, q[0]! + reach, q[1]! + reach, q[2]! + reach, (t) => {
      yes ||= shells.includes(e.shell[t]!) && distance(q, 0, m.positions, m.indices, t) <= reach;
    });
    return yes;
  };
  /** In a film every point lies on both surfaces; one that does not shows real depth, however wide the film around it. */
  const deep = (piece: Manifold, a: readonly number[], b: readonly number[]): boolean => {
    const { vertProperties: p, triVerts: x } = piece.getMesh64();
    const far = (q: ArrayLike<number>): boolean => !touches(q, a) || !touches(q, b);
    for (let v = 0; v < p.length; v += 3) if (far(p.subarray(v, v + 3))) return true;
    for (let i = 0; i < x.length; i += 3) if (far([0, 1, 2].map((k) => (p[3 * x[i]! + k]! + p[3 * x[i + 1]! + k]! + p[3 * x[i + 2]! + k]!) / 3))) return true;
    return false;
  };
  return withSolids((own) => {
    const at: Vec3[] = [];
    const thick = (s: Manifold, a: readonly number[], b: readonly number[]): void => {
      if (own(s).isEmpty()) return;
      for (const piece of s.decompose()) {
        own(piece);
        if (2 * piece.volume() <= rounding * piece.surfaceArea() && !deep(piece, a, b)) continue;
        const { min, max } = piece.boundingBox();
        at.push([0, 1, 2].map((k) => (min[k]! + max[k]!) / 2) as Vec3);
      }
    };
    const pairs = (list: readonly Manifold[], shells: readonly (readonly number[])[]): void => {
      const boxes = list.map((s) => s.boundingBox());
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          if ([0, 1, 2].some((k) => boxes[i]!.min[k]! > boxes[j]!.max[k]! || boxes[j]!.min[k]! > boxes[i]!.max[k]!)) continue;
          thick(list[i]!.intersect(list[j]!), shells[i]!, shells[j]!);
        }
      }
    };
    const solid = (shell: number, flip = false): Manifold => {
      const s = pick(m, e.shell, [shell], flip);
      return own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(s.positions), triVerts: s.indices })));
    };
    pairs(
      bodies.map(([outer, ...inner]) => {
        const skin = solid(outer!);
        if (!inner.length) return skin;
        const hollows = inner.map((s) => solid(s, true));
        hollows.forEach((h, i) => thick(h.subtract(skin), [inner[i]!], [outer!]));
        pairs(hollows, inner.map((s) => [s]));
        return own(engine.Manifold.difference([skin, ...hollows]));
      }),
      bodies,
    );
    return at;
  });
}

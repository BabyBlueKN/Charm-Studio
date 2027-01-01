/** What is wrong with a model, before anything is cut. Reports only: never changes the mesh. */
import type { Manifold } from 'manifold-3d';
import { eachShell, findBodies, roundingOf, type Bodies } from './bodies';
import { crossings, type Crossing } from './crossings';
import { withSolids, type Engine } from './engine';
import { connect, distance, edges, volumes, type Edges } from './topology';
import { TriTree } from './tree';
import type { MeshHealth, MeshIssue, MeshIssueKind, TriMesh, Vec3 } from './types';

const SHOWN = 200;
/** Enough to say "this passes through itself"; the count is a lower bound beyond it. */
const MOST_CROSSINGS = 10000;

/** What is known of a mesh whose points are joined already (`connect`): a tree of it. `cross` is told back: every pair that passes through each other, by more than the rounding of numbers; missing when there were too many to look for them all. */
export interface Joined { mesh: TriMesh & { source: Int32Array }; tree: TriTree; cross?: Crossing[] }
/** `only`: look for surfaces that cross only where one of the two is such a triangle; everything else is still checked whole. `joined`: of this very mesh. */
export function checkMesh(engine: Engine, input: TriMesh, only?: (source: number) => boolean, joined?: Joined): MeshHealth {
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

  const m = joined?.mesh ?? connect(input), { positions: p, indices: x } = m;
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
  const met = crossings(p, x, only && ((t) => only(m.source[t]!)), MOST_CROSSINGS, joined?.tree, true), cross = met.filter((c) => c.depthMm > 4 * rounding);
  if (joined && !only && met.length < MOST_CROSSINGS) joined.cross = cross;
  if (!e.open.length && !e.nonManifold.length && !e.flipped.length) {
    const b = findBodies(m, e, joined?.tree);
    const shellStart = (s: number): Vec3 => start(3 * e.shell.indexOf(s));
    add('flat', b.flat.length, b.flat.slice(0, SHOWN).map(shellStart));
    add('inside-out', b.insideOut.length, b.insideOut.slice(0, SHOWN).map(shellStart));
    if (e.shells > 1 && !b.flat.length && !b.insideOut.length) {
      const s = sharedSpace(engine, m, e, b, rounding, joined?.tree);
      const between = cross.filter((c) => e.shell[c.a] !== e.shell[c.b]);
      add('overlapping-shells', s.length, between.length ? between.slice(0, SHOWN).map((c) => start(3 * c.a)) : s);
    }
  }
  const within = cross.filter((c) => e.shell[c.a] === e.shell[c.b]);
  add('self-intersecting', within.length, within.slice(0, SHOWN).map((c) => start(3 * c.a)));
  return done(issues.every((i) => i.kind === 'self-intersecting'), e.shells, total, x.length / 3);
}

/**
 * The edges that are open, that more than two triangles meet at, or that turn over, as thin rods in one mesh. Count connected places before sampling.
 * Of more than `most`, evenly many of them.
 */
export function faultyEdges(input: TriMesh, radiusMm: number, most: number): (TriMesh & { places: number; sampled: boolean })[] {
  const { positions: p, indices: x } = connect(input), e = edges(x), all = [...e.open, ...e.nonManifold, ...e.flipped].map((h): [number, number] => [x[h]!, x[h % 3 === 2 ? h - 2 : h + 1]!]);
  const up = new Map<number, number>(), root = (v: number): number => { let r = v; while ((up.get(r) ?? r) !== r) r = up.get(r)!; up.set(v, r); return r; };
  let joins = 0;
  for (const [a, b] of all) {
    const left = root(a), right = root(b);
    if (left !== right) { up.set(left, right); joins++; }
  }
  // Each vertex starts as one place. Each successful join removes one.
  const places = up.size - joins;
  const shown = all.length <= most ? all : Array.from({ length: most }, (_, i) => all[Math.floor((i * all.length) / most)]!);
  if (!shown.length) return [];
  const positions: number[] = [], indices: number[] = [];
  for (const [a, b] of shown) {
    const from = [0, 1, 2].map((k) => p[3 * a + k]!), to = [0, 1, 2].map((k) => p[3 * b + k]!), d = to.map((v, k) => v - from[k]!), l = Math.hypot(...d) || 1, w = d.map((v) => v / l);
    const side = Math.abs(w[0]!) < 0.8 ? [1, 0, 0] : [0, 1, 0], c = [w[1]! * side[2]! - w[2]! * side[1]!, w[2]! * side[0]! - w[0]! * side[2]!, w[0]! * side[1]! - w[1]! * side[0]!], cl = Math.hypot(...c), u = c.map((v) => v / cl), q = [w[1]! * u[2]! - w[2]! * u[1]!, w[2]! * u[0]! - w[0]! * u[2]!, w[0]! * u[1]! - w[1]! * u[0]!], at = positions.length / 3;
    // A little longer than the edge, so that they join at the corners.
    for (const [end, past] of [[from, -radiusMm], [to, radiusMm]] as const) for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) positions.push(end[k]! + past * w[k]! + radiusMm * (Math.cos((i * Math.PI) / 2) * u[k]! + Math.sin((i * Math.PI) / 2) * q[k]!));
    for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; indices.push(at + i, at + n, at + 4 + n, at + i, at + 4 + n, at + 4 + i); }
    indices.push(at, at + 2, at + 1, at, at + 3, at + 2, at + 4, at + 5, at + 6, at + 4, at + 6, at + 7);
  }
  return [{ places, sampled: shown.length < all.length, positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }];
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
function sharedSpace(engine: Engine, m: TriMesh, e: Edges, { bodies }: Bodies, rounding: number, known?: TriTree): Vec3[] {
  let tree = known;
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
    /** Null for one that nothing comes near. */
    const pairs = (list: readonly (Manifold | null)[], shells: readonly (readonly number[])[]): void => {
      const boxes = list.map((s) => s?.boundingBox());
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const [a, b, one, two] = [list[i], list[j], boxes[i], boxes[j]];
          if (!a || !b || !one || !two || [0, 1, 2].some((k) => one.min[k]! > two.max[k]! || two.min[k]! > one.max[k]!)) continue;
          thick(a.intersect(b), shells[i]!, shells[j]!);
        }
      }
    };
    const part = eachShell(m, e), alone = aloneIn(m, e, bodies.map(([outer]) => outer!));
    const solid = (shell: number, flip = false): Manifold => {
      const s = part(shell, flip);
      return own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(s.positions), triVerts: s.indices })));
    };
    pairs(
      bodies.map(([outer, ...inner], i) => {
        if (!inner.length && alone[i]) return null;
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

/** For each of these shells whether the box round it meets none of the others'. */
function aloneIn({ positions: p, indices: x }: TriMesh, { shell, shells }: Edges, some: readonly number[]): boolean[] {
  const box = new Float32Array(6 * shells);
  for (let s = 0; s < shells; s++) for (let k = 0; k < 3; k++) { box[6 * s + k] = Infinity; box[6 * s + 3 + k] = -Infinity; }
  for (let i = 0; i < x.length; i++) {
    const s = 6 * shell[(i / 3) | 0]!, v = 3 * x[i]!;
    for (let k = 0; k < 3; k++) { const c = p[v + k]!; if (c < box[s + k]!) box[s + k] = c; if (c > box[s + 3 + k]!) box[s + 3 + k] = c; }
  }
  const meets = (a: number, b: number): boolean => [0, 1, 2].every((k) => box[6 * a + k]! <= box[6 * b + 3 + k]! && box[6 * b + k]! <= box[6 * a + 3 + k]!);
  return some.map((a) => !some.some((b) => b !== a && meets(a, b)));
}

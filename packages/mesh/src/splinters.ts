/**
 * Splinters taken out of a surface that was divided along lines (CX-61). A line that is laid through a triangle close to one of its points
 * leaves pieces a hundredth of a millimetre wide. They are not seen, but a cut near them can fail its checks, and a height read off one of
 * them is chance. Only points that were not there before go: a short side becomes one point, and a flat triangle is given to the one
 * beside its long side. Colours stay with their triangles; the surface and the lines move by no more than `mm`.
 */
import type { Local } from './cut';
import type { Vec3 } from './types';

/** Rounds at most: each takes out all that do not touch each other. */
const MOST_ROUNDS = 12;
/** So little may a triangle turn when a side of it goes: the cosine of the angle. */
const LEAST_TURN = 0.94;

/** `before`: the surface before it was divided, whose points stay. `stays`: other points that do, too. */
export function withoutSplinters(mesh: Local, before: Float32Array, mm: number, stays: (x: number, y: number, z: number) => boolean = () => false): Local {
  const { positions: p } = mesh, x = Uint32Array.from(mesh.indices), source = Int32Array.from(mesh.source), points = p.length / 3, T = source.length;
  const old = new Set<string>(), key = (q: Float32Array, v: number): string => `${q[3 * v]},${q[3 * v + 1]},${q[3 * v + 2]}`;
  for (let v = 0; v < before.length / 3; v++) old.add(key(before, v));
  const fresh = Uint8Array.from({ length: points }, (_, v) => (old.has(key(p, v)) || stays(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!) ? 0 : 1)), gone = new Uint8Array(T);
  const at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], far = (a: number, b: number): number => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
  const normal = (a: number, b: number, c: number): Vec3 => { const [q, r, s] = [at(a), at(b), at(c)], u = [r[0] - q[0], r[1] - q[1], r[2] - q[2]] as const, v = [s[0] - q[0], s[1] - q[1], s[2] - q[2]] as const; return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };
  const turned = (a: Vec3, b: Vec3): boolean => { const l = Math.hypot(...a) * Math.hypot(...b); return !(l > 0) || a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < LEAST_TURN * l; };
  /** Triangles at each point that is not from before, and at their neighbours. */
  const near = new Map<number, Set<number>>();
  for (let i = 0; i < x.length; i++) if (fresh[x[i]!]) for (let k = 0; k < 3; k++) near.set(x[i - (i % 3) + k]!, new Set());
  for (let i = 0; i < x.length; i++) near.get(x[i]!)?.add(Math.floor(i / 3));
  const cornersOf = (t: number): [number, number, number] => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], around = (v: number): Set<number> => { const out = new Set<number>(); for (const t of near.get(v)!) for (const w of cornersOf(t)) if (w !== v) out.add(w); return out; };
  const high = (t: number): number => { const [a, b, c] = cornersOf(t); return Math.hypot(...normal(a, b, c)) / (Math.max(far(a, b), far(b, c), far(c, a)) || 1); };

  /** The point `v` goes to `to`, beside it. */
  const merge = (v: number, to: number): boolean => {
    const mine = near.get(v)!, theirs = near.get(to);
    if (!theirs) return false;
    const both = [...mine].filter((t) => theirs.has(t)), ring = around(to);
    // Only two points may be beside both, those of the two triangles that go: else the surface would touch itself.
    if (both.length !== 2 || [...around(v)].filter((w) => ring.has(w)).length !== 2) return false;
    for (const t of mine) {
      if (theirs.has(t)) continue;
      const c = cornersOf(t), was = normal(...c), now = normal(...(c.map((w) => (w === v ? to : w)) as [number, number, number]));
      if (high(t) >= mm / 4 ? turned(was, now) : !(Math.hypot(...now) > 0)) return false;
    }
    for (const t of both) { gone[t] = 1; for (const w of cornersOf(t)) near.get(w)?.delete(t); }
    for (const t of near.get(v)!) { for (let k = 0; k < 3; k++) if (x[3 * t + k] === v) x[3 * t + k] = to; theirs.add(t); }
    near.delete(v);
    return true;
  };
  /** The long side of a flat triangle is laid the other way, through it, and both take the look of the one beside it. */
  const flip = (t: number): boolean => {
    const c = cornersOf(t), k = [0, 1, 2].reduce((m, i) => (far(c[i]!, c[(i + 1) % 3]!) > far(c[m]!, c[(m + 1) % 3]!) ? i : m), 0), a = c[k]!, b = c[(k + 1) % 3]!, tip = c[(k + 2) % 3]!;
    const beside = near.get(a), o = beside && [...beside].find((q) => q !== t && near.get(b)?.has(q));
    if (o === undefined || !near.has(tip)) return false;
    const other = cornersOf(o).find((w) => w !== a && w !== b)!;
    if (other === tip || !near.has(other) || around(tip).has(other)) return false;
    const was = normal(...cornersOf(o)), one = normal(a, other, tip), two = normal(other, b, tip);
    if (turned(was, one) || turned(was, two)) return false;
    const least = high(t);
    x.set([a, other, tip], 3 * t);
    x.set([other, b, tip], 3 * o);
    if (Math.min(high(t), high(o)) <= least) { x.set(c, 3 * t); x.set(orderOf(a, b, other), 3 * o); return false; }
    source[t] = source[o]!;
    near.get(b)!.delete(t);
    near.get(a)!.delete(o);
    near.get(tip)!.add(o);
    near.get(other)!.add(t);
    return true;
  };
  const orderOf = (a: number, b: number, other: number): [number, number, number] => [b, a, other];

  for (let round = 0; round < MOST_ROUNDS; round++) {
    const short: { v: number; w: number; mm: number }[] = [], seen = new Set<number>();
    for (const [v, list] of near) if (fresh[v]) for (const t of list) for (const w of cornersOf(t)) {
      if (w === v) continue;
      const id = Math.min(v, w) * points + Math.max(v, w);
      if (seen.has(id)) continue;
      seen.add(id);
      const l = far(v, w);
      if (l < mm) short.push({ v, w, mm: l });
    }
    let changed = 0;
    for (const { v, w } of short.sort((a, b) => a.mm - b.mm || a.v - b.v || a.w - b.w)) if (near.has(v) && near.has(w) && far(v, w) < mm && (merge(v, w) || (fresh[w] && merge(w, v)))) changed++;
    const flat = new Set<number>();
    for (const [v, list] of near) if (fresh[v]) for (const t of list) if (high(t) < mm / 2) flat.add(t);
    for (const t of [...flat].sort((a, b) => a - b)) if (!gone[t] && high(t) < mm / 2 && flip(t)) changed++;
    if (!changed) break;
  }
  const id = new Map<number, number>(), positions: number[] = [], indices: number[] = [], sources: number[] = [];
  for (let t = 0; t < T; t++) if (!gone[t]) {
    for (const v of cornersOf(t)) { if (!id.has(v)) { id.set(v, positions.length / 3); positions.push(...at(v)); } indices.push(id.get(v)!); }
    sources.push(source[t]!);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), source: Int32Array.from(sources) };
}

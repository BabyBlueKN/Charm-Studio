/**
 * Geometric constraint solver for sketches. Unknowns are the point coordinates and circle radii;
 * every constraint contributes one or two residual equations in millimetres. The solver takes
 * damped minimum-norm Gauss–Newton steps (Levenberg–Marquardt on J·Jᵀ), so geometry that the
 * constraints leave free moves as little as possible. Jacobians are analytic-by-finite-difference
 * over the few unknowns each equation touches.
 */
import { roundedCorners, sharpEnds } from './corners';
import { SKETCH_LIMITS, type SketchData, type SketchEntity, type SketchId } from './types';

export type SolveStatus = 'ok' | 'conflict' | 'invalid';

export interface SolveResult {
  status: SolveStatus;
  sketch: SketchData;
  /** Largest remaining residual (mm). */
  maxResidual: number;
  /** Unconstrained degrees of freedom (0 = fully constrained). */
  dof: number;
  /** Constraints that could not be satisfied (status 'conflict'). */
  failing: SketchId[];
  /** Constraints that repeat others (consistent, but not needed). */
  redundant: SketchId[];
  iterations: number;
  message: string | null;
}

export interface SolveOptions {
  /** Points being dragged: they move only as much as the constraints force them to. */
  drag?: { point: SketchId; x: number; y: number };
  maxIterations?: number;
  tolerance?: number;
  /** Live drag previews: skip the degrees-of-freedom and redundancy analysis (dof is -1, redundant empty). */
  skipAnalysis?: boolean;
}

interface Eq {
  cid: SketchId | null;
  vars: number[];
  f: (x: Float64Array) => number;
}

const TOL = 1e-9;
const rad = (d: number) => (d * Math.PI) / 180;

/** Validate references and values; returns a readable error or null. */
export function checkSketch(s: SketchData): string | null {
  if (s.points.length > SKETCH_LIMITS.points || s.entities.length > SKETCH_LIMITS.entities || s.constraints.length > SKETCH_LIMITS.constraints) {
    return `A sketch can have at most ${SKETCH_LIMITS.points} points, ${SKETCH_LIMITS.entities} lines and curves, and ${SKETCH_LIMITS.constraints} constraints. Split it into several sketches.`;
  }
  const pts = new Set<string>();
  for (const p of s.points) {
    if (pts.has(p.id)) return `Point ${p.id} appears twice.`;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return `Point ${p.id} has an invalid position.`;
    pts.add(p.id);
  }
  const ents = new Map<string, SketchEntity>();
  for (const e of s.entities) {
    if (ents.has(e.id) || pts.has(e.id)) return `Sketch item ${e.id} appears twice.`;
    const refs = e.kind === 'line' ? [e.a, e.b] : e.kind === 'arc' ? [e.c, e.a, e.b] : [e.c];
    if (refs.some((r) => !pts.has(r))) return `Sketch item ${e.id} refers to a missing point.`;
    if (e.kind === 'line' && e.a === e.b) return `Line ${e.id} starts and ends at the same point.`;
    if (e.kind === 'arc' && (e.a === e.c || e.b === e.c)) return `Arc ${e.id} has its centre on its end.`;
    if (e.kind === 'circle' && !(Number.isFinite(e.r) && e.r > 0)) return `Circle ${e.id} needs a positive radius.`;
    ents.set(e.id, e);
  }
  const isLine = (id: string) => ents.get(id)?.kind === 'line';
  const isRound = (id: string) => ents.get(id)?.kind === 'arc' || ents.get(id)?.kind === 'circle';
  const cids = new Set<string>();
  for (const c of s.constraints) {
    if (cids.has(c.id)) return `Constraint ${c.id} appears twice.`;
    cids.add(c.id);
    const bad = (why: string) => `${c.kind} constraint ${c.id}: ${why}`;
    switch (c.kind) {
      case 'coincident':
      case 'distance':
      case 'distanceX':
      case 'distanceY':
        if (!pts.has(c.a) || !pts.has(c.b) || c.a === c.b) return bad('needs two different points.');
        break;
      case 'horizontal':
      case 'vertical':
        if (!isLine(c.line)) return bad('needs a line.');
        break;
      case 'radius':
        if (!isRound(c.entity)) return bad('needs an arc or circle.');
        break;
      case 'equal': {
        const ok = (isLine(c.e1) && isLine(c.e2)) || (isRound(c.e1) && isRound(c.e2));
        if (!ok || c.e1 === c.e2) return bad('needs two lines, or two arcs or circles.');
        break;
      }
      case 'parallel':
      case 'perpendicular':
      case 'angle':
        if (!isLine(c.l1) || !isLine(c.l2) || c.l1 === c.l2) return bad('needs two different lines.');
        break;
      case 'fixed':
        if (!pts.has(c.point) || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return bad('needs a point and a position.');
        break;
      case 'pointOnLine':
        if (!pts.has(c.point) || !isLine(c.line)) return bad('needs a point and a line.');
        break;
      case 'pointOnCircle':
        if (!pts.has(c.point) || !isRound(c.entity)) return bad('needs a point and an arc or circle.');
        break;
      case 'tangent':
        if (!isLine(c.line) || !isRound(c.entity)) return bad('needs a line and an arc or circle.');
        break;
      default:
        return `Unknown constraint ${(c as { kind: string }).kind}.`;
    }
    if ('value' in c) {
      if (!Number.isFinite(c.value)) return bad('needs a number.');
      if ((c.kind === 'distance' || c.kind === 'radius') && !(c.value > 0)) return bad('must be greater than 0.');
    }
  }
  return null;
}

/** Build the unknown vector and the equations. */
function setup(s: SketchData): { x: Float64Array; eqs: Eq[]; pIndex: Map<string, number>; rIndex: Map<string, number> } {
  const pIndex = new Map<string, number>();
  const rIndex = new Map<string, number>();
  const vals: number[] = [];
  for (const p of s.points) {
    pIndex.set(p.id, vals.length);
    vals.push(p.x, p.y);
  }
  for (const e of s.entities) {
    if (e.kind === 'circle') {
      rIndex.set(e.id, vals.length);
      vals.push(e.r);
    }
  }
  const x = Float64Array.from(vals);
  const ents = new Map(s.entities.map((e) => [e.id, e]));
  const P = (id: string) => pIndex.get(id)!;
  const eqs: Eq[] = [];
  const len = (x: Float64Array, a: number, b: number) => Math.hypot(x[b]! - x[a]!, x[b + 1]! - x[a + 1]!);
  /** Radius of an arc or circle and the unknowns it depends on. */
  const radius = (id: string): { vars: number[]; r: (x: Float64Array) => number } => {
    const e = ents.get(id)!;
    if (e.kind === 'circle') {
      const i = rIndex.get(e.id)!;
      return { vars: [i], r: (x) => x[i]! };
    }
    const arc = e as Extract<SketchEntity, { kind: 'arc' }>;
    const c = P(arc.c), a = P(arc.a);
    return { vars: [c, c + 1, a, a + 1], r: (x) => len(x, c, a) };
  };
  const centre = (id: string) => P((ents.get(id) as { c: string }).c);
  const lineVars = (id: string) => {
    const l = ents.get(id) as Extract<SketchEntity, { kind: 'line' }>;
    const a = P(l.a), b = P(l.b);
    return { a, b, vars: [a, a + 1, b, b + 1] };
  };
  // A line with a rounded corner is as long as if the corner were sharp.
  const rounded = roundedCorners(s);
  const wholeLine = (id: string) => {
    const e = sharpEnds(ents.get(id) as Extract<SketchEntity, { kind: 'line' }>, rounded), a = P(e.a), b = P(e.b);
    return { a, b, vars: [a, a + 1, b, b + 1] };
  };
  // Arcs keep both ends on the circle through their start.
  for (const e of s.entities) {
    if (e.kind !== 'arc') continue;
    const c = P(e.c), a = P(e.a), b = P(e.b);
    eqs.push({ cid: null, vars: [c, c + 1, a, a + 1, b, b + 1], f: (x) => len(x, c, b) - len(x, c, a) });
  }
  for (const k of s.constraints) {
    switch (k.kind) {
      case 'coincident': {
        const a = P(k.a), b = P(k.b);
        eqs.push({ cid: k.id, vars: [a, b], f: (x) => x[b]! - x[a]! });
        eqs.push({ cid: k.id, vars: [a + 1, b + 1], f: (x) => x[b + 1]! - x[a + 1]! });
        break;
      }
      case 'horizontal':
      case 'vertical': {
        const { a, b } = lineVars(k.line);
        const o = k.kind === 'horizontal' ? 1 : 0;
        eqs.push({ cid: k.id, vars: [a + o, b + o], f: (x) => x[b + o]! - x[a + o]! });
        break;
      }
      case 'distance': {
        const a = P(k.a), b = P(k.b);
        eqs.push({ cid: k.id, vars: [a, a + 1, b, b + 1], f: (x) => len(x, a, b) - k.value });
        break;
      }
      case 'distanceX':
      case 'distanceY': {
        const o = k.kind === 'distanceX' ? 0 : 1;
        const a = P(k.a) + o, b = P(k.b) + o;
        eqs.push({ cid: k.id, vars: [a, b], f: (x) => x[b]! - x[a]! - k.value });
        break;
      }
      case 'radius': {
        const r = radius(k.entity);
        eqs.push({ cid: k.id, vars: r.vars, f: (x) => r.r(x) - k.value });
        break;
      }
      case 'equal': {
        if (ents.get(k.e1)!.kind === 'line') {
          const l1 = wholeLine(k.e1), l2 = wholeLine(k.e2);
          eqs.push({ cid: k.id, vars: [...l1.vars, ...l2.vars], f: (x) => len(x, l1.a, l1.b) - len(x, l2.a, l2.b) });
        } else {
          const r1 = radius(k.e1), r2 = radius(k.e2);
          eqs.push({ cid: k.id, vars: [...r1.vars, ...r2.vars], f: (x) => r1.r(x) - r2.r(x) });
        }
        break;
      }
      case 'parallel':
      case 'perpendicular':
      case 'angle': {
        const l1 = lineVars(k.l1), l2 = lineVars(k.l2);
        const target = k.kind === 'angle' ? k.value : k.kind === 'perpendicular' ? 90 : 0;
        const cv = Math.cos(rad(target)), sv = Math.sin(rad(target));
        eqs.push({
          cid: k.id,
          vars: [...l1.vars, ...l2.vars],
          f: (x) => {
            const d1x = x[l1.b]! - x[l1.a]!, d1y = x[l1.b + 1]! - x[l1.a + 1]!;
            const d2x = x[l2.b]! - x[l2.a]!, d2y = x[l2.b + 1]! - x[l2.a + 1]!;
            const n1 = Math.hypot(d1x, d1y), n2 = Math.hypot(d2x, d2y);
            if (n1 < 1e-12 || n2 < 1e-12) return 0;
            const cr = (d1x * d2y - d1y * d2x) / (n1 * n2), dt = (d1x * d2x + d1y * d2y) / (n1 * n2);
            // sin(current − target), scaled to millimetres by the mean length.
            return (cv * cr - sv * dt) * ((n1 + n2) / 2);
          },
        });
        break;
      }
      case 'fixed': {
        const p = P(k.point);
        eqs.push({ cid: k.id, vars: [p], f: (x) => x[p]! - k.x });
        eqs.push({ cid: k.id, vars: [p + 1], f: (x) => x[p + 1]! - k.y });
        break;
      }
      case 'pointOnLine': {
        const p = P(k.point), l = lineVars(k.line);
        eqs.push({
          cid: k.id,
          vars: [p, p + 1, ...l.vars],
          f: (x) => {
            const dx = x[l.b]! - x[l.a]!, dy = x[l.b + 1]! - x[l.a + 1]!;
            const n = Math.hypot(dx, dy);
            return n < 1e-12 ? 0 : (dx * (x[p + 1]! - x[l.a + 1]!) - dy * (x[p]! - x[l.a]!)) / n;
          },
        });
        break;
      }
      case 'pointOnCircle': {
        const p = P(k.point), c = centre(k.entity), r = radius(k.entity);
        eqs.push({ cid: k.id, vars: [p, p + 1, c, c + 1, ...r.vars], f: (x) => len(x, c, p) - r.r(x) });
        break;
      }
      case 'tangent': {
        const l = lineVars(k.line), c = centre(k.entity), r = radius(k.entity);
        const e = ents.get(k.entity)!, own = ents.get(k.line) as Extract<SketchEntity, { kind: 'line' }>;
        const joint = e.kind === 'arc' ? [e.a, e.b].find((p) => p === own.a || p === own.b) : undefined;
        if (joint) {
          // They meet there, so it is smooth when the line is square to the radius. The distance below would
          // say the same, but it has no slope at the place it is wanted.
          const t = P(joint);
          eqs.push({
            cid: k.id,
            vars: [...l.vars, c, c + 1, t, t + 1],
            f: (x) => {
              const dx = x[l.b]! - x[l.a]!, dy = x[l.b + 1]! - x[l.a + 1]!, n = Math.hypot(dx, dy);
              return n < 1e-12 ? 0 : (dx * (x[c]! - x[t]!) + dy * (x[c + 1]! - x[t + 1]!)) / n;
            },
          });
          break;
        }
        eqs.push({
          cid: k.id,
          vars: [...l.vars, c, c + 1, ...r.vars],
          f: (x) => {
            const dx = x[l.b]! - x[l.a]!, dy = x[l.b + 1]! - x[l.a + 1]!;
            const n = Math.hypot(dx, dy);
            if (n < 1e-12) return 0;
            return Math.abs(dx * (x[c + 1]! - x[l.a + 1]!) - dy * (x[c]! - x[l.a]!)) / n - r.r(x);
          },
        });
        break;
      }
    }
  }
  for (const q of eqs) q.vars = [...new Set(q.vars)];
  return { x, eqs, pIndex, rIndex };
}

/** Sparse Jacobian rows by central differences over each equation's own unknowns. */
function jacobian(eqs: Eq[], x: Float64Array): Map<number, number>[] {
  return eqs.map((q) => {
    const row = new Map<number, number>();
    for (const v of q.vars) {
      const h = 1e-7 * Math.max(1, Math.abs(x[v]!));
      const o = x[v]!;
      x[v] = o + h;
      const fp = q.f(x);
      x[v] = o - h;
      const fm = q.f(x);
      x[v] = o;
      const d = (fp - fm) / (2 * h);
      if (d !== 0) row.set(v, d);
    }
    return row;
  });
}

/**
 * Sparsity of A = J·W·Jᵀ: rows i and j are coupled when their equations share an unknown. Rows
 * are renumbered by reverse Cuthill–McKee so A's entries sit near the diagonal, and A is kept in
 * envelope (skyline) storage, row p from column first[p] to p. Cholesky fill stays inside the
 * envelope, so a factorization costs about m·b² instead of m³/6 for a sketch of bandwidth b
 * (review 2026-12-11: the dense solve took seconds at the constraint limit, on the UI thread).
 * Built once per solve: the structure does not change between iterations.
 */
interface Envelope {
  /** New row number → equation index, and back. */
  perm: Int32Array;
  inv: Int32Array;
  first: Int32Array;
  off: Int32Array;
  size: number;
  /** For each unknown, the (new) rows that use it, ascending. */
  rowsOf: number[][];
}

function envelope(eqs: Eq[], n: number): Envelope {
  const m = eqs.length;
  const byVar: number[][] = Array.from({ length: n }, () => []);
  eqs.forEach((q, i) => {
    for (const v of q.vars) byVar[v]!.push(i);
  });
  const adj: Set<number>[] = Array.from({ length: m }, () => new Set());
  for (const rows of byVar) for (const a of rows) for (const b of rows) if (a !== b) adj[a]!.add(b);
  const deg = adj.map((s) => s.size);
  const order: number[] = [];
  const seen = new Uint8Array(m);
  for (const s of [...Array(m).keys()].sort((a, b) => deg[a]! - deg[b]! || a - b)) {
    if (seen[s]) continue;
    seen[s] = 1;
    const queue = [s];
    for (let h = 0; h < queue.length; h++) {
      const u = queue[h]!;
      order.push(u);
      for (const v of [...adj[u]!].filter((v) => !seen[v]).sort((a, b) => deg[a]! - deg[b]! || a - b)) {
        seen[v] = 1;
        queue.push(v);
      }
    }
  }
  order.reverse();
  const perm = Int32Array.from(order);
  const inv = new Int32Array(m);
  perm.forEach((o, p) => (inv[o] = p));
  const first = new Int32Array(m);
  for (let p = 0; p < m; p++) {
    let f = p;
    for (const o of adj[perm[p]!]!) f = Math.min(f, inv[o]!);
    first[p] = f;
  }
  const off = new Int32Array(m + 1);
  for (let p = 0; p < m; p++) off[p + 1] = off[p]! + (p - first[p]! + 1);
  return { perm, inv, first, off, size: off[m]!, rowsOf: byVar.map((rows) => rows.map((o) => inv[o]!).sort((a, b) => a - b)) };
}

/** A = J·W·Jᵀ in envelope storage (rows in the envelope's order). */
function normalMatrix(env: Envelope, J: Map<number, number>[], w: Float64Array): Float64Array {
  const A = new Float64Array(env.size);
  const { perm, first, off } = env;
  env.rowsOf.forEach((rows, k) => {
    const wk = w[k]!;
    for (let a = 0; a < rows.length; a++) {
      const p = rows[a]!;
      const vp = J[perm[p]!]!.get(k);
      if (vp === undefined) continue;
      for (let b = 0; b <= a; b++) {
        const q = rows[b]!;
        const vq = J[perm[q]!]!.get(k);
        if (vq !== undefined) A[off[p]! + q - first[p]!] = A[off[p]! + q - first[p]!]! + vp * vq * wk;
      }
    }
  });
  return A;
}

/** Solve A·y = b in place (A in envelope storage, overwritten by its Cholesky factor); false if not SPD. */
function envelopeCholSolve(env: Envelope, L: Float64Array, b: Float64Array): boolean {
  const { first, off } = env;
  const m = first.length;
  for (let i = 0; i < m; i++) {
    const fi = first[i]!, oi = off[i]!;
    for (let j = fi; j <= i; j++) {
      const fj = first[j]!, oj = off[j]!;
      let s = L[oi + j - fi]!;
      for (let k = Math.max(fi, fj); k < j; k++) s -= L[oi + k - fi]! * L[oj + k - fj]!;
      if (j < i) L[oi + j - fi] = s / L[oj + j - fj]!;
      else {
        if (!(s > 0)) return false;
        L[oi + i - fi] = Math.sqrt(s);
      }
    }
  }
  for (let i = 0; i < m; i++) {
    const fi = first[i]!, oi = off[i]!;
    let t = b[i]!;
    for (let k = fi; k < i; k++) t -= L[oi + k - fi]! * b[k]!;
    b[i] = t / L[oi + i - fi]!;
  }
  for (let i = m - 1; i >= 0; i--) {
    const fi = first[i]!, oi = off[i]!;
    b[i] = b[i]! / L[oi + i - fi]!;
    for (let k = fi; k < i; k++) b[k] = b[k]! - L[oi + k - fi]! * b[i]!;
  }
  return true;
}

/**
 * Numerical rank of the sparse rows (Gaussian elimination, partial pivoting), on sparse rows: the
 * same pivots and arithmetic as the dense elimination, without touching the zeros.
 */
function rankOf(rows: Map<number, number>[], n: number): { rank: number; dependent: number[] } {
  const R = rows.map((r) => new Map(r));
  const colRows: Set<number>[] = Array.from({ length: n }, () => new Set());
  R.forEach((r, i) => {
    for (const k of r.keys()) colRows[k]!.add(i);
  });
  let rank = 0;
  const pivots: boolean[] = new Array(R.length).fill(false);
  let scale = 1e-12;
  for (const r of R) for (const v of r.values()) scale = Math.max(scale, Math.abs(v));
  for (let col = 0; col < n && rank < R.length; col++) {
    const cands = [...colRows[col]!].filter((i) => !pivots[i]).sort((a, b) => a - b);
    let best = -1, bv = 1e-9 * scale;
    for (const i of cands) {
      const v = Math.abs(R[i]!.get(col) ?? 0);
      if (v > bv) {
        bv = v;
        best = i;
      }
    }
    if (best < 0) continue;
    pivots[best] = true;
    rank++;
    const pr = R[best]!;
    const pc = pr.get(col)!;
    for (const i of cands) {
      if (i === best) continue;
      const ri = R[i]!;
      const f = (ri.get(col) ?? 0) / pc;
      if (f === 0) continue;
      for (const [k, v] of pr) {
        if (k < col) continue;
        ri.set(k, (ri.get(k) ?? 0) - f * v);
        colRows[k]!.add(i);
      }
    }
  }
  return { rank, dependent: pivots.flatMap((p, i) => (p ? [] : [i])) };
}

/**
 * Solve a sketch. Returns a new sketch with moved points and radii; the input is not changed.
 * A failure leaves the geometry at its best attempt and names the constraints that are off.
 */
export function solveSketch(input: SketchData, opts: SolveOptions = {}): SolveResult {
  if (opts.drag) {
    // First try holding the dragged point exactly where the pointer is; if the constraints do
    // not allow that, let it move as little as possible.
    const d = opts.drag;
    const held: SketchData = { ...input, points: input.points.map((p) => (p.id === d.point ? { ...p, x: d.x, y: d.y } : p)), constraints: [...input.constraints, { id: '\u0000drag', kind: 'fixed', point: d.point, x: d.x, y: d.y }] };
    const r = solveSketch(held, { ...opts, drag: undefined });
    if (r.status === 'ok') {
      r.sketch.constraints = r.sketch.constraints.filter((c) => c.id !== '\u0000drag');
      return { ...r, redundant: r.redundant.filter((c) => c !== '\u0000drag') };
    }
  }
  return solveInner(input, opts);
}

function solveInner(input: SketchData, opts: SolveOptions): SolveResult {
  const err = checkSketch(input);
  if (err) return { status: 'invalid', sketch: input, maxResidual: Infinity, dof: 0, failing: [], redundant: [], iterations: 0, message: err };
  const s: SketchData = structuredClone(input);
  const { x, eqs, pIndex, rIndex } = setup(s);
  const n = x.length;
  const tol = opts.tolerance ?? TOL;
  // Column weights: dragged points move least.
  const w = new Float64Array(n).fill(1);
  if (opts.drag && pIndex.has(opts.drag.point)) {
    const i = pIndex.get(opts.drag.point)!;
    x[i] = opts.drag.x;
    x[i + 1] = opts.drag.y;
    w[i] = w[i + 1] = 1e-4;
  }
  const residuals = () => Float64Array.from(eqs, (q) => q.f(x));
  const norm = (r: Float64Array) => r.reduce((m, v) => m + v * v, 0);
  let r = residuals();
  let cost = norm(r);
  let lambda = 1e-9;
  let it = 0;
  const maxIt = opts.maxIterations ?? 100;
  const m = eqs.length;
  const env = envelope(eqs, n);
  const diagAt = (p: number) => env.off[p + 1]! - 1;
  while (m > 0 && it < maxIt && Math.max(...r.map(Math.abs)) > tol) {
    it++;
    const J = jacobian(eqs, x);
    // A = J·W·Jᵀ (m × m, sparse), in the envelope's row order.
    const A0 = normalMatrix(env, J, w);
    let improved = false;
    for (let tries = 0; tries < 12; tries++) {
      const A = A0.slice();
      let diag = 0;
      for (let p = 0; p < m; p++) diag = Math.max(diag, A[diagAt(p)]!);
      for (let p = 0; p < m; p++) A[diagAt(p)] = A[diagAt(p)]! + lambda * Math.max(diag, 1e-12) + 1e-14;
      const yp = Float64Array.from(env.perm, (o) => -r[o]!);
      if (!envelopeCholSolve(env, A, yp)) {
        lambda *= 10;
        continue;
      }
      const y = Float64Array.from(env.inv, (p) => yp[p]!);
      const dx = new Float64Array(n);
      for (let i = 0; i < m; i++) for (const [k, v] of J[i]!) dx[k] = dx[k]! + w[k]! * v * y[i]!;
      const old = x.slice();
      for (let k = 0; k < n; k++) x[k] = x[k]! + dx[k]!;
      // Radii stay positive.
      for (const i of rIndex.values()) if (x[i]! <= 0) x[i] = Math.max(1e-6, old[i]! / 2);
      const r2 = residuals();
      const c2 = norm(r2);
      if (c2 < cost) {
        r = r2;
        cost = c2;
        lambda = Math.max(1e-12, lambda / 10);
        improved = true;
        break;
      }
      x.set(old);
      lambda *= 10;
    }
    if (!improved) break;
  }
  const maxResidual = m ? Math.max(...r.map(Math.abs)) : 0;
  // Write back.
  for (const p of s.points) {
    const i = pIndex.get(p.id)!;
    p.x = x[i]!;
    p.y = x[i + 1]!;
  }
  for (const e of s.entities) if (e.kind === 'circle') e.r = x[rIndex.get(e.id)!]!;
  const { rank, dependent } = opts.skipAnalysis ? { rank: n + 1, dependent: [] } : rankOf(jacobian(eqs, x), n);
  const ok = maxResidual <= Math.max(tol * 1000, 1e-7);
  const failing = ok ? [] : [...new Set(eqs.flatMap((q, i) => (Math.abs(r[i]!) > 1e-7 && q.cid ? [q.cid] : [])))];
  const redundant = ok ? [...new Set(dependent.map((i) => eqs[i]!.cid).filter((c): c is string => !!c))] : [];
  return {
    status: ok ? 'ok' : 'conflict',
    sketch: s,
    maxResidual,
    dof: n - rank,
    failing,
    redundant,
    iterations: it,
    message: ok ? null : `The constraints cannot all be met (${failing.length} conflicting). Remove or change one of them.`,
  };
}

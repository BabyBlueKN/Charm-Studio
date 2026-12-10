/**
 * Geometric constraint solver for sketches. Unknowns are the point coordinates and circle radii;
 * every constraint contributes one or two residual equations in millimetres. The solver takes
 * damped minimum-norm Gauss–Newton steps (Levenberg–Marquardt on J·Jᵀ), so geometry that the
 * constraints leave free moves as little as possible. Jacobians are analytic-by-finite-difference
 * over the few unknowns each equation touches.
 */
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
          const l1 = lineVars(k.e1), l2 = lineVars(k.e2);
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

/** Solve the symmetric positive definite system A·y = b in place (Cholesky); false if not SPD. */
function cholSolve(A: Float64Array, b: Float64Array, m: number): boolean {
  for (let j = 0; j < m; j++) {
    let s = A[j * m + j]!;
    for (let k = 0; k < j; k++) s -= A[j * m + k]! ** 2;
    if (!(s > 0)) return false;
    const d = Math.sqrt(s);
    A[j * m + j] = d;
    for (let i = j + 1; i < m; i++) {
      let t = A[i * m + j]!;
      for (let k = 0; k < j; k++) t -= A[i * m + k]! * A[j * m + k]!;
      A[i * m + j] = t / d;
    }
  }
  for (let i = 0; i < m; i++) {
    let t = b[i]!;
    for (let k = 0; k < i; k++) t -= A[i * m + k]! * b[k]!;
    b[i] = t / A[i * m + i]!;
  }
  for (let i = m - 1; i >= 0; i--) {
    let t = b[i]!;
    for (let k = i + 1; k < m; k++) t -= A[k * m + i]! * b[k]!;
    b[i] = t / A[i * m + i]!;
  }
  return true;
}

/** Numerical rank of the sparse rows (Gaussian elimination, partial pivoting). */
function rankOf(rows: Map<number, number>[], n: number): { rank: number; dependent: number[] } {
  const R = rows.map((r) => {
    const a = new Float64Array(n);
    for (const [k, v] of r) a[k] = v;
    return a;
  });
  let rank = 0;
  const pivots: boolean[] = new Array(R.length).fill(false);
  const scale = Math.max(1e-12, ...R.map((r) => r.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
  for (let col = 0; col < n && rank < R.length; col++) {
    let best = -1, bv = 1e-9 * scale;
    for (let i = 0; i < R.length; i++) if (!pivots[i] && Math.abs(R[i]![col]!) > bv) (bv = Math.abs(R[i]![col]!)), (best = i);
    if (best < 0) continue;
    pivots[best] = true;
    rank++;
    const pr = R[best]!;
    for (let i = 0; i < R.length; i++) {
      if (pivots[i]) continue;
      const f = R[i]![col]! / pr[col]!;
      if (f !== 0) for (let k = col; k < n; k++) R[i]![k] = R[i]![k]! - f * pr[k]!;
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
  while (m > 0 && it < maxIt && Math.max(...r.map(Math.abs)) > tol) {
    it++;
    const J = jacobian(eqs, x);
    // A = J·W·Jᵀ (m × m), from the sparse rows.
    const A0 = new Float64Array(m * m);
    for (let i = 0; i < m; i++) {
      for (let j = 0; j <= i; j++) {
        let s2 = 0;
        const [small, big] = J[i]!.size < J[j]!.size ? [J[i]!, J[j]!] : [J[j]!, J[i]!];
        for (const [k, v] of small) {
          const u = big.get(k);
          if (u !== undefined) s2 += v * u * w[k]!;
        }
        A0[i * m + j] = A0[j * m + i] = s2;
      }
    }
    let improved = false;
    for (let tries = 0; tries < 12; tries++) {
      const A = A0.slice();
      let diag = 0;
      for (let i = 0; i < m; i++) diag = Math.max(diag, A[i * m + i]!);
      for (let i = 0; i < m; i++) A[i * m + i] = A[i * m + i]! + lambda * Math.max(diag, 1e-12) + 1e-14;
      const y = Float64Array.from(r, (v) => -v);
      if (!cholSolve(A, y, m)) {
        lambda *= 10;
        continue;
      }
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
  const J = jacobian(eqs, x);
  const { rank, dependent } = rankOf(J, n);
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

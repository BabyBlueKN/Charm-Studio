/**
 * Cutting an object off along its own edge: an apple out of two hands, an arm out of a sleeve. The surface of the object is known, the cut
 * through the inside is not. Every point inside belongs to the surface that is nearer; deeper in, where that would leave ridges, the border is
 * relaxed like a soap film. Near the skin the nearest surface is always in direct sight, so the cut can reach the skin only at the object's edge.
 */
import type { Manifold } from 'manifold-3d';
import { around, concat, prepare, read, type Local, type Own, type Piece } from './cut';
import { roundingOf } from './bodies';
import { withSolids, type Engine } from './engine';
import { checkCut, type GateReport } from './gates';
import { connect, triangleArea, volume } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface ObjectPart { mesh: Local; volumeMm3: number; /** Belongs to what was chosen. */ chosen: boolean }
export interface ObjectCut {
  /** What was chosen first, then the rest, each largest first. */
  parts: ObjectPart[];
  gates: GateReport;
}

export type ObjectStage = 'shaping' | 'cutting' | 'checking';

/** Cuts off the triangles with a 1 in `chosen`. Throws instead of returning a result that fails a gate. `onStage` hears what is being done, and at which try. */
export function cutObject(engine: Engine, mesh: TriMesh, chosen: Uint8Array, onStage: (stage: ObjectStage, attempt: number) => void = () => undefined): ObjectCut {
  const model = connect({ positions: mesh.positions, indices: mesh.indices }), mine = Uint8Array.from(model.source, (s) => chosen[s]!);
  if (!mine.includes(1)) throw new MeshError('bad-pick', 'Choose something to cut off.');
  if (!mine.includes(0)) throw new MeshError('bad-pick', 'Everything is chosen. Leave something to cut it off from.');
  let last: MeshError | undefined;
  // Where the grid of the cut happens to lie decides about faults of a thousandth of a millimetre: then it is laid another way.
  for (const [i, shift] of [0.37, 0.11, 0.73].entries()) {
    try {
      return withSolids((own) => attempt(engine, model, mine, shift, own, mesh.source, (stage) => onStage(stage, i + 1)));
    } catch (e) {
      if (!(e instanceof MeshError) || e.code !== 'cut-failed') throw e;
      last = e;
    }
  }
  throw last!;
}

function attempt(engine: Engine, model: Local, mine: Uint8Array, shift: number, own: Own, source: Int32Array | undefined, onStage: (stage: ObjectStage) => void): ObjectCut {
  const { originalId, bodies } = prepare(engine, model, own), pieces: Piece[] = [];
  const add = (mesh: Local, body: number, taken: boolean, solid?: Manifold): void => {
    pieces.push({ offset: 0, ...(solid ? { solid } : {}), body, side: taken ? 'above' : 'below', mesh, volume: volume(mesh), places: [] });
  };
  onStage('shaping');
  bodies.forEach(({ part, solid }, body) => {
    const on = Uint8Array.from(part.source, (t) => mine[t]!);
    if (!on.includes(1) || !on.includes(0)) return add(part, body, on.includes(1));
    const cutter = own(cutterFor(engine, part, on, shift)), whole = solid();
    onStage('cutting');
    const [taken, left] = whole.split(cutter).map((s) => own(s).decompose().map(own)) as [Manifold[], Manifold[]];
    if (!taken.some((s) => s.volume() > 0)) throw new MeshError('cut-failed', 'What was chosen is too thin to cut off.');
    for (const s of taken) add(read(s, originalId), body, true, s);
    for (const s of left) add(read(s, originalId), body, false, s);
  });

  // Along its edge a cut leaves crumbs. What has no thickness at all is rounding and goes; a hollow space belongs to the piece around it.
  const rounding = roundingOf(model.positions), real = pieces.filter((q) => Math.abs(q.volume) > 2 * rounding * areaOf(q.mesh));
  const home = real.map((q, i) => (q.volume < 0 ? around(real, i) : i));
  const found = real.flatMap((q, i) => (q.volume > 0 ? [{ ...q, hollows: real.flatMap((h, k) => (k !== i && home[k] === i ? [h.mesh] : [])), joined: [] as Piece[] }] : [])).sort((a, b) => b.volume - a.volume);
  const object = found.find((q) => q.side === 'above'), base = found.find((q) => q.side === 'below');
  if (!object || !base) throw new MeshError('cut-failed', 'What was chosen is too thin to cut off.');
  const parts = found.filter((q) => {
    if (q === object || q === base || q.volume >= 0.25 * object.volume || (q.side === 'above' && q.volume >= 0.05 * object.volume)) return true;
    // What only the object held goes with it, and the other way round. A loose body stays with its own side.
    const other = q.solid && found.find((o) => o.side !== q.side && o.body === q.body && o.volume > q.volume);
    (other ?? (q.side === 'above' ? object : base)).joined.push(q);
    return false;
  });
  const done = parts.map((q): { mesh: Local; chosen: boolean } => {
    // Crumbs only lie against their part; anything that could be seen is made one with it.
    const fused = q.joined.filter((o) => o.solid && q.solid && o.volume > 0.05);
    const body = fused.length ? read(own(engine.Manifold.union([q.solid!, ...fused.map((o) => o.solid!)])), originalId) : q.mesh;
    return { mesh: concat([body, ...q.hollows, ...q.joined.filter((o) => !fused.includes(o)).map((o) => o.mesh)]), chosen: q.side === 'above' };
  });
  onStage('checking');
  const gates = checkCut(model, done.map((d) => d.mesh), null, false);
  if (!gates.passed) throw new MeshError('cut-failed', `The cut did not pass its checks (${gates.failed.join(', ')}). Choose a little more or less and try again.`);
  return {
    parts: done
      .map(({ mesh, chosen }) => ({ mesh: { ...mesh, source: mesh.source.map((s) => (s < 0 ? -1 : source ? source[model.source[s]!]! : model.source[s]!)) }, volumeMm3: volume(mesh), chosen }))
      .sort((a, b) => Number(b.chosen) - Number(a.chosen) || b.volumeMm3 - a.volumeMm3),
    gates,
  };
}

const areaOf = ({ positions, indices }: TriMesh): number => {
  let sum = 0;
  for (let t = 0; t < indices.length / 3; t++) sum += triangleArea(positions, indices, t);
  return sum;
};

/** A solid that holds the inside of the object and nothing else of the model. */
function cutterFor(engine: Engine, part: TriMesh, on: Uint8Array, shift: number): Manifold {
  const { positions: p, indices: x } = part, lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  on.forEach((yes, t) => {
    if (yes) for (let i = 0; i < 9; i++) {
      const k = i % 3, v = p[3 * x[3 * t + Math.floor(i / 3)]! + k]!;
      lo[k] = Math.min(lo[k]!, v);
      hi[k] = Math.max(hi[k]!, v);
    }
  });
  const size = Math.max(...hi.map((v, k) => v - lo[k]!)), step = Math.min(1.2, Math.max(0.12, size / 50)), cap = 4 * step + 1, room = cap + 3 * step;
  const from = lo.map((v) => v - room - step * shift) as Vec3, n = hi.map((v, k) => Math.ceil((v + room - from[k]!) / step) + 2) as Vec3;
  const X = n[0], Y = X * n[1], cells = Y * n[2];

  // How far a point is from the object's skin, against how far from the rest: 0 halfway.
  const [own, other] = surfaces(part, on, from, from.map((v, k) => v + step * n[k]!) as Vec3);
  let skin = 0;
  const exact = (a: number, b: number, c: number): number => {
    const u = own.nearest(a, b, c, 3 * cap), v = other.nearest(a, b, c, Math.min(3 * cap, u + cap));
    skin = Math.min(u, v);
    return skin === Infinity ? -cap : Math.max(-cap, Math.min(cap, v - u));
  };

  const solid = inside(part, from, step, n), near = solid.slice(), deep = solid.slice();
  const pass = (grid: Uint8Array, change: (was: Uint8Array, i: number, s: number) => void): void => {
    for (const s of [1, X, Y]) {
      const was = grid.slice();
      for (let i = s; i < cells - s; i++) change(was, i, s);
    }
  };
  for (let round = 0; round < 2; round++) pass(near, (was, i, s) => { if (was[i - s] || was[i + s]) near[i] = 1; });
  for (let round = 0; round < 3; round++) pass(deep, (was, i, s) => { if (!was[i - s] || !was[i + s]) deep[i] = 0; });

  const field = new Float32Array(cells).fill(-1), soft: number[] = [];
  for (let k = 0, i = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let h = 0; h < X; h++, i++) {
    if (!near[i]) continue;
    if (!h || !j || !k || h === X - 1 || j === n[1] - 1 || k === n[2] - 1) field[i] = -cap;
    else if (solid[i]) {
      field[i] = 0;
      soft.push(i);
    } else field[i] = exact(from[0] + h * step, from[1] + j * step, from[2] + k * step);
  }
  // The soap film: every point inside becomes the average of the points around it.
  for (let round = 0, most = 1; round < 600 && most > 1e-3; round++) {
    most = 0;
    for (const i of soft) {
      const change = 1.85 * ((field[i - 1]! + field[i + 1]! + field[i - X]! + field[i + X]! + field[i - Y]! + field[i + Y]!) / 6 - field[i]!);
      field[i]! += change;
      most = Math.max(most, Math.abs(change));
    }
  }

  const at = (v: Vec3): number => {
    const a = (v[0] - from[0]) / step, b = (v[1] - from[1]) / step, c = (v[2] - from[2]) / step, h = Math.floor(a), j = Math.floor(b), k = Math.floor(c);
    if (h < 0 || j < 0 || k < 0 || h + 1 >= X || j + 1 >= n[1] || k + 1 >= n[2]) return -1;
    const i = k * Y + j * X + h, u = a - h, w = b - j, s = c - k;
    let sum = 0, some = false, all = true;
    for (let q = 0; q < 8; q++) {
      const o = i + (q & 1) + (q & 2 ? X : 0) + (q & 4 ? Y : 0);
      sum += field[o]! * (q & 1 ? u : 1 - u) * (q & 2 ? w : 1 - w) * (q & 4 ? s : 1 - s);
      some ||= near[o] === 1;
      all &&= deep[o] === 1;
    }
    if (!some) return -1;
    if (all || Math.abs(sum) > 2.5 * step) return sum;
    // Close to the skin the exact value counts, and it goes over into the film smoothly. Behind a crease a whole wedge of points is as near to
    // the one side as to the other: there the film decides.
    const value = exact(v[0], v[1], v[2]) + (skin * sum) / cap, t = Math.max(0, Math.min(1, (skin - 0.3 * step) / (1.2 * step))), blend = t * t * (3 - 2 * t);
    return value * (1 - blend) + sum * blend;
  };
  const edge = Math.min(0.6, Math.max(0.1, 0.8 * step)), around = room - 2 * step;
  return engine.Manifold.levelSet(at, { min: lo.map((v) => v - around) as Vec3, max: hi.map((v) => v + around) as Vec3 }, edge, 0, 0.1 * edge);
}

/**
 * The skin of the object and that of the rest, as far as they matter inside the box. Triangles make a ragged edge, so the edge is first
 * smoothed over the points, and triangles it runs through are divided.
 */
function surfaces({ positions: p, indices: x }: TriMesh, on: Uint8Array, min: Vec3, max: Vec3): [TriTree, TriTree] {
  const points = p.length / 3, count = new Float32Array(points), start = new Float32Array(points);
  on.forEach((yes, t) => {
    for (let k = 0; k < 3; k++) {
      const v = x[3 * t + k]!;
      count[v]!++;
      start[v]! += yes ? 1 : -1;
    }
  });
  let value = start.map((s, v) => (count[v] ? s / count[v]! : 0));
  for (let round = 0; round < 12; round++) {
    const sum = new Float32Array(points), n = new Float32Array(points);
    for (let t = 0; t < x.length; t += 3) {
      const a = x[t]!, b = x[t + 1]!, c = x[t + 2]!, s = value[a]! + value[b]! + value[c]!;
      for (const v of [a, b, c]) {
        sum[v]! += s;
        n[v]! += 3;
      }
    }
    value = sum.map((s, v) => (n[v] ? s / n[v]! : 0));
  }
  const lists: [number[], number[]] = [[], []];
  for (let t = 0; t < x.length; t += 3) {
    const c = [x[t]!, x[t + 1]!, x[t + 2]!] as const;
    if ([0, 1, 2].some((k) => c.every((v) => p[3 * v + k]! < min[k]!) || c.every((v) => p[3 * v + k]! > max[k]!))) continue;
    const side = c.map((v) => value[v]! >= 0), corner = (v: number): number[] => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
    if (side[0] === side[1] && side[1] === side[2]) {
      lists[side[0] ? 0 : 1].push(...c.flatMap(corner));
      continue;
    }
    const k = side[0] === side[1] ? 2 : side[1] === side[2] ? 0 : 1, a = c[k]!, b = c[(k + 1) % 3]!, d = c[(k + 2) % 3]!;
    const between = (v: number): number[] => {
      const s = value[a]! / (value[a]! - value[v]!), q = corner(v);
      return corner(a).map((u, i) => u + s * (q[i]! - u));
    };
    const ab = between(b), ad = between(d), A = corner(a), B = corner(b), D = corner(d);
    lists[side[k] ? 0 : 1].push(...A, ...ab, ...ad);
    lists[side[k] ? 1 : 0].push(...ab, ...B, ...D, ...ab, ...D, ...ad);
  }
  return lists.map((l) => new TriTree(Float32Array.from(l), Uint32Array.from({ length: l.length / 3 }, (_, i) => i))) as [TriTree, TriTree];
}

/** Which points of a grid lie inside the model: along every upright line, between going in and coming out. */
function inside({ positions: p, indices: x }: TriMesh, from: Vec3, step: number, n: Vec3): Uint8Array {
  const out = new Uint8Array(n[0] * n[1] * n[2]), lines: number[][] = Array.from({ length: n[0] * n[1] }, () => []);
  // A little aside, so that a line hardly ever runs along an edge.
  const ox = from[0] + 0.00137 * step, oy = from[1] + 0.00071 * step;
  for (let t = 0; t < x.length; t += 3) {
    const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!;
    const i0 = Math.max(0, Math.ceil((Math.min(p[a]!, p[b]!, p[c]!) - ox) / step)), i1 = Math.min(n[0] - 1, Math.floor((Math.max(p[a]!, p[b]!, p[c]!) - ox) / step));
    if (i0 > i1) continue;
    const j0 = Math.max(0, Math.ceil((Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!) - oy) / step)), j1 = Math.min(n[1] - 1, Math.floor((Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!) - oy) / step));
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, d = ux * vy - uy * vx;
    if (!d) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const wx = ox + i * step - p[a]!, wy = oy + j * step - p[a + 1]!, g = (wx * vy - wy * vx) / d, h = (ux * wy - uy * wx) / d;
      if (g >= 0 && h >= 0 && g + h <= 1) lines[j * n[0] + i]!.push(p[a + 2]! + g * (p[b + 2]! - p[a + 2]!) + h * (p[c + 2]! - p[a + 2]!));
    }
  }
  lines.forEach((l, at) => {
    l.sort((a, b) => a - b);
    for (let q = 0; q + 1 < l.length; q += 2) for (let k = Math.max(0, Math.ceil((l[q]! - from[2]) / step)); k <= (l[q + 1]! - from[2]) / step && k < n[2]; k++) out[k * n[0] * n[1] + at] = 1;
  });
  return out;
}

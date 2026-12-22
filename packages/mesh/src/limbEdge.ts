/**
 * A limb that comes out of something of another colour, an arm out of a shell or a sleeve, is best cut where it goes in: the seam lies
 * along the edge of the colour, where a line is expected anyway, and no stub of the limb is left standing on the body. A flat cut at the
 * narrowest place lies out in the open instead.
 *
 * From the joint the limb's own colour is followed onto the body. Where another colour begins the edge is given; where the colour goes
 * on (the skin of a shoulder that runs on to the neck between two halves of a shell) it is closed off along the shortest line across,
 * found as the smallest cut between the joint and what lies out of reach, a line near the joint counting a little less than one far
 * from it. Only when most of the edge then lies along a change of colour is it a better place than the flat cut.
 *
 * A tail that comes out from under a shell is of the body's colour, and the rim of the shell lies over its root: there only the part
 * of the edge under the rim lies at a change of colour, and the rest is the shortest line across the tail's own colour under it. That
 * is still where the tail goes in, so less of a tail's edge has to lie along a change of colour (`tailColourShare`); cut flat further
 * out instead, its root would stay on the shell.
 *
 * `limbLoop` gives the line to cut along and the way the limb comes off. A limb that lies against what it comes out of, a curled tail
 * against the back of a shell, has its edge in a groove: its skin leans out over the line nearly all round, and a cut closed straight
 * above the line would go through the limb itself. Such a limb is cut on outward through the groove, as the rim of a shell is.
 */
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import type { TriMesh, Vec3 } from './types';
import type { Limb } from './limbs';
import { edgeLoop, wayOffLoop, type EdgeLoop, type EdgeLoopSizes } from './edgeLoop';
import { smoothOutline, withoutHoles } from './partPlan';

export interface LimbEdgeSizes {
  /** How far from the middle of the joint the limb's colour is followed onto the body, in times the radius of the joint. */
  reach: number;
  /** Of the edge that comes of it, at least this share lies along a change of colour. Less, and the limb is cut flat. */
  leastColourShare: number;
  /** What is taken of the body with the limb has at most this many times the skin of the limb. */
  mostStub: number;
  /** A line across the limb's own colour counts this much more at the end of the reach than at the joint. */
  farther: number;
  /** Teeth in the edge smaller than this are smoothed away, mm. */
  outlineMm: number;
}

export interface LimbLoopSizes extends LimbEdgeSizes {
  /** Of the edge of a tail at least this share lies along a change of colour, in place of `leastColourShare`: the rim of a shell lies over a part of its root only. */
  tailColourShare: number;
  /** The line that is made of the edge. */
  loop: EdgeLoopSizes;
  /** A limb whose skin leans out over more than this share of the line lies in a groove there, and is cut on outward through it. */
  grooveShare: number;
}

export interface LimbLoop {
  /** The limb with what of the body comes off with it. */
  edge: LimbEdge;
  /** The line to cut along, round the limb where it goes in. */
  loop: EdgeLoop;
  /** The way the limb comes off: its flat floor lies across it. */
  way: Vec3;
  /** How much of the line the skin of the limb leans out over, 0 to 1. */
  awayShare: number;
  /** The line lies in a groove between the limb and what it lies against: the cut goes on outward through it, in place of a collar and a lid over the line. */
  groove: boolean;
}

/**
 * Where a limb is cut off along the edge of the colour it goes into: the line, the way it comes off, and whether through a groove.
 * Null when it has no such edge, or the edge gives no line; the limb is then cut flat.
 */
export function limbLoop(mesh: TriMesh, paint: Uint8Array, limb: Pick<Limb, 'kind' | 'triangles' | 'plane' | 'neckMm2'>, sizes: LimbLoopSizes, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): LimbLoop | null {
  const edge = limbAtColour(mesh, paint, limb, limb.kind === 'tail' ? { ...sizes, leastColourShare: Math.min(sizes.leastColourShare, sizes.tailColourShare) } : sizes, near);
  const loop = edge && edgeLoop(mesh, edge.triangles, sizes.loop, null, null, near);
  if (!edge || !loop) return null;
  const { way, awayShare } = wayOffLoop(mesh, loop, edge.triangles, limb.plane.normal, sizes.loop);
  return { edge, loop, way, awayShare, groove: awayShare > sizes.grooveShare };
}

export interface LimbEdge {
  /** 1 for each triangle of the limb with what of the body comes off with it. */
  triangles: Uint8Array;
  /** How much of its edge lies along a change of colour, and how much through the limb's own colour, mm. */
  colourMm: number;
  openMm: number;
  /** Skin of the body that comes off with the limb, mm2. */
  stubMm2: number;
}

/**
 * The limb with its stub, out to where another colour begins on the body; null when there is no such edge near the joint (a limb of the
 * colour of the body, or one whose joint lies at a change of colour already) and the flat cut stays. `paint`: a colour for each
 * triangle, 255 for none.
 */
export function limbAtColour(mesh: TriMesh, paint: Uint8Array, limb: Pick<Limb, 'triangles' | 'plane' | 'neckMm2'>, sizes: LimbEdgeSizes, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): LimbEdge | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, on = limb.triangles;
  const side = (t: number, k: number): number => {
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
    return Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!);
  };
  // The colour of the limb where it joins the body, and how much of the joint lies at a change of colour as it is.
  const ring = new Map<number, number>();
  let around = 0, changes = 0;
  for (let t = 0; t < n; t++) {
    if (!on[t] || paint[t] === 255) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || on[o]) continue;
      const l = side(t, k);
      ring.set(paint[t]!, (ring.get(paint[t]!) ?? 0) + l);
      around += l;
      if (paint[o] !== 255 && paint[o] !== paint[t]) changes += l;
    }
  }
  let colour = -1, most = 0;
  for (const [c, l] of ring) if (l > most) [colour, most] = [c, l];
  // The joint lies at a change of colour as it is: the flat cut is hidden there already.
  if (colour < 0 || changes >= sizes.leastColourShare * around) return null;
  const reachMm = sizes.reach * Math.sqrt(limb.neckMm2 / Math.PI), from = limb.plane.point;
  const far = (t: number): number => {
    let d = 0;
    for (let k = 0; k < 3; k++) {
      let m = 0;
      for (let j = 0; j < 3; j++) m += p[3 * x[3 * t + j]! + k]! / 3;
      d += (m - from[k]!) ** 2;
    }
    return Math.sqrt(d);
  };
  // What of the body has the limb's colour, joined to the limb and within reach: numbered, in the order found.
  const node = new Int32Array(n).fill(-1), list: number[] = [], dist: number[] = [];
  const take = (t: number): void => {
    if (node[t]! >= 0 || on[t] || paint[t] !== colour) return;
    const d = far(t);
    if (d > reachMm) return;
    node[t] = list.length;
    list.push(t);
    dist.push(d);
  };
  for (let t = 0; t < n; t++) if (on[t]) for (let k = 0; k < 3; k++) { const q = near[3 * t + k]!; if (q >= 0) take(q); }
  for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) { const q = near[3 * list[i]! + k]!; if (q >= 0) take(q); }
  if (!list.length) return null;
  // The smallest cut between the limb and what lies out of reach. What it costs to cut between two triangles: the length of their edge.
  const S = list.length, T = S + 1, net = new Flow(S + 2);
  const weight = (d: number): number => 1 + (sizes.farther * d) / reachMm;
  list.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const q = near[3 * t + k]!;
      if (q < 0) continue;
      if (on[q]) net.join(S, i, Infinity, 0);
      else if (node[q]! >= 0) { if (node[q]! > i) { const c = side(t, k) * weight((dist[i]! + dist[node[q]!]!) / 2); net.join(i, node[q]!, c, c); } }
      else if (paint[q] === colour) net.join(i, T, side(t, k) * weight(reachMm), 0);
    }
  });
  net.run(S, T);
  const mine = net.from(S), raw = on.slice();
  list.forEach((t, i) => { if (mine[i]) raw[t] = 1; });
  // Judged as the cut found it: smoothing moves the edge a little off the line where the colours meet, and it is still that line.
  let colourMm = 0, openMm = 0, stubMm2 = 0, limbMm2 = 0;
  for (let t = 0; t < n; t++) {
    if (!raw[t]) continue;
    const a = triangleArea(p, x, t);
    if (on[t]) limbMm2 += a;
    else stubMm2 += a;
    for (let k = 0; k < 3; k++) {
      const q = near[3 * t + k]!;
      if (q < 0 || raw[q]) continue;
      if (paint[q] !== paint[t] && paint[q] !== 255 && paint[t] !== 255) colourMm += side(t, k);
      else openMm += side(t, k);
    }
  }
  if (!stubMm2 || colourMm < sizes.leastColourShare * (colourMm + openMm) || stubMm2 > sizes.mostStub * limbMm2) return null;
  const out = withoutHoles(mesh, smoothOutline(mesh, raw, sizes.outlineMm, near), near);
  // Smoothing must not let go of the limb itself.
  on.forEach((v, t) => { if (v) out[t] = 1; });
  return { triangles: out, colourMm, openMm, stubMm2 };
}

/** The largest flow through a small net (Dinic): what stops it is the smallest cut. */
class Flow {
  private readonly first: number[][];
  private readonly to: number[] = [];
  private readonly room: number[] = [];
  private level: Int32Array;
  private next: Int32Array;
  constructor(private readonly count: number) {
    this.first = Array.from({ length: count }, () => []);
    this.level = new Int32Array(count);
    this.next = new Int32Array(count);
  }
  /** A way from `a` to `b` that carries `there`, and `back` the other way. */
  join(a: number, b: number, there: number, back: number): void {
    this.first[a]!.push(this.to.length);
    this.to.push(b);
    this.room.push(there);
    this.first[b]!.push(this.to.length);
    this.to.push(a);
    this.room.push(back);
  }
  private levels(s: number, t: number): boolean {
    this.level.fill(-1);
    this.level[s] = 0;
    const todo = [s];
    for (let i = 0; i < todo.length; i++) {
      const u = todo[i]!;
      for (const e of this.first[u]!) {
        const v = this.to[e]!;
        if (this.room[e]! > EPS && this.level[v]! < 0) { this.level[v] = this.level[u]! + 1; todo.push(v); }
      }
    }
    return this.level[t]! >= 0;
  }
  /** One way from `s` to `t` along the levels, filled; 0 when there is none left. Without recursion: a way can be long. */
  private push(s: number, t: number): number {
    const path: number[] = [];
    let u = s;
    for (;;) {
      if (u === t) {
        let least = Infinity;
        for (const e of path) least = Math.min(least, this.room[e]!);
        for (const e of path) { this.room[e]! -= least; this.room[e ^ 1]! += least; }
        return least;
      }
      const edges = this.first[u]!;
      let went = false;
      while (this.next[u]! < edges.length) {
        const e = edges[this.next[u]!]!, v = this.to[e]!;
        if (this.room[e]! > EPS && this.level[v] === this.level[u]! + 1) { path.push(e); u = v; went = true; break; }
        this.next[u]!++;
      }
      if (went) continue;
      if (!path.length) return 0;
      // A dead end: back one step, and that way is not tried again.
      const e = path.pop()!;
      u = this.to[e ^ 1]!;
      this.next[u]!++;
    }
  }
  run(s: number, t: number): void {
    while (this.levels(s, t)) {
      this.next.fill(0);
      while (this.push(s, t) > 0) { /* until this level is full */ }
    }
  }
  /** What can still be reached from `s`: its side of the smallest cut. */
  from(s: number): Uint8Array {
    const seen = new Uint8Array(this.count), todo = [s];
    seen[s] = 1;
    for (let i = 0; i < todo.length; i++) for (const e of this.first[todo[i]!]!) {
      const v = this.to[e]!;
      if (this.room[e]! > EPS && !seen[v]) { seen[v] = 1; todo.push(v); }
    }
    return seen;
  }
}
const EPS = 1e-9;

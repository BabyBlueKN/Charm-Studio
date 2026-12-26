/** A cuff has skin below it and fabric above it. A bracelet has skin on both sides. */
import { SmallestCut } from './minCut';
import type { ManyColourSizes } from './manyColours';
import type { TriMesh } from './types';

export interface CuffSizes {
  rimShare: number;
  hemMm: number;
  sideMm: number;
  dropMm: number;
  riseMm: number;
  bandMm: number;
  searchMm: number;
  smoothCost: number;
  pull: number;
  grooveGain: number;
  innerGroove: number;
  innerFull: number;
  innerRadius: number;
}

interface Piece { label: number; ts: number[]; area: number }
interface Surface {
  mesh: TriMesh;
  near: Int32Array;
  mid: Float32Array;
  area: Float64Array;
  groove: Float32Array;
  side: (t: number, k: number) => number;
  long: (t: number, o: number) => number;
  mm: number;
  headFrom: number;
  bodyFrom: number;
}

/** A single closed edge, with neither branches nor gaps. */
function loop(x: Uint32Array, edges: number[]): boolean {
  const next = new Map<number, number>();
  for (const e of edges) next.set(x[e]!, x[e - (e % 3) + ((e + 1) % 3)]!);
  if (!edges.length || next.size !== edges.length) return false;
  const start = x[edges[0]!]!;
  let v = start;
  do {
    const w = next.get(v);
    if (w === undefined) return false;
    next.delete(v);
    v = w;
  } while (v !== start);
  return !next.size;
}

/** Search only on the arm side. Even a strong crease above the hem must never take the ring off the sleeve. */
function underHem(s: Surface, arm: number, of: Int32Array, rim: number[], sizes: CuffSizes): { moved: number[]; seed: number } {
  const { near, area, groove, mm, long, side } = s;
  const nodes = new Map<number, number>(), ts: number[] = [], dist: number[] = [];
  const visit = (t: number, d: number): void => {
    if (nodes.has(t) || d > sizes.searchMm * mm) return;
    nodes.set(t, ts.length);
    ts.push(t);
    dist.push(d);
  };
  for (const e of rim) visit(Math.floor(e / 3), 0);
  for (const [i, t] of ts.entries()) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (of[o] === arm) visit(o, dist[i]! + long(t, o));
  }
  const trace = (inner: boolean) => {
    const cut = new SmallestCut(ts.length, 2 * ts.length), outer = new Set(rim);
    ts.forEach((t, i) => {
      cut.tie(i, 0, sizes.pull * area[t]! / mm);
      let free = true;
      for (let k = 0; k < 3; k++) {
        const e = 3 * t + k, j = nodes.get(near[e]!);
        const depth = inner ? Math.min(1, groove[e]! / sizes.innerFull) : groove[e]!;
        const cost = side(t, k) * (1 - (1 - sizes.smoothCost) * depth);
        if (outer.has(e)) cut.tie(i, cost, 0);
        else if (j === undefined) { cut.tie(i, 0, Infinity); free = false; }
        else if (i < j) cut.join(i, j, cost, cost);
      }
      if (inner && free && dist[i]! < sizes.hemMm * mm) cut.tie(i, Infinity, 0);
    });
    const move = cut.run(), after = rim.filter((e) => !move[nodes.get(Math.floor(e / 3))!]);
    ts.forEach((t, i) => {
      if (move[i]) return;
      for (let k = 0; k < 3; k++) {
        const e = 3 * t + k, j = nodes.get(near[e]!);
        if (j !== undefined && move[j]) after.push(e);
      }
    });
    return { move, after };
  };
  // Use edge length as weight so a densely triangulated fold cannot skew the radius.
  const measure = (edges: number[]) => {
    let length = 0, deep = 0, x = 0, y = 0, z = 0, square = 0;
    const p = s.mesh.positions;
    for (const e of edges) {
      const l = side(Math.floor(e / 3), e % 3), v = 3 * s.mesh.indices[e]!;
      length += l;
      deep += l * groove[e]!;
      x += l * p[v]!;
      y += l * p[v + 1]!;
      z += l * p[v + 2]!;
      square += l * (p[v]! ** 2 + p[v + 1]! ** 2 + p[v + 2]! ** 2);
    }
    return { depth: deep / length, radius: Math.sqrt(square / length - (x * x + y * y + z * z) / length ** 2) };
  };
  const original = measure(rim);
  // The puff can make a deeper crease against the band than the band makes against
  // the arm. Look past that crease only for a second, narrower recessed opening.
  for (const inner of [true, false]) {
    const { move, after } = trace(inner);
    if (!loop(s.mesh.indices, after)) continue;
    const edge = measure(after);
    if (inner ? edge.depth < sizes.innerGroove || edge.radius > original.radius * sizes.innerRadius : edge.depth < original.depth + sizes.grooveGain) continue;
    return { moved: ts.filter((_, i) => move[i]), seed: Math.floor(after[0]! / 3) };
  }
  return { moved: [], seed: Math.floor(rim[0]! / 3) };
}

/** Return one surviving arm triangle per opening. Two openings on one connected surface mean joined hands. */
export function keepCuffs(s: Surface, label: Int32Array, paint: Uint8Array, { of, list }: { of: Int32Array; list: Piece[] }, sizes: ManyColourSizes, trim: Set<number>): Set<number> {
  const { mid, area, near, side, mm } = s, d = sizes.cuff, marks = new Set<number>();
  const large = list.reduce((a, q) => a + q.area, 0) * sizes.smallShare;
  const facts = list.map((q) => {
    let low = Infinity, top = -Infinity, x = 0, y = 0;
    const by = new Map<number, number>();
    for (const t of q.ts) {
      low = Math.min(low, mid[3 * t + 2]!);
      top = Math.max(top, mid[3 * t + 2]!);
      x += area[t]! * mid[3 * t]!;
      y += area[t]! * mid[3 * t + 1]!;
      by.set(paint[t]!, (by.get(paint[t]!) ?? 0) + area[t]!);
    }
    return { low, top, x: x / q.area, y: y / q.area, colour: [...by].sort((a, b) => b[1] - a[1])[0]![0] };
  });
  list.forEach((q, arm) => {
    if (q.area < large) return;
    const a = facts[arm]!;
    // Feet may have the face colour too. The face itself can run over bare shoulders
    // to the hands, in which case there is no separate arm to detach at a cuff.
    if (a.low < s.bodyFrom || a.top >= s.headFrom) return;
    const face = facts.find((f, i) => f.colour === a.colour && f.top > s.headFrom && f.low > a.top && list[i]!.area >= large);
    if (!face) return;
    // A cuff can meet a sliver of the bodice. Trace the entire skin boundary before choosing
    // the neighbour with the longest share, so that a change of fabric cannot open the loop.
    const next = new Map<number, number>();
    for (const t of q.ts) for (let k = 0; k < 3; k++) {
      const e = 3 * t + k, v = s.mesh.indices[e]!;
      if (of[near[e]!] === arm) continue;
      if (next.has(v)) return;
      next.set(v, e);
    }
    while (next.size) {
      const start = next.keys().next().value!, rim: number[] = [], by = new Map<number, number>();
      let v = start;
      do {
        const e = next.get(v);
        if (e === undefined) break;
        rim.push(e);
        next.delete(v);
        const j = of[near[e]!] ?? -1;
        by.set(j, (by.get(j) ?? 0) + side(Math.floor(e / 3), e % 3));
        v = s.mesh.indices[e - (e % 3) + ((e + 1) % 3)]!;
      } while (v !== start);
      const j = [...by].sort((a, b) => b[1] - a[1])[0]![0];
      if (j < 0 || v !== start) continue;
      let length = 0, x = 0, y = 0, z = 0;
      for (const e of rim) {
        const t = Math.floor(e / 3), l = side(t, e % 3), v = 3 * s.mesh.indices[e]!;
        length += l;
        x += l * s.mesh.positions[v]!;
        y += l * s.mesh.positions[v + 1]!;
        z += l * s.mesh.positions[v + 2]!;
      }
      if (by.has(-1) || by.get(j)! < d.rimShare * length) continue;
      z /= length;
      if (Math.hypot(x / length - face.x, y / length - face.y) < d.sideMm * mm || z < a.low + d.dropMm * mm || z > face.low || facts[j]!.colour === a.colour) continue;
      let sleeve = j;
      if (list[j]!.area <= d.bandMm * mm * length) {
        const above = new Map<number, number>();
        for (const t of list[j]!.ts) for (let k = 0; k < 3; k++) {
          const i = of[near[3 * t + k]!] ?? -1;
          if (i >= 0 && i !== arm && i !== j) above.set(i, (above.get(i) ?? 0) + side(t, k));
        }
        sleeve = [...above].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
        if (sleeve < 0 || facts[sleeve]!.colour === a.colour) continue;
      }
      if (facts[sleeve]!.top < z + d.riseMm * mm || list[sleeve]!.area < large) continue;
      const { moved, seed } = underHem(s, arm, of, rim, d);
      if (sleeve !== j) for (const t of list[j]!.ts) {
        label[t] = list[sleeve]!.label;
        trim.add(t);
      }
      // Where a narrow strip of the bodice interrupts the rim, keep a margin around the
      // entire opening. Otherwise the two sleeve cuts meet through the visible edge.
      if (by.size > 1) {
        const margin = new Map<number, number>();
        for (const e of rim) {
          const t = near[e]!;
          if (t >= 0 && of[t] !== j && of[t] !== sleeve && facts[of[t]!]?.colour === facts[sleeve]!.colour) margin.set(t, 0);
        }
        for (const [t, dist] of margin) {
          label[t] = list[sleeve]!.label;
          for (let k = 0; k < 3; k++) {
            const o = near[3 * t + k]!;
            if (o < 0 || of[o] !== of[t] || margin.has(o)) continue;
            const distance = dist + s.long(t, o);
            if (distance < d.hemMm * mm) margin.set(o, distance);
          }
        }
      }
      for (const t of moved) label[t] = list[sleeve]!.label;
      marks.add(seed);
    }
  });
  return marks;
}

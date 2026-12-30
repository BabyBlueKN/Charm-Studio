/**
 * Cuts the outlines of letters into the skin of a model, by way of its flat map. Only the triangles under an outline are divided; all others
 * stay as they are, and so do their colours. No solid is added or taken away: the skin inside a letter is lifted (or let down) by the same
 * height everywhere and joined to the skin beside it by a wall. A closed model stays closed, and one with open places keeps just those.
 */
import { cornersOfFace, type FlatMap, type TextSurface } from './textOnMap';

export type Vec2 = readonly [number, number];
export type Ring2 = readonly Vec2[];

/** The outlines cannot be laid on this place. `end`: the surface ends, or closes on itself, under them. */
export class NoRoom extends Error {}

/** What a triangle of the result is. */
export const SKIN = 0, LETTER = 1, WALL = 2;

export interface CutFace { a: number; b: number; c: number; /** The triangle of the model it lies on. */ from: number; kind: typeof SKIN | typeof LETTER | typeof WALL; text: number; /** Of the first of the two triangles of a piece of a side: which piece of the outline it stands on. */ seat?: Seat; /** Of a letter: how much of the flat outline it is, mm2. */ mm2?: number }
/** A piece of an outline: the ring, the side of it (from corner `edge` to the next), how far along the ring it begins and ends, mm, and the lifted point over (or under) its beginning. */
export interface Seat { ring: number; edge: number; from: number; to: number; lifted: number }

const area2 = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
export const ringArea = (r: Ring2): number => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i]!, q = r[(i + 1) % r.length]!; a += p[0] * q[1] - p[1] * q[0]; } return a / 2; };

/** The skin of a model while letters are cut into it, one text after the other. */
export class SkinCut {
  /** New points lie between up to three older ones: which, and their shares. */
  private readonly of: number[] = [];
  private readonly share: number[] = [];
  /** Letter points that were lifted: the point under each. */
  readonly lifted = new Map<number, { under: number; text: number }>();
  faces: CutFace[] = [];
  readonly dropped = new Set<number>();
  private count: number;

  constructor(readonly s: TextSurface) { this.count = s.positions.length / 3; }

  get points(): number { return this.count; }
  private add(a: number, b: number, c: number, wa: number, wb: number, wc: number): number {
    this.of.push(a, b, c); this.share.push(wa, wb, wc);
    return this.count++;
  }

  /** A value of the points of the model carried over to a new point: its place, its place in the map, the way it looks. */
  blend(v: number, size: number, base: (v: number) => ArrayLike<number> | null, known: Map<number, number[] | null>): number[] | null {
    const n = this.s.positions.length / 3;
    if (known.has(v)) return known.get(v)!;
    let out: number[] | null;
    if (v < n) { const b = base(v); out = b ? Array.from({ length: size }, (_, i) => b[i]!) : null; }
    else {
      out = new Array<number>(size).fill(0);
      for (let k = 0; k < 3 && out; k++) {
        const w = this.share[3 * (v - n) + k]!;
        if (!w) continue;
        const from = this.blend(this.of[3 * (v - n) + k]!, size, base, known);
        if (from) for (let i = 0; i < size; i++) out[i]! += w * from[i]!; else out = null;
      }
    }
    known.set(v, out);
    return out;
  }

  /** Everything as it is now, to come back to. */
  keep(): () => void {
    const { count, faces } = this, had = this.of.length, dropped = [...this.dropped];
    return () => {
      this.count = count; this.faces = faces; this.of.length = this.share.length = had;
      this.dropped.clear(); for (const t of dropped) this.dropped.add(t);
      for (const v of this.lifted.keys()) if (v >= count) this.lifted.delete(v);
    };
  }

  /** `rings`: outer ones counter-clockwise, holes clockwise. Nothing is changed when it does not work out. */
  cut(map: FlatMap, rings: readonly Ring2[], text: number): void {
    for (let go = 0; ; go++) {
      const back = this.keep();
      try {
        // A hair to the side, so that no corner of a letter lies just on an edge of the model. More, when that was not enough.
        return this.tryCut(map, rings.map((r) => r.map(([x, y]): Vec2 => [x + 1.37e-5 * (go + 1), y + 0.83e-5 * (go * go + 1)])), text);
      } catch (e) {
        back();
        if (go >= 3 || !(e instanceof NoRoom)) throw e;
      }
    }
  }

  private tryCut(map: FlatMap, rings: readonly Ring2[], text: number): void {
    const { s } = this, box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of rings) for (const [x, y] of r) { box[0] = Math.min(box[0]!, x); box[1] = Math.min(box[1]!, y); box[2] = Math.max(box[2]!, x); box[3] = Math.max(box[3]!, y); }
    const [x0, y0, x1, y1] = box as [number, number, number, number];
    // The points of the map, by their number in the model; new points of texts before this one lie between them.
    map.points.forEach((v, i) => { s.slot[v] = i; });
    map.faces.forEach((t) => { s.face[t] = 1; });
    const known = new Map<number, number[] | null>(), flat = (v: number): number[] | null => this.blend(v, 2, (b) => (s.slot[b]! < 0 ? null : [map.uv[2 * s.slot[b]!]!, map.uv[2 * s.slot[b]! + 1]!]), known);
    const tri: CutFace[] = [], place = new Map<number, number>(), px: number[] = [], py: number[] = [], id: number[] = [], corner: number[] = [], own = new Set<CutFace>();
    try {
      const take = (f: CutFace, mine: boolean): void => {
        const q = [flat(f.a), flat(f.b), flat(f.c)];
        if (!q[0] || !q[1] || !q[2]) return;
        const xs = q.map((c) => c![0]!), ys = q.map((c) => c![1]!);
        if (Math.max(...xs) < x0 || Math.min(...xs) > x1 || Math.max(...ys) < y0 || Math.min(...ys) > y1) return;
        if (!(area2(xs[0]!, ys[0]!, xs[1]!, ys[1]!, xs[2]!, ys[2]!) > 0)) return;
        [f.a, f.b, f.c].forEach((v, k) => {
          let at = place.get(v);
          if (at === undefined) { place.set(v, at = id.length); id.push(v); px.push(xs[k]!); py.push(ys[k]!); }
          corner.push(at);
        });
        tri.push(f);
        if (mine) own.add(f);
      };
      for (const t of map.faces) if (!this.dropped.has(t)) { const [a, b, c] = cornersOfFace(s, t); take({ a, b, c, from: t, kind: SKIN, text: -1 }, false); }
      for (const f of this.faces) if (f.kind === SKIN && s.face[f.from]! >= 0) take(f, true);
    } finally {
      for (const v of map.points) s.slot[v] = -1;
      for (const t of map.faces) s.face[t] = -1;
    }
    const n = tri.length, wide = id.length + 1, sides = new Map<number, number>();
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) sides.set(corner[3 * t + k]! * wide + corner[3 * t + ((k + 1) % 3)]!, 3 * t + k);
    /** Which side of the line from corner `a` to `b` a point is on; the same number, turned round, for the triangle on the other side. */
    const beside = (a: number, b: number, x: number, y: number): number => (a < b ? area2(px[a]!, py[a]!, px[b]!, py[b]!, x, y) : -area2(px[b]!, py[b]!, px[a]!, py[a]!, x, y));
    const holds = (t: number, x: number, y: number): boolean => [0, 1, 2].every((k) => beside(corner[3 * t + k]!, corner[3 * t + ((k + 1) % 3)]!, x, y) > 0);

    // Every outline is followed from triangle to triangle. `chains`: the pieces in each triangle; `on`: where they meet its sides.
    interface Chain { points: number[]; loop: boolean }
    const chains = new Map<number, Chain[]>(), on = new Map<number, { side: number; at: number; point: number }[]>(), X = new Map<number, Vec2>();
    /** Where a point of an outline is: its ring, the corner before it, and how far along the ring. */
    const seats = new Map<number, { ring: number; edge: number; mm: number }>(), rounds: number[] = [];
    const into = <T>(m: Map<number, T[]>, t: number, v: T): void => { const l = m.get(t); if (l) l.push(v); else m.set(t, [v]); };
    let last = -1;
    for (const [which, ring] of rings.entries()) {
      let far = 0;
      const [sx, sy] = ring[0]!;
      let t = last >= 0 && holds(last, sx, sy) ? last : -1;
      for (let i = 0; t < 0 && i < n; i++) if (holds(i, sx, sy)) t = i;
      if (t < 0) throw new NoRoom('end');
      last = t;
      const inside = (x: number, y: number, at: number): number => {
        const [a, b, c] = [corner[3 * at]!, corner[3 * at + 1]!, corner[3 * at + 2]!], all = area2(px[a]!, py[a]!, px[b]!, py[b]!, px[c]!, py[c]!), wa = area2(px[b]!, py[b]!, px[c]!, py[c]!, x, y) / all, wb = area2(px[c]!, py[c]!, px[a]!, py[a]!, x, y) / all;
        const v = this.add(id[a]!, id[b]!, id[c]!, wa, wb, 1 - wa - wb);
        X.set(v, [x, y]);
        return v;
      };
      const start = inside(sx, sy, t), first: Chain = { points: [start], loop: false }, home = t;
      seats.set(start, { ring: which, edge: 0, mm: 0 });
      let now = first, entry = -1, crossed = false;
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i]!, [bx, by] = ring[(i + 1) % ring.length]!;
        if (i) entry = -1;
        for (let steps = 0; ; steps++) {
          if (steps > 3 * n + 3) throw new NoRoom('lost');
          // The side this stretch of the outline would leave through.
          let out = -1;
          for (let k = 0; k < 3; k++) {
            if (k === entry) continue;
            const a = corner[3 * t + k]!, b = corner[3 * t + ((k + 1) % 3)]!;
            if (area2(ax, ay, bx, by, px[a]!, py[a]!) < 0 && area2(ax, ay, bx, by, px[b]!, py[b]!) >= 0) { out = k; break; }
          }
          if (out < 0) throw new NoRoom('lost');
          const a = corner[3 * t + out]!, b = corner[3 * t + ((out + 1) % 3)]!;
          if (beside(a, b, bx, by) > 0) break; // it ends in this triangle
          const other = sides.get(b * wide + a);
          if (other === undefined) throw new NoRoom('end');
          const lo = Math.min(a, b), hi = Math.max(a, b), l = area2(ax, ay, bx, by, px[lo]!, py[lo]!), h = area2(ax, ay, bx, by, px[hi]!, py[hi]!), w = Math.max(1e-9, Math.min(1 - 1e-9, l / (l - h)));
          const point = this.add(id[lo]!, id[hi]!, id[lo]!, 1 - w, w, 0);
          X.set(point, [px[lo]! + w * (px[hi]! - px[lo]!), py[lo]! + w * (py[hi]! - py[lo]!)]);
          seats.set(point, { ring: which, edge: i, mm: far + Math.hypot(X.get(point)![0] - ax, X.get(point)![1] - ay) });
          now.points.push(point);
          if (now !== first) into(chains, t, now);
          into(on, t, { side: out, at: a === lo ? w : 1 - w, point });
          t = (other / 3) | 0; entry = other % 3; crossed = true;
          into(on, t, { side: entry, at: a === lo ? 1 - w : w, point });
          now = { points: [point], loop: false };
        }
        far += Math.hypot(bx - ax, by - ay);
        if (i + 1 < ring.length) { const v = inside(bx, by, t); seats.set(v, { ring: which, edge: i + 1, mm: far }); now.points.push(v); }
      }
      rounds.push(far);
      if (t !== home) throw new NoRoom('lost');
      if (crossed) { now.points.push(...first.points); into(chains, t, now); } else { first.loop = true; into(chains, t, first); }
    }

    // What lies within a letter: triangle by triangle where an outline goes through, and everything between in one go.
    const made: CutFace[] = [], gone = new Set<CutFace>(), letters = new Set<number>(), at = (v: number): Vec2 => X.get(v) ?? [px[place.get(v)!]!, py[place.get(v)!]!];
    let covered = 0;
    const face = (f: CutFace, a: number, b: number, c: number, letter: boolean): void => {
      if (!letter) return void made.push({ a, b, c, from: f.from, kind: SKIN, text: -1 });
      const p = at(a), q = at(b), r = at(c), mm2 = area2(p[0], p[1], q[0], q[1], r[0], r[1]) / 2;
      made.push({ a, b, c, from: f.from, kind: LETTER, text, mm2 });
      covered += mm2;
    };
    for (const [t, own] of chains) {
      const f = tri[t]!;
      gone.add(f);
      const marks = (on.get(t) ?? []).sort((p, q) => p.side - q.side || p.at - q.at), round: number[] = [];
      for (let k = 0, i = 0; k < 3; k++) { round.push(id[corner[3 * t + k]!]!); for (; i < marks.length && marks[i]!.side === k; i++) round.push(marks[i]!.point); }
      const where = new Map(round.map((v, i) => [v, i])), begins = new Map<number, Chain>(), ends = new Map<number, Chain>();
      for (const c of own) if (!c.loop) { begins.set(c.points[0]!, c); ends.set(c.points[c.points.length - 1]!, c); }
      const outer: { ring: number[]; letter: boolean | null; holes: number[][]; area: number }[] = [], holes: { ring: number[]; letter: boolean }[] = [], done = new Uint8Array(round.length);
      const size = (r: readonly number[]): number => ringArea(r.map(at));
      for (let i = 0; i < round.length; i++) {
        if (done[i]) continue;
        const ring: number[] = [];
        let letter: boolean | null = null, j = i;
        do {
          if (done[j]) throw new NoRoom('lost');
          done[j] = 1;
          ring.push(round[j]!);
          j = (j + 1) % round.length;
          const v = round[j]!, fore = begins.get(v), back = fore ? undefined : ends.get(v), c = fore ?? back;
          if (c) {
            if (letter !== null && letter !== !!fore) throw new NoRoom('lost');
            letter = !!fore;
            const path = fore ? c.points : [...c.points].reverse();
            ring.push(...path.slice(0, -1));
            j = where.get(path[path.length - 1]!)!;
          }
        } while (j !== i);
        outer.push({ ring, letter, holes: [], area: size(ring) });
      }
      for (const c of own) if (c.loop) {
        const a = size(c.points), back = [...c.points].reverse();
        outer.push({ ring: a > 0 ? c.points : back, letter: a > 0, holes: [], area: Math.abs(a) });
        holes.push({ ring: a > 0 ? back : c.points, letter: a < 0 });
      }
      for (const h of holes) {
        const p = at(h.ring[0]!), about = outer.filter((o) => !o.ring.includes(h.ring[0]!) && within(p, o.ring.map(at))).sort((a, b) => a.area - b.area)[0];
        if (!about || (about.letter !== null && about.letter !== h.letter)) throw new NoRoom('lost');
        about.letter = h.letter; about.holes.push(h.ring);
      }
      for (const o of outer) {
        if (o.letter) letters.add(t);
        const all = [...o.ring, ...o.holes.flat()];
        for (const [a, b, c] of divide(o.ring.map(at), o.holes.map((h) => h.map(at)))) face(f, all[a]!, all[b]!, all[c]!, !!o.letter);
      }
      for (const c of own) for (let i = 0; i < c.points.length - (c.loop ? 0 : 1); i++) made.push({ a: c.points[i]!, b: c.points[(i + 1) % c.points.length]!, c: -1, from: f.from, kind: WALL, text });
    }
    const seen = new Uint8Array(n);
    for (let t = 0; t < n; t++) {
      if (seen[t] || chains.has(t)) continue;
      const group = [t], x = (px[corner[3 * t]!]! + px[corner[3 * t + 1]!]! + px[corner[3 * t + 2]!]!) / 3, y = (py[corner[3 * t]!]! + py[corner[3 * t + 1]!]! + py[corner[3 * t + 2]!]!) / 3;
      let beside = false;
      seen[t] = 1;
      for (let i = 0; i < group.length; i++) for (let k = 0; k < 3; k++) {
        const o = sides.get(corner[3 * group[i]! + ((k + 1) % 3)]! * wide + corner[3 * group[i]! + k]!);
        if (o === undefined) continue;
        const u = (o / 3) | 0;
        if (chains.has(u)) beside = true;
        if (!seen[u] && !chains.has(u)) { seen[u] = 1; group.push(u); }
      }
      if (!beside) continue; // another sheet of the skin, under this one
      let round = 0;
      for (const r of rings) if (within([x, y], r)) round++;
      if (round % 2) for (const g of group) { const f = tri[g]!; gone.add(f); face(f, f.a, f.b, f.c, true); }
    }
    // Every bit of the letters must have found its place once, not less (the surface ends) and not more (it lies over itself).
    const want = rings.reduce((a, r) => a + ringArea(r), 0);
    if (Math.abs(covered - want) > 1e-3 * want + 1e-4) throw new NoRoom('end');

    // Letters get points of their own, to be lifted; walls join them to the skin.
    const up = new Map<number, number>(), lift = (v: number): number => {
      let o = up.get(v);
      if (o === undefined) { up.set(v, o = this.add(v, v, v, 1, 0, 0)); this.lifted.set(o, { under: v, text }); }
      return o;
    };
    const out: CutFace[] = [];
    for (const f of made) {
      if (f.kind === LETTER) out.push({ ...f, a: lift(f.a), b: lift(f.b), c: lift(f.c) });
      else if (f.kind === SKIN) out.push(f);
      else {
        const a = f.a, b = f.b, A = lift(a), B = lift(b), { ring, edge, mm } = seats.get(a)!;
        out.push({ ...f, a, b, c: B, seat: { ring, edge, from: mm, to: seats.get(b)!.mm || rounds[ring]!, lifted: A } }, { ...f, a, b: B, c: A });
      }
    }
    for (const f of gone) if (!own.has(f)) this.dropped.add(f.from);
    this.faces = [...this.faces.filter((f) => !gone.has(f)), ...out];
  }
}

export function within([x, y]: Vec2, r: Ring2): boolean {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[i]!, [bx, by] = r[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}

/**
 * Triangles that fill an outline with holes, by its points (the outline first, then the holes). Every point is used, those halfway along a
 * straight side too: a triangle next door has them, and would no longer fit without.
 */
export function divide(outer: Ring2, holes: readonly Ring2[]): [number, number, number][] {
  const p: Vec2[] = [...outer, ...holes.flat()], ring = outer.map((_, i) => i), out: [number, number, number][] = [];
  const turn = (a: number, b: number, c: number): number => area2(p[a]![0], p[a]![1], p[b]![0], p[b]![1], p[c]![0], p[c]![1]);
  // Holes are joined on, the one furthest right first, by a bridge that nothing crosses.
  let from = outer.length;
  const lists = holes.map((h) => { const l = h.map((_, i) => from + i); from += h.length; return { l, right: l.reduce((a, b) => (p[b]![0] > p[a]![0] ? b : a)) }; }).sort((a, b) => p[b.right]![0] - p[a.right]![0]);
  for (const { l, right } of lists) {
    const [hx, hy] = p[right]!;
    let near = Infinity, edge = -1;
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = p[ring[i]!]!, [bx, by] = p[ring[(i + 1) % ring.length]!]!;
      if (!(ay <= hy && by > hy)) continue; // only sides that go up have the inside on their left
      const x = ax + ((hy - ay) * (bx - ax)) / (by - ay);
      if (x >= hx && x < near) { near = x; edge = i; }
    }
    if (edge < 0) throw new NoRoom('lost');
    let best = p[ring[edge]!]![0] > p[ring[(edge + 1) % ring.length]!]![0] ? edge : (edge + 1) % ring.length;
    // A point inside the triangle between hides that end: the one closest to the line then.
    const q = p[ring[best]!]!, tri: Ring2 = hy < q[1] ? [[hx, hy], [near, hy], q] : [[hx, hy], q, [near, hy]];
    let flat = Infinity;
    const end = best;
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = p[ring[i]!]!;
      if (ring[i] === ring[end] || x < hx || !inTriangle(x, y, tri)) continue;
      const slope = Math.abs(y - hy) / (x - hx || 1e-300);
      if (slope < flat || (slope === flat && x < p[ring[best]!]![0])) {
        const a = ring[(i + ring.length - 1) % ring.length]!, b = ring[(i + 1) % ring.length]!, v = ring[i]!, open = turn(a, v, b) >= 0 ? turn(a, v, right) >= 0 && turn(v, b, right) >= 0 : turn(a, v, right) >= 0 || turn(v, b, right) >= 0;
        if (open) { flat = slope; best = i; }
      }
    }
    const k = l.indexOf(right), v = ring[best]!;
    ring.splice(best + 1, 0, ...l.slice(k), ...l.slice(0, k), right, v);
  }
  // Ears are cut off one by one. Only points where the outline does not turn left can lie in the way.
  const n = ring.length, prev = Int32Array.from(ring, (_, i) => (i + n - 1) % n), next = Int32Array.from(ring, (_, i) => (i + 1) % n), blunt = new Uint8Array(n);
  const look = (i: number): void => { blunt[i] = turn(ring[prev[i]!]!, ring[i]!, ring[next[i]!]!) <= 1e-13 ? 1 : 0; };
  for (let i = 0; i < n; i++) look(i);
  let bluntOnes = Array.from({ length: n }, (_, i) => i).filter((i) => blunt[i]);
  const ear = (i: number): boolean => {
    if (blunt[i]) return false;
    const a = ring[prev[i]!]!, b = ring[i]!, c = ring[next[i]!]!, [ax, ay] = p[a]!, [bx, by] = p[b]!, [cx, cy] = p[c]!, x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
    for (const j of bluntOnes) {
      const v = ring[j]!;
      if (!blunt[j] || v === a || v === b || v === c) continue;
      const [x, y] = p[v]!;
      if (x < x0 - 1e-9 || x > x1 + 1e-9 || y < y0 - 1e-9 || y > y1 + 1e-9) continue;
      if (area2(ax, ay, bx, by, x, y) >= -1e-13 && area2(bx, by, cx, cy, x, y) >= -1e-13 && area2(cx, cy, ax, ay, x, y) >= -1e-13) return false;
    }
    return true;
  };
  let left = n, i = 0, idle = 0;
  while (left > 3) {
    if (idle <= left ? !ear(i) : idle <= 2 * left && !(turn(ring[prev[i]!]!, ring[i]!, ring[next[i]!]!) > 0)) { i = next[i]!; idle++; continue; }
    const a = prev[i]!, c = next[i]!;
    out.push([ring[a]!, ring[i]!, ring[c]!]);
    blunt[i] = 0; next[a] = c; prev[c] = a;
    look(a); look(c);
    if (blunt[a] && !bluntOnes.includes(a)) bluntOnes.push(a);
    if (blunt[c] && !bluntOnes.includes(c)) bluntOnes.push(c);
    left--; idle = 0;
    if (left % 256 === 0) bluntOnes = bluntOnes.filter((j) => blunt[j]);
    i = next[c]!; // not the same corner again: fewer long thin triangles
  }
  out.push([ring[prev[i]!]!, ring[i]!, ring[next[i]!]!]);
  return out;
}

function inTriangle(x: number, y: number, [a, b, c]: Ring2): boolean {
  return area2(a![0], a![1], b![0], b![1], x, y) >= 0 && area2(b![0], b![1], c![0], c![1], x, y) >= 0 && area2(c![0], c![1], a![0], a![1], x, y) >= 0;
}

/**
 * Lines between two colours brought into the groove beside them (CX-80; owner, 2026-12-25: "bring back crisp details ... no color bleed
 * anywhere"). A model made by AI has its shape and its colours from two different guesses: the purple of a stripe goes over the groove that
 * ends it, or stops a millimetre short. Someone painting it by hand paints up to the groove.
 *
 * Near each line between two colours the cheapest other line is looked for (minCut.ts): the bottom of a groove costs next to nothing, flat
 * skin its full length, and going further away a little more. What would change sides is taken one place at a time, and only where the
 * line comes to lie in a groove and did not lie in one before. So a line on flat skin, as round an iris, a highlight, a cheek or a printed pattern, stays.
 * An edge that goes along several colours, as a skirt along the light shades of a shoe, is one line: judged by its stretches a wedge of it stayed (2026-12-29).
 * And a stripe with a groove at one of its edges only keeps both as they are: nobody can tell whether the groove or the paint is right (review, 2026-12-28).
 */
import type { Local } from './cut';
import { groupsOf } from './colourLines';
import { SmallestCut } from './minCut';
import { labOf } from './regions';
import { triangleArea } from './topology';
import type { TriMesh } from './types';

export interface GrooveLineSizes {
  /** Grooves are looked for as wide as this, mm, against the skin this much wider (plates.ts). */
  grooveMm: number;
  aroundMm: number;
  /** A line is moved into a groove from this depth on, mm. */
  leastMm: number;
  /** So far at most, mm. */
  reachMm: number;
  /** A line in a groove as deep as this costs about a third, mm. */
  lowMm: number;
  /** At least this share of the new line lies in the groove, and it costs at most this share of what the old one did: a line in the bottom already stays. */
  inGroove: number;
  cheaper: number;
  /** Nothing moves this near to a colour darker than `darkLight` (CIE Lab, 0 to 100), mm: an eye with its lashes is painted, not grooved. */
  darkMm: number;
  darkLight: number;
  /** A patch that would lose more than this share of its skin keeps all of it. */
  mostLost: number;
  /** A stripe is painted as wide as it is meant to be: it gets narrower or wider by at most this share, unless its other edge lies in a groove as well. */
  stripeShare: number;
  /** A patch up to this large, mm2, that lies in one colour all round moves only when `inGroove` of its whole edge comes to lie in a groove: of a drop painted across a dent the tip alone went. Missing in a step from before 2026-12-29. */
  wholeMm2?: number;
  /** Beside a line in a groove the soft edge of the picture is made clean so far, mm: two parts meet there. On flat skin, as round a cheek, it stays. */
  edgeMm: number;
}
type Vec = readonly [number, number, number];
/** A line in a groove may be so many times as long as the one it was. */
const LONGER = 1.15;
/** An edge along several colours has no piece longer than this out of a groove, mm: beside a strap 4 mm of it went over bare skin, the good rest of the line outweighed that. */
const OUT_MM = 1.5;
/** The other edge of a stripe faces the other way (cosine), and lies across from this one: no further to the side than this share of the way there. A line goes along triangles in steps, so its way is the mean of so much of it to each side, mm. */
const ACROSS = -0.5, ASIDE = 0.35, ALONG_MM = 1;

/** How deep each point of a surface lies in a groove, for one that was divided since `deep` was looked up: its first points are those of that one, the others lie between them. */
export function depthsOn(mesh: TriMesh, deep: Float32Array): Float32Array {
  const points = mesh.positions.length / 3, out = new Float32Array(points), known = new Uint8Array(points), { indices: x } = mesh;
  out.set(deep);
  known.fill(1, 0, deep.length);
  for (let left = points > deep.length, round = 0; left && round < 60; round++) {
    const sum = new Map<number, { all: number; count: number }>();
    left = false;
    for (let i = 0; i < x.length; i++) {
      const v = x[i]!;
      if (known[v]) continue;
      left = true;
      const t = i - (i % 3);
      for (let k = 0; k < 3; k++) if (known[x[t + k]!]) { const s = sum.get(v) ?? { all: 0, count: 0 }; s.all += out[x[t + k]!]!; s.count++; sum.set(v, s); }
    }
    for (const [v, { all, count }] of sum) { out[v] = all / count; known[v] = 1; }
    if (!sum.size) break;
  }
  return out;
}

/** Changes `paint`, the colour of each triangle (`none`: of no colour). Gives how much skin changed sides, mm2, and a triangle of each place. */
export function linesToGrooves(mesh: Local, paint: Uint8Array, deep: Float32Array, near: Int32Array, free: Uint8Array, sizes: GrooveLineSizes, none = 255): { mm2: number; places: number[] } {
  const { positions: p, indices: x } = mesh, n = paint.length, off = new Float64Array(n).fill(Infinity), other = new Uint8Array(n).fill(none), middle = new Float32Array(3 * n);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) middle[3 * t + k] = (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  const across = (t: number, o: number): number => Math.hypot(middle[3 * t]! - middle[3 * o]!, middle[3 * t + 1]! - middle[3 * o + 1]!, middle[3 * t + 2]! - middle[3 * o + 2]!);
  const side = (i: number): [number, number] => [x[i]!, x[i % 3 === 2 ? i - 2 : i + 1]!], long = (i: number): number => { const [a, b] = side(i); return Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!); }, low = (i: number): number => { const [a, b] = side(i); return (deep[a]! + deep[b]!) / 2; };
  // The skin near each line, how far from it, and the colour on the other side of the nearest one.
  let todo: number[] = [];
  for (let i = 0; i < near.length; i++) { const t = Math.floor(i / 3), o = near[i]!; if (o >= 0 && paint[o] !== paint[t] && paint[o] !== none && paint[t] !== none && off[t] !== 0) { off[t] = 0; other[t] = paint[o]!; todo.push(t); } }
  const band = new Set(todo);
  while (todo.length) {
    const next: number[] = [];
    for (const t of todo) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || paint[o] !== paint[t]) continue;
      const d = off[t]! + across(t, o);
      if (d <= sizes.reachMm && d < off[o]!) { off[o] = d; other[o] = other[t]!; next.push(o); band.add(o); }
    }
    todo = next;
  }
  // No groove anywhere near: nothing to do there, and most lines of a face are so.
  const list = [...band].sort((a, b) => a - b), pairOf = (t: number): number => (paint[t]! < other[t]! ? 256 * paint[t]! + other[t]! : 256 * other[t]! + paint[t]!), seen = new Uint8Array(n), was = paint.slice(), flipped = new Uint8Array(n), place = new Int32Array(n).fill(-1);
  /** Which side of the cheapest line each triangle of a piece near an old one is on. */
  const sidesOf = (part: readonly number[], joins: number, isIn: (t: number) => boolean, against?: number): ReturnType<SmallestCut['run']> => {
    part.forEach((t, i) => { place[t] = i; });
    const cut = new SmallestCut(part.length, joins);
    part.forEach((t, i) => {
      let held = false;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0) continue;
        // Where the skin near this line ends the colour stays as it is.
        const cost = long(3 * t + k) * (0.05 + Math.exp(-Math.max(0, low(3 * t + k)) / sizes.lowMm));
        // Skin of another colour beside it, which is nearer to a third one: the line goes along there.
        if (place[o]! < 0 && free[t] && against !== undefined && was[t] === against && was[o] !== against) { cut.tie(i, 0, cost); continue; }
        if (place[o]! < 0 || !free[t]) { held = true; continue; }
        if (o > t) cut.join(i, place[o]!, cost, cost);
      }
      const tie = held ? 1e6 : 0.05 * triangleArea(p, x, t) * (off[t]! / sizes.reachMm) ** 2;
      if (isIn(t)) cut.tie(i, tie, 0); else cut.tie(i, 0, tie);
    });
    for (const t of part) place[t] = -1;
    return cut.run();
  };
  for (const start of list) {
    if (seen[start]) continue;
    const part = [start], pair = pairOf(start), a = pair >> 8;
    let grooved = false, joins = 0;
    seen[start] = 1;
    for (const t of part) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (low(3 * t + k) >= sizes.leastMm) grooved = true;
      if (o < 0 || !band.has(o) || pairOf(o) !== pair) continue;
      joins++;
      if (!seen[o]) { seen[o] = 1; part.push(o); }
    }
    if (!grooved) continue;
    const inside = sidesOf(part, joins, (t) => paint[t] === a);
    part.forEach((t, i) => { if ((inside[i] === 1) !== (paint[t] === a)) flipped[t] = 1; });
  }
  // One place after the other: only what comes to lie in a groove and did not lie in one.
  const places: number[] = [];
  let mm2 = 0;
  const patch = new Int32Array(n).fill(-1), size: number[] = [], lost: number[] = [];
  const taken: number[][] = [];
  // A stripe that would go to both sides leaves next to no new line. A line that gets longer gets more uneven.
  const good = (old: number, oldCost: number, fresh: number, freshIn: number, freshCost: number): boolean => old > 0 && fresh >= 0.25 * old && fresh <= LONGER * old && freshIn >= sizes.inGroove * fresh && freshCost <= sizes.cheaper * oldCost;
  const patches = groupsOf(was, near, (c) => c !== none);
  patches.forEach((g, i) => { for (const t of g) patch[t] = i; size.push(g.reduce((s, t) => s + triangleArea(p, x, t), 0)); lost.push(0); });
  for (const g of groupsOf(Uint8Array.from(flipped, (v, t) => (v ? was[t]! : none)), near, (c) => c !== none)) {
    let third = 0, old = 0, oldCost = 0, fresh = 0, freshIn = 0, freshCost = 0;
    const mine = new Set(g);
    for (const t of g) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || mine.has(o)) continue;
      if (was[o] !== was[t] && was[o] !== other[t]) { third += long(3 * t + k); continue; }
      const l = long(3 * t + k), d = low(3 * t + k), c = l * Math.exp(-Math.max(0, d) / sizes.lowMm);
      if (was[o] === was[t]) { fresh += l; freshCost += c; if (d >= sizes.leastMm) freshIn += l; } else { old += l; oldCost += c; }
    }
    // One that reaches a third colour is a rim, as of a lip, and would go.
    if (third <= 0.1 * (old + fresh) && good(old, oldCost, fresh, freshIn, freshCost)) taken.push(g);
  }
  // One edge can go along several colours, as a skirt along the light shades of a shoe. Each stretch of it was looked at by itself, and what was
  // left between them would be a wedge: here a colour against all others is one line.
  /** The longest of the pieces that these sides make together, mm. */
  const longest = (sides: readonly number[]): number => {
    const at = new Map<number, number[]>(), done = new Set<number>();
    let most = 0;
    for (const i of sides) for (const v of side(i)) { const l = at.get(v); if (l) l.push(i); else at.set(v, [i]); }
    for (const i of sides) {
      if (done.has(i)) continue;
      const piece = [i];
      done.add(i);
      for (const j of piece) for (const v of side(j)) for (const o of at.get(v)!) if (!done.has(o)) { done.add(o); piece.push(o); }
      most = Math.max(most, piece.reduce((s, j) => s + long(j), 0));
    }
    return most;
  };
  const whole: number[][] = [], within = new Uint8Array(n), to = other.slice();
  for (const c of new Set(list.map((t) => was[t]!))) {
    const has = (t: number): boolean => band.has(t) && (was[t] === c || other[t] === c), done = new Set<number>();
    for (const start of list) {
      if (done.has(start) || !has(start)) continue;
      const part = [start], beyond = new Set<number>();
      let grooved = false, joins = 0;
      done.add(start);
      for (const t of part) {
        beyond.add(was[t] === c ? other[t]! : was[t]!);
        for (let k = 0; k < 3; k++) {
          const o = near[3 * t + k]!;
          if (low(3 * t + k) >= sizes.leastMm) grooved = true;
          if (o < 0 || !has(o)) continue;
          joins++;
          if (!done.has(o)) { done.add(o); part.push(o); }
        }
      }
      if (!grooved || beyond.size < 2) continue;
      const inside = sidesOf(part, joins, (t) => was[t] === c, c), goesOver = new Uint8Array(n);
      part.forEach((t, i) => { if ((inside[i] === 1) !== (was[t] === c)) goesOver[t] = was[t] === c ? 1 : 2; });
      for (const g of groupsOf(goesOver, near, (v) => v !== 0)) {
        let old = 0, oldCost = 0, fresh = 0, freshIn = 0, freshCost = 0;
        const mine = goesOver[g[0]!]!, colours = new Set(g.map((t) => (mine === 1 ? other[t]! : was[t]!)));
        if (colours.size < 2 || g.some((t) => within[t])) continue;
        const out: number[] = [];
        for (const t of g) for (let k = 0; k < 3; k++) {
          const o = near[3 * t + k]!;
          if (o < 0 || goesOver[o] === mine) continue;
          const l = long(3 * t + k), d = low(3 * t + k), e = l * Math.exp(-Math.max(0, d) / sizes.lowMm);
          if ((was[o] === c) === (mine === 1)) { fresh += l; freshCost += e; if (d >= sizes.leastMm) freshIn += l; else out.push(3 * t + k); } else { old += l; oldCost += e; }
        }
        if (!good(old, oldCost, fresh, freshIn, freshCost) || longest(out) > OUT_MM) continue;
        for (const t of g) { within[t] = 1; if (mine === 2) to[t] = c; }
        whole.push(g);
      }
    }
  }
  /**
   * The edges of a patch across from this place, on a stripe narrow enough that the move would show: how wide it is there, and whether that edge lies in a
   * groove, or comes to lie in one. Seen from the old line, over the skin of the patch.
   */
  const goes = new Int32Array(n).fill(-1), inwards = new Map<number, Vec>(), inward = (i: number): Vec => {
    // Each side is asked for by every side near it on its line, and again for the place across from it.
    const before = inwards.get(i);
    if (before) return before;
    const t = 3 * Math.floor(i / 3), a = 3 * x[i]!, b = 3 * x[i % 3 === 2 ? i - 2 : i + 1]!, ex = p[b]! - p[a]!, ey = p[b + 1]! - p[a + 1]!, ez = p[b + 2]! - p[a + 2]!, l = Math.hypot(ex, ey, ez) || 1;
    const mx = middle[t]! - p[a]!, my = middle[t + 1]! - p[a + 1]!, mz = middle[t + 2]! - p[a + 2]!, s = (mx * ex) / l + (my * ey) / l + (mz * ez) / l, u = mx - (s * ex) / l, v = my - (s * ey) / l, w = mz - (s * ez) / l, h = Math.hypot(u, v, w) || 1, way: Vec = [u / h, v / h, w / h];
    inwards.set(i, way);
    return way;
  }, mid = (i: number): Vec => { const [a, b] = side(i); return [0, 1, 2].map((k) => (p[3 * a + k]! + p[3 * b + k]!) / 2) as unknown as Vec; };
  /** The way into the patch at each of these sides, and the way the line goes there, without its steps. */
  const evenly = (sides: readonly number[]): Map<number, { to: Vec; on: Vec }> => {
    const at = new Map<number, number[]>(), out = new Map<number, { to: Vec; on: Vec }>(), unit = (v: number[]): Vec => { const h = Math.hypot(...v) || 1; return [v[0]! / h, v[1]! / h, v[2]! / h]; };
    for (const i of sides) for (const v of side(i)) { const l = at.get(v); if (l) l.push(i); else at.set(v, [i]); }
    for (const i of sides) {
      const far = new Map<number, number>([[i, 0]]), to = [0, 0, 0], on = [0, 0, 0];
      for (const [j, d] of far) { const u = inward(j), l = long(j), [a, b] = side(j); for (let k = 0; k < 3; k++) { to[k]! += l * u[k]!; on[k]! += p[3 * b + k]! - p[3 * a + k]!; } if (d <= ALONG_MM) for (const v of side(j)) for (const o of at.get(v)!) if (!far.has(o)) far.set(o, d + long(o)); }
      out.set(i, { to: unit(to), on: unit(on) });
    }
    return out;
  };
  /** What lies across from some places along a line: how wide the stripe is there, and the side of its other edge, -1 for none within reach. */
  interface Across { wide: number; end: number }
  interface Move { g: number[]; mm: number; mine: number[]; theirs: number[]; /** Looked for once: it goes by where the lines were, and not by which places move. */ beyond: [Across[] | null, Across[] | null] }
  let moves: Move[] = [];
  const asked = new Map<number[], Move>();
  const acrossFrom = (from: readonly number[], mm: number): Across[] => {
    const most = mm / sizes.stripeShare, start = from.map((i) => Math.floor(i / 3)), way = new Map<number, number>(start.map((t) => [t, 0])), list = [...way.keys()], found: number[] = [];
    for (const t of list) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0) continue;
      if (was[o] !== was[t]) { found.push(3 * t + k); continue; }
      const d = way.get(t)! + across(t, o);
      if (d <= 1.5 * most && d < (way.get(o) ?? Infinity) - 1e-9) { way.set(o, d); list.push(o); }
    }
    const to = evenly(found), ways = evenly(from), ends = [...new Set(found)].map((i) => ({ i, at: mid(i), to: to.get(i)!.to })), out: Across[] = [];
    // Some places along the line are enough.
    for (let i = 0; i < from.length; i += Math.max(1, Math.floor(from.length / 24))) {
      const a = mid(from[i]!), { to: u, on: along } = ways.get(from[i]!)!;
      let wide = most, end = -1;
      for (const e of ends) {
        if (e.to[0] * u[0] + e.to[1] * u[1] + e.to[2] * u[2] > ACROSS) continue;
        const v = [e.at[0] - a[0], e.at[1] - a[1], e.at[2] - a[2]] as const, aside = v[0] * along[0] + v[1] * along[1] + v[2] * along[2], on = Math.sqrt(Math.max(0, v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - aside ** 2));
        // Across: the skin between may go down into the groove and up again.
        if (on > 0 && on < wide && Math.abs(aside) <= ASIDE * on && v[0] * u[0] + v[1] * u[1] + v[2] * u[2] > 0) {
          wide = on;
          end = e.i;
        }
      }
      out.push({ wide, end });
    }
    return out;
  };
  const narrows = (m: Move, less: boolean): boolean => {
    const beyond = (m.beyond[less ? 0 : 1] ??= acrossFrom(less ? m.mine : m.theirs, m.mm));
    let narrow = 0, held = 0;
    for (const { wide, end } of beyond) {
      if (end < 0) continue;
      narrow++;
      // When that edge comes in as well, both may go to the same groove, and the stripe with them.
      const by = goes[Math.floor(end / 3)]!;
      if (by >= 0 ? (less ? m.mm : 0) + moves[by]!.mm <= sizes.mostLost * wide : low(end) >= sizes.leastMm || goes[near[end]!]! >= 0) held++;
    }
    return narrow > 0.5 * beyond.length && held < sizes.inGroove * narrow;
  };
  /** Those of these places that may move. */
  const settled = (some: readonly number[][]): number[][] => {
    goes.fill(-1);
    lost.fill(0);
    // The old line of each place, seen from both of its sides, and how far it goes.
    moves = some.map((g, at) => {
      for (const t of g) { goes[t] = at; lost[patch[t]!]! += triangleArea(p, x, t); }
      const before = asked.get(g);
      if (before) return before;
      const mine = new Set(g), sides: number[] = [];
      for (const t of g) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !mine.has(o) && was[o] !== was[t]) sides.push(3 * t + k); }
      const ways = evenly(sides), area = g.reduce((s, t) => s + triangleArea(p, x, t), 0), line = sides.reduce((s, i) => { const u = inward(i), w = ways.get(i)!.to; return s + long(i) * Math.max(0, u[0] * w[0] + u[1] * w[1] + u[2] * w[2]); }, 0);
      const move: Move = { g, mm: line ? area / line : 0, mine: sides, theirs: sides.map((i) => { const o = near[i]!; return 3 * o + [0, 1, 2].findIndex((k) => near[3 * o + k] === Math.floor(i / 3)); }), beyond: [null, null] };
      asked.set(g, move);
      return move;
    });
    // One that stays can keep the one across from it as well.
    let left = moves;
    for (let size = Infinity; left.length < size;) {
      size = left.length;
      left = left.filter((m) => {
        if (!narrows(m, true) && !narrows(m, false)) return true;
        for (const t of m.g) { goes[t] = -1; lost[patch[t]!]! -= triangleArea(p, x, t); }
        return false;
      });
    }
    return left.map((m) => m.g).filter((g) => !g.some((t) => lost[patch[t]!]! > sizes.mostLost * size[patch[t]!]!));
  };
  // Two edges of one stripe can be one line round its end: when that may not move, each of its stretches is asked by itself.
  const kept = new Set(settled([...taken.filter((g) => !g.some((t) => within[t])), ...whole]).filter((g) => whole.includes(g)));
  for (const g of whole) if (!kept.has(g)) for (const t of g) { within[t] = 0; to[t] = other[t]!; }
  const moving = settled([...taken.filter((g) => !g.some((t) => within[t])), ...kept]);
  for (const g of moving) for (const t of g) paint[t] = to[t]!;
  const stays = new Set<number[]>();
  if (sizes.wholeMm2) for (const [i, those] of byPatch(moving)) {
    if (size[i]! > sizes.wholeMm2) continue;
    const c = was[patches[i]![0]!]!, now = new Set<number>();
    const list = patches[i]!.filter((t) => paint[t] === was[t]).concat(those.flatMap((g) => g.filter((t) => patch[t] !== i)));
    let edge = 0, inIt = 0;
    const round = new Set<number>();
    for (const t of list) now.add(t);
    for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || now.has(o)) continue; const l = long(3 * t + k); round.add(paint[o]!); edge += l; if (low(3 * t + k) >= sizes.leastMm) inIt += l; }
    round.delete(c);
    if (round.size === 1 && inIt < sizes.inGroove * edge) for (const g of those) stays.add(g);
  }
  for (const g of moving) {
    if (stays.has(g)) { for (const t of g) paint[t] = was[t]!; continue; }
    for (const t of g) mm2 += triangleArea(p, x, t);
    places.push(g[g.length >> 1]!);
  }
  return { mm2, places };

  /** The places that take from a patch or add to it, by patch. */
  function byPatch(all: readonly number[][]): Map<number, number[][]> {
    const out = new Map<number, number[][]>(), add = (i: number, g: number[]): void => { const l = out.get(i); if (!l) out.set(i, [g]); else if (l.at(-1) !== g) l.push(g); };
    for (const g of all) {
      const seen = new Set<number>();
      for (const t of g) { seen.add(patch[t]!); for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && was[o] === to[t] && patch[o]! >= 0) seen.add(patch[o]!); } }
      for (const i of seen) add(i, g);
    }
    return out;
  }
}

/** 1 for each triangle that is further than this from every colour as dark as that, and from what is marked in `small`, going over the skin. A thin edge painted round a lip would grow over the whole lip when its line went to the groove behind it. */
export function farFromDark({ positions: p, indices: x }: TriMesh, paint: Uint8Array, near: Int32Array, colours: readonly (readonly [number, number, number])[], { darkMm, darkLight }: Pick<GrooveLineSizes, 'darkMm' | 'darkLight'>, small: Uint8Array | null = null): Uint8Array {
  const n = paint.length, lab = labOf(Uint8Array.from(colours.flat())), dark = colours.map((_, c) => lab[3 * c]! < darkLight), out = new Uint8Array(n).fill(1), off = new Float32Array(n).fill(Infinity), list: number[] = [], middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3, stays = (t: number): boolean => !!dark[paint[t]!] || !!small?.[t];
  for (let t = 0; t < n; t++) if (stays(t)) { out[t] = 0; if ([0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && !stays(o); })) { off[t] = 0; list.push(t); } }
  for (const t of list) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || stays(o)) continue;
    const d = off[t]! + Math.hypot(middle(t, 0) - middle(o, 0), middle(t, 1) - middle(o, 1), middle(t, 2) - middle(o, 2));
    if (d <= darkMm && d < off[o]!) { off[o] = d; out[o] = 0; list.push(o); }
  }
  return out;
}

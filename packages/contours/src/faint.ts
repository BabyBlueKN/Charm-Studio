/**
 * Faint lines of a picture (W-64). One threshold decides what is a line, so a thin pale one comes through in
 * bits: a seam with a piece missing, one rib of six. Here the picture is asked again where that happened:
 * - two ends with a faint line between them, dark enough all the way, are one line, along that faint line;
 *   where the picture has none, nothing is added;
 * - a long line about a pixel thick is made solid, so that it does not fall apart between two pixels;
 * - a short faint line with others like it beside it that did not come through goes as well: all or none.
 */
import { chains, skeleton } from './centreline';
import type { Fields } from './raster';

type P = readonly [number, number];

/** In widths of the usual line: how far apart two ends may be, how long a line is short, how far its likes stand, and how long a line is no crumb. */
const FAR = 45, SHORT = 30, BESIDE = 12, LONG = 20;
/** Parts of the strength of the line itself: what still counts as faint line, and how much of the way has to. */
const FAINT = 0.3, MOST = 0.85;

/** The field that is traced, with its faint lines whole or gone; the same one when there is nothing to do. */
export function faintLines(f: Pick<Fields, 'width' | 'height' | 'detail' | 'detailIso' | 'singleColour'>): Float32Array {
  const { width: w, height: h, detail, detailIso: iso } = f, n = w * h;
  if (f.singleColour || w < 32 || h < 32) return detail;
  const ink = new Uint8Array(n);
  for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) if (detail[y * w + x]! >= iso) ink[y * w + x] = 1;
  const graph = skeleton(ink.slice(), w), degree = new Map([...graph].map(([k, v]) => [k, v.size])), lines = chains(graph);
  if (!lines.length) return detail;
  const D: readonly P[] = [[1, 0], [1, 1], [0, 1], [-1, 1]];
  /** How far the ink reaches across a point, the shortest way. */
  const across = (i: number) => Math.min(...D.map(([x, y]) => { let k = 1; for (const s of [1, -1]) for (let m = 1; m < 24 && ink[i + s * m * (y * w + x)]; m++) k++; return k * Math.hypot(x, y); }));
  const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1] ?? 0;
  const usual = middle(lines.flatMap((c) => c.filter((_, i) => i % 5 === 2)).map(across));
  if (!(usual > 0) || usual > 10) return detail;
  const reach = Math.max(3, Math.round(usual));
  /** How much darker a point is than what lies on both sides of it, in the direction where that is most. */
  const strength = (i: number) => { let best = 0; for (const [x, y] of D) { const k = Math.round(reach / Math.hypot(x, y)) * (y * w + x), v = detail[i]!; best = Math.max(best, Math.min(v - (detail[i + k] ?? v), v - (detail[i - k] ?? v))); } return best; };
  const solid = middle(lines.flatMap((c) => c.filter((_, i) => i % 5 === 2)).map(strength));

  const out = { field: detail };
  const own = () => (out.field === detail ? (out.field = detail.slice()) : out.field);
  /** A line along these pixels, evened out over a few of them, and never so thin that it falls apart between two pixels. */
  const draw = (way: readonly number[], wide: number) => {
    const field = own(), half = Math.max(0.8, wide), k = Math.max(2, Math.round(2 * usual)), steep = Math.max(1, solid / 3), r = Math.ceil(half + 2);
    way.forEach((_, i) => {
      const m = Math.min(k, i, way.length - 1 - i);
      let px = 0, py = 0;
      for (let j = i - m; j <= i + m; j++) { px += way[j]! % w; py += Math.floor(way[j]! / w); }
      px /= 2 * m + 1; py /= 2 * m + 1;
      for (let v = Math.round(py) - r; v <= py + r; v++) for (let u = Math.round(px) - r; u <= px + r; u++) { const q = v * w + u; field[q] = Math.max(field[q]!, Math.min(iso + solid, iso + (half - Math.hypot(u - px, v - py)) * steep)); }
    });
  };
  interface End { chain: number; at: number; dir: P; strong: number; wide: number }
  const ends: End[] = [];
  lines.forEach((c, k) => {
    if (c.length < 2 * usual) return;
    for (const first of [true, false]) {
      const p = first ? c : [...c].reverse(), at = p[0]!;
      if (degree.get(at) !== 1) continue;
      const some = p.slice(2, 14), wide = middle(some.map(across)), back = p[Math.min(p.length - 1, Math.round(3 * usual))]!;
      if (wide > 1.6 * usual) continue;
      const x = (at % w) - (back % w), y = Math.floor(at / w) - Math.floor(back / w), l = Math.hypot(x, y) || 1;
      ends.push({ chain: k, at, dir: [x / l, y / l], strong: middle(some.map(strength)), wide });
    }
  });
  const joined = new Set<number>(), done = new Set<End>();
  for (const e of ends) {
    if (done.has(e)) continue;
    // The cheapest way over the faint line to another end.
    const cost = new Map([[e.at, 0]]), from = new Map<number, number>(), heap: [number, number][] = [[0, e.at]], shut = new Set<number>(), most = FAR * usual * 1.6;
    const push = (v: [number, number]) => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
    const pop = () => { const top = heap[0]!, last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ; ) { let m = i; for (const q of [2 * i + 1, 2 * i + 2]) if (q < heap.length && heap[q]![0] < heap[m]![0]) m = q; if (m === i) break; [heap[m], heap[i]] = [heap[i]!, heap[m]!]; i = m; } } return top; };
    const others = new Map(ends.filter((x) => x !== e && !done.has(x) && Math.hypot((x.at % w) - (e.at % w), Math.floor(x.at / w) - Math.floor(e.at / w)) <= FAR * usual).map((x) => [x.at, x]));
    if (!others.size) continue;
    const near = (i: number, j: number) => Math.hypot((i % w) - (j % w), Math.floor(i / w) - Math.floor(j / w)) <= 1.5 * usual;
    let hit: End | undefined;
    while (heap.length) {
      const [c, i] = pop();
      if (c > most) break;
      if (shut.has(i)) continue;
      shut.add(i);
      hit = others.get(i);
      if (hit) break;
      for (const d of [1, -1, w, -w, w + 1, w - 1, 1 - w, -w - 1]) {
        const j = i + d, x = j % w, y = Math.floor(j / w);
        if (shut.has(j) || x < 5 || y < 5 || x >= w - 5 || y >= h - 5) continue;
        // Through other ink there is no way; the ink around the two ends is theirs.
        if (ink[j] && !near(j, e.at) && ![...others.keys()].some((k) => near(j, k))) continue;
        const s = ink[j] ? 1 : Math.min(1, strength(j) / (e.strong || 1)), step = (Math.abs(d) === 1 || Math.abs(d) === w ? 1 : Math.SQRT2) * (1 + 6 * (1 - s) ** 2), to = c + step;
        if (to < (cost.get(j) ?? Infinity)) { cost.set(j, to); from.set(j, i); push([to, j]); }
      }
    }
    if (!hit) continue;
    const way: number[] = [hit.at];
    while (way[way.length - 1] !== e.at) way.push(from.get(way[way.length - 1]!)!);
    way.reverse();
    const open = way.filter((i) => !ink[i]), low = FAINT * Math.min(e.strong, hit.strong);
    let weak = 0, run = 0;
    for (const i of open) { run = strength(i) >= low ? 0 : run + 1; weak = Math.max(weak, run); }
    const x = (hit.at % w) - (e.at % w), y = Math.floor(hit.at / w) - Math.floor(e.at / w), straight = Math.hypot(x, y) || 1;
    const some = way[Math.min(way.length - 1, Math.round(4 * usual))]!, sx = (some % w) - (e.at % w), sy = Math.floor(some / w) - Math.floor(e.at / w), last = way[Math.max(0, way.length - 1 - Math.round(4 * usual))]!, tx = (last % w) - (hit.at % w), ty = Math.floor(last / w) - Math.floor(hit.at / w);
    const on = (a: number, b: number, d: P) => a * d[0] + b * d[1] > 0.5 * Math.hypot(a, b);
    if (open.filter((i) => strength(i) >= low).length < MOST * open.length || weak > 2 * usual || way.length > 1.5 * straight || !on(sx, sy, e.dir) || !on(tx, ty, hit.dir)) continue;
    // One of the two is a line in its own right: a row of crumbs does not make one.
    if (Math.max(lines[e.chain]!.length, lines[hit.chain]!.length) < LONG * usual) continue;
    done.add(e).add(hit);
    joined.add(e.chain).add(hit.chain);
    draw(way, (e.wide + hit.wide) / 4);
  }

  // A long line about a pixel thick hangs together by the corners of pixels only: it becomes solid.
  lines.forEach((c, k) => { if (c.length > SHORT * usual || (joined.has(k) && c.length > 2 * usual)) { const wide = middle(c.filter((_, i) => i % 3 === 1).map(across)); if (wide <= 2.2 && wide < 0.8 * usual) draw(c, 0); } });

  lines.forEach((c, k) => {
    if (joined.has(k) || c.length < usual || c.length > SHORT * usual) return;
    const strong = middle(c.map(strength));
    if (!(strong < 0.8 * solid)) return;
    const a = c[0]!, b = c[c.length - 1]!, x = (b % w) - (a % w), y = Math.floor(b / w) - Math.floor(a / w), l = Math.hypot(x, y);
    // Nearly straight: a line that curls has no row of likes beside it.
    if (l < 0.9 * c.length / Math.SQRT2 || l < 2 * usual) return;
    const at = [0.3, 0.5, 0.7].map((t) => c[Math.floor(t * c.length)]!), side: P = [-y / l, x / l];
    let likes = 0;
    for (const s of [1, -1]) for (let d = 2.5 * usual; d <= BESIDE * usual; d++) {
      const found = at.every((i) => [-1.5, 0, 1.5].some((e) => { const u = Math.round((i % w) + side[0] * s * (d + e)), v = Math.round(Math.floor(i / w) + side[1] * s * (d + e)), q = v * w + u; return u > 8 && v > 8 && u < w - 8 && v < h - 8 && !ink[q] && strength(q) >= FAINT * strong && strength(q) > 0.04 * solid; }));
      if (found) { likes++; break; }
    }
    if (!likes) return;
    const field = own(), r = Math.ceil(usual);
    for (const i of c) {
      // What it runs into stays.
      if ([a, b].some((e) => degree.get(e) !== 1 && Math.hypot((e % w) - (i % w), Math.floor(e / w) - Math.floor(i / w)) < 0.9 * usual)) continue;
      for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (Math.hypot(u, v) <= usual) { const q = i + v * w + u; if (![a, b].some((e) => degree.get(e) !== 1 && Math.hypot((e % w) - (q % w), Math.floor(e / w) - Math.floor(q / w)) < 0.9 * usual)) field[q] = Math.min(field[q]!, iso - 1); }
    }
  });
  return out.field;
}

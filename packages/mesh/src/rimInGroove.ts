/**
 * The line round a shell brought back into the groove its rim lies in, where it hangs in front of it. The line comes from the colours, and
 * those run over the groove by up to a triangle: beside the neck of a figure it climbed up the back of the head and came down again, while
 * the groove ran on under it. The cut left the line there, went through the air behind it and came out on the rim. Such a stretch goes
 * to the groove as the shape alone tells it (`snapLine`, without the colours), from where the line leaves the groove to where it comes
 * back. Where no groove is to be seen in between, something bridges it, the line goes on in the bend of the groove from the one place
 * where it is sure to the next, not over the skin of what stands there. So it does also where a limb that comes off before covers the groove
 * (`across`): it went straight there, and the groove of a round shell lies up to some millimetres beside that. All of the line that does not hang stays as it is, to the last digit.
 */
import { hangs } from './curveCut';
import type { EdgeLoop } from './edgeLoop';
import type { SeamSkin } from './seam';
import { edgeMarks, liesOnEdge, meetsItself, snapLine, type SnapSizes } from './snapLine';
import type { Vec3 } from './types';

export interface RimInGrooveSizes {
  /** No groove further from the line than this, mm. */
  nearMm: number;
  /** Air behind the line from the one to the other, mm: it hangs in front of a groove. With `hangMm` at 0 no line is moved. */
  leastMm: number;
  hangMm: number;
  /** Two stretches that hang with less than this between them, mm, are one. */
  togetherMm: number;
  /** The line has come back to the groove where it lies this near to it, mm; it is looked for up to `endMm` beyond the stretch. */
  joinMm: number;
  endMm: number;
  /** Where it does not come back, as the line goes on beside the groove on purpose, the two are joined over this length, mm. */
  overMm: number;
  /** A stretch without a groove up to this long, mm, is only a place where it could not be told. */
  unsureMm: number;
  /** The line over a covered groove begins and ends this far beside it, mm: nearer, the line was evened out toward the straight way. */
  besideMm: number;
  /** With the groove running more than this off the straight way at an end of the cover, degrees, there is no telling its bend: the line stays straight. */
  mostBendDeg: number;
  /** The way the groove runs where a bridge begins and ends is read over this length of it, mm. */
  bendMm: number;
}

export interface RimInGroove {
  points: Vec3[];
  /** Each stretch that was moved: its place in the middle, how long it is and how far it went at most, mm, and how much of it was bridged, mm. */
  moved: { at: Vec3; longMm: number; mostMm: number; bridgedMm: number }[];
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: Vec3, f: number, b: Vec3): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** How far a place lies from the straight way from one point to another. */
const offSide = (q: Vec3, a: Vec3, b: Vec3): number => { const d = sub(b, a), v = sub(q, a), f = Math.max(0, Math.min(1, (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1))); return apart(q, plus(a, f, d)); };
const long = (l: readonly Vec3[]): number => l.reduce((s, q, i) => (i ? s + apart(q, l[i - 1]!) : s), 0);
/** A place this near to a side in a groove lies in it, mm. */
const ON_MM = 0.3;

/** The places between two on a curve in so many steps, that leaves the first the way `u` and comes to the second the way `w`. */
const bend = (s: Vec3, u: Vec3, e: Vec3, w: Vec3, steps: number): Vec3[] => Array.from({ length: Math.max(0, steps - 1) }, (_, j) => {
  const t = (j + 1) / steps, t2 = t * t, t3 = t2 * t, gap = apart(s, e);
  return plus(plus(plus(plus([0, 0, 0], 2 * t3 - 3 * t2 + 1, s), (t3 - 2 * t2 + t) * gap, u), 3 * t2 - 2 * t3, e), (t3 - t2) * gap, w);
});
/** The line with a bend, in place of the straight way, over each stretch that something covers: as many points as before. */
function overCovers(line: Vec3[], across: Uint8Array, step: number, sizes: RimInGrooveSizes, moved: RimInGroove['moved']): Vec3[] {
  const n = line.length, at = (i: number): Vec3 => line[((i % n) + n) % n]!, first = Array.from(across).findIndex((v, i) => v && !across[(i + n - 1) % n]), runs: { from: number; to: number }[] = [];
  if (first < 0) return line;
  for (let k = first; k < first + n; k++) if (across[k % n]) { const last = runs.at(-1); if (last?.to === k - 1) last.to = k; else runs.push({ from: k, to: k }); }
  const out = [...line], back = Math.max(1, Math.round(sizes.bendMm / step)), least = Math.cos((sizes.mostBendDeg * Math.PI) / 180);
  runs.forEach(({ from, to }, i) => {
    const beside = (free: number): number => Math.max(1, Math.min(Math.round(sizes.besideMm / step), free >> 1)), last = runs[(i + runs.length - 1) % runs.length]!, next = runs[(i + 1) % runs.length]!;
    const a = from - beside((from - last.to + 2 * n) % n || n), b = to + beside((next.from - to + 2 * n) % n || n), s = at(a), e = at(b), u = unit(sub(s, at(a - back))), w = unit(sub(at(b + back), e)), way = unit(sub(e, s)), turn = (v: Vec3): number => v[0] * way[0] + v[1] * way[1] + v[2] * way[2];
    if (b - a >= n / 2 || turn(u) < least || turn(w) < least) return;
    const curve = bend(s, u, e, w, b - a), straight = Array.from({ length: b - a + 1 }, (_, k) => at(a + k));
    curve.forEach((q, k) => { out[(((a + 1 + k) % n) + n) % n] = q; });
    moved.push({ at: curve[curve.length >> 1]!, longMm: long([s, ...curve, e]), mostMm: Math.max(...curve.map((q) => Math.min(...straight.slice(1).map((v, k) => offSide(q, straight[k]!, v))))), bridgedMm: apart(s, e) });
  });
  return moved.length ? out : line;
}

/**
 * `skin`: that of the part, before anything is cut off it; `way`: the way the piece comes off; `cut`: how steeply the wall of the cut goes and through how much
 * air it follows a line into its groove. Null: nothing of the line hangs, or it cannot be brought back.
 */
export function rimInGroove(skin: SeamSkin, { points: drawnFirst, across }: Pick<EdgeLoop, 'points' | 'across'>, way: Vec3, cut: { wallDeg: number; foldMm: number }, snap: SnapSizes, sizes: RimInGrooveSizes): RimInGroove | null {
  if (sizes.hangMm <= cut.foldMm) return null;
  const n = drawnFirst.length, step = long([...drawnFirst, drawnFirst[0]!]) / n, moved: RimInGroove['moved'] = [], given = overCovers(drawnFirst, across, step, sizes, moved), bent = moved.length > 0;
  const at = (i: number): Vec3 => given[((i % n) + n) % n]!, whole = (): RimInGroove | null => (bent && !meetsItself(given).length ? { points: given, moved } : null);
  const hang = hangs(skin.tree, given, way, cut.wallDeg, cut.foldMm, sizes.leastMm, sizes.hangMm).map((v, i) => v && !across[i]);
  if (!hang.includes(true) || !hang.includes(false)) return whole();
  // The stretches that hang, one with the next where little lies between them.
  const first = hang.findIndex((v, i) => v && !hang[(i + n - 1) % n]), between = Math.round(sizes.togetherMm / step), runs: { from: number; to: number }[] = [];
  for (let k = 0; k < n; k++) if (hang[(first + k) % n]) { const last = runs.at(-1); if (last && first + k - last.to <= between) last.to = first + k; else runs.push({ from: first + k, to: first + k }); }
  if (runs.length > 1 && runs[0]!.from + n - runs.at(-1)!.to <= between) runs[0]!.from = runs.pop()!.from - n;
  const marks = edgeMarks(skin, null), own: SnapSizes = { ...snap, nearMm: sizes.nearMm, farMm: sizes.nearMm }, end = Math.round(sizes.endMm / step), { positions: p, indices: x } = skin;
  // Between large triangles the groove runs along a side of one, with no point of the skin near.
  const inGroove = (q: Vec3): boolean => {
    if (liesOnEdge(skin, marks, q, own)) return true;
    const t = skin.tree.nearestTriangle(...q), v = [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }) as [Vec3, Vec3, Vec3], on = v.map((c) => liesOnEdge(skin, marks, c, own));
    return [0, 1, 2].some((k) => on[k] && on[(k + 1) % 3] && offSide(q, v[k]!, v[(k + 1) % 3]!) <= ON_MM);
  };
  const put: { from: number; to: number; line: Vec3[] }[] = [];
  for (const r of runs) {
    // As far beside it as `endMm`, but not onto a cover.
    const room = (k: number, way: 1 | -1): number => { let free = 0; while (free < end && !across[(((k + way * (free + 1)) % n) + n) % n]) free++; return free; };
    const before = room(r.from, -1), after = room(r.to, 1), from = r.from - before, to = r.to + after;
    if (!before || !after || to - from >= n - 2 || Array.from({ length: to - from + 1 }, (_, k) => across[(((from + k) % n) + n) % n]).some(Boolean)) continue;
    const drawn = Array.from({ length: to - from + 1 }, (_, k) => at(from + k)), found = snapLine(skin, marks, drawn, false, own, (i) => [drawn[i]!, drawn[i + 1]!]).points, sure = found.map(inGroove);
    const off = (q: Vec3, l: readonly Vec3[]): { mm: number; i: number } => { let best = { mm: Infinity, i: 0 }; for (let i = 0; i + 1 < l.length; i++) { const mm = offSide(q, l[i]!, l[i + 1]!); if (mm < best.mm) best = { mm, i }; } return best; };
    // From where the line was still in the groove to where it is again: the places nearest to the stretch.
    const joins = (k: number): number | null => { const o = off(drawn[k]!, found); return o.mm <= sizes.joinMm && sure[o.i] ? o.i : null; };
    let a = before - 1, b = drawn.length - after;
    while (a >= 0 && joins(a) === null) a--;
    while (b < drawn.length && joins(b) === null) b++;
    // Beside a corner the line lies on the skin next to the groove again, and never comes back into it: over to it from the last place that hangs.
    const over = Math.max(1, Math.round(sizes.overMm / step)), last = (k: number): number | null => { const o = off(drawn[k]!, found); return o.mm <= sizes.nearMm && sure[o.i] ? o.i : null; };
    const f0 = a >= 0 ? joins(a)! + 1 : last(before), f1 = b < drawn.length ? joins(b) : last(drawn.length - 1 - after), line: Vec3[] = [];
    if (a < 0) a = Math.max(0, before - over);
    if (b >= drawn.length) b = Math.min(drawn.length - 1, drawn.length - 1 - after + over);
    if (f0 === null || f1 === null || f1 < f0) continue;
    let bridgedMm = 0;
    for (let i = f0; i <= f1;) {
      let k = i;
      while (k <= f1 && !sure[k]) k++;
      const gap = k > i ? apart(found[i - 1]!, found[Math.min(k, found.length - 1)]!) : 0;
      if (gap <= sizes.unsureMm) { for (const stop = Math.max(k, i + 1); i < stop; i++) line.push(found[i]!); continue; }
      // A curve that leaves the groove the way it runs there, and comes into it again the same way.
      const back = Math.max(1, Math.round(sizes.bendMm / (long(found) / (found.length - 1)))), s = found[i - 1]!, e = found[Math.min(k, found.length - 1)]!;
      line.push(...bend(s, unit(sub(s, found[Math.max(0, i - 1 - back)]!)), e, unit(sub(found[Math.min(found.length - 1, k + back)]!, e)), Math.max(1, Math.round(gap / step))));
      bridgedMm += gap;
      i = k;
    }
    // In steps as long as those of the line.
    const whole = [drawn[a]!, ...line, drawn[b]!], total = long(whole), count = Math.max(2, Math.round(total / step)), even: Vec3[] = [];
    for (let k = 1, i = 1, past = 0; k < count; k++) {
      const to = (k * total) / count;
      while (i < whole.length - 1 && past + apart(whole[i]!, whole[i - 1]!) < to) { past += apart(whole[i]!, whole[i - 1]!); i++; }
      even.push(plus(whole[i - 1]!, (to - past) / (apart(whole[i]!, whole[i - 1]!) || 1), sub(whole[i]!, whole[i - 1]!)));
    }
    put.push({ from: from + a, to: from + b, line: even });
    moved.push({ at: even[even.length >> 1] ?? drawn[a]!, longMm: total, mostMm: Math.max(0, ...even.map((q) => off(q, drawn).mm)), bridgedMm });
  }
  if (!put.length) return whole();
  // From the end of the last moved stretch on round: what stays, as it was, and what was moved in its place.
  put.sort((a, b) => a.from - b.from);
  if (put.some((q, i) => i > 0 && q.from < put[i - 1]!.to) || put.at(-1)!.to > put[0]!.from + n) return whole();
  const points: Vec3[] = [];
  put.forEach((q, i) => { const next = put[i + 1]?.from ?? put[0]!.from + n; points.push(...q.line); for (let k = q.to; k <= next; k++) points.push([...at(k)]); });
  return meetsItself(points).length ? whole() : { points, moved };
}

/**
 * The line round a shell brought back into the groove its rim lies in, where it hangs in front of it. The line comes from the colours, and
 * those run over the groove by up to a triangle: beside the neck of a figure it climbed up the back of the head and came down again, while
 * the groove ran on under it. The cut left the line there, went through the air behind it and came out on the rim. Such a stretch goes
 * to the groove as the shape alone tells it (`snapLine`, without the colours), from where the line leaves the groove to where it comes
 * back. Where no groove is to be seen in between, something bridges it, the line goes on in the bend of the groove from the one place
 * where it is sure to the next, not over the skin of what stands there. All of the line that does not hang stays as it is, to the last digit.
 */
import { hangs } from './curveCut';
import type { EdgeLoop } from './edgeLoop';
import type { SeamSkin } from './seam';
import { edgeMarks, liesOnEdge, meetsItself, snapLine, type SnapSizes } from './snapLine';
import type { Vec3 } from './types';

export interface GrooveLineSizes {
  /** No groove further from the line than this, mm. */
  nearMm: number;
  /** Air behind the line of more than the cut itself goes through (`foldMm`) and up to this, mm: it hangs in front of a groove. At 0 no line is moved. */
  hangMm: number;
  /** Two stretches that hang with less than this between them, mm, are one. */
  togetherMm: number;
  /** The line has come back to the groove where it lies this near to it, mm; it is looked for up to `endMm` beyond the stretch. */
  joinMm: number;
  endMm: number;
  /** A stretch without a groove up to this long, mm, is only a place where it could not be told. */
  unsureMm: number;
  /** The way the groove runs where a bridge begins and ends is read over this length of it, mm. */
  bendMm: number;
}

export interface GrooveLine {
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

/**
 * `skin`: that of the part, before anything is cut off it; `way`: the way the piece comes off; `cut`: how steeply the wall of the cut goes and through how much
 * air it follows a line into its groove. Null: nothing of the line hangs, or it cannot be brought back.
 */
export function grooveLine(skin: SeamSkin, { points: given, across }: Pick<EdgeLoop, 'points' | 'across'>, way: Vec3, cut: { wallDeg: number; foldMm: number }, snap: SnapSizes, sizes: GrooveLineSizes): GrooveLine | null {
  if (sizes.hangMm <= cut.foldMm) return null;
  const n = given.length, at = (i: number): Vec3 => given[((i % n) + n) % n]!, step = long([...given, given[0]!]) / n, hang = hangs(skin.tree, given, way, cut.wallDeg, cut.foldMm, sizes.hangMm).map((v, i) => v && !across[i]);
  if (!hang.includes(true) || !hang.includes(false)) return null;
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
  const moved: GrooveLine['moved'] = [], put: { from: number; to: number; line: Vec3[] }[] = [];
  for (const r of runs) {
    const from = r.from - end, to = r.to + end;
    if (to - from >= n - 2 || Array.from({ length: to - from + 1 }, (_, k) => across[(((from + k) % n) + n) % n]).some(Boolean)) continue;
    const drawn = Array.from({ length: to - from + 1 }, (_, k) => at(from + k)), found = snapLine(skin, marks, drawn, false, own, (i) => [drawn[i]!, drawn[i + 1]!]).points, sure = found.map(inGroove);
    const off = (q: Vec3, l: readonly Vec3[]): { mm: number; i: number } => { let best = { mm: Infinity, i: 0 }; for (let i = 0; i + 1 < l.length; i++) { const mm = offSide(q, l[i]!, l[i + 1]!); if (mm < best.mm) best = { mm, i }; } return best; };
    // From where the line was still in the groove to where it is again: the places nearest to the stretch.
    const joins = (k: number): number | null => { const o = off(drawn[k]!, found); return o.mm <= sizes.joinMm && sure[o.i] ? o.i : null; };
    let a = end - 1, b = drawn.length - end;
    while (a >= 0 && joins(a) === null) a--;
    while (b < drawn.length && joins(b) === null) b++;
    if (a < 0 || b >= drawn.length) continue;
    const f0 = joins(a)! + 1, f1 = joins(b)!, line: Vec3[] = [];
    let bridgedMm = 0;
    for (let i = f0; i <= f1;) {
      let k = i;
      while (k <= f1 && !sure[k]) k++;
      const gap = k > i ? apart(found[i - 1]!, found[Math.min(k, found.length - 1)]!) : 0;
      if (gap <= sizes.unsureMm) { for (const stop = Math.max(k, i + 1); i < stop; i++) line.push(found[i]!); continue; }
      // A curve that leaves the groove the way it runs there, and comes into it again the same way.
      const back = Math.max(1, Math.round(sizes.bendMm / (long(found) / (found.length - 1)))), s = found[i - 1]!, e = found[Math.min(k, found.length - 1)]!, u = unit(sub(s, found[Math.max(0, i - 1 - back)]!)), w = unit(sub(found[Math.min(found.length - 1, k + back)]!, e)), steps = Math.max(1, Math.round(gap / step));
      for (let j = 1; j < steps; j++) {
        const t = j / steps, t2 = t * t, t3 = t2 * t;
        line.push(plus(plus(plus(plus([0, 0, 0], 2 * t3 - 3 * t2 + 1, s), (t3 - 2 * t2 + t) * gap, u), 3 * t2 - 2 * t3, e), (t3 - t2) * gap, w));
      }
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
  if (!put.length) return null;
  // From the end of the last moved stretch on round: what stays, as it was, and what was moved in its place.
  put.sort((a, b) => a.from - b.from);
  if (put.some((q, i) => i > 0 && q.from < put[i - 1]!.to) || put.at(-1)!.to > put[0]!.from + n) return null;
  const points: Vec3[] = [];
  put.forEach((q, i) => { const next = put[i + 1]?.from ?? put[0]!.from + n; points.push(...q.line); for (let k = q.to; k <= next; k++) points.push([...at(k)]); });
  return meetsItself(points).length ? null : { points, moved };
}

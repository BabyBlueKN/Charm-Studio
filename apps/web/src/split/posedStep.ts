/** Which corners of a model stand elsewhere after Pose, and where: small, as most of a figure stays when an arm is lifted. */
import { fromBase64, toBase64 } from '@charm-studio/document';

/** `points`: how many corners the model has. `runs`: first corner and how many, again and again. `to`: where those stand, mm. Both as text. */
export interface Moves { points: number; runs: string; to: string }

const text = (a: Uint32Array | Float32Array): string => toBase64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
const MOST = 5e7;
export const areMoves = (m: Moves | undefined): boolean => !!m && typeof m === 'object' && Number.isInteger(m.points) && m.points > 2 && m.points < MOST && [m.runs, m.to].every((t) => typeof t === 'string' && t.length > 0 && t.length % 4 === 0 && t.length < 16 * MOST);

/** Null when nothing moved. */
export function movesOf(was: Float32Array, now: Float32Array): Moves | null {
  if (was.length !== now.length) throw new Error('These two do not have the same corners.');
  const runs: number[] = [], to: number[] = [], points = was.length / 3;
  let last = -2;
  for (let i = 0; i < points; i++) {
    const a = 3 * i;
    if (was[a] === now[a] && was[a + 1] === now[a + 1] && was[a + 2] === now[a + 2]) continue;
    if (i === last + 1) runs[runs.length - 1]!++; else runs.push(i, 1);
    to.push(now[a]!, now[a + 1]!, now[a + 2]!);
    last = i;
  }
  return runs.length ? { points, runs: text(Uint32Array.from(runs)), to: text(Float32Array.from(to)) } : null;
}
export function moved(was: Float32Array, { points, runs, to }: Moves): Float32Array {
  const broken = (): Error => new Error('The pose kept with this model does not belong to it.'), r = fromBase64(runs), t = fromBase64(to);
  if (was.length !== 3 * points || r.length % 8 || t.length % 12) throw broken();
  const list = new Uint32Array(r.buffer, r.byteOffset, r.length / 4), places = new Float32Array(t.buffer, t.byteOffset, t.length / 4), out = was.slice();
  let at = 0;
  for (let i = 0; i < list.length; i += 2) {
    const from = list[i]!, many = list[i + 1]!;
    if (from + many > points || 3 * (at + many) > places.length) throw broken();
    out.set(places.subarray(3 * at, 3 * (at + many)), 3 * from);
    at += many;
  }
  if (3 * at !== places.length || !places.every(Number.isFinite)) throw broken();
  return out;
}

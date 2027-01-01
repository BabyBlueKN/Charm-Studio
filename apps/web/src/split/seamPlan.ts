/**
 * The joints of parts that were cut without a plan, by hand or in a file that was closed since, read from the steps of the file (docs/design/DRAG_A_SEAM.md):
 * which cut parted two parts that touch, and which cuts beside it have to stay when that one is made again.
 */
import type { CutStep } from './recipe';

/** A cut that still stands: its place among the steps, the part it was made in and the parts it made. */
export interface CutHere { n: number; at: string; made: string[]; step: CutStep }
/** What stays beside the cut that is made again: from `at` came `pieces`, off for good, and `left`, on which the seam lies. */
export interface Stays { at: string; pieces: string[]; left: string[] }
export interface HandJoint {
  cut: CutHere;
  /** The two parts at the seam, and of which part that the cut made each is. */
  two: [string, string];
  sides: [string, string];
  /** The part both are cut from, and what else was cut from that. */
  root: string;
  stays: Stays[];
  not?: string;
}
export const under = (key: string, of: string): boolean => key === of || key.startsWith(`${of}.`);
const isCut = (s: CutStep): boolean => 'plane' in s || 'object' in s || 'seam' in s || 'loop' in s || 'outline' in s || 'taper' in s || 'divide' in s || 'band' in s || 'grid' in s;
/** Made by the cut of a plan itself, to even its seams: that is done anew after a cut. */
const ofItself = (s: CutStep): boolean => 'smooth' in s && !!s.smooth.triangles && !s.smooth.fresh;
const CHANGED = 'One of the two parts was changed after the cut, and that would be lost. Undo the change first.', ACROSS = 'A later cut goes across this seam. Undo that one first.', OTHER = 'This kind of cut has no seam to drag.', LOCKED = 'It is locked. Unlock it to move its seam.';

/** The cuts that stand after all steps, the parts that were joined again on the way, and what was done to parts besides cutting. */
export function cutsHere(steps: readonly CutStep[]): { cuts: CutHere[]; joined: string[]; changed: { n: number; at: string }[]; side: (c: CutHere, key: string) => string | undefined } {
  let cuts: CutHere[] = [], changed: { n: number; at: string }[] = [];
  const joined: string[] = [], put: { key: string; left: Map<string, string> }[] = [];
  steps.forEach((step, n) => {
    if ('rejoin' in step) {
      const { whole, gaps } = step.rejoin, stay = new Set(gaps.map(([at]) => at));
      cuts = cuts.filter((c) => !under(c.at, whole) || stay.has(c.at));
      // What was done to a part that was joined again is gone with it.
      changed = changed.filter((c) => !under(c.at, whole));
      joined.push(whole);
      // It has the name of one of the parts it was joined from, and lies where the cuts that stay left it.
      put.push({ key: `${step.part}.1`, left: new Map(gaps.map(([at, left]) => [at!, left!])) });
    } else if (isCut(step)) cuts.push({ n, at: step.part, made: (step.made ?? []).map((_, i) => `${step.part}.${i + 1}`), step });
    else if (!('drop' in step) && !ofItself(step)) changed.push({ n, at: step.part });
  });
  const side = (c: CutHere, key: string): string | undefined => { const j = [...put].reverse().find((q) => under(key, q.key) && !under(c.at, q.key) && q.left.has(c.at)), k = j?.left.get(c.at) ?? key; return c.made.find((m) => under(k, m)); };
  return { cuts, joined, changed, side };
}
/** `touch`: the parts that lie against one another. */
export function handJoints(steps: readonly CutStep[], touch: readonly (readonly [string, string])[], locked: (key: string) => boolean = () => false): HandJoint[] {
  const { cuts, joined, changed, side } = cutsHere(steps);
  const found = touch.flatMap(([a, b]) => { const c = cuts.filter((q) => { const x = side(q, a), y = side(q, b); return x && y && x !== y; }); return c.length === 1 ? [{ cut: c[0]!, two: [a, b] as [string, string], sides: [side(c[0]!, a)!, side(c[0]!, b)!] as [string, string] }] : []; });
  return found.map((j): HandJoint => {
    const { cut, two, sides } = j, root = joined.filter((w) => under(cut.at, w)).sort((a, b) => a.length - b.length)[0] ?? cut.at, stays: Stays[] = [];
    let not: string | undefined = 'divide' in cut.step || 'band' in cut.step || 'grid' in cut.step ? OTHER : two.some(locked) ? LOCKED : undefined;
    const pair = [...sides].sort().join();
    if (found.some((o) => o !== j && o.cut === cut && [...o.sides].sort().join() === pair)) not ??= ACROSS;
    if (changed.some((c) => c.n > cut.n && two.some((k) => under(k, c.at)))) not ??= CHANGED;
    for (const c of cuts) {
      if (!under(c.at, root)) continue;
      const left = c.made.filter((m) => two.some((k) => side(c, k) === m));
      if (c === cut) { const pieces = c.made.filter((m) => !left.includes(m)); if (pieces.length) stays.push({ at: c.at, pieces, left }); continue; }
      if (left.length > 1) not ??= ACROSS;
      // Cut inside a part that stays off anyway: nothing of it lies here.
      else if (left.length) stays.push({ at: c.at, pieces: c.made.filter((m) => m !== left[0]), left });
    }
    return { cut, two, sides, root, stays, ...(not && { not }) };
  });
}

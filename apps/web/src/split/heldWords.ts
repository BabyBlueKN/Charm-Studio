/** Why a part is held as it is, in plain words, and what changes when the model gets another size (`howHeld` in packages/mesh). */
import { splitterDefaults } from '@charm-studio/defaults';
import { howHeld, sizedBy } from '@charm-studio/mesh/howHeld';
import type { Joined } from './model';

type Joint = Pick<Joined['joints'][number], 'between' | 'size' | 'why' | 'pegs' | 'built'>;
const LIGHT_G = splitterDefaults.heldBy.lightG;
const weight = (g: number): string => (g < LIGHT_G ? 'light' : `${g < 100 ? +g.toFixed(0) : Math.round(g / 10) * 10} g`);
/** `len`: a length in words. `own`: it sits in a seat of its own that came with the cut, `flat`: a flat one, `ball`: an eye made into a ball. */
export function whyHeld(j: Joint, len: (mm: number, digits?: number) => string, own: 'flat' | 'taper' | 'ball' | null = null): string | null {
  const s = j.size;
  if (!s) return null;
  const is = `${len(s.acrossMm, 0)} wide, ${weight(s.grams)}`, held = j.built ? (j.built.kind === 'taper' ? 'a side that slides in' : j.built.count > 1 ? `${j.built.count} pins` : j.built.kind === 'pin' ? 'a pin' : 'a peg') : j.pegs ? (j.pegs > 1 ? `${j.pegs} pegs` : 'a peg') : own === 'taper' ? 'a side of its own that slides in' : own === 'ball' ? 'a ball in a hollow of its own' : null;
  if (s.flat) return held ? `${is}: small enough to glue, and it has ${held}.` : `${is}: flat and glued.`;
  if (j.why === 'plain' && !held) return `${is}: a flat face, glued. Holes for loose pegs can be added.`;
  const why = { large: 'too wide for glue alone', heavy: 'too heavy for glue alone', 'stands-out': 'it stands out far for its width', 'little-face': 'little of it touches the other part', much: 'a large share of the model' }[s.why as 'large'];
  return held ? `${is}: ${why}, so it has ${held}.` : own === 'flat' ? `${is}: flat and glued.` : `${is}: ${why}, but it has no connector of its own here.`;
}
/** The parts that would be held in another way when the model is `k` times as large. Those chosen by hand (`hand`) stay as they are. */
export function heldOtherwise(joints: readonly Joint[], k: number, hand: (j: Joint) => boolean = () => false): { part: string; flat: boolean }[] {
  const out = new Map<string, boolean>();
  for (const j of joints) {
    if (!j.size || j.why === 'plain' || hand(j)) continue;
    const then = howHeld(sizedBy(j.size, k), splitterDefaults.heldBy).flat;
    if (then !== j.size.flat) out.set(j.size.key, then);
  }
  return [...out].map(([part, flat]) => ({ part, flat }));
}

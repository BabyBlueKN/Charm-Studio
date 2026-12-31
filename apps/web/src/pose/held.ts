/** What the tool Pose says when a limb cannot move alone (docs/design/POSE_TOOL.md). It names what holds it by its color: whether that is a dress or trousers nobody can tell from the shape for sure. */
import { colourWord } from '../split/figure';
import type { HeldBy } from './pose.worker';

/** `pulls`: it moves all the same, and the skin there with it. */
export function heldWords(held: HeldBy | null, pulls = false): string {
  if (pulls) return `${held?.limb ? 'This is joined to another arm or leg' : `This has grown to ${named(held)}`}, so the skin there is pulled along. Small turns look best.`;
  if (!held) return 'This has grown together with something else, so it cannot move alone. An arm can be freed from a dress, but two hands that are joined stay together.';
  if (held.limb) return 'What you clicked is joined to another arm or leg, so it cannot move alone. The orange ring shows where.';
  return `What you clicked has grown to ${named(held)}, so it cannot move alone. The orange ring shows where.`;
}
function named(held: HeldBy | null): string {
  const hex = held?.hex, word = hex && colourWord([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]).toLowerCase();
  return `${word ? `the ${word} part` : 'what is'} beside it`;
}

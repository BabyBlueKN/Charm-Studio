/** What the tool Pose says when a limb cannot move alone (docs/design/POSE_TOOL.md). It names what holds it by its color: whether that is a dress or trousers nobody can tell from the shape for sure. */
import { colourWord } from '../split/figure';
import type { HeldBy } from './pose.worker';

export function heldWords(held: HeldBy | null): string {
  if (!held) return 'This has grown together with something else, so it cannot move alone. An arm can be freed from a dress, but two hands that are joined stay together.';
  if (held.limb) return 'What you clicked is joined to another arm or leg, so it cannot move alone. The orange ring shows where.';
  const { hex } = held, word = hex && colourWord([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]).toLowerCase();
  return `What you clicked has grown to ${word ? `the ${word} part` : 'what is'} beside it, so it cannot move alone. The orange ring shows where.`;
}

/** What the tool Pose says when a limb cannot move alone (docs/design/POSE_TOOL.md). It names what holds it by its color: whether that is a dress or trousers nobody can tell from the shape for sure. */
import { colourWord } from '../split/figure';
import type { HeldBy, LeftPieces } from './pose.worker';

/** `pulls`: it moves all the same, and the skin there with it. */
export function heldWords(held: HeldBy | null, pulls = false): string {
  if (pulls) return `This has grown to ${named(held)}, so the skin there is pulled along. Small turns look best.`;
  if (!held) return 'This has grown together with something else, so it cannot move alone. An arm can be freed from a dress, but two hands that are joined stay together.';
  if (held.limb) return 'What you clicked is joined to another arm or leg, so it cannot move alone. The orange ring shows where.';
  return `What you clicked has grown to ${named(held)}, so it cannot move alone. The orange ring shows where.`;
}
function named(held: HeldBy | null): string {
  const word = wordOf(held?.hex ?? null);
  return `${word ? `the ${word} part` : 'what is'} beside it`;
}
const wordOf = (hex: string | null): string | null => hex && colourWord([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]).toLowerCase();

/** More than a handful are crumbs: their number helps nobody. */
const FEW = 5;
/** Loose pieces beside the limb that stay although they may belong to it. */
export function leftWords({ count, hex }: LeftPieces): string {
  const word = wordOf(hex);
  if (count > FEW) return 'Some loose pieces beside it stay where they are.';
  return count === 1 ? `A loose ${word ? `${word} ` : ''}piece beside it stays where it is.` : `${count} loose pieces beside it stay where they are.`;
}

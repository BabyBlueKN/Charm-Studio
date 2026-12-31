/**
 * Where the seam of a shell lies, a choice in the plan of Split it for me (CX-42): in the groove where its rim meets the body, or on the
 * line where the rim is widest, so that what curls under stays on the body and support touches less of what shows. In the groove unless
 * chosen otherwise (owner: a ring lies in a groove or hem that is already there). A cut keeps the line it was made along, so a split
 * saved before opens with its seam as it was.
 */
import type { PlanItemData } from './worker';
import { cm2, HARDLY_MM2 } from './layWords';

export type ShellSeam = 'groove' | 'rim';
type Item = Pick<PlanItemData, 'edge' | 'widest' | 'object'> & { shellSeam?: ShellSeam };
type Edge = NonNullable<PlanItemData['edge']>;

/** The seam a part of the plan has now; null when there is nothing to choose. */
export const seamOf = (i: Item): ShellSeam | null => (i.edge && i.widest ? (i.shellSeam ?? 'groove') : null);
/** A line through a groove with those to try after it when it cannot be cut. */
export const withOthers = (e: Edge): Edge[] => [e, ...(e.others ?? []).map((loop, k, all) => ({ ...e, loop, others: all.slice(k + 1) }))];
/** The lines its cut is tried along, in turn: the one chosen, and the groove when the cut cannot be made on the rim. */
export function seamLines(i: Item): Edge[] {
  if (!i.edge) return [];
  return seamOf(i) === 'rim' ? [{ ...i.edge, others: undefined, loop: i.widest!.loop, way: i.widest!.way, offMm: i.widest!.offMm }, i.edge] : [i.edge];
}
/** What comes off with the seam chosen, as it is coloured on the model. */
export const seamObject = (i: Item): string => (seamOf(i) === 'rim' ? i.widest!.object : i.object);

/** `bodyColours`: the main colours of the body, 0 when both seams leave the same or it is not known. */
export interface SeamOption { seam: ShellSeam; name: string; marksMm2: number; bodyColours: number }
/** Both seams with what differs, the usual one first; none when there is nothing to choose. */
export function seamOptions(i: Item): SeamOption[] {
  const w = i.edge && i.widest;
  if (!w) return [];
  const [a, b] = w.bodyColours, colours = a === b ? [0, 0] : [a, b];
  return [
    { seam: 'groove', name: 'Seam in the groove (hardest to see)', marksMm2: w.marksMm2[0], bodyColours: colours[0]! },
    { seam: 'rim', name: 'Seam on the rim (fewest support marks)', marksMm2: w.marksMm2[1], bodyColours: colours[1]! },
  ];
}
/** What a seam means for the print, in plain words. Estimates. */
export const seamHint = (o: SeamOption): string => `${o.marksMm2 < HARDLY_MM2 ? 'Support hardly touches what shows' : `Support touches about ${cm2(o.marksMm2)} that shows`}. ${o.bodyColours > 0 ? `The body has ${o.bodyColours} main ${o.bodyColours === 1 ? 'colour' : 'colours'}.` : ''}`.trim();

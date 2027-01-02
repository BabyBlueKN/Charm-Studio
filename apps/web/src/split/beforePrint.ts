/**
 * "Check before printing" in the 3D Splitter (CX-49): what the check of the parts found, in plain words. Pure, so it is tested without a
 * browser; the check itself runs in the model's worker. Its findings are estimates from the shape: nothing here says that a figure will
 * print well, also not when nothing was found.
 */
import { magnetName, type PartsCheckStage } from '@charm-studio/mesh';
import { plural } from '../state/wording';
import type { PartsFault, RoomStage } from './worker';

/** How far it is, for the line under the model. */
export function checkStage({ what, done, of }: PartsCheckStage | RoomStage): string {
  if (what === 'ragged' || what === 'leftover') return 'Checking cut edges…';
  return what === 'room' ? `Making room behind the seams… ${Math.min(of, done + 1)} of ${of}` : what === 'thin' ? `Looking for thin walls… ${Math.floor((100 * done) / (of || 1))} %` : what === 'overlap' ? 'Looking for parts that run into each other…' : 'Trying to put the parts together…';
}

export interface Verdict { tone: 'ok' | 'warn' | 'fail'; text: string }
/** Never more than that nothing was found: the check cannot know that it will print well. */
export function verdictWords(faults: readonly Pick<PartsFault, 'kind'>[], parts: number): Verdict {
  if (!faults.length) return { tone: 'ok', text: `Nothing found in ${plural(parts, 'part')}` };
  return { tone: faults.some((f) => f.kind === 'overlap' || f.kind === 'stuck') ? 'fail' : 'warn', text: `${plural(faults.length, 'place')} to look at` };
}

/** What was looked for: said when nothing was found, so that it is clear what that covers. `colors`: the parts have several, and pieces of another one were looked for. */
export const lookedFor = (nozzleMm: number, magnets = false, colors = false): string => `Looked for walls thinner than a ${nozzleMm} mm nozzle, parts that run into each other, seams that stay open, ragged edges, ${colors ? 'small pieces of another color left by a cut, ' : ''}${magnets ? 'parts that cannot be pushed into place, and pockets for magnets with too little around them or too wide a roof' : 'and parts that cannot be pushed into place'}.`;
export const ESTIMATE = 'These are estimates from the shape, not a test print. Parts are moved without turning them, so a part may still go in at an angle. How tight they fit, how strong they are and the support they need are not checked.';

export interface FaultWords { tag: string; tone: 'error' | 'warn'; title: string; what: string; fix: string }
/** `name`: of a part, by its key. `len`: a length as it is shown on screen. The nozzle stays in mm, as nozzles are sold. */
export function faultWords(f: Pick<PartsFault, 'kind' | 'part' | 'other' | 'blocker' | 'pegs' | 'away' | 'flake' | 'joint' | 'flat' | 'magnet' | 'mm' | 'message'>, name: (key: string) => string, len: (mm: number, decimals?: number) => string, nozzleMm: number): FaultWords {
  const part = name(f.part), other = f.other === undefined ? 'another part' : name(f.other);
  if (f.kind === 'cut') return { tag: 'Cut edge', tone: 'warn', title: part, what: f.message!, fix: 'Look at the marked spot before printing.' };
  if (f.kind === 'ragged') return { tag: 'Ragged seam', tone: 'warn', title: part, what: 'The cut edge zigzags here.', fix: f.flat ? 'Undo the cut and move the plane a little, or draw a line along the edge.' : 'Undo the cut and draw a smoother line here.' };
  if (f.kind === 'long-seam') return { tag: 'Seam not checked closely', tone: 'warn', title: part, what: 'This seam is too long to check closely. Ragged spots may have been missed.', fix: 'Turn the model and look along this edge before you print.' };
  if (f.kind === 'leftover') return { tag: 'Piece left behind', tone: 'warn', title: part, what: 'A tiny piece of another color may break off here.', fix: 'Undo the cut and move the line around this piece.' };
  if (f.kind === 'thin' && f.flake) {
    // Something to look at, not a fault: the part fits and prints without it.
    return { tag: 'Thin edge', tone: 'warn', title: part, what: `The edge here is thinner than ${len(0.1, 1)}. It may come out a little open, or as a loose fin.`, fix: 'Look at it in your printing program. A fin comes off with a fingernail.' };
  }
  if (f.kind === 'thin' && f.joint) return { tag: 'Thin wall at a joint', tone: 'warn', title: part, what: `Only about ${len(f.mm, 2)} is left behind the joint here. It may break.`, fix: 'Undo this cut and make the joint less deep, or put it on the other part.' };
  if (f.kind === 'thin') {
    return {
      tag: 'Too thin to print', tone: 'warn', title: part, what: `The wall here is ${f.mm < 0.05 ? `thinner than ${len(0.05, 2)}` : `about ${len(f.mm, 2)} thick`}. A ${nozzleMm} mm nozzle may leave it out.`,
      fix: 'Try: a taller figure, or another connector for this part.',
    };
  }
  if (f.kind === 'pocket-wall' || f.kind === 'pocket-roof') {
    const pocket = `the pocket for the ${f.magnet ? magnetName(f.magnet) : ''} magnet toward ${other}`;
    return f.kind === 'pocket-wall'
      ? { tag: 'Thin wall at a magnet', tone: 'warn', title: part, what: `Only about ${len(f.mm, 2)} of material is left at ${pocket}. It may break through.`, fix: 'Try: a smaller magnet, or a thicker wall if this part is hollow.' }
      : { tag: 'Wide roof over a magnet', tone: 'warn', title: part, what: `As this part is printed, ${pocket} has a level roof ${len(f.mm, 1)} wide. Printed in the air, it may sag, and the magnet does not go all the way in.`, fix: 'Try: a smaller magnet, or let your printing program put support there and take it out before you glue.' };
  }
  if (f.kind === 'overlap') {
    return { tag: 'In each other', tone: 'error', title: `${part} and ${other}`, what: `They run into each other by about ${len(f.mm, 1)}, so they do not fit together.`, fix: 'Try: undo this cut and make it again, or choose another connector.' };
  }
  if (f.kind === 'inside-first') {
    return { tag: 'Seam stays open', tone: 'warn', title: `${part} on ${other}`, what: `They touch inside first: the seam you see would stay open by about ${len(f.mm, 2)}.`, fix: 'Try: undo this cut and make it again, or sand the hidden face a little.' };
  }
  if (f.pegs) return { tag: 'Does not go in', tone: 'error', title: `${part} into ${other}`, what: `${part} cannot be pushed into ${other}: its pegs or pins do not all point the same way.`, fix: 'Try: choose None for one of its joints under “Connectors”.' };
  if (f.away) return {
    tag: 'Does not go in', tone: 'error', title: `${part} into ${other}`,
    what: `${part} cannot get to its place: ${f.blocker === undefined ? `another piece of ${other}` : name(f.blocker)} is in the way on every side.`,
    fix: `Try: cut off ${f.blocker === undefined ? 'the marked piece' : 'what is in the way'} as well, or leave the two in one piece.`,
  };
  return {
    tag: 'Does not go in', tone: 'error', title: `${part} into ${other}`,
    what: `${part} cannot be pushed straight into ${other}: ${f.blocker === undefined ? `the shape of ${other}` : name(f.blocker)} is in the way.`,
    fix: 'Try: undo this cut and leave the two in one piece, or cut along another line.',
  };
}

/** Count actual places, even when several share a row. A feather edge alone is advisory. */
export function checkSummary(faults: readonly Pick<PartsFault, 'kind' | 'flake'>[]): string {
  const count = faults.filter((f) => !f.flake).length;
  return count ? count === 1 ? '1 place needs a look' : count + ' places need a look' : 'No fit problems found';
}

/** Keep the worker's place ids. Start each row at the deepest clash, widest roof or thinnest wall. */
export function groupedFaults(faults: readonly Pick<PartsFault, 'kind' | 'part' | 'flake' | 'mm'>[]): number[][] {
  const groups = new Map<string, number[]>();
  const order = ['stuck', 'overlap', 'inside-first', 'pocket-wall', 'pocket-roof', 'thin', 'cut', 'leftover', 'ragged', 'long-seam', 'flake'];
  const rank = (i: number) => order.indexOf(faults[i]!.flake ? 'flake' : faults[i]!.kind);
  const severity = (i: number) => {
    const f = faults[i]!;
    return f.kind === 'thin' || f.kind === 'pocket-wall' || f.kind === 'leftover' ? -f.mm : f.mm;
  };
  const worst = (a: number, b: number) => rank(a) - rank(b) || severity(b) - severity(a);
  for (const i of faults.map((_, i) => i).sort(worst)) {
    const f = faults[i]!, key = f.kind + ':' + (f.kind === 'cut' ? i : f.part);
    const group = groups.get(key);
    if (group) group.push(i);
    else groups.set(key, [i]);
  }
  return [...groups.values()];
}

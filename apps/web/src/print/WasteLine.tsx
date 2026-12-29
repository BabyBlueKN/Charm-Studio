/** One line under the orders: what the changes of color cost, and what most of that is for; the rest behind its "?" (W-70d). */
import { lessChangingDefaults as D } from '@charm-studio/defaults';
import type { PrintCost } from '../export/shownPart';
import { useLengths } from '../state/units';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { aboutTime } from './costs';
import { aboutChanges, plain, takes } from './savings';

/** So many parts are named behind the "?". */
const NAMED = 6;
/** Null: nothing changes, or it is not known what it costs. `nameOf`: of a part by its place among the held ones. */
export function wasteWords(cost: PrintCost | undefined, nameOf: (part: number) => string, mm: (v: number) => string): { line: string; parts: string[] } | null {
  if (!cost || 'problem' in cost || !cost.changes || !cost.waste) return null;
  const { waste: w, changes, seconds, grams } = cost, first = w.parts[0]!, lost = { seconds: seconds * w.time, grams: grams * w.weight }, n = aboutChanges(changes);
  const band = w.band && `${mm(w.band.from)} to ${mm(w.band.to)} up`, one = w.parts.length === 1;
  // Of one part alone there is only the height to name; where none stands out, no height is that of all.
  const most = one ? band && `mostly ${band}` : first.share >= D.most ? `mostly for ${nameOf(first.part)}${band ? `, ${band}` : ''}` : `spread over ${w.parts.length} parts`;
  return {
    line: `About ${n} color ${n === 1 ? 'change costs' : 'changes cost'} ${takes(lost)}${most ? `, ${most}` : ''}.`,
    parts: one ? [] : [...w.parts.slice(0, NAMED).map((p) => `${nameOf(p.part)}: about ${aboutChanges(Math.max(1, p.changes))} ${p.changes < 1.5 ? 'change' : 'changes'}, ${plain(aboutTime(p.share * lost.seconds))}.`), ...(w.parts.length > NAMED ? [`${w.parts.length - NAMED} more need fewer.`] : [])],
  };
}
export function WasteLine({ cost, nameOf }: { cost: PrintCost | undefined; nameOf: (part: number) => string }) {
  const L = useLengths(), words = wasteWords(cost, nameOf, (v) => L.len(v, 0));
  if (!words) return null;
  return (
    <p className="print-hint" data-testid="print-waste"><span role="status">{words.line}</span>{' '}<HelpMark name="What do the changes cost?" testId="print-waste-help">{helpLines(
      ...words.parts,
      words.line.includes(' up.') && 'The height is measured from the plate.',
      words.parts.length > 1 && 'A change on a layer that several parts share is divided among those that need it.',
      'This is what the print takes more than it would in one filament: the changes themselves, what is flushed, and the tower or the purge pieces.',
      'Worked out here. It stays "about" until a real print confirms it.',
    )}</HelpMark></p>
  );
}

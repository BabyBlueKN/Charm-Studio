/** Which parts go on the plates (owner, 2026-12-28): one click leaves out what is printed already, the loose pegs only when asked for, each part laid the best way up, and parts of other figures on the same plates. */
import { HelpMark, helpLines } from '../ui/HelpMark';
import { listed } from './HoldCheck';
import { Group } from './parts';

export interface ToPrint { key: string; name: string; done: boolean; hidden: boolean }
export function PartsToPrint({ parts, pegs, flat, others, disabled, onDone, onPegs, onFlat, onKeep, onSheet, onLose }: {
  parts: readonly ToPrint[]; /** Null: there are no loose pegs. */ pegs: boolean | null; /** Each part lies the best way up; null: that is chosen elsewhere. */ flat: boolean | null;
  /** Figures that wait to be printed together with this one. */ others: readonly { subject: string; name: string; parts: number }[]; disabled: boolean;
  onDone: (key: string, done: boolean) => void; onPegs: (on: boolean) => void; onFlat: (on: boolean) => void; /** Keeps the parts of this figure for the next one; null: not in this way of printing, or not ready yet. */ onKeep: (() => void) | null; /** Puts the parts into the list of several files. */ onSheet: (() => void) | null; onLose: (subject: string) => void;
}) {
  const left = parts.filter((p) => !p.done), out = parts.length - left.length;
  return (
    <Group title={out ? `Parts to print: ${left.length} of ${parts.length}` : 'Parts to print'} testId="print-parts" help={<HelpMark name="What goes on the plates?" testId="print-parts-help">{helpLines(
      'Untick a part that is printed already. The plates are made again without it.',
      'Loose pegs are printed only when you tick them. A piece of 1.75 mm filament can take the place of a round one of that size.',
      'The best way up is the one that needs the least support and marks the least of what shows.',
      'Keep these parts for the next figure: open another one, and both share their plates. A color that both have is one object.',
    )}</HelpMark>}>
      <ul className="print-parts">
        {parts.map((p) => <li key={p.key}><label className="check"><input type="checkbox" checked={!p.done} disabled={disabled || (!p.done && left.length === 1)} data-testid="print-part-on" onChange={(e) => onDone(p.key, !e.target.checked)} /> <span>{p.name}{p.hidden && !p.done && <><br /><small>Hidden in the view, still printed</small></>}</span></label></li>)}
      </ul>
      {pegs !== null && <label className="check"><input type="checkbox" checked={pegs} disabled={disabled} data-testid="print-pegs" onChange={(e) => onPegs(e.target.checked)} /> Print the loose pegs too</label>}
      {flat !== null && <label className="check"><input type="checkbox" checked={flat} disabled={disabled} data-testid="print-flat" onChange={(e) => onFlat(e.target.checked)} /> Lay each part the best way up</label>}
      {others.map((o) => <p key={o.subject} className="print-hint" data-testid="print-with">With {o.name}, {o.parts} {o.parts === 1 ? 'part' : 'parts'} <button type="button" className="link-btn" disabled={disabled} aria-label={`Print without ${listed([o.name])}`} onClick={() => onLose(o.subject)}>Remove</button></p>)}
      {onSheet && <button type="button" className="link-btn print-fit" disabled={disabled} data-testid="print-to-sheet" onClick={onSheet}>Print together with other files</button>}
      {onKeep && <button type="button" className="link-btn print-fit" disabled={disabled} data-testid="print-keep" onClick={onKeep}>Print together with another figure</button>}
    </Group>
  );
}

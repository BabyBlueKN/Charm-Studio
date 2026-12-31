/** One press for as few plates and filament changes as can be, with what it takes before and after, and one Undo (W-83 c). */
import type { PrintCost } from '../export/shownPart';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { costGrams, costTime } from './costs';
import { isFewer } from './fewest';

const Row = ({ name, cost }: { name: string; cost: PrintCost | null }) => {
  const c = cost && !('problem' in cost) ? cost : null;
  return <tr><th scope="row">{name}</th>{c ? <><td>{c.plates}</td><td>{c.changes}</td><td>{costTime(c)}</td><td>{costGrams(c)}</td></> : <td colSpan={4}>Does not fit</td>}</tr>;
};
export function FewestButton({ now, then, words, done, small, disabled, onTake, onUndo, onSmall }: {
  /** What the plates take as they are; null: being laid out. */ now: PrintCost | null; /** What they would take. */ then: PrintCost | undefined; /** Shades that go together. */ words: readonly string[];
  /** It was pressed: what they took before, and which shades went together. */ done: { cost: PrintCost | null; words: readonly string[] } | null;
  /** How many small parts would come out sharper with a finer nozzle, and that nozzle. */ small: { parts: number; nozzleMm: number } | null;
  disabled: boolean; onTake: () => void; onUndo: () => void; onSmall: () => void;
}) {
  const worth = done ? null : isFewer(then, now ?? undefined), shown = done ? { before: done.cost, after: now, first: 'Before', second: 'Now' } : worth ? { before: now, after: then ?? null, first: 'Now', second: 'Then' } : null, said = done ? done.words : worth ? words : [];
  return (
    <div className="fewest" data-testid="fewest" data-known={done ? !!now : worth !== null}>
      <div className="fewest-top">
        {worth !== false && !done ? <button type="button" className="btn" disabled={disabled || !worth} data-testid="fewest-take" onClick={onTake}>Fewest plates and filament changes</button>
          : <p role="status" data-testid="fewest-said">{done ? <>Fewest plates and changes. <button type="button" className="link-btn" disabled={disabled} data-testid="arrange-undo" onClick={onUndo}>Undo</button></> : 'Already the fewest plates and changes.'}</p>}
        <HelpMark name="What does it do?" testId="fewest-help">{helpLines('All parts of one filament on a plate are printed as one, the lowest first and the tallest last.', 'Shades of different files that look alike print in one filament. Two shades of one file stay as they are.', 'Parts that you hold stay where they are.')}</HelpMark>
      </div>
      {shown && (shown.after || done) && <table data-testid="fewest-costs"><thead><tr><td /><th scope="col">Plates</th><th scope="col">Changes</th><th scope="col">Time</th><th scope="col">Filament</th></tr></thead><tbody>{shown.before && <Row name={shown.first} cost={shown.before} />}{shown.after ? <Row name={shown.second} cost={shown.after} /> : <tr><th scope="row">{shown.second}</th><td colSpan={4}>Laying out…</td></tr>}</tbody></table>}
      {said.map((t) => <p key={t} className="print-hint" data-testid="fewest-shade">{t}</p>)}
      {done && small && <p className="print-hint" data-testid="fewest-small">{small.parts === 1 ? 'One small part comes' : `${small.parts} small parts come`} out sharper with the {small.nozzleMm} mm nozzle. <button type="button" className="link-btn" disabled={disabled} data-testid="fewest-small-take" onClick={onSmall}>Small parts together</button></p>}
    </div>
  );
}

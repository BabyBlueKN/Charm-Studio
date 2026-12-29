/** Beside the orders: another order, or another way up for one part, that saves changes of color, with one button for each (W-70d). */
import { HelpMark } from '../ui/HelpMark';
import { savedWords, type Saved } from './savings';

export interface LessRow { id: string; title: string; saved: Saved; button: string; label: string; help: string; use: () => void }
export function LessChanging({ rows, disabled }: { rows: readonly LessRow[]; disabled: boolean }) {
  if (!rows.length) return null;
  return (
    <section className="print-alike" aria-label="Fewer changes of color" data-testid="print-less">
      {rows.map((r) => (
        <div key={r.id} className="alike-row" data-testid={`less-${r.id}`}>
          <p><strong>{r.title}</strong> <span role="status">{savedWords(r.saved)}</span></p>
          <button type="button" className="btn" disabled={disabled} aria-label={r.label} data-testid={`less-use-${r.id}`} onClick={r.use}>{r.button}</button>
          <HelpMark what={r.title.replace(/\.$/, '')}>{r.help}</HelpMark>
        </div>
      ))}
    </section>
  );
}

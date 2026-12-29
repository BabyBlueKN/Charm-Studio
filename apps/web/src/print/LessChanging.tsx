/** What saves changes of color or time, with the figures before and after and one button for each; and what was chosen here, with its way back (W-70d). At most `most` rows are open, the first ones; the others are folded. Nothing is done by itself. */
import { lessChangingDefaults } from '@charm-studio/defaults';
import { HelpMark } from '../ui/HelpMark';
import { savedWords, type Saved } from './savings';

export interface LessRow { id: string; title: string; saved: Saved; button: string; label: string; help: string; use: () => void }
export interface DoneRow { id: string; text: string; undo: () => void }
export function LessChanging({ rows, done = [], disabled, label = 'Fewer changes of color', testId = 'print-less', most = lessChangingDefaults.shown }: { rows: readonly LessRow[]; done?: readonly DoneRow[]; disabled: boolean; label?: string; testId?: string; most?: number }) {
  if (!rows.length && !done.length) return null;
  const open = rows.slice(0, most), folded = rows.slice(most), rowOf = (r: LessRow) => (
    <div key={r.id} className="alike-row" data-testid={`less-${r.id}`}>
      <p><strong>{r.title}</strong> <span role="status">{savedWords(r.saved)}</span></p>
      <button type="button" className="btn" disabled={disabled} aria-label={r.label} data-testid={`less-use-${r.id}`} onClick={r.use}>{r.button}</button>
      <HelpMark what={r.title.replace(/\.$/, '')}>{r.help}</HelpMark>
    </div>
  );
  return (
    <section className="print-alike" aria-label={label} data-testid={testId}>
      {open.map(rowOf)}
      {folded.length > 0 && <details className="less-more" data-testid={`${testId}-more`}><summary>{open.length ? `${folded.length} more ${folded.length === 1 ? 'way' : 'ways'} to save` : `${folded.length} ${folded.length === 1 ? 'way' : 'ways'} to save changes`}</summary>{folded.map(rowOf)}</details>}
      {done.map((d) => (
        <div key={d.id} className="alike-row" data-testid={`less-done-${d.id}`}>
          <p role="status">{d.text}</p>
          <button type="button" className="link-btn" disabled={disabled} aria-label={`Undo: ${d.text}`} data-testid={`less-undo-${d.id}`} onClick={d.undo}>Undo</button>
        </div>
      ))}
    </section>
  );
}

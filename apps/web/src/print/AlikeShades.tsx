/** Under the colours: shades that look alike, to print as one filament, and those that are, each with its own way back. */
import { HelpMark } from '../ui/HelpMark';
import { undoAlike, type Alike } from '../split/inkChoice';

export interface AlikeRow { key: string; from: string; into: string; hexes: readonly [string, string]; /** Null: being worked out. */ saving: string | null; use: () => void }
export function AlikeShades({ offers, done, disabled }: { offers: readonly AlikeRow[]; done: readonly Alike[]; disabled: boolean }) {
  if (!offers.length && !done.length) return null;
  return (
    <section className="print-alike" aria-label="Shades that look alike" data-testid="print-alike">
      {offers.map((o) => (
        <div key={o.key} className="alike-row" data-testid="alike-offer">
          <span className="print-dots" aria-hidden>{o.hexes.map((h, i) => <i key={i} style={{ background: h }} />)}</span>
          <p><strong>{o.from} looks like {o.into}.</strong> <span role="status">{o.saving ?? 'Working out what one filament saves…'}</span></p>
          <button type="button" className="btn" disabled={disabled || o.saving === null} aria-label={`Print ${o.from} in ${o.into}`} data-testid="alike-use" onClick={o.use}>Use one</button>
          <HelpMark what={`${o.from} and ${o.into}`}>Both are printed in {o.into}. They do not touch each other on the figure, so nothing runs together. You can undo it for this colour alone.</HelpMark>
        </div>
      ))}
      {done.map((a) => (
        <div key={a.hexes.join()} className="alike-row" data-testid="alike-done">
          <p>{a.from} is printed in {a.to}.</p>
          <button type="button" className="link-btn" disabled={disabled} aria-label={`Undo: print ${a.from} in its own filament again`} data-testid="alike-undo" onClick={() => undoAlike(a)}>Undo</button>
        </div>
      ))}
    </section>
  );
}

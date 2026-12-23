/**
 * The print settings of a Bambu Studio or OrcaSlicer file, in the window that opens it (W-26d): what they are, what
 * Charm Studio cannot use, the code in the file, and the choice to use them or open the shapes alone. Everything
 * from the file is shown as text.
 */
import type { FileSettingsView, Line } from '../printing/fromFile';

const Lines = ({ lines, testId }: { lines: readonly Line[]; testId?: string }) => (
  <dl className="file-lines" data-testid={testId}>
    {lines.map((l, i) => <div key={i}><dt>{l.label}</dt><dd>{l.text}</dd></div>)}
  </dl>
);
/** A short list is open at once; a long one says how long it is. */
const SHORT = 6;

export function FileSettings({ view, use, code, onCode }: {
  view: FileSettingsView; use: boolean; code: ReadonlySet<string>; onCode: (id: string, on: boolean) => void;
}) {
  const rest = [...view.quiet, ...view.unknown];
  return (
    <section className="file-settings" aria-labelledby="file-settings-title" data-testid="file-settings">
      <h3 id="file-settings-title">Print settings in this file</h3>
      {view.app && <p className="hint">Saved with {view.app}.</p>}
      <Lines lines={view.rows} testId="file-settings-rows" />
      {view.filaments.length > 0 && <h4>Filaments</h4>}
      {view.filaments.length > 0 && (
        <ol className="file-filaments" aria-label="Filaments" data-testid="file-filaments">
          {view.filaments.map((f, i) => (
            <li key={i}><span className="swatch" style={{ background: f.hex }} /> <span>{i + 1}. {f.text}{f.note && <span className="hint block">{f.note}</span>}</span></li>
          ))}
        </ol>
      )}
      {view.parts.length > 0 && <><h4>Only for some parts, plates or heights</h4><Lines lines={view.parts} testId="file-settings-parts" /></>}
      {view.more.length > 0 && (
        <details className="disclosure" data-testid="file-settings-more"><summary>More settings that differ from the standard ones ({view.more.length})</summary><Lines lines={view.more} /></details>
      )}
      {view.same.length > 0 && (
        <details className="disclosure"><summary>Other settings in the file, not marked as changed ({view.same.length})</summary><Lines lines={view.same} /></details>
      )}
      {(view.left.length > 0 || rest.length > 0) && (
        <details className="disclosure" open={view.left.length > 0 && view.left.length <= SHORT} data-testid="file-settings-left">
          <summary>{view.left.length ? `Charm Studio cannot use these (${view.left.length})` : 'What Charm Studio does not use'}</summary>
          <Lines lines={view.left} />
          {rest.length > 0 && (
            <details className="problem-details"><summary>{rest.length} more, not marked as changed</summary>
              {view.quiet.length > 0 && <p>Not the same as in the standard profile known here, which is used: {view.quiet.join('; ')}.</p>}
              {view.unknown.length > 0 && <p>Not in any profile known here, so the slicer decides: {view.unknown.join('; ')}.</p>}
            </details>
          )}
        </details>
      )}
      {view.code.length > 0 && (
        <div data-testid="file-code">
          <h4>Code in this file</h4>
          <p>Code tells the printer or the computer directly what to do. It is left out{view.usable && view.code.some((c) => c.canUse) ? ' unless you use the print settings and turn it on here. Do that only if you trust who made the file.' : '.'}</p>
          {view.code.map((c) => (
            <div key={c.id} className="file-code">
              {c.canUse && view.usable
                ? <label className="check"><input type="checkbox" disabled={!use} checked={use && code.has(c.id)} onChange={(e) => onCode(c.id, e.target.checked)} /> <span>{c.title}: {use && code.has(c.id) ? 'used' : 'left out'}</span></label>
                : <p>{c.title}: left out</p>}
              <p className="hint">{c.why}</p>
              <details className="problem-details"><summary>Show the code</summary><pre tabIndex={0} aria-label={c.title}>{c.text}</pre></details>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** What to open, beside the buttons: always in sight, however long the list of settings is. */
export function FileSettingsChoice({ use, onUse }: { use: boolean; onUse: (use: boolean) => void }) {
  return (
    <div role="radiogroup" aria-label="What to open" className="file-choice">
      <label className={`strategy ${use ? '' : 'on'}`}><input type="radio" name="file-settings" checked={!use} onChange={() => onUse(false)} data-testid="open-only-shapes" />
        <span><strong>Only the shapes</strong><span className="hint block">You choose the print settings yourself.</span></span></label>
      <label className={`strategy ${use ? 'on' : ''}`}><input type="radio" name="file-settings" checked={use} onChange={() => onUse(true)} data-testid="open-with-settings" />
        <span><strong>Shapes and print settings</strong><span className="hint block">You can stop using them later under Printing, Optimise.</span></span></label>
    </div>
  );
}

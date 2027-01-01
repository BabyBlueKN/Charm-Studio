/**
 * The two kinds of stamp as pictures of the cookie each one makes: lines pressed in, or lines that
 * stand up. Sellers use "emboss" and "deboss" both ways round, so simple mode shows the result.
 */
import type { StampMode } from '@charm-studio/document';
import { HelpMark, helpLines } from './HelpMark';

const HEART = 'M0,-9 C-5,-17 -18,-14 -17,-3 C-16,7 -5,13 0,18 C5,13 16,7 17,-3 C18,-14 5,-17 0,-9Z';

/** A cookie from above, lit from the top left: a groove is dark on that side, a ridge is light on it. */
function Cookie({ mode }: { mode: StampMode }) {
  const shade = mode === 'deboss' ? -1 : 1;
  return (
    <svg viewBox="-34 -34 68 68" className="stamp-type-picture" aria-hidden>
      <circle r={31} className="stc-dough" />
      <path d={HEART} transform={`translate(${shade * 1.5} ${shade * 1.5})`} className="stc-dark" />
      <path d={HEART} transform={`translate(${shade * -1.3} ${shade * -1.3})`} className="stc-light" />
      <path d={HEART} className={mode === 'deboss' ? 'stc-groove' : 'stc-ridge'} />
    </svg>
  );
}

const KINDS: { mode: StampMode; label: string; /** After the word "Lines". */ short: string; note: string }[] = [
  { mode: 'deboss', label: 'Lines go in', short: 'Go in', note: 'The usual choice for cookies' },
  { mode: 'emboss', label: 'Lines stand up', short: 'Stand up', note: 'Often used for fondant' },
];

/** `row`: one line of a panel, without the pictures; what each is for stands behind the "?". */
export function StampTypePicker({ value, onChange, disabled, testId, row }: { row?: boolean; value: StampMode; onChange: (m: StampMode) => void; disabled?: boolean; testId: string }) {
  const note = value === 'emboss' && <p className="hint" data-testid={`${testId}-note`}>Raised lines may be hard to see in cookie dough. We have not tried them in a real cookie yet.</p>;
  if (row) return (
    <>
      <div className="field inside-row">
        <span className="field-label">Lines <HelpMark what="Lines on the cookie">{helpLines(...KINDS.map((k) => `${k.label}: ${k.note[0]!.toLowerCase()}${k.note.slice(1)}.`))}</HelpMark></span>
        <div className="segmented" role="radiogroup" aria-label="Lines on the cookie" style={{ margin: 0 }}>
          {KINDS.map((k) => <button key={k.mode} type="button" role="radio" aria-checked={value === k.mode} className={value === k.mode ? 'on' : ''} disabled={disabled} data-testid={`${testId}-${k.mode}`} onClick={() => value !== k.mode && onChange(k.mode)}>{k.short}</button>)}
        </div>
      </div>
      {note}
    </>
  );
  return (
    <div className="stamp-types">
      <span className="field-label">On the cookie</span>
      <div className="stamp-type-choices" role="radiogroup" aria-label="On the cookie">
        {KINDS.map((k) => (
          <button key={k.mode} type="button" role="radio" aria-checked={value === k.mode} className={value === k.mode ? 'on' : ''} disabled={disabled} data-testid={`${testId}-${k.mode}`} onClick={() => { if (value !== k.mode) onChange(k.mode); }}>
            <Cookie mode={k.mode} />
            <b>{k.label}</b>
            <small>{k.note}</small>
          </button>
        ))}
      </div>
      {note}
    </div>
  );
}

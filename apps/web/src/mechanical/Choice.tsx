/** One of a few, as buttons in a row. */
export function Choice<T extends string | number>({ label, of, now, words, onPick, id, disabled }: { label: string; of: readonly T[]; now: T | null; words: (t: T) => string; onPick: (t: T) => void; id: string; disabled?: boolean }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {of.map((t) => <button key={t} type="button" className={now === t ? 'on' : ''} aria-pressed={now === t} disabled={disabled} data-testid={`${id}-${t}`} onClick={() => onPick(t)}>{words(t)}</button>)}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { evaluateExpression, fmt } from './expr';

interface Props {
  label: string;
  value: number | null;
  decimals?: number;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  disabled?: boolean;
  /** Return an error message to show instead of committing, or void on success. */
  onCommit: (v: number) => string | void;
  testId?: string;
}

/**
 * Precise numeric input. Accepts arithmetic ("20+0.5"), commits on Enter/blur, Esc reverts,
 * ArrowUp/Down step (Shift ×10). Invalid input is shown inline and never committed.
 */
/** Round-trip exact text for editing: what is stored is what is shown while focused. */
const exactText = (v: number | null) => v === null ? '' : String(v);
/** Remove binary float noise from arithmetic (0.1 + 0.2) without touching meaningful digits. */
const denoise = (v: number) => Number(v.toPrecision(15));

export function NumberField({ label, value, decimals, unit = 'mm', min, max, step = 1, integer, disabled, onCommit, testId }: Props) {
  const display = value === null ? '' : decimals === undefined ? fmt(value) : value.toFixed(decimals);
  const [text, setText] = useState(display);
  const [error, setError] = useState<string | null>(null);
  const focused = useRef(false);
  /** True only while the user has typed something not yet committed. */
  const draftDirty = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(display);
  }, [value, display]);

  const commitValue = (v: number): boolean => {
    if (integer && !Number.isInteger(v)) return setError('Enter a whole number'), false;
    if (min !== undefined && v < min) return setError(`Minimum is ${min}`), false;
    if (max !== undefined && v > max) return setError(`Maximum is ${max}`), false;
    draftDirty.current = false;
    if (value !== null && Math.abs(v - value) < 1e-12) {
      setError(null);
      setText(focused.current ? exactText(value) : display);
      return true;
    }
    const err = onCommit(v);
    if (err) return setError(err), false;
    setError(null);
    // Keep exactly what was committed in the field; rounding it here could re-commit later.
    setText(focused.current ? exactText(v) : fmt(v));
    return true;
  };

  const commit = (raw: string) => {
    if (!draftDirty.current) return;
    const v = evaluateExpression(raw);
    if (v === null) return setError('Enter a number or arithmetic expression');
    commitValue(v);
  };

  return (
    <label className={`field ${error ? 'field-error' : ''}`} title={error ?? undefined}>
      <span className="field-label">{label}</span>
      <span className="field-input">
        <input
          data-testid={testId}
          value={text}
          disabled={disabled}
          inputMode="decimal"
          spellCheck={false}
          onFocus={(e) => {
            focused.current = true;
            draftDirty.current = false;
            setText(exactText(value));
            const el = e.currentTarget;
            requestAnimationFrame(() => el.select());
          }}
          onBlur={() => {
            commit(text);
            focused.current = false;
            draftDirty.current = false;
            setText(display);
          }}
          onChange={(e) => {
            draftDirty.current = true;
            setText(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              commit(text);
              (e.target as HTMLInputElement).select();
            } else if (e.key === 'Escape') {
              // Discard the draft; the blur that follows has nothing to commit.
              draftDirty.current = false;
              setText(exactText(value));
              setError(null);
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              const base = evaluateExpression(text) ?? value ?? 0;
              const d = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
              commitValue(denoise(base + d));
            }
          }}
        />
        {unit && <span className="field-unit">{unit === 'deg' ? '°' : unit === 'count' ? '' : unit}</span>}
      </span>
      {error && <span className="field-message">{error}</span>}
    </label>
  );
}

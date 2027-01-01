import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { shownLimit, shownStep, toShown, toStored } from '../state/units';
import { useWorkspace } from '../state/workspace';
import { evaluateExpression, fmt } from './expr';
import { HelpMark } from './HelpMark';

interface Props {
  label: string;
  /** What it is, behind a "?" beside the label. */
  description?: string;
  value: number | null;
  decimals?: number;
  /** 'mm' (the usual) is a length: shown and typed in the unit chosen in Settings, given and committed in millimetres. */
  unit?: string;
  /** Printer sizes such as a layer height: millimetres whatever is chosen. */
  alwaysMm?: boolean;
  /** Leave the unit out where there is no room for it. */
  hideUnit?: boolean;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  disabled?: boolean;
  /** Return an error message to show instead of committing, or void on success. */
  onCommit: (v: number) => string | void;
  testId?: string;
  /** Ends of a slider beside the number, for the sizes people change most. Typing can go past them. */
  slider?: readonly [number, number];
  /** Called with the value while the slider is dragged, before it is committed. */
  onSlide?: (v: number) => void;
}

/**
 * Precise numeric input. Accepts arithmetic ("20+0.5") and percentages of the value ("120%"), commits on Enter/blur, Esc reverts,
 * ArrowUp/Down step (Shift ×10). Invalid input is shown inline and never committed.
 */
/** Remove binary float noise from arithmetic (0.1 + 0.2) without touching meaningful digits. */
const denoise = (v: number) => Number(v.toPrecision(15));

export function NumberField({ label, description, value: stored, decimals, unit = 'mm', alwaysMm, hideUnit, min, max, step: storedStep = 1, integer, disabled, onCommit, testId, slider, onSlide }: Props) {
  const units = useWorkspace((s) => s.units);
  const shownIn = unit === 'mm' && !alwaysMm ? units : 'mm';
  const inches = shownIn === 'in';
  // Everything below is in the unit on screen; only `commitValue` goes back to millimetres.
  const value = stored === null ? null : toShown(stored, shownIn);
  const step = shownStep(storedStep, shownIn);
  const exactText = (v: number | null) => v === null ? '' : inches ? fmt(v) : String(denoise(v));
  const display = value === null ? '' : decimals === undefined || inches ? fmt(value) : value.toFixed(decimals);
  const [text, setText] = useState(display);
  const [error, setError] = useState<string | null>(null);
  const focused = useRef(false);
  /** True only while the user has typed something not yet committed. */
  const draftDirty = useRef(false);

  // Before the page is drawn, not after: drawn later, the box shows the old number for a moment, and what is typed just then is added behind it.
  useLayoutEffect(() => {
    if (!focused.current) setText(display);
    // Changed by Undo while the field has the focus, and nothing was typed in it.
    else if (!draftDirty.current) setText(exactText(value));
  }, [value, display]); // eslint-disable-line react-hooks/exhaustive-deps -- exactText only depends on the unit, which has its own effect

  // Another unit: a number begun in the old one would now mean something else.
  useLayoutEffect(() => {
    draftDirty.current = false;
    setError(null);
    setText(display);
  }, [shownIn]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the unit changes, not on every new value

  const commitValue = (v: number): boolean => {
    if (integer && !Number.isInteger(v)) return setError('Enter a whole number'), false;
    // An inch is shown rounded: the number on screen always stands for the size that is stored, so
    // typing it again changes nothing.
    const same = value !== null && (exactText(v) === exactText(value) || (!inches && Math.abs(v - value) < 1e-12));
    const next = toStored(v, shownIn);
    if (!same && min !== undefined && next < min) return setError(`Minimum is ${shownLimit(min, shownIn, 'min')}`), false;
    if (!same && max !== undefined && next > max) return setError(`Maximum is ${shownLimit(max, shownIn, 'max')}`), false;
    draftDirty.current = false;
    if (same) {
      setError(null);
      setText(focused.current ? exactText(value) : display);
      return true;
    }
    const err = onCommit(next);
    if (err) return setError(err), false;
    setError(null);
    // Keep exactly what was committed in the field; rounding it here could re-commit later.
    setText(focused.current ? exactText(v) : fmt(v));
    return true;
  };

  const commit = (raw: string) => {
    if (!draftDirty.current) return;
    const v = evaluateExpression(raw, value);
    if (v === null) return setError('Type a number, like 65');
    commitValue(v);
  };

  const nudge = (steps: number) => commitValue(denoise((evaluateExpression(text, value) ?? value ?? 0) + steps * step));

  // Said by name: the label would also read the slider and its value.
  const spoken = [label, unit && !hideUnit && unit !== 'count' && (unit === 'deg' ? 'degrees' : inches ? 'in' : unit)].filter(Boolean).join(' ');
  return (
    <label className={`field ${error ? 'field-error' : ''}${slider ? ' has-slider' : ''}`} title={error ?? undefined}>
      <span className="field-label">{label}{description && <HelpMark what={label}>{description}</HelpMark>}</span>
      <span className="field-input">
        <input
          aria-label={spoken} aria-invalid={error ? true : undefined}
          aria-description={description} data-testid={testId}
          value={text} data-draft={draftDirty.current || undefined}
          disabled={disabled}
          inputMode="decimal"
          spellCheck={false}
          onFocus={(e) => {
            focused.current = true;
            draftDirty.current = false;
            setText(exactText(value));
            const el = e.currentTarget;
            requestAnimationFrame(() => { if (document.activeElement === el) el.select(); });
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
              nudge((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
            }
          }}
        />
        {unit && !hideUnit && <span className="field-unit">{unit === 'deg' ? '°' : unit === 'count' ? '' : inches ? 'in' : unit}</span>}
      </span>
      {/* After the input, so the label still belongs to it. */}
      {slider && value !== null && <Slider label={label} value={value} ends={[toShown(slider[0], shownIn), toShown(slider[1], shownIn)]} step={step} disabled={disabled} testId={testId} onDraw={(v) => { setText(fmt(v)); onSlide?.(toStored(v, shownIn)); }} onCommit={commitValue} onCancel={() => setText(display)} />}
      {error && <span className="field-message" role="alert">{error}</span>}
    </label>
  );
}

/**
 * The slider of a number: the box follows while it is dragged, and letting go commits once, so one
 * drag is one undo step. The ends stretch to include a value that was typed past them.
 */
function Slider({ label, value, ends, step, disabled, testId, onDraw, onCommit, onCancel }: {
  label: string; value: number; ends: readonly [number, number]; step: number; disabled?: boolean; testId?: string;
  onDraw: (v: number) => void; onCommit: (v: number) => boolean; onCancel: () => void;
}) {
  const el = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const last = useRef<number | null>(null);
  const shown = draft ?? value;
  // React's onChange is the browser's `input`; its own `change` event is the moment of letting go.
  const done = useRef<() => void>(() => undefined);
  done.current = () => {
    const v = last.current ?? Number(el.current!.value);
    last.current = null;
    setDraft(null);
    if (!onCommit(v)) onCancel();
  };
  useEffect(() => {
    const node = el.current!;
    const change = () => done.current();
    node.addEventListener('change', change);
    return () => node.removeEventListener('change', change);
  }, []);
  const min = Math.min(ends[0], value), max = Math.max(ends[1], value);
  return (
    <input ref={el} type="range" className="field-slider" aria-label={`${label}, slider`} data-testid={testId && `${testId}-slider`} min={min} max={max} step={draft === null && Math.abs(value / step - Math.round(value / step)) > 1e-6 ? 'any' : step} value={shown} disabled={disabled}
      style={{ '--fill': `${max > min ? ((shown - min) / (max - min)) * 100 : 0}%` } as React.CSSProperties}
      onChange={(e) => {
        // Round numbers, but never past an end: in inches the ends are not on a step.
        const v = Math.min(max, Math.max(min, Number((Math.round(Number(e.target.value) / step) * step).toPrecision(12))));
        last.current = v;
        setDraft(v);
        onDraw(v);
      }}
      onKeyDown={(e) => e.stopPropagation()} />
  );
}

/** Once per panel that has number boxes. */
export const NUMBER_HELP = 'Number boxes also take sums and percentages: 60 + 5, or 120%.';
export const NumberHint = () => <p className="hint number-hint">Typing numbers <HelpMark name="How can numbers be typed?">{NUMBER_HELP}</HelpMark></p>;

/** A slider for a part's own size: up to 100, or twice what it is now, within what is allowed. */
export const sliderEnds = (min: number | undefined, max: number | undefined, value: number): [number, number] => [Math.max(min ?? 0, 0), Math.min(max ?? Infinity, Math.max(100, Math.ceil(value * 2)))];

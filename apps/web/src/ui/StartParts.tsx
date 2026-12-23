/**
 * Shared parts of the pages where a cookie starts (W-16b): the cookie picture, the size choice, the
 * line that says what you get, and "More options". Presentation only: sizes, defaults and what is
 * built come from the pages and packages/defaults.
 */
import { useId, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import type { Region } from '@charm-studio/contours';
import { studioDefaults, textDefaults } from '@charm-studio/defaults';
import { defaultCutterSettings } from '@charm-studio/document';
import { showAllTools } from '../state/tabs';
import { handleLine } from './handleWords';
import { NumberField } from './NumberField';
import type { PlainNote } from './plainIssues';
import { useLengths } from '../state/units';

export interface SizeChoice { id: 'small' | 'medium' | 'large'; label: string; mm: number }
/** Friendly sizes. Medium is the standard's default, read from packages/defaults; small and large are only shortcuts. */
export const COOKIE_SIZES: readonly SizeChoice[] = [
  { id: 'small', label: 'Small', mm: 50 },
  { id: 'medium', label: 'Medium', mm: studioDefaults.stampFootprintMm },
  { id: 'large', label: 'Large', mm: 80 },
];
/** Height of a capital letter. */
export const LETTER_SIZES: readonly SizeChoice[] = [
  { id: 'small', label: 'Small', mm: 8 },
  { id: 'medium', label: 'Medium', mm: textDefaults.capHeightMm },
  { id: 'large', label: 'Large', mm: 14 },
];

export function SizePicker({ label, value, onChange, sizes = COOKIE_SIZES, min = 1, max = 2000, step = 1, testId, disabled, note }: {
  label: string; value: number; onChange: (mm: number) => void; sizes?: readonly SizeChoice[]; min?: number; max?: number; step?: number; testId: string; disabled?: boolean; note?: ReactNode;
}) {
  const L = useLengths();
  const id = useId();
  return (
    <div className="size-picker" role="group" aria-labelledby={id}>
      <span className="size-label" id={id}>{label}{note && <small>{note}</small>}</span>
      <div className="size-choices" role="radiogroup" aria-labelledby={id}>
        {sizes.map((s) => (
          <button key={s.id} type="button" role="radio" aria-checked={value === s.mm} className={value === s.mm ? 'on' : ''} disabled={disabled} onClick={() => onChange(s.mm)} data-testid={`${testId}-${s.id}`}>
            <b>{s.label}</b> <span>{L.len(s.mm)}</span>
          </button>
        ))}
      </div>
      <NumberField label="Exact size" value={value} unit="mm" min={min} max={max} step={step} disabled={disabled} testId={testId} onCommit={onChange} />
    </div>
  );
}

type Pt = readonly [number, number];
const ringPath = (r: readonly Pt[]) => r.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${(-y).toFixed(2)}`).join('') + 'Z';
export const regionsPath = (rs: readonly Region[]) => rs.map((g) => ringPath(g.outer) + g.holes.map(ringPath).join('')).join('');

export function boundsOfRegions(rs: readonly Region[]): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of rs) for (const [x, y] of g.outer) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x0 <= x1 ? { x0, y0, x1, y1 } : null;
}

/** How far the cutter's rim reaches outside the cookie, and how thick its edge is, for drawing it around a cookie. */
export const cutterRing = () => {
  const c = defaultCutterSettings();
  return { rim: c.baseWallMm + c.lipExtensionMm, edge: Math.max(c.cuttingEdgeMm, 0.8) };
};

/** The cookie as it comes out of the cutter: dough, the pressed picture, and the cutter around it. */
export function CookiePicture({ outline, art, cutter = true, label, testId, children }: { outline: readonly Region[]; art: readonly Region[]; cutter?: boolean; label: string; testId?: string; /** Marks over the picture, in its millimetres (y down). */ children?: ReactNode }) {
  const b = boundsOfRegions(outline.length ? outline : art);
  if (!b) return null;
  const { rim, edge } = cutterRing();
  const pad = cutter ? rim + 2 : 2;
  const d = regionsPath(outline);
  return (
    <svg className="cookie-picture" role="img" aria-label={label} data-testid={testId} viewBox={`${b.x0 - pad} ${-b.y1 - pad} ${b.x1 - b.x0 + 2 * pad} ${b.y1 - b.y0 + 2 * pad}`}>
      {cutter && d && <path d={d} className="cp-rim" strokeWidth={2 * rim} />}
      {d && <path d={d} className="cp-dough" />}
      {cutter && d && <path d={d} className="cp-edge" strokeWidth={edge} />}
      {art.length > 0 && <path d={regionsPath(art)} className="cp-art" />}
      {children}
    </svg>
  );
}

/** What the colours in the picture mean. */
export function CookieLegend({ cutter = true, stamp = true, children }: { cutter?: boolean; stamp?: boolean; children?: ReactNode }) {
  return (
    <p className="cookie-legend">
      <span><i className="key-cookie" /> Your cookie</span>
      {stamp && <span><i className="key-press" /> Pressed by the stamp</span>}
      {cutter && <span><i className="key-cutter" /> The cutter</span>}
      {children}
    </p>
  );
}

/** One line that says what the button makes, and honestly what has not been tried yet. */
export function YouGet({ cutter = true, stamp = true, later = 'You can change everything later.', hole, handle, lock }: { cutter?: boolean; later?: string; stamp?: boolean; hole: boolean; handle: boolean; lock: boolean }) {
  const parts = [cutter && 'a cutter', stamp && 'a stamp', stamp && handle && (!hole ? 'a flat handle' : lock ? 'a handle' : 'a push-on handle')].filter(Boolean) as string[];
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? 'nothing yet';
  return (
    <p className="you-get" data-testid="you-get">
      <span>You get {list}. {later}</span>
      {stamp && handleLine({ hole, handle, lock }) && <small>{handleLine({ hole, handle, lock })}</small>}
    </p>
  );
}

const ICON = { stop: CircleAlert, look: Info, fixed: CircleCheck } as const;

/** Findings in plain words, each with its fix when there is one; the engine's words under Details. */
export function PlainNotes({ notes, details, action, testId }: { notes: readonly PlainNote[]; details: readonly string[]; action?: (n: PlainNote) => ReactNode; testId: string }) {
  if (!notes.length && !details.length) return null;
  return (
    <div className="plain-notes" data-testid={testId}>
      {notes.length > 0 && (
        <ul>
          {notes.map((n) => {
            const Icon = ICON[n.tone];
            return (
              <li key={n.text} className={`plain-note note-${n.tone}`}>
                <Icon size={18} aria-hidden />
                <div>{n.text}{n.fix && action?.(n)}</div>
              </li>
            );
          })}
        </ul>
      )}
      {details.length > 0 && (
        <details className="note-details" data-testid={`${testId}-details`}>
          <summary>Details</summary>
          <ul>{details.map((d, i) => <li key={i}>{d}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

/** "More options" in simple mode: closed, short, and with the way to everything else. */
export function MoreOptions({ children, what }: { children: ReactNode; what: string }) {
  return (
    <details className="more-options disclosure" data-testid="more-options">
      <summary>More options</summary>
      <div className="more-body">
        {children}
        <p className="hint">{what} are in <button type="button" className="link-btn" onClick={showAllTools} data-testid="start-all-tools">All tools</button>.</p>
      </div>
    </details>
  );
}

/** Shown when a setting that simple mode hides is not at its usual value. */
export function HiddenSettings({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p className="hint hidden-settings" data-testid="hidden-settings">
      Some settings were changed in All tools and are still in use. <button type="button" className="link-btn" onClick={showAllTools}>Show them</button>
    </p>
  );
}


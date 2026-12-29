/** "Look at these" (W-65, slice 4): what may go wrong in the plate whose layers are shown, one line each, with a way to the place and, where there is one, a button that puts it right. */
import { useId, useState, type ReactNode } from 'react';
import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { lookDefaults } from '@charm-studio/defaults';
import type { ShownPlate } from '../printing/shownLayers';
import type { Place } from '../printing/lookFor';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { useLookFixes, type PostFix } from './lookFixes';
import { looksOf } from './looks';
import './look.css';

const ICON = { 3: CircleAlert, 2: TriangleAlert, 1: Info } as const, HOW = { 3: 'May spoil the print', 2: 'May spoil a place', 1: 'Worth knowing' } as const;

export function LookAtThese({ plate, own, subject, old, note, post, keyOf, others, onShow, titled = false }: {
  /** What it is in stands under its name already, as on the phone. */ titled?: boolean;
  plate: ShownPlate; /** Parts have support made here. */ own: boolean; subject: string; /** Something changed since. */ old: boolean;
  /** What fewer filaments would save, and what was put together: it belongs to what is thrown away. */ note?: ReactNode;
  /** A thin post beside a tip that may stay soft. */ post?: PostFix | undefined; /** The key of a part of a figure, by its number in the layers. */ keyOf?: ((part: string) => string | undefined) | undefined;
  /** The other plates that have something. */ others: readonly { name: string; count: number }[];
  onShow: (place: Place) => void;
}) {
  const id = useId(), rows = looksOf(plate, own), fixes = useLookFixes(subject, post, keyOf), [all, setAll] = useState(false), [at, setAt] = useState<{ plate: ShownPlate; key: string; place: number } | null>(null);
  const now = at?.plate === plate ? at : null, shown = all || rows.length <= lookDefaults.shown + 1 ? rows : rows.slice(0, lookDefaults.shown), waste = rows.some((r) => r.kind === 'waste');
  const show = (key: string, places: readonly Place[]): void => {
    const place = now?.key === key ? (now.place + 1) % places.length : 0;
    setAt({ plate, key, place });
    onShow(places[place]!);
  };
  const Title = titled ? 'p' : 'h2';
  return (
    <section className="print-group look" aria-labelledby={id} data-testid="look-at-these">
      <Title id={id} className={titled ? 'print-hint look-first' : undefined}>{titled ? 'What may go wrong, the worst first' : 'Look at these'} <HelpMark what="this list" testId="look-help">{helpLines('What may go wrong, the worst first: from Bambu Studio, and worked out here from the layers.', 'It is a calculation, not a print. It can miss something, and it can be wrong.', ...(own && plate.words.includes('floating') && plate.sinks ? ['Bambu Studio says that something floats. Support made here looks like that to it, so it is not in the list: look through the layers yourself.'] : []))}</HelpMark></Title>
      {!rows.length && <p className="print-fact" data-testid="look-nothing"><strong>Nothing found.</strong> This is a calculation, not a print.</p>}
      <ul>
        {shown.map((r) => {
          const Icon = ICON[r.grade], fix = old ? null : fixes(r, plate), on = now?.key === r.key;
          return (
            <li key={r.key} className={`look-row grade-${r.grade}${on ? ' on' : ''}`} data-testid="look-row" data-kind={r.kind}>
              <Icon role="img" aria-label={HOW[r.grade]} />
              <p>{r.line} <HelpMark name={`${r.line}: what does that mean?`} testId="look-why">{helpLines(...r.help)}</HelpMark></p>
              {r.places.length > 0 && <button type="button" className="link-btn" data-testid="look-show" aria-label={`Show me: ${r.line}${on && r.places.length > 1 ? `, place ${now.place + 1} of ${r.places.length}. Next` : ''}`} onClick={() => show(r.key, r.places)}>{on && r.places.length > 1 ? `Next (${now.place + 1} of ${r.places.length})` : 'Show me'}</button>}
              {r.kind === 'waste' && note}
              {fix && ('none' in fix ? <p className="print-hint" data-testid="look-none">{fix.none}</p> : <span className="look-fix"><button type="button" className="btn" data-testid="look-fix" onClick={fix.run}>{fix.label}</button>{fix.note && <span data-testid="look-cost">{fix.note}</span>}</span>)}
            </li>
          );
        })}
      </ul>
      {shown.length < rows.length && <button type="button" className="link-btn" data-testid="look-more" onClick={() => setAll(true)}>Show {rows.length - shown.length} more</button>}
      {!waste && note}
      {others.length > 0 && <p className="print-hint" data-testid="look-others">Also: {others.map((o) => `${o.name} (${o.count})`).join(', ')}</p>}
    </section>
  );
}

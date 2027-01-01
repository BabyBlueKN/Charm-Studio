/** "Use it for something": beside a whole figure in several colors, a pencil cup, a castle or a plant pot in place of the prime tower. On printers that change tools, where nothing is flushed. */
import { useId } from 'react';
import type { PieceShape, UsefulShape } from '@charm-studio/bambu3mf';
import type { PrintCost } from '../export/shownPart';
import { chooseTowerUse } from '../split/plates';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { costNote, moreNote } from './costs';
import { ShapePicture, USEFUL_WORDS } from './pieceShapes';

const TOWER = <><path d="M12 12h16v18H12z" /><path d="M12 18h16M12 24h16M12 12l5-5h16v18l-5 5M28 12l5-5" /></>;
/** `costs`: with each, and with the usual tower. `actual`: the piece shown, null for the usual tower, undefined while working. `contact`: why it cannot be now. */
export function TowerUse({ value, costs, actual, contact, disabled }: { value: UsefulShape | null; costs: Readonly<Partial<Record<UsefulShape | 'tower', PrintCost>>>; actual: PieceShape | null | undefined; contact: boolean; disabled: boolean }) {
  const id = useId(), now = contact ? null : value, usual = { id: null, name: 'Usual tower', text: 'To throw away', picture: TOWER }, some = USEFUL_WORDS.find((w) => w.id === now);
  const total = now && costNote(costs[now]);
  const fallback = some && actual === 'block' ? `The ${some.name.toLowerCase()} and the usual tower do not fit. A purge block will print instead.${total ? ` The plate takes ${total}.` : ''}` : null;
  return (
    <div className="print-shapes tower-use">
      <span><span id={id}>Use the tower for something</span><HelpMark name="What is this?" testId="tower-use-help">{helpLines(
        'After every change of color a little plastic goes onto a tower first, so that the colors do not mix in the figure. Something you can keep takes it just as well.',
        ...USEFUL_WORDS.map((w) => `${w.name}: ${w.after}`),
        'It is as tall as the last change of color. Its rings and stripes are the colors of the figure on that height. Not for food, and not for small children.',
        'It takes more filament and time than the usual tower. Not tried in print yet.',
      )}</HelpMark></span>
      <div role="radiogroup" aria-labelledby={id} data-testid="tower-use">
        {[usual, ...USEFUL_WORDS].map((w) => {
          const on = w.id === now, note = w.id && moreNote(costs[w.id], costs.tower);
          return (
            <button key={w.name} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} disabled={disabled || (contact && !!w.id)} className={`print-card${on ? ' on' : ''}`} data-testid={`tower-use-${w.id ?? 'tower'}`} onClick={() => chooseTowerUse(w.id)}>
              <ShapePicture of={w} /><strong>{w.name}</strong><span>{w.text}</span><span className="print-card-note" data-testid={`tower-use-${w.id ?? 'tower'}-note`}>{w.id ? note ?? '…' : 'Least filament'}</span>
            </button>
          );
        })}
      </div>
      {contact ? <p className="print-hint" data-testid="tower-use-contact">Contact layers of another filament need the usual tower.</p>
        : some && <p className="print-hint" role="status" data-testid="tower-use-said">{fallback ?? (actual === null ? `The ${some.name.toLowerCase()} does not fit here. The usual tower stays.` : 'Not tried in print yet.')}</p>}
    </div>
  );
}

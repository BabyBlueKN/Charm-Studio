/** "Print the parts": each order with what it takes, side by side, before one chooses (W-65, slice 7). */
import { useId } from 'react';
import type { PrintCost } from '../export/shownPart';
import type { Order } from '../split/plates';
import { useLengths } from '../state/units';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { costGrams, costTime } from './costs';
import { Segments } from './parts';

export type OrderId = 'layers' | 'normal' | 'plates' | 'plain';
export const ORDER_NAMES: Readonly<Record<OrderId, string>> = { layers: 'All together', normal: 'One after another', plates: 'One on each plate', plain: 'One colour each' };
const MEANS: Readonly<Record<OrderId, string>> = {
  layers: 'All parts of a plate grow at the same time, layer by layer. They share one tower that takes the first plastic after every change.',
  normal: 'A part is done before the next one starts. Each part that changes colour gets a purge piece beside it. If one fails, the others are already done or not yet begun.',
  plates: 'Every part that changes colour has a plate and a tower of its own. You start each plate yourself.',
  plain: 'Every part is printed in the one colour it has most of. No plate changes its filament.',
};
export const PIECES: readonly { id: Exclude<Order, 'layers' | 'plates'>; name: string }[] = [{ id: 'normal', name: 'Normal' }, { id: 'medium', name: 'Medium' }, { id: 'small', name: 'Small' }, { id: 'bare', name: 'None' }];
export const isTurns = (o: Order): o is Exclude<Order, 'layers' | 'plates'> => o !== 'layers' && o !== 'plates';

export function PrintOrders({ ids, value, costs, disabled, onChoose }: { ids: readonly OrderId[]; value: OrderId; /** Missing: it is being worked out. */ costs: Readonly<Partial<Record<OrderId, PrintCost>>>; disabled: boolean; onChoose: (id: OrderId) => void }) {
  const id = useId(), some = ids.map((o) => costs[o]), about = some.some((c) => c && !('problem' in c) && c.about);
  return (
    <div className="print-orders">
      <div className="print-orders-head">
        <span><span id={id}>Print the parts</span><HelpMark name="How do these differ?" testId="print-orders-help">{helpLines(
          ...ids.map((o) => { const c = costs[o]; return `${ORDER_NAMES[o]}: ${MEANS[o]}${c && 'problem' in c ? ` Not possible now: ${c.problem}` : c && c.binGrams >= 1 ? ` ${Math.round(c.binGrams)} g of it is thrown away.` : ''}`; }),
          about && '≈ is an estimate made here, up to a quarter off. "Show the layers" puts the figures of Bambu Studio in its place for the order that is chosen.',
        )}</HelpMark></span>
        <span aria-hidden>Changes</span><span aria-hidden>Time</span><span aria-hidden>Filament</span>
      </div>
      <div role="radiogroup" aria-labelledby={id} data-testid="print-order-choice" data-known={some.every(Boolean)}>
        {ids.map((o) => {
          const c = costs[o], ok = c && !('problem' in c) ? c : null, words = ok ? `${ok.changes || 'no'} ${ok.changes === 1 ? 'change' : 'changes'} of filament, ${costTime(ok).replace('≈', 'about')}, ${costGrams(ok).replace('≈', 'about')}` : c ? 'does not fit' : 'being worked out';
          return (
            <button key={o} type="button" role="radio" aria-checked={o === value} aria-label={`${ORDER_NAMES[o]}: ${words}`} tabIndex={o === value ? 0 : -1} disabled={disabled} className={`print-order${o === value ? ' on' : ''}`} data-testid={`print-order-${o}`} data-about={ok ? ok.about : undefined} onClick={() => onChoose(o)}>
              <strong>{ORDER_NAMES[o]}</strong>
              {ok ? <><span>{ok.changes || 'none'}{ok.changes > 0 && <i className="print-order-unit"> {ok.changes === 1 ? 'change' : 'changes'}</i>}</span><span>{costTime(ok)}</span><span>{costGrams(ok)}</span></> : <span className="print-order-wait">{c ? 'Does not fit' : '…'}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
/** How large the purge piece is, or none: one click each. */
export function PurgeChoice({ value, headMm, disabled, onChoose }: { value: Exclude<Order, 'layers' | 'plates'>; /** Room that the print head needs between two parts, once they are laid out. */ headMm: number | undefined; disabled: boolean; onChoose: (o: Order) => void }) {
  const L = useLengths();
  return (
    <>
      <div className="print-row print-purge">
        <span><span>Purge piece</span><HelpMark what="a purge piece">{helpLines('A block beside each part that changes colour. It takes the first plastic after every change, as the tower of Bambu Studio does when all parts are printed together. Throw it away afterwards.', 'Small saves filament and time, but light parts after a dark colour may show a tint. Not tested in print yet.', 'It stands on the plate by itself. Drag it there to move it.')}</HelpMark></span>
        <Segments label="Purge piece" value={value} options={PIECES} disabled={disabled} testId="print-purge" onChoose={onChoose} />
      </div>
      {value === 'bare' && <p className="print-hint" role="status" data-testid="print-purge-none">Without it, the first plastic after each change goes into the part: its colours mix.</p>}
      {headMm !== undefined && <p className="print-hint" data-testid="print-head-room">The print head has its room: {L.len(headMm, 0)} between parts.</p>}
    </>
  );
}

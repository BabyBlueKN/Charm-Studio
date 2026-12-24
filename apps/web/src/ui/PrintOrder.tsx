/** Print order of painted parts, in the words of the 3D Splitter (split/Filaments.tsx). Nothing for a design without a choice, such as a cookie set. */
import { usePieceShape, type Order } from '../split/plates';
import { pieceSentence } from '../print/pieceShapes';
import { choosePrintOrder, offersOrder, usePrintOrder } from '../printing/printOrder';
import { useApp } from '../state/app';

export function PrintOrder() {
  const project = useApp((s) => s.project), { order, said } = usePrintOrder(), shape = usePieceShape((s) => s.shape);
  if (!offersOrder(project)) return null;
  const inTurn = order !== 'layers' && order !== 'plates';
  return (
    <div className="section" data-testid="print-order">
      <label className="field long-choice">
        <span>Print order</span>
        <select value={inTurn ? 'normal' : order} data-testid="editor-order" onChange={(e) => choosePrintOrder(e.target.value as Order)}>
          <option value="layers">All parts together</option>
          <option value="plates">One part on each plate</option>
          <option value="normal">One part after another</option>
        </select>
      </label>
      {inTurn && (
        <label className="field long-choice">
          <span>Purge piece</span>
          <select value={order} data-testid="editor-purge" onChange={(e) => choosePrintOrder(e.target.value as Order)}>
            <option value="normal">Normal, like a prime tower</option>
            <option value="medium">Medium</option>
            <option value="small">Small, uses least filament</option>
            <option value="bare">None: colours mix in the parts</option>
          </select>
        </label>
      )}
      <p className="hint" data-testid="editor-order-hint">{order === 'bare' ? 'Bambu Studio makes no prime tower then, and there is no purge piece: the first plastic after every colour change goes into the parts, so their colours mix.' : inTurn ? `Bambu Studio makes no prime tower then. So each part gets ${pieceSentence(shape)} All parts together uses the least filament.` : order === 'plates' ? 'Each part has its own prime tower, and a part that fails does not spoil the others. You start every plate yourself.' : 'All parts grow at the same time and share one prime tower. This mostly uses the least time and filament, but if one part fails, all of them do.'}</p>
      {order !== 'layers' && <p className="hint">The saved file gets a new layout, with parts in one colour on plates of their own. Your design stays as it is.</p>}
      <p className="hint" role="status" data-testid="editor-order-said">{said?.project === project && said.order === order ? said.text : ''}</p>
    </div>
  );
}

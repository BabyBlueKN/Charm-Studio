/** The filaments that are missing for a model, to copy. Nothing is ordered and no price is known. */
import { Copy } from 'lucide-react';
import type { Spool } from '@charm-studio/catalog';
import { aboutGrams } from '../print/costs';
import { spoolName } from '../printing/spools';
import { toast } from '../state/app';

/** `grams`: how much of it this model takes, where that is known. */
export function BuyList({ buy, grams }: { buy: readonly Spool[]; grams?: (s: Spool) => number | null }) {
  if (!buy.length) return null;
  const lines = buy.map((b) => { const g = grams?.(b); return { name: spoolName(b), hex: b.hex, needs: g ? `, ${aboutGrams(g)}` : '' }; });
  const copy = (): void => void navigator.clipboard.writeText(lines.map((l) => `${l.name}${l.needs}`).join('\n')).then(() => toast('Copied the buying list.', 'info'), () => toast('Copying did not work. Select the list and press Ctrl+C.', 'warning'));
  return (
    <>
      <div className="place-line"><h3 className="buy-head">To buy</h3><button type="button" className="btn" data-testid="buy-copy" onClick={copy}><Copy aria-hidden /> Copy the list</button></div>
      <ul className="buy-list" data-testid="buy-list">{lines.map((l) => <li key={l.name}>{l.name}{l.needs}</li>)}</ul>
    </>
  );
}

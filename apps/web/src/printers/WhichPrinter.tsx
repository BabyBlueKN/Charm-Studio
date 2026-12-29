/** Two or more printers of one model at home (W-85): which of them prints this? Until that is said, no slots of either are named. */
import { chooseWhich, printerOf, printersOf, saidUnder, useLivePrinters, usePrinters } from './printers';
import './printers.css';

export function WhichPrinter({ printer }: { printer: string }) {
  const { list } = useLivePrinters(), which = usePrinters((s) => s.which), mine = printersOf(list, printer), one = printerOf(list, printer, which);
  // Known from the last time that there are several, but not their names: those are not kept in the browser.
  const silent = usePrinters((s) => s.there === false || s.lost) && !list.length, under = saidUnder(list, printer, which);
  if (silent && under !== printer) return <p className="print-hint" data-testid="which-unknown">Your computer at home does not answer. {under ? `This is for the ${printer} that you chose last.` : `Which ${printer} prints this can be chosen when it answers: then open this page again.`}</p>;
  if (mine.length < 2) return null;
  return (
    <label className="which-printer"><span>Which {printer}?</span>
      <select value={one?.id ?? ''} data-testid="which-printer" onChange={(e) => chooseWhich(printer, e.target.value)}>
        {!one && <option value="" disabled>Choose one to see its slots</option>}
        {mine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
  );
}

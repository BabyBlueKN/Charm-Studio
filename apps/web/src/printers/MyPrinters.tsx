/** The printers at home in one short line (W-85): how it goes, and the way to the tab with all of it (PrintersTab.tsx). Nothing is there when no printer was added on the computer. */
import { ChevronRight } from 'lucide-react';
import { openPrinters } from './open';
import { inShort, moodOf, mostToTell, stateWords, useLivePrinters } from './printers';
import './printers.css';

/** `all`: a line for each of them, on the first page of the phone; else the one that has most to tell. */
export function MyPrinters({ all = false }: { all?: boolean }) {
  const { list, lost } = useLivePrinters(), one = mostToTell(list);
  if (!one) return null;
  return (
    <button type="button" className="btn my-printers" data-testid="my-printers" title="Open Printers" onClick={openPrinters}>
      <span className="my-printers-lines">
        {all ? list.map((p) => <span key={p.id} data-testid="printer-line"><i className="printer-dot" data-mood={lost ? 'wait' : moodOf(p)} aria-hidden /><strong>{p.name}</strong><span>{!lost && p.link === 'on' && p.status?.fault && <b>Problem. </b>}{lost ? 'Computer not reachable' : stateWords(p)}</span></span>)
          : <span data-testid="printer-line"><i className="printer-dot" data-mood={lost ? 'wait' : moodOf(one)} aria-hidden /><span>{lost ? 'Printers: computer not reachable' : `${one.name}: ${inShort(one)}`}</span></span>}
      </span>
      <ChevronRight aria-hidden />
    </button>
  );
}

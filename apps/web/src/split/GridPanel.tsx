/** A part larger than the printer cut into a grid of pieces that slide into each other: how many, and what that gives. */
import { useEffect } from 'react';
import { Printer, Scissors, TriangleAlert } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import { countsFor, type GridCounts } from '@charm-studio/mesh';
import { usePrinting } from '../printing/printing';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { useLengths } from '../state/units';
import { cutGrid, setGrid, startDivide, type ModelPart } from './model';
import { fitsHow, plateOf, useSplitPrinter } from './plates';
import { PrinterField } from './PrintSection';

const WAYS = ['Side to side', 'Front to back', 'Layers'] as const;

export function GridPanel({ part, grid: { counts, fits }, blocked }: { part: ModelPart; grid: { counts: GridCounts; fits: boolean }; blocked: boolean }) {
  const L = useLengths(), catalog = usePrinting((p) => p.catalog), printer = useSplitPrinter((p) => p.id), plate = plateOf(catalog, printer), { most, edgeMm } = splitterDefaults.gridCut;
  const { widthMm, depthMm, heightMm } = plate, need = countsFor(part, plate, { most, edgeMm }), first = need ?? [most, most, most];
  // As many as the printer needs, also after another part or printer is chosen, until the person says how many.
  useEffect(() => { setGrid(fits ? first : counts, fits); }, [part.key, widthMm, depthMm, heightMm, fits]); // eslint-disable-line react-hooks/exhaustive-deps
  const size = counts.map((n, k) => (part.max[k]! - part.min[k]!) / n) as [number, number, number], pieces = counts[0] * counts[1] * counts[2], ok = fitsHow(size, plate) !== null;
  return (
    <>
      <PrinterField testId="grid-printer" />
      <button type="button" className={`btn${fits ? ' on' : ''}`} aria-pressed={fits} disabled={blocked} data-testid="grid-fit" onClick={() => setGrid(first, true)}><Printer aria-hidden /> Fit my printer</button>
      {WAYS.map((name, k) => <NumberField key={name} label={name} value={counts[k]!} min={1} max={most} integer hideUnit disabled={blocked} testId={`grid-${'xyz'[k]}`} onCommit={(n) => setGrid(counts.map((c, q) => (q === k ? n : c)) as GridCounts, false)} />)}
      {pieces === 1 ? <p className="hint" role="status" data-testid="grid-size">It fits this printer in one piece.</p> : (
        <p className="hint" role="status" data-testid="grid-size">Up to {pieces} pieces, each at most {L.size(size, 0)}. <HelpMark name="How do the pieces hold?">Pieces of one layer slide into each other from above, with a rail inside where nobody sees it. Layers stand on each other with pegs. Where there is no room for a rail the joint stays flat, for glue, and you are told. Small bits stay with the piece beside them.</HelpMark> This fit has not been print-tested yet.</p>
      )}
      {!ok && <p className="model-warning" role="alert" data-testid="grid-big"><TriangleAlert aria-hidden /> Too big for this printer. Choose more pieces{need ? '' : ' or make the model smaller'}.</p>}
      <button type="button" className="btn btn-primary btn-main" disabled={blocked || pieces === 1} data-testid="grid-go" onClick={() => void cutGrid(plate)}><Scissors aria-hidden /> Cut into pieces</button>
      <button type="button" className="btn" disabled={blocked} data-testid="grid-stop" onClick={() => startDivide(null)}>Cancel</button>
    </>
  );
}

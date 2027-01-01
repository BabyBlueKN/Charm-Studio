/** A part larger than the printer cut into a grid of pieces that slide into each other: how many, where the cuts lie, and what that gives. */
import { useEffect, type RefObject } from 'react';
import { Printer, Scissors, Sparkles, TriangleAlert } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import { countsFor, piecesOf, planesOf, type GridCounts } from '@charm-studio/mesh';
import type { PartsView } from '@charm-studio/render';
import { usePrinting } from '../printing/printing';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { useLengths } from '../state/units';
import { besideCut, largest, type GridPlan } from './gridPlan';
import { cutGrid, placeGridCut, selectedPart, setGrid, startDivide, useModel, type ModelPart } from './model';
import { plateOf, useSplitPrinter } from './plates';
import { PrinterField } from './PrintSection';
import { gridRoom } from './recipe';

const WAYS = ['Side to side', 'Front to back', 'Layers'] as const;
/** Where a cut is measured from, and what lies to its two sides. */
const FROM = ['left', 'front', 'bottom'] as const, SIDES = [['Left', 'Right'], ['Front', 'Back'], ['Below', 'Above']] as const;
const TOO_LARGE = 'too large for this printer';

/** The pieces to both sides of the cut that is chosen: how large each is across it, and whether that is more than the printer takes. */
function beside(grid: GridPlan, part: ModelPart): { name: string; mm: number; bad: boolean; at: [number, number, number] }[] {
  const { cuts, span, picked, room } = grid, plane = cuts && picked !== null ? planesOf(cuts)[picked] : undefined;
  if (!cuts || !span || !plane || picked === null) return [];
  const most = plane.k === 2 ? room[2] : Math.max(room[0], room[1]);
  return besideCut({ cuts, span }, part, picked).map(({ mm, at }, i) => ({ name: SIDES[plane.k][i]!, mm, bad: mm > most + 0.05, at }));
}
/** Writes them into the picture, beside the cut. */
export function useGridNotes(view: RefObject<PartsView | null>): void {
  const L = useLengths(), grid = useModel((s) => s.dividing?.grid), part = useModel(selectedPart);
  useEffect(() => {
    const v = view.current;
    v?.setNotes(part && grid ? part.key : null, part && grid ? beside(grid, part).map(({ mm, bad, at }) => ({ at, text: `${L.fixed(mm, 0)} ${L.unit}${bad ? `, ${TOO_LARGE}` : ''}`, bad })) : []);
  }, [grid, part, L, view]);
}

export function GridPanel({ part, grid, blocked }: { part: ModelPart; grid: GridPlan; blocked: boolean }) {
  const L = useLengths(), catalog = usePrinting((p) => p.catalog), printer = useSplitPrinter((p) => p.id), plate = plateOf(catalog, printer), { most, edgeMm } = splitterDefaults.gridCut;
  const { counts, fits, cuts, span, face, picked, moved } = grid, room = gridRoom(plate), [w, d, h] = room, need = countsFor(part, plate, { most, edgeMm }), first = need ?? [most, most, most];
  // As many as the printer needs, also after another part or printer is chosen, until the person says how many. What was moved stays when the panel is opened again.
  useEffect(() => { if (grid.part !== part.key || !cuts || grid.room.some((v, k) => v !== room[k])) setGrid(fits ? first : counts, fits, room); }, [part.key, w, d, h]); // eslint-disable-line react-hooks/exhaustive-deps
  const one = counts.every((n) => n === 1), big = cuts && span ? largest({ cuts, span, room }, part) : null, chosen = cuts && picked !== null ? planesOf(cuts)[picked] : undefined, size = (k: number): number => part.max[k]! - part.min[k]!;
  return (
    <>
      <PrinterField testId="grid-printer" />
      <button type="button" className={`btn${fits ? ' on' : ''}`} aria-pressed={fits} disabled={blocked} data-testid="grid-fit" onClick={() => setGrid(first, true, room)}><Printer aria-hidden /> Fit my printer</button>
      {WAYS.map((name, k) => <NumberField key={name} label={name} value={counts[k]!} min={1} max={most} integer hideUnit disabled={blocked} testId={`grid-${'xyz'[k]}`} onCommit={(n) => setGrid(counts.map((c, q) => (q === k ? n : c)) as GridCounts, false, room)} />)}
      <p className="hint" role="status" data-testid="grid-size">
        {one ? (need?.every((n) => n === 1) ? 'It fits this printer in one piece.' : 'It does not fit this printer in one piece.') : !cuts || !big ? 'Looking for the places that show least…' : <>Up to {piecesOf(cuts)} pieces, each at most {L.size(big.size, 0)}. <HelpMark name="How do the pieces hold?">The cuts lie where they show least: round the face, along lines and folds where it can. Pieces of one layer slide into each other from above, with a rail inside where nobody sees it. Layers stand on each other with pegs. Where there is no room for a rail the joint stays flat, for glue, and you are told. Small bits stay with the piece beside them.</HelpMark> This fit has not been print-tested yet.</>}
      </p>
      {!one && cuts && <p className="hint" data-testid="grid-drag">Drag a red cut to move it. Drag beside the model to turn it.</p>}
      {chosen && picked !== null && (
        <>
          <NumberField label={`This cut, from the ${FROM[chosen.k]}`} value={chosen.share * size(chosen.k)} min={0} max={size(chosen.k)} decimals={1} disabled={blocked} testId="grid-at" onCommit={(mm) => placeGridCut(picked, mm / (size(chosen.k) || 1))} />
          <p className="hint" role="status" data-testid="grid-beside">{beside(grid, part).map(({ name, mm, bad }, i) => <span key={name}>{i ? ' · ' : ''}{name} {L.fixed(mm, 0)} {L.unit}{bad && <strong> {TOO_LARGE}</strong>}</span>)}</p>
        </>
      )}
      {moved && <button type="button" className="btn" disabled={blocked} data-testid="grid-again" onClick={() => setGrid(fits ? first : counts, fits, room)}><Sparkles aria-hidden /> Best places again</button>}
      {face.length > 0 && <p className="model-warning" role="status" data-testid="grid-face"><TriangleAlert aria-hidden /> {face.length === 1 ? 'One cut goes' : `${face.length} cuts go`} through the face.{fits && !moved ? ' The head is too large for this printer in one piece.' : ''}</p>}
      {(big ? !big.fits : !need) && <p className="model-warning" role="alert" data-testid="grid-big"><TriangleAlert aria-hidden /> Too big for this printer. {moved ? 'Move the cut back, or choose more pieces' : `Choose more pieces${need ? '' : ' or make the model smaller'}`}.</p>}
      <button type="button" className="btn btn-primary btn-main" disabled={blocked || one || !cuts} data-testid="grid-go" onClick={() => void cutGrid(plate)}><Scissors aria-hidden /> Cut into pieces</button>
      <button type="button" className="btn" disabled={blocked} data-testid="grid-stop" onClick={() => startDivide(null)}>Cancel</button>
    </>
  );
}

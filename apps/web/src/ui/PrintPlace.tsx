/**
 * Print as the last tile of the 3D workspace and the last step of the Cookie Cutter (W-82, docs/design/ONE_3D_EDITOR.md): the whole Print page, on
 * what is open there. Here is only its frame; the page itself is `print/PrintTab.tsx`. For a 3D model the tile has a second half, the parts:
 * what is checked, turned and bought before printing (`ModelSplit`, step `save`).
 */
import { PrintTab } from '../print/PrintTab';
import { isModel } from '../state/sharedModel';
import { useApp } from '../state/app';
import { useAppTab, useWorkspaceId } from '../state/uiMode';
import { useInks } from '../split/inkChoice';
import { modelInView, useModel } from '../split/model';
import { useSide } from '../split/side';
import { goToTile, toParts } from './TileRail';

export function PrintPlace({ inert }: { inert: boolean }) {
  return <div className="print-place"><PrintTab inert={inert} /></div>;
}

/** The two halves of the tile Print, at the end of the row of open designs, where Edit has its view. */
export function PrintHalves() {
  const place = useAppTab(), side = useWorkspaceId() === 'splitter', model = useModel(modelInView), mesh = useApp((s) => isModel(s.project)), idle = useModel((s) => s.phase !== 'opening');
  const painting = useInks((i) => i.panel), parts = useSide((s) => s.step === 'save') && !painting, plates = place === 'print';
  if (!idle || !(side && model ? plates || (place === 'splitter' && parts) : plates && mesh)) return null;
  return (
    <div className="segmented print-halves" role="radiogroup" aria-label="What to do before printing" data-testid="print-halves">
      <button type="button" role="radio" aria-checked={plates} tabIndex={plates ? 0 : -1} className={plates ? 'on' : ''} title="How it lies on the plates, the settings, and the file for your printer" data-testid="print-half-plates" onClick={() => { if (!plates) goToTile('save'); }}>Plates</button>
      <button type="button" role="radio" aria-checked={!plates} tabIndex={plates ? -1 : 0} className={plates ? '' : 'on'} title="Check the parts, turn them, and see what to buy" data-testid="print-half-parts" onClick={() => { if (plates) toParts(); }}>Parts</button>
    </div>
  );
}

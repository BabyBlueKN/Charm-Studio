/** What a set needs before it is printed, each in one sentence with a button that does it (2026-12-22). */
import { useMemo } from 'react';
import type { PrinterSetup } from '@charm-studio/document';
import { handlePrintDefaults } from '@charm-studio/defaults';
import type { PlanResult } from '@charm-studio/printopt';
import { useApp } from '../../state/app';
import { handleNozzle, handlesOnOwnPlate, handlesSharing, savesHandles, savesShapesOnly, setApart, setPrinter, sidesSharing, usePrinting } from '../../printing/printing';
import { Problem } from '../Problem';

/** The handles need another nozzle than the one that is chosen. Says nothing when the file has no settings: handles then get their own file. */
export function HandleNozzle({ onSet }: { onSet?: (setup: PrinterSetup) => void }) {
  const project = useApp((s) => s.project);
  const cat = usePrinting((s) => s.catalog);
  const quality = usePrinting((s) => s.exportQuality);
  const setup = useMemo(() => handleNozzle(project, cat), [project, cat]);
  if (!setup || savesShapesOnly(project, quality)) return null;
  const now = [...new Set(project.printing.printer!.nozzles.map((n) => n.diameterMm))].join(' and '), size = handlePrintDefaults.nozzleMm;
  return (
    <Problem severity="warning" testId="handle-nozzle" message={`The print settings for the handle are made for a ${size} mm nozzle, and ${now} mm is chosen. Check which nozzle is in your printer.`}>
      <button type="button" className="btn" onClick={() => void setPrinter(setup).then(() => onSet?.(setup))} data-testid="handle-nozzle-set">Change to {size} mm</button>
    </Problem>
  );
}

/** The stamp and the cutter have a filament each and print together. Nothing moves until the person presses the button. */
export function SidesTogether() {
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const cat = usePrinting((s) => s.catalog);
  const quality = usePrinting((s) => s.exportQuality);
  const sharing = useMemo(() => sidesSharing(project, results, cat), [project, results, cat]);
  if (!sharing || savesShapesOnly(project, quality)) return null;
  return (
    <Problem severity="warning" testId="sides-together" message="The stamp and the cutter have different filaments but share a plate. The printer then changes filament at every layer of the stamp, which takes much longer and uses more filament.">
      <button type="button" className="btn" onClick={() => void setApart(true)} data-testid="sides-own-plates">Put them on separate plates</button>
    </Problem>
  );
}

/** The person put handles on a plate with several filaments. Nothing moves until they press the button. */
export function HandlesTogether() {
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const cat = usePrinting((s) => s.catalog);
  const quality = usePrinting((s) => s.exportQuality);
  const ids = useMemo(() => handlesSharing(project, results, cat), [project, results, cat]);
  if (!ids.length || savesShapesOnly(project, quality) || savesHandles(project)) return null;
  return (
    <Problem severity="warning" testId="handles-together" message={`${ids.length === 1 ? 'The handle shares' : 'Handles share'} a plate with another filament, so ${ids.length === 1 ? 'it loses' : 'they lose'} the fine layers that make ${ids.length === 1 ? 'it' : 'them'} fit the stamp.`}>
      <button type="button" className="btn" onClick={() => void handlesOnOwnPlate()} data-testid="handles-own-plate">Put the handles on their own plate</button>
    </Problem>
  );
}

/** The cutter prints by its own recipe: what that means, and that nobody has printed it yet. */
export function CutterNote({ plan }: { plan: PlanResult | null }) {
  if (!plan?.ok || !plan.plan.objects.some((o) => o.recipe === 'cutter')) return null;
  return <p className="hint" data-testid="cutter-note">The cutter prints slowly, most of all near the cutting edge, to make the edge clean. This has not been tested in print yet.</p>;
}

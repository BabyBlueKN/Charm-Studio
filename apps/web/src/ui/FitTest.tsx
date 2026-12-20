import { useState } from 'react';
import { colourByCode, filamentById, makeSetup, printerById, slotFor } from '@charm-studio/catalog';
import { loadCatalog } from '../printing/printing';
import { handlePrintDefaults as recipe, fitTestLabel, fitTestSteps } from '@charm-studio/defaults';
import { commands, hasFitRings, type Project } from '@charm-studio/document';
import { docStore, toast, useApp } from '../state/app';
import { fitWhenReady, newProject, setSelection } from '../state/actions';
import { useAppTab } from '../state/uiMode';

export function FitTest() {
  const project = useApp(s => s.project);
  const selection = useApp(s => s.selection);
  if (useAppTab() !== 'cookie') return null;
  if (hasFitRings(project) || project.fitResults?.length) return <FitCard key={project.id} project={project} />;
  const eligible = selection.some(id => {
    const n = project.nodes[id];
    return (n?.kind === 'stamp' && n.settings.recess.enabled || n?.kind === 'handle') && n.settings.standard === 'V7.1';
  });
  if (!eligible) return null;
  return <div style={{ padding: 12 }}>
    <button type="button" className="btn primary" data-testid="fit-test-make" onClick={async () => {
      const catalog = await loadCatalog();
      if (docStore.project !== project) return;
      const model = catalog && printerById(catalog, recipe.modelId);
      const product = catalog && filamentById(catalog, recipe.filament.productId);
      const colour = product && colourByCode(product, recipe.filament.colourCode);
      if (!model || !product || !colour) {
        toast('The A1 handle settings could not load. Please try again.', 'error');
        return;
      }
      const printer = { ...makeSetup(model, recipe.nozzleMm), bedType: recipe.bedType };
      const filament = { ...slotFor(product, colour), id: 'fit-test' };
      newProject();
      commands.addFitTest(docStore, { printer, filament });
      setSelection([]);
      void fitWhenReady();
    }}>Make a fit test</button>
    <p className="hint">Opens a new design for the standard 15 mm handle.</p>
  </div>;
}

function FitCard({ project }: { project: Project }) {
  const [printer, setPrinter] = useState(project.printing.printer?.modelName.replace(/^Bambu Lab /, '') ?? '');
  const [filament, setFilament] = useState('PLA Tough+');
  const [colour, setColour] = useState('');
  const [step, choose] = useState('');
  return <form style={{ display: 'grid', gap: 8, padding: 14 }} onSubmit={event => {
    event.preventDefault();
    if (!step || !printer.trim() || !filament.trim() || !colour.trim()) return;
    const now = new Date();
    const date = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const result = { printer: printer.trim(), filament: filament.trim(), colour: colour.trim(), date, step: Number(step) };
    docStore.transact('Record handle fit', d => {
      d.fitResults = [result, ...(d.fitResults ?? []).filter(r =>
        r.printer !== result.printer || r.filament !== result.filament || r.colour !== result.colour)];
    });
    choose('');
  }}>
    <strong>Handle fit test</strong>
    <p>Print this in the filament you'll use. Try the handle in each ring. Pick the one that turns in firmly and locks without forcing.</p>
    <p className="hint">Try the loosest ring first (+0.10). Turning can wear down the ribs. Recording a fit leaves the shapes unchanged.</p>
    {([[ 'Printer', printer, setPrinter ], [ 'Filament', filament, setFilament ], [ 'Colour', colour, setColour ]] as const).map(
      ([label, value, change]) => <label key={label}>{label}
        <input required maxLength={100} value={value} onChange={e => change(e.target.value)} />
      </label>)}
    <label>Which one fitted?
      <select required value={step} onChange={e => choose(e.target.value)}>
        <option value="">Choose a ring</option>
        {fitTestSteps.map(v => <option key={v} value={v}>{fitTestLabel(v)} mm</option>)}
      </select>
    </label>
    <button type="submit" className="btn primary" disabled={!step || !printer.trim() || !filament.trim() || !colour.trim()}>Record fit</button>
    <div aria-live="polite">{project.fitResults?.map(r =>
      <p key={JSON.stringify(r)}>Fit test: {fitTestLabel(r.step)} mm fitted, {r.filament} on {r.printer}, {new Date(r.date + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ({r.colour})</p>)}</div>
  </form>;
}

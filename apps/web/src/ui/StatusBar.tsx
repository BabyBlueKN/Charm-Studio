import { aabb } from '@charm-studio/core';
import { commands } from '@charm-studio/document';
import { modelingDefaults } from '@charm-studio/defaults';
import { docStore, useApp } from '../state/app';
import { fmt } from './expr';

export function StatusBar() {
  const selection = useApp((s) => s.selection);
  const results = useApp((s) => s.results);
  const settings = useApp((s) => s.project.settings);
  const kernelStatus = useApp((s) => s.kernelStatus);
  const kernelError = useApp((s) => s.kernelError);
  const lastEvalMs = useApp((s) => s.lastEvalMs);
  const autosavedAt = useApp((s) => s.autosavedAt);
  // Exact measurements are shown only when they describe the current document state.
  const current = useApp((s) => s.resultsProject === s.project);
  const errors = [...results.values()].filter((r) => r.error);
  const boxes = current ? selection.map((id) => results.get(id)?.bounds).filter((b): b is NonNullable<typeof b> => !!b) : [];
  const size = boxes.length ? aabb.size(aabb.unionAll(boxes)) : null;

  return (
    <footer className="statusbar" aria-label="Status">
      <span className="sb-item">Units: mm</span>
      <span className="sb-item">
        <label className="check">
          <input type="checkbox" checked={settings.snapEnabled} onChange={(e) => commands.setSettings(docStore, { snapEnabled: e.target.checked })} />
          Snap
        </label>
        <select
          aria-label="Grid snap increment"
          value={settings.snapMm}
          onChange={(e) => commands.setSettings(docStore, { snapMm: Number(e.target.value) })}
          data-testid="snap-select"
        >
          {[...new Set([...modelingDefaults.snapIncrementsMm, settings.snapMm])].sort((a, b) => a - b).map((v) => (
            <option key={v} value={v}>{v} mm</option>
          ))}
        </select>
      </span>
      <span className="sb-item" data-testid="selection-size">
        {size ? `Selection: ${fmt(size[0])} × ${fmt(size[1])} × ${fmt(size[2])} mm` : selection.length ? 'Selection: measuring…' : 'No selection'}
      </span>
      <span className={`sb-item ${errors.length ? 'sb-error' : 'sb-ok'}`} title={errors.map((e) => e.error).join('\n')}>
        {errors.length ? `${errors.length} geometry problem${errors.length > 1 ? 's' : ''}` : 'Geometry valid'}
      </span>
      <span className="sb-spacer" />
      <span className="sb-item" title="Autosaved to this browser (IndexedDB)">
        {autosavedAt ? `Autosaved ${new Date(autosavedAt).toLocaleTimeString()}` : 'Not yet autosaved'}
      </span>
      <span className={`sb-item kernel-${kernelStatus}`} data-testid="kernel-status" title={kernelError ?? undefined}>
        <span className="dot" />
        {kernelStatus === 'loading' && 'Loading geometry kernel…'}
        {kernelStatus === 'busy' && 'Computing geometry…'}
        {kernelStatus === 'ready' && `Kernel ready${lastEvalMs != null ? ` · ${Math.round(lastEvalMs)} ms` : ''}`}
        {kernelStatus === 'error' && `Kernel error: ${kernelError ?? 'unknown'}`}
      </span>
    </footer>
  );
}

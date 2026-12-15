import { aabb } from '@charm-studio/core';
import { commands } from '@charm-studio/document';
import { modelingDefaults } from '@charm-studio/defaults';
import { docStore, useApp } from '../state/app';
import { fmt } from './expr';
import { piecesBounds } from '../state/design';
import { activeStamp, livePieces, useWorkspace } from '../state/workspace';
import { PLACE_MODES, type PlaceMode } from '../state/placement';

const MODE = { '3d': '3D model', '2d': '2D artwork', split: '2D + 3D' } as const;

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
  const view = useWorkspace((s) => s.view);
  const cursor = useWorkspace((s) => s.cursorMm);
  const pieceSel = useWorkspace((s) => s.pieceSel);
  const stamp = useApp((s) => activeStamp(s.project, s.selection));
  const pieces = livePieces(stamp, pieceSel);
  const pb = pieces.length && stamp?.artwork.design ? piecesBounds(stamp.artwork.design, pieces) : null;

  const artBusy = useWorkspace((w) => w.artBusy);
  const placeMode = useWorkspace((w) => w.placeMode);
  const placeOffset = useWorkspace((w) => w.placeOffsetMm);
  return (
    <footer className="statusbar" aria-label="Status">
      <span className="sb-item" data-testid="status-mode">{MODE[view]}</span>
      {artBusy > 0 && <span className="sb-item" role="status" data-testid="art-busy">Outlining artwork…</span>}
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
      <span className="sb-item">
        <label className="check" title={PLACE_MODES.find((m) => m.id === placeMode)!.hint + '. Hold Alt while dropping to ignore the grid.'}>
          Drop on
          <select aria-label="Where dropped shapes and artwork attach" value={placeMode} data-testid="place-mode" onChange={(e) => useWorkspace.setState({ placeMode: e.target.value as PlaceMode })}>
            {PLACE_MODES.map((m) => <option key={m.id} value={m.id} title={m.hint}>{m.label}</option>)}
          </select>
        </label>
        <label className="check" title="Gap between the surface and a dropped basic shape. Stamp artwork always sits on the stamp.">
          Offset
          <input type="number" className="sb-num" step={0.1} value={placeOffset} aria-label="Placement offset in millimetres" data-testid="place-offset"
            onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) useWorkspace.setState({ placeOffsetMm: v }); }} />
          mm
        </label>
      </span>
      <span className="sb-item" data-testid="selection-size">
        {size ? `Selection: ${fmt(size[0])} × ${fmt(size[1])} × ${fmt(size[2])} mm` : selection.length ? 'Selection: measuring…' : 'No selection'}
      </span>
      {pb && (
        <span className="sb-item" data-testid="piece-size">
          {pieces.length} piece{pieces.length > 1 ? 's' : ''}: {fmt(pb.max[0] - pb.min[0])} × {fmt(pb.max[1] - pb.min[1])} mm
        </span>
      )}
      {view !== '3d' && cursor && <span className="sb-item sb-cursor" data-testid="cursor-mm">X {fmt(cursor[0])} · Y {fmt(cursor[1])}</span>}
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

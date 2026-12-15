import { History, X } from 'lucide-react';
import { useApp } from '../state/app';
import { recover } from '../state/actions';
import { dialogFocus } from './dialogFocus';

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>{t.text}</div>
      ))}
    </div>
  );
}

const SHORTCUTS: Array<[string, string]> = [
  ['Right-drag', 'Orbit'],
  ['Middle-drag', 'Pan'],
  ['Scroll', 'Zoom at cursor'],
  ['Click / Shift+Click', 'Select / add to selection'],
  ['Drag on empty space', 'Box select'],
  ['M / R / E', 'Move / rotate / resize gizmo'],
  ['Arrow keys (Shift ×10)', 'Nudge by grid step'],
  ['Page Up / Page Down', 'Nudge up / down'],
  ['Ctrl+Z / Ctrl+Y', 'Undo / redo'],
  ['Ctrl+D', 'Duplicate'],
  ['Ctrl+G / Ctrl+Shift+G', 'Group / ungroup'],
  ['S / H', 'Make solid / hole'],
  ['D', 'Drop to build plate'],
  ['W', 'Workplane tool'],
  ['F / Home', 'Fit selection / fit all'],
  ['Hold V', 'Show every view detail (dimensions, arrows, grid…) for a moment'],
  ['Ctrl+A', 'Select all'],
  ['Delete', 'Delete selection'],
  ['Esc', 'Clear selection / cancel tool'],
  ['Ctrl+S / Ctrl+Shift+S', 'Save / save as'],
  ['Ctrl+O', 'Open project'],
  ['1 / 2 / 3', '3D view / 2D artwork view / both side by side'],
  ['2D view: drag', 'Move pieces; corner handles resize, the round handle rotates (Shift: 15° steps)'],
  ['2D view: Alt while dragging', 'No snapping'],
  ['2D view: wheel, middle or right drag', 'Zoom at cursor, pan'],
  ['Numeric fields', 'Type arithmetic such as 65/2 or 20+0.5'],
];

export function HelpDialog() {
  const open = useApp((s) => s.helpOpen);
  if (!open) return null;
  const close = () => useApp.setState({ helpOpen: false });
  return (
    <div className="modal-backdrop" onClick={close}>
      <div ref={dialogFocus} tabIndex={-1} className="modal" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="help-title">Help and shortcuts</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>
        </div>
        <p className="hint">
          All dimensions are millimetres. Geometry is computed with an exact solid-modelling kernel (OpenCascade); the
          measured sizes in the inspector come from that exact geometry, not from the display mesh. Groups combine their
          solids and subtract their holes, and stay editable.
        </p>
        <p className="hint">
          Sketch → New sketch draws a constrained profile to extrude (with draft) or revolve; Loft and Sweep build from
          several sketches. Modify adds fillets, chamfers, shells and patterns to the selected object’s feature history,
          which you can edit, suppress and reorder in the properties panel. The ruler tool measures between two exact faces.
          The rendering menu switches between Performance, High-quality CAD and Photorealistic; the photorealistic
          image refines while the view is still and can be saved as a PNG.
        </p>
        <table className="shortcuts">
          <tbody>
            {SHORTCUTS.map(([k, v]) => (
              <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RecoveryDialog() {
  const r = useApp((s) => s.recovery);
  if (!r) return null;
  return (
    <div className="modal-backdrop">
      <div ref={dialogFocus} tabIndex={-1} className="modal" role="alertdialog" aria-modal="true" aria-labelledby="rec-title">
        <div className="modal-head">
          <h2 id="rec-title"><History size={18} /> Recover unsaved work?</h2>
        </div>
        <p>
          The previous session ended unexpectedly. An autosave of <strong>{r.name}</strong> from{' '}
          {new Date(r.savedAt).toLocaleString()} is available.
        </p>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => void recover(false)}>Discard</button>
          <button type="button" className="btn btn-primary" onClick={() => void recover(true)} data-testid="recover">Recover</button>
        </div>
      </div>
    </div>
  );
}

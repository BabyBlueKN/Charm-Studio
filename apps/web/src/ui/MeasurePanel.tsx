/** Result of the Measure tool: two exact face points, their distance and the angle between the faces. */
import { vec3 } from '@charm-studio/core';
import { X } from 'lucide-react';
import { useApp } from '../state/app';
import { fmt } from './expr';

export function MeasurePanel() {
  const tool = useApp((s) => s.tool);
  const m = useApp((s) => s.measure);
  if (tool !== 'measure') return null;
  const close = () => useApp.setState({ tool: 'select', measure: { a: null, b: null } });
  let body: React.ReactNode = <p className="hint">Click a face of any object. The point is taken from the exact surface, not the display mesh.</p>;
  if (m.a && !m.b) body = <p className="readout">Point 1: {m.a.point.map((v) => fmt(v)).join(', ')} mm — now click a second face.</p>;
  if (m.a && m.b) {
    const d = vec3.sub(m.b.point, m.a.point);
    const dist = vec3.length(d);
    const cos = Math.max(-1, Math.min(1, vec3.dot(m.a.normal, m.b.normal)));
    const ang = (Math.acos(cos) * 180) / Math.PI;
    // Parallel faces: the gap measured along the first face's normal (wall thickness, slot width).
    const parallel = Math.abs(Math.abs(cos) - 1) < 1e-6;
    body = (
      <div data-testid="measure-panel-result">
        <p className="readout">Distance <strong data-testid="measure-distance">{fmt(dist, 4)} mm</strong></p>
        <p className="readout">ΔX {fmt(d[0], 4)} · ΔY {fmt(d[1], 4)} · ΔZ {fmt(d[2], 4)} mm</p>
        <p className="readout">Angle between faces <span data-testid="measure-angle">{fmt(ang, 3)}°</span></p>
        {parallel && <p className="readout">Faces are parallel: gap along the normal <strong data-testid="measure-normal-gap">{fmt(Math.abs(vec3.dot(d, m.a.normal)), 4)} mm</strong></p>}
        <p className="hint">Click again to start a new measurement.</p>
      </div>
    );
  }
  return (
    <div className="measure-panel" role="status" data-testid="measure-panel">
      <div className="modal-head">
        <h3>Measure</h3>
        <button type="button" className="icon-btn tiny" aria-label="Close measure" onClick={close}><X size={14} /></button>
      </div>
      {body}
    </div>
  );
}

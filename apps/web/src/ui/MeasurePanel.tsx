/** Result of the Measure tool: two exact face points, their distance and the angle between the faces. */
import { vec3 } from '@charm-studio/core';
import { X } from 'lucide-react';
import { useApp } from '../state/app';
import { fmt } from './expr';
import { useLengths } from '../state/units';
import { Tap } from './Tap';

export function MeasurePanel() {
  const L = useLengths();
  const tool = useApp((s) => s.tool);
  const m = useApp((s) => s.measure);
  if (tool !== 'measure') return null;
  const close = () => useApp.setState({ tool: 'select', measure: { a: null, b: null } });
  let body: React.ReactNode = <p className="hint"><Tap>Click a side of any part, then another side, to see how far apart they are. Sizes are exact.</Tap></p>;
  if (m.a && !m.b) body = <p className="readout"><Tap>Point 1: {m.a.point.map((v) => L.num(v)).join(', ')} {L.unit}. Now click a second side.</Tap></p>;
  if (m.a && m.b) {
    const d = vec3.sub(m.b.point, m.a.point);
    const dist = vec3.length(d);
    const cos = Math.max(-1, Math.min(1, vec3.dot(m.a.normal, m.b.normal)));
    const ang = (Math.acos(cos) * 180) / Math.PI;
    // Parallel faces: the gap measured along the first face's normal (wall thickness, slot width).
    const parallel = Math.abs(Math.abs(cos) - 1) < 1e-6;
    body = (
      <div data-testid="measure-panel-result">
        <p className="readout">Distance <strong data-testid="measure-distance">{L.len(dist)}</strong></p>
        <p className="readout">ΔX {L.num(d[0])} · ΔY {L.num(d[1])} · ΔZ {L.len(d[2])}</p>
        <p className="readout">Angle between the sides <span data-testid="measure-angle">{fmt(ang, 3)}°</span></p>
        {parallel && <p className="readout">The sides are parallel. Gap straight across <strong data-testid="measure-normal-gap">{L.len(Math.abs(vec3.dot(d, m.a.normal)))}</strong></p>}
        <p className="hint"><Tap>Click again to start a new measurement.</Tap></p>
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

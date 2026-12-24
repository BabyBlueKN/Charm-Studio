/**
 * The layers of the sliced plate on the phone (W-27, W-65): the picture, and one large slider under it. A finger on the slider or on the
 * picture goes through the layers; two fingers turn and zoom. The picture and its lines are the ones of the Print page.
 */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Maximize, Minus, Plus } from 'lucide-react';
import { useLayersView, type LayersOf } from '../print/useLayersView';

/** A finger moved this far (px) means to go through the layers, and which way counts. */
const MEANT = 6;
/** A button that is held goes on after this long, then every so often (ms). */
const HOLD = 400, AGAIN = 70;
/** So long the page says what two fingers do (ms). */
const HINT = 6000;

export function LayersPicture({ chips, ...of }: Omit<LayersOf, 'twoFingers'> & { chips: ReactNode }) {
  const { host, lost, layer, most, high, go, fit } = useLayersView({ ...of, twoFingers: true }), now = useRef({ layer, go }), [used, setUsed] = useState(false);
  now.current = { layer, go };
  const fingers = useRef(new Set<number>()), held = useRef<{ x: number; y: number; layer: number; way: 'x' | 'y' | null } | null>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), repeated = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Said once, and gone as soon as anything is done with the picture.
  const { look, plate } = of;
  useEffect(() => { const t = setTimeout(() => setUsed(true), HINT); return () => clearTimeout(t); }, []);
  useEffect(() => { if (look?.plate === plate) setUsed(true); }, [look, plate]);
  const slide = (to: number) => { setUsed(true); go(to); };
  const lift = (e: PointerEvent) => { fingers.current.delete(e.pointerId); held.current = null; };
  const step = (by: number) => {
    const once = () => now.current.go(now.current.layer + by), stop = () => clearTimeout(timer.current);
    const next = () => { repeated.current = true; once(); timer.current = setTimeout(next, AGAIN); };
    return { onPointerDown: () => { stop(); repeated.current = false; timer.current = setTimeout(next, HOLD); }, onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
      // Letting go of one that was held is not another press.
      onClick: () => { if (!repeated.current) once(); repeated.current = false; } };
  };
  const said = `Layer ${layer} of ${most}, ${high} above the plate`;
  return <div className="phone-stage phone-layers" data-testid="phone-layers">
    <div className="phone-view" onPointerDownCapture={(e) => {
      if (e.pointerType !== 'touch' || (e.target as Element).closest('button')) return;
      setUsed(true);
      fingers.current.add(e.pointerId);
      // A second finger: from now on they turn it, until both are lifted.
      held.current = fingers.current.size === 1 ? { x: e.clientX, y: e.clientY, layer, way: null } : null;
    }} onPointerMoveCapture={(e) => {
      const h = held.current;
      if (!h || e.pointerType !== 'touch') return;
      const x = e.clientX - h.x, y = h.y - e.clientY;
      h.way ??= Math.hypot(x, y) < MEANT ? null : Math.abs(x) >= Math.abs(y) ? 'x' : 'y';
      // The width of the picture is the whole print, as on the slider.
      if (h.way) go(h.layer + ((h.way === 'x' ? x : y) / e.currentTarget.clientWidth) * most);
    }} onPointerUpCapture={lift} onPointerCancelCapture={lift}>
      <div className="phone-layers-view" ref={host} data-testid="layers-view" data-layer={layer} />
      <button type="button" aria-label="Show everything" onClick={fit}><Maximize aria-hidden /></button>
      <span role="status">{lost ? 'This browser shows no 3D here.' : used ? '' : 'Two fingers turn and zoom'}</span>
    </div>
    <div className="phone-slider">
      <button type="button" aria-label="One layer down" disabled={layer <= 1} {...step(-1)}><Minus aria-hidden /></button>
      <input type="range" className="field-slider" style={{ '--fill': `${(100 * (layer - 1)) / Math.max(1, most - 1)}%` } as CSSProperties} min={1} max={most} step={1} value={layer} aria-label="Layer, in the order they are printed" aria-valuetext={said} data-testid="layer-slider" onChange={(e) => slide(Number(e.target.value))} />
      <button type="button" aria-label="One layer up" disabled={layer >= most} {...step(1)}><Plus aria-hidden /></button>
    </div>
    <div className="phone-chips phone-layers-row">{chips}<p data-testid="layer-of"><b>{layer}</b> of {most} · {high}</p></div>
  </div>;
}

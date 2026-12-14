/**
 * Four-corner perspective correction for the offline conversion: the user marks the corners of the
 * flat artwork (top-left, top-right, bottom-right, bottom-left) on the oriented picture; the worker
 * then resamples it to a straight-on view before segmentation. Handles can be dragged or moved with
 * the arrow keys (Shift: 10 px).
 */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { convex } from '../imaging/geometry';

export type Quad = [number, number][];
const NAMES = ['Top-left', 'Top-right', 'Bottom-right', 'Bottom-left'];

/** Corners inset from the picture edges, as a starting point. */
export function defaultQuad(width: number, height: number): Quad {
  const dx = width * 0.1, dy = height * 0.1;
  return [[dx, dy], [width - dx, dy], [width - dx, height - dy], [dx, height - dy]];
}

export function PerspectivePicker({ picture, initial, onApply, onCancel }: {
  picture: { width: number; height: number; rgba: Uint8ClampedArray };
  initial: Quad | null;
  onApply: (q: Quad) => void;
  onCancel: () => void;
}) {
  const { width, height } = picture;
  const [quad, setQuad] = useState<Quad>(() => initial ?? defaultQuad(width, height));
  const drag = useRef<{ corner: number; pointer: number; x: number; y: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const c = canvas.current!;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(picture.rgba), width, height), 0, 0);
  }, [picture, width, height]);

  const clamp = (p: [number, number]): [number, number] => [Math.max(0, Math.min(width, p[0])), Math.max(0, Math.min(height, p[1]))];
  const move = (i: number, p: [number, number]) => setQuad((q) => q.map((c, j) => (j === i ? clamp(p) : c)) as Quad);
  const toPicture = (e: PointerEvent): [number, number] => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [p.x, p.y];
  };
  const key = (i: number) => (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    move(i, [quad[i]![0] + d[0], quad[i]![1] + d[1]]);
  };
  const ok = convex(quad);
  const r = Math.max(width, height) / 60;

  return (
    <div className="perspective-picker">
      <p className="hint">Drag the four handles onto the corners of the flat artwork (a card, sheet or plate in the photo), or focus a handle and use the arrow keys.</p>
      <div style={{ position: 'relative' }}>
        <canvas ref={canvas} width={width} height={height} aria-hidden="true" style={{ width: '100%', display: 'block' }} />
        <svg ref={svg} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none' }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d?.pointer === e.pointerId) move(d.corner, toPicture(e));
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            if (d?.pointer !== e.pointerId) return;
            // A busy frame may coalesce the last pointermove. Use the release
            // position too, without moving a handle on a simple click.
            if (d.x !== e.clientX || d.y !== e.clientY) move(d.corner, toPicture(e));
            drag.current = null;
          }}
          onLostPointerCapture={(e) => { if (drag.current?.pointer === e.pointerId) drag.current = null; }}
          onPointerCancel={(e) => { if (drag.current?.pointer === e.pointerId) drag.current = null; }}
          role="group" aria-label="Perspective corners">
          <polygon points={quad.map((p) => p.join(',')).join(' ')} fill={ok ? 'rgba(79,140,255,0.12)' : 'rgba(196,33,33,0.15)'} stroke={ok ? '#4f8cff' : '#c42121'} strokeWidth={r / 4} />
          {quad.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={r} fill="#fff" stroke="#1d2330" strokeWidth={r / 4} tabIndex={0} role="button"
            data-corner={i} aria-label={`${NAMES[i]} corner at ${Math.round(p[0])}, ${Math.round(p[1])} px. Arrow keys move it.`}
            style={{ cursor: 'grab' }} onKeyDown={key(i)}
            onPointerDown={(e) => {
              if (drag.current || e.button !== 0) return;
              e.preventDefault();
              svg.current!.setPointerCapture(e.pointerId);
              drag.current = { corner: i, pointer: e.pointerId, x: e.clientX, y: e.clientY };
            }} />)}
        </svg>
      </div>
      {!ok && <p className="hint" role="alert">The corners must go around the artwork in order (top-left, top-right, bottom-right, bottom-left) without crossing.</p>}
      <div className="row">
        <button type="button" className="primary" disabled={!ok} onClick={() => onApply(quad)}>Apply correction</button>
        <button type="button" onClick={() => setQuad(defaultQuad(width, height))}>Reset corners</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

import { useRef, useState, type PointerEvent } from 'react';
import type { Vec2 } from '@charm-studio/contours';
import type { Sheet } from './model';
import type { Page } from './geometry';
import type { Result } from './worker';
import { path } from './formats';

export function Photo({ url,preview,draw }: {
  url: string; preview?: Result['preview']; draw?: (points: Vec2[]) => void;
}) {
  const [dims,setDims] = useState([1,1]);
  const [w,h] = [dims[0]!,dims[1]!];
  const points = useRef<Vec2[]>([]);
  const line = useRef<SVGPolylineElement>(null);
  function point(e: PointerEvent<SVGSVGElement>): Vec2 {
    const box = e.currentTarget.getBoundingClientRect();
    return [Math.max(0,Math.min(w,(e.clientX-box.left)*w/box.width)),
      Math.max(0,Math.min(h,(e.clientY-box.top)*h/box.height))];
  }
  return <div className="st-photo">
    <img src={url} draggable={false} alt="Original reference"
      onLoad={e => setDims([e.currentTarget.naturalWidth,e.currentTarget.naturalHeight])}/>
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ cursor: draw ? 'crosshair' : 'default' }}
      onPointerDown={e => {
        if (!draw || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        points.current = [point(e)];
      }}
      onPointerMove={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId) || !points.current.length) return;
        points.current.push(point(e));
        line.current?.setAttribute('points',points.current.join(' '));
      }}
      onPointerCancel={() => { points.current = []; line.current?.removeAttribute('points'); }}
      onPointerUp={e => {
        if (!points.current.length || !e.isPrimary) return;
        const stroke = points.current;
        points.current = [];
        line.current?.removeAttribute('points');
        const [x,y] = stroke[0]!;
        draw?.(stroke.some(([a,b]) => Math.hypot(a-x,b-y) > 3) ? stroke : [[x,y]]);
      }}>
      {preview && <>
        <rect width={w} height={h} fill="#161929" opacity=".58"/>
        <image href={preview.url} x={preview.x} y={preview.y} width={preview.width} height={preview.height}/>
        <rect x={preview.x} y={preview.y} width={preview.width} height={preview.height}
          stroke="#6efddd" fill="none" vectorEffect="non-scaling-stroke"/>
      </>}
      <polyline ref={line} stroke="#00eaff" fill="#00eaff30" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
    </svg>
  </div>;
}

export function SheetView({ sheet: s,page,images,move }: {
  sheet: Sheet; page: Page; images: Record<number,string>;
  move?: (index: number,x: number,y: number) => void;
}) {
  const drag = useRef<{ index: number; from: DOMPoint } | null>(null);
  function position(e: PointerEvent<SVGGElement>) {
    const matrix = e.currentTarget.ownerSVGElement!.getScreenCTM()!;
    return new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  }
  return <svg className="st-paper" viewBox={`0 0 ${s.width} ${s.height}`} aria-label="Sheet preview">
    <rect x={s.margin} y={s.margin} width={s.width-2*s.margin} height={s.height-2*s.margin}
      fill="none" stroke="#a2aebb" strokeWidth=".3" strokeDasharray="2 1"/>
    {s.zones.map((z,i) => <rect key={i} x={z.x} y={z.y} width={z.width} height={z.height} fill="#ff747466"/>)}
    {page.placements.map((p,i) => <g key={i} style={{ cursor: move ? 'grab' : 'default',touchAction: 'none' }}
      onPointerDown={e => {
        if (!move || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { index: i,from: position(e) };
      }}
      onPointerMove={e => {
        if (drag.current?.index !== i || !e.isPrimary) return;
        const pt = position(e), { from } = drag.current;
        e.currentTarget.setAttribute('transform',`translate(${pt.x-from.x} ${pt.y-from.y})`);
      }}
      onPointerCancel={e => { drag.current = null; e.currentTarget.removeAttribute('transform'); }}
      onPointerUp={e => {
        if (drag.current?.index !== i || !e.isPrimary) return;
        const pt = position(e), { from } = drag.current;
        drag.current = null;
        e.currentTarget.removeAttribute('transform');
        if (Math.hypot(pt.x-from.x,pt.y-from.y) > 0.05) move?.(i,p.x+pt.x-from.x,p.y+pt.y-from.y);
      }}>
      <path d={path(p.bleed)} fill={p.color} fillRule="evenodd"/>
      <path d={path(p.border)} fill={p.color} fillRule="evenodd"/>
      <image href={images[p.id]} transform={`translate(${p.x} ${p.y}) rotate(${p.angle})`}
        width={p.width} height={p.height} preserveAspectRatio="none" pointerEvents="none"/>
      <path d={path(p.cut)} stroke="#c02477" fill="transparent" fillRule="evenodd" strokeWidth=".25"/>
    </g>)}
  </svg>;
}

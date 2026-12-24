/** The plate that is chosen, in 3D. Uses the view of the 3D Splitter as it is: it only draws. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PartsView, type PartItem } from '@charm-studio/render';
import type { Vec3 } from '@charm-studio/core';
import { useShownTheme } from '../ui/theme';
import { plateFromAbove, type PlatesShown, type PrintPlate } from './plates';

const AS_IT_IS: [Vec3, Vec3, Vec3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const nothing = (): void => {};

export function PlateStage({ shown, plate }: { shown: PlatesShown; plate: PrintPlate }) {
  const host = useRef<HTMLDivElement>(null), view = useRef<PartsView | null>(null), theme = useShownTheme(), [lost, setLost] = useState(false);
  const { widthMm, depthMm } = shown, { key, parts } = plate;
  useLayoutEffect(() => {
    let v: PartsView;
    try {
      v = new PartsView(host.current!, { onPart: nothing, onPlace: nothing, onLine: nothing, onSpot: nothing });
    } catch {
      setLost(true); // no graphics in this browser
      return;
    }
    view.current = v;
    return () => {
      view.current = null;
      v.dispose();
    };
  }, []);
  useEffect(() => view.current?.setTheme(theme), [theme]);
  useEffect(() => {
    const id = (p: { id: string }): string => `${key} ${p.id}`;
    view.current?.setParts(parts.map((p): PartItem => ({ id: id(p), shape: p.shape, way: [0, 0, 0], visible: true, tint: p.tint })));
    view.current?.setLaid({ parts: Object.fromEntries(parts.map((p) => [id(p), { turn: AS_IT_IS, at: p.at }])), plates: [{ x: 0, y: 0, widthMm, depthMm }], filled: true });
  }, [key, parts, widthMm, depthMm]);
  // Another plate or printer, or one more part on it: from the front again. A new colour or place leaves the view as it was turned.
  const on = parts.map((p) => p.id).join();
  useEffect(() => view.current?.fitPlate(), [key, on, widthMm, depthMm]);
  return (
    <div className="print-view" ref={host} role="img" aria-label={`${plate.name}: ${parts.map((p) => p.name).join(', ') || 'empty'}`} data-testid="print-view" data-parts={parts.length}>
      {lost && <p className="print-note">This browser shows no 3D here. Saving works all the same.</p>}
    </div>
  );
}

/** As much of the plate as its parts need, and at least this share of it: small parts are still seen in a small picture. */
const LEAST = 0.4;
function around(parts: PrintPlate['parts'], widthMm: number, depthMm: number): { mm: number; parts: PrintPlate['parts'] } {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const { shape: { positions: p }, at } of parts) for (let i = 0; i < p.length; i += 3) {
    const x = p[i]! + at[0], y = p[i + 1]! + at[1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (!(x1 > x0)) return { mm: Math.max(widthMm, depthMm), parts };
  const by = [(x0 + x1) / 2, (y0 + y1) / 2] as const;
  return { mm: Math.min(Math.max(widthMm, depthMm), Math.max(1.1 * Math.max(x1 - x0, y1 - y0), LEAST * widthMm)), parts: parts.map((p) => ({ ...p, at: [p.at[0] - by[0], p.at[1] - by[1], p.at[2]] })) };
}
/** The parts of a plate from above, small. */
export function PlatePicture({ shown, plate }: { shown: PlatesShown; plate: PrintPlate }) {
  const canvas = useRef<HTMLCanvasElement>(null), { widthMm, depthMm } = shown, { parts } = plate;
  useEffect(() => {
    // After the page is on screen: the picture is only nice to have.
    const soon = setTimeout(() => {
      const c = canvas.current, near = around(parts, widthMm, depthMm), { w, h, pixels } = plateFromAbove(near.parts, near.mm, near.mm, 112);
      if (!c) return;
      c.width = w;
      c.height = h;
      c.getContext('2d')?.putImageData(new ImageData(pixels, w, h), 0, 0);
    }, 30);
    return () => clearTimeout(soon);
  }, [parts, widthMm, depthMm]);
  return <canvas ref={canvas} className="plate-picture" aria-hidden />;
}

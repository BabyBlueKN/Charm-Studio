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
    view.current?.setLaid({ parts: Object.fromEntries(parts.map((p) => [id(p), { turn: AS_IT_IS, at: p.at }])), plates: [{ x: 0, y: 0, widthMm, depthMm }] });
  }, [key, parts, widthMm, depthMm]);
  // Another plate or printer: from the front again. A new colour or place leaves the view as it was turned.
  useEffect(() => view.current?.fit(true), [key, widthMm, depthMm]);
  return (
    <div className="print-view" ref={host} role="img" aria-label={`${plate.name}: ${parts.map((p) => p.name).join(', ') || 'empty'}`} data-testid="print-view" data-parts={parts.length}>
      {lost && <p className="print-note">This browser shows no 3D here. Saving works all the same.</p>}
    </div>
  );
}

/** The plate from above, small. */
export function PlatePicture({ shown, plate }: { shown: PlatesShown; plate: PrintPlate }) {
  const canvas = useRef<HTMLCanvasElement>(null), { widthMm, depthMm } = shown, { parts } = plate;
  useEffect(() => {
    // After the page is on screen: the picture is only nice to have.
    const soon = setTimeout(() => {
      const c = canvas.current, { w, h, pixels } = plateFromAbove(parts, widthMm, depthMm, 240);
      if (!c) return;
      c.width = w;
      c.height = h;
      c.getContext('2d')?.putImageData(new ImageData(pixels, w, h), 0, 0);
    }, 30);
    return () => clearTimeout(soon);
  }, [parts, widthMm, depthMm]);
  return <canvas ref={canvas} className="plate-picture" style={{ aspectRatio: `${widthMm} / ${depthMm}` }} aria-hidden />;
}

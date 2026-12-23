/** The ready-made shapes of the drawing page (W-63, slice 6): a choice of pictures, and where the chosen one goes. */
import { useEffect, useRef } from 'react';
import { addReadyShape, emptySketch, pointInPolygon, READY_SHAPES, sketchExtent, sketchProfile, type DrawnShape, type SketchData } from '@charm-studio/sketch';

const PICTURES = READY_SHAPES.map(({ id, label }) => {
  const p = sketchProfile(addReadyShape(emptySketch(), id, 0, 0, 60)!.sketch).regions[0]!.outer.polygon;
  return { id, label, d: `M${p.map(([x, y]) => `${x.toFixed(1)},${(-y).toFixed(1)}`).join('L')}Z` };
});

export function ReadyShapes({ onPick }: { onPick: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.querySelector('button')?.focus({ preventScroll: true }), []);
  return (
    <div ref={box} className="ready-panel" role="group" aria-label="Ready-made shapes" data-testid="sk-ready">
      <div className="shape-grid">
        {PICTURES.map(({ id, label, d }) => (
          <button key={id} type="button" className="shape-item" data-testid={`sk-ready-${id}`} onClick={() => onPick(id)}>
            <svg viewBox="-33 -33 66 66" aria-hidden><path d={d} /></svg>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Where a new shape goes and how large it is, mm. The first one is as large as a cookie, in the middle of
 * the picture. Inside a closed shape it is about a quarter of it, in a free place; beside lines it stands next to them.
 */
export function roomFor(s: SketchData, shapes: readonly DrawnShape[], middle: { x: number; y: number }, firstMm: number, stepMm: number): { x: number; y: number; size: number } {
  const step = (v: number) => Math.round(v / stepMm) * stepMm;
  const all = sketchExtent(s);
  if (!all) return { x: step(middle.x), y: step(middle.y), size: firstMm };
  const span = (d: DrawnShape) => { const e = sketchExtent(s, d.ids)!; return Math.min(e.max[0] - e.min[0], e.max[1] - e.min[1]); };
  const around = shapes.filter((d) => d.state === 'closed').sort((a, b) => span(b) - span(a))[0];
  if (!around) {
    const size = Math.max(stepMm, step(Math.max(all.max[0] - all.min[0], all.max[1] - all.min[1]) / 2));
    return { x: step(all.max[0] + size), y: step((all.min[1] + all.max[1]) / 2), size };
  }
  const box = sketchExtent(s, new Set(around.outline))!, size = Math.max(stepMm, step(span(around) / 4)), cx = (box.min[0] + box.max[0]) / 2, cy = (box.min[1] + box.max[1]) / 2;
  const taken = s.entities.filter((e) => !around.outline.includes(e.id)).map((e) => sketchExtent(s, new Set([e.id]))!);
  const half = 0.6 * size;
  const free = (x: number, y: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].every(([i, j]) => pointInPolygon([x + i! * half, y + j! * half], around.polygon))
    && taken.every((b) => b.min[0] > x + half || b.max[0] < x - half || b.min[1] > y + half || b.max[1] < y - half);
  const places: Array<[number, number]> = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) places.push([step(cx + (i * size) / 2), step(cy + (j * size) / 2)]);
  const [x, y] = places.filter((p) => free(...p)).sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy))[0] ?? [step(cx), step(cy)];
  return { x, y, size };
}

/** What a click will do, said beside the pointer before it happens (W-63): what it lands on, and the size so far. */
import { useLayoutEffect, useRef, useState } from 'react';
import { bendThrough, middleOf, sampleSegment, type SketchData } from '@charm-studio/sketch';
import type { Lengths } from '../state/units';
import type { Stage } from './SizeOnLine';

type XY = readonly [number, number];
const SAME = 1e-9;
const same = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;

export function snapWords({ sketch, tool, ring, closes, loose, linesUp, from, to, L }: {
  sketch: SketchData; tool: string;
  /** The point it lands on. */ ring: XY | null; closes: boolean; /** That point is the end of a line. */ loose: boolean; linesUp: boolean;
  /** Where the line, box or circle was begun. */ from: XY | null; to: XY; L: Pick<Lengths, 'num' | 'len'>;
}): string | null {
  if (closes) return 'Closes the shape';
  const size = !from ? null : tool === 'rect' ? `${L.num(Math.abs(to[0] - from[0]))} × ${L.len(Math.abs(to[1] - from[1]))}` : tool === 'circle' ? `${L.len(2 * Math.hypot(to[0] - from[0], to[1] - from[1]))} across` : null;
  const on = ((): string | null => {
    if (ring) {
      if (loose) return 'Joins this line';
      const p = sketch.points.find((q) => same([q.x, q.y], ring));
      if (p) return sketch.entities.some((e) => e.kind === 'circle' && e.c === p.id) ? 'Middle of the circle' : 'On this corner';
      if (sketch.entities.some((e) => { const m = e.kind === 'line' && middleOf(sketch, e.id); return m && same(m, ring); })) return 'Middle of the line';
    }
    if (from && (tool === 'line' || tool === 'arc') && !same(from, to)) {
      if (Math.abs(from[1] - to[1]) < SAME) return 'Level';
      if (Math.abs(from[0] - to[0]) < SAME) return 'Upright';
    }
    return ring || linesUp ? 'Lines up' : null;
  })();
  return [size, on].filter(Boolean).join(' · ') || null;
}

/** The curve from `a` to `b` through a place, as it will be drawn. */
export function curveThrough(a: XY, b: XY, m: XY, flatMm: number): XY[] {
  const s: SketchData = { points: [{ id: 'a', x: a[0], y: a[1] }, { id: 'b', x: b[0], y: b[1] }], entities: [{ id: 'l', kind: 'line', a: 'a', b: 'b' }], constraints: [] };
  const r = bendThrough(s, 'l', m, flatMm)?.sketch, e = r?.entities[0];
  if (!r || e?.kind !== 'arc') return [a, b];
  const at = (id: string): [number, number] => { const p = r.points.find((q) => q.id === id)!; return [p.x, p.y]; };
  return [...sampleSegment({ kind: 'arc', centre: at(e.c), from: at(e.a), to: at(e.b), ccw: true }), at(e.b)];
}

export function SnapWord({ at, text, stage, touch }: { at: XY; text: string; stage: Stage; touch: boolean }) {
  const box = useRef<HTMLSpanElement>(null), [size, setSize] = useState({ w: 90, h: 24 });
  useLayoutEffect(() => {
    const w = box.current!.offsetWidth, h = box.current!.offsetHeight;
    if (w !== size.w || h !== size.h) setSize({ w, h });
  }, [text, size.w, size.h]);
  const x = stage.w / 2 + (at[0] - stage.cx) * stage.scale, y = stage.h / 2 - (at[1] - stage.cy) * stage.scale;
  // Below the pointer on its right; above a finger, which would cover it; and always inside the picture.
  const left = x + 14 + size.w > stage.w ? x - 14 - size.w : x + 14, top = touch ? y - 44 - size.h : y + 16 + size.h > stage.h ? y - 12 - size.h : y + 16;
  return <span ref={box} className="sk-word" aria-hidden="true" data-testid="sk-word" style={{ left: Math.max(2, left), top: Math.max(2, top) }}>{text}</span>;
}

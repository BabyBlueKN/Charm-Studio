/** Sizes that stand on the drawing (W-63, slice 3): blue when typed and kept, grey when only measured. */
import { forwardRef, memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { entitySize, sketchExtent, type SketchData, type SketchEntity } from '@charm-studio/sketch';
import type { Lengths } from '../state/units';
import { NumberField } from '../ui/NumberField';

/** How the picture lies on the screen: its size in pixels, pixels per mm, and the middle in mm. */
export interface Stage { w: number; h: number; scale: number; cx: number; cy: number; /** From the line to what stands beside it, px. */ gap?: number }
/** Where a size belongs, mm, and the way out of the shape from there. */
export interface Spot { x: number; y: number; nx: number; ny: number }

const GAP = 9;

/** The middle of a box of `w` × `h` px beside a spot, always inside the picture. */
export function place(at: Spot, w: number, h: number, st: Stage): { left: number; top: number } {
  const off = (Math.abs(at.nx) * w + Math.abs(at.ny) * h) / 2 + (st.gap ?? GAP);
  const keep = (v: number, half: number, all: number) => Math.max(half + 2, Math.min(all - half - 2, v));
  return { left: keep(st.w / 2 + (at.x - st.cx) * st.scale + at.nx * off, w / 2, st.w), top: keep(st.h / 2 - (at.y - st.cy) * st.scale - at.ny * off, h / 2, st.h) };
}

/** Beside the middle of a line, on the side away from `from`; above it when there is no such side. */
export function besideLine(a: readonly [number, number], b: readonly [number, number], from?: readonly [number, number]): Spot {
  const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let nx = (a[1] - b[1]) / n, ny = (b[0] - a[0]) / n;
  const out = from ? (x - from[0]) * nx + (y - from[1]) * ny : 0;
  if (Math.abs(out) > 1e-6 ? out < 0 : ny < 0 || (ny === 0 && nx < 0)) [nx, ny] = [-nx, -ny];
  return { x, y, nx, ny };
}

/** Which way is out of the drawing from a line or curve, square to the straight way between its ends. */
export function outwards(s: SketchData, id: string): [number, number] {
  const e = s.entities.find((x) => x.id === id), box = sketchExtent(s);
  if (!e || e.kind === 'circle' || !box) return [0, 1];
  const at = (k: string) => { const p = s.points.find((q) => q.id === k)!; return [p.x, p.y] as const; };
  const { nx, ny } = besideLine(at(e.a), at(e.b), [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2]);
  return [nx, ny];
}

export interface SizeItem { id: string; name: string; mm: number; typed: string | null; at: Spot }

/** Every line, circle and curve with its size and the place for it. */
export function sizeItems(s: SketchData): SizeItem[] {
  const P = new Map(s.points.map((p) => [p.id, [p.x, p.y] as const]));
  const box = sketchExtent(s);
  const middle = box ? ([(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2] as const) : undefined;
  const count = { line: 0, circle: 0, arc: 0 };
  let rounded = 0;
  const spot = (e: SketchEntity, mm: number): Spot => {
    if (e.kind === 'line') return besideLine(P.get(e.a)!, P.get(e.b)!, middle);
    const [x, y] = P.get(e.c)!;
    if (e.kind === 'circle') return { x, y: y + e.r, nx: 0, ny: 1 };
    const a = P.get(e.a)!, b = P.get(e.b)!, from = Math.atan2(a[1] - y, a[0] - x);
    let to = Math.atan2(b[1] - y, b[0] - x);
    if (to <= from) to += 2 * Math.PI;
    const nx = Math.cos((from + to) / 2), ny = Math.sin((from + to) / 2);
    return { x: x + (nx * mm) / 2, y: y + (ny * mm) / 2, nx, ny };
  };
  return s.entities.map((e) => {
    const { mm, typed, corner } = entitySize(s, e.id)!;
    if (corner) return { id: e.id, name: `Round corner ${++rounded}`, mm, typed, at: spot(e, 2 * mm) };
    return { id: e.id, name: `${{ line: 'Line', circle: 'Circle', arc: 'Curve' }[e.kind]} ${++count[e.kind]}`, mm, typed, at: spot(e, mm) };
  });
}

interface LabelsProps {
  items: SizeItem[];
  stage: Stage;
  L: Lengths;
  /** Has the field instead. */
  chosen: string | null;
  over: string | null;
  /** A typed size that is in the way of another. */
  clash: string | null;
  /** The pointer is drawing: it goes through the sizes. */
  through: boolean;
  onChoose: (id: string) => void;
}

/** Typed sizes, the measured one under the pointer, and with the keyboard any of them: one Tab stop, then the arrow keys. */
export const SizeLabels = memo(function SizeLabels({ items, stage, L, chosen, over, clash, through, onChoose }: LabelsProps) {
  const [at, setAt] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const shown = items.filter((i) => i.id !== chosen);
  const stop = shown.some((i) => i.id === at) ? at : shown[0]?.id;
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...box.current!.querySelectorAll('button')], i = all.indexOf(e.target as HTMLButtonElement);
    all[(i + step + all.length) % all.length]?.focus();
  };
  if (!shown.length) return null;
  return (
    <div ref={box} role="group" aria-label="Sizes on the drawing. The arrow keys go from line to line, Enter changes the size" className={through ? 'sk-sizes through' : 'sk-sizes'} onKeyDown={onKeyDown}>
      {shown.map((i) => {
        const text = L.len(i.mm, 2);
        return (
          <button key={i.id} type="button" tabIndex={i.id === stop ? 0 : -1} data-testid={`sk-size-${i.id}`} data-typed={i.typed ? true : undefined}
            className={`sk-size ${i.typed ? 'typed' : ''} ${over === i.id ? 'over' : ''} ${clash && clash === i.typed ? 'clash' : ''}`}
            style={place(i.at, text.length * 7 + 12, 22, stage)} aria-label={`${i.name}: ${text}${i.typed ? ', typed' : ''}`}
            title={i.typed ? 'You typed this size, so it is kept. Click to change it' : undefined}
            onFocus={() => setAt(i.id)} onClick={() => onChoose(i.id)}>
            {text}
          </button>
        );
      })}
    </div>
  );
});

interface FieldProps {
  at: Spot;
  stage: Stage;
  L: Lengths;
  mm: number;
  typed: boolean;
  /** What is being typed; null shows the size as it is. */
  draft: string | null;
  /** The line is still being drawn: the pointer goes through the field. */
  live: boolean;
  /** It is how round a corner is, or how far a line bends. */
  what: 'Round' | 'Bend' | null;
  /** The button that chooses one more thing. */
  more?: React.ReactNode;
  onDraft: (text: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}

/** The size of the chosen line, or of the one being drawn, ready to type. */
export const SizeField = forwardRef<HTMLInputElement, FieldProps>(function SizeField({ at, stage, L, mm, typed, draft, live, what, more, onDraft, onKeyDown, onBlur }, ref) {
  // As wide as its words are in the font of this computer.
  const box = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState({ w: 96, h: 30 });
  useLayoutEffect(() => {
    const w = box.current!.offsetWidth, h = box.current!.offsetHeight;
    if (w !== size.w || h !== size.h) setSize({ w, h });
  }, [size.w, size.h, what, live, more]);
  return (
    <span ref={box} className={`sk-size-field ${typed || draft !== null ? 'typed' : ''} ${live ? 'live' : ''}`} style={place(at, size.w, size.h, stage)}>
      {what && <span aria-hidden="true">{what}</span>}
      {/* While nothing is typed, undo belongs to the drawing and not to this field. */}
      <input ref={ref} data-testid="sk-size-field" data-drawing-undo={draft === null ? true : undefined} aria-label={live ? `Length of this line, ${L.unit}` : what === 'Round' ? `How round this corner is, ${L.unit}` : what ? `How far this line bends, ${L.unit}. Below 0 it bends inwards` : `Size, ${L.unit}`}
        title={what === 'Round' ? 'How round the corner is. 0 makes it sharp again' : what ? 'How far the line bends. 0 makes it straight, and below 0 it bends inwards' : typed ? 'Type a new size. Empty it to let go of this size' : 'Type a size to keep it'}
        value={draft ?? L.num(mm, 2)} inputMode="decimal" spellCheck={false} autoComplete="off"
        onChange={(e) => onDraft(e.target.value)} onKeyDown={onKeyDown} onBlur={onBlur} />
      <span aria-hidden="true">{L.unit}</span>
      {more}
    </span>
  );
});

/** Wide and High of the chosen shape, or of the whole drawing. */
export function ShapeSize({ sketch, title, ids, round, even, onEven, onSize }: {
  sketch: SketchData; title: string; ids: ReadonlySet<string> | undefined; round: boolean; even: boolean; onEven: (on: boolean) => void; onSize: (side: 'wide' | 'high', mm: number) => void;
}) {
  const box = useMemo(() => sketchExtent(sketch, ids), [sketch, ids]);
  if (!box) return null;
  const sides = ([['wide', 'Wide', 0], ['high', 'High', 1]] as const).map(([side, label, i]) => ({ side, label, mm: Number((box.max[i] - box.min[i]).toFixed(4)) }));
  if (!sides.some((k) => k.mm > 0)) return null;
  return (
    <fieldset className="section" data-testid="sk-shape-size">
      <legend>{title}</legend>
      {sides.map(({ side, label, mm }) => <NumberField key={side} label={label} value={mm} decimals={mm % 1 ? 2 : undefined} min={0.001} max={10000} disabled={!mm} testId={`sk-${side}`} onCommit={(v) => onSize(side, v)} />)}
      <label className="check" title={round ? 'Circles and curves stay round, so this shape always keeps its proportions' : undefined}>
        <input type="checkbox" checked={even || round} disabled={round} onChange={(e) => onEven(e.target.checked)} data-testid="sk-even" />
        Keep proportions
      </label>
    </fieldset>
  );
}

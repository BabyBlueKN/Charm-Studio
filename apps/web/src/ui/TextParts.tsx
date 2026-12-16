/**
 * Choices shared by the page for one name and the page for several: how many names, and the shape
 * of the cookie shown as pictures. Presentation only; the shapes are drawn by the real outline code.
 */
import { useMemo } from 'react';
import { ListPlus, Type } from 'lucide-react';
import { shapeOutline } from '@charm-studio/contours';
import { BACKING_SHAPE_NAMES, defaultBackingSettings, type BackingSettings } from '@charm-studio/document';
import { boundsOfRegions, regionsPath } from './StartParts';

type Shape = BackingSettings['shape'];

/** One name or a list of them. */
export function HowMany({ several, onOne, onSeveral }: { several: boolean; onOne: () => void; onSeveral: () => void }) {
  return (
    <div className="how-many" role="radiogroup" aria-label="How many names">
      <button type="button" role="radio" aria-checked={!several} className={several ? '' : 'on'} onClick={() => several && onOne()} data-testid="names-one"><Type size={16} aria-hidden /> One name</button>
      <button type="button" role="radio" aria-checked={several} className={several ? 'on' : ''} onClick={() => !several && onSeveral()} data-testid="text-several"><ListPlus size={16} aria-hidden /> Several names</button>
    </div>
  );
}

/** In the order shown; a shape of the user's own is chosen later, on the stamp. */
const SHAPES: readonly Shape[] = ['pill', 'roundedRect', 'rectangle', 'ellipse', 'cloud', 'auto', 'circle', 'square', 'heart', 'star'];
const SHORT: Partial<Record<Shape, string>> = { pill: 'Rounded bar', auto: 'Around letters', roundedRect: 'Soft corners', ellipse: 'Oval' };
const WIDE = new Set<Shape>(['pill', 'roundedRect', 'rectangle', 'ellipse', 'cloud']);
const SCRIBBLE = 'M9 19 C9 11 17 11 17 18 C17 24 10 24 11 18 M17 12 L18 22 C22 23 22 10 25 11 C27 12 22 22 27 22 C32 22 32 13 35 13 C38 14 34 22 39 20';

function ShapeIcon({ shape }: { shape: Shape }) {
  const icon = useMemo(() => {
    if (shape === 'auto') return null;
    const rs = shapeOutline({ ...defaultBackingSettings(), shape, cornerRadiusMm: 6 }, WIDE.has(shape) ? 42 : 28, WIDE.has(shape) ? 24 : 28);
    const b = boundsOfRegions(rs)!;
    return { d: regionsPath(rs), x: (b.x0 + b.x1) / 2, y: -(b.y0 + b.y1) / 2 };
  }, [shape]);
  if (!icon) {
    return (
      <svg viewBox="0 0 48 34" aria-hidden>
        <path d={SCRIBBLE} className="shape-around-line" />
        <path d={SCRIBBLE} className="shape-around" />
        <path d={SCRIBBLE} className="shape-letters" />
      </svg>
    );
  }
  return <svg viewBox={`${icon.x - 24} ${icon.y - 17} 48 34`} aria-hidden><path d={icon.d} className="shape-dough" /></svg>;
}

export function ShapePicker({ value, onChange, testId, label = 'Cookie shape' }: { value: Shape; onChange: (s: Shape) => void; testId: string; label?: string }) {
  return (
    <div className="shape-choices" role="radiogroup" aria-label={label} data-testid={testId}>
      {SHAPES.map((s) => (
        <button key={s} type="button" role="radio" aria-checked={s === value} className={s === value ? 'on' : ''} onClick={() => onChange(s)} data-testid={`${testId}-${s}`}>
          <ShapeIcon shape={s} />
          <span>{SHORT[s] ?? BACKING_SHAPE_NAMES[s]}</span>
        </button>
      ))}
    </div>
  );
}

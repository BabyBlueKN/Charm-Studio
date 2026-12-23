/** "Your shapes" of the drawing page: a row for each shape, and one in amber for a line that is not a shape yet. */
import { Circle, Square, TriangleAlert } from 'lucide-react';
import type { DrawnShape } from '@charm-studio/sketch';
import { shapeNames } from './words';

export function ShapeList({ shapes, chosen, onLight, onChoose }: {
  shapes: readonly DrawnShape[]; chosen: readonly string[]; onLight: (s: DrawnShape | null) => void; onChoose: (s: DrawnShape) => void;
}) {
  const names = shapeNames(shapes);
  return (
    <section className="section" aria-labelledby="your-shapes">
      <h3 id="your-shapes" className="draw-heading">Your shapes</h3>
      {!shapes.length && <p className="hint">Each shape you draw gets a row here.</p>}
      <ul className="shape-list" data-testid="sk-shapes" onPointerLeave={() => onLight(null)}>
        {shapes.map((s, i) => {
          const Icon = s.state !== 'closed' ? TriangleAlert : s.circle ? Circle : Square;
          return (
            <li key={s.outline[0]}>
              <button type="button" className={`shape-row ${s.state}`} data-testid="sk-shape" aria-pressed={chosen.some((id) => s.ids.has(id))}
                onPointerEnter={() => onLight(s)} onFocus={() => onLight(s)} onBlur={() => onLight(null)} onClick={() => onChoose(s)}>
                <Icon size={16} aria-hidden />
                <span>{names[i]}</span>
                {s.holes.length > 0 && <small>{s.holes.length === 1 ? 'with a hole' : `with ${s.holes.length} holes`}</small>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

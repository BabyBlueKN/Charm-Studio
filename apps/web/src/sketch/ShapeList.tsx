/** "Your shapes" of the drawing page: a row for each shape, and one in amber for a line that is not a shape yet. */
import { Circle, Minus, Square, TriangleAlert } from 'lucide-react';
import type { DrawnShape } from '@charm-studio/sketch';
import type { CookieShapes } from './cookieOutline';
import { shapeNames } from './words';

export function ShapeList({ shapes, cookie, chosen, onLight, onChoose }: {
  shapes: readonly DrawnShape[]; /** The shapes of a cookie, by what they become. */ cookie: CookieShapes | null; chosen: readonly string[]; onLight: (s: DrawnShape | null) => void; onChoose: (s: DrawnShape) => void;
}) {
  const names = shapeNames(shapes);
  const rows = cookie?.rows ?? shapes.map((shape, i) => ({ shape, name: names[i]!, look: shape.state !== 'closed', note: shape.holes.length ? (shape.holes.length === 1 ? 'with a hole' : `with ${shape.holes.length} holes`) : null }));
  /** The arrows go from row to row, as in every list. */
  const onKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const all = [...e.currentTarget.querySelectorAll('button')], i = all.indexOf(e.target as HTMLButtonElement);
    const to = { ArrowDown: Math.min(i + 1, all.length - 1), ArrowUp: Math.max(i - 1, 0), Home: 0, End: all.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    all[to]!.focus();
  };
  return (
    <section className="section" aria-labelledby="your-shapes">
      <h3 id="your-shapes" className="draw-heading">Your shapes</h3>
      {!shapes.length && <p className="hint">Each shape you draw gets a row here.</p>}
      <ul className="shape-list" data-testid="sk-shapes" onKeyDown={onKeyDown} onPointerLeave={() => onLight(null)}>
        {rows.map(({ shape: s, name, note, look }) => {
          const Icon = look ? TriangleAlert : s.state !== 'closed' ? Minus : s.circle ? Circle : Square;
          return (
            <li key={s.outline[0]}>
              <button type="button" className={`shape-row ${look ? 'look' : ''}`} data-testid="sk-shape" aria-pressed={(cookie ? s.outline : [...s.ids]).some((id) => chosen.includes(id))}
                onPointerEnter={() => onLight(s)} onFocus={() => onLight(s)} onBlur={() => onLight(null)} onClick={() => onChoose(s)}>
                <Icon size={16} aria-hidden />
                <span>{name}</span>
                {note && <small>{note}</small>}
              </button>
            </li>
          );
        })}
      </ul>
      {cookie?.rows.some((r) => r.note === 'pressed') && <p className="hint sk-legend" data-testid="sk-pressed-key"><i className="key-press" aria-hidden /> Pressed by the stamp</p>}
    </section>
  );
}

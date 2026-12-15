/**
 * Artwork shapes for stamps: drag one onto a stamp in the 3D view or onto the 2D artwork view, or
 * click to add it at the middle of the active stamp. The shape becomes a separately editable
 * raised piece on the stamp's artwork base.
 */
import { useMemo } from 'react';
import { COOKIE_SHAPES, cookieShape, cookieShapeBox, type CookieShape } from '@charm-studio/contours';
import { toast, useApp } from '../state/app';
import { addShapePiece } from '../state/artwork';
import { designBounds } from '../state/design';
import { activeStamp } from '../state/workspace';
import { ART_SHAPE_MIME } from './ArtworkView';

function ShapeIcon({ id }: { id: CookieShape }) {
  const path = useMemo(() => {
    const [w, h] = cookieShapeBox(id, 20);
    return cookieShape(id, w, h).map((g) => g.outer.map(([x, y], i) => `${i ? 'L' : 'M'}${(x + 12).toFixed(2)} ${(12 - y).toFixed(2)}`).join('') + 'Z').join('');
  }, [id]);
  return <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden><path d={path} fill="currentColor" /></svg>;
}

export function ArtworkPalette() {
  const stamp = useApp((s) => activeStamp(s.project, s.selection));
  const add = (id: CookieShape) => {
    if (!stamp) return toast('Select a stamp first, or drag the shape onto one.', 'info');
    const b = stamp.artwork.design ? designBounds(stamp.artwork.design) : null;
    addShapePiece(stamp.id, id, b ? [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2] : [0, 0]);
  };
  return (
    <>
      <h2 className="panel-title" title="Raised artwork for a stamp: drag onto the stamp, or click to add to the selected one">Stamp artwork</h2>
      <div className="library-grid art-palette" data-testid="art-palette">
        {COOKIE_SHAPES.map((s) => (
          <button
            key={s.id}
            type="button"
            className="library-item"
            title={`${s.label}: drag onto a stamp (3D or 2D view), or click to add to ${stamp ? stamp.name : 'the selected stamp'}`}
            aria-label={`Add ${s.label} artwork`}
            draggable
            data-testid={`art-shape-${s.id}`}
            onDragStart={(e) => {
              e.dataTransfer.setData(ART_SHAPE_MIME, s.id);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => add(s.id)}
          >
            <ShapeIcon id={s.id} />
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * Artwork shapes for stamps: drag one onto a stamp in the 3D view or onto the 2D artwork view, or
 * click to add it at the middle of the active stamp. The shape becomes a separately editable
 * raised piece on the stamp's artwork base.
 */
import { useMemo, useRef, useState } from 'react';
import { ChevronDown, Image, Type } from 'lucide-react';
import { textDefaults } from '@charm-studio/defaults';
import { COOKIE_SHAPES, cookieShape, cookieShapeBox, type CookieShape } from '@charm-studio/contours';
import { toast, useApp } from '../state/app';
import { addArtwork, artworkCentre, type ArtworkPayload } from '../state/artwork';
import { activeStamp } from '../state/workspace';
import { useSimple } from '../state/uiMode';
import { ART_SHAPE_MIME, ART_TEXT_MIME } from './ArtworkView';
import { setArtDrag, shapeDrag } from '../state/artDrag';
import { artItem, clickToCarry } from '../state/carry';
import { useKept } from '../state/kept';
import { ART_WORDS, forgetArtWords } from '../state/artWords';
import { Tap } from './Tap';

/** The shapes people ask for first; the rest are one click away in simple mode. */
const FIRST: readonly CookieShape[] = ['heart', 'star', 'circle', 'cloud', 'egg', 'gingerbread'];
const SIMPLE_ORDER = [...COOKIE_SHAPES].sort((a, b) => (FIRST.indexOf(a.id) + 1 || 99) - (FIRST.indexOf(b.id) + 1 || 99));

function ShapeIcon({ id, size = 22 }: { id: CookieShape; size?: number }) {
  const path = useMemo(() => {
    const [w, h] = cookieShapeBox(id, 20);
    return cookieShape(id, w, h).map((g) => g.outer.map(([x, y], i) => `${i ? 'L' : 'M'}${(x + 12).toFixed(2)} ${(12 - y).toFixed(2)}`).join('') + 'Z').join('');
  }, [id]);
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden><path d={path} fill="currentColor" /></svg>;
}

export function ArtworkPalette({ onAdded }: { onAdded?: () => void } = {}) {
  const stamp = useApp((s) => activeStamp(s.project, s.selection));
  // Typed and not on the stamp yet: still here when the window was closed in between.
  const [text, setText] = useKept(ART_WORDS, () => '');
  const simple = useSimple();
  const [all, setAll] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  /** How the picture button was pressed: a mouse click carries the picture, the keyboard adds it. */
  const pictureClick = useRef(0);
  const add = (what: ArtworkPayload) => {
    if (!stamp) return toast('Select a stamp first, or drag the artwork onto one.', 'info');
    void addArtwork(stamp.id, what, artworkCentre(stamp)).then((there) => { if (there && what.kind === 'text') forgetArtWords(what.text); });
    onAdded?.();
  };
  const list = !simple ? COOKIE_SHAPES : all ? SIMPLE_ORDER : SIMPLE_ORDER.slice(0, FIRST.length);
  return (
    <>
      <h2 className="panel-title" title="Raised artwork for a stamp: drag onto the stamp, or click to add to the selected one">{simple ? `Put on ${stamp ? stamp.name : 'a stamp'}` : 'Stamp artwork'}</h2>
      {simple && <p className="add-hint"><Tap>Click one, then click where it should go.</Tap></p>}
      <div className="library-grid art-palette" data-testid="art-palette">
        {list.map((s) => (
          <button
            key={s.id}
            type="button"
            className="library-item"
            title={simple ? `Add: ${s.label}` : `${s.label}: drag onto a stamp (3D or 2D view), or click to add to ${stamp ? stamp.name : 'the selected stamp'}`}
            aria-label={simple ? undefined : `Add ${s.label} artwork`}
            draggable
            data-testid={`art-shape-${s.id}`}
            onDragStart={(e) => {
              e.dataTransfer.setData(ART_SHAPE_MIME, s.id);
              setArtDrag(shapeDrag(s.id, s.label));
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onDragEnd={() => { setArtDrag(null); onAdded?.(); }}
            onClick={(e) => clickToCarry(e, artItem({ kind: 'shape', shape: s.id }, s.label), () => add({ kind: 'shape', shape: s.id }))}
          >
            <ShapeIcon id={s.id} size={simple ? 34 : 22} />
            {simple && <span>{s.label.replace('Gingerbread', 'Cookie')}</span>}
          </button>
        ))}
      </div>
      {simple && !all && <button type="button" className="btn btn-small add-more" data-testid="art-more" onClick={() => setAll(true)}><ChevronDown aria-hidden /> More shapes</button>}
      <div className="art-palette-row">
        <input type="text" className="text-input" value={text} placeholder={simple ? 'Type some words' : 'Text'} aria-label={simple ? 'Words to add' : 'Artwork text'} maxLength={textDefaults.limits.maxChars} data-testid="art-text"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && text.trim() && add({ kind: 'text', text })} />
        <button type="button" className={simple ? 'btn' : 'icon-btn'} disabled={!text.trim()} draggable={!!text.trim()} data-testid="art-text-add"
          title={simple ? 'Put these words on the stamp' : 'Add this text as raised artwork: drag onto a stamp (3D or 2D view), or click to add to the selected one'} aria-label={simple ? 'Add the words' : 'Add text artwork'}
          onDragStart={(e) => {
            e.dataTransfer.setData(ART_TEXT_MIME, text.trim());
            e.dataTransfer.effectAllowed = 'copy';
            setArtDrag({ label: `"${text.trim()}"`, outlines: [] });
          }}
          onDragEnd={() => setArtDrag(null)}
          onClick={(e) => clickToCarry(e, artItem({ kind: 'text', text }, `"${text.trim()}"`), () => add({ kind: 'text', text }))}>
          <Type size={15} aria-hidden />{simple && ' Add'}
        </button>
        <button type="button" className={simple ? 'btn add-picture' : 'icon-btn'} title={simple ? 'Choose a picture file. You can also drop one onto the stamp.' : 'Add a picture (PNG, JPEG, WebP, SVG) as raised artwork; picture files can also be dropped onto a stamp'} aria-label={simple ? undefined : 'Add picture artwork'} onClick={(e) => { pictureClick.current = e.detail; file.current?.click(); }}>
          <Image size={15} aria-hidden />{simple && ' Add a picture'}
        </button>
        <input ref={file} type="file" hidden accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml" data-testid="art-picture"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) clickToCarry({ detail: pictureClick.current }, artItem({ kind: 'picture', file: f }, f.name), () => add({ kind: 'picture', file: f }));
          }} />
      </div>
    </>
  );
}

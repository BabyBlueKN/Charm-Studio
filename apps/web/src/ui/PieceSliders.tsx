import { useSimple } from '../state/uiMode';
import { useRef, useState } from 'react';
import { isEffectivelyLocked, type StampNode } from '@charm-studio/document';
import { Image, PenLine, Ruler } from 'lucide-react';
import { makePiecesEditable } from '../state/design';
import { toast, useApp } from '../state/app';
import { setPiecesHeight, widenLines } from '../state/artwork';
import { openPage } from '../state/pages';
import { editPicture } from './stampActions';
import { placeIn, useViewRoom } from './viewRoom';

export function PictureActions({ stamp, select }: { stamp: StampNode; select?: () => void }) {
  const locked = useApp((s) => isEffectivelyLocked(s.project, stamp.id));
  const props = { type: 'button', className: select ? 'art-tool' : 'btn', style: { fontSize: 12, minHeight: 32 } } as const;
  return <>
    <button {...props} data-testid="set-edit-artwork" title="Edit the picture in the 2D view" onClick={select ?? (() => editPicture(stamp.id))}><PenLine aria-hidden /> Edit</button>
    {!select && !stamp.artwork.design && stamp.artwork.detail.length > 0 && (
      <button {...props} disabled={locked} title="Split the picture into pieces to edit them here in 3D" onClick={() => {
        const result = makePiecesEditable(stamp);
        if (!result.ok) toast(result.message, 'error');
      }}>Split picture</button>
    )}
    {!stamp.artwork.text && <button {...props} disabled={locked} data-testid="stamp-replace-artwork" title="Replace the picture and keep the cutter and handle" onClick={() => openPage('picture', stamp.id)}><Image aria-hidden /> Replace</button>}
    <button {...props} data-testid="set-more-sizes" title="Make more sizes of this cookie and keep this one" onClick={() => openPage('sizes', stamp.id)}><Ruler aria-hidden /> Sizes</button>
  </>;
}

function Slider({ label, value, min, max, disabled, commit }: {
  label: string; value: number; min: number; max: number; disabled: boolean; commit: (v: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const dragging = useRef(false);
  return <label style={{ display: 'grid', gridTemplateColumns: '96px 1fr 54px', alignItems: 'center', fontSize: 12 }}>
    {label}
    <input type="range" aria-label={label} min={min} max={max} step={0.1} value={draft ?? value} aria-valuetext={(draft ?? value).toFixed(1) + ' mm'} disabled={disabled}
      style={{ minWidth: 0, height: 32, margin: 0, accentColor: 'var(--accent)' }}
      onKeyDown={e => e.stopPropagation()}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onChange={(e) => {
        if (dragging.current) setDraft(e.target.valueAsNumber);
        else commit(e.target.valueAsNumber);
      }}
      onPointerUp={() => {
        dragging.current = false;
        if (draft !== null && draft !== value) commit(draft);
        setDraft(null);
      }}
      onLostPointerCapture={() => { dragging.current = false; setDraft(null); }}
    />
    <span style={{ textAlign: 'right' }}>{(draft ?? value).toFixed(1)} mm</span>
  </label>;
}

/** The box with the two sliders, px. */
const BOX = 270, TALL = 76;

export function PieceSliders({ stamp, ids, x, y }: { stamp: StampNode; ids: readonly string[]; x: number; y: number }) {
  const simple = useSimple();
  const [busy, setBusy] = useState(false);
  const host = useRef<HTMLDivElement>(null), room = useViewRoom(host);
  const locked = useApp((s) => isEffectivelyLocked(s.project, stamp.id));
  const d = stamp.artwork.design!;
  const pieces = d.entities.filter(e => ids.includes(e.id));
  const height = d.treatments.find(t => t.id === pieces[0]?.treatmentId)?.heightMm;
  if (height === undefined) return null;
  const disabled = busy || locked || pieces.some(e => e.locked);
  // Where it would lie on other controls it stays away: the properties of the piece have the same two settings.
  const at = room && placeIn(room, x - BOX / 2, Math.min(Math.max(44, y), room.bottom - 106), BOX, TALL);
  if (!at) return <div ref={host} hidden />;
  return <div ref={host} role="group" aria-label="Change selected pieces" data-testid="piece-sliders" data-count={pieces.length}
    style={{ position: 'absolute', zIndex: 3, width: BOX, padding: '4px 10px', borderRadius: 'var(--radius)', background: 'var(--panel)', boxShadow: 'var(--shadow-float)',
      ...at }}>
    <Slider label="Line thickness &plusmn;" value={0} min={-1} max={1} disabled={disabled} commit={(delta) => {
      if (!delta) return;
      setBusy(true);
      void widenLines(stamp.id, ids, delta).finally(() => setBusy(false));
    }} />
    <Slider label={stamp.settings.mode === 'emboss' ? 'Depth' : simple ? 'Height' : 'Raised height'} value={height} min={0.1} max={Math.max(6, height)} disabled={disabled}
      commit={v => void setPiecesHeight(stamp.id, ids, v)} />
  </div>;
}

import { useSimple } from '../state/uiMode';
import { useRef, useState } from 'react';
import { isEffectivelyLocked, type StampNode } from '@charm-studio/document';
import { Image, PenLine, Ruler } from 'lucide-react';
import { makePiecesEditable } from '../state/design';
import { toast, useApp } from '../state/app';
import { setPiecesHeight } from '../state/artwork';
import { previewLines, setLines } from '../state/lineMarks';
import { useLengths } from '../state/units';
import { InsideChoice, lineNote, useLineView } from './lineControls';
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

/** Keys that follow each other within this time are one change (ms). */
const KEYS_MS = 450;

function Slider({ label, value, min, max, step = 0.1, words, disabled, draw, commit }: {
  label: string; value: number; min: number; max: number; step?: number; words: (v: number) => string; disabled: boolean;
  /** Called while it moves, and with null when nothing came of it. */
  draw?: (v: number | null) => void; commit: (v: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const dragging = useRef(false), keys = useRef<{ timer: number; v: number } | null>(null);
  // Always the newest: a key's change is made a moment after the key.
  const latest = useRef(commit);
  latest.current = commit;
  const finish = () => {
    const k = keys.current;
    if (!k) return;
    clearTimeout(k.timer);
    keys.current = null;
    setDraft(null);
    latest.current(k.v);
  };
  const shown = draft ?? value;
  return <label style={{ display: 'grid', gridTemplateColumns: '92px 1fr 88px', alignItems: 'center', fontSize: 12 }}>
    {label}
    <input type="range" aria-label={label} min={min} max={max} step={step} value={shown} aria-valuetext={words(shown)} disabled={disabled}
      style={{ minWidth: 0, height: 32, margin: 0, accentColor: 'var(--accent)', touchAction: 'none' }}
      onKeyDown={e => e.stopPropagation()}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onChange={(e) => {
        const v = e.target.valueAsNumber;
        setDraft(v);
        draw?.(v);
        if (dragging.current) return;
        if (keys.current) clearTimeout(keys.current.timer);
        keys.current = { v, timer: window.setTimeout(finish, KEYS_MS) };
      }}
      onBlur={finish}
      onPointerUp={() => {
        dragging.current = false;
        if (draft !== null && draft !== value) commit(draft);
        else draw?.(null);
        setDraft(null);
      }}
      onLostPointerCapture={() => { if (dragging.current) draw?.(null); dragging.current = false; if (!keys.current) setDraft(null); }}
    />
    <span style={{ textAlign: 'right' }}>{words(shown)}</span>
  </label>;
}

/** The box, px: three sliders and the row for the inside. */
const BOX = 310, TALL = 144, NOTE = 20;
/** How far above something the box starts to end just over it. */
export const SLIDERS_ABOVE = TALL + NOTE + 12, SLIDERS_WIDE = BOX;

export function PieceSliders({ stamp, ids, x, y }: { stamp: StampNode; ids: readonly string[]; x: number; y: number }) {
  const simple = useSimple(), L = useLengths();
  const host = useRef<HTMLDivElement>(null), room = useViewRoom(host);
  const locked = useApp((s) => isEffectivelyLocked(s.project, stamp.id));
  const view = useLineView(stamp, ids);
  const d = stamp.artwork.design!;
  const pieces = d.entities.filter(e => ids.includes(e.id));
  const height = d.treatments.find(t => t.id === pieces[0]?.treatmentId)?.heightMm;
  if (height === undefined) return null;
  const emboss = stamp.settings.mode === 'emboss';
  const disabled = locked || pieces.some(e => e.locked), still = disabled || !view || pieces.every(e => e.excluded);
  const note = view && lineNote(view, emboss);
  // Where it would lie on other controls it stays away: the properties of the piece have the same settings.
  const at = room && placeIn(room, x - BOX / 2, Math.min(Math.max(44, y), room.bottom - TALL - NOTE - 10), BOX, TALL + NOTE);
  if (!at) return <div ref={host} hidden />;
  return <div ref={host} role="group" aria-label="Change selected pieces" data-testid="piece-sliders" data-count={pieces.length} data-ready={!!view}
    style={{ position: 'absolute', zIndex: 3, width: BOX, boxSizing: 'border-box', padding: '4px 10px 6px', borderRadius: 'var(--radius)', background: 'var(--panel)', boxShadow: 'var(--shadow-float)',
      ...at }}>
    <Slider label="Line thickness" value={view?.widthMm ?? 0} min={view?.widthMm ? view.ends[0] : 0} max={view?.widthMm ? view.ends[1] : 1} disabled={still || view.widthMm === null}
      words={(v) => !view ? 'Measuring…' : view.widthMm === null ? 'No line' : `${view.about ? 'about ' : ''}${L.len(v, Math.abs(v * 10 - Math.round(v * 10)) > 1e-6 ? 2 : 1)}`}
      draw={(v) => void previewLines(v === null ? null : { widthMm: v })} commit={(v) => void setLines({ widthMm: v })} />
    <Slider label="Smooth lines" value={Math.round((view?.smooth ?? 0) * 100)} min={0} max={100} step={5} disabled={still} words={(v) => `${v} %`}
      draw={(v) => void previewLines(v === null ? null : { smooth: v / 100 })} commit={(v) => void setLines({ smooth: v / 100 })} />
    <Slider label={emboss ? 'Depth' : simple ? 'Height' : 'Raised height'} value={height} min={0.1} max={Math.max(6, height)} disabled={disabled} words={(v) => L.len(v, 1)}
      commit={v => void setPiecesHeight(stamp.id, ids, v)} />
    <div style={{ display: 'grid', gridTemplateColumns: '92px 1fr', alignItems: 'center', minHeight: 36, fontSize: 12 }}>
      <span>Inside</span>
      {view?.choices.length ? <InsideChoice view={view} disabled={still} small /> : <span style={{ color: 'var(--text-2)' }}>{view ? 'A drawn line has none' : ''}</span>}
    </div>
    {note && <p role="status" style={{ margin: '4px 0 0', fontSize: 12, lineHeight: '16px', color: 'var(--text-2)' }}>{note}</p>}
  </div>;
}

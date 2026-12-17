/**
 * Properties of the selected artwork pieces (shown above the stamp's own properties): position,
 * size, rotation and raised height, all typed in millimetres. Position is the centre of the
 * selection in artwork coordinates; height is measured from the stamp's working face. In simple mode
 * they are the whole panel: the piece's picture, size and depth, and the four things people do next.
 */
import { useEffect, useState } from 'react';
import { studioDefaults } from '@charm-studio/defaults';
import type { StampNode } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import { copyPieces, movePieces, removePieces, rotatePieces, scalePieces, setPiecesHeight, setPiecesHidden, setPiecesLocked, solidPieces, widenLines } from '../state/artwork';
import { piecesBounds } from '../state/design';
import { useLengths } from '../state/units';
import { activeStamp, clearPieces, livePieces, useWorkspace } from '../state/workspace';
import { ChevronLeft, CircleDot, Copy, Eye, EyeOff, Lock, Minus, Plus, Trash2 } from 'lucide-react';
import { useSimple } from '../state/uiMode';
import { ThinNotice } from './DesignPieces';
import { PiecePicture } from './PartPicture';
import { pieceName } from './simpleParts';
import { GroupButtons } from './GroupButtons';
import { NumberField, NumberHint } from './NumberField';
import { Section } from './Section';

/** Thicker and thinner lines: one step for each press, for every chosen piece. */
function LineThickness({ stampId, ids, disabled, plain = false }: { stampId: string; ids: readonly string[]; disabled: boolean; plain?: boolean }) {
  const L = useLengths();
  const [busy, setBusy] = useState(false);
  const step = studioDefaults.lineWidthStepMm;
  const change = async (by: number) => {
    setBusy(true);
    await widenLines(stampId, ids, by);
    setBusy(false);
  };
  const body = (
    <>
      <div className="simple-pair">
        <button type="button" className="btn" disabled={disabled || busy} data-testid="piece-thinner" onClick={() => void change(-step)}><Minus aria-hidden /> Thinner</button>
        <button type="button" className="btn" disabled={disabled || busy} data-testid="piece-thicker" onClick={() => void change(step)}><Plus aria-hidden /> Thicker</button>
      </div>
      <p className="hint">Each press changes the lines by {L.len(step, 2)}. Lines never run together or get too thin to print.</p>
    </>
  );
  return plain ? body : <Section kind="shape" title="Line thickness" id="piece-lines">{body}</Section>;
}

export function ArtworkSelection() {
  const stamp = useApp((s) => activeStamp(s.project, s.selection));
  const sel = useWorkspace((s) => s.pieceSel);
  const view = useWorkspace((s) => s.view);
  const simple = useSimple();
  const d = stamp?.artwork.design;
  const ids = livePieces(stamp, sel);
  // "Rotate by" shows the total turned by this field for exactly this selection and this state of
  // the design; a new selection, an undo or any other edit starts again from 0.
  const key = `${stamp?.id}:${ids.join(',')}`;
  const [turn, setTurn] = useState<{ key: string; deg: number; design: unknown }>({ key: '', deg: 0, design: null });
  const turned = turn.key === key && turn.design === d ? turn.deg : 0;
  useEffect(() => {
    setTurn((t) => (t.key === key ? t : { key, deg: 0, design: null }));
  }, [key]);
  // In the 3D-only view the stamp's "Artwork pieces" section has these fields next to its map.
  if (!stamp || !d || !ids.length || (view === '3d' && !simple)) return null;
  const b = piecesBounds(d, ids);
  if (!b) return null;
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, w = b.max[0] - b.min[0], h = b.max[1] - b.min[1];
  const first = d.entities.find((e) => e.id === ids[0])!;
  const height = d.treatments.find((t) => t.id === first.treatmentId)?.heightMm ?? 0;
  const off = stamp.locked || ids.some((id) => d.entities.find((e) => e.id === id)?.locked);
  const name = ids.length === 1 ? (first.name ?? 'Artwork piece') : `${ids.length} artwork pieces`;
  const turnTo = (v: number) => {
    // The field shows the total turned since these pieces were selected; only the difference is applied.
    if (rotatePieces(stamp.id, ids, v - turned)) setTurn({ key, deg: v, design: (docStore.project.nodes[stamp.id] as StampNode).artwork.design ?? null });
  };
  if (simple) {
    const chosen = d.entities.filter((e) => ids.includes(e.id));
    const one = ids.length === 1;
    const locked = chosen.some((e) => e.locked), hidden = chosen.every((e) => e.excluded);
    const holes = chosen.some((e) => e.kind !== 'stroke' && e.holes.length > 0);
    const depths = new Set(chosen.map((e) => d.treatments.find((t) => t.id === e.treatmentId)?.heightMm));
    const round = (v: number) => Math.round(v * 100) / 100;
    return (
      <section className="panel inspector simple" aria-label="Properties" data-testid="piece-panel">
        <button type="button" className="btn btn-small simple-back" data-testid="piece-back" onClick={clearPieces}><ChevronLeft aria-hidden /> {stamp.name}</button>
        <header className="part-head">
          <div className="part-frame"><PiecePicture design={d} ids={ids} size={44} /></div>
          <div className="part-title">
            <h2>{one ? 'Piece of the picture' : 'Pieces of the picture'}</h2>
            <p className="piece-name" data-testid="piece-name">{one ? pieceName(first, d.entities.indexOf(first)) : `${ids.length} pieces`}</p>
            <p>Drag it in the picture to move it</p>
          </div>
        </header>
        {locked && !stamp.locked && (
          <div className="notice issue issue-info">
            <p>{one ? 'This piece is locked, so it cannot change by accident.' : 'Some of these pieces are locked.'}</p>
            <button type="button" className="btn btn-small" onClick={() => setPiecesLocked(stamp.id, ids, false)}>Unlock</button>
          </div>
        )}
        {stamp.locked && <div className="notice issue issue-info"><p>The stamp is locked. Go back to it to unlock it.</p></div>}
        <ThinNotice n={stamp} picked={ids} locked={off === true} simple />
        <div className="simple-pair">
          <button type="button" className="btn" disabled={stamp.locked} data-testid="piece-copy" onClick={() => copyPieces(stamp.id, ids)}><Copy aria-hidden /> Copy</button>
          <button type="button" className="btn" disabled={off} data-testid="piece-delete" onClick={() => removePieces(stamp.id, ids)}><Trash2 aria-hidden /> Delete</button>
          <button type="button" className="btn" disabled={off} data-testid="piece-hide" title={hidden ? 'Put it back on the stamp' : 'Leave it off the stamp. You can show it again.'} onClick={() => setPiecesHidden(stamp.id, ids, !hidden)}>
            {hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />} {hidden ? 'Show' : 'Hide'}
          </button>
          {holes
            ? <button type="button" className="btn" disabled={off} data-testid="piece-solid" title="Fill in the middle of this piece" onClick={() => solidPieces(stamp.id, ids)}><CircleDot aria-hidden /> Fill in</button>
            : <button type="button" className="btn" disabled={off} data-testid="piece-lock" title="Keep it as it is until you unlock it" onClick={() => setPiecesLocked(stamp.id, ids, true)}><Lock aria-hidden /> Lock</button>}
          <GroupButtons stampId={stamp.id} design={d} ids={ids} disabled={off} merge />
        </div>
        <Section kind="size" title="Size" id="piece-size">
          <NumberField label="Width" value={round(w)} min={0.1} slider={[1, Math.max(60, Math.ceil(w * 1.5))]} step={0.5} disabled={off || w <= 0} testId="piece-w" onCommit={(v) => void scalePieces(stamp.id, ids, v / w, [cx, cy])} />
          <NumberField label="Height" value={round(h)} min={0.1} slider={[1, Math.max(60, Math.ceil(h * 1.5))]} step={0.5} disabled={off || h <= 0} testId="piece-h" onCommit={(v) => void scalePieces(stamp.id, ids, v / h, [cx, cy])} />
          <p className="hint">Width and height change together, so the shape stays the same.</p>
        </Section>
        <LineThickness stampId={stamp.id} ids={ids} disabled={off || hidden} />
        <Section kind="turn" title="Turn" id="piece-turn">
          <NumberField label="Turned" value={turned} unit="deg" step={15} slider={[-180, 180]} disabled={off} testId="piece-rotate" onCommit={turnTo} />
        </Section>
        <Section kind="picture" title="Depth" id="piece-depth">
          <NumberField label={stamp.settings.mode === 'emboss' ? 'How far it stands out' : 'How deep it presses'} value={height} min={0.1} step={0.5} slider={[0.5, 6]} disabled={off} testId="piece-height" onCommit={(v) => void setPiecesHeight(stamp.id, ids, v)} />
          {depths.size > 1 && <p className="hint">These pieces have different depths; a new depth is given to all of them.</p>}
        </Section>
        <NumberHint />
      </section>
    );
  }
  return (
    <Section kind="picture" title="Selected artwork" id="artwork-selection">
      <p className="readout" data-testid="piece-name">
        {name} <button type="button" className="link-btn" onClick={clearPieces}>Clear</button>
      </p>
      <div className="grid-2">
        <NumberField label="X" value={cx} step={0.5} disabled={off} testId="piece-x" onCommit={(v) => void movePieces(stamp.id, ids, v - cx, 0)} />
        <NumberField label="Y" value={cy} step={0.5} disabled={off} testId="piece-y" onCommit={(v) => void movePieces(stamp.id, ids, 0, v - cy)} />
        <NumberField label="W" value={w} min={0.01} step={0.5} disabled={off || w <= 0} testId="piece-w" onCommit={(v) => void scalePieces(stamp.id, ids, v / w, [cx, cy])} />
        <NumberField label="H" value={h} min={0.01} step={0.5} disabled={off || h <= 0} testId="piece-h" onCommit={(v) => void scalePieces(stamp.id, ids, v / h, [cx, cy])} />
      </div>
      <NumberField label="Rotate by" value={turned} unit="deg" step={15} slider={[-180, 180]} disabled={off} testId="piece-rotate"
        onCommit={turnTo} />
      <NumberField label="Raised height" value={height} min={0.1} step={0.1} disabled={off} testId="piece-height" onCommit={(v) => void setPiecesHeight(stamp.id, ids, v)} />
      <LineThickness stampId={stamp.id} ids={ids} disabled={off} plain />
      <p className="hint">Width and height keep the proportions. Rotate by counts from the last other change. Height is measured from the stamp's working face, not from the build plate.</p>
    </Section>
  );
}

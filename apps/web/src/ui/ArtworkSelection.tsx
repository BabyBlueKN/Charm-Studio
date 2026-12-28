/**
 * Properties of the selected artwork pieces (shown above the stamp's own properties): position,
 * size, rotation and raised height, all typed in millimetres. Position is the centre of the
 * selection in artwork coordinates; height is measured from the stamp's working face. In simple mode
 * they are the whole panel: the piece's picture, size and depth, and the four things people do next.
 */
import { useEffect, useState } from 'react';
import type { CookieDesign, StampNode } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import { copyPieces, flipPieces, movePieces, removePieces, rotatePieces, scalePieces, setPiecesHeight, setPiecesHidden, setPiecesLocked } from '../state/artwork';
import { piecesBounds } from '../state/design';
import type { LineChange } from '../state/designOps';
import { previewLines, setLines } from '../state/lineMarks';
import { activeStamp, clearPieces, livePieces, useWorkspace } from '../state/workspace';
import { ChevronLeft, Copy, Eye, EyeOff, FlipHorizontal2, FlipVertical2, Lock, Trash2 } from 'lucide-react';
import { useSimple } from '../state/uiMode';
import { ArrangePieces } from './ArrangePieces';
import { ThinNotice } from './DesignPieces';
import { PiecePicture } from './PartPicture';
import { pieceName } from './simpleParts';
import { MergeButton } from './GroupButtons';
import { Taper } from './Taper';
import { FromPictures, LinesOffer, useFromPictures, useOffer } from './FromPictures';
import { InsideChoice, lineNote, useLineView } from './lineControls';
import { NumberField, NumberHint } from './NumberField';
import { Section } from './Section';

/** Line thickness, smooth lines and the inside of the chosen pieces: the same as in the box beside them. */
export function LineSettings({ stamp, d, ids, disabled, plain = false }: { stamp: StampNode; d: CookieDesign; ids: readonly string[]; disabled: boolean; plain?: boolean }) {
  const view = useLineView(stamp, ids, d), learned = useFromPictures(stamp, view), offer = useOffer(stamp, view), note = view && lineNote(view, stamp.settings.mode === 'emboss');
  const drawn = ids.every((id) => d.entities.find((e) => e.id === id)?.kind === 'stroke');
  const slide = (now: number, v: number, change: LineChange) => void previewLines(v === now ? null : change);
  const body = (
    <>
      {view?.widthMm !== null && (
        <NumberField label="Line thickness" description={view?.about ? 'The lines differ. This is the usual thickness.' : 'How thick the lines are.'} value={view?.widthMm ?? null} step={0.1} decimals={view?.widthMm && view.widthMm < 1 && Math.abs(view.widthMm * 10 - Math.round(view.widthMm * 10)) > 0.05 ? 2 : 1} disabled={disabled || !view}
          {...(view && { min: view.ends[0], slider: view.ends, ...(drawn ? {} : { max: view.ends[1] }) })} testId="piece-line-width"
          onSlide={(v) => slide(view!.widthMm!, v, { widthMm: v })} onCommit={(v) => void setLines({ widthMm: v })} />
      )}
      <NumberField label="Smooth lines" description="Takes out wobbles and kinks. Corners stay sharp." value={view ? Math.round(view.smooth * 100) : null} unit="%" min={0} max={100} step={5} slider={[0, 100]} disabled={disabled || !view} testId="piece-smooth"
        onSlide={(v) => slide(Math.round(view!.smooth * 100), v, { smooth: v / 100 })} onCommit={(v) => void setLines({ smooth: v / 100 })} />
      {!!view?.choices.length && <div className="field inside-row"><span className="field-label">Inside{view.inside === null && <small data-testid="piece-inside-mixed">Mixed</small>}</span><InsideChoice view={view} disabled={disabled} /></div>}
      {/* One line at most, so that the panel does not grow: a limit goes first, an explanation behind the "?". */}
      {plain && offer && (offer.width || (view?.note !== 'room' && view?.note !== 'thinnest'))
        ? <LinesOffer stampId={stamp.id} offer={offer} more={note} disabled={disabled} />
        : plain && learned && view?.note !== 'room' && view?.note !== 'thinnest'
        ? <FromPictures start={learned} more={note} disabled={disabled} />
        : note && <p className="hint" data-testid="piece-lines-note">{note}</p>}
    </>
  );
  return plain ? body : <Section kind="shape" title="Lines" id="piece-lines">{body}</Section>;
}

/** Whose settings these are, and the way back to the whole stamp. */
export function PieceHead({ stamp, d, ids }: { stamp: StampNode; d: CookieDesign; ids: readonly string[] }) {
  const one = ids.length === 1;
  return (
    <>
      <header className="part-head small piece-head">
        <button type="button" className="btn btn-small simple-back" data-testid="piece-back" title={`Back to ${stamp.name}`} onClick={clearPieces}><ChevronLeft aria-hidden /> <span>{stamp.name}</span></button>
        <div className="part-frame"><PiecePicture design={d} ids={ids} size={22} /></div>
        <div className="part-title">
          <p className="piece-name" data-testid="piece-name">{one ? pieceName(d.entities.find((e) => e.id === ids[0])!, d.entities.findIndex((e) => e.id === ids[0])) : `${ids.length} pieces`}</p>
        </div>
      </header>
    </>
  );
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
  if (!stamp || !d || !ids.length) return null;
  const b = piecesBounds(d, ids);
  if (!b) return null;
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, w = b.max[0] - b.min[0], h = b.max[1] - b.min[1];
  const first = d.entities.find((e) => e.id === ids[0])!;
  const depthLabel = stamp.settings.mode === 'emboss' ? 'Depth' : simple ? 'Height' : 'Raised height';
  const depthHelp = stamp.settings.mode === 'emboss' ? 'How far the picture stands out on the cookie.' : 'How deep the picture presses into the dough.';
  const height = d.treatments.find((t) => t.id === first.treatmentId)?.heightMm ?? 0;
  const off = stamp.locked || ids.some((id) => d.entities.find((e) => e.id === id)?.locked);
  const turnTo = (v: number) => {
    // The field shows the total turned since these pieces were selected; only the difference is applied.
    if (rotatePieces(stamp.id, ids, v - turned)) setTurn({ key, deg: v, design: (docStore.project.nodes[stamp.id] as StampNode).artwork.design ?? null });
  };
  if (simple) {
    const chosen = d.entities.filter((e) => ids.includes(e.id));
    const one = ids.length === 1;
    const locked = chosen.some((e) => e.locked), hidden = chosen.every((e) => e.excluded);
    const depths = new Set(chosen.map((e) => d.treatments.find((t) => t.id === e.treatmentId)?.heightMm));
    const round = (v: number) => Math.round(v * 100) / 100;
    return (
      <section className="panel inspector simple" aria-label="Properties" data-testid="piece-panel">
        <PieceHead stamp={stamp} d={d} ids={ids} />
        {locked && !stamp.locked && (
          <div className="notice issue issue-info">
            <p>{one ? 'This piece is locked, so it cannot change by accident.' : 'Some of these pieces are locked.'}</p>
            <button type="button" className="btn btn-small" onClick={() => setPiecesLocked(stamp.id, ids, false)}>Unlock</button>
          </div>
        )}
        {stamp.locked && <div className="notice issue issue-info"><p>The stamp is locked. Go back to it to unlock it.</p></div>}
        <Section kind="picture" title="Stamp lines" id="piece-depth">
          <NumberField label={depthLabel} description={depthHelp} value={height} min={0.1} step={0.1} slider={[0.5, 6]} disabled={off} testId="piece-height" onCommit={(v) => void setPiecesHeight(stamp.id, ids, v)} />
          {depths.size > 1 && <p className="hint">Different depths now. A new one goes to all.</p>}
          <LineSettings stamp={stamp} d={d} ids={ids} disabled={off || hidden} plain />
          <Taper stamp={stamp} locked={stamp.locked} all />
          <MergeButton stampId={stamp.id} design={d} ids={ids} disabled={off} />
        </Section>
        <ArrangePieces />
        <ThinNotice n={stamp} picked={ids} locked={off === true} simple />
        <div className="simple-pair four">
          <button type="button" className="btn" disabled={stamp.locked} data-testid="piece-copy" onClick={() => copyPieces(stamp.id, ids)}><Copy aria-hidden /> Copy</button>
          <button type="button" className="btn" disabled={off} data-testid="piece-delete" onClick={() => removePieces(stamp.id, ids)}><Trash2 aria-hidden /> Delete</button>
          <button type="button" className="btn" disabled={off} data-testid="piece-hide" title={hidden ? 'Put it back on the stamp' : 'Leave it off the stamp. You can show it again.'} onClick={() => setPiecesHidden(stamp.id, ids, !hidden)}>
            {hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />} {hidden ? 'Show' : 'Hide'}
          </button>
          <button type="button" className="btn" disabled={off} data-testid="piece-lock" title="Keep it as it is until you unlock it" onClick={() => setPiecesLocked(stamp.id, ids, true)}><Lock aria-hidden /> Lock</button>
        </div>
        <Section kind="size" title="Size" id="piece-size" help="Width and height change together, so the shape stays the same.">
          <NumberField label="Width" value={round(w)} min={0.1} slider={[1, Math.max(60, Math.ceil(w * 1.5))]} step={0.5} disabled={off || w <= 0} testId="piece-w" onCommit={(v) => void scalePieces(stamp.id, ids, v / w, [cx, cy])} />
          <NumberField label="Height" value={round(h)} min={0.1} slider={[1, Math.max(60, Math.ceil(h * 1.5))]} step={0.5} disabled={off || h <= 0} testId="piece-h" onCommit={(v) => void scalePieces(stamp.id, ids, v / h, [cx, cy])} />
        </Section>
        <Section kind="position" title="Place" id="piece-place" defaultOpen={false} hint={`${round(cx)}, ${round(cy)} mm`} help="X is left or right of the middle of the picture, Y is up or down from it.">
          <div className="grid-2">
            <NumberField label="X" value={round(cx)} step={0.5} disabled={off} testId="piece-x" onCommit={(v) => void movePieces(stamp.id, ids, v - cx, 0)} />
            <NumberField label="Y" value={round(cy)} step={0.5} disabled={off} testId="piece-y" onCommit={(v) => void movePieces(stamp.id, ids, 0, v - cy)} />
          </div>
        </Section>
        <Section kind="turn" title="Turn and mirror" id="piece-turn" defaultOpen={false} hint={`${Math.round(turned * 100) / 100}°`}>
          <NumberField label="Turned" value={turned} unit="deg" step={15} slider={[-180, 180]} disabled={off} testId="piece-rotate" onCommit={turnTo} />
          <div className="simple-pair">
            <button type="button" className="btn" disabled={off} data-testid="piece-mirror-h" title="Mirror left to right" onClick={() => flipPieces(stamp.id, ids, 'horizontal')}><FlipHorizontal2 aria-hidden /> Left–right</button>
            <button type="button" className="btn" disabled={off} data-testid="piece-mirror-v" title="Mirror top to bottom" onClick={() => flipPieces(stamp.id, ids, 'vertical')}><FlipVertical2 aria-hidden /> Up–down</button>
          </div>
        </Section>
        <NumberHint />
      </section>
    );
  }
  return (
    <Section kind="picture" title="Selected artwork" id="artwork-selection">
      <NumberField label={depthLabel} description={depthHelp} value={height} min={0.1} step={0.1} disabled={off} testId={view === '3d' ? 'design-selected-height' : 'piece-height'} onCommit={(v) => void setPiecesHeight(stamp.id, ids, v)} />
      <LineSettings stamp={stamp} d={d} ids={ids} disabled={off || ids.every((id) => d.entities.find((e) => e.id === id)?.excluded)} plain />
      {view !== '3d' && <>
        <div className="grid-2">
          <NumberField label="X" value={cx} step={0.5} disabled={off} testId="piece-x" onCommit={(v) => void movePieces(stamp.id, ids, v - cx, 0)} />
          <NumberField label="Y" value={cy} step={0.5} disabled={off} testId="piece-y" onCommit={(v) => void movePieces(stamp.id, ids, 0, v - cy)} />
          <NumberField label="W" value={w} min={0.01} step={0.5} disabled={off || w <= 0} testId="piece-w" onCommit={(v) => void scalePieces(stamp.id, ids, v / w, [cx, cy])} />
          <NumberField label="H" value={h} min={0.01} step={0.5} disabled={off || h <= 0} testId="piece-h" onCommit={(v) => void scalePieces(stamp.id, ids, v / h, [cx, cy])} />
        </div>
        <NumberField label="Rotate by" value={turned} unit="deg" step={15} slider={[-180, 180]} disabled={off} testId="piece-rotate"
          onCommit={turnTo} />
      </>}
    </Section>
  );
}

/**
 * Stamp inspector: the artwork as separately editable pieces (schema 14 design). A map of the
 * design selects pieces (click; Shift or Ctrl adds); the selection can be moved, resized and
 * rotated numerically, duplicated, filled, given one height or deleted; shapes, text and pictures
 * can be added; the whole design can be resized. Every change is one undo step through state/design.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, CircleDashed, CircleDot, SquaresIntersect, SquaresSubtract, SquaresUnite, Copy, Eye, EyeOff, FlipHorizontal2, FlipVertical2, Link2, RefreshCcw, Scissors, Spline, Trash2 } from 'lucide-react';
import { COOKIE_SHAPES, cookieShape, cookieShapeBox, pathLength, type CookieShape, type Region } from '@charm-studio/contours';
import { contourDefaults, studioDefaults, textDefaults } from '@charm-studio/defaults';
import type { CookieDesign, DesignEntity, StampNode } from '@charm-studio/document';
import { addPieces, closeLines, convertToLines, joinLines, deletePieces, designBounds, duplicatePieces, editDesign, fillPieceHoles, combinePieces, commitDesign, makePiecesEditable, piecesRegions, mirrorPieces, outlinePieces, piecesBounds, placePieces, resizeDesign, setPieceHeight, type DesignResult, type Placement } from '../state/design';
import { docStore, toast } from '../state/app';
import { designChecks, pictureRegions, textRegions } from '../state/artworkSources';
import { designOf, showStamp } from '../state/artwork';
import { useWorkspace } from '../state/workspace';
import { applyLineCut, cancelLineCut, complete, cutSpan, flipCutSide, putCutPoint, startLineCut, type LineCut, type XY } from '../state/lineCut';
import { deleteShape, saveShape, useShapeLibrary } from '../state/shapeLibrary';
import { GroupButtons } from './GroupButtons';
import { NumberField } from './NumberField';
import { fmt } from './expr';
import { Section } from './Section';
import { useLengths } from '../state/units';

const report = (r: DesignResult): boolean => {
  if (!r.ok) toast(r.message, 'error');
  return r.ok;
};

type Pt = readonly [number, number];
const ringPath = (pts: readonly Pt[], close: boolean) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(3)} ${y.toFixed(3)}`).join('') + (close ? 'Z' : '');

/** SVG path data of a piece (y up in the design; the map flips it). */
function pathData(e: DesignEntity): string {
  if (e.kind === 'stroke') return ringPath(e.path.points.map((q) => q.at), e.path.closed);
  return [e.outer, ...e.holes].map((c) => ringPath(c.segments.map((s) => s.start), true)).join('');
}

const ADD_SHAPES = COOKIE_SHAPES.filter((s) => ['heart', 'circle', 'star', 'square', 'oval', 'roundedSquare', 'cloud'].includes(s.id));

type Cut = LineCut;

function DesignMap({ d, picked, onPick, cut, onPoint }: { d: CookieDesign; picked: string[]; onPick: (id: string | null, add: boolean) => void; cut?: (Cut & { span: XY[] | null }) | null; onPoint?: (at: XY) => void }) {
  // Large pieces first, so smaller pieces inside them stay clickable on top.
  const order = useMemo(() => d.entities.map((e, i) => ({ e, i, b: piecesBounds(d, [e.id]) })).sort((x, y) => {
    const area = (q: typeof x) => (q.b ? (q.b.max[0] - q.b.min[0]) * (q.b.max[1] - q.b.min[1]) : 0);
    return area(y) - area(x);
  }), [d]);
  const b = designBounds(d);
  if (!b) return null;
  const pad = 1;
  return (
    <svg data-testid="design-map" viewBox={`${b.min[0] - pad} ${-b.max[1] - pad} ${b.max[0] - b.min[0] + 2 * pad} ${b.max[1] - b.min[1] + 2 * pad}`}
      className={`design-map${cut ? ' cutting' : ''}`}
      onClick={(ev) => {
        if (cut && onPoint) {
          // Picking points on a line: map the click into design millimetres (y up).
          const svg = ev.currentTarget, m = svg.getScreenCTM();
          if (!m) return;
          const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
          onPoint([q.x, -q.y]);
          return;
        }
        if (ev.target === ev.currentTarget) onPick(null, false);
      }}
      role="group" aria-label={cut ? 'Design map: click two points on the line to cut out the part between them' : 'Design map: click a piece to select it, Shift-click to add to the selection'}>
      <g transform="scale(1,-1)">
        {d.outline?.map((c) => <path key={c.id} className="design-map-outline" d={ringPath(c.segments.map((s) => s.start), true)} />)}
        {order.map(({ e, i }) => (
          <path key={e.id} data-testid={`design-map-${i}`} d={pathData(e)}
            className={`design-map-piece${picked.includes(e.id) ? ' on' : ''}${e.excluded ? ' off' : ''}${e.kind === 'stroke' ? ' line' : ''}`}
            style={e.kind === 'stroke' ? { strokeWidth: e.widthMm } : undefined}
            onClick={(ev) => { if (!cut) onPick(e.id, ev.shiftKey || ev.ctrlKey || ev.metaKey); }}>
            <title>{e.name ?? `Piece ${i + 1}`}</title>
          </path>
        ))}
        {cut?.span && (
          <polyline data-testid="design-cut-preview" className="design-map-cut" points={cut.span.map((q) => `${q[0]},${q[1]}`).join(' ')} />
        )}
        {cut?.pts.map((q, k) => complete(q) && <circle key={k} data-testid={`design-cut-point-${k}`} className="design-map-cut-point" cx={q[0]} cy={q[1]} r={0.5} />)}
      </g>
    </svg>
  );
}

export function DesignPieces({ n, locked }: { n: StampNode; locked: boolean }) {
  const L = useLengths();
  const d = n.artwork.design;
  // The selection is the application's piece selection, shared with the 2D artwork view.
  const pieceSel = useWorkspace((s) => s.pieceSel);
  const view = useWorkspace((s) => s.view);
  const picked = pieceSel.stampId === n.id ? pieceSel.ids : [];
  const setPicked = (next: string[] | ((p: string[]) => string[])) => {
    const now = useWorkspace.getState().pieceSel;
    const ids = typeof next === 'function' ? next(now.stampId === n.id ? now.ids : []) : next;
    useWorkspace.setState({ pieceSel: { stampId: n.id, ids } });
    if (ids.length) showStamp(n.id);
  };
  // A preset id, or `my:<name>` for a shape from the user's library.
  const [shape, setShape] = useState<string>('heart');
  const library = useShapeLibrary((st) => st.shapes);
  const [saving, setSaving] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // The cut in progress is shared with the 2D and 3D views (W-09).
  const cut = useWorkspace((s) => s.lineCut);
  const file = useRef<HTMLInputElement>(null);
  // A cut ends for good when its line leaves the selection (which the 2D view can change too), so
  // selecting the line again starts with no points.
  const cutGone = !!cut && cut.stampId === n.id && !picked.includes(cut.id);
  useEffect(() => {
    if (cutGone) cancelLineCut();
  }, [cutGone]);
  if (!d) {
    return (
      <Section kind="picture" title="Artwork pieces">
        <p className="hint">Edit each piece of the artwork on its own: select it on a map, move, resize, duplicate or delete it, change its height, and add shapes, text or pictures. The cookie keeps its size.</p>
        <button type="button" className="btn" disabled={locked} data-testid="design-make-pieces" onClick={() => report(makePiecesEditable(n))}>
          Edit pieces separately
        </button>
      </Section>
    );
  }
  const heightOf = new Map(d.treatments.map((t) => [t.id, t]));
  const live = picked.filter((id) => d.entities.some((e) => e.id === id));
  const sel = live.length ? piecesBounds(d, live) : null;
  const all = designBounds(d);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const pick = (id: string | null, add: boolean) => {
    if (!id) return setPicked([]);
    const group = d.entities.find((e) => e.id === id)?.groupId;
    const ids = group ? d.entities.filter((e) => e.groupId === group).map((e) => e.id) : [id];
    setPicked((p) => (add ? (ids.every((x) => p.includes(x)) ? p.filter((x) => !ids.includes(x)) : [...new Set([...p, ...ids])]) : ids));
  };
  const setHeight = (ids: string[], h: number) => report(editDesign(n, ids.length > 1 ? `Set ${ids.length} pieces to ${fmt(h)} mm` : `Set piece height ${fmt(h)} mm`, (x) => setPieceHeight(x, ids, h)));
  const place = (p: Placement, label: string) => report(editDesign(n, label, (x) => void placePieces(x, live, p)));
  const centre = (): [number, number] => {
    const b = sel ?? all;
    return b ? [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2] : [0, 0];
  };
  const add = (regions: Region[], name: string, origin: 'shape' | 'text' | 'trace' | 'svg') => {
    let made: string[] = [];
    const at = centre();
    if (report(editDesign(n, `Add ${name}`, (x) => { made = addPieces(x, regions, { name, origin, heightMm: x.treatments[0]?.heightMm ?? n.settings.detailMm, centre: at }); }))) setPicked(made);
  };
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const firstHeight = live.length ? heightOf.get(d.entities.find((e) => e.id === live[0])!.treatmentId)!.heightMm : 0;
  const anyHoles = live.some((id) => {
    const e = d.entities.find((x) => x.id === id)!;
    return e.kind !== 'stroke' && e.holes.length > 0;
  });
  const lockedSel = locked || live.some((id) => d.entities.find((e) => e.id === id)!.locked === true);
  const anyShapes = live.some((id) => d.entities.find((x) => x.id === id)!.kind !== 'stroke');
  const oneLine = live.length === 1 ? d.entities.find((e) => e.id === live[0] && e.kind === 'stroke') : undefined;
  const openLines = live.filter((id) => d.entities.some((e) => e.id === id && e.kind === 'stroke' && !e.path.closed));
  // Cutting ends when its line is deleted or is no longer selected (the selection is shared with the 2D view).
  const cutLive = cut && cut.stampId === n.id && live.includes(cut.id) ? cut : null;
  const line = cutLive && d.entities.find((e) => e.id === cutLive.id);
  const path = line?.kind === 'stroke' ? line.path : null;
  const span = cutLive ? cutSpan(d, cutLive) : null;
  const removed = span && pathLength({ points: span, closed: false });
  const total = span && path && pathLength({ points: path.points.map((q) => q.at), closed: path.closed });

  const cutPoint = (at: Partial<XY>, row?: number) => {
    if (cutLive) putCutPoint(d, cutLive, at, row);
  };
  return (
    <Section kind="picture" title={`Artwork pieces (${d.entities.length})`}>
      {/* In the 2D and split views the artwork view is the map and "Selected artwork" has the fields;
          the panel map stays for cutting a line until that moves to the 2D view (W-09). */}
      {(view === '3d' || cutLive) && <DesignMap d={d} picked={live} onPick={pick} cut={cutLive && { ...cutLive, span }} onPoint={cutPoint} />}
      {cutLive ? (
        <div className="design-selection" data-testid="design-cut">
          <p className="hint">{span ? 'The highlighted part will be removed. Click again to start over.' : `Click the line or enter coordinates in ${L.unit === 'in' ? 'inches' : 'mm'}. Points snap to the line.`}</p>
          {['From', 'To'].map((label, row) => (
            <div className="axes cut-row" role="group" aria-label={label} key={label}>
              <span>{label}</span>
              {['X', 'Y'].map((axis, i) => (
                <NumberField key={axis} label={axis} hideUnit step={0.1} decimals={2} disabled={locked}
                  testId={`design-cut-${axis.toLowerCase()}${row}`} value={cutLive.pts[row]?.[i] ?? null}
                  onCommit={(v) => {
                    const at: Partial<XY> = [...(cutLive.pts[row] ?? [])];
                    at[i] = v;
                    cutPoint(at, row);
                  }} />
              ))}
            </div>
          ))}
          {removed !== null && total !== null && (
            <p className="hint" data-testid="design-cut-length">Removes {L.fixed(removed, 2)} {L.unit} of the line ({L.fixed(Math.max(0, total - removed), 2)} {L.unit} left)</p>
          )}
          <div className="row-buttons">
            <button type="button" className="btn" disabled={locked || !span} data-testid="design-cut-apply"
              onClick={() => void applyLineCut(n, cutLive)}>
              <Scissors size={14} /> Delete part
            </button>
            {path?.closed && (
              <button type="button" className="btn" data-testid="design-cut-side" onClick={() => flipCutSide(cutLive)}>
                Other part
              </button>
            )}
            <button type="button" className="btn" data-testid="design-cut-cancel" onClick={cancelLineCut}>Cancel</button>
          </div>
        </div>
      ) : sel ? (
        <div className={`design-selection${view === '3d' ? '' : ' compact'}`} data-testid="design-selection">
          <p className="hint" data-testid="design-sel-size">
            {live.length} selected · {L.size([sel.max[0] - sel.min[0], sel.max[1] - sel.min[1]])}{' '}
            <button type="button" className="link-btn" onClick={() => setPicked([])} data-testid="design-select-none">Clear</button>
          </p>
          {saving !== null && (
            <form className="row-buttons" data-testid="design-save-shape-form"
              onSubmit={(ev) => {
                ev.preventDefault();
                try {
                  const saved = saveShape(saving, piecesRegions(d, live));
                  toast(`Saved "${saved.name}" to your shapes.`, 'info');
                  setSaving(null);
                  setShape(`my:${saved.name}`);
                } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
              }}>
              <input type="text" value={saving} maxLength={60} onChange={(e) => setSaving(e.target.value)} aria-label="Name of the saved shape" data-testid="design-save-shape-name" autoFocus
                onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setSaving(null); }} />
              <button type="submit" className="btn" disabled={!saving.trim()} data-testid="design-save-shape-confirm">Save shape</button>
              <button type="button" className="btn" onClick={() => setSaving(null)}>Cancel</button>
            </form>
          )}
          <NumberField label="Centre X" value={(sel.min[0] + sel.max[0]) / 2} step={0.1} disabled={lockedSel} testId="design-sel-x" onCommit={(v) => void place({ cx: v }, 'Move pieces')} />
          <NumberField label="Centre Y" value={(sel.min[1] + sel.max[1]) / 2} step={0.1} disabled={lockedSel} testId="design-sel-y" onCommit={(v) => void place({ cy: v }, 'Move pieces')} />
          <NumberField label="Width" value={sel.max[0] - sel.min[0]} min={0.1} step={0.1} disabled={lockedSel} testId="design-sel-width" onCommit={(v) => void place({ width: v }, 'Resize pieces')} />
          <NumberField label="Height" value={sel.max[1] - sel.min[1]} min={0.1} step={0.1} disabled={lockedSel} testId="design-sel-height" onCommit={(v) => void place({ height: v }, 'Resize pieces')} />
          <NumberField label="Rotate by" value={0} unit="°" step={5} disabled={lockedSel} testId="design-sel-rotate" onCommit={(v) => { if (v !== 0) place({ rotateDeg: v }, 'Rotate pieces'); }} />
          <NumberField label={live.length > 1 ? `Raised height of ${live.length}` : 'Raised height'} value={firstHeight} min={0.1} step={0.1} disabled={lockedSel} testId="design-selected-height" onCommit={(v) => void setHeight(live, v)} />
          <div className="row-buttons">
            <button type="button" className="btn" disabled={lockedSel} data-testid="design-duplicate"
              onClick={() => {
                let made: string[] = [];
                if (report(editDesign(n, 'Duplicate pieces', (x) => { made = duplicatePieces(x, live, studioDefaults.addOffsetMm, 0); }))) setPicked(made);
              }}>
              <Copy size={14} /> Duplicate
            </button>
            <button type="button" className="icon-btn" disabled={lockedSel} data-testid="design-mirror-h" title="Mirror left to right" aria-label="Mirror left to right"
              onClick={() => report(editDesign(n, 'Mirror pieces', (x) => void mirrorPieces(x, live, 'horizontal')))}>
              <FlipHorizontal2 size={14} />
            </button>
            <button type="button" className="icon-btn" disabled={lockedSel} data-testid="design-mirror-v" title="Mirror top to bottom" aria-label="Mirror top to bottom"
              onClick={() => report(editDesign(n, 'Mirror pieces', (x) => void mirrorPieces(x, live, 'vertical')))}>
              <FlipVertical2 size={14} />
            </button>
            <button type="button" className="icon-btn" data-testid="design-save-shape" title="Save the selection as a shape you can add to any design" aria-label="Save as shape"
              onClick={() => setSaving(saving === null ? (d.entities.find((x) => x.id === live[0])?.name ?? 'My shape') : null)}>
              <BookmarkPlus size={14} />
            </button>
            {anyShapes && (
              <button type="button" className="icon-btn" disabled={lockedSel} data-testid="design-outline" title={`Make an outline ${L.len(studioDefaults.borderWidthMm)} wide (keeps the outer size)`} aria-label="Make an outline"
                onClick={() => {
                  if (!outlinePieces(structuredClone(d), live).made.length) {
                    toast('These pieces are too narrow for an outline; they stay solid.', 'info');
                    return;
                  }
                  let r = { made: [] as string[], skipped: 0 };
                  if (!report(editDesign(n, 'Make outline', (x) => { r = outlinePieces(x, live); }))) return;
                  if (r.made.length) setPicked(r.made);
                  if (r.skipped) toast(`${r.skipped} piece${r.skipped === 1 ? ' is' : 's are'} too narrow for an outline and stayed solid.`, 'info');
                }}>
                <CircleDashed size={14} />
              </button>
            )}
            {live.length > 1 && ([
              ['union', 'Merge into one piece', SquaresUnite, 'Merge pieces'],
              ['subtract', 'Cut the others out of the first chosen piece', SquaresSubtract, 'Cut out pieces'],
              ['intersect', 'Keep only where the first chosen piece overlaps the others', SquaresIntersect, 'Intersect pieces'],
            ] as const).map(([mode, title, Icon, label]) => (
              <button key={mode} type="button" className="icon-btn" disabled={lockedSel} data-testid={`design-${mode}`} title={title} aria-label={title}
                onClick={() => {
                  let made: string[] = [];
                  if (report(editDesign(n, label, (x) => { made = combinePieces(x, live, mode); }))) setPicked(made);
                }}>
                <Icon size={14} />
              </button>
            ))}
            <GroupButtons stampId={n.id} design={d} ids={live} disabled={lockedSel} />
            {anyShapes && (
              <button type="button" className="btn" disabled={lockedSel || busy} data-testid="design-make-lines" title="Turn drawn lines into editable lines (centre line and width); wider parts stay shapes"
                onClick={() => {
                  let made: string[] = [];
                  if (!report(editDesign(n, 'Make lines', (x) => { made = convertToLines(x, live); }))) return;
                  if (made.length) setPicked(made);
                  else toast('No part of the selection could be turned into lines without changing its shape.', 'error');
                }}>
                <Spline size={14} /> Make lines
              </button>
            )}
            {oneLine && (
              <button type="button" className="btn" disabled={lockedSel} data-testid="design-cut-start" onClick={() => startLineCut(n.id, oneLine.id)}>
                <Scissors size={14} /> Cut part
              </button>
            )}
            {openLines.length >= 2 && (
              <button type="button" className="btn" disabled={lockedSel} data-testid="design-join-lines" title="Connect the nearest ends of the selected lines into one line"
                onClick={() => { let made: string | null = null; if (report(editDesign(n, `Join ${openLines.length} lines`, (x) => { made = joinLines(x, openLines); })) && made) setPicked([made]); }}>
                <Link2 size={14} /> Join lines
              </button>
            )}
            {openLines.length >= 1 && (
              <button type="button" className="btn" disabled={lockedSel} data-testid="design-close-lines" title="Close the selected lines: their ends meet, or a straight segment joins them"
                onClick={() => report(editDesign(n, openLines.length > 1 ? `Close ${openLines.length} lines` : 'Close line', (x) => void closeLines(x, openLines)))}>
                <RefreshCcw size={14} /> Close line
              </button>
            )}
            {anyHoles && (
              <button type="button" className="btn" disabled={lockedSel} data-testid="design-fill-selected" onClick={() => report(editDesign(n, 'Make pieces solid', (x) => void fillPieceHoles(x, live)))}>
                <CircleDot size={14} /> Make solid
              </button>
            )}
            <button type="button" className="btn" disabled={lockedSel} data-testid="design-delete-selected"
              onClick={() => { if (report(editDesign(n, live.length > 1 ? `Delete ${live.length} pieces` : 'Delete piece', (x) => deletePieces(x, live)))) setPicked([]); }}>
              <Trash2 size={14} /> Delete
            </button>
          </div>
        </div>
      ) : (
        <p className="hint">Click a piece on the map to select it; Shift-click adds more.</p>
      )}
      <ThinNotice n={n} picked={live} locked={locked} />
      <div className="design-add">
        <div className="row-buttons">
          <select value={shape} onChange={(e) => setShape(e.target.value)} aria-label="Shape to add" data-testid="design-add-shape-kind" disabled={locked}>
            {ADD_SHAPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            {library.length > 0 && (
              <optgroup label="My shapes">
                {library.map((s) => <option key={s.name} value={`my:${s.name}`}>{s.name}</option>)}
              </optgroup>
            )}
          </select>
          <button type="button" className="btn" disabled={locked || busy || (shape.startsWith('my:') && !library.some((s) => `my:${s.name}` === shape))} data-testid="design-add-shape"
            onClick={() => {
              const mine = shape.startsWith('my:') ? library.find((s) => `my:${s.name}` === shape) : undefined;
              if (mine) add(mine.regions, mine.name, 'shape');
              else {
                const id = shape as CookieShape;
                add(cookieShape(id, ...cookieShapeBox(id, studioDefaults.addPieceShapeMm)), COOKIE_SHAPES.find((s) => s.id === id)!.label.toLowerCase(), 'shape');
              }
            }}>
            Add shape
          </button>
          {shape.startsWith('my:') && (
            <button type="button" className="icon-btn" data-testid="design-delete-saved-shape" title="Delete this saved shape from your library" aria-label="Delete saved shape"
              onClick={() => {
                try {
                  deleteShape(shape.slice(3));
                  setShape('heart');
                } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
              }}>
              <Trash2 size={14} />
            </button>
          )}
        </div>
        <div className="row-buttons">
          <input type="text" value={text} placeholder="Text to add" onChange={(e) => setText(e.target.value)} aria-label="Text to add" data-testid="design-add-text" disabled={locked} maxLength={textDefaults.limits.maxChars} />
          <button type="button" className="btn" disabled={locked || busy || !text.trim()} data-testid="design-add-text-btn"
            onClick={() => void run(async () => add(await textRegions(text.trim()), `"${text.trim()}"`, 'text'))}>
            Add text
          </button>
        </div>
        <div className="row-buttons">
          <button type="button" className="btn" disabled={locked || busy} onClick={() => file.current?.click()}>Add picture…</button>
          <input ref={file} type="file" hidden accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml" data-testid="design-add-picture"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void run(async () => add(await pictureRegions(f), f.name.replace(/\.[^.]+$/, ''), f.name.toLowerCase().endsWith('.svg') ? 'svg' : 'trace'));
            }} />
          {busy && <span className="hint" data-testid="design-busy">Working…</span>}
        </div>
      </div>
      {all && (
        <NumberField label="Design longest side" value={Math.max(all.max[0] - all.min[0], all.max[1] - all.min[1])} min={5} step={0.5} disabled={locked} testId="design-size"
          onCommit={(v) => void report(editDesign(n, `Resize design to ${fmt(v)} mm`, (x) => resizeDesign(x, v)))} />
      )}
      <ul className="design-pieces" data-testid="design-pieces">
        {d.entities.map((e, i) => {
          const t = heightOf.get(e.treatmentId)!;
          return (
            <li key={e.id} className={live.includes(e.id) ? 'on' : ''} data-testid={`design-piece-${i}`}>
              <label className="check">
                <input type="checkbox" checked={live.includes(e.id)} onChange={() => toggle(e.id)} aria-label={`Select ${e.name ?? `piece ${i + 1}`}`} />
                <span className={e.excluded ? 'muted' : ''}>{e.name ?? `Piece ${i + 1}`}{e.kind === 'stroke' ? ' (line)' : ''}{t.mode === 'hollow' ? ' (hollow)' : ''}</span>
              </label>
              <NumberField label="Height" value={t.heightMm} unit="mm" min={0.1} step={0.1} disabled={locked || e.locked === true} testId={`design-height-${i}`} onCommit={(v) => void setHeight([e.id], v)} />
              {e.kind !== 'stroke' && e.holes.length > 0 ? (
                <button type="button" className="icon-btn" disabled={locked || e.locked === true} title="Fill its holes (make it solid)" data-testid={`design-fill-${i}`}
                  onClick={() => report(editDesign(n, `Fill ${e.name ?? 'piece'}`, (x) => void fillPieceHoles(x, [e.id])))}>
                  <CircleDot size={14} />
                </button>
              ) : <span />}
              <button type="button" className="icon-btn" disabled={locked || e.locked === true} title={e.excluded ? 'Build this piece' : 'Leave this piece out'} data-testid={`design-visible-${i}`}
                onClick={() => report(editDesign(n, e.excluded ? 'Include piece' : 'Leave piece out', (x) => {
                  const y = x.entities.find((z) => z.id === e.id)!;
                  if (y.excluded) delete y.excluded;
                  else y.excluded = true;
                }))}>
                {e.excluded ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <button type="button" className="icon-btn" disabled={locked || e.locked === true} title="Delete this piece" data-testid={`design-delete-${i}`}
                onClick={() => report(editDesign(n, `Delete ${e.name ?? 'piece'}`, (x) => deletePieces(x, [e.id])))}>
                <Trash2 size={14} />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="hint">Heights are measured from the top of the backing. Pieces of different heights must not overlap.</p>
    </Section>
  );
}

/**
 * Pieces thinner than the standard's minimum, checked in the worker once an edit has settled, with
 * the two fixes the app can make. Simple mode checks a picture that is still one block as well,
 * because there the cookie size is the main control and making it smaller thins every line.
 */
export function ThinNotice({ n, picked = [], locked, simple = false }: { n: StampNode; picked?: readonly string[]; locked: boolean; simple?: boolean }) {
  const L = useLengths();
  const [thin, setThin] = useState<{ art: StampNode['artwork']; design: CookieDesign; ids: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const art = n.artwork;
  const { draftDeg, detailMm } = n.settings;
  useEffect(() => {
    const now = docStore.project.nodes[n.id];
    if ((!art.design && !simple) || now?.kind !== 'stamp') return;
    let live = true;
    const t = setTimeout(() => {
      const design = art.design ?? designOf(now);
      designChecks().thinPieces(design).then((ids) => { if (live) setThin({ art, design, ids }); }, () => {});
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [art, n.id, simple, draftDeg, detailMm]);
  if (!thin || thin.art !== art || !thin.ids.length) return null;
  const chosen = picked.filter((id) => thin.ids.includes(id));
  const scope = chosen.length ? chosen : null;
  const count = scope ? chosen.length : thin.ids.length;
  const fix = async (mode: 'thicken' | 'remove') => {
    setBusy(true);
    try {
      const rev = docStore.revision;
      const r = await designChecks().fixThin(thin.design, scope, mode);
      if (docStore.revision !== rev) throw new Error('The design changed while this ran. Try again.');
      if (!r.changed.length && !r.removedMm2) {
        toast(mode === 'thicken' ? 'These parts cannot grow without touching the pieces beside them. Leave them out, move pieces apart, or make the cookie bigger.' : 'Nothing could be left out.', 'info');
        return;
      }
      if (!report(commitDesign(n.id, r.design, mode === 'thicken' ? 'Thicken thin pieces' : 'Leave out thin parts'))) return;
      if (r.stillThin.length) toast(`${r.stillThin.length} piece${r.stillThin.length === 1 ? ' is' : 's are'} still thin where growing would close a gap. Leave those parts out, move pieces apart, or make the cookie bigger.`, 'info');
      else if (mode === 'remove') toast(`Left out ${r.removedMm2.toFixed(2)} mm² that could not print.`, 'info');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="notice issue issue-warning design-thin" data-testid="design-thin">
      <p>{simple
        ? `${count === 1 ? 'One piece of the picture has lines' : `${count} pieces of the picture have lines`} too thin to print. Make them thicker, or make the cookie bigger.`
        : `${count} ${scope ? 'selected ' : ''}piece${count === 1 ? ' has' : 's have'} parts thinner than ${L.len(contourDefaults.minFeatureWidthMm)} and may not print.`}</p>
      <div className="row-buttons">
        <button type="button" className="btn" disabled={locked || busy} data-testid="design-fix-thicken" title="Grow thin parts to the minimum width, keeping the minimum gap to other pieces" onClick={() => void fix('thicken')}>{simple ? 'Make thicker' : 'Thicken'}</button>
        <button type="button" className="btn" disabled={locked || busy} data-testid="design-fix-remove" title="Remove only the parts that are too thin to print" onClick={() => void fix('remove')}>{simple ? 'Leave them out' : 'Leave out thin parts'}</button>
      </div>
      {simple && <details><summary>Details</summary><p>Thinner than {L.len(contourDefaults.minFeatureWidthMm)}.</p></details>}
    </div>
  );
}

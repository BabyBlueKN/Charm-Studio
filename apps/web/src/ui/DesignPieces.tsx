/**
 * Stamp inspector: the artwork as separately editable pieces (schema 14 design). A map of the
 * design selects pieces (click; Shift or Ctrl adds); the selection can be moved, resized and
 * rotated numerically, duplicated, filled, given one height or deleted; shapes, text and pictures
 * can be added; the whole design can be resized. Every change is one undo step through state/design.
 */
import { useMemo, useRef, useState } from 'react';
import { CircleDot, Copy, Eye, EyeOff, Trash2 } from 'lucide-react';
import { COOKIE_SHAPES, cookieShape, cookieShapeBox, defaultContourOptions, type CookieShape, type Region } from '@charm-studio/contours';
import { contourDefaults, studioDefaults, textDefaults } from '@charm-studio/defaults';
import { defaultTextSpec, type CookieDesign, type DesignEntity, type StampNode } from '@charm-studio/document';
import { addPieces, deletePieces, designBounds, duplicatePieces, editDesign, fillPieceHoles, makePiecesEditable, piecesBounds, placePieces, resizeDesign, setPieceHeight, type DesignResult, type Placement } from '../state/design';
import { toast } from '../state/app';
import { ContourClient } from '../contours/client';
import { fonts } from '../text/fonts';
import { NumberField } from './NumberField';
import { fmt } from './expr';
import { Section } from './Section';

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

const ADD_SHAPES = COOKIE_SHAPES.filter((s) => ['heart', 'circle', 'star', 'square', 'ellipse', 'roundedRect', 'cloud'].includes(s.id));

/** Outlines for text, from the text worker (letters thickened to the minimum stroke). */
function textRegions(content: string): Promise<Region[]> {
  const spec = { ...defaultTextSpec(content), capHeightMm: studioDefaults.addPieceTextCapMm };
  return new Promise((resolve, reject) => {
    fonts().generate(spec.fontId, spec, (r) => {
      if (r.stage === 'final') resolve(r.regions);
    }, reject);
  });
}

/** Outlines of a picture, traced and thickened in the contour worker like an import. */
async function pictureRegions(file: File): Promise<Region[]> {
  const client = new ContourClient();
  try {
    await client.load(file);
    const r = await client.process({ ...defaultContourOptions(), size: { mode: 'fit', longestMm: studioDefaults.addPiecePictureMm } }, {
      minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, autoThicken: true, extraOutlineMm: 0, stepMm: contourDefaults.thickenStepMm,
    });
    if (!r?.detail.length) throw new Error('No artwork was found in this picture.');
    return r.detail;
  } finally {
    client.dispose();
  }
}

function DesignMap({ d, picked, onPick }: { d: CookieDesign; picked: string[]; onPick: (id: string | null, add: boolean) => void }) {
  // Large pieces first, so smaller pieces inside them stay clickable on top.
  const order = useMemo(() => d.entities.map((e, i) => ({ e, i, b: piecesBounds(d, [e.id]) })).sort((x, y) => {
    const area = (q: typeof x) => (q.b ? (q.b.max[0] - q.b.min[0]) * (q.b.max[1] - q.b.min[1]) : 0);
    return area(y) - area(x);
  }), [d]);
  const b = designBounds(d);
  if (!b) return null;
  const pad = 1;
  return (
    <svg className="design-map" data-testid="design-map" viewBox={`${b.min[0] - pad} ${-b.max[1] - pad} ${b.max[0] - b.min[0] + 2 * pad} ${b.max[1] - b.min[1] + 2 * pad}`}
      onClick={(ev) => ev.target === ev.currentTarget && onPick(null, false)} role="group" aria-label="Design map: click a piece to select it, Shift-click to add to the selection">
      <g transform="scale(1,-1)">
        {d.outline?.map((c) => <path key={c.id} className="design-map-outline" d={ringPath(c.segments.map((s) => s.start), true)} />)}
        {order.map(({ e, i }) => (
          <path key={e.id} data-testid={`design-map-${i}`} d={pathData(e)}
            className={`design-map-piece${picked.includes(e.id) ? ' on' : ''}${e.excluded ? ' off' : ''}${e.kind === 'stroke' ? ' line' : ''}`}
            style={e.kind === 'stroke' ? { strokeWidth: e.widthMm } : undefined}
            onClick={(ev) => onPick(e.id, ev.shiftKey || ev.ctrlKey || ev.metaKey)}>
            <title>{e.name ?? `Piece ${i + 1}`}</title>
          </path>
        ))}
      </g>
    </svg>
  );
}

export function DesignPieces({ n, locked }: { n: StampNode; locked: boolean }) {
  const d = n.artwork.design;
  const [picked, setPicked] = useState<string[]>([]);
  const [shape, setShape] = useState<CookieShape>('heart');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  if (!d) {
    return (
      <Section title="Artwork pieces">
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
  return (
    <Section title={`Artwork pieces (${d.entities.length})`}>
      <DesignMap d={d} picked={live} onPick={pick} />
      {sel ? (
        <div className="design-selection" data-testid="design-selection">
          <p className="hint" data-testid="design-sel-size">
            {live.length} selected · {fmt(sel.max[0] - sel.min[0])} × {fmt(sel.max[1] - sel.min[1])} mm{' '}
            <button type="button" className="link-btn" onClick={() => setPicked([])} data-testid="design-select-none">Clear</button>
          </p>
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
      <div className="design-add">
        <div className="row-buttons">
          <select value={shape} onChange={(e) => setShape(e.target.value as CookieShape)} aria-label="Shape to add" data-testid="design-add-shape-kind" disabled={locked}>
            {ADD_SHAPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <button type="button" className="btn" disabled={locked || busy} data-testid="design-add-shape"
            onClick={() => add(cookieShape(shape, ...cookieShapeBox(shape, studioDefaults.addPieceShapeMm)), COOKIE_SHAPES.find((s) => s.id === shape)!.label.toLowerCase(), 'shape')}>
            Add shape
          </button>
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

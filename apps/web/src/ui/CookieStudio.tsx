/**
 * Cookie Cutter Studio: start a cookie set from a shape, a picture or a name. Shape cutters are
 * built here; pictures and names continue in their own dialogs. The outlines are exact 2D regions
 * (packages/contours); every size is a starting value that stays editable in the inspector.
 */
import { useEffect, useMemo, useState } from 'react';
import { Cookie, ImagePlus, Shapes, Stamp, Type, X } from 'lucide-react';
import { solveSize } from '@charm-studio/kernel/browser';
import { cutterDefaults, cutterRevision, studioDefaults, twistLock } from '@charm-studio/defaults';
import { COOKIE_SHAPES, cookieShape, cookieShapeBox, type CookieShape, type Region } from '@charm-studio/contours';
import { commands } from '@charm-studio/document';
import { docStore, kernel, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { dialogFocus } from './dialogFocus';
import { fmt } from './expr';

type Start = 'menu' | 'shape';
type Make = 'cutter' | 'cutter+stamp';

function pathOf(rs: Region[], scale: number, cx: number, cy: number): string {
  const ring = (r: readonly (readonly [number, number])[]) => r.map(([x, y], i) => `${i ? 'L' : 'M'}${((x - cx) * scale).toFixed(2)},${(-(y - cy) * scale).toFixed(2)}`).join('') + 'Z';
  return rs.map((g) => ring(g.outer) + g.holes.map(ring).join('')).join('');
}

function ShapeThumb({ id }: { id: CookieShape }) {
  const d = useMemo(() => {
    const [w, h] = cookieShapeBox(id, 36);
    return pathOf(cookieShape(id, w, h), 1, 0, 0);
  }, [id]);
  return (
    <svg viewBox="-20 -20 40 40" width="40" height="40" aria-hidden="true">
      <path d={d} fillRule="evenodd" />
    </svg>
  );
}

export function CookieStudio() {
  const open = useApp((s) => s.studioOpen);
  const [start, setStart] = useState<Start>('menu');
  const [shape, setShape] = useState<CookieShape>('circle');
  const [longest, setLongest] = useState<number>(studioDefaults.stampFootprintMm);
  const [basis, setBasis] = useState<'stamp' | 'bore'>('stamp');
  const [height, setHeight] = useState<number>(cutterDefaults.heightMm);
  const [edge, setEdge] = useState<number>(cutterDefaults.cuttingEdgeMm);
  const [make, setMake] = useState<Make>('cutter+stamp');
  const [handle, setHandle] = useState(true);
  const [busy, setBusy] = useState(false);

  const withHandle = make === 'cutter+stamp' && handle;
  const request = useMemo(() => ({ shape, longest, basis, withHandle, height, edge }), [shape, longest, basis, withHandle, height, edge]);
  type Trial = Awaited<ReturnType<typeof kernel.shapeTrial>>;
  const [preview, setPreview] = useState<{ request: typeof request; trial?: Trial; error?: string }>();
  useEffect(() => {
    if (!open || start !== 'shape') return;
    let active = true;
    const timer = setTimeout(() => {
      void solveSize(request.basis, request.longest, async (mm) =>
        active ? kernel.shapeTrial(request.shape, mm, request.withHandle, { heightMm: request.height, cuttingEdgeMm: request.edge }) : null,
      ).then((trial) => {
        if (active && trial) setPreview({ request, trial });
      }).catch((e: unknown) => {
        if (active) setPreview({ request, error: e instanceof Error ? e.message : String(e) });
      });
    }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [open, start, request]);
  const current = preview?.request === request ? preview : null;
  const trial = current?.trial;
  const border = make === 'cutter+stamp' ? trial?.artwork.detail ?? [] : [];
  if (!open) return null;

  const close = () => {
    useApp.setState({ studioOpen: false });
    setStart('menu');
  };
  const scale = 150 / (trial?.size.outer ?? longest);

  const build = async () => {
    if (!trial) return;
    setBusy(true);
    try {
      const name = COOKIE_SHAPES.find((x) => x.id === shape)!.label;
      const ids = commands.addCookieSet(docStore, {
        name,
        artwork: { ...trial.artwork, source: null },
        handle: withHandle,
        backing: { shape: 'auto' },
        stampSettings: { backingClearanceMm: studioDefaults.shapeBackingClearanceMm },
        cutterSettings: { heightMm: height, cuttingEdgeMm: edge },
        // Cutter only: the stamp stays as the cutter's outline source, hidden (hidden parts are never exported).
        hideStamp: make === 'cutter',
      });
      close();
      A.setSelection([ids.cutterId ?? ids.stampId]);
      await kernel.whenIdle();
      A.fitAll();
    } catch (e) {
      toast(`Shape cutter: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const go = (state: Partial<ReturnType<typeof useApp.getState>>) => {
    close();
    useApp.setState(state);
  };

  return (
    <div className="modal-backdrop" onClick={close}>
      <div ref={dialogFocus} tabIndex={-1} className="modal modal-wide studio" role="dialog" aria-modal="true" aria-labelledby="studio-title" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && close()} data-testid="studio">
        <div className="modal-head">
          <h2 id="studio-title"><Cookie size={18} /> Cookie Cutter Studio</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>
        </div>
        {start === 'menu' ? (
          <div className="studio-starts">
            <button type="button" className="studio-start" data-testid="studio-shape" onClick={() => setStart('shape')}>
              <span className="cc-icon"><Shapes size={22} /></span>
              <strong>Shape cutter</strong>
              <small>Circle, heart, star, gingerbread person and more, at any size.</small>
            </button>
            <button type="button" className="studio-start" data-testid="studio-picture" onClick={() => go({ importOpen: true })}>
              <span className="cc-icon warm"><ImagePlus size={22} /></span>
              <strong>From a picture</strong>
              <small>A PNG, JPEG or SVG becomes a stamp, a fitting cutter and a handle.</small>
            </button>
            <button type="button" className="studio-start" data-testid="studio-name" onClick={() => go({ textEditor: { id: null } })}>
              <span className="cc-icon"><Type size={22} /></span>
              <strong>Name or text</strong>
              <small>Letters as a stamp with a cutter, in any installed or imported font.</small>
            </button>
            <button type="button" className="studio-start" data-testid="studio-dough-stamp" onClick={() => go({ importOpen: true })}>
              <span className="cc-icon warm"><Stamp size={22} /></span>
              <strong>Dough stamp</strong>
              <small>A stamp from a picture. Untick “Include cutter” to make the stamp alone.</small>
            </button>
          </div>
        ) : (
          <div className="studio-body">
            <div className="studio-side">
              <button type="button" className="link-btn" onClick={() => setStart('menu')}>← All starting points</button>
              <fieldset className="section">
                <legend>Shape</legend>
                <div className="shape-grid" role="radiogroup" aria-label="Cookie shape">
                  {COOKIE_SHAPES.map((s) => (
                    <button key={s.id} type="button" role="radio" aria-checked={shape === s.id} className={`shape-item${shape === s.id ? ' on' : ''}`} title={s.label} onClick={() => setShape(s.id)} data-testid={`studio-shape-${s.id}`}>
                      <ShapeThumb id={s.id} />
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="section">
                <legend>Size</legend>
                <label className="field">
                  <span className="field-label">Longest side</span>
                  <select value={basis} data-testid="studio-basis" onChange={(e) => setBasis(e.target.value as typeof basis)}>
                    <option value="stamp">Stamp footprint</option>
                    <option value="bore">Cutter inside (before baking)</option>
                  </select>
                </label>
                <label className="slider">
                  <span>{basis === 'stamp' ? 'Stamp footprint' : 'Cutter inside'} <b>{fmt(longest)} mm</b></span>
                  <input type="range" min={studioDefaults.shapeLongestRangeMm[0]} max={studioDefaults.shapeLongestRangeMm[1]} step={1} value={longest} onChange={(e) => setLongest(Number(e.target.value))} data-testid="studio-size" />
                </label>
              </fieldset>
              <fieldset className="section">
                <legend>Cutter · {cutterRevision} profile</legend>
                <label className="slider">
                  <span>Height <b>{fmt(height)} mm</b></span>
                  <input type="range" min={studioDefaults.cutterHeightRangeMm[0]} max={studioDefaults.cutterHeightRangeMm[1]} step={1} value={height} onChange={(e) => setHeight(Number(e.target.value))} data-testid="studio-height" />
                  <small>Choose a height above the rolled dough thickness.</small>
                </label>
                <label className="slider">
                  <span>Cutting edge <b>{fmt(edge)} mm</b></span>
                  <input type="range" min={studioDefaults.cuttingEdgeRangeMm[0]} max={studioDefaults.cuttingEdgeRangeMm[1]} step={0.05} value={edge} onChange={(e) => setEdge(Number(e.target.value))} data-testid="studio-edge" />
                  <small>Check edge continuity in the slicer and test strength on a sample.</small>
                </label>
              </fieldset>
              <fieldset className="section">
                <legend>Make</legend>
                <div className="segmented" role="radiogroup" aria-label="What to make">
                  <button type="button" role="radio" aria-checked={make === 'cutter+stamp'} className={make === 'cutter+stamp' ? 'on' : ''} onClick={() => setMake('cutter+stamp')} data-testid="studio-make-set">Cutter + stamp</button>
                  <button type="button" role="radio" aria-checked={make === 'cutter'} className={make === 'cutter' ? 'on' : ''} onClick={() => setMake('cutter')} data-testid="studio-make-cutter">Cutter only</button>
                </div>
                {make === 'cutter+stamp' && (
                  <label className="check"><input type="checkbox" checked={handle} onChange={(e) => setHandle(e.target.checked)} /> Include a handle · {twistLock.revision} {twistLock.name} (geometry only, print on hold)</label>
                )}
                <p className="hint">
                  {make === 'cutter+stamp'
                    ? `The stamp presses a ${fmt(studioDefaults.borderWidthMm)} mm rim ${fmt(studioDefaults.borderInsetMm)} mm inside the edge. Add your own artwork later by importing a picture.`
                    : 'Only the cutter is exported. Its outline is kept as a hidden stamp in the object list.'}
                </p>
              </fieldset>
            </div>
            <div className="studio-preview">
              <svg viewBox="-90 -90 180 180" className="studio-svg" aria-label={`${COOKIE_SHAPES.find((x) => x.id === shape)!.label} outline preview`}>
                <path className="sp-lip" d={pathOf(trial?.lip ?? [], scale, 0, 0)} fillRule="evenodd" />
                <path className="sp-wall" d={pathOf(trial?.wall ?? [], scale, 0, 0)} fillRule="evenodd" />
                <path className="sp-cookie" d={pathOf(trial?.bore ?? [], scale, 0, 0)} fillRule="evenodd" />
                {border.length > 0 && <path className="sp-border" d={pathOf(border, scale, 0, 0)} fillRule="evenodd" />}
              </svg>
              <dl className="facts studio-facts" data-testid="studio-summary">
                {trial ? <>
                  <dt>Stamp footprint</dt><dd>{trial.size.stamp.toFixed(2)} mm</dd>
                  <dt>Cutter inside</dt><dd>{trial.size.bore.toFixed(2)} mm</dd>
                  <dt>Cutter outer × height</dt><dd>{trial.size.outer.toFixed(2)} × {fmt(height)} mm</dd>
                </> : <><dt>Size</dt><dd>{current?.error ?? 'Calculating…'}</dd></>}
                <dt>Printing</dt><dd>designed to print without supports: cutter lip down, stamp face up</dd>
              </dl>
              <p className="hint">The exact sizes are measured on the built solids, in the inspector.</p>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={close}>Cancel</button>
                <button type="button" className="btn btn-primary" disabled={busy || !trial} onClick={() => void build()} data-testid="studio-create">
                  {make === 'cutter' ? 'Create cutter' : 'Create cutter and stamp'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

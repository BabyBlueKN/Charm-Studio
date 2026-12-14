/**
 * Cookie Cutter Studio: start a cookie set from a shape, a picture or a name. Shape cutters are
 * built here; pictures and names continue in their own dialogs. The outlines are exact 2D regions
 * (packages/contours); every size is a starting value that stays editable in the inspector.
 */
import { useMemo, useState } from 'react';
import { Cookie, ImagePlus, Shapes, Stamp, Type, X } from 'lucide-react';
import { cutterDefaults, cutterRevision, studioDefaults, twistLock } from '@charm-studio/defaults';
import { COOKIE_SHAPES, cookieShape, cookieShapeBox, difference, draftProfile, offset, type CookieShape, type Region } from '@charm-studio/contours';
import { commands, defaultStampSettings } from '@charm-studio/document';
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

/** Border imprint for the stamp: a rim inside the outline. */
function borderRegions(shape: Region[]): Region[] {
  const outer = offset(shape, -studioDefaults.borderInsetMm, 0.01);
  return difference(outer, offset(outer, -studioDefaults.borderWidthMm, 0.01));
}

export function CookieStudio() {
  const open = useApp((s) => s.studioOpen);
  const [start, setStart] = useState<Start>('menu');
  const [shape, setShape] = useState<CookieShape>('circle');
  const [longest, setLongest] = useState<number>(studioDefaults.shapeLongestMm);
  const [changed, setChanged] = useState({ size: false, height: false, edge: false });
  const [height, setHeight] = useState<number>(cutterDefaults.heightMm);
  const [edge, setEdge] = useState<number>(cutterDefaults.cuttingEdgeMm);
  const [make, setMake] = useState<Make>('cutter+stamp');
  const [handle, setHandle] = useState(true);
  const [busy, setBusy] = useState(false);

  const [w, h] = cookieShapeBox(shape, longest);
  const outline = useMemo(() => cookieShape(shape, w, h), [shape, w, h]);
  const border = useMemo(() => (make === 'cutter+stamp' ? borderRegions(outline) : []), [make, outline]);
  if (!open) return null;

  const close = () => {
    useApp.setState({ studioOpen: false });
    setStart('menu');
  };
  // Cutter footprint: the cookie plus clearance, wall and lip on each side (the exact size is measured after building).
  const c = cutterDefaults;
  const extra = 2 * (c.clearancePerSideMm + c.baseWallMm + c.lipExtensionMm);
  const scale = 150 / Math.max(w + extra, h + extra);

  const build = async () => {
    setBusy(true);
    try {
      const name = COOKIE_SHAPES.find((x) => x.id === shape)!.label;
      // The stamp follows the design with no edge clearance, and the design's outline is the shape
      // shrunk by the detail flare: so the backing is the chosen shape (convex tips rounded by the
      // flare) and the cutter's inside is that shape plus the cutter clearance.
      const st = defaultStampSettings('deboss');
      const levels = draftProfile(st.detailMm, st.draftDeg, st.filletMm, 0.02);
      const flare = levels[levels.length - 1]!.s;
      const silhouette = offset(outline, -flare, 0.01);
      const detail = border.length ? border : borderRegions(outline);
      const ids = commands.addCookieSet(docStore, {
        name,
        artwork: { detail, silhouette, source: null, sizing: { basis: 'stamp', longestMm: longest, explicit: changed.size } },
        handle: make === 'cutter+stamp' && handle,
        stampSettings: { backingClearanceMm: 0 },
        cutterSettings: { ...(changed.height ? { heightMm: height } : {}), ...(changed.edge ? { cuttingEdgeMm: edge } : {}) },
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
              <small>A PNG, JPEG, WebP or SVG becomes a stamp, a fitting cutter and a handle.</small>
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
                <label className="slider">
                  <span>Longest side <b>{fmt(longest)} mm</b></span>
                  <input type="range" min={studioDefaults.shapeLongestRangeMm[0]} max={studioDefaults.shapeLongestRangeMm[1]} step={1} value={longest} onChange={(e) => { setChanged({ ...changed, size: true }); setLongest(Number(e.target.value)); }} data-testid="studio-size" />
                  <small>Most cookie cutters are 50–90 mm. The cookie is this size plus {fmt(c.clearancePerSideMm)} mm per side.</small>
                </label>
              </fieldset>
              <fieldset className="section">
                <legend>Cutter · {cutterRevision} profile</legend>
                <label className="slider">
                  <span>Height <b>{fmt(height)} mm</b></span>
                  <input type="range" min={studioDefaults.cutterHeightRangeMm[0]} max={studioDefaults.cutterHeightRangeMm[1]} step={1} value={height} onChange={(e) => { setChanged({ ...changed, height: true }); setHeight(Number(e.target.value)); }} data-testid="studio-height" />
                  <small>Choose a height above the rolled dough thickness.</small>
                </label>
                <label className="slider">
                  <span>Cutting edge <b>{fmt(edge)} mm</b></span>
                  <input type="range" min={studioDefaults.cuttingEdgeRangeMm[0]} max={studioDefaults.cuttingEdgeRangeMm[1]} step={0.05} value={edge} onChange={(e) => { setChanged({ ...changed, edge: true }); setEdge(Number(e.target.value)); }} data-testid="studio-edge" />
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
                  <label className="check"><input type="checkbox" checked={handle} onChange={(e) => setHandle(e.target.checked)} /> Include a handle · {twistLock.revision} TwistLock (geometry only, print on hold)</label>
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
                <path className="sp-lip" d={pathOf(offset(outline, c.clearancePerSideMm + c.baseWallMm + c.lipExtensionMm, 0.05), scale, 0, 0)} fillRule="evenodd" />
                <path className="sp-wall" d={pathOf(difference(offset(outline, c.clearancePerSideMm + edge, 0.05), offset(outline, c.clearancePerSideMm, 0.05)), scale, 0, 0)} fillRule="evenodd" />
                <path className="sp-cookie" d={pathOf(outline, scale, 0, 0)} fillRule="evenodd" />
                {border.length > 0 && <path className="sp-border" d={pathOf(border, scale, 0, 0)} fillRule="evenodd" />}
              </svg>
              <dl className="facts studio-facts" data-testid="studio-summary">
                <dt>Cookie</dt><dd>{fmt(w + 2 * c.clearancePerSideMm)} × {fmt(h + 2 * c.clearancePerSideMm)} mm</dd>
                <dt>Cutter</dt><dd>about {fmt(w + extra)} × {fmt(h + extra)} × {fmt(height)} mm</dd>
                <dt>Printing</dt><dd>designed to print without supports: cutter lip down, stamp face up</dd>
              </dl>
              <p className="hint">The exact sizes are measured on the built solids, in the inspector.</p>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={close}>Cancel</button>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void build()} data-testid="studio-create">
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

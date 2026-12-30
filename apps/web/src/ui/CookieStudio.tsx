/**
 * Cookie Cutter Studio: the start page of the cookie flow. Basic shapes and the ready-made designs
 * of the cookie library become a set here; the Picture and Name tabs continue on their own pages.
 * The outlines are exact 2D regions (packages/contours); every size is a starting value that stays
 * editable in the inspector. In simple mode the page is a picture, a shape, a size and one button.
 */
import { useEffect, useMemo, useState } from 'react';
import { Cookie, Search, X } from 'lucide-react';
import { solveSize, type FinishedSize } from '@charm-studio/kernel/browser';
import { cutterDefaults, cutterRevision, studioDefaults, setPartDefaults, handleSizes } from '@charm-studio/defaults';
import { COOKIE_SHAPES, cookieShape, cookieShapeBox, type CookieShape, type Region } from '@charm-studio/contours';
import { commands, defaultCutterSettings, outlinesMark, stampSettingsForMount } from '@charm-studio/document';
import type { ContourClient, LoadedFile, ProcessResult } from '../contours/client';
import { takeWorker } from '../contours/warm';
import { docStore, kernel, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { useBuildAhead, type SetOptions } from '../state/buildAhead';
import { findShapes, libraryFile, libraryShape, loadedLoops, loadLoops, type LibraryShape } from '../state/cookieLibrary';
import { useSimple } from '../state/uiMode';
import { useWarm } from '../state/warmUp';
import { MainButton } from './MainButton';
import { initialSettings, mountOf, processArtwork, type ArtworkSettings } from './artworkImport';
import { useCookieOutline } from './cookiePreview';
import { dialogFocus } from './dialogFocus';
import { START_TITLE, StudioTabs } from './StudioTabs';
import { SetParts } from './SetParts';
import { CookieLegend, CookiePicture, HiddenSettings, MoreOptions, PlainNotes, SizePicker, YouGet, boundsOfRegions, regionsPath } from './StartParts';
import { plainError } from './plainIssues';
import { useLengths } from '../state/units';
import { changeDrawnCookie, forgetDrawnCookie, useDrawnCookie } from '../sketch/drawnCookie';
import { outlineNotes } from '../sketch/cookieOutline';
import type { OutlineNote } from '@charm-studio/kernel/browser';

type Make = 'cutter' | 'cutter+stamp';
type Pick = { kind: 'shape'; id: CookieShape } | { kind: 'library'; id: string } | { kind: 'drawn' };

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

function DrawnThumb({ outline, longestMm }: { outline: Region[]; longestMm: number }) {
  const b = boundsOfRegions(outline)!;
  return (
    <svg viewBox="-20 -20 40 40" width="40" height="40" aria-hidden="true">
      <path d={pathOf(outline, 36 / longestMm, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)} />
    </svg>
  );
}

/** A ready-made design drawn as a cookie: its loops filled as dough, then its lines on top. */
function LibraryThumb({ id }: { id: string }) {
  const [loops, setLoops] = useState(() => loadedLoops(id) ?? []);
  useEffect(() => {
    let live = true;
    void loadLoops(id).then((l) => { if (live) setLoops(l); });
    return () => { live = false; };
  }, [id]);
  const rings = useMemo(() => loops.map((l) => regionsPath([{ outer: l, holes: [] }])), [loops]);
  if (!rings.length) return <svg viewBox="-9 -9 18 18" width="40" height="40" aria-hidden="true" />;
  return (
    <svg viewBox="-8.4 -8.4 16.8 16.8" width="40" height="40" aria-hidden="true">
      {rings.map((d, i) => <path key={i} d={d} className="lt-dough" />)}
      <path d={rings.join('')} fillRule="evenodd" className="lt-lines" />
    </svg>
  );
}

interface LibraryTrial { shape: LibraryShape; settings: ArtworkSettings; kind: LoadedFile['kind']; result: ProcessResult; size: FinishedSize | null }

/** The chosen ready-made design as finished artwork, through the same steps as the picture page. */
function useLibraryTrial(id: string | null, settings: ArtworkSettings, cutter: { heightMm: number; cuttingEdgeMm: number }) {
  const [source, setSource] = useState<{ id: string; client: ContourClient; kind: LoadedFile['kind'] } | null>(null);
  const [found, setFound] = useState<LibraryTrial | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    const client = takeWorker();
    setError(null);
    void libraryFile(id).then((f) => client.load(f)).then((loaded) => { if (live) setSource({ id, client, kind: loaded.kind }); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; client.dispose(); };
  }, [id]);
  useEffect(() => {
    if (!source || source.id !== id) return;
    let live = true;
    const shape = libraryShape(source.id)!;
    const timer = setTimeout(() => {
      processArtwork({
        client: source.client, settings, cutterSettings: { ...defaultCutterSettings(), ...cutter }, live: () => live,
        onQuick: (result) => setFound({ shape, settings, kind: source.kind, result, size: null }),
      }).then((r) => {
        if (!live || !r) return;
        setFound({ shape, settings, kind: source.kind, ...r });
        setError(null);
      }).catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [source, id, settings, cutter]);
  const mine = found && found.shape.id === id ? found : null;
  return { error, shown: mine, ready: mine?.size && mine.settings === settings ? mine : null };
}

export function CookieStudio() {
  const L = useLengths();
  const open = useApp((s) => s.studioOpen);
  const simple = useSimple();
  useWarm(open);
  const [pick, setPick] = useState<Pick>({ kind: 'shape', id: 'circle' });
  const { drawn, shown } = useDrawnCookie();
  const [query, setQuery] = useState('');
  const [longest, setLongest] = useState<number>(studioDefaults.stampFootprintMm);
  const [basis, setBasis] = useState<'stamp' | 'bore'>('stamp');
  const [height, setHeight] = useState<number>(cutterDefaults.heightMm);
  const [edge, setEdge] = useState<number>(cutterDefaults.cuttingEdgeMm);
  const [make, setMake] = useState<Make>('cutter+stamp');
  const [hole, setHole] = useState<boolean>(setPartDefaults.hole);
  const [handle, setHandle] = useState<boolean>(setPartDefaults.handle);
  const [lock, setLock] = useState<boolean>(setPartDefaults.lock);
  const [handleSize, setHandleSize] = useState<number>(handleSizes.standard);
  const [busy, setBusy] = useState(false);

  // A drawing handed over is chosen, in the size it was drawn.
  useEffect(() => {
    if (!shown || !drawn) return;
    const [min, max] = studioDefaults.shapeLongestRangeMm;
    setPick({ kind: 'drawn' });
    setBasis('stamp');
    setLongest(Math.min(max, Math.max(min, Math.round(drawn.longestMm * 10) / 10)));
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps -- each time one is handed over, not when its tab is shown again
  // Another tab has no such drawing.
  useEffect(() => { if (!drawn) setPick((p) => (p.kind === 'drawn' ? { kind: 'shape', id: 'circle' } : p)); }, [drawn]);

  const withHandle = make === 'cutter+stamp' && handle;
  const withHole = make === 'cutter+stamp' && hole;
  const mount = mountOf(withHole, lock);
  const shape = pick.kind === 'shape' ? pick.id : pick.kind === 'drawn' ? drawn?.outline ?? null : null;
  const inside = pick.kind === 'drawn' ? drawn?.inside : undefined;
  const request = useMemo(() => ({ shape, inside, longest, basis, mount, height, edge, handleSize }), [shape, inside, longest, basis, mount, height, edge, handleSize]);
  type Trial = Awaited<ReturnType<typeof kernel.shapeTrial>> & { notes?: OutlineNote[] };
  const [preview, setPreview] = useState<{ request: typeof request; trial?: Trial; error?: string }>();
  useEffect(() => {
    if (!open || !request.shape) return;
    const id = request.shape;
    let active = true;
    const timer = setTimeout(() => {
      void solveSize(request.basis, request.longest, async (mm): Promise<Trial | null> => {
        if (!active) return null;
        const profile = { heightMm: request.height, cuttingEdgeMm: request.edge };
        return typeof id === 'string' ? kernel.shapeTrial(id, mm, request.mount, profile, request.handleSize) : kernel.outlineTrial(id, mm, request.mount, profile, request.handleSize, request.inside);
      },
      ).then((trial) => {
        if (active && trial) setPreview({ request, trial });
      }).catch((e: unknown) => {
        if (active) setPreview({ request, error: e instanceof Error ? e.message : String(e) });
      });
    }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [open, request]);
  const current = preview?.request === request ? preview : null;
  const trial = current?.trial;
  const border = make === 'cutter+stamp' ? trial?.artwork.detail ?? [] : [];

  const libraryId = open && pick.kind === 'library' ? pick.id : null;
  const settings = useMemo<ArtworkSettings>(() => ({ ...initialSettings(), longestMm: longest, basis, withHole, withHandle, withLock: lock, handleSizeMm: handleSize }), [longest, basis, withHole, withHandle, lock, handleSize]);
  const profile = useMemo(() => ({ heightMm: height, cuttingEdgeMm: edge }), [height, edge]);
  const library = useLibraryTrial(libraryId, settings, profile);
  const design = library.shown?.result;
  const designArt = useMemo(() => (design ? { detail: design.detail, silhouette: design.artwork.silhouette } : null), [design]);
  const stampSettings = useMemo(() => stampSettingsForMount('deboss', mount, undefined, handleSize), [mount, handleSize]);
  const designOutline = useCookieOutline(designArt, stampSettings);

  const notes = pick.kind === 'drawn' ? outlineNotes(trial?.notes ?? [], !!drawn?.beside, L.len, make !== 'cutter') : [];
  const stopped = notes.some((n) => n.tone === 'stop');
  /** The set that the button adds; null while there is none. */
  const setOf = (name: string): SetOptions | null => {
    const ready = library.ready;
    if (pick.kind !== 'library' ? !trial || stopped : !ready) return null;
    return {
      name,
      ...(pick.kind !== 'library'
        ? {
          artwork: { ...trial!.artwork, source: null, ...(pick.kind === 'drawn' && drawn ? { drawing: { sketch: drawn.sketch, made: outlinesMark(trial!.artwork) } } : {}) },
          backing: { shape: 'auto' as const },
          stampSettings: { backingClearanceMm: studioDefaults.shapeBackingClearanceMm },
        }
        // As the picture page adds it: the artwork, with every stamp setting at its default.
        : { artwork: { detail: ready!.result.detail, silhouette: ready!.result.artwork.silhouette, source: { kind: ready!.kind, fileName: `${name}.svg` } } }),
      hole: withHole,
      handle: withHandle,
      lock,
      handleSizeMm: handleSize,
      cutterSettings: { heightMm: height, cuttingEdgeMm: edge },
      // Cutter only: the stamp stays as the cutter's outline source, hidden (hidden parts are never exported).
      hideStamp: make === 'cutter',
    };
  };
  // Built while the cookie is looked at.
  useBuildAhead(open && !busy ? setOf('Next') : null, [trial, library.ready, stopped, withHole, withHandle, lock, handleSize, height, edge, make]);
  if (!open) return null;

  const label = pick.kind === 'drawn' ? 'My drawing' : pick.kind === 'shape' ? COOKIE_SHAPES.find((x) => x.id === pick.id)!.label : libraryShape(pick.id)!.name;
  const size = pick.kind !== 'library' ? trial?.size : library.ready?.size;
  const error = pick.kind !== 'library' ? current?.error : library.error;
  const close = () => {
    useApp.setState({ studioOpen: false });
  };
  const scale = 150 / (trial?.size.outer ?? longest);

  const build = async () => {
    const set = setOf(label);
    if (!set) return;
    setBusy(true);
    try {
      A.roomForSet();
      const ids = commands.addCookieSet(docStore, set);
      if (pick.kind === 'drawn') {
        forgetDrawnCookie();
        setPick({ kind: 'shape', id: 'circle' });
      }
      close();
      // With stamps and cutters apart the view stays with the stamps, as for a picture or words.
      A.setSelection([docStore.project.printing.apart && make !== 'cutter' ? ids.stampId : ids.cutterId ?? ids.stampId]);
      await A.fitWhenReady();
    } catch (e) {
      toast(`Shape cutter: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const designs = findShapes(query, null);
  const basics = COOKIE_SHAPES.filter((s) => words.every((w) => `${s.label} basic shape`.toLowerCase().includes(w)));
  const gallery = (
    <>
      {simple && (
        <label className="gallery-search">
          <Search size={16} aria-hidden />
          <input type="search" className="text-input" value={query} placeholder="Search shapes" aria-label="Search shapes" data-testid="studio-search" onChange={(e) => setQuery(e.target.value)} />
        </label>
      )}
      <div role="radiogroup" aria-label="Cookie shape">
        {drawn && (
          <>
            <h3 className="gallery-title">Your drawing</h3>
            <div className="shape-grid">
              <button type="button" role="radio" aria-checked={pick.kind === 'drawn'} className={`shape-item${pick.kind === 'drawn' ? ' on' : ''}`} title="My drawing" onClick={() => setPick({ kind: 'drawn' })} data-testid="studio-drawn">
                <DrawnThumb outline={drawn.outline} longestMm={drawn.longestMm} />
                <span>My drawing</span>
              </button>
            </div>
          </>
        )}
        {designs.length > 0 && <h3 className="gallery-title">Ready-made cookies</h3>}
        <div className="shape-grid">
          {designs.map((s) => {
            const on = pick.kind === 'library' && pick.id === s.id;
            return (
              <button key={s.id} type="button" role="radio" aria-checked={on} className={`shape-item library-thumb${on ? ' on' : ''}`} title={s.name} onClick={() => setPick({ kind: 'library', id: s.id })} data-testid={`studio-library-${s.id}`}>
                <LibraryThumb id={s.id} />
                <span>{s.name}</span>
              </button>
            );
          })}
        </div>
        {basics.length > 0 && <h3 className="gallery-title">Simple shapes</h3>}
        <div className="shape-grid">
          {basics.map((s) => {
            const on = pick.kind === 'shape' && pick.id === s.id;
            return (
              <button key={s.id} type="button" role="radio" aria-checked={on} className={`shape-item${on ? ' on' : ''}`} title={s.label} onClick={() => setPick({ kind: 'shape', id: s.id })} data-testid={`studio-shape-${s.id}`}>
                <ShapeThumb id={s.id} />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>
      {!designs.length && !basics.length && <p className="hint">No shape matches “{query}”. Try another word, or start from a picture.</p>}
    </>
  );
  const makeChoice = (
    <>
      <div className="segmented" role="radiogroup" aria-label="What to make">
        <button type="button" role="radio" aria-checked={make === 'cutter+stamp'} className={make === 'cutter+stamp' ? 'on' : ''} onClick={() => setMake('cutter+stamp')} data-testid="studio-make-set">Cutter and stamp</button>
        <button type="button" role="radio" aria-checked={make === 'cutter'} className={make === 'cutter' ? 'on' : ''} onClick={() => setMake('cutter')} data-testid="studio-make-cutter">Cutter only</button>
      </div>
      {make === 'cutter+stamp' && (
        <SetParts prefix="studio" showCutter={false} value={{ cutter: true, hole, handle, lock, sizeMm: handleSize }} onChange={(v) => { setHole(v.hole); setHandle(v.handle); setLock(v.lock); setHandleSize(v.sizeMm); }} />
      )}
    </>
  );
  const picture = pick.kind === 'library'
    ? (designArt
      ? <CookiePicture outline={designOutline ?? designArt.silhouette} art={make === 'cutter' ? [] : designArt.detail} label={`${label} cookie`} testId="studio-picture-of" />
      : <p className="hint picture-wait">{error ? '' : 'Drawing your cookie…'}</p>)
    : trial
      ? <CookiePicture outline={trial.bore} art={border} label={`${label} cookie`} testId="studio-picture-of" />
      : <p className="hint picture-wait">{error ? '' : 'Drawing your cookie…'}</p>;
  const shell = (body: React.ReactNode, actions: React.ReactNode) => (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} className={`modal modal-wide studio${simple ? ' simple' : ''}`} role="dialog" aria-modal="false" aria-labelledby="studio-title" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }} data-testid="studio">
        <div className="modal-head">
          <h2 id="studio-title"><Cookie size={18} /> {simple ? START_TITLE : 'Cookie Cutter Studio'}</h2>
          <StudioTabs active="shape" />
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={close}><X size={18} /></button>
        </div>
        {body}
        <div className="modal-actions">{actions}</div>
      </div>
    </div>
  );
  const ready = !!size && !busy && !stopped;
  const ofDrawing = pick.kind === 'drawn' && (
    <div className="drawn-notes">
      <PlainNotes notes={notes} details={[]} testId="drawn-notes" />
      <button type="button" className="link-btn" data-testid="drawn-change" title="You can also change it after the cookie cutter is made" onClick={() => { close(); changeDrawnCookie(); }}>Change the drawing</button>
    </div>
  );

  if (simple) {
    return shell(
      <div className="studio-body">
        <div className="studio-side">
          <h3 className="start-step">Pick a shape</h3>
          <div className="gallery">{gallery}</div>
          <MoreOptions what="The cutter's height and edge">{makeChoice}</MoreOptions>
        </div>
        <div className="studio-preview">
          <div className="cookie-stage">{picture}</div>
          {error && <div className="alert alert-error" role="alert">{plainError(error)}</div>}
          <CookieLegend stamp={make !== 'cutter'} />
          {ofDrawing}
          <HiddenSettings show={basis !== 'stamp' || height !== cutterDefaults.heightMm || edge !== cutterDefaults.cuttingEdgeMm} />
          <SizePicker label="Cookie size" note={basis === 'bore' ? 'inside the cutter' : 'longest side'} value={longest} min={studioDefaults.shapeLongestRangeMm[0]} max={studioDefaults.shapeLongestRangeMm[1]} onChange={setLongest} testId="studio-size" />
        </div>
      </div>,
      <>
        <YouGet {...(pick.kind === 'drawn' ? { later: 'You can change its size and its parts later.' } : {})} stamp={make !== 'cutter'} hole={hole} handle={handle} lock={lock} />
        <button type="button" className="btn" onClick={close}>Cancel</button>
        <MainButton ready={ready} waiting={!size && !error && !busy} onPress={() => void build()} testId="studio-create">{busy ? 'Making it…' : size || error || stopped ? 'Make my cookie cutter' : 'Getting it ready…'}</MainButton>
      </>,
    );
  }

  return shell(
    <div className="studio-body">
      <div className="studio-side">
        <fieldset className="section">
          <legend>Shape</legend>
          {gallery}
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
            <span>{basis === 'stamp' ? 'Stamp footprint' : 'Cutter inside'} <b>{L.len(longest)}</b></span>
            <input type="range" min={studioDefaults.shapeLongestRangeMm[0]} max={studioDefaults.shapeLongestRangeMm[1]} step={1} value={longest} onChange={(e) => setLongest(Number(e.target.value))} data-testid="studio-size" />
          </label>
        </fieldset>
        <fieldset className="section">
          <legend>Cutter · {cutterRevision} profile</legend>
          <label className="slider">
            <span>Height <b>{L.len(height)}</b></span>
            <input type="range" min={studioDefaults.cutterHeightRangeMm[0]} max={studioDefaults.cutterHeightRangeMm[1]} step={1} value={height} onChange={(e) => setHeight(Number(e.target.value))} data-testid="studio-height" />
            <small>Choose a height above the rolled dough thickness.</small>
          </label>
          <label className="slider">
            <span>Cutting edge <b>{L.len(edge)}</b></span>
            <input type="range" min={studioDefaults.cuttingEdgeRangeMm[0]} max={studioDefaults.cuttingEdgeRangeMm[1]} step={0.05} value={edge} onChange={(e) => setEdge(Number(e.target.value))} data-testid="studio-edge" />
            <small>Check edge continuity in the slicer and test strength on a sample.</small>
          </label>
        </fieldset>
        <fieldset className="section">
          <legend>Make</legend>
          {makeChoice}
          <p className="hint">
            {make === 'cutter'
              ? 'Only the cutter is exported. Its outline is kept as a hidden stamp in the object list.'
              : pick.kind === 'library'
                ? 'The stamp presses the drawing into the dough. Every size can be changed after adding.'
                : `The stamp presses a ${L.len(studioDefaults.borderWidthMm)} rim ${L.len(studioDefaults.borderInsetMm)} inside the edge${pick.kind === 'drawn' && (inside?.rings.length || inside?.lines.length) ? ', and what you drew inside it.' : '. Add your own artwork later by importing a picture.'}`}
          </p>
        </fieldset>
      </div>
      <div className="studio-preview">
        {pick.kind === 'library' ? <div className="cookie-stage">{picture}</div> : (
          <svg viewBox="-90 -90 180 180" className="studio-svg" aria-label={`${label} outline preview`}>
            <path className="sp-lip" d={pathOf(trial?.lip ?? [], scale, 0, 0)} fillRule="evenodd" />
            <path className="sp-wall" d={pathOf(trial?.wall ?? [], scale, 0, 0)} fillRule="evenodd" />
            <path className="sp-cookie" d={pathOf(trial?.bore ?? [], scale, 0, 0)} fillRule="evenodd" />
            {border.length > 0 && <path className="sp-border" d={pathOf(border, scale, 0, 0)} fillRule="evenodd" />}
          </svg>
        )}
        <dl className="facts studio-facts" data-testid="studio-summary">
          {size ? <>
            <dt>Stamp footprint</dt><dd>{L.fixed(size.stamp, 2)} {L.unit}</dd>
            <dt>Cutter inside</dt><dd>{L.fixed(size.bore, 2)} {L.unit}</dd>
            <dt>Cutter outer × height</dt><dd>{L.fixed(size.outer, 2)} × {L.len(height)}</dd>
          </> : <><dt>Size</dt><dd>{error ?? 'Calculating…'}</dd></>}
          <dt>Printing</dt><dd>designed to print without supports: cutter lip down, stamp face up</dd>
        </dl>
        {ofDrawing}
        <p className="hint">The exact sizes are measured on the built solids, in the inspector.</p>
      </div>
    </div>,
    <>
      <button type="button" className="btn" onClick={close}>Cancel</button>
      <MainButton ready={ready} waiting={!size && !error && !busy} onPress={() => void build()} testId="studio-create">
        {make === 'cutter' ? 'Create cutter' : 'Create cutter and stamp'}
      </MainButton>
    </>,
  );
}

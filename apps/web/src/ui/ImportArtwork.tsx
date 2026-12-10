/**
 * Import artwork (PNG or SVG) as an outline: background removal, tracing, smoothing, width
 * analysis and intelligent thickening run in a worker; this dialog shows the before/after, marks
 * problem areas, and adds the result to the scene as an exact extruded outline.
 */
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { contourDefaults, stampDefaults } from '@webcad/defaults';
import { commands } from '@webcad/document';
import type { ContourOptions, Region } from '@webcad/contours';
import { ContourClient, type LoadedFile, type ProcessResult } from '../contours/client';
import { docStore, kernel, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { NumberField } from './NumberField';
import { fmt } from './expr';
import { dialogFocus } from './dialogFocus';

type View = 'before' | 'after' | 'both';
type Use = 'detail' | 'silhouette';
/** What the artwork becomes: a cookie set (stamp + cutter + handle) or a plain extruded outline. */
type Create = 'deboss' | 'emboss' | 'outline';

interface Settings {
  background: ContourOptions['background'];
  autoThreshold: boolean;
  threshold: number;
  invert: boolean;
  smoothing: number;
  noiseAreaMm2: number;
  keepAspect: boolean;
  longestMm: number;
  widthMm: number;
  heightMm: number;
  minFeatureWidthMm: number;
  minGapMm: number;
  autoThicken: boolean;
  extraOutlineMm: number;
  extrudeMm: number;
  use: Use;
  create: Create;
  withCutter: boolean;
  withHandle: boolean;
}

function initialSettings(): Settings {
  const d = contourDefaults;
  return {
    background: 'auto',
    autoThreshold: d.threshold === null,
    threshold: d.threshold ?? 128,
    invert: false,
    smoothing: d.smoothing,
    noiseAreaMm2: d.noiseAreaMm2,
    keepAspect: true,
    longestMm: d.targetLongestMm,
    widthMm: d.targetLongestMm,
    heightMm: d.targetLongestMm,
    minFeatureWidthMm: d.minFeatureWidthMm,
    minGapMm: d.minGapMm,
    autoThicken: true,
    extraOutlineMm: 0,
    extrudeMm: stampDefaults.debossing.detailHeightMm,
    use: 'detail',
    create: 'deboss',
    withCutter: true,
    withHandle: true,
  };
}

function toOptions(s: Settings): ContourOptions {
  const d = contourDefaults;
  return {
    background: s.background,
    backgroundTolerance: d.backgroundTolerance,
    alphaThreshold: d.alphaThreshold,
    threshold: s.autoThreshold ? null : s.threshold,
    invert: s.invert,
    smoothing: s.smoothing,
    cornerAngleDeg: d.cornerAngleDeg,
    simplifyMm: d.simplifyMm,
    noiseAreaMm2: s.noiseAreaMm2,
    size: s.keepAspect ? { mode: 'fit', longestMm: s.longestMm } : { mode: 'box', widthMm: s.widthMm, heightMm: s.heightMm },
  };
}

function pathOf(rs: readonly Region[], tx: (x: number) => number, ty: (y: number) => number): Path2D {
  const p = new Path2D();
  for (const g of rs)
    for (const ring of [g.outer, ...g.holes]) {
      ring.forEach(([x, y], i) => (i ? p.lineTo(tx(x), ty(y)) : p.moveTo(tx(x), ty(y))));
      p.closePath();
    }
  return p;
}

function OutlineCanvas({ result, use }: { result: ProcessResult; use: Use }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const shown = use === 'detail' ? result.detail : result.artwork.silhouette;
    const w = result.artwork.widthMm, h = result.artwork.heightMm;
    if (!shown.length || !(w > 0 && h > 0)) return;
    const pad = 10;
    const k = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h);
    const tx = (x: number) => W / 2 + x * k;
    const ty = (y: number) => H / 2 - y * k;
    ctx.fillStyle = '#1f2937';
    ctx.fill(pathOf(shown, tx, ty), 'evenodd');
    if (use === 'detail') {
      if (result.added.length) {
        ctx.fillStyle = 'rgba(39, 174, 96, 0.9)';
        ctx.fill(pathOf(result.added, tx, ty), 'evenodd');
      }
      if (result.narrowGaps.length) {
        ctx.fillStyle = 'rgba(242, 153, 74, 0.95)';
        ctx.fill(pathOf(result.narrowGaps, tx, ty), 'evenodd');
      }
      if (result.thin.length) {
        ctx.fillStyle = 'rgba(235, 87, 87, 0.95)';
        ctx.fill(pathOf(result.thin, tx, ty), 'evenodd');
        // Small problem areas get a ring so they can be found at preview scale.
        ctx.strokeStyle = 'rgba(235, 87, 87, 0.9)';
        ctx.lineWidth = 1.5;
        for (const g of result.thin) {
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          for (const [x, y] of g.outer) {
            minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
          }
          const r = Math.max(6, ((maxX - minX + maxY - minY) / 2) * k);
          ctx.beginPath();
          ctx.arc(tx((minX + maxX) / 2), ty((minY + maxY) / 2), r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }, [result, use]);
  return <canvas ref={ref} className="import-canvas" data-testid="import-after" aria-label="Traced outline" />;
}

export function ImportArtworkDialog() {
  const open = useApp((s) => s.importOpen);
  if (!open) return null;
  return <ImportArtworkBody />;
}

function ImportArtworkBody() {
  // The worker lives exactly as long as the dialog's effect (StrictMode mounts effects twice).
  const [client, setClient] = useState<ContourClient | null>(null);
  useEffect(() => {
    const c = new ContourClient();
    setClient(c);
    return () => c.dispose();
  }, []);
  const [file, setFile] = useState<File | null>(null);
  const [loaded, setLoaded] = useState<LoadedFile | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [s, setS] = useState<Settings>(initialSettings);
  const [result, setResult] = useState<ProcessResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<View>('both');
  const fileInput = useRef<HTMLInputElement>(null);
  const close = () => useApp.setState({ importOpen: false });
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((o) => ({ ...o, [k]: v }));

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const choose = async (f: File) => {
    setError(null);
    setResult(null);
    setLoaded(null);
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    if (!client) return;
    try {
      setLoaded(await client.load(f));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // Re-process (debounced) whenever the file or a setting changes; stale results are dropped.
  useEffect(() => {
    if (!loaded || !client) return;
    setBusy(true);
    const timer = setTimeout(() => {
      client
        .process(toOptions(s), {
          minFeatureWidthMm: s.minFeatureWidthMm,
          minGapMm: s.minGapMm,
          autoThicken: s.autoThicken,
          extraOutlineMm: s.extraOutlineMm,
          stepMm: contourDefaults.thickenStepMm,
        })
        .then((r) => {
          if (!r) return;
          setResult(r);
          setError(null);
          setBusy(false);
        })
        .catch((e: unknown) => {
          setResult(null);
          setError(e instanceof Error ? e.message : String(e));
          setBusy(false);
        });
    }, 200);
    return () => clearTimeout(timer);
  }, [client, loaded, s]);

  const regions = result ? (s.use === 'detail' ? result.detail : result.artwork.silhouette) : [];
  // Width analysis and thickening concern the artwork's lines; the silhouette is not thickened.
  const WIDTH_CODES = /^(thin|narrow-gap|nozzle|thicken-)/;
  const issues = result ? (s.use === 'detail' ? result.issues : result.issues.filter((i) => !WIDTH_CODES.test(i.code) && !i.message.startsWith('Detail:'))) : [];
  const blocking = issues.some((i) => i.severity === 'error');
  // The size of what will be added (thickening at the outer edge can make it larger than drawn).
  const finalSize = (() => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const g of regions)
      for (const [x, y] of g.outer) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    return minX <= maxX ? [maxX - minX, maxY - minY] : [0, 0];
  })();

  const add = async () => {
    if (!result || !file || !regions.length) return;
    try {
      const name = file.name.replace(/\.[^.]+$/, '') || 'Artwork';
      const source = { kind: loaded!.kind, fileName: file.name.slice(0, 260) };
      if (s.create !== 'outline') {
        const ids = commands.addCookieSet(docStore, { name, mode: s.create, cutter: s.withCutter, handle: s.withHandle, artwork: { detail: regions, silhouette: result.artwork.silhouette, source } });
        close();
        A.setSelection([ids.stampId]);
        await kernel.whenIdle();
        A.fitAll();
        return;
      }
      const id = commands.addProfile(docStore, {
        name: s.use === 'silhouette' ? `${name} outline` : name,
        regions,
        height: s.extrudeMm,
        source,
      });
      close();
      A.setSelection([id]);
      await kernel.whenIdle();
      A.fitAll();
    } catch (e) {
      toast(`Add ${s.create === 'outline' ? 'outline' : 'cookie set'}: ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  };

  const isPng = loaded?.kind === 'png';
  return (
    <div className="modal-backdrop" onClick={close}>
      <div ref={dialogFocus} tabIndex={-1}
        className="modal modal-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') close();
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files[0];
          if (f) void choose(f);
        }}
      >
        <div className="modal-head">
          <h2 id="import-title">Import artwork</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>
        </div>

        <div className="import-file">
          <button type="button" className="btn" onClick={() => fileInput.current?.click()} data-testid="import-choose">Choose PNG or SVG…</button>
          <input
            ref={fileInput}
            type="file"
            accept=".png,.svg,image/png,image/svg+xml"
            hidden
            data-testid="import-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void choose(f);
              e.target.value = '';
            }}
          />
          <span className="hint">{file ? `${file.name}${loaded?.pixelWidth ? ` · ${loaded.pixelWidth} × ${loaded.pixelHeight} px` : ''}` : 'or drop a file here'}</span>
        </div>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

        {file && (
          <div className="import-body">
            <div className="import-preview">
              <div className="segmented" role="radiogroup" aria-label="Preview">
                {(['before', 'both', 'after'] as View[]).map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
                    {v === 'before' ? 'Before' : v === 'after' ? 'After' : 'Side by side'}
                  </button>
                ))}
              </div>
              <div className={`import-panes view-${view}`}>
                {view !== 'after' && previewUrl && (
                  <div className="import-pane checker">
                    <img src={previewUrl} alt="Original artwork" />
                  </div>
                )}
                {view !== 'before' && (
                  <div className="import-pane">
                    {result ? <OutlineCanvas result={result} use={s.use} /> : <p className="hint">{busy ? 'Processing…' : ''}</p>}
                  </div>
                )}
              </div>
              {result && (
                <>
                  <p className="readout" data-testid="import-summary">
                    {fmt(finalSize[0]!)} × {fmt(finalSize[1]!)} mm · {regions.length} region{regions.length === 1 ? '' : 's'}
                    {s.use === 'detail' && ` · narrowest ${result.minWidthMm != null ? `${fmt(result.minWidthMm)} mm` : '—'}`}
                    {busy ? ' · updating…' : ''}
                  </p>
                  {s.use === 'detail' && (
                    <p className="legend">
                      <span className="key key-ink" /> artwork <span className="key key-added" /> added by thickening
                      <span className="key key-thin" /> thinner than {fmt(s.minFeatureWidthMm)} mm <span className="key key-gap" /> gap under {fmt(s.minGapMm)} mm
                    </p>
                  )}
                  <ul className="import-issues" data-testid="import-issues">
                    {issues.map((i, k) => (
                      <li key={k} className={`issue issue-${i.severity}`}>{i.message}</li>
                    ))}
                  </ul>
                  {s.use === 'detail' && result.alternatives.length > 0 && (
                    <div className="import-alternatives">
                      <p className="hint">Options:</p>
                      {result.alternatives.map((a, k) => (
                        <div key={k} className="alt">
                          <span>{a.message}</span>
                          {a.code === 'enlarge' && a.longestMm != null && (
                            <button type="button" className="btn" onClick={() => setS((o) => ({ ...o, keepAspect: true, longestMm: Math.ceil(a.longestMm! * 10) / 10 }))}>
                              Use {fmt(Math.ceil(a.longestMm * 10) / 10)} mm
                            </button>
                          )}
                          {a.code === 'reduce-minimum' && a.minFeatureWidthMm != null && (
                            <button type="button" className="btn" onClick={() => set('minFeatureWidthMm', Math.floor(a.minFeatureWidthMm! * 100) / 100)}>
                              Use {fmt(Math.floor(a.minFeatureWidthMm * 100) / 100)} mm minimum
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="import-controls">
              <fieldset className="section">
                <legend>Create</legend>
                <label className="field">
                  <span className="field-label">Make</span>
                  <select value={s.create} onChange={(e) => set('create', e.target.value as Create)} data-testid="import-create">
                    <option value="deboss">Cookie set: debossing stamp</option>
                    <option value="emboss">Cookie set: embossing stamp</option>
                    <option value="outline">Flat outline (extrusion)</option>
                  </select>
                </label>
                {s.create === 'outline' ? (
                  <NumberField label="Extrude" value={s.extrudeMm} unit="mm" min={0.1} max={1000} step={0.5} testId="import-extrude" onCommit={(v) => set('extrudeMm', v)} />
                ) : (
                  <p className="hint">
                    {s.create === 'deboss'
                      ? `A stamp with the artwork raised ${stampDefaults.debossing.detailHeightMm} mm on a ${stampDefaults.debossing.backingThicknessMm} mm backing`
                      : `A ${stampDefaults.embossing.backingThicknessMm} mm stamp with the artwork engraved ${stampDefaults.embossing.engravingDepthMm} mm deep`}
                    {s.withCutter ? ', a cutter that fits around it' : ''}{s.withHandle ? ', and a handle' : ''}. Every size can be changed after adding.
                  </p>
                )}
                {s.create !== 'outline' && (
                  <>
                    <label className="check"><input type="checkbox" checked={s.withCutter} onChange={(e) => set('withCutter', e.target.checked)} data-testid="import-with-cutter" /> Include cutter</label>
                    <label className="check"><input type="checkbox" checked={s.withHandle} onChange={(e) => set('withHandle', e.target.checked)} data-testid="import-with-handle" /> Include handle</label>
                  </>
                )}
              </fieldset>
              <fieldset className="section">
                <legend>Size</legend>
                <label className="check">
                  <input type="checkbox" checked={s.keepAspect} onChange={(e) => set('keepAspect', e.target.checked)} data-testid="import-keep-aspect" /> Keep proportions
                </label>
                {s.keepAspect ? (
                  <NumberField label="Longest side" value={s.longestMm} unit="mm" min={1} max={2000} step={1} testId="import-longest" onCommit={(v) => set('longestMm', v)} />
                ) : (
                  <div className="xyz">
                    <NumberField label="Width" value={s.widthMm} unit="mm" min={1} max={2000} step={1} onCommit={(v) => set('widthMm', v)} />
                    <NumberField label="Height" value={s.heightMm} unit="mm" min={1} max={2000} step={1} onCommit={(v) => set('heightMm', v)} />
                  </div>
                )}
              </fieldset>
              {isPng && (
                <fieldset className="section">
                  <legend>Image</legend>
                  <label className="field">
                    <span className="field-label">Background</span>
                    <select value={s.background} onChange={(e) => set('background', e.target.value as Settings['background'])} data-testid="import-background">
                      <option value="auto">Automatic</option>
                      <option value="alpha">Transparent pixels</option>
                      <option value="colour">Border colour</option>
                      <option value="none">Keep everything</option>
                    </select>
                  </label>
                  <label className="check">
                    <input type="checkbox" checked={s.autoThreshold} onChange={(e) => set('autoThreshold', e.target.checked)} /> Automatic threshold
                    {result?.artwork.threshold != null && s.autoThreshold ? ` (${Math.round(result.artwork.threshold)})` : ''}
                  </label>
                  {!s.autoThreshold && (
                    <label className="field">
                      <span className="field-label">Threshold {s.threshold}</span>
                      <input type="range" min={1} max={254} value={s.threshold} onChange={(e) => set('threshold', Number(e.target.value))} />
                    </label>
                  )}
                  <label className="field">
                    <span className="field-label">Smoothing {Math.round(s.smoothing * 100)} %</span>
                    <input type="range" min={0} max={1} step={0.05} value={s.smoothing} onChange={(e) => set('smoothing', Number(e.target.value))} />
                  </label>
                </fieldset>
              )}
              <details className="more-options">
                <summary>More options</summary>
              <fieldset className="section">
                <legend>Artwork</legend>
                <label className="check">
                  <input type="checkbox" checked={s.invert} onChange={(e) => set('invert', e.target.checked)} data-testid="import-invert" /> Invert (light lines on dark)
                </label>
                <NumberField label="Ignore specks under" value={s.noiseAreaMm2} unit="mm²" min={0} max={100} step={0.05} onCommit={(v) => set('noiseAreaMm2', v)} />
                <label className="field">
                  <span className="field-label">Use</span>
                  <select value={s.use} onChange={(e) => set('use', e.target.value as Use)} data-testid="import-use">
                    <option value="detail">Artwork lines and shapes</option>
                    <option value="silhouette">Outer silhouette only</option>
                  </select>
                </label>
              </fieldset>
              <fieldset className="section">
                <legend>Printability</legend>
                <NumberField label="Minimum width" value={s.minFeatureWidthMm} unit="mm" min={0.1} max={20} step={0.1} testId="import-min-width" onCommit={(v) => set('minFeatureWidthMm', v)} />
                <NumberField label="Minimum gap" value={s.minGapMm} unit="mm" min={0} max={20} step={0.1} onCommit={(v) => set('minGapMm', v)} />
                <label className="check">
                  <input type="checkbox" checked={s.autoThicken} onChange={(e) => set('autoThicken', e.target.checked)} data-testid="import-thicken" /> Thicken thin parts automatically
                </label>
                <NumberField label="Extra outline" value={s.extraOutlineMm} unit="mm" min={0} max={10} step={0.1} onCommit={(v) => set('extraOutlineMm', v)} />
                <p className="hint">Thickening only adds material around thin parts and never merges separate shapes or fills counters. Parts that cannot reach the minimum are marked in red.</p>
              </fieldset>
              </details>
            </div>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!result || busy || blocking || regions.length === 0} onClick={() => void add()} data-testid="import-add">
            {s.create === 'outline' ? 'Add to scene' : 'Add cookie set'}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Import artwork (PNG, JPEG or SVG) as an outline: background removal, tracing, smoothing, width
 * analysis and intelligent thickening run in a worker; this dialog shows the before/after, marks
 * problem areas, and adds the result to the scene as an exact extruded outline.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Cookie, Eraser, ImageUp, PaintBucket, Undo2, X } from 'lucide-react';
import { stampDefaults } from '@charm-studio/defaults';
import type { FinishedSize } from '@charm-studio/kernel/browser';
import { commands, stampSettingsForMount } from '@charm-studio/document';
import type { AreaEdit, Region, Vec2 } from '@charm-studio/contours';
import type { ContourClient, LoadedFile, ProcessResult } from '../contours/client';
import { takeWorker, warmWorkers } from '../contours/warm';
import { docStore, kernel, toast, useApp, type ImportPreset } from '../state/app';
import * as A from '../state/actions';
import { forgetKept, keptValue, useKept } from '../state/kept';
import { startLines } from '../state/pictureLines';
import { buildAhead, type SetOptions } from '../state/buildAhead';
import { warmUp } from '../state/warmUp';
import { MainButton } from './MainButton';
import { useStays } from './MyDesigns';
import { NumberField } from './NumberField';
import { dialogFocus } from './dialogFocus';
import { EarlyOutline } from './EarlyOutline';
import { RedrawPhoto } from './RedrawPhoto';
import { START_TITLE, StudioTabs } from './StudioTabs';
import { useShownTheme } from './theme';
import { SetParts } from './SetParts';
import { StampTypePicker } from './StampTypePicker';
import { useSimple } from '../state/uiMode';
import { initialSettings, mountOf, processArtwork, STEP_WORDS, technicalChanged, type ArtworkSettings, type Create, type ImportStep, type Use } from './artworkImport';
import { usePictureCookie } from './cookiePreview';
import { largerMm, plainError, plainNotes } from './plainIssues';
import { CookieLegend, HiddenSettings, MoreOptions, PlainNotes, SizePicker, YouGet, boundsOfRegions } from './StartParts';
import { clickEdit, mmToPx, pxToMm, type EditTool } from './importEdits';
import { useLengths } from '../state/units';
import { Tap } from './Tap';

type PreviewView = 'before' | 'after' | 'both';
function pathOf(rs: readonly Region[], tx: (x: number) => number, ty: (y: number) => number): Path2D {
  const p = new Path2D();
  for (const g of rs)
    for (const ring of [g.outer, ...g.holes]) {
      ring.forEach(([x, y], i) => (i ? p.lineTo(tx(x), ty(y)) : p.moveTo(tx(x), ty(y))));
      p.closePath();
    }
  return p;
}

interface CanvasProps {
  result: ProcessResult;
  use: Use;
  /** The original picture, drawn faintly behind the outline while an edit tool is on (PNG only). */
  image: HTMLImageElement | null;
  edits: readonly AreaEdit[];
  tool: EditTool | null;
  onEdit: (e: AreaEdit) => void;
  onHint: (hint: string | null) => void;
  /**
   * Simple mode: draw the artwork as it looks pressed in a cookie. `outline` is the cookie's edge;
   * until it is known, the artwork's shape grown by `growMm` stands in for it. `working`: the cutter around it is not known yet.
   */
  cookie?: { outline: Region[] | null; growMm: number; cutter: { edge: Region[]; lip: Region[] } | null; working?: boolean } | null;
}

interface View {
  W: number;
  H: number;
  k: number;
  vx: number;
  vy: number;
}

/** The traced picture, where areas are taken out or filled in with a mouse or a finger. The phone page (W-27) uses it too. */
export function OutlineCanvas({ result, use, image, edits, tool, onEdit, onHint, cookie = null }: CanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useRef<View | null>(null);
  const [lasso, setLasso] = useState<Vec2[] | null>(null); // canvas pixels
  const art = result.artwork;
  const raster = art.pixelOrigin != null;
  const showImage = !!(tool && raster && image);
  const theme = useShownTheme();
  // Redrawn when its box changes size (a note or a hint appears, the window is resized).
  const [box, setBox] = useState('');
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ro = new ResizeObserver(() => setBox(`${c.clientWidth}x${c.clientHeight}`));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    // Colours come from the theme's tokens, the same ones the legend under the preview uses.
    const css = getComputedStyle(c);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    view.current = null;
    const shown = use === 'detail' ? result.detail : art.silhouette;
    // While editing, the whole picture is in view (something the detection missed can be outside the outline).
    let minX = -art.widthMm / 2, maxX = art.widthMm / 2, minY = -art.heightMm / 2, maxY = art.heightMm / 2;
    const cookieShape = cookie ? (cookie.outline ?? art.silhouette) : [];
    const grow = cookie && !cookie.outline ? cookie.growMm : 0;
    if (cookie) {
      const b = boundsOfRegions(cookie.cutter?.lip ?? cookieShape), out = grow;
      if (b) {
        minX = Math.min(minX, b.x0 - out); maxX = Math.max(maxX, b.x1 + out); minY = Math.min(minY, b.y0 - out); maxY = Math.max(maxY, b.y1 + out);
      }
    }
    if (showImage) {
      const p0 = pxToMm(art, [0, 0]), p1 = pxToMm(art, [image!.naturalWidth, image!.naturalHeight]);
      minX = Math.min(minX, p0[0]); maxX = Math.max(maxX, p1[0]); minY = Math.min(minY, p1[1]); maxY = Math.max(maxY, p0[1]);
    }
    const bw = maxX - minX, bh = maxY - minY;
    if (!(bw > 0 && bh > 0) || (!shown.length && !showImage)) return;
    const pad = 10;
    const k = Math.min((W - 2 * pad) / bw, (H - 2 * pad) / bh);
    const vx = (minX + maxX) / 2, vy = (minY + maxY) / 2;
    view.current = { W, H, k, vx, vy };
    const tx = (x: number) => W / 2 + (x - vx) * k;
    const ty = (y: number) => H / 2 - (y - vy) * k;
    if (cookie && cookieShape.length) {
      const path = pathOf(cookieShape, tx, ty);
      ctx.lineJoin = 'round';
      if (cookie.cutter) {
        ctx.fillStyle = token('--cookie-wall');
        ctx.globalAlpha = 0.2;
        ctx.fill(pathOf(cookie.cutter.lip, tx, ty), 'evenodd');
        ctx.globalAlpha = 1;
        ctx.fill(pathOf(cookie.cutter.edge, tx, ty), 'evenodd');
      }
      if (grow) {
        ctx.strokeStyle = token('--cookie-dough');
        ctx.lineWidth = 2 * grow * k;
        ctx.stroke(path);
      }
      ctx.fillStyle = token('--cookie-dough');
      ctx.fill(path, 'evenodd');
    }
    if (showImage) {
      const p0 = pxToMm(art, [0, 0]);
      ctx.globalAlpha = 0.35;
      ctx.drawImage(image!, tx(p0[0]), ty(p0[1]), image!.naturalWidth * art.scale[0] * k, image!.naturalHeight * art.scale[1] * k);
      ctx.globalAlpha = 1;
    }
    ctx.globalAlpha = showImage ? 0.8 : 1;
    ctx.fillStyle = cookie ? css.color : token('--ink');
    ctx.fill(pathOf(shown, tx, ty), 'evenodd');
    ctx.globalAlpha = 1;
    if (use === 'detail') {
      if (result.added.length && !cookie) {
        ctx.fillStyle = token('--ink-added');
        ctx.fill(pathOf(result.added, tx, ty), 'evenodd');
      }
      if (result.narrowGaps.length && !cookie) {
        ctx.fillStyle = token('--ink-gap');
        ctx.fill(pathOf(result.narrowGaps, tx, ty), 'evenodd');
      }
      if (result.thin.length) {
        ctx.fillStyle = token('--ink-thin');
        ctx.fill(pathOf(result.thin, tx, ty), 'evenodd');
        // Small problem areas get a ring so they can be found at preview scale.
        ctx.strokeStyle = token('--ink-thin');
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
    // Area edits: dashed outlines, red where removed and green where added.
    if (raster && edits.length) {
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      for (const e of edits) {
        const rings = [e.points, ...(e.holes ?? [])].map((r) => r.map((p) => pxToMm(art, p)));
        const path = pathOf([{ outer: rings[0]!, holes: rings.slice(1) }], tx, ty);
        ctx.fillStyle = ctx.strokeStyle = token(e.mode === 'remove' ? '--error' : '--ok');
        ctx.globalAlpha = 0.14;
        ctx.fill(path, 'evenodd');
        ctx.globalAlpha = 1;
        ctx.stroke(path);
      }
      ctx.setLineDash([]);
    }
  }, [result, use, image, edits, showImage, art, raster, theme, box, cookie]);

  const at = (e: React.PointerEvent): Vec2 => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const toMm = ([x, y]: Vec2): Vec2 | null => {
    const v = view.current;
    return v ? [(x - v.W / 2) / v.k + v.vx, (v.H / 2 - y) / v.k + v.vy] : null;
  };
  const finish = (pts: Vec2[]) => {
    if (!tool || !raster) return;
    const first = pts[0]!;
    const spread = Math.max(...pts.map((p) => Math.hypot(p[0] - first[0], p[1] - first[1])));
    if (spread < 4) {
      const p = toMm(first);
      if (!p) return;
      const r = clickEdit(art, use === 'detail' ? [art.detail, result.detail] : [art.silhouette], p, tool);
      if ('edit' in r) {
        onHint(null);
        onEdit(r.edit);
      } else onHint(r.hint);
      return;
    }
    const mm = pts.map(toMm);
    if (pts.length < 3 || mm.some((p) => !p)) return;
    onHint(null);
    onEdit({ mode: tool, points: (mm as Vec2[]).map((p) => mmToPx(art, p)) });
  };
  const editing = !!(tool && raster);
  return (
    <div className="import-stage">
      <canvas
        ref={ref}
        className={`import-canvas${editing ? ' editing' : ''}${cookie ? ' as-cookie' : ''}`}
        data-testid="import-after"
        aria-label={editing ? (tool === 'remove' ? 'Traced outline: drag around an area or click a piece to remove it' : 'Traced outline: drag around an area or click a hole to add it') : 'Traced outline'}
        onPointerDown={(e) => {
          if (!editing || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setLasso([at(e)]);
        }}
        onPointerMove={(e) => {
          if (!lasso) return;
          const p = at(e), q = lasso[lasso.length - 1]!;
          if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 2) setLasso([...lasso, p]);
        }}
        onPointerUp={(e) => {
          if (!lasso) return;
          finish([...lasso, at(e)]);
          setLasso(null);
        }}
        onPointerCancel={() => setLasso(null)}
      />
      {cookie?.working && <p className="cutter-wait" role="status" data-testid="cutter-wait">Working it out…</p>}
      {lasso && lasso.length > 1 && (
        <svg className="import-lasso" aria-hidden="true">
          <polygon points={lasso.map((p) => p.join(',')).join(' ')} className={tool === 'remove' ? 'remove' : 'add'} />
        </svg>
      )}
    </div>
  );
}

export function ImportArtworkDialog() {
  const open = useApp((s) => s.importOpen);
  if (!open) return null;
  return <ImportArtworkBody />;
}

/** The set that the button adds. */
const setOf = (s: ArtworkSettings, r: ProcessResult, name: string, source: SetOptions['artwork']['source']): SetOptions => ({
  name, mode: s.create === 'emboss' ? 'emboss' : 'deboss', cutter: s.withCutter, hole: s.withHole, handle: s.withHandle, lock: s.withLock, handleSizeMm: s.handleSizeMm,
  artwork: { detail: s.use === 'detail' ? r.detail : r.artwork.silhouette, silhouette: r.artwork.silhouette, source },
});

function ImportArtworkBody() {
  const stays = useStays();
  const L = useLengths();
  // Not beside a picture that is there already: the two would share the computer.
  useEffect(() => {
    if (useApp.getState().importPreset) return;
    warmUp();
    return warmWorkers();
  }, []);
  // Replacing: the picture becomes the artwork of an existing stamp, which keeps its settings,
  // position, cutter and handle. Otherwise the page adds a new set or outline. The page was opened
  // to replace whenever a target id is set: if that stamp is gone the page must not fall back to
  // adding a new set.
  const simple = useSimple();
  const replacing = useApp((st) => st.importTarget !== null);
  const target = useApp((st) => {
    const n = st.importTarget ? st.project.nodes[st.importTarget] : undefined;
    return n?.kind === 'stamp' ? n : null;
  });
  // The stamp's own cutter, when it has exactly one: sizes are measured with its settings.
  const targetCutter = useApp((st) => {
    if (!st.importTarget) return null;
    const cs = Object.values(st.project.nodes).filter((n) => n.kind === 'cutter' && n.stampId === st.importTarget);
    return cs.length === 1 && cs[0]!.kind === 'cutter' ? cs[0]! : null;
  });
  // A picture somebody chose for a new set stays while another page is open; one for a stamp, or handed over by code, does not.
  const [page] = useState(() => {
    const st = useApp.getState();
    if (st.importTarget || st.importPreset) return null;
    // Without a picture there is nothing to go on with.
    if (!keptValue('picture.file')) forgetKept('picture');
    return 'picture';
  });
  const [file, setFile] = useKept<File | null>(page && `${page}.file`, () => null);
  const [source, setSource] = useState<{ client: ContourClient; loaded: LoadedFile } | null>(null);
  const loaded = source?.loaded;
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [s, setS] = useKept<ArtworkSettings>(page && `${page}.settings`, () => (target ? { ...initialSettings(), create: target.settings.mode } : initialSettings()));
  const targetSettings = target?.settings;
  const cutterSettings = targetCutter?.settings;
  // A replacement starts at the size the stamp has now (measured as it is built: its per-piece
  // heights and its own cutter), so the cookie keeps its size unless the user changes it here.
  // Until that is known the page does not process or apply; a size the user typed meanwhile wins.
  const targetId = target?.id;
  const [seed, setSeed] = useState<'none' | 'pending' | 'done' | 'failed'>(target ? 'pending' : 'none');
  useEffect(() => {
    const n = targetId ? docStore.project.nodes[targetId] : undefined;
    if (n?.kind !== 'stamp') return;
    let live = true;
    const start = initialSettings();
    const cutter = Object.values(docStore.project.nodes).filter((c) => c.kind === 'cutter' && c.stampId === n.id);
    const { detail, silhouette, detailHeights } = n.artwork;
    void kernel.measureSet({ detail, silhouette, ...(detailHeights ? { detailHeights } : {}) }, n.settings, cutter.length === 1 && cutter[0]!.kind === 'cutter' ? cutter[0]!.settings : undefined).then((size) => {
      if (!live) return;
      if (!size) return setSeed('failed');
      setS((o) => (o.keepAspect === start.keepAspect && o.basis === start.basis && o.longestMm === start.longestMm
        ? { ...o, keepAspect: true, basis: 'stamp', longestMm: Math.round(size.stamp * 100) / 100 } : o));
      setSeed('done');
    }).catch(() => { if (live) setSeed('failed'); });
    return () => { live = false; };
  }, [targetId, setS]);
  // Without one cutter of its own there is no cutter opening to size by.
  const basis = replacing && !cutterSettings ? 'stamp' : s.basis;
  const [size, setSize] = useState<FinishedSize | null>(null);
  const [result, setResult] = useState<ProcessResult | null>(null);
  /** The outer edge, shown until the lines are there. */
  const [outline, setOutline] = useState<Region[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<ImportStep>('read');
  const [view, setView] = useState<PreviewView>('both');
  // Area edits after detection (PNG): in source pixels, so they survive size and threshold changes.
  const [edits, setEdits] = useKept<AreaEdit[]>(page && `${page}.edits`, () => []);
  const [tool, setTool] = useState<EditTool | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const close = () => useApp.setState({ importOpen: false, importTarget: null, importPreset: null });
  /** Made, or not wanted. */
  const done = () => {
    if (page) forgetKept(page);
    close();
  };
  const set = <K extends keyof ArtworkSettings>(k: K, v: ArtworkSettings[K]) => setS((o) => ({ ...o, [k]: v }));
  const borderSwitch = result?.artwork.stickerBorder && (
    <label className="set-control border-switch">
      <input type="checkbox" role="switch" className="set-switch" checked={s.withoutBorder} onChange={(e) => set('withoutBorder', e.target.checked)} data-testid="import-border" />
      <span>Sticker border left out</span>
    </label>
  );

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = (f: File) => {
    // Keep the loaded source when the same File would leave the loading effect unchanged.
    if (f === file) return;
    setError(null);
    setResult(null);
    setOutline(null);
    setSource(null);
    setBusy(false);
    setStep('read');
    setFile(f);
    setEdits([]);
    setTool(null);
    setHint(null);
    setImage(null);
    setPreviewUrl(null);
  };

  // A file handed over by code (openImport): chosen as if picked, with its size, once per page.
  const preset = useApp((st) => (st.importTarget ? null : st.importPreset));
  const [presetDone, setPresetDone] = useState<ImportPreset | null>(null);
  useEffect(() => {
    if (!preset || preset === presetDone) return;
    setPresetDone(preset);
    choose(preset.file);
    const mm = preset.longestMm;
    if (mm !== undefined && Number.isFinite(mm) && mm >= 1 && mm <= 2000) {
      setS((o) => ({ ...o, keepAspect: true, basis: preset.basis ?? 'stamp', longestMm: mm }));
    }
    // choose is recreated every render; the preset is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, presetDone]);

  // Each selection owns the worker's file state, including while the file is still loading.
  useEffect(() => {
    if (!file) return;
    let active = true;
    let client: ContourClient | undefined;
    const load = async () => {
      try {
        client = takeWorker();
        const loaded = await client.load(file);
        if (active) setSource({ client, loaded });
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      }
    };
    void load();
    return () => {
      active = false;
      client?.dispose();
    };
  }, [file]);

  // Re-process whenever the file or a setting changes; stale results are dropped. A new picture begins at once,
  // a setting waits a moment: a number that is typed changes with every key.
  const begun = useRef<typeof source>(null);
  useEffect(() => {
    if (!source || seed === 'pending') return;
    let active = true;
    setBusy(true);
    setStep('trace');
    let latest: ProcessResult | null = null;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      begun.current = source;
      void processArtwork({
        client: source.client,
        ...(source.loaded.kind === 'png' ? { signal: controller.signal } : {}),
        settings: s,
        edits,
        stampSettings: targetSettings,
        cutterSettings,
        basis,
        live: () => active,
        onOutline: setOutline,
        onQuick: (r) => {
          setResult(r);
          setSize(null);
        },
        onStep: (x) => { if (active) setStep(x); },
        onTrial: (r) => { latest = r; },
      })
        .then((r) => {
          if (!active || !r) return;
          setSize(r.size);
          setResult(r.result);
          setError(null);
          setBusy(false);
        })
        .catch((e: unknown) => {
          if (!active) return;
          setSize(null);
          setResult(latest);
          setError(e instanceof Error ? e.message : String(e));
          setBusy(false);
        });
    }, begun.current === source ? 200 : 0);
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [source, s, edits, targetSettings, cutterSettings, basis, seed]);

  // The original picture, for drawing faintly behind the outline while editing areas.
  const isPng = loaded?.kind === 'png';
  useEffect(() => {
    if (!isPng || !previewUrl) return;
    let live = true;
    const img = new Image();
    img.onload = () => live && setImage(img);
    img.src = previewUrl;
    return () => {
      live = false;
    };
  }, [isPng, previewUrl]);
  const undoEdit = () => {
    setEdits((e) => e.slice(0, -1));
    setHint(null);
  };

  const regions = result ? (s.use === 'detail' ? result.detail : result.artwork.silhouette) : [];
  // Width analysis and thickening concern the artwork's lines; the silhouette is not thickened.
  const WIDTH_CODES = /^(thin|narrow-gap|nozzle|thicken-)/;
  const issues = result ? (s.use === 'detail' ? result.issues : result.issues.filter((i) => !WIDTH_CODES.test(i.code) && !i.message.startsWith('Detail:'))) : [];
  const blocking = (s.create !== 'outline' && !size) || issues.some((i) => i.severity === 'error') || (replacing && (!target || target.locked || seed === 'pending'));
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
    if (!result || !file || !loaded || busy || blocking || !regions.length) return;
    try {
      const given = presetDone?.file === file ? presetDone.name?.trim().slice(0, 120) : undefined;
      const name = given || file.name.replace(/\.[^.]+$/, '') || 'Artwork';
      const source = { kind: loaded.kind, fileName: file.name.slice(0, 260) };
      if (replacing) {
        // Checked again at the moment of applying: the stamp must still be there and editable.
        const now = target ? docStore.project.nodes[target.id] : undefined;
        if (!target || now?.kind !== 'stamp') throw new Error('The stamp is no longer in the project. Close this page and start again.');
        commands.replaceStampArtwork(docStore, target.id, { detail: regions, silhouette: result.artwork.silhouette, source });
        close();
        A.setSelection([target.id]);
        void startLines(target.id);
        await A.fitWhenReady();
        return;
      }
      if (s.create !== 'outline') {
        A.roomForSet();
        const ids = commands.addCookieSet(docStore, setOf(s, result, name, source));
        done();
        A.setSelection([ids.stampId]);
        void startLines(ids.stampId);
        await A.fitWhenReady();
        return;
      }
      const id = commands.addProfile(docStore, {
        name: s.use === 'silhouette' ? `${name} outline` : name,
        regions,
        height: s.extrudeMm,
        source,
      });
      done();
      A.setSelection([id]);
      await A.fitWhenReady();
    } catch (e) {
      toast(`${replacing ? 'Replace artwork' : s.create === 'outline' ? 'Add outline' : 'Add cookie set'}: ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  };

  // Simple mode shows the cookie itself, cut and pressed, with what the checks found in plain words.
  const newStamp = useMemo(() => stampSettingsForMount(s.create === 'emboss' ? 'emboss' : 'deboss', mountOf(s.withHole, s.withLock), undefined, s.handleSizeMm), [s.create, s.withHole, s.withLock, s.handleSizeMm]);
  const stampSettings = targetSettings ?? newStamp;
  const finished = simple && s.create !== 'outline' && !busy ? result : null;
  const cookieArt = useMemo(() => (finished ? { detail: s.use === 'detail' ? finished.detail : finished.artwork.silhouette, silhouette: finished.artwork.silhouette } : null), [finished, s.use]);
  const hasCutter = replacing ? !!cutterSettings : s.withCutter;
  const picture = usePictureCookie(cookieArt, stampSettings, hasCutter, cutterSettings);
  const cookie = simple && s.create !== 'outline' ? picture : null;
  const stillThin = s.use === 'detail' && !!result?.thin.length;
  const notes = simple && result && !busy ? plainNotes(issues, { of: 'picture', thickened: s.use === 'detail' && result.added.length > 0, stillThin, canRemoveThin: result.alternatives.some((a) => a.code === 'remove-thin') }) : [];

  // The set is built while the preview is looked at. After a moment: a change of the settings makes the result an old one.
  const next = !replacing && s.create !== 'outline' && !busy && !blocking && !preset?.autoAdd ? result : null;
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(() => buildAhead(setOf(s, next, 'Next', null)), 100);
    return () => clearTimeout(timer);
  }, [next, s]);

  // Auto-add (openImport with autoAdd): once, when the preview for that file is ready and nothing
  // blocks it, exactly as a click on Add would. Errors keep the page open, as with a click.
  const [autoDone, setAutoDone] = useState<File | null>(null);
  const auto = !!presetDone?.autoAdd && presetDone.file === file && autoDone !== file;
  useEffect(() => {
    if (!auto || !result || busy || blocking || !regions.length) return;
    setAutoDone(file);
    void add();
    // add reads the same state this effect is keyed on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, result, busy, blocking, regions.length]);

  const preview = (
    <>
      <div className="segmented" role="radiogroup" aria-label="Preview">
        {(['before', 'both', 'after'] as PreviewView[]).map((v) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
            {simple ? (v === 'before' ? 'Your picture' : v === 'after' ? 'Your cookie' : 'Both') : v === 'before' ? 'Before' : v === 'after' ? 'After' : 'Side by side'}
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
            {result ? (
              <OutlineCanvas result={result} use={s.use} image={image} edits={edits} tool={isPng ? tool : null} onEdit={(e) => setEdits((o) => [...o, e])} onHint={setHint} cookie={cookie} />
            ) : outline?.length && !error ? (
              <EarlyOutline outline={outline} />
            ) : (
              <p className="hint">{busy || (!error && !result) ? `${STEP_WORDS[step]}…` : ''}</p>
            )}
          </div>
        )}
      </div>
    </>
  );
  const replaceNote = replacing && !target ? (
    <fieldset className="section" data-testid="import-replace-gone">
      <legend>Replace</legend>
      <p className="hint warn">The stamp this picture was for is no longer in the project. Close this page and start again.</p>
    </fieldset>
  ) : target ? (
    <fieldset className="section" data-testid="import-replacing">
      <legend>Replace</legend>
      {target.locked && <p className="hint warn">This stamp is locked. Unlock it to replace its picture.</p>}
      {seed === 'failed' && <p className="hint warn" data-testid="import-seed-failed">The stamp's current size could not be measured. Check the size below before replacing.</p>}
      <p className="hint">
        The picture becomes the artwork of <b>{target.name}</b>. The stamp keeps its place, its heights and every setting; its cutter follows the new outline. Pieces edited on the old artwork are replaced with it. One undo brings the old artwork back.
      </p>
    </fieldset>
  ) : null;
  const simpleBody = () => (
    <div className="import-body">
      <div className="import-preview">
        {preview}
        {s.create !== 'outline' && <CookieLegend cutter={hasCutter} />}
        <HiddenSettings show={technicalChanged(replacing ? { ...s, create: 'deboss' } : s)} />
        <div className="size-row">
          <SizePicker label="Cookie size" note={basis === 'bore' ? 'inside the cutter' : 'longest side'} value={s.longestMm} min={1} max={2000} disabled={!s.keepAspect || seed === 'pending'} onChange={(v) => set('longestMm', v)} testId="import-longest" />
        </div>
      </div>
      <div className="import-controls">
        <div className="your-picture">
          <div className="choice-text">
            <strong title={file!.name}>{file!.name}</strong>
            <span className="hint" role="status" data-testid="import-summary">
              {busy || !source ? `${STEP_WORDS[step]}… updating` : error ? 'This one needs a change' : size ? `Ready. Your cookie will be ${L.len(size.stamp, 1)} long.` : 'Ready'}
            </span>
          </div>
          <button type="button" className="btn" onClick={() => fileInput.current?.click()} data-testid="import-choose">Change…</button>
        </div>
        {replaceNote}
        {error && (
          <div className="alert alert-error" role="alert">
            {plainError(error)}
            {largerMm(error, s) && <button type="button" className="btn" onClick={() => set('longestMm', largerMm(error, s)!)} data-testid="import-larger">Try {L.len(largerMm(error, s)!)}</button>}
            {plainError(error) !== error && <details className="note-details"><summary>Details</summary>{error}</details>}
          </div>
        )}
        <PlainNotes testId="import-notes" notes={error ? notes.filter((n) => n.tone !== 'stop') : notes} details={busy ? [] : [...issues.map((i) => L.text(i.message)), ...(s.use === 'detail' ? (result?.alternatives ?? []).map((a) => L.text(a.message)) : [])]}
          action={() => <button type="button" className="btn" onClick={() => set('removeThin', true)} data-testid="import-alt-remove-thin">Leave them out</button>} />
        {s.removeThin && !busy && <p className="hint">Parts too thin to print are left out. <button type="button" className="link-btn" onClick={() => set('removeThin', false)} data-testid="import-keep-thin">Put them back</button></p>}
        {borderSwitch}
        {isPng && result && (
          <div className="touch-up" data-testid="import-edit">
            <h3 className="start-step">Touch it up</h3>
            <p className="hint" role="status" data-testid="import-edit-hint">
              <Tap>{hint ?? (tool === 'remove' ? 'On your cookie, click a piece to rub it out, or draw around an area.' : tool === 'add' ? 'On your cookie, click inside a hole to fill it, or draw around an area.' : 'Something extra, or something missing? Pick a tool, then click on your cookie.')}</Tap>
            </p>
            <div className="touch-tools" role="group" aria-label="Touch it up">
              {(['remove', 'add'] as EditTool[]).map((t) => (
                <button key={t} type="button" className="btn" aria-pressed={tool === t} data-testid={`import-tool-${t}`}
                  onClick={() => {
                    setTool(tool === t ? null : t);
                    if (view === 'before') setView('both');
                    setHint(null);
                  }}>
                  {t === 'remove' ? <><Eraser aria-hidden /> Rub out</> : <><PaintBucket aria-hidden /> Fill in</>}
                </button>
              ))}
              {edits.length > 0 && <button type="button" className="btn" onClick={undoEdit} data-testid="import-edit-undo" title="Undo the last change (Ctrl+Z)"><Undo2 aria-hidden /> Undo</button>}
              {edits.length > 1 && <button type="button" className="btn" onClick={() => { setEdits([]); setHint(null); }} data-testid="import-edit-clear">Start over</button>}
            </div>
          </div>
        )}
        {!replacing && s.create !== 'outline' && (
          <MoreOptions what="Background, line detail and the smallest printable line">
            <StampTypePicker value={s.create} onChange={(mode) => set('create', mode)} testId="import-create" />
            <SetParts prefix="import" value={{ cutter: s.withCutter, hole: s.withHole, handle: s.withHandle, lock: s.withLock, sizeMm: s.handleSizeMm }} onChange={(v) => { set('withCutter', v.cutter); set('withHole', v.hole); set('withHandle', v.handle); set('withLock', v.lock); set('handleSizeMm', v.sizeMm); }} />
          </MoreOptions>
        )}
      </div>
    </div>
  );

  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1}
        className={`modal modal-wide${simple ? ' simple' : ''}`}
        role="dialog"
        aria-modal="false"
        aria-labelledby="import-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
          if (e.key === 'Escape') {
            // The first Escape puts the edit tool down; the next closes the dialog.
            if (tool) setTool(null);
            else close();
          } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !typing && edits.length) {
            e.preventDefault();
            undoEdit();
          }
        }}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files[0];
          if (f) choose(f);
        }}
      >
        <div className="modal-head">
          <h2 id="import-title">{replacing ? <ImageUp size={18} /> : <Cookie size={18} />} {replacing && !target ? 'Replace artwork' : target ? `Replace artwork · ${target.name}` : simple ? START_TITLE : 'Cookie Cutter Studio'}</h2>
          {!replacing && <StudioTabs active="picture" />}
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={close}><X size={18} /></button>
        </div>

        <input
          ref={fileInput}
          type="file"
          accept=".png,.jpg,.jpeg,.svg,image/jpeg,image/png,image/svg+xml"
          hidden
          data-testid="import-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) choose(f);
            e.target.value = '';
          }}
        />
        {!file && (
          <div className="picture-start">
            <div className={`drop-area${dragging ? ' over' : ''}`} data-testid="import-drop">
              <ImageUp className="drop-icon" aria-hidden />
              <strong>{replacing ? 'Drop the new picture here' : 'Drop a picture here'}</strong>
              <span className="hint">A drawing, a logo or a colouring page. Dark lines on a plain background work best.</span>
              <button type="button" className="btn btn-primary btn-big" onClick={() => fileInput.current?.click()} data-testid="import-choose">Choose a picture…</button>
              <small>PNG, JPEG or SVG. {stays}</small>
            </div>
            {!replacing && (
              <details className="redraw-disclosure photo-card" data-testid="redraw-disclosure">
                <summary>
                  <Camera className="photo-icon" aria-hidden />
                  <span className="choice-text">
                    <strong>Only have a photo of a cookie?</strong>
                    <span className="hint">Turn it into a clean line drawing.</span>
                  </span>
                  <span className="btn">Use a photo…</span>
                </summary>
                <RedrawPhoto />
              </details>
            )}
          </div>
        )}
        {file && !simple && (
          <div className="import-file">
            <button type="button" className="btn" onClick={() => fileInput.current?.click()} data-testid="import-choose">Choose PNG, JPEG or SVG…</button>
            <span className="hint">{`${file.name}${loaded?.pixelWidth ? ` · ${loaded.pixelWidth} × ${loaded.pixelHeight} px` : ''}`}</span>
          </div>
        )}

        {error && !(simple && file) && <div className="alert alert-error" role="alert">{error}</div>}

        {file && simple && simpleBody()}
        {file && !simple && (
          <div className="import-body">
            <div className="import-preview">
              {preview}
              {isPng && result && view !== 'before' && (
                <div className="import-edit" data-testid="import-edit">
                  <div className="import-edit-bar" role="group" aria-label="Edit areas">
                    <span className="field-label">Edit areas</span>
                    {(['remove', 'add'] as EditTool[]).map((t) => (
                      <button key={t} type="button" className="btn" aria-pressed={tool === t} data-testid={`import-tool-${t}`}
                        onClick={() => {
                          setTool(tool === t ? null : t);
                          setHint(null);
                        }}>
                        {t === 'remove' ? 'Remove area' : 'Add area'}
                      </button>
                    ))}
                    <button type="button" className="btn" disabled={!edits.length} onClick={undoEdit} data-testid="import-edit-undo" title="Undo the last area edit (Ctrl+Z)">Undo</button>
                    <button type="button" className="btn" disabled={!edits.length} onClick={() => { setEdits([]); setHint(null); }} data-testid="import-edit-clear">Clear all</button>
                    {edits.length > 0 && (
                      <span className="hint" data-testid="import-edit-count">
                        {edits.filter((e) => e.mode === 'remove').length} removed · {edits.filter((e) => e.mode === 'add').length} added
                      </span>
                    )}
                  </div>
                  {tool && (
                    <p className="hint" role="status" data-testid="import-edit-hint">
                      <Tap>{hint ?? (tool === 'remove' ? 'Drag around an area to remove it, or click a piece. The original picture shows faintly behind the outline.' : 'Drag around an area to add it, or click inside a hole to fill it. The original picture shows faintly behind the outline.')}</Tap>
                    </p>
                  )}
                </div>
              )}
              {result && (
                <>
                  <p className="readout" data-testid="import-summary">
                    {!busy && size && s.create !== 'outline' && (
                      <>Stamp footprint {L.fixed(size.stamp, 2)} {L.unit} · {s.withCutter ? 'Cutter inside' : 'Matching cutter inside'} {L.fixed(size.bore, 2)} {L.unit} · </>
                    )}
                    Artwork {L.size([finalSize[0]!, finalSize[1]!])} · {regions.length} region{regions.length === 1 ? '' : 's'}
                    {s.use === 'detail' && ` · narrowest ${result.minWidthMm != null ? L.len(result.minWidthMm) : '—'}`}
                    {busy ? ` · updating: ${STEP_WORDS[step].toLowerCase()}…` : ''}
                  </p>
                  {s.use === 'detail' && (
                    <p className="legend">
                      <span className="key key-ink" /> artwork <span className="key key-added" /> added by thickening
                      <span className="key key-thin" /> thinner than {L.len(s.minFeatureWidthMm)} <span className="key key-gap" /> gap under {L.len(s.minGapMm)}
                    </p>
                  )}
                  {borderSwitch}
                  <ul className="import-issues" data-testid="import-issues">
                    {issues.map((i, k) => (
                      <li key={k} className={`issue issue-${i.severity}`}>{L.text(i.message)}</li>
                    ))}
                  </ul>
                  {s.use === 'detail' && result.alternatives.length > 0 && (
                    <div className="import-alternatives">
                      <p className="hint">Options:</p>
                      {result.alternatives.map((a, k) => (
                        <div key={k} className="alt">
                          <span>{L.text(a.message)}</span>
                          {s.create === 'outline' && a.code === 'enlarge' && a.longestMm != null && (
                            <button type="button" className="btn" onClick={() => setS((o) => ({ ...o, keepAspect: true, longestMm: Math.ceil(a.longestMm! * 10) / 10 }))}>
                              Use {L.len(Math.ceil(a.longestMm * 10) / 10)}
                            </button>
                          )}
                          {a.code === 'remove-thin' && (
                            <button type="button" className="btn" onClick={() => set('removeThin', true)} data-testid="import-alt-remove-thin">
                              Leave them out
                            </button>
                          )}
                          {a.code === 'reduce-minimum' && a.minFeatureWidthMm != null && (
                            <button type="button" className="btn" onClick={() => set('minFeatureWidthMm', Math.floor(a.minFeatureWidthMm! * 100) / 100)}>
                              Use {L.len(Math.floor(a.minFeatureWidthMm * 100) / 100)} minimum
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
              {replacing ? replaceNote : (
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
                      ? `A stamp with the artwork raised ${L.len(stampDefaults.debossing.detailHeightMm)} on a ${L.len(stampDefaults.debossing.backingThicknessMm)} backing`
                      : `A ${L.len(stampDefaults.embossing.backingThicknessMm)} stamp with the artwork engraved ${L.len(stampDefaults.embossing.engravingDepthMm)} deep`}
                    {s.withCutter ? ', a cutter that fits around it' : ''}{s.withHandle ? ', and a handle' : ''}. Every size can be changed after adding.
                  </p>
                )}
                {s.create !== 'outline' && (
                  <>
                    <SetParts prefix="import" value={{ cutter: s.withCutter, hole: s.withHole, handle: s.withHandle, lock: s.withLock, sizeMm: s.handleSizeMm }} onChange={(v) => { set('withCutter', v.cutter); set('withHole', v.hole); set('withHandle', v.handle); set('withLock', v.lock); set('handleSizeMm', v.sizeMm); }} />
                  </>
                )}
              </fieldset>
              )}
              <fieldset className="section">
                <legend>Size</legend>
                <label className="check">
                  <input type="checkbox" checked={s.keepAspect} onChange={(e) => set('keepAspect', e.target.checked)} data-testid="import-keep-aspect" /> Keep proportions
                </label>
                {s.keepAspect ? (
                  <>
                    {s.create !== 'outline' && !(replacing && !cutterSettings) && (
                      <label className="field">
                        <span className="field-label">Longest side</span>
                        <select data-testid="import-basis" value={s.basis} onChange={(e) => set('basis', e.target.value as ArtworkSettings['basis'])}>
                          <option value="stamp">Stamp footprint</option>
                          <option value="bore">Cutter inside (before baking)</option>
                        </select>
                      </label>
                    )}
                    <NumberField label={s.create === 'outline' ? 'Artwork longest side' : basis === 'stamp' ? 'Stamp footprint' : 'Cutter inside'} value={s.longestMm} unit="mm" min={1} max={2000} step={1} testId="import-longest" onCommit={(v) => set('longestMm', v)} />
                  </>
                ) : (
                  <div className="xyz">
                    <NumberField label="Artwork width" value={s.widthMm} unit="mm" min={1} max={2000} step={1} onCommit={(v) => set('widthMm', v)} />
                    <NumberField label="Artwork height" value={s.heightMm} unit="mm" min={1} max={2000} step={1} onCommit={(v) => set('heightMm', v)} />
                  </div>
                )}
              </fieldset>
              {isPng && (
                <fieldset className="section">
                  <legend>Image</legend>
                  <label className="field">
                    <span className="field-label">Background</span>
                    <select value={s.background} onChange={(e) => set('background', e.target.value as ArtworkSettings['background'])} data-testid="import-background">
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
              <details className="more-options disclosure">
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
                <label className="check">
                  <input type="checkbox" checked={s.removeThin} onChange={(e) => set('removeThin', e.target.checked)} data-testid="import-remove-thin" /> Leave out parts that cannot be printed
                </label>
                <NumberField label="Extra outline" value={s.extraOutlineMm} unit="mm" min={0} max={10} step={0.1} onCommit={(v) => set('extraOutlineMm', v)} />
                <p className="hint">Thickening only adds material around thin parts and never merges separate shapes or fills counters. Parts that cannot reach the minimum are marked in red.</p>
              </fieldset>
              </details>
            </div>
          </div>
        )}

        {(!simple || file) && <div className="modal-actions">
          {simple && file && !replacing && s.create !== 'outline' && <YouGet cutter={s.withCutter} hole={s.withHole} handle={s.withHandle} lock={s.withLock} />}
          <button type="button" className="btn" onClick={done}>Cancel</button>
          <MainButton ready={!!result && !busy && !blocking && regions.length > 0} waiting={busy} onPress={() => void add()} testId="import-add">
              {simple
                ? replacing ? 'Use this picture' : s.create === 'outline' ? 'Make the flat shape' : busy && !error ? 'Getting it ready…' : s.withCutter ? 'Make my cookie cutter' : 'Make my stamp'
                : replacing ? 'Replace artwork' : s.create === 'outline' ? 'Add to scene' : 'Add cookie set'}
          </MainButton>
        </div>}
      </div>
    </div>
  );
}

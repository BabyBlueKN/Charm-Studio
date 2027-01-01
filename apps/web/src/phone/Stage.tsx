/**
 * The cookie, large at the top of the phone page: in 3D, all of it or one part; as the picture it came
 * from; or flat, where words are moved with a finger.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Maximize } from 'lucide-react';
import { setPartsOf, type DesignEntity, type StampNode } from '@charm-studio/document';
import type { DetailFlags } from '@charm-studio/render';
import { useApp, viewportRef } from '../state/app';
import { movePieces } from '../state/artwork';
import { piecesBounds, piecesRegions } from '../state/designOps';
import { previewStamp, regionsFor, useCookieOutline, usePictureCookie } from '../ui/cookiePreview';
import { OutlineCanvas } from '../ui/ImportArtwork';
import type { EditTool } from '../ui/importEdits';
import { boundsOfRegions, CookiePicture, regionsPath } from '../ui/StartParts';
import { useShownTheme } from '../ui/theme';
import { ViewportPanel, type ViewOnly } from '../ui/ViewportPanel';
import type { Made } from './cookie';
import type { Work } from './work';

type Shown = 'all' | 'cookie' | 'stamp' | 'cutter' | 'handle';
const NAMES: Record<Shown, string> = { all: 'All', cookie: 'Cookie', stamp: 'Stamp', cutter: 'Cutter', handle: 'Handle' };
const CLEAN: DetailFlags = { edges: false, handles: false, grid: false, plateLabels: false, measurements: false, axes: false, dimensions: false };
/** Seen from high up, a stamp shows its picture and a cutter its shape, and they fill the space. */
const ABOVE: [number, number, number] = [0.12, -0.62, 1];

/** Everything in the 3D view as large as it fits, once the view has its size. */
export const showAll = () => { requestAnimationFrame(() => viewportRef.current?.fitShown()); };

export function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return <div className="phone-chips" role="group" aria-label={label}>
    {options.map(([id, name]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{name}</button>)}
  </div>;
}

/** In 3D. Made once and then only hidden: each new view takes a phone's memory and time. */
export function View3D({ hidden, n, busy, chips }: { hidden: boolean; n: StampNode | null; busy: boolean; /** In place of the parts one by one. */ chips?: ReactNode }) {
  const project = useApp((s) => s.project), current = useApp((s) => s.resultsProject === s.project);
  const [want, show] = useState<Shown>('all'), view = useRef<HTMLDivElement>(null);
  // This view is made when there is something to see, long after the page got its theme.
  const theme = useShownTheme();
  useEffect(() => { viewportRef.current?.setTheme(theme); }, [theme]);
  const parts = useMemo(() => {
    if (!n) return null;
    const { cutterIds, handleIds } = setPartsOf(project, n.id), seen = (ids: readonly string[]) => ids.filter((id) => project.nodes[id]?.visible);
    return { stamp: seen([n.id]), cutter: seen(cutterIds), handle: seen(handleIds) };
  }, [project, n]);
  const can = (['cookie', 'stamp', 'cutter', 'handle'] as const).filter((k) => parts && (k === 'cookie' ? parts.cutter.length : parts[k].length));
  const shown: Shown = !chips && want !== 'all' && can.includes(want) && can.length > 1 ? want : 'all';
  const ids = shown === 'all' ? Object.keys(project.nodes).sort().join() : shown === 'cookie' ? '' : parts![shown].join();
  const only = useMemo<ViewOnly>(() => ({ parts: new Set(ids.split(',')), cookies: shown === 'all' || shown === 'cookie', detail: { ...CLEAN, edges: shown !== 'all' } }), [ids, shown]);

  useEffect(() => {
    const v = viewportRef.current, box = view.current;
    if (!v || !box) return;
    // Only to look at. A finger also counts as a click there; a mouse turns with its left button.
    v.onPick = v.onBoxSelect = () => undefined;
    v.controls.mouseButtons.LEFT = v.controls.mouseButtons.RIGHT;
    v.showPlate(false);
    v.lookFrom(ABOVE, false);
    // Shown again, or the phone was turned: everything is in view.
    let size = '';
    const watch = new ResizeObserver(() => {
      const now = `${box.clientWidth}x${box.clientHeight}`;
      if (box.clientWidth && now !== size) showAll();
      size = now;
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (hidden || !current) return;
    showAll();
    // The cookie beside the parts comes a moment later.
    let live = true;
    const cookies = Object.values(project.nodes).flatMap((c) => {
      const stamp = c.kind === 'cutter' && c.visible && c.stampId ? project.nodes[c.stampId] : undefined;
      return c.kind === 'cutter' && stamp?.kind === 'stamp' ? [regionsFor(previewStamp(project, stamp), c.settings)] : [];
    });
    if (cookies.length) void Promise.allSettled(cookies).then(() => setTimeout(() => { if (live) showAll(); }));
    return () => { live = false; };
  }, [hidden, current, project, only]);

  return <div className="phone-stage" hidden={hidden}>
    <div className="phone-view" ref={view}><ViewportPanel only={only} />
      <button type="button" aria-label="Show everything" title="Show everything" onClick={() => { viewportRef.current?.lookFrom(ABOVE, false); showAll(); }}><Maximize aria-hidden /></button>
      <span role="status">{busy ? 'Drawing it again…' : current ? '' : 'Making your parts…'}</span>
    </div>
    {chips ?? (can.length > 1 && <Chips label="What to look at" value={shown} onChange={show} options={(['all', ...can] as const).map((k) => [k, NAMES[k]] as const)} />)}
  </div>;
}

/** A new cookie, while its lines and its size are worked out. */
export function Drawing({ work, onOther }: { work: Work; onOther: () => void }) {
  const { fresh, quick, error, slow } = work, outline = useCookieOutline(quick, quick?.settings ?? null);
  if (!fresh) return null;
  return <div className="phone-stage">
    <div className="phone-picture" aria-busy={!error}>
      {error ? <div className="phone-wrong" role="alert"><p data-testid="phone-error">{error}</p><button type="button" onClick={onOther}>Choose another</button></div>
        : quick ? <CookiePicture art={quick.detail} outline={outline ?? []} label={`${fresh.name} cookie`} testId="phone-cookie" /> : fresh.preview && <img src={fresh.preview} alt="" />}
      <span role="status">{error ? '' : !slow ? (quick ? 'Getting the lines and the size ready…' : 'Drawing your cookie…')
        : fresh.own ? 'Still working. Shadows in a photo make this slow.' : 'Still working…'}</span>
    </div>
  </div>;
}

/** The picture before and after, and taking areas out of it or filling them in with a finger. */
export function PictureStage({ n, made, work, tool, onHint }: { n: StampNode; made: Made & { traced: NonNullable<Made['traced']> }; work: Work; tool: EditTool | null; onHint: (hint: string | null) => void }) {
  const [side, setSide] = useState<'before' | 'after'>('after'), [image, setImage] = useState<HTMLImageElement | null>(null);
  const { result, file, kind } = made.traced, cutter = useApp((s) => {
    const id = setPartsOf(s.project, n.id).cutterIds[0];
    const node = id && s.project.nodes[id];
    return node && node.kind === 'cutter' ? node.settings : undefined;
  });
  const { detail, silhouette } = n.artwork, art = useMemo(() => ({ detail, silhouette }), [detail, silhouette]);
  const cookie = usePictureCookie(art, n.settings, !!cutter, cutter), edits = work.reading?.edits ?? [];
  useEffect(() => {
    const url = URL.createObjectURL(file), img = new Image();
    let live = true;
    img.onload = () => { if (live) setImage(img); };
    img.src = url;
    return () => { live = false; URL.revokeObjectURL(url); };
  }, [file]);
  const before = side === 'before' && !tool;
  return <div className="phone-stage" data-testid="phone-before-after">
    <div className="phone-picture" aria-busy={work.busy}>
      {before ? image && <img className="phone-own" src={image.src} alt="Your picture" />
        : <OutlineCanvas result={result} use="detail" image={image} edits={edits} tool={kind === 'png' ? tool : null} cookie={cookie} onHint={onHint} onEdit={(e) => work.ask({ reading: { ...work.reading!, edits: [...edits, e] } })} />}
      <span role="status">{work.busy ? 'Drawing it again…' : ''}</span>
    </div>
    <Chips label="Before and after" value={before ? 'before' : 'after'} onChange={setSide} options={[['before', 'Your picture'], ['after', 'Your cookie']]} />
  </div>;
}

/** Words that were put on the cookie: the letters of each stay together. */
export interface Word { key: string; name: string; ids: string[]; box: NonNullable<ReturnType<typeof piecesBounds>> }
const wordOf = (piece = 'Words') => /^"(.*)"( \d+)?$/s.exec(piece)?.[1] ?? piece;
export function wordsOn(n: StampNode): Word[] {
  const d = n.artwork.design, by = new Map<string, DesignEntity[]>();
  for (const e of d?.entities ?? []) if (e.source?.origin === 'text' && !e.excluded) by.set(e.groupId ?? e.id, [...(by.get(e.groupId ?? e.id) ?? []), e]);
  return [...by].flatMap(([key, es]) => {
    const ids = es.map((e) => e.id), box = piecesBounds(d!, ids);
    return box ? [{ key, ids, box, name: wordOf(es[0]!.name) }] : [];
  });
}

/** The cookie from above. A finger on a word moves it; letting go is one undo step. */
export function WordsStage({ n, words, chosen, choose }: { n: StampNode; words: readonly Word[]; chosen: string | null; choose: (key: string) => void }) {
  const { detail, silhouette } = n.artwork, art = useMemo(() => ({ detail, silhouette }), [detail, silhouette]);
  const outline = useCookieOutline(art, n.settings), box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ finger: number; key: string; from: [number, number]; by: [number, number] } | null>(null);
  /** Where a finger is, in millimetres of the picture (y up). */
  const at = (e: React.PointerEvent): [number, number] | null => {
    const m = box.current?.querySelector<SVGSVGElement>('svg')?.getScreenCTM()?.inverse();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [p.x, -p.y];
  };
  const near = 4, held = drag && words.find((w) => w.key === drag.key);
  const letters = useMemo(() => (held ? regionsPath(piecesRegions(n.artwork.design!, held.ids)) : ''), [n, held]);
  const all = boundsOfRegions(outline ?? n.artwork.silhouette);
  return <div className="phone-stage">
    <div ref={box} className="phone-picture phone-words" data-testid="phone-words-stage"
      onPointerDown={(e) => {
        // The word stays with the finger that took it; another one does nothing.
        if (drag) return;
        const p = at(e), w = p && [...words].reverse().find(({ box: b }) => p[0] > b.min[0] - near && p[0] < b.max[0] + near && p[1] > b.min[1] - near && p[1] < b.max[1] + near);
        if (!w) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        choose(w.key);
        setDrag({ finger: e.pointerId, key: w.key, from: p, by: [0, 0] });
      }}
      onPointerMove={(e) => { const p = drag?.finger === e.pointerId && at(e); if (p) setDrag({ ...drag, by: [p[0] - drag.from[0], p[1] - drag.from[1]] }); }}
      onPointerUp={(e) => {
        if (drag?.finger !== e.pointerId) return;
        // Where the finger was lifted, not where it was last drawn: a quick one is ahead of the page.
        const w = words.find((x) => x.key === drag?.key), p = drag && at(e), by: [number, number] | null = drag && (p ? [p[0] - drag.from[0], p[1] - drag.from[1]] : drag.by);
        if (w && by && Math.hypot(...by) > 0.3) movePieces(n.id, w.ids, ...by);
        setDrag(null);
      }}
      onPointerCancel={(e) => { if (drag?.finger === e.pointerId) setDrag(null); }}>
      <CookiePicture art={n.artwork.detail} outline={outline ?? []} label={`${n.name} from above`} testId="phone-cookie">
        {words.map((w) => { const by = drag?.key === w.key ? drag.by : [0, 0]; return <rect key={w.key} className={`phone-word${w.key === chosen ? ' on' : ''}`} rx={1.5} x={w.box.min[0] - 1.5 + by[0]!} y={-w.box.max[1] - 1.5 - by[1]!} width={w.box.max[0] - w.box.min[0] + 3} height={w.box.max[1] - w.box.min[1] + 3} strokeWidth={all ? (all.x1 - all.x0) / 140 : 0.5} />; })}
        {drag && <path className="cp-art phone-held" d={letters} transform={`translate(${drag.by[0]} ${-drag.by[1]})`} />}
      </CookiePicture>
      <span role="status" />
    </div>
  </div>;
}

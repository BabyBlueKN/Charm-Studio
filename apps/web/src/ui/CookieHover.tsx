/**
 * The cookie of the stamp (or cutter) under the pointer, as a small picture beside it. Used instead of
 * the cookies on the plate when stamps and cutters are apart, and everywhere when Settings says so.
 * Display only, from the same outlines as the 3D cookie. It never takes a click.
 */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { defaultCutterSettings, setPartsOf, type StampNode } from '@charm-studio/document';
import type { CookiePreviewRegions } from '@charm-studio/kernel/browser';
import { useApp } from '../state/app';
import { useWorkspace } from '../state/workspace';
import { previewStamp, regionsFor } from './cookiePreview';
import { regionPath, viewBox } from './picturePaths';

/** Resting this long on a part shows its cookie, so it does not flash up on the way past. */
const REST_MS = 180;
const GAP = 18;
const standardCutter = defaultCutterSettings();

/** True when the cookie shows at the pointer, not on the plate. */
export const useCookieOnHover = (): boolean => {
  const apart = useApp((s) => !!s.project.printing.apart);
  const chosen = useWorkspace((s) => s.cookieOnHover);
  return apart || chosen;
};

export function CookieHover({ host }: { host: RefObject<HTMLDivElement | null> }) {
  const onHover = useCookieOnHover();
  const on = useApp((s) => s.cookiePreview && s.tool === 'select') && onHover;
  const hoverId = useApp((s) => s.hoverId);
  const project = useApp((s) => s.project);
  const at = useRef({ x: 0, y: 0 });
  const card = useRef<HTMLDivElement>(null);
  /** A button is down, or the pointer is over something in front of the 3D view. */
  const [away, setAway] = useState(false);
  const [found, setFound] = useState<{ stamp: StampNode; regions: CookiePreviewRegions } | null>(null);

  const n = hoverId ? project.nodes[hoverId] : undefined;
  const of = n?.kind === 'cutter' && n.stampId ? project.nodes[n.stampId] : n;
  const stamp = on && !away && of?.kind === 'stamp' ? previewStamp(project, of) : null;
  const cutter = stamp && project.nodes[setPartsOf(project, stamp.id).cutterIds[0] ?? ''];
  const settings = cutter?.kind === 'cutter' ? cutter.settings : standardCutter;

  const place = () => {
    const c = card.current, h = host.current;
    if (!c || !h) return;
    const { x, y } = at.current;
    const left = x + GAP + c.offsetWidth > h.clientWidth ? x - GAP - c.offsetWidth : x + GAP;
    c.style.left = `${Math.max(8, left)}px`;
    c.style.top = `${Math.max(8, Math.min(y - c.offsetHeight / 2, h.clientHeight - c.offsetHeight - 8))}px`;
  };
  useEffect(() => {
    const h = host.current;
    if (!h || !on) return;
    const move = (e: PointerEvent) => {
      const r = h.getBoundingClientRect();
      at.current = { x: e.clientX - r.left, y: e.clientY - r.top };
      setAway(e.buttons !== 0 || !(e.target instanceof HTMLCanvasElement));
      place();
    };
    const down = () => setAway(true), up = (e: PointerEvent) => setAway(!(e.target instanceof HTMLCanvasElement));
    h.addEventListener('pointermove', move, true);
    h.addEventListener('pointerdown', down, true);
    h.addEventListener('pointerleave', down);
    window.addEventListener('pointerup', up);
    return () => {
      h.removeEventListener('pointermove', move, true);
      h.removeEventListener('pointerdown', down, true);
      h.removeEventListener('pointerleave', down);
      window.removeEventListener('pointerup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, host]);

  useEffect(() => {
    if (!stamp) return setFound(null);
    let live = true;
    const timer = setTimeout(() => {
      // A stamp with a problem has no cookie; its own message says why.
      regionsFor(stamp, settings).then((regions) => { if (live) setFound(regions.outline.length ? { stamp, regions } : null); }, () => { if (live) setFound(null); });
    }, REST_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [stamp, settings]);
  const shown = stamp && found?.stamp === stamp ? found : null;
  useLayoutEffect(place);

  if (!shown) return null;
  const { outline, top } = shown.regions;
  const { box, size } = viewBox(outline.flatMap((g) => g.outer), 0.04);
  return (
    <div ref={card} className="cookie-hover" data-testid="cookie-hover" aria-hidden="true">
      <svg viewBox={box}>
        <path className="ch-low" d={regionPath(outline, 900)} strokeWidth={size * 0.012} fillRule="evenodd" />
        <path className="ch-top" d={regionPath(top, 900)} fillRule="evenodd" />
      </svg>
      <span>{shown.stamp.name.replace(/ stamp(?= \d+$|$)/i, '')}</span>
    </div>
  );
}

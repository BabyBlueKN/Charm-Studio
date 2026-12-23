/**
 * Small pictures of the parts and of single artwork pieces, drawn from the document itself: the
 * stamp as the cookie it makes, the cutter as its outline, the handle from the side. Display only.
 */
import { useMemo } from 'react';
import { fixedHandleSpec, isFixedHandle } from '@charm-studio/defaults';
import { handleSize } from '@charm-studio/document';
import type { CookieDesign, DesignEntity, HandleNode, SceneNode, StampNode } from '@charm-studio/document';
import { regionPath, ring, viewBox } from './picturePaths';

type Pt = readonly [number, number];

/** The drawing of the cookie a stamp makes, as path data. */
export function cookiePaths({ artwork: { silhouette, detail } }: StampNode, margin = 0.05): { outline: string; detail: string; box: string; size: number } {
  return { outline: regionPath(silhouette), detail: regionPath(detail), ...viewBox(silhouette.flatMap((g) => g.outer as unknown as Pt[]), margin) };
}

/** The cookie a stamp makes: its shape in dough colour with the picture on it. */
export function CookiePicture({ stamp, size = 72, cutter }: { stamp: StampNode; size?: number; cutter?: string }) {
  const { silhouette, detail } = stamp.artwork;
  const d = useMemo(() => ({
    outline: regionPath(silhouette),
    detail: regionPath(detail),
    ...viewBox(silhouette.flatMap((g) => g.outer as unknown as Pt[]), cutter ? 0.1 : 0.05),
  }), [silhouette, detail, cutter]);
  return (
    <svg className="part-picture" width={size} height={size} viewBox={d.box} aria-hidden>
      {cutter
        ? <path d={d.outline} fill="none" strokeWidth={d.size * 0.07} strokeLinejoin="round" style={{ stroke: cutter }} />
        : <><path className="pp-dough" d={d.outline} strokeWidth={d.size * 0.015} /><path className="pp-line" d={d.detail} fillRule="evenodd" /></>}
    </svg>
  );
}

/** The handle from the side, from its own sizes. */
function HandlePicture({ n, size }: { n: HandleNode; size: number }) {
  const s = n.settings;
  const t = isFixedHandle(s.standard) ? fixedHandleSpec(s.standard, handleSize(s)) : null;
  const base = t ? t.diameter : s.baseWidthMm, foot = t ? t.base : s.baseThicknessMm;
  const knob = !t && s.style === 'knob';
  const grip = knob ? s.gripDiameterMm : base * 0.86;
  const top = t ? t.height : knob ? s.stemHeightMm + s.gripHeightMm : s.fin.heightMm;
  const all = foot + top, span = Math.max(all, base, grip) * 1.12;
  return (
    <svg className="part-picture" width={size} height={size} viewBox={`${-span / 2} ${-(span - all) / 2 - all} ${span} ${span}`} aria-hidden style={{ fill: n.color }}>
      <rect x={-base / 2} y={-foot} width={base} height={foot} rx={Math.min(1, foot / 3)} />
      {knob && <rect x={-s.stemDiameterMm / 2} y={-foot - s.stemHeightMm} width={s.stemDiameterMm} height={s.stemHeightMm} />}
      <path fillRule="evenodd" d={(() => {
        const h = knob ? s.gripHeightMm : top, w = grip / 2, r = Math.min(3, h / 3, w / 2), y = -all;
        const hole = t ? t.hole / 2 : 0, hy = y + h * 0.42;
        return `M${-w} ${y + h}V${y + r}Q${-w} ${y} ${-w + r} ${y}H${w - r}Q${w} ${y} ${w} ${y + r}V${y + h}Z${hole ? `M${-hole} ${hy}a${hole} ${hole} 0 1 0 ${2 * hole} 0a${hole} ${hole} 0 1 0 ${-2 * hole} 0Z` : ''}`;
      })()} />
    </svg>
  );
}

/** The picture of a cookie-set part; null for a part that has none (its icon is used instead). */
export function partPicture(n: SceneNode, nodes: Record<string, SceneNode>, size = 72): React.ReactNode {
  if (n.kind === 'stamp') return <CookiePicture stamp={n} size={size} />;
  if (n.kind === 'handle') return <HandlePicture n={n} size={size} />;
  if (n.kind !== 'cutter' || !n.stampId) return null;
  const st = nodes[n.stampId];
  return st?.kind === 'stamp' ? <CookiePicture stamp={st} size={size} cutter={n.color} /> : null;
}

const points = (e: DesignEntity): Pt[] => (e.kind === 'stroke' ? e.path.points.map((q) => q.at) : e.outer.segments.map((s) => s.start));

/** One or more artwork pieces on their own. */
export function PiecePicture({ design, ids, size = 22 }: { design: CookieDesign; ids: readonly string[]; size?: number }) {
  const key = ids.join(',');
  const d = useMemo(() => {
    const list = design.entities.filter((e) => key.split(',').includes(e.id));
    return {
      ...viewBox(list.flatMap(points), 0.08),
      shapes: list.map((e) => ({ id: e.id, width: e.kind === 'stroke' ? e.widthMm : 0,
        d: e.kind === 'stroke' ? ring(points(e), e.path.closed) : [e.outer, ...e.holes].map((c) => ring(c.segments.map((s) => s.start))).join('') })),
    };
  }, [design, key]);
  return (
    <svg className="part-picture piece" width={size} height={size} viewBox={d.box} aria-hidden>
      {d.shapes.map((s) => (s.width
        ? <path key={s.id} className="pp-stroke" d={s.d} strokeWidth={Math.max(s.width, d.size * 0.06)} />
        : <path key={s.id} className="pp-piece" d={s.d} fillRule="evenodd" strokeWidth={d.size * 0.02} />))}
    </svg>
  );
}

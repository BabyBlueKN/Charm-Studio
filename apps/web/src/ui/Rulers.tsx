/**
 * Rulers along the bottom and the left edge of the 2D view (W-12). Zero is the middle of the
 * cookie, where the grid's axes cross, and the numbers count outwards to both sides. The chosen
 * pieces are marked as a band, the pointer as a line. They only show: every press goes through.
 */
import { memo, useMemo } from 'react';
import { useLengths } from '../state/units';
import { useWorkspace } from '../state/workspace';
import { rulerTicks, type RulerScale } from './rulerScale';

/** Width of the ruler at the left and height of the one at the bottom, px. */
export const RULER_LEFT_PX = 26;
export const RULER_BOTTOM_PX = 20;
/** A view smaller than this has no room for rulers. */
const MIN_W = 380, MIN_H = 260;
export const rulersFit = (size: readonly [number, number]): boolean => size[0] >= MIN_W && size[1] >= MIN_H;

interface Props {
  size: readonly [number, number];
  view: { cx: number; cy: number; s: number };
  scale: RulerScale;
  box: { min: readonly [number, number]; max: readonly [number, number] } | null;
}

export const Rulers = memo(function Rulers({ size: [w, h], view: v, scale, box }: Props) {
  const L = useLengths();
  const x = (mm: number) => w / 2 + (mm - v.cx) * v.s, y = (mm: number) => h / 2 - (mm - v.cy) * v.s;
  const across = useMemo(() => rulerTicks(v.cx - (w / 2 - RULER_LEFT_PX) / v.s, v.cx + w / 2 / v.s, scale), [v, w, scale]);
  const up = useMemo(() => rulerTicks(v.cy - (h / 2 - RULER_BOTTOM_PX) / v.s, v.cy + h / 2 / v.s, scale), [v, h, scale]);
  const name = (mm: number) => L.num(Math.abs(mm), 1);
  const top = h - RULER_BOTTOM_PX;
  return (
    <svg className="art-rulers" width={w} height={h} aria-hidden data-testid="artwork-rulers">
      <g data-testid="ruler-across">
        <rect className="ruler-strip" x={0} y={top} width={w} height={RULER_BOTTOM_PX} />
        {box && <Band from={Math.max(RULER_LEFT_PX, x(box.min[0]))} to={x(box.max[0])} at={top} />}
        <path className="ruler-ticks" d={across.map((t) => `M${x(t.mm).toFixed(1)} ${top}v${t.size === 'long' ? 6 : 3}`).join('')} />
        {across.filter((t) => t.label && x(t.mm) > RULER_LEFT_PX + 8 && x(t.mm) < w - 12).map((t) => <text key={t.mm} x={x(t.mm)} y={h - 4} textAnchor="middle">{name(t.mm)}</text>)}
      </g>
      <g data-testid="ruler-up">
        <rect className="ruler-strip" x={0} y={0} width={RULER_LEFT_PX} height={top} />
        {box && <Band up from={Math.max(0, y(box.max[1]))} to={Math.min(top, y(box.min[1]))} at={RULER_LEFT_PX} />}
        <path className="ruler-ticks" d={up.map((t) => `M${RULER_LEFT_PX} ${y(t.mm).toFixed(1)}h${t.size === 'long' ? -6 : -3}`).join('')} />
        {up.filter((t) => t.label && y(t.mm) > 8 && y(t.mm) < top - 8).map((t) => <text key={t.mm} x={RULER_LEFT_PX - 8} y={y(t.mm) + 3.5} textAnchor="end">{name(t.mm)}</text>)}
      </g>
      <rect className="ruler-strip" x={0} y={top} width={RULER_LEFT_PX} height={RULER_BOTTOM_PX} />
      <text className="ruler-unit" x={RULER_LEFT_PX / 2} y={h - 6} textAnchor="middle">{L.unit}</text>
      <path className="ruler-edge" d={`M${RULER_LEFT_PX} 0V${top}H${w}`} />
      <Pointer x={x} y={y} top={top} />
    </svg>
  );
});

function Band({ from, to, at, up = false }: { from: number; to: number; at: number; up?: boolean }) {
  const n = to - from;
  if (n <= 0) return null;
  return up
    ? <rect className="ruler-band" data-testid="ruler-band-up" x={0} y={from} width={at} height={n} />
    : <rect className="ruler-band" data-testid="ruler-band-across" x={from} y={at} width={n} height={RULER_BOTTOM_PX} />;
}

/** Apart, so a moving pointer draws two lines and not the ticks again. */
function Pointer({ x, y, top }: { x: (mm: number) => number; y: (mm: number) => number; top: number }) {
  const at = useWorkspace((s) => s.cursorMm);
  if (!at) return null;
  const px = x(at[0]), py = y(at[1]);
  return <path className="ruler-pointer" d={`${px > RULER_LEFT_PX ? `M${px} ${top}v${RULER_BOTTOM_PX}` : ''}${py < top ? `M0 ${py}h${RULER_LEFT_PX}` : ''}`} />;
}

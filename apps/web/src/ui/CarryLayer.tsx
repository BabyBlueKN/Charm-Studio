/**
 * The thing in hand (W-17): follows the pointer over the 3D and 2D views, places it on a click and
 * says in a few words what to do. While something is carried, presses in the views belong to it;
 * the wheel, middle drag and right drag still move the view, and everything else works as usual.
 */
import { useEffect } from 'react';
import { cancelCarry, canChooseSurface, carryAgain, carryTo, keepSurface, nextSurface, notePointer, placeCarried, useCarry, type Where } from '../state/carry';
import { usePage } from '../state/pages';
import { useAppTab } from '../state/uiMode';
import { useShownView } from '../state/shownView';
import { lengths } from '../state/units';
import { Tap } from './Tap';

/** The view under an event: only its drawing surface counts, not the panels on top of it. */
function viewUnder(t: EventTarget | null): Where | null {
  if (!(t instanceof Element)) return null;
  return t.closest('.viewport-canvas') ? '3d' : t.closest('.art-view') && !t.closest('button, input, .art-bar, .art-context, .art-banner') ? '2d' : null;
}

/** A right press that moves further than this turns the view instead of letting go. */
const STILL_PX = 4;

function useCarryEvents(active: boolean): void {
  useEffect(() => {
    if (active) return;
    const move = (e: PointerEvent) => notePointer(e, viewUnder(e.target));
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const own = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    let right: [number, number] | null = null;
    let left: number | null = null;
    const move = (e: PointerEvent) => {
      // Middle and right drags move the view.
      if (e.buttons & 6) return;
      // On its own buttons the preview stays as it is.
      if (e.target instanceof Element && e.target.closest('.carry-help')) return;
      const where = viewUnder(e.target);
      if (where) e.stopImmediatePropagation();
      carryTo(e, where);
    };
    const down = (e: PointerEvent) => {
      if (e.button === 2) right = [e.clientX, e.clientY];
      const where = viewUnder(e.target);
      if (e.button !== 0 || !where) return;
      own(e);
      left = e.pointerId;
      carryTo(e, where);
    };
    const up = (e: PointerEvent) => {
      if (e.button === 2) {
        const still = right && Math.hypot(e.clientX - right[0], e.clientY - right[1]) <= STILL_PX;
        right = null;
        // After the view has seen the release, so it ends its own drag.
        if (still) setTimeout(cancelCarry);
        else carryAgain();
        return;
      }
      if (e.button !== 0 || left !== e.pointerId) return;
      left = null;
      const where = viewUnder(e.target);
      if (!where) return;
      own(e);
      void placeCarried(e, where, e.shiftKey).then((placed) => {
        if (placed && where === '2d') document.querySelector<SVGSVGElement>('.art-canvas')?.focus();
      });
    };
    const inView = (e: Event) => { if (viewUnder(e.target)) own(e); };
    const wheel = () => setTimeout(() => carryAgain());
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        // Alt alone would move the focus to the browser's menu.
        e.preventDefault();
        carryAgain(e.type === 'keydown');
      } else if (e.key === 'Escape' && e.type === 'keydown') {
        own(e);
        cancelCarry();
      } else if (e.type === 'keydown' && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]'))) {
        const k = e.key.toLowerCase();
        if (k !== 'h' && k !== 'b') return;
        own(e);
        if (e.repeat) return;
        if (k === 'h') keepSurface();
        else nextSurface();
      }
    };
    const opts = { capture: true };
    window.addEventListener('pointermove', move, opts);
    window.addEventListener('pointerdown', down, opts);
    window.addEventListener('pointerup', up, opts);
    window.addEventListener('contextmenu', inView, opts);
    window.addEventListener('dblclick', inView, opts);
    window.addEventListener('wheel', wheel, { passive: true });
    window.addEventListener('keydown', key, opts);
    window.addEventListener('keyup', key, opts);
    return () => {
      window.removeEventListener('pointermove', move, opts);
      window.removeEventListener('pointerdown', down, opts);
      window.removeEventListener('pointerup', up, opts);
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key, opts);
      window.removeEventListener('keyup', key, opts);
      // The menu and double click that belong to the last press come just after it.
      setTimeout(() => {
        window.removeEventListener('contextmenu', inView, opts);
        window.removeEventListener('dblclick', inView, opts);
      }, 350);
    };
  }, [active]);
}

export function CarryLayer() {
  const item = useCarry((s) => s.item);
  const hint = useCarry((s) => s.hint);
  const ghost = useCarry((s) => s.ghost2d);
  const kept = useCarry((s) => !!s.kept);
  const view = useShownView();
  const page = usePage(), tab = useAppTab();
  useCarryEvents(!!item);
  // Let go when a page opens, the tab changes or the views close.
  useEffect(() => cancelCarry, [page, tab]);
  useEffect(() => {
    document.documentElement.classList.toggle('carrying', !!item);
    return () => document.documentElement.classList.remove('carrying');
  }, [item]);

  // Near the right edge the label goes on the pointer's left, so it is never cut off.
  const left = !!hint && window.innerWidth - hint.x < 280;
  return (
    <>
      {ghost && <Ghost2dView ghost={ghost} />}
      {hint && (
        <div className={`carry-label${hint.ok ? '' : ' bad'}`} data-testid="drop-hint" style={{ transform: `translate(${hint.x + (left ? -16 : 16)}px, ${hint.y + 18}px)${left ? ' translateX(-100%)' : ''}` }}>
          {hint.text}
          {hint.warn && <span className="carry-warn" data-testid="carry-warn">{hint.warn}</span>}
        </div>
      )}
      <div className="carry-help" role="status" data-testid="carry-help" hidden={!item}>
        {item && (
          <>
            <strong>{item.label}</strong>
            <span><Tap>{item.kind === 'object' ? 'Click where it should go' : 'Click to put it down'}</Tap></span>
            {item.kind !== 'object' && <span><kbd>Shift</kbd> + click for more</span>}
            <span><kbd>Alt</kbd> for no snapping</span>
            <span><kbd>Esc</kbd> to cancel</span>
            {view !== '2d' && canChooseSurface(item) && (
              <span className="carry-tools">
                <button type="button" className="btn" aria-pressed={kept} data-testid="carry-keep" title="The shape stays on this surface while the pointer moves on" onClick={() => keepSurface(true)}><kbd>H</kbd> {kept ? 'Let go of surface' : 'Keep this surface'}</button>
                <button type="button" className="btn" data-testid="carry-behind" title="Go to the surface behind this one: the back, the underside, or another object" onClick={() => nextSurface(true)}><kbd>B</kbd> Surface behind</button>
                <span>Right-drag turns the view</span>
              </span>
            )}
            {item.kind === 'art' && item.elsewhere && <button type="button" className="btn" data-testid="carry-new-set" onClick={() => { const { run } = item.elsewhere!; cancelCarry(); run(); }}>{item.elsewhere.text}</button>}
          </>
        )}
      </div>
    </>
  );
}

function Ghost2dView({ ghost: { outlines, at, guides, view: [cx, cy, s], rect } }: { ghost: NonNullable<ReturnType<typeof useCarry.getState>['ghost2d']> }) {
  const px = (x: number, y: number) => [rect.width / 2 + (x - cx) * s, rect.height / 2 - (y - cy) * s] as const;
  const [x, y] = px(...at);
  return (
    <svg className="carry-ghost" data-testid="carry-ghost" data-at={`${at[0]} ${at[1]}`} style={{ left: rect.left, top: rect.top }} width={rect.width} height={rect.height} aria-hidden>
      {outlines.length > 0
        ? <path className="carry-ghost-piece" transform={`translate(${x} ${y}) scale(${s} ${-s})`} d={outlines.map((l) => `M${l.map((q) => `${q[0]} ${q[1]}`).join('L')}Z`).join('')} />
        : <circle className="carry-ghost-piece" cx={x} cy={y} r={5} />}
      {guides.guideX !== null && <line className="carry-guide" x1={px(guides.guideX, 0)[0]} x2={px(guides.guideX, 0)[0]} y1={0} y2={rect.height} />}
      {guides.guideY !== null && <line className="carry-guide" y1={px(0, guides.guideY)[1]} y2={px(0, guides.guideY)[1]} x1={0} x2={rect.width} />}
      {guides.point && <circle className="carry-guide" cx={px(...guides.point)[0]} cy={px(...guides.point)[1]} r={5} />}
      {guides.gaps.map((g, i) => {
        const a = px(...(g.axis === 0 ? [g.from, g.at] as const : [g.at, g.from] as const)), b = px(...(g.axis === 0 ? [g.to, g.at] as const : [g.at, g.to] as const));
        return (
          <g key={i}>
            <line className="carry-guide" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
            <text className="carry-gap" x={(a[0] + b[0]) / 2 + 6} y={(a[1] + b[1]) / 2 - 6}>{lengths().num(g.to - g.from, 2)}</text>
          </g>
        );
      })}
    </svg>
  );
}

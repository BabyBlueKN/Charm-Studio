/** The button of the bars (top bar, tool rail, tool panel), and the one that unfolds more buttons. Menus are in `ContextMenu.tsx`. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function Btn(props: { title: string; onClick: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode; testId?: string; label?: string; /** Gray, but it says why when it is pressed. */ off?: boolean }) {
  return (
    <button
      type="button"
      className={`tb-btn ${props.active ? 'active' : ''}`}
      title={props.title}
      aria-label={props.label ? undefined : props.title}
      aria-pressed={props.active}
      disabled={props.disabled}
      aria-disabled={props.off || undefined}
      onClick={props.onClick}
      data-testid={props.testId}
    >
      {props.children}
      {props.label && <span className="tb-label">{props.label}</span>}
    </button>
  );
}

/** A button that shows tools below or beside it. A menu opened from one of the tools keeps it open. */
export function Unfold({ label, title, children, testId, side = 'below', className = 'tb-btn' }: { label: React.ReactNode; title: string; children: (close: () => void) => React.ReactNode; testId?: string; side?: 'below' | 'right' | 'above'; className?: string }) {
  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const inside = (to: EventTarget | null) => to instanceof Element && (!!host.current?.contains(to) || !!to.closest('.ctx-menu'));
  useEffect(() => {
    if (!pos) return;
    const away = (e: Event) => { if (!inside(e.target)) setPos(null); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [pos]);
  // Beside its button, but never past the foot of the window.
  useLayoutEffect(() => {
    if (side !== 'right' || !popup.current || typeof pos?.top !== 'number') return;
    const top = Math.max(8, Math.min(pos.top, window.innerHeight - popup.current.offsetHeight - 8));
    if (top !== pos.top) setPos({ ...pos, top });
  }, [pos, side]);
  const toggle = () => {
    if (pos) return setPos(null);
    const r = trigger.current!.getBoundingClientRect();
    // Fixed position from the trigger, so a scrolling rail or the window edge never clips the menu.
    // To the right of the whole tool rail, so a menu never covers the buttons beside its own.
    const edge = trigger.current!.closest('.tool-rail')?.getBoundingClientRect().right ?? r.right;
    if (side === 'above') setPos({ left: r.left, bottom: window.innerHeight - r.top + 6 });
    else if (side === 'right') setPos({ left: Math.max(r.right, edge) + 8, top: r.top });
    else if (r.left + 260 > window.innerWidth) setPos({ right: Math.max(8, window.innerWidth - r.right), top: r.bottom + 6 });
    else setPos({ left: r.left, top: r.bottom + 6 });
  };
  return (
    <div className="tb-menu" ref={host} onBlur={(e) => e.relatedTarget && !inside(e.relatedTarget) && setPos(null)} onKeyDown={(e) => { if (e.key === 'Escape' && pos) { e.stopPropagation(); setPos(null); trigger.current?.focus(); } }}>
      <button ref={trigger} type="button" className={`${className}${pos ? ' active' : ''}`} title={title} aria-label={typeof label === 'string' || hasText(label) ? undefined : title} aria-expanded={!!pos} onClick={toggle} data-testid={testId}>
        {label}
      </button>
      {pos && (
        <div className="tb-dropdown" role="group" aria-label={title} style={pos} ref={popup}>
          {children(() => setPos(null))}
        </div>
      )}
    </div>
  );
}

/** Whether a menu trigger shows words (then its visible text is its accessible name). */
function hasText(n: React.ReactNode): boolean {
  if (typeof n === 'string') return n.trim().length > 0;
  if (Array.isArray(n)) return n.some(hasText);
  if (n && typeof n === 'object' && 'props' in n) return hasText((n as { props: { children?: React.ReactNode } }).props.children);
  return false;
}

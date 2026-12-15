/** The button and the menu button of the bars (top bar, tool rail, ribbon). */
import { useRef, useState } from 'react';

export function Btn(props: { title: string; onClick: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode; testId?: string; label?: string }) {
  return (
    <button
      type="button"
      className={`tb-btn ${props.active ? 'active' : ''}`}
      title={props.title}
      aria-label={props.label ? undefined : props.title}
      aria-pressed={props.active}
      disabled={props.disabled}
      onClick={props.onClick}
      data-testid={props.testId}
    >
      {props.children}
      {props.label && <span className="tb-label">{props.label}</span>}
    </button>
  );
}

export function Menu({ label, title, children, testId, side = 'below', className = 'tb-btn', disabled }: { label: React.ReactNode; title: string; children: (close: () => void) => React.ReactNode; testId?: string; side?: 'below' | 'right'; className?: string; disabled?: boolean }) {
  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const toggle = () => {
    if (pos) return setPos(null);
    const r = trigger.current!.getBoundingClientRect();
    // Fixed position from the trigger, so a scrolling rail or the window edge never clips the menu.
    if (side === 'right') setPos({ left: r.right + 8, top: Math.max(8, Math.min(r.top, window.innerHeight - 360)) });
    else if (r.left + 260 > window.innerWidth) setPos({ right: Math.max(8, window.innerWidth - r.right), top: r.bottom + 6 });
    else setPos({ left: r.left, top: r.bottom + 6 });
  };
  return (
    <div className="tb-menu" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setPos(null)} onKeyDown={(e) => e.key === 'Escape' && setPos(null)}>
      <button ref={trigger} type="button" className={`${className}${pos ? ' active' : ''}`} title={title} aria-label={typeof label === 'string' || hasText(label) ? undefined : title} aria-haspopup="menu" aria-expanded={!!pos} disabled={disabled} onClick={toggle} data-testid={testId}>
        {label}
      </button>
      {pos && (
        <div className="tb-dropdown" role="menu" ref={menuItems} style={pos}>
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

/** Menu entries are plain buttons; give them menu item roles (radio items keep theirs). */
function menuItems(el: HTMLDivElement | null): void {
  el?.querySelectorAll('button:not([role])').forEach((b) => b.setAttribute('role', 'menuitem'));
}

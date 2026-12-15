/**
 * The right-click menu (W-14): the routine actions for what is under the pointer, in the 2D
 * artwork view and the 3D view. One menu at a time; it closes on a choice, Escape, a press
 * elsewhere, a scroll or a resize. Arrow keys move through it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';

export interface MenuItem {
  label: string;
  /** Shortcut shown on the right (information only). */
  keys?: string;
  disabled?: boolean;
  danger?: boolean;
  testId?: string;
  run: () => void;
}
export type MenuEntry = MenuItem | 'separator';

interface MenuState { at: { x: number; y: number } | null; entries: MenuEntry[]; label: string }
const useMenu = create<MenuState>(() => ({ at: null, entries: [], label: '' }));

/** Show a menu at a window position. Separators at the ends or doubled are dropped. */
export function showMenu(x: number, y: number, label: string, entries: readonly (MenuEntry | false | null | undefined)[]): void {
  const kept: MenuEntry[] = [];
  for (const e of entries) {
    if (!e) continue;
    if (e === 'separator' && (!kept.length || kept.at(-1) === 'separator')) continue;
    kept.push(e);
  }
  while (kept.at(-1) === 'separator') kept.pop();
  if (kept.length) useMenu.setState({ at: { x, y }, entries: kept, label });
}

export function closeMenu(): void {
  if (useMenu.getState().at) useMenu.setState({ at: null, entries: [] });
}

/**
 * A right press that turns into a drag pans or orbits; only a right click opens a menu. Call
 * `down` on pointerdown and ask `isClick` in the contextmenu handler.
 */
export function rightClickTracker(tolerancePx = 4) {
  let from: [number, number] | null = null;
  return {
    down(e: { button: number; clientX: number; clientY: number }) {
      if (e.button === 2) from = [e.clientX, e.clientY];
    },
    isClick(e: { clientX: number; clientY: number }): boolean {
      // No press seen (keyboard menu key): treat as a click.
      const ok = !from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) <= tolerancePx;
      from = null;
      return ok;
    },
  };
}

export function ContextMenu() {
  const at = useMenu((s) => s.at);
  const entries = useMenu((s) => s.entries);
  const label = useMenu((s) => s.label);
  const host = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Keep the menu inside the window.
  useLayoutEffect(() => {
    if (!at || !host.current) return setPos(null);
    const r = host.current.getBoundingClientRect();
    setPos({ left: Math.max(4, Math.min(at.x, window.innerWidth - r.width - 4)), top: Math.max(4, Math.min(at.y, window.innerHeight - r.height - 4)) });
  }, [at]);
  // Focus once the menu is placed and visible (a hidden element cannot take it).
  useLayoutEffect(() => {
    if (pos) host.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [pos]);

  useEffect(() => {
    if (!at) return;
    const away = (e: Event) => { if (!host.current?.contains(e.target as Node)) closeMenu(); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('blur', closeMenu);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('wheel', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('blur', closeMenu);
    };
  }, [at]);

  if (!at) return null;
  const move = (dir: 1 | -1 | 'first' | 'last') => {
    const items = [...host.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = dir === 'first' ? 0 : dir === 'last' ? items.length - 1 : (i + dir + items.length) % items.length;
    items[next]!.focus();
  };
  return (
    <div
      ref={host}
      className="ctx-menu"
      role="menu"
      aria-label={label}
      data-testid="context-menu"
      style={pos ? { left: pos.left, top: pos.top } : { left: at.x, top: at.y, visibility: 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        // The menu keeps its keys to itself: nothing behind it reacts while it is open.
        e.stopPropagation();
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
        else if (e.key === 'Home') { e.preventDefault(); move('first'); }
        else if (e.key === 'End') { e.preventDefault(); move('last'); }
      }}
    >
      {entries.map((e, i) => e === 'separator'
        ? <div key={i} className="ctx-sep" role="separator" />
        : (
          <button key={i} type="button" role="menuitem" className={`ctx-item${e.danger ? ' danger' : ''}`} disabled={e.disabled} data-testid={e.testId}
            onClick={() => { closeMenu(); e.run(); }}>
            <span>{e.label}</span>
            {e.keys && <kbd>{e.keys}</kbd>}
          </button>
        ))}
    </div>
  );
}

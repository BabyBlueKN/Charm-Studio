/**
 * The right-click menu (W-14): the routine actions for what is under the pointer, in the 2D
 * artwork view and the 3D view. One menu at a time; it closes on a choice, Escape, a press
 * elsewhere, a scroll or a resize. Arrow keys move through it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { useApp } from '../state/app';
import { usePage } from '../state/pages';
import { useWorkspace } from '../state/workspace';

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
/** What had the keyboard when the menu opened: it gets it back when the menu is dismissed by key or by a choice. */
let opener: HTMLElement | null = null;

/** Show a menu at a window position. Separators at the ends or doubled are dropped. */
export function showMenu(x: number, y: number, label: string, entries: readonly (MenuEntry | false | null | undefined)[]): void {
  const kept: MenuEntry[] = [];
  for (const e of entries) {
    if (!e) continue;
    if (e === 'separator' && (!kept.length || kept.at(-1) === 'separator')) continue;
    kept.push(e);
  }
  while (kept.at(-1) === 'separator') kept.pop();
  if (!kept.length) return;
  if (!useMenu.getState().at) opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  useMenu.setState({ at: { x, y }, entries: kept, label });
}

export function closeMenu(): void {
  if (useMenu.getState().at) useMenu.setState({ at: null, entries: [] });
}

/** Close and hand the keyboard back to where it was (Escape, Tab, or after a choice). */
function closeAndReturnFocus(): void {
  const to = opener;
  // Only when the focus is still ours to give (in the menu, or nowhere): an action may have moved
  // it on purpose. Checked before closing, as the menu is still on the page until React renders.
  const a = document.activeElement;
  const ours = !a || a === document.body || !!a.closest('.ctx-menu');
  closeMenu();
  if (ours && to?.isConnected) to.focus({ preventScroll: true });
}

/**
 * A right press that turns into a drag pans or orbits; only a right click opens a menu. Windows
 * sends the contextmenu event on release, macOS and Linux on press: there the menu waits for the
 * release and opens only if the pointer stayed put. Call `down` on pointerdown and `open` from
 * the contextmenu handler.
 */
export function rightClickTracker(tolerancePx = 4) {
  let from: [number, number] | null = null;
  let held = false;
  let pending: (() => void) | null = null;
  const up = (e: PointerEvent) => {
    if (e.button !== 2) return;
    window.removeEventListener('pointerup', up, true);
    held = false;
    const run = pending;
    pending = null;
    if (run && from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) <= tolerancePx) run();
    if (run) from = null;
  };
  return {
    down(e: { button: number; clientX: number; clientY: number }) {
      if (e.button !== 2) return;
      from = [e.clientX, e.clientY];
      held = true;
      pending = null;
      window.addEventListener('pointerup', up, true);
    },
    open(e: { clientX: number; clientY: number }, show: () => void): void {
      if (held) {
        pending = show;
        return;
      }
      // Released already (Windows), or no press seen at all (the keyboard menu key).
      const ok = !from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) <= tolerancePx;
      from = null;
      if (ok) show();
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
  // With nothing enabled the menu itself takes it, so its keys (Escape) still work and none leak.
  useLayoutEffect(() => {
    if (pos) (host.current?.querySelector<HTMLElement>('button:not(:disabled)') ?? host.current)?.focus({ preventScroll: true });
  }, [pos]);

  // The menu describes one moment: any change to the document, the selection, the pieces, the view
  // or the open page makes it stale, so it closes rather than act on something else.
  const page = usePage();
  useEffect(() => closeMenu, [page]);
  useEffect(() => {
    if (!at) return;
    const offApp = useApp.subscribe((s, o) => { if (s.project !== o.project || s.selection !== o.selection) closeMenu(); });
    const offWs = useWorkspace.subscribe((s, o) => { if (s.view !== o.view || s.pieceSel !== o.pieceSel) closeMenu(); });
    return () => { offApp(); offWs(); };
  }, [at]);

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
      tabIndex={-1}
      aria-label={label}
      data-testid="context-menu"
      style={pos ? { left: pos.left, top: pos.top } : { left: at.x, top: at.y, visibility: 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}
      // The menu keeps the keyboard while it is open: if something else takes the focus (a press
      // elsewhere closes the menu first, so this is never the user's choice), it comes back.
      onBlur={(e) => {
        if (host.current?.contains(e.relatedTarget as Node | null)) return;
        requestAnimationFrame(() => {
          const el = host.current;
          if (el?.isConnected && !el.contains(document.activeElement)) (el.querySelector<HTMLElement>('button:not(:disabled)') ?? el).focus({ preventScroll: true });
        });
      }}
      onKeyDown={(e) => {
        // The menu keeps its keys to itself: nothing behind it reacts while it is open.
        e.stopPropagation();
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeAndReturnFocus(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
        else if (e.key === 'Home') { e.preventDefault(); move('first'); }
        else if (e.key === 'End') { e.preventDefault(); move('last'); }
      }}
    >
      {entries.map((e, i) => e === 'separator'
        ? <div key={i} className="ctx-sep" role="separator" />
        : (
          <button key={i} type="button" role="menuitem" tabIndex={-1} className={`ctx-item${e.danger ? ' danger' : ''}`} disabled={e.disabled} data-testid={e.testId}
            onClick={() => { closeAndReturnFocus(); e.run(); }}>
            <span>{e.label}</span>
            {e.keys && <kbd>{e.keys}</kbd>}
          </button>
        ))}
    </div>
  );
}

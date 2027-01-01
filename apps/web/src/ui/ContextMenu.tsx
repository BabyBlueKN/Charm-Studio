/**
 * The one menu of the app (W-14, one style since W-40): right-click menus and the menus under buttons
 * (`MenuButton`). A choice has a picture, a short explanation where the name is not enough, and the
 * reason when it cannot be used; related choices sit in a submenu. One menu at a time; it closes on a
 * choice, Escape, a press elsewhere, a scroll or a resize. Arrow keys move through it, Right opens a
 * submenu and Left closes it.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { create } from 'zustand';
import { Check, ChevronRight } from 'lucide-react';
import { useApp } from '../state/app';
import { isArriving } from '../state/arriving';
import { usePage } from '../state/pages';
import { useWorkspace } from '../state/workspace';

interface MenuBase {
  label: string;
  icon?: ComponentType<{ size?: number | string }>;
  /** A few words under the name. */
  hint?: string;
  disabled?: boolean;
  /** Why it cannot be used now; shown in place of the hint. Disables the item. */
  why?: string | false;
  testId?: string;
}
export interface MenuItem extends MenuBase {
  /** Shortcut shown on the right (information only). */
  keys?: string;
  danger?: boolean;
  /** One of several choices: whether it is the present one. */
  checked?: boolean;
  run: () => void;
}
export interface SubMenu extends MenuBase { items: MenuEntries }
/** Short choices side by side: a picture with a word, or a colour. */
export interface MenuRow { label: string; row: readonly { label: string; icon?: MenuBase['icon']; colour?: string; checked?: boolean; run: () => void }[] }
export type MenuEntry = MenuItem | SubMenu | MenuRow | { heading: string } | 'separator';
export type MenuEntries = readonly (MenuEntry | false | null | undefined)[];

interface MenuState { at: { x: number; y: number } | null; entries: MenuEntry[]; label: string; /** The button it belongs to. */ owner: HTMLElement | null; /** It stays open when something arrives that was asked for before (state/arriving.ts). */ stays: boolean }
const useMenu = create<MenuState>(() => ({ at: null, entries: [], label: '', owner: null, stays: false }));
/** What had the keyboard when the menu opened: it gets it back when the menu is dismissed by key or by a choice. */
let opener: HTMLElement | null = null;

/** Without empty places; separators at the ends or doubled are dropped, and so are empty submenus. */
export function tidy(entries: MenuEntries): MenuEntry[] {
  const kept: MenuEntry[] = [];
  for (const e of entries) {
    if (!e) continue;
    if (e === 'separator' && (!kept.length || kept.at(-1) === 'separator')) continue;
    if (e !== 'separator' && 'items' in e) {
      const items = tidy(e.items);
      if (items.length) kept.push({ ...e, items });
      continue;
    }
    kept.push(e);
  }
  while (kept.at(-1) === 'separator') kept.pop();
  return kept;
}

/** Show a menu at a window position. `owner`: the button it belongs to. */
export function showMenu(x: number, y: number, label: string, entries: MenuEntries, owner: HTMLElement | null = null, stays = false): void {
  const kept = tidy(entries);
  if (!kept.length) return;
  if (!useMenu.getState().at) opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  useMenu.setState({ at: { x, y }, entries: kept, label, owner, stays });
}

/** A button with a menu below it (or beside it, in a vertical bar). */
export function MenuButton({ label, title, menu, entries, testId, side = 'below', className = 'tb-btn', disabled, words = true, stays = false }: {
  label: React.ReactNode; title: string; /** Name of the menu. */ menu: string; entries: () => MenuEntries; testId?: string; side?: 'below' | 'right'; className?: string; disabled?: boolean; /** Whether the button shows words, which then name it. */ words?: boolean; /** Its choices read the design when they are made, so the menu may stay open when something arrives that was asked for before. */ stays?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const open = useMenu((s) => !!s.at && s.owner !== null && s.owner === button.current);
  // What can be chosen follows the design while it stays open.
  useEffect(() => { if (open && stays) useMenu.setState({ entries: tidy(entries()) }); });
  return (
    <button ref={button} type="button" className={`${className}${open ? ' active' : ''}`} title={title} aria-label={words ? undefined : title} aria-haspopup="menu" aria-expanded={open} disabled={disabled} data-testid={testId}
      onClick={(e) => {
        if (open) return closeAndReturnFocus();
        const r = e.currentTarget.getBoundingClientRect();
        if (side === 'right') showMenu(r.right + 8, r.top, menu, entries(), e.currentTarget, stays);
        else showMenu(r.left, r.bottom + 6, menu, entries(), e.currentTarget, stays);
      }}>
      {label}
    </button>
  );
}

/** How wide the page is seen. On a phone `innerWidth` counts what sticks out at the side as well. */
const wide = (): number => Math.min(window.innerWidth, document.documentElement.clientWidth || Infinity);

export function closeMenu(): void {
  if (useMenu.getState().at) useMenu.setState({ at: null, entries: [], owner: null });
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
    setPos({ left: Math.max(4, Math.min(at.x, wide() - r.width - 4)), top: Math.max(4, Math.min(at.y, window.innerHeight - r.height - 4)) });
  }, [at]);
  // Focus once the menu is placed and visible (a hidden element cannot take it).
  // With nothing enabled the menu itself takes it, so its keys (Escape) still work and none leak.
  useLayoutEffect(() => {
    if (pos) (host.current && (enabled(host.current)[0] ?? host.current))?.focus({ preventScroll: true });
  }, [pos]);

  // The menu describes one moment: any change to the document, the selection, the pieces, the view
  // or the open page makes it stale, so it closes rather than act on something else. One that `stays` keeps up by itself.
  const page = usePage();
  useEffect(() => closeMenu, [page]);
  useEffect(() => {
    if (!at) return;
    const offApp = useApp.subscribe((s, o) => { if (isArriving() && useMenu.getState().stays) return; if (s.project !== o.project || s.selection !== o.selection) closeMenu(); });
    const offWs = useWorkspace.subscribe((s, o) => { if (s.view !== o.view || s.pieceSel !== o.pieceSel) closeMenu(); });
    return () => { offApp(); offWs(); };
  }, [at]);

  useEffect(() => {
    if (!at) return;
    const away = (e: Event) => {
      const to = e.target as Node;
      // A press on the menu's own button is left to its click, which closes the menu.
      if (!host.current?.contains(to) && !useMenu.getState().owner?.contains(to)) closeMenu();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', away, true);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('blur', closeMenu);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('wheel', away, true);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('blur', closeMenu);
    };
  }, [at]);

  const [sub, setSub] = useState<number | null>(null);
  useEffect(() => setSub(null), [at]);

  if (!at) return null;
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
          if (el?.isConnected && !el.contains(document.activeElement)) (enabled(el)[0] ?? el).focus({ preventScroll: true });
        });
      }}
      onKeyDown={(e) => {
        // The menu keeps its keys to itself: nothing behind it reacts while it is open.
        e.stopPropagation();
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeAndReturnFocus(); } else moveBy(e, host.current!);
      }}
    >
      <Entries entries={entries} sub={sub} setSub={setSub} />
    </div>
  );
}

/** The choices of one menu that can be used, without those of its submenu. */
const enabled = (menu: HTMLElement): HTMLElement[] => [...menu.querySelectorAll<HTMLElement>(':scope > button:not(:disabled), :scope > .ctx-row > button')];

function moveBy(e: React.KeyboardEvent, menu: HTMLElement): void {
  const items = enabled(menu);
  const i = items.indexOf(document.activeElement as HTMLElement);
  // In a row the side arrows move too.
  const row = !!document.activeElement?.closest('.ctx-row');
  const next = e.key === 'ArrowDown' || (row && e.key === 'ArrowRight'), back = e.key === 'ArrowUp' || (row && e.key === 'ArrowLeft');
  const to = next ? (i + 1) % items.length : back ? (i - 1 + items.length) % items.length : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null;
  if (to === null) return;
  e.preventDefault();
  items[to]?.focus();
}

function Entries({ entries, sub, setSub }: { entries: MenuEntry[]; sub: number | null; setSub: (i: number | null) => void }) {
  const pictures = entries.some((e) => e !== 'separator' && 'icon' in e && e.icon);
  return entries.map((e, i) => {
    if (e === 'separator') return <div key={i} className="ctx-sep" role="separator" />;
    if ('row' in e) {
      return (
        <div key={i} className={`ctx-row${e.row[0]?.colour ? ' colours' : ''}`} role="group" aria-label={e.label} onPointerEnter={() => setSub(null)}>
          {e.row.map((c) => {
            const Icon = c.icon;
            return (
              <button key={c.label} type="button" role={c.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={c.checked} tabIndex={-1} className={c.colour ? `swatch-btn${c.checked ? ' on' : ''}` : 'ctx-choice'}
                style={c.colour ? { background: c.colour } : undefined} title={c.colour ? c.label : undefined} aria-label={c.colour ? `Color ${c.label}` : undefined} onClick={() => { closeAndReturnFocus(); c.run(); }}>
                {Icon && <Icon size={18} />}{!c.colour && c.label}
              </button>
            );
          })}
        </div>
      );
    }
    if ('heading' in e) return <div key={i} className="ctx-head" role="presentation">{e.heading}</div>;
    const Icon = e.icon;
    const small = e.why || e.hint;
    const off = e.disabled || !!e.why;
    const body = (
      <>
        {pictures && <span className="ctx-icon" aria-hidden="true">{Icon && <Icon size={18} />}</span>}
        <span className="ctx-words"><span>{e.label}</span>{small && <small>{small}</small>}</span>
      </>
    );
    if ('items' in e) return <Sub key={i} entry={e} off={off} body={body} open={sub === i} setOpen={(o) => setSub(o ? i : null)} />;
    return (
      <button key={i} type="button" role={e.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={e.checked} tabIndex={-1} className={`ctx-item${e.danger ? ' danger' : ''}${e.checked ? ' on' : ''}`} disabled={off} data-testid={e.testId}
        onPointerEnter={() => setSub(null)}
        onClick={() => { closeAndReturnFocus(); e.run(); }}>
        {body}
        {e.keys && <kbd>{e.keys}</kbd>}
        {e.checked && <Check className="ctx-check" size={16} aria-hidden />}
      </button>
    );
  });
}

/** A choice that opens more choices beside it: by pointing, pressing, Enter or the Right key. */
function Sub({ entry, off, body, open, setOpen }: { entry: SubMenu; off: boolean; body: React.ReactNode; open: boolean; setOpen: (o: boolean) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState<number | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  /** Opened by key: the first choice takes the keyboard. */
  const byKey = useRef(false);
  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return setPos(null);
    const b = button.current.getBoundingClientRect(), m = menu.current.getBoundingClientRect();
    const right = b.right + 2;
    setPos({ left: right + m.width > wide() - 4 ? Math.max(4, b.left - m.width - 2) : right, top: Math.max(4, Math.min(b.top - 6, window.innerHeight - m.height - 4)) });
  }, [open]);
  useLayoutEffect(() => {
    if (pos && byKey.current && menu.current) enabled(menu.current)[0]?.focus({ preventScroll: true });
    if (pos) byKey.current = false;
  }, [pos]);
  const close = () => { setOpen(false); button.current?.focus({ preventScroll: true }); };
  return (
    <>
      <button ref={button} type="button" role="menuitem" aria-haspopup="menu" aria-expanded={open} tabIndex={-1} className={`ctx-item${open ? ' open' : ''}`} disabled={off} data-testid={entry.testId}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOpen(true); }}
        // The pointer has opened it already; only a key press (no pointer, detail 0) or a finger gets here first.
        onClick={(e) => { byKey.current = e.detail === 0; setOpen(true); }}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); byKey.current = true; setOpen(true); } }}>
        {body}
        <ChevronRight className="ctx-check" size={16} aria-hidden />
      </button>
      {open && (
        <div ref={menu} className="ctx-menu ctx-sub" role="menu" aria-label={entry.label} style={pos ?? { left: 0, top: 0, visibility: 'hidden' }}
          onKeyDown={(e) => {
            // Left leaves the submenu, except inside a row, where it goes to the choice before.
            const row = document.activeElement?.closest('.ctx-row');
            if (e.key === 'Escape' || (e.key === 'ArrowLeft' && (!row || row.firstElementChild === document.activeElement))) { e.preventDefault(); e.stopPropagation(); close(); return; }
            if (e.key === 'Tab') return;
            e.stopPropagation();
            moveBy(e, menu.current!);
          }}>
          <Entries entries={entry.items as MenuEntry[]} sub={sub} setSub={setSub} />
        </div>
      )}
    </>
  );
}

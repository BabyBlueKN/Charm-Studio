/**
 * The one panel of the Cookie Cutter (owner, 2026-12-23): the parts on top, small, and below them
 * the settings of the chosen part, or of the whole set. Pinned it has a place of its own beside the
 * view. Unpinned, and in a narrow window, it waits behind a button and lies over the edge of the
 * view while a part is chosen or the button is pressed.
 */
import { useEffect, useRef, useState } from 'react';
import { Layers, Pin, PinOff } from 'lucide-react';
import { useApp } from '../state/app';
import { setPrefs, useWorkspace } from '../state/workspace';
import { Inspector } from './Inspector';
import { backToList } from './openPanel';
import { SceneTree, useListed } from './SceneTree';
import { useNarrow } from './useNarrow';
import { Divider } from './Workspace';

export function CookiePanel() {
  const kept = useWorkspace((s) => s.leftOpen), narrow = useNarrow(), pinned = kept && !narrow, { count } = useListed();
  const chosen = useApp((s) => s.selection.some((id) => s.project.nodes[id])), empty = useApp((s) => !s.project.rootIds.length);
  const errors = useApp((s) => [...s.results].some(([id, r]) => r.error && s.project.nodes[id]));
  const [peek, setPeek] = useState(false);
  const host = useRef<HTMLElement>(null), tile = useRef<HTMLButtonElement>(null);
  const open = pinned || peek || chosen;
  useEffect(() => { if (pinned) setPeek(false); }, [pinned]);
  useEffect(() => {
    if (!peek) return;
    // The menus of its rows and the texts of its help marks belong to it.
    const away = (e: PointerEvent): void => { if (e.target instanceof Element && !e.target.closest('.parts-window, .ctx-menu')) setPeek(false); };
    // Tab can leave this non-modal panel. Menus and text fields get Escape first.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.stopPropagation();
      setPeek(false);
      requestAnimationFrame(() => tile.current?.focus());
    };
    window.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', escape);
    };
  }, [peek]);
  const toList = () => requestAnimationFrame(() => (host.current?.querySelector<HTMLElement>('.tree-row[tabindex="0"]') ?? host.current?.querySelector('button'))?.focus());
  return (
    <>
      {!pinned && (
        <div className="sidebar parts-window folded">
          <button ref={tile} type="button" className="parts-tile" aria-expanded={open} title="Show the parts and their settings" data-testid="parts-tile"
            onClick={() => { setPeek(true); toList(); }}>
            <Layers aria-hidden /><span>Parts</span><span className="count">{count}</span>
            {errors && <span className="tag tag-error">fix</span>}
          </button>
        </div>
      )}
      {open && (
        <aside ref={host} className={`sidebar parts-window props-window one-panel${pinned ? '' : ' over'}`} aria-label="Parts and settings" data-testid="parts-window">
          <Divider pref="rightWidth" className="edge-left" label="Resize this panel" testId="right-divider" onDrag={(x) => setPrefs({ rightWidth: host.current!.getBoundingClientRect().right - x })} />
          <SceneTree tools={!narrow &&
            <button type="button" className={`icon-btn parts-pin${pinned ? ' on' : ''}`} aria-pressed={pinned} aria-label="Keep this panel open" data-testid="parts-pin"
              title={pinned ? 'Unpin: hide the panel behind a button' : 'Pin: keep the panel open'}
              onClick={() => { setPeek(false); setPrefs({ leftOpen: !pinned }); if (pinned) requestAnimationFrame(() => tile.current?.focus()); }}>
              {pinned ? <Pin size={16} aria-hidden /> : <PinOff size={16} aria-hidden />}
            </button>
          } />
          {!empty && <div className="props" onKeyDown={backToList}><Inspector /></div>}
        </aside>
      )}
    </>
  );
}

/**
 * The window with the parts list, at the right edge (owner 2026-12-17). Pinned it is always there.
 * Unpinned it waits behind a button, opens from it, and closes again with a click anywhere else.
 * The properties of what is chosen slide out beside it, so the list itself never moves.
 */
import { useEffect, useRef, useState } from 'react';
import { Layers, Pin, PinOff } from 'lucide-react';
import { useApp } from '../state/app';
import { useSimple } from '../state/uiMode';
import { useNarrow } from './useNarrow';
import { setPrefs, useWorkspace } from '../state/workspace';
import { SceneTree, useListed } from './SceneTree';
import { Divider } from './Workspace';

export function PartsWindow() {
  const kept = useWorkspace((s) => s.leftOpen), narrow = useNarrow(), width = useWorkspace((s) => s.listWidth);
  // In a narrow window of the Cookie Cutter the list waits behind its button, so that the cookie keeps its room beside the properties.
  const simple = useSimple(), folds = narrow && simple, pinned = kept && !folds, { count } = useListed();
  const errors = useApp((s) => [...s.results].some(([id, r]) => r.error && s.project.nodes[id]));
  const [peek, setPeek] = useState(false);
  const host = useRef<HTMLElement>(null), tile = useRef<HTMLButtonElement>(null);
  const name = simple ? 'Parts' : 'Objects';
  const open = pinned || peek;
  useEffect(() => { if (pinned) setPeek(false); }, [pinned]);
  useEffect(() => {
    if (!peek) return;
    // The properties beside it and the menus of its rows belong to it.
    const away = (e: PointerEvent): void => { if (e.target instanceof Element && !e.target.closest('.parts-window, .props-window, .ctx-menu')) setPeek(false); };
    // Tab can leave this non-modal panel. Menus and text fields get Escape first.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || pinned) return;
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
  }, [peek, pinned]);
  if (!open) {
    return (
      <aside className="sidebar parts-window folded">
        <button ref={tile} type="button" className="parts-tile" aria-expanded={false} title={`Show the list of ${name.toLowerCase()}`} data-testid="parts-tile"
          onClick={() => { setPeek(true); requestAnimationFrame(() => (host.current?.querySelector<HTMLElement>('.tree-row[tabindex="0"]') ?? host.current?.querySelector('button'))?.focus()); }}>
          <Layers aria-hidden /><span>{name}</span><span className="count">{count}</span>
          {errors && <span className="tag tag-error">fix</span>}
        </button>
      </aside>
    );
  }
  return (
    <aside className={`sidebar parts-window${pinned ? '' : ' peek'}`} ref={host} style={{ '--pw': `${width}px` } as React.CSSProperties} data-testid="parts-window">
      <Divider pref="listWidth" className="edge-left" label={`Resize the list of ${name.toLowerCase()}`} testId="list-divider" onDrag={(x) => setPrefs({ listWidth: window.innerWidth - x })} />
      <SceneTree tools={!folds &&
        <button type="button" className={`icon-btn parts-pin${pinned ? ' on' : ''}`} aria-pressed={pinned} aria-label="Keep this list open" data-testid="parts-pin"
          title={pinned ? 'Unpin: hide the list behind a button' : 'Pin: keep the list open'}
          onClick={() => { setPeek(false); setPrefs({ leftOpen: !pinned }); if (pinned) requestAnimationFrame(() => tile.current?.focus()); }}>
          {pinned ? <Pin size={16} aria-hidden /> : <PinOff size={16} aria-hidden />}
        </button>
      } />
    </aside>
  );
}

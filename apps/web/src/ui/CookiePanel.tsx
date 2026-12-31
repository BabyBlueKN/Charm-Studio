/**
 * The one panel of the Cookie Cutter (owner, 2026-12-23) and the 3D Editor (2026-12-24): the parts on top,
 * small, and below them the settings of the chosen part; in the Cookie Cutter of the whole set when none is
 * chosen. In the 3D Editor the line between the two can be dragged, and the list or the properties
 * can be kept closed. Pinned it has a place of its own beside the
 * view. Unpinned, and in a narrow window, it waits behind a button and lies over the edge of the
 * view while a part is chosen or the button is pressed.
 */
import { useEffect, useRef, useState } from 'react';
import { usePose } from '../pose/pose';
import { Layers, Pin, PinOff } from 'lucide-react';
import { workspaceDefaults } from '@charm-studio/defaults';
import { useApp } from '../state/app';
import { useSimple } from '../state/uiMode';
import { setPrefs, useWorkspace } from '../state/workspace';
import { Inspector } from './Inspector';
import { backToList } from './openPanel';
import { SceneTree, useListed } from './SceneTree';
import { useNarrow } from './useNarrow';
import { Divider } from './Workspace';

/** The line between the list and the properties. A double click makes the list as high as its rows again. */
function ListDivider({ list }: { list: () => HTMLElement | null }) {
  const stored = useWorkspace((s) => s.listHeight), [low, high] = workspaceDefaults.listHeightRangePx;
  const now = () => stored || Math.round(list()?.getBoundingClientRect().height ?? low);
  return (
    <div className="list-divider" role="separator" tabIndex={0} aria-orientation="horizontal" aria-label="Height of the list" title="Drag: make the list higher or lower. Double-click: as high as it needs" data-testid="list-divider"
      aria-valuemin={low} aria-valuemax={high} aria-valuenow={stored || low} aria-valuetext={stored ? `${stored} pixels high` : 'As high as it needs'}
      onDoubleClick={() => setPrefs({ listHeight: 0 })}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        e.stopPropagation();
        setPrefs({ listHeight: now() + (e.key === 'ArrowUp' ? -16 : 16) });
      }}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.focus(); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        const top = e.currentTarget.hasPointerCapture(e.pointerId) && e.movementY !== 0 && list()?.getBoundingClientRect().top;
        if (typeof top === 'number') setPrefs({ listHeight: Math.round(e.clientY - top) });
      }}
      onPointerUp={(e) => e.currentTarget.releasePointerCapture(e.pointerId)}
    />
  );
}

export function CookiePanel() {
  const simple = useSimple(), propsPref = useWorkspace((s) => s.rightOpen), listHeight = useWorkspace((s) => s.listHeight);
  const kept = useWorkspace((s) => s.leftOpen), narrow = useNarrow(), pinned = kept && !narrow, { count } = useListed();
  const chosen = useApp((s) => s.selection.some((id) => s.project.nodes[id])), empty = useApp((s) => !s.project.rootIds.length);
  // Pose works with nothing chosen, and its panel says what to do next.
  const posing = usePose((s) => !!s.step);
  const errors = useApp((s) => [...s.results].some(([id, r]) => r.error && s.project.nodes[id]));
  const [peek, setPeek] = useState(false);
  const host = useRef<HTMLElement>(null), tile = useRef<HTMLButtonElement>(null);
  const props = simple ? !empty : posing || (chosen && propsPref), list = simple || pinned || peek, name = 'Parts';
  const open = pinned || peek || (simple ? chosen || posing : props);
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
          <button ref={tile} type="button" className="parts-tile" aria-expanded={open} title={simple ? 'Show the parts and their settings' : 'Show the objects and their properties'} data-testid="parts-tile"
            onClick={() => { setPeek(true); toList(); }}>
            <Layers aria-hidden /><span>{name}</span><span className="count">{count}</span>
            {errors && <span className="tag tag-error">fix</span>}
          </button>
        </div>
      )}
      {open && (
        <aside ref={host} className={`sidebar parts-window props-window one-panel${pinned ? '' : ' over'}${simple ? '' : ' full'}${props ? '' : ' list-only'}`} style={!simple && listHeight ? { '--list-h': `${listHeight}px` } as React.CSSProperties : undefined} aria-label={simple ? 'Parts and settings' : 'Objects and properties'} data-testid="parts-window">
          <Divider pref="rightWidth" className="edge-left" label="Resize this panel" testId="right-divider" onDrag={(x) => setPrefs({ rightWidth: host.current!.getBoundingClientRect().right - x })} />
          {list && <SceneTree tools={!narrow &&
            <button type="button" className={`icon-btn parts-pin${pinned ? ' on' : ''}`} aria-pressed={pinned} aria-label="Keep this panel open" data-testid="parts-pin"
              title={pinned ? 'Unpin: hide the panel behind a button' : 'Pin: keep the panel open'}
              onClick={() => { setPeek(false); setPrefs({ leftOpen: !pinned }); if (pinned) requestAnimationFrame(() => tile.current?.focus()); }}>
              {pinned ? <Pin size={16} aria-hidden /> : <PinOff size={16} aria-hidden />}
            </button>
          } />}
          {!simple && list && props && <ListDivider list={() => host.current?.querySelector<HTMLElement>('.tree-body') ?? null} />}
          {props && <div className="props" onKeyDown={backToList}><Inspector /></div>}
        </aside>
      )}
    </>
  );
}

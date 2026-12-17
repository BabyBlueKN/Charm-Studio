/**
 * The snap menu of the 2D view: which things a dragged piece snaps to, the grid step and the
 * outline margin. The grid is the project's own snap setting (the status bar shows the same one);
 * the rest is a preference of this browser (state/workspace).
 */
import { useEffect, useRef, useState } from 'react';
import { Magnet } from 'lucide-react';
import { commands } from '@charm-studio/document';
import { workspaceDefaults } from '@charm-studio/defaults';
import { docStore, useApp } from '../state/app';
import { setPrefs, useWorkspace, type SnapPrefs } from '../state/workspace';
import { useSimple } from '../state/uiMode';
import { NumberField } from './NumberField';

const KINDS = [
  { id: 'edges', label: 'Edges and centres', title: 'Line up with the edges, corners and centres of other pieces and of the outline' },
  { id: 'points', label: 'Corners and midpoints', title: 'Land on the corners and line midpoints of other pieces' },
  { id: 'spacing', label: 'Equal spacing', title: 'Equal gaps between three or more pieces' },
  { id: 'inset', label: 'Outline margin', title: 'Rest at a fixed distance inside the cookie outline' },
] as const;

export function SnapSettings() {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const settings = useApp((s) => s.project.settings);
  const snap = useWorkspace((s) => s.snap);
  const set = (patch: Partial<SnapPrefs>) => setPrefs({ snap: { ...snap, ...patch } });
  const rulers = useWorkspace((s) => s.rulers);
  const simple = useSimple();
  const any = settings.snapEnabled || KINDS.some((k) => snap[k.id]);

  // A press anywhere else closes the menu, and still does what it would have done.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);

  const showRulers = <label className="check snap-rulers"><input type="checkbox" checked={rulers} data-testid="show-rulers" onChange={(e) => setPrefs({ rulers: e.target.checked })} /> Show rulers</label>;
  return (
    <div className="snap-menu" ref={host}
      onKeyDown={(e) => {
        // Keys pressed in the open menu belong to it, not to the pieces; undo and save still work.
        if (!open || e.ctrlKey || e.metaKey) return;
        e.stopPropagation();
        if (e.key !== 'Escape') return;
        setOpen(false);
        button.current?.focus();
      }}>
      <button ref={button} type="button" className={simple ? `btn btn-small${open ? ' on' : ''}` : `icon-btn${any ? ' on' : ''}`} title={simple ? 'Help pieces line up while you drag them' : 'Snapping'} aria-label={simple ? undefined : 'Snapping'} aria-expanded={open} data-testid="snap-menu" onClick={() => setOpen(!open)}><Magnet size={14} aria-hidden />{simple && ' Line up'}</button>
      {open && simple && (
        <div className="snap-panel" role="group" aria-label="Line pieces up with" data-testid="snap-panel">
          <p className="simple-sub">While you drag, line up with</p>
          <label className="check"><input type="checkbox" checked={snap.edges || snap.points} data-testid="snap-edges" onChange={(e) => set({ edges: e.target.checked, points: e.target.checked })} /> Other pieces</label>
          <label className="check"><input type="checkbox" checked={snap.spacing} data-testid="snap-spacing" onChange={(e) => set({ spacing: e.target.checked })} /> Even gaps between pieces</label>
          <label className="check"><input type="checkbox" checked={snap.inset} data-testid="snap-inset" onChange={(e) => set({ inset: e.target.checked })} /> The edge of the cookie</label>
          <label className="check"><input type="checkbox" checked={settings.snapEnabled} data-testid="snap-grid" onChange={(e) => commands.setSettings(docStore, { snapEnabled: e.target.checked })} /> The squares in the background</label>
          <p className="hint">Hold Alt while you drag to place a piece freely.</p>
          {showRulers}
        </div>
      )}
      {open && !simple && (
        <div className="snap-panel" role="group" aria-label="Snap to" data-testid="snap-panel">
          <label className="check" title="The project's grid snap, also used in the 3D view">
            <input type="checkbox" checked={settings.snapEnabled} data-testid="snap-grid" onChange={(e) => commands.setSettings(docStore, { snapEnabled: e.target.checked })} />
            Grid
          </label>
          <NumberField label="Step" value={settings.snapMm} min={0.001} max={100} step={0.1} disabled={!settings.snapEnabled} testId="snap-grid-step" onCommit={(v) => commands.setSettings(docStore, { snapMm: v })} />
          {KINDS.map((k) => (
            <label key={k.id} className="check" title={k.title}>
              <input type="checkbox" checked={snap[k.id]} data-testid={`snap-${k.id}`} onChange={(e) => set({ [k.id]: e.target.checked })} />
              {k.label}
            </label>
          ))}
          <NumberField label="Margin" value={snap.insetMm} min={workspaceDefaults.snapInsetRangeMm[0]} max={workspaceDefaults.snapInsetRangeMm[1]} step={0.1} disabled={!snap.inset} testId="snap-inset-mm" onCommit={(v) => set({ insetMm: v })} />
          <p className="hint">Hold Alt while dragging to place freely.</p>
          {showRulers}
        </div>
      )}
    </div>
  );
}

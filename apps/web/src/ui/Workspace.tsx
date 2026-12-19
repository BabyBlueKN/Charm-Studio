/**
 * The centre of the window: the 3D view, the 2D artwork view, or both side by side. The 3D
 * viewport stays mounted in every mode (hidden behind the 2D view when that fills the centre), so
 * switching views never rebuilds geometry or loses the camera.
 */
import { workspaceDefaults } from '@charm-studio/defaults';
import { useRef } from 'react';
import { useApp } from '../state/app';
import { useAppTab } from '../state/uiMode';
import { setPrefs, useWorkspace } from '../state/workspace';
import { ArtworkView } from './ArtworkView';
import { CarryLayer } from './CarryLayer';
import { PhotorealPanel } from './PhotorealPanel';
import { ViewportPanel } from './ViewportPanel';

export function Workspace({ children }: { children?: React.ReactNode }) {
  const chosen = useWorkspace((s) => s.view);
  // A cut is made in 3D.
  const view = useAppTab() === 'splitter' ? '3d' : chosen;
  const split = useWorkspace((s) => s.split);
  const photo = useApp((s) => s.renderMode === 'photoreal') && view !== '2d';
  const host = useRef<HTMLDivElement>(null);
  return (
    <div className={`workspace view-${view}`} ref={host} data-testid="workspace" data-view={view} style={{ '--split': `${split * 100}%` } as React.CSSProperties}>
      {view !== '3d' && (
        <div className="ws-2d">
          <ArtworkView />
        </div>
      )}
      {view === 'split' && (
        <Divider pref="split" label="Resize the 2D and 3D views" testId="split-divider" onDrag={(x) => {
          const r = host.current!.getBoundingClientRect();
          setPrefs({ split: (x - r.left) / r.width });
        }} />
      )}
      <div className="ws-3d" aria-hidden={view === '2d'}>
        {photo && <PhotorealPanel />}
        <ViewportPanel />
        {children}
      </div>
      <CarryLayer />
    </div>
  );
}

/** Drag or use the arrows. A left edge moves right as its panel gets narrower. */
export function Divider({ pref, label, onDrag, testId, className = '' }: { pref: 'leftWidth' | 'rightWidth' | 'listWidth' | 'split'; label: string; onDrag: (clientX: number) => void; testId?: string; className?: string }) {
  const size = useWorkspace(s => s[pref]);
  const split = pref === 'split';
  const range = split ? workspaceDefaults.splitRange : pref === 'listWidth' ? workspaceDefaults.listWidthRangePx : workspaceDefaults.panelWidthRangePx;
  const display = (n: number) => Math.round(split ? n * 100 : n);
  return (
    <div
      className={`divider ${className}`}
      role="separator"
      tabIndex={0}
      aria-valuemin={display(range[0])}
      aria-valuemax={display(range[1])}
      aria-valuenow={display(size)}
      aria-valuetext={split ? `${display(size)}% for the picture` : `${display(size)} pixels wide`}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        e.stopPropagation();
        const direction = e.key === 'ArrowLeft' ? -1 : 1;
        const step = split ? 0.02 : className === 'edge-left' ? -8 : 8;
        setPrefs({ [pref]: size + direction * step });
      }}
      aria-orientation="vertical"
      aria-label={label}
      title={label}
      data-testid={testId}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && onDrag(e.clientX)}
      onPointerUp={(e) => e.currentTarget.releasePointerCapture(e.pointerId)}
    />
  );
}

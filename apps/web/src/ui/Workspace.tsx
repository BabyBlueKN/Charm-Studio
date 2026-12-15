/**
 * The centre of the window: the 3D view, the 2D artwork view, or both side by side. The 3D
 * viewport stays mounted in every mode (hidden behind the 2D view when that fills the centre), so
 * switching views never rebuilds geometry or loses the camera.
 */
import { useRef } from 'react';
import { setPrefs, useWorkspace } from '../state/workspace';
import { ArtworkView } from './ArtworkView';
import { CarryLayer } from './CarryLayer';
import { ViewportPanel } from './ViewportPanel';

export function Workspace({ children }: { children?: React.ReactNode }) {
  const view = useWorkspace((s) => s.view);
  const split = useWorkspace((s) => s.split);
  const host = useRef<HTMLDivElement>(null);
  return (
    <div className={`workspace view-${view}`} ref={host} data-testid="workspace" data-view={view} style={{ '--split': `${split * 100}%` } as React.CSSProperties}>
      {view !== '3d' && (
        <div className="ws-2d">
          <ArtworkView />
        </div>
      )}
      {view === 'split' && (
        <Divider label="Resize the 2D and 3D views" testId="split-divider" onDrag={(x) => {
          const r = host.current!.getBoundingClientRect();
          setPrefs({ split: (x - r.left) / r.width });
        }} />
      )}
      <div className="ws-3d" aria-hidden={view === '2d'}>
        <ViewportPanel />
        {children}
      </div>
      <CarryLayer />
    </div>
  );
}

/** A thin vertical bar that reports the pointer's x while it is dragged. */
export function Divider({ label, onDrag, testId, className = '' }: { label: string; onDrag: (clientX: number) => void; testId?: string; className?: string }) {
  return (
    <div
      className={`divider ${className}`}
      role="separator"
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

/**
 * The centre of the window: the 3D view, the 2D artwork view, or both side by side. The 3D
 * viewport stays mounted in every mode (hidden behind the 2D view when that fills the centre), so
 * switching views never rebuilds geometry or loses the camera.
 */
import { useRef } from 'react';
import { useAppTab } from '../state/uiMode';
import { setPrefs, useWorkspace } from '../state/workspace';
import { ArtworkView } from './ArtworkView';
import { CarryLayer } from './CarryLayer';
import { ViewportPanel } from './ViewportPanel';

export function Workspace({ children }: { children?: React.ReactNode }) {
  const chosen = useWorkspace((s) => s.view);
  // A cut is made in 3D.
  const view = useAppTab() === 'splitter' ? '3d' : chosen;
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

/** A thin bar that reports where the pointer is while it is dragged. `row`: it lies between two things above each other. */
export function Divider({ label, onDrag, onReset, testId, className = '', row = false }: { label: string; onDrag: (clientX: number, clientY: number) => void; onReset?: () => void; testId?: string; className?: string; row?: boolean }) {
  return (
    <div
      className={`divider${row ? ' row' : ''} ${className}`}
      role="separator"
      aria-orientation={row ? 'horizontal' : 'vertical'}
      aria-label={label}
      title={label}
      data-testid={testId}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && onDrag(e.clientX, e.clientY)}
      onDoubleClick={onReset}
      onPointerUp={(e) => e.currentTarget.releasePointerCapture(e.pointerId)}
    />
  );
}

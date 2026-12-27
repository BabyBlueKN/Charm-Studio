/**
 * The view cube in the corner of the 3D view: it turns with the view, a click on a side, an edge or
 * a corner looks from there, and dragging it turns the view.
 *
 * Adapted on 2026-12-15 from layerling (https://github.com/henmedia/layerling, commit 84ab646b,
 * ViewCube.tsx and viewCube.css). Copyright (C) 2026 layerling contributors and SketchForge
 * contributors, AGPL-3.0-only. Changed: Z up, our camera, names, colours, keyboard use and Home,
 * the flat view and the choice of corner.
 */
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { House, Maximize } from 'lucide-react';
import { beginCubeDrag, CUBE_ZONES, cubeDirection, moveCubeDrag, yawNear, type CubeDrag, type CubeFace, type CubeStep, type TurnedView } from '@charm-studio/render';
import { CUBE_CORNERS, setPrefs, useWorkspace, type CubeCorner } from '../state/workspace';
import { showMenu } from './ContextMenu';
import './viewCube.css';

const FACES: readonly { face: CubeFace; label: string }[] = [
  { face: 'top', label: 'Top' }, { face: 'front', label: 'Front' }, { face: 'right', label: 'Right' },
  { face: 'back', label: 'Back' }, { face: 'left', label: 'Left' }, { face: 'bottom', label: 'Bottom' },
];
/** The corners by name, for Settings and the cube's own menu. */
export const CORNER_NAMES: Record<CubeCorner, string> = { 'top-right': 'Top right', 'top-left': 'Top left', 'bottom-right': 'Bottom right', 'bottom-left': 'Bottom left' };
const START = ['0%', '24%', '76%'], SIZE = ['24%', '52%', '24%'];

/** `view`: the 3D view it turns. `home` shows everything from the usual side, `fit` everything from where one looks now. */
export function ViewCube({ view, home, fit, what = 'design' }: { view: () => TurnedView | null; home: () => void; fit: () => void; what?: string }) {
  const inner = useRef<HTMLDivElement>(null);
  const drag = useRef<CubeDrag | null>(null);
  const skipClick = useRef(false);
  const [dragging, setDragging] = useState(false);
  const flat = useWorkspace((s) => s.flatView);
  const corner = useWorkspace((s) => s.cubeCorner);

  useEffect(() => {
    const vp = view();
    if (!vp) return;
    let shown: number | null = null;
    // Written straight to the element: this runs on every frame of a turn.
    vp.onTurned = ({ pitch, yaw }) => {
      shown = yawNear(yaw, shown);
      if (inner.current) inner.current.style.transform = `rotateX(${-pitch}deg) rotateY(${-shown}deg)`;
    };
    return () => { vp.onTurned = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- one view for as long as the cube is there

  const look = (face: CubeFace, column: CubeStep = 0, row: CubeStep = 0) =>
    view()?.lookTo(cubeDirection(face, column, row), !window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const m = moveCubeDrag(d, e.clientX, e.clientY);
    if (!m) return;
    if (m.started) {
      // Only now, so a plain click still reaches the side under the pointer.
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    view()?.orbitBy(m.dx, m.dy);
  };
  const onEnd = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    skipClick.current = d.dragging;
    setDragging(false);
  };

  return (
    <div className="view-cube-corner" data-testid="view-cube" onContextMenu={(e) => {
      e.preventDefault();
      e.stopPropagation();
      showMenu(e.clientX, e.clientY, 'View cube', CUBE_CORNERS.map((c) => ({ label: `Move to the ${CORNER_NAMES[c].toLowerCase()}`, checked: c === corner, testId: `cube-to-${c}`, run: () => setPrefs({ cubeCorner: c }) })));
    }}>
      <div className={`view-cube${dragging ? ' dragging' : ''}${flat ? ' flat' : ''}`} role="group" aria-label="Turn the view"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.button !== 0 || drag.current) return;
          skipClick.current = false;
          drag.current = beginCubeDrag(e.pointerId, e.clientX, e.clientY);
        }}
        onPointerMove={onMove} onPointerUp={onEnd} onPointerCancel={onEnd} onLostPointerCapture={onEnd}
        onPointerLeave={(e) => { if (!drag.current?.dragging) onEnd(e); }}
        onClickCapture={(e) => {
          if (!skipClick.current) return;
          skipClick.current = false;
          e.stopPropagation();
        }}>
        <div className="view-cube-inner" ref={inner}>
          {FACES.map(({ face, label }) => (
            <button key={face} type="button" className={`cube-face cube-${face}`} title={`Look from the ${face}. Drag to turn the view`} aria-label={`Look from the ${face}`} data-testid={`cube-${face}`} onClick={() => look(face)}>
              {label}
              {CUBE_ZONES.map(([c, r]) => (
                <span key={`${c}${r}`} className="cube-zone" aria-hidden="true" style={{ left: START[c + 1], top: START[r + 1], width: SIZE[c + 1], height: SIZE[r + 1] }}
                  onClick={(e) => { e.stopPropagation(); look(face, c, r); }} />
              ))}
            </button>
          ))}
        </div>
      </div>
      <div className="cube-buttons">
        <button type="button" className="cube-home" title={`Show the whole ${what} from the usual side`} aria-label={`Show the whole ${what} from the usual side`} data-testid="cube-home" onClick={home}><House size={16} /></button>
        <button type="button" className="cube-home" title={`Show the whole ${what} from where you look now`} aria-label={`Show the whole ${what}`} data-testid="cube-fit" onClick={fit}><Maximize size={16} /></button>
        <button type="button" className="cube-flat" aria-pressed={flat} title={flat ? 'Show depth again: what is further away looks smaller' : 'Flat view, like a drawing: equal sizes look equal, near or far'} data-testid="cube-flat" onClick={() => setPrefs({ flatView: !flat })}>Flat</button>
      </div>
    </div>
  );
}

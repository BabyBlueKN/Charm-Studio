/**
 * The Add panel (W-14 S2): stamp artwork and basic shapes, opened over the left panel from the
 * object list's "+ Add" button or the top bar's Create menu. The left panel itself is the object
 * list. The panel closes after an add unless pinned, so the object list shows the new object.
 */
import { Pin, PinOff, X } from 'lucide-react';
import { primitiveDefs, primitiveKinds } from '@charm-studio/document';
import { addPrimitive } from '../state/actions';
import { clickToCarry, solidItem } from '../state/carry';
import { useWorkspace } from '../state/workspace';
import { setArtDrag } from '../state/artDrag';
import { PrimitiveIcon } from './icons';
import { ArtworkPalette } from './ArtworkPalette';
import { CookieLibrary } from './CookieLibrary';

export const openAddPanel = (): void => useWorkspace.setState({ addOpen: true });
export const closeAddPanel = (): void => useWorkspace.setState({ addOpen: false });
/** After an add: close unless the panel is pinned open. */
export const addDone = (): void => { if (!useWorkspace.getState().addPinned) closeAddPanel(); };

export function Library() {
  const open = useWorkspace((s) => s.addOpen);
  const pinned = useWorkspace((s) => s.addPinned);
  if (!open) return null;
  return (
    <section className="panel library add-panel" aria-label="Add" data-testid="add-panel" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeAddPanel(); } }}>
      <div className="add-head">
        <h2 className="panel-title">Add</h2>
        <button type="button" className={`icon-btn${pinned ? ' on' : ''}`} aria-pressed={pinned} title={pinned ? 'Unpin: close after each add' : 'Pin: keep open to add several'} data-testid="add-panel-pin" onClick={() => useWorkspace.setState({ addPinned: !pinned })}>
          {pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </button>
        <button type="button" className="icon-btn" aria-label="Close" title="Close (Esc)" data-testid="add-panel-close" onClick={closeAddPanel}><X size={15} /></button>
      </div>
      <CookieLibrary onPicked={addDone} />
      <ArtworkPalette onAdded={addDone} />
      <h2 className="panel-title">Basic shapes</h2>
      <div className="library-grid">
        {primitiveKinds.map((k) => (
          <button
            key={k}
            type="button"
            className="library-item"
            title={`${primitiveDefs[k].label}: ${primitiveDefs[k].description}. Click to add, or drag into the viewport.`}
            draggable
            data-testid={`add-${k}`}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-charm-studio-primitive', k);
              setArtDrag({ label: primitiveDefs[k].label, outlines: [], primitive: k });
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onDragEnd={() => { setArtDrag(null); addDone(); }}
            onClick={(e) => clickToCarry(e, solidItem(k), () => { void addPrimitive(k); addDone(); })}
          >
            <PrimitiveIcon kind={k} />
            <span>{primitiveDefs[k].label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

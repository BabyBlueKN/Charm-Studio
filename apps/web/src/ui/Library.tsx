/**
 * The Add panel (W-14 S2): stamp artwork and basic shapes, opened over the left panel from the
 * object list's "+ Add" button, the tools at the left or, in the Cookie Cutter, the top bar's Create menu. The left panel itself is the object
 * list. In the Cookie Cutter: cookies first, then what can go on a stamp. In the 3D Editor: the basic solids, and the cookie shapes
 * and artwork below them only in a design with a stamp (owner, 2026-12-28).
 * The panel closes after an add unless pinned, so the object list shows the new object.
 */
import { useLayoutEffect, useRef } from 'react';
import { FolderOpen, Image, Pin, PinOff, Shapes, Type, X } from 'lucide-react';
import { primitiveDefs, primitiveKinds } from '@charm-studio/document';
import { addPrimitive } from '../state/actions';
import { clickToCarry, solidItem } from '../state/carry';
import { openPage, type PageId } from '../state/pages';
import { useHasStamp } from '../state/shownView';
import { useSimple } from '../state/uiMode';
import { useWorkspace } from '../state/workspace';
import { setArtDrag } from '../state/artDrag';
import { PrimitiveIcon } from './icons';
import { openFiles } from './openFiles';
import { EDITOR_ACCEPT } from '../state/fileKinds';
import { ArtworkPalette } from './ArtworkPalette';
import { CookieLibrary } from './CookieLibrary';

export const openAddPanel = (): void => useWorkspace.setState({ addOpen: true });
export const closeAddPanel = (): void => useWorkspace.setState({ addOpen: false });
/** After an add: close unless the panel is pinned open. */
export const addDone = (): void => { if (!useWorkspace.getState().addPinned) closeAddPanel(); };

/** A 3D file as one more shape of this design; its size is asked first. Open, beside Add, begins with a model of its own instead. */
function AddFile() {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="btn add-file" title="Put an STL, OBJ, GLB, 3MF or STEP file into this design. Its size is asked first" data-testid="add-file" onClick={() => input.current?.click()}><FolderOpen aria-hidden /> A 3D file</button>
      <input ref={input} type="file" accept={EDITOR_ACCEPT} multiple hidden data-testid="add-file-input" onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) { openFiles(files, true); addDone(); } }} />
    </>
  );
}

export function Library() {
  const open = useWorkspace((s) => s.addOpen);
  const pinned = useWorkspace((s) => s.addPinned);
  const simple = useSimple();
  const stamps = useHasStamp();
  const trigger = useRef<HTMLElement | null>(null);
  const close = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!open || document.activeElement === close.current) return;
    const from = document.activeElement;
    trigger.current = from instanceof HTMLElement && from !== document.body ? from : null;
    close.current?.focus();
  }, [open]);
  const dismiss = () => {
    closeAddPanel();
    const back = trigger.current;
    (back?.isConnected ? back : document.querySelector<HTMLElement>('[data-testid="add-panel-open"]'))?.focus();
  };
  if (!open) return null;
  return (
    <section className={`panel library add-panel${simple ? ' simple' : ''}`} aria-label="Add" data-testid="add-panel" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); dismiss(); } }}>
      <div className="add-head">
        <h2 className="panel-title">Add</h2>
        {!simple && <button type="button" className={`icon-btn${pinned ? ' on' : ''}`} aria-pressed={pinned} title={pinned ? 'Unpin: close after each add' : 'Pin: keep open to add several'} data-testid="add-panel-pin" onClick={() => useWorkspace.setState({ addPinned: !pinned })}>
          {pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </button>}
        <button type="button" className="icon-btn" aria-label="Close" title="Close (Esc)" ref={close} data-testid="add-panel-close" onClick={dismiss}><X size={15} /></button>
      </div>
      {simple && <CookieLibrary onPicked={addDone} />}
      {simple && (
        <div className="add-ways">
          {([['studio', 'Simple shape', Shapes], ['picture', 'Your picture', Image], ['text', 'Words', Type]] as const).map(([page, label, Icon]) => (
            <button key={page} type="button" className="btn btn-small" data-testid={`add-from-${page}`} onClick={() => { closeAddPanel(); openPage(page satisfies PageId); }}><Icon aria-hidden /> {label}</button>
          ))}
        </div>
      )}
      {!simple && <>
      <h2 className="panel-title">Basic shapes</h2>
      <div className="library-grid">
        {primitiveKinds.map((k) => (
          <button
            key={k}
            type="button"
            className="library-item"
            title={`${primitiveDefs[k].label}: ${primitiveDefs[k].description}. Click to pick it up, or drag it into the view.`}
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
      <AddFile />
      {stamps && <CookieLibrary onPicked={addDone} />}
      </>}
      {/* Without a stamp there is nothing to put a shape on. */}
      {stamps && <ArtworkPalette onAdded={addDone} />}
    </section>
  );
}

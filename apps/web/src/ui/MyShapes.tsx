/**
 * "My shapes" (W-11): the person's own cookie drawings, above the ready-made ones in the Add panel, and
 * "Save as my shape" on a cookie. A click adds the whole cookie to the design, with the size and the
 * settings it was saved with; dragged onto a stamp, its lines go on that stamp as a ready-made shape does.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { BookmarkPlus, Ellipsis, FileDown, FileUp, TextCursorInput, Trash2, X } from 'lucide-react';
import { contourDefaults } from '@charm-studio/defaults';
import { addSavedCookie, savedCookie, savedCookieProblem, type NodeId } from '@charm-studio/document';
import { downloadBytes } from '@charm-studio/io';
import { SHAPE_NAME_MAX, type ShapeCard } from '@charm-studio/persistence';
import { fitWhenReady, roomForSet, setSelection } from '../state/actions';
import { docStore, staysHere, toast, useApp } from '../state/app';
import { artDrag, setArtDrag } from '../state/artDrag';
import { artItem, clickToCarry } from '../state/carry';
import { ART_LIBRARY_MIME, libraryFile, loadedLoops, loadLoops, mineId } from '../state/cookieLibrary';
import { closePages, openImport } from '../state/pages';
import { cookieShapeOf, shapesFileName } from '../state/shapesFile';
import { deleteShape, openCookieShape, refreshShapes, renameShape, saveCookieShape, shapeProblem, shapesFromFile, shapesToFile, useShapeLibrary } from '../state/shapeLibrary';
import { useAppTab, useSimple } from '../state/uiMode';
import { plural } from '../state/wording';
import { useWorkspace } from '../state/workspace';
import { MenuButton, showMenu, type MenuEntries } from './ContextMenu';
import { dialogFocus, trapTab } from './dialogFocus';
import { Problem } from './Problem';
import { SharedLine } from './SharedLine';

/** So many are shown before "Show all", so the ready-made shapes stay in sight. */
const FIRST = 4;

/** The drawing in the style of the ready-made shapes: dark lines, with the edge of the cookie. */
export function ShapePicture({ picture: p }: { picture: ShapeCard['picture'] }) {
  return (
    <svg className="mine-picture" viewBox={p.box} aria-hidden="true">
      <path className="mine-edge" d={p.outline} strokeWidth={p.size * 0.018} />
      <path d={p.detail} fillRule="evenodd" />
    </svg>
  );
}

// ---------------------------------------------------------------- saving and naming

type Naming = { kind: 'save'; stampId: NodeId } | { kind: 'rename'; card: ShapeCard };
const useNaming = create<{ open: Naming | null }>(() => ({ open: null }));
export const openSaveShape = (stampId: NodeId): void => useNaming.setState({ open: { kind: 'save', stampId } });

export function SaveShapeButton({ stampId }: { stampId: NodeId }) {
  const why = useApp((s) => savedCookieProblem(s.project, stampId));
  return (
    <button type="button" className="btn" disabled={!!why} title={why ?? 'Keep this cookie in My shapes, to add it to any design'} data-testid="save-my-shape" onClick={() => openSaveShape(stampId)}>
      <BookmarkPlus aria-hidden /> Save as my shape
    </button>
  );
}

export function ShapeNameDialog() {
  const open = useNaming((s) => s.open);
  return open && <NameDialog key={open.kind === 'save' ? open.stampId : open.card.id} what={open} />;
}

function NameDialog({ what }: { what: Naming }) {
  const save = what.kind === 'save';
  // The cookie as it is when the window opens: that is what the picture shows and what is kept.
  const [project] = useState(() => docStore.project);
  const [name, setName] = useState(() => (what.kind === 'rename' ? what.card.name : (project.nodes[what.stampId]?.name ?? '').replace(/\s*stamp$/i, '').slice(0, SHAPE_NAME_MAX) || 'My cookie'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const splitter = useAppTab() === 'splitter';
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);
  const picture = useMemo(() => {
    if (what.kind === 'rename') return what.card.picture;
    try { return cookieShapeOf(savedCookie(project, what.stampId, 'x'), 'x', new Date()).picture; } catch { return null; }
  }, [what, project]);
  const close = () => useNaming.setState({ open: null });
  const submit = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      if (what.kind === 'save') {
        const card = await saveCookieShape(project, what.stampId, name);
        toast(`“${card.name}” is in My shapes now. You can add it to any design.`, 'success', 7000, splitter ? undefined : { label: 'Show My shapes', run: () => useWorkspace.setState({ addOpen: true }) });
      } else if (!(await renameShape(what.card.id, name))) toast('This shape was deleted in another window.', 'info');
      close();
    } catch (e) {
      setError(shapeProblem(save ? 'The shape was not saved.' : 'The name was not changed.', e));
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop" onClick={close}>
      <div ref={dialogFocus} tabIndex={-1} className="modal shape-dialog" role="dialog" aria-modal="true" aria-labelledby="shape-title" data-testid="shape-dialog" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); else trapTab(e, e.currentTarget); }}>
        <div className="modal-head">
          <h2 id="shape-title">{save ? 'Save as my shape' : 'Change the name'}</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close (Esc)" onClick={close}><X size={18} /></button>
        </div>
        <form id="shape-form" className="shape-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {picture && <ShapePicture picture={picture} />}
          <div>
            <label htmlFor="shape-name">Name</label>
            <input ref={input} id="shape-name" type="text" className="text-input" value={name} maxLength={SHAPE_NAME_MAX} autoComplete="off" data-testid="shape-name" onChange={(e) => setName(e.target.value)} />
            {save && <p className="hint">It keeps its lines, size and settings, with its cutter and handle if it has them. You find it under Add, in My shapes.</p>}
          </div>
        </form>
        {error && <div role="alert"><Problem severity="error" message={error} testId="shape-error" /></div>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" form="shape-form" className="btn btn-primary" disabled={busy || !name.trim()} data-testid="shape-save">{save ? 'Save' : 'Change name'}</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- what can be done with a shape

/** Add a kept shape to the design. Outlines alone become a cookie the way a ready-made shape does. */
async function addMyShape(c: ShapeCard): Promise<void> {
  const here = staysHere(`Add ${c.name}`);
  try {
    if (c.kind === 'pieces') return openImport({ file: await libraryFile(mineId(c.id)), name: c.name, longestMm: contourDefaults.targetLongestMm });
    const cookie = await openCookieShape(c.id);
    if (!here()) return;
    closePages();
    roomForSet();
    setSelection([addSavedCookie(docStore, cookie, c.name).stampId]);
    await fitWhenReady();
  } catch (e) {
    toast(shapeProblem(`“${c.name}” was not added.`, e), 'error', 8000);
  }
}

/** Delete a shape, with a way back. False when it is still there. */
export async function deleteMyShape({ id, name }: Pick<ShapeCard, 'id' | 'name'>): Promise<boolean> {
  try {
    const back = await deleteShape(id);
    if (back) toast(`“${name}” is deleted from My shapes. Your designs have not changed.`, 'info', 12000, { label: 'Undo', run: () => void back().catch((e: unknown) => toast(shapeProblem(`“${name}” did not come back.`, e), 'error', 9000)) });
    return true;
  } catch (e) {
    toast(shapeProblem(`“${name}” was not deleted.`, e), 'error', 8000);
    return false;
  }
}

async function saveAll(): Promise<void> {
  try {
    const { bytes, count } = await shapesToFile();
    const name = shapesFileName(new Date());
    downloadBytes(bytes, name, 'application/json');
    toast(`${plural(count, 'shape')} saved in ${name}. On another computer, choose “Add from a file” in My shapes.`, 'success', 8000);
  } catch (e) {
    toast(shapeProblem('Your shapes were not saved to a file.', e), 'error', 9000);
  }
}

async function addFromFile(file: File): Promise<void> {
  try {
    const { added, skipped } = await shapesFromFile(file);
    toast(`${plural(added.length, 'shape')} added to My shapes.${skipped ? ` ${skipped} could not be read and ${skipped === 1 ? 'was' : 'were'} left out.` : ''}`, skipped ? 'warning' : 'success', 7000);
  } catch (e) {
    toast(shapeProblem('No shapes were added.', e), 'error', 9000);
  }
}

// ---------------------------------------------------------------- the list in the Add panel

/** The shapes whose name has every word of `query`. */
export function findMine(cards: readonly ShapeCard[], query: string): ShapeCard[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return cards.filter((c) => words.every((w) => c.name.toLowerCase().includes(w)));
}

export function MyShapes({ query, onPicked }: { query: string; onPicked?: () => void }) {
  const cards = useShapeLibrary((s) => s.cards), problem = useShapeLibrary((s) => s.problem);
  const [all, setAll] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { void refreshShapes(); }, []);
  const found = useMemo(() => findMine(cards ?? [], query), [cards, query]);
  const searching = !!query.trim();
  if (searching && !found.length) return null;
  const shown = all || searching ? found : found.slice(0, FIRST);
  return (
    <section className="mine" aria-labelledby="mine-title" data-testid="my-shapes">
      <div className="mine-head">
        <h3 className="panel-title" id="mine-title">My shapes</h3>
        <MenuButton label={<Ellipsis size={16} aria-hidden />} title="More for My shapes" menu="My shapes" words={false} className="icon-btn" testId="mine-menu" entries={() => [
          { label: 'Save all to a file', hint: 'To keep them safe, or for another computer', icon: FileDown, disabled: !cards?.length, testId: 'mine-save-file', run: () => void saveAll() },
          { label: 'Add from a file', hint: 'Shapes saved on another computer', icon: FileUp, testId: 'mine-open-file', run: () => file.current?.click() },
        ]} />
        <input ref={file} type="file" hidden accept=".json,application/json" data-testid="mine-file" onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void addFromFile(f);
        }} />
      </div>
      <SharedLine kind="shapes" />
      {problem && <Problem severity="warning" message={problem} testId="mine-problem" />}
      {cards && !cards.length && !problem && <p className="mine-empty" data-testid="mine-empty">Nothing here yet. Choose a cookie you made and press “Save as my shape”.</p>}
      {shown.length > 0 && <div className="library-grid library-shapes" data-testid="mine-list">{shown.map((c) => <Tile key={c.id} c={c} onPicked={onPicked} />)}</div>}
      {found.length > shown.length && <button type="button" className="btn btn-small add-more" data-testid="mine-all" onClick={() => setAll(true)}>Show all {found.length}</button>}
    </section>
  );
}

function Tile({ c, onPicked }: { c: ShapeCard; onPicked?: () => void }) {
  const simple = useSimple(), id = mineId(c.id);
  const more = (): MenuEntries => [
    { label: 'Change the name', icon: TextCursorInput, testId: 'mine-rename', run: () => useNaming.setState({ open: { kind: 'rename', card: c } }) },
    { label: 'Delete', icon: Trash2, danger: true, testId: 'mine-delete', run: () => void deleteMyShape(c) },
  ];
  const direct = () => { void addMyShape(c); onPicked?.(); };
  return (
    <div className="mine-tile" data-testid="mine-tile" onContextMenu={(e) => { e.preventDefault(); showMenu(e.clientX, e.clientY, c.name, more()); }}>
      <button type="button" className="library-item library-shape" draggable aria-label={`${c.name}, my shape`} title={`Click to add ${c.name}, or drag its lines onto a stamp`} data-testid="mine-add"
        onPointerEnter={() => void loadLoops(id)}
        onDragStart={(e) => {
          e.dataTransfer.setData(ART_LIBRARY_MIME, id);
          e.dataTransfer.effectAllowed = 'copy';
          const drag = { label: c.name, outlines: loadedLoops(id) ?? [] };
          setArtDrag(drag);
          if (!drag.outlines.length) void loadLoops(id).then((outlines) => { if (artDrag() === drag) setArtDrag({ ...drag, outlines }); });
        }}
        onDragEnd={() => { setArtDrag(null); onPicked?.(); }}
        // A whole cookie is added at once. Outlines go in hand in the 3D Editor, as a ready-made shape does.
        onClick={(e) => (simple || c.kind === 'cookie' ? direct() : clickToCarry(e, artItem({ kind: 'library', id }, c.name, { text: 'New cookie set instead', run: () => void addMyShape(c) }), direct))}>
        <ShapePicture picture={c.picture} />
        <span>{c.name}</span>
      </button>
      <MenuButton label={<Ellipsis size={16} aria-hidden />} title={`More for ${c.name}`} menu={c.name} words={false} className="icon-btn mine-more" testId="mine-more" entries={more} />
    </div>
  );
}

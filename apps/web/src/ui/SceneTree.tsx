import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Cookie, Eye, EyeOff, FolderOpen, GripVertical, Image, MoreHorizontal, Layers, Scissors, Lock, LockOpen, PenTool, Plus, Shapes, Spline, Stamp, TextCursorInput, Trash2, Type } from 'lucide-react';
import { commands, isEffectivelyLocked, isPiece, sideOf, type Project, type DesignEntity, type NodeId, type SceneNode, type StampNode } from '@charm-studio/document';
import { docStore, toast, useApp } from '../state/app';
import { usePose } from '../pose/pose';
import { deleteSelection, resetWorkplane, setSelection, toggleSelection } from '../state/actions';
import { ArrangePieces } from './ArrangePieces';
import { ChosenParts } from './ChosenParts';
import { showMenu } from './ContextMenu';
import { PrimitiveIcon } from './icons';
import { openAddPanel } from './Library';
import { showObjectMenu } from './objectMenu';
import { focusProperties } from './openPanel';
import { openPage } from '../state/pages';
import { NumberField } from './NumberField';
import { useOpenProject } from './Welcome';
import { removePieces, setPiecesHeight, renamePiece, setPiecesHidden, setPiecesLocked, showStamp } from '../state/artwork';
import { colourOf } from '../state/sameShape';
import { useShared } from '../state/sharedModel';
import { useSimple } from '../state/uiMode';
import { PiecePicture, partPicture } from './PartPicture';
import { PieceRows } from './PieceRows';
import { MechIcon, mechKind } from '../mechanical/MechIcon';
import { pieceName, plainKind } from './simpleParts';
import { clearPieces, selectPieces, useWorkspace } from '../state/workspace';
import { Tap } from './Tap';

/** In the 3D Editor, while there is nothing. */
function OpenFile() {
  const [input, open] = useOpenProject('empty-open-input');
  return <>{input}<button type="button" className="btn btn-primary" data-testid="empty-open" onClick={open}><FolderOpen size={15} aria-hidden /> Open a 3D file</button></>;
}

/**
 * Editable scene hierarchy with rename, visibility, locking and drag-to-reparent. In simple mode it
 * is the list of parts at the top of the panel: one line each, with a picture, the eye to show or
 * hide it, and a menu with everything else.
 */
export function SceneTree({ tools }: { /** Buttons at the end of its head. */ tools?: React.ReactNode }) {
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const simple = useSimple();
  const { rows, count } = useListed();
  const posing = usePose((s) => !!s.step), idle = useApp((s) => s.selection.length === 0) && !posing;
  // A model on its way here from another step: not empty, only not there yet.
  const coming = useShared((s) => !!s.busy);
  return (
    <section className={`panel tree${simple ? ' simple' : ''}`} aria-label="Parts">
      <div className="tree-head">
        <h2 className="panel-title">
          Parts <span className="count">{count || ''}</span>
        </h2>
        {tools}
      </div>
      <div
        className="tree-body"
        role={project.rootIds.length ? 'tree' : undefined}
        aria-label={project.rootIds.length ? 'Parts' : undefined}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const id = e.dataTransfer.getData('application/x-charm-studio-node');
          if (id && e.target === e.currentTarget) moveNode(id, null);
        }}
      >
        {project.rootIds.length === 0 && !coming && (
          <div className="empty tree-empty">
            <p>{simple ? 'The parts you make are listed here.' : 'Nothing here yet.'}</p>
            {simple
              ? <><button type="button" className="btn btn-primary" data-testid="empty-new-cookie" onClick={() => openPage('studio')}><Cookie size={15} aria-hidden /> New cookie cutter</button>
                <button type="button" className="btn" data-testid="empty-picture" onClick={() => openPage('picture')}><Image size={15} aria-hidden /> Use a picture</button></>
              : <><OpenFile /><button type="button" className="btn" data-testid="empty-add-shape" onClick={openAddPanel}><Plus size={15} aria-hidden /> Add a shape</button></>}
          </div>
        )}
        {rows.map((id) => (
          <TreeRow key={id} id={id} depth={0} nodes={project.nodes} errors={results} first={id === rows[0]} />
        ))}
      </div>
      {!simple && <ChosenParts />}
      {!simple && <ArrangePieces />}
      {!simple && idle && rows.length > 0 && <p className="hint parts-hint"><Tap>Click a part to change it.</Tap></p>}
      {!simple && project.settings.workplane && <button type="button" className="btn" onClick={resetWorkplane}>Build on the plate again</button>}
    </section>
  );
}

/** The parts in the list, and how many a person sees. With stamps and cutters apart the list has the parts that are shown. */
export function useListed(): { rows: NodeId[]; count: number } {
  const project = useApp((s) => s.project), side = useApp((s) => s.side), simple = useSimple();
  const rows = project.rootIds.filter((id) => !project.printing.apart || sideOf(project, id) === side);
  return { rows, count: project.printing.apart ? rows.length : simple ? shownParts(project) : Object.keys(project.nodes).length };
}

/** How many parts a person sees in the list. */
function shownParts(p: Project): number {
  const count = (id: NodeId): number => { const n = p.nodes[id]!; return 1 + (n.kind === 'group' && !isPiece(n) ? n.childIds.reduce((s, c) => s + count(c), 0) : 0); };
  return p.rootIds.reduce((s, id) => s + count(id), 0);
}

function moveNode(id: NodeId, parent: NodeId | null) {
  try {
    commands.reparent(docStore, id, parent);
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'warning');
  }
}

function TreeRow({ id, depth, nodes, errors, first = false }: { id: NodeId; depth: number; nodes: Record<NodeId, SceneNode>; errors: Map<NodeId, { error?: string }>; first?: boolean }) {
  const n = nodes[id];
  const selected = useApp((s) => s.selection.includes(id));
  // One row is the Tab stop: the selected one, or the first row when nothing is selected.
  const tabStop = useApp((s) => (s.selection.length ? s.selection[s.selection.length - 1] === id : first));
  const hovered = useApp((s) => s.hoverId === id);
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  // A stamp's artwork pieces are listed under it (W-10): folded until opened, and opened while one
  // of its pieces is selected (in the 2D view, the panel or here).
  const [piecesOpen, setPiecesOpen] = useState(false);
  const piecesSelected = useWorkspace((s) => s.pieceSel.stampId === id && s.pieceSel.ids.length > 0);
  const simple = useSimple(), locked = useApp((s) => isEffectivelyLocked(s.project, id));
  // What is chosen in the 3D view or elsewhere is always in sight here.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { if (tabStop && selected) row.current?.scrollIntoView({ block: 'nearest' }); }, [tabStop, selected]);
  if (!n) return null;
  // A cut piece is one part to look at; what it is made of shows with all tools.
  const whole = n.kind !== 'group' || (simple && isPiece(n));
  const pieces = n.kind === 'stamp' ? n.artwork.design?.entities ?? [] : [];
  const showPieces = pieces.length > 0 && (piecesOpen || piecesSelected);
  const err = errors.get(id)?.error;
  const togglePieces = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPiecesOpen(!showPieces);
    if (showPieces && piecesSelected) clearPieces();
  };
  return (
    <>
      <div
        ref={row}
        role="treeitem"
        aria-selected={selected}
        className={`tree-row ${selected ? 'selected' : ''} ${hovered ? 'hovered' : ''} ${n.visible ? '' : 'hidden-node'}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        draggable={!editing}
        data-testid={`tree-${n.name}`}
        onDragStart={(e) => e.dataTransfer.setData('application/x-charm-studio-node', id)}
        onDragOver={(e) => n.kind === 'group' && !isPiece(n) && e.preventDefault()}
        onDrop={(e) => {
          const dragged = e.dataTransfer.getData('application/x-charm-studio-node');
          if (dragged && dragged !== id && n.kind === 'group' && !isPiece(n)) {
            e.stopPropagation();
            moveNode(dragged, id);
          }
        }}
        tabIndex={tabStop ? 0 : -1}
        onPointerEnter={() => useWorkspace.setState({ pointedRow: id })}
        onPointerLeave={() => useWorkspace.setState({ pointedRow: null })}
        onClick={(e) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggleSelection(id) : setSelection([id]))}
        onDoubleClick={() => setEditing(true)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          showObjectMenu(e.clientX, e.clientY, id, { rename: () => setEditing(true) });
        }}
        onKeyDown={(e) => {
          if (editing || e.target !== e.currentTarget) return;
          const k = rowKey(e, e.currentTarget, id, () => setEditing(true));
          if (k) { e.preventDefault(); e.stopPropagation(); }
        }}
      >
        {!whole ? (
          <button type="button" className="icon-btn tiny" aria-label={open ? 'Collapse' : 'Expand'} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : pieces.length > 0 && !simple ? (
          <button type="button" className="icon-btn tiny" aria-label={showPieces ? 'Hide the artwork pieces' : 'Show the artwork pieces'} aria-expanded={showPieces}
            data-testid={`tree-pieces-toggle-${n.name}`} title={`${pieces.length} artwork piece${pieces.length === 1 ? '' : 's'}`}
            onClick={togglePieces}>
            {showPieces ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <NodePicture n={n} nodes={nodes} simple={simple} />
        )}
        {editing ? (
          <input
            className="tree-rename"
            autoFocus
            aria-label="Part name"
            defaultValue={n.name}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => {
              commands.rename(docStore, id, e.target.value);
              setEditing(false);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key !== 'Enter' && e.key !== 'Escape') return;
              e.preventDefault();
              const parent = e.currentTarget.closest<HTMLElement>('.tree-row');
              if (e.key === 'Enter') e.currentTarget.blur();
              else setEditing(false);
              requestAnimationFrame(() => parent?.focus());
            }}
          />
        ) : (
          <span className="tree-name" title={err ? `Error: ${err}` : n.name}>
            <span className="tree-label">{n.name}</span>
            {!whole && <span className="tag">{n.kind === 'group' && n.op === 'intersect' ? 'intersect' : 'group'}</span>}
            {n.role === 'hole' && <span className="tag tag-hole">{simple ? 'cut-out' : 'hole'}</span>}
            {err && <span className="tag tag-error">{simple ? 'needs a fix' : 'error'}</span>}
            {simple && !n.visible && <span className="tag">hidden</span>}
            {simple && n.locked && <span className="tag">locked</span>}
          </span>
        )}
        {simple && pieces.length > 0 && (
          <button type="button" className="btn btn-small tree-count" aria-expanded={showPieces} data-testid={`tree-pieces-toggle-${n.name}`} title={showPieces ? 'Close the list of pieces' : 'Show the pieces of the picture'} onClick={togglePieces}>
            {pieces.length} piece{pieces.length === 1 ? '' : 's'}{showPieces ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
          </button>
        )}
        {simple ? !editing && (
          <RowActions name={n.name} chosen={selected} visible={n.visible} hide={() => commands.setVisible(docStore, [id], !n.visible)}
            menu={(at) => { const r = at.getBoundingClientRect(); showObjectMenu(r.right - 200, r.bottom + 4, id, { rename: () => setEditing(true) }); }} />
        ) : <>
        <button
          type="button"
          className="icon-btn tiny"
          title={n.locked ? 'Unlock' : 'Lock'}
          aria-label={n.locked ? 'Unlock' : 'Lock'}
          onClick={(e) => { e.stopPropagation(); commands.setLocked(docStore, [id], !n.locked); }}
        >
          {n.locked ? <Lock size={13} /> : <LockOpen size={13} className="dim" />}
        </button>
        <button
          type="button"
          className="icon-btn tiny"
          title={n.visible ? 'Hide' : 'Show'}
          aria-label={n.visible ? 'Hide' : 'Show'}
          onClick={(e) => { e.stopPropagation(); commands.setVisible(docStore, [id], !n.visible); }}
        >
          {n.visible ? <Eye size={13} /> : <EyeOff size={13} />}
        </button>
        <button type="button" className="icon-btn tiny" title="Delete. Undo brings it back" aria-label={`Delete ${n.name}`} disabled={locked} data-testid={selected ? 'row-delete' : undefined}
          onClick={(e) => { e.stopPropagation(); setSelection([id]); deleteSelection(); }}>
          <Trash2 size={13} />
        </button>
        </>}
      </div>
      {n.kind === 'group' && !whole && open && n.childIds.map((c) => <TreeRow key={c} id={c} depth={depth + 1} nodes={nodes} errors={errors} />)}
      {n.kind === 'stamp' && showPieces && <div role="group" aria-label={`${simple ? 'Picture' : 'Artwork'} of ${n.name}`}><PieceRows stamp={n} depth={depth + 1} keys={rowKey} row={(e, i, at) => <PieceRow key={e.id} stamp={n} e={e} i={i} depth={at} />} /></div>}
    </>
  );
}

/** The picture of a part in simple mode; its icon otherwise, or when it has no picture. */
function NodePicture({ n, nodes, simple }: { n: SceneNode; nodes: Record<NodeId, SceneNode>; simple: boolean }) {
  const picture = simple ? partPicture(n, nodes, 22) : null;
  if (picture) return <span className="tree-icon picture" title={plainKind(n)}>{picture}</span>;
  return (
      <span className="tree-icon" style={{ color: n.role === 'hole' ? '#8a94a6' : colourOf(n, docStore.project) }}>
        {n.kind === 'mesh' || n.kind === 'profile' ? <Shapes size={16} /> : n.kind === 'stamp' ? <Stamp size={16} /> : n.kind === 'cutter' ? <Cookie size={16} /> : n.kind === 'handle' ? <GripVertical size={16} /> : n.kind === 'text' ? <Type size={16} /> : n.kind === 'sketch' ? <PenTool size={16} /> : n.kind === 'loft' ? <Layers size={16} /> : n.kind === 'sweep' ? <Spline size={16} /> : n.kind === 'lockPart' ? <Lock size={16} /> : n.kind === 'group' ? <Scissors size={16} /> : n.kind === 'imported' ? <Shapes size={16} /> : n.kind === 'mechanical' ? <MechIcon kind={mechKind(n.part)} size={16} /> : <PrimitiveIcon kind={n.primitive} size={16} />}
      </span>
  );
}

/** The end of a row: show or hide it, and the menu with the rest. The keyboard reaches them in the chosen row. */
function RowActions({ name, chosen, visible, disabled = false, hide, menu, piece }: { name: string; chosen: boolean; visible: boolean; disabled?: boolean; hide: () => void; menu: (at: HTMLElement) => void; piece?: number }) {
  const eye = visible ? 'Hide' : 'Show', test = (id: string) => (piece === undefined ? (chosen ? `row-${id}` : undefined) : `tree-piece-${id}-${piece}`);
  return (
    <span className="tree-actions" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <button type="button" className={`icon-btn${visible ? '' : ' off'}`} tabIndex={chosen ? 0 : -1} disabled={disabled} aria-label={`${eye} ${name}`} title={eye} data-testid={test('hide')} onClick={hide}>{visible ? <Eye aria-hidden /> : <EyeOff aria-hidden />}</button>
      <button type="button" className="icon-btn" tabIndex={chosen ? 0 : -1} disabled={disabled} aria-haspopup="menu" aria-label={`More for ${name}`} title="Name, lock, copy, delete" data-testid={test('menu')} onClick={(e) => menu(e.currentTarget)}><MoreHorizontal aria-hidden /></button>
    </span>
  );
}

/**
 * One artwork piece of a stamp (W-10): click selects it (Shift or Ctrl adds), the same selection as
 * the 2D view and the panel. Double-click or F2 renames. Height, hide and delete have their own row.
 */
function PieceRow({ stamp, e, i, depth }: { stamp: StampNode; e: DesignEntity; i: number; depth: number }) {
  const locked = useApp((s) => isEffectivelyLocked(s.project, stamp.id));
  const selected = useWorkspace((s) => s.pieceSel.stampId === stamp.id && s.pieceSel.ids.includes(e.id));
  const [editing, setEditing] = useState(false);
  const d = stamp.artwork.design!;
  const height = d.treatments.find((t) => t.id === e.treatmentId)?.heightMm;
  const simple = useSimple();
  const name = simple ? pieceName(e, i) : e.name ?? `Piece ${i + 1}`;
  const pick = (add: boolean) => {
    selectPieces(stamp, [e.id], add);
    showStamp(stamp.id);
  };
  return (
    <div role="treeitem" aria-selected={selected} tabIndex={-1}
      className={`tree-row piece-row ${selected ? 'selected' : ''} ${e.excluded ? 'hidden-node' : ''}`}
      style={{ paddingLeft: 6 + depth * 14 }} data-testid={`tree-piece-${i}`}
      onClick={(ev) => pick(ev.shiftKey || ev.ctrlKey || ev.metaKey)}
      onDoubleClick={() => !locked && setEditing(true)}
      onKeyDown={(ev) => {
        if (editing || ev.target !== ev.currentTarget) return;
        if (ev.key === 'F2') { if (!locked) setEditing(true); ev.preventDefault(); ev.stopPropagation(); return; }
        const k = rowKey(ev, ev.currentTarget, stamp.id, () => setEditing(true), true);
        if (k) { ev.preventDefault(); ev.stopPropagation(); }
      }}>
      {simple ? <span className="tree-icon picture"><PiecePicture design={d} ids={[e.id]} size={20} /></span> : <span className="tree-icon">{e.kind === 'stroke' ? <Spline size={14} /> : e.text ? <Type size={14} /> : <Shapes size={14} />}</span>}
      {editing ? (
        <input className="tree-rename" autoFocus defaultValue={name} aria-label="Piece name" data-testid="tree-piece-rename" onClick={(ev) => ev.stopPropagation()}
          onBlur={(ev) => { renamePiece(stamp.id, e.id, ev.target.value); setEditing(false); }}
          onKeyDown={(ev) => {
            ev.stopPropagation();
            if (ev.key !== 'Enter' && ev.key !== 'Escape') return;
            ev.preventDefault();
            const parent = ev.currentTarget.closest<HTMLElement>('.tree-row');
            if (ev.key === 'Enter') ev.currentTarget.blur();
            else setEditing(false);
            requestAnimationFrame(() => parent?.focus());
          }} />
      ) : (
        <span className="tree-name" title={name}>
          <span className="tree-label">{name}</span>
          {e.groupId && !simple && <span className="tag">group</span>}
          {simple && e.excluded && <span className="tag">hidden</span>}
          {simple && e.locked && <span className="tag">locked</span>}
        </span>
      )}
      {!editing && <div className="piece-controls" onClick={(ev) => ev.stopPropagation()} onDoubleClick={(ev) => ev.stopPropagation()}>
        {height !== undefined && <NumberField label={name + (stamp.settings.mode === 'emboss' ? ' depth' : ' height')} value={height} min={0.1} step={0.1} disabled={locked || e.locked} testId={`design-height-${i}`} onCommit={(v) => setPiecesHeight(stamp.id, [e.id], v) ? undefined : 'Could not change this piece.'} />}
        {!simple && <><button type="button" className="icon-btn" disabled={locked || e.locked} title={e.excluded ? 'Show piece' : 'Hide piece'}
          aria-label={e.excluded ? 'Show piece' : 'Hide piece'} data-testid={`tree-piece-hide-${i}`} onClick={() => setPiecesHidden(stamp.id, [e.id], !e.excluded)}>
          {e.excluded ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
        <button type="button" className="icon-btn" disabled={locked || e.locked} title="Delete piece" aria-label="Delete piece"
          data-testid={`design-delete-${i}`} onClick={() => removePieces(stamp.id, [e.id])}><Trash2 size={15} /></button></>}
      </div>}
      {simple ? !editing && (
        <RowActions piece={i} name={name} chosen={selected} visible={!e.excluded} disabled={locked}
          hide={() => setPiecesHidden(stamp.id, [e.id], !e.excluded)}
          menu={(at) => {
            const r = at.getBoundingClientRect();
            showMenu(r.right - 200, r.bottom + 4, name, [
              { label: 'Rename', icon: TextCursorInput, testId: 'menu-rename', run: () => setEditing(true) },
              { label: e.locked ? 'Unlock' : 'Lock', icon: e.locked ? LockOpen : Lock, testId: 'menu-lock', run: () => setPiecesLocked(stamp.id, [e.id], !e.locked) },
              'separator',
              { label: 'Delete', icon: Trash2, danger: true, why: !!e.locked && 'Locked. Unlock it first', testId: 'menu-delete', run: () => removePieces(stamp.id, [e.id]) },
            ]);
          }} />
      ) : <>
      <button type="button" className="icon-btn tiny" disabled={locked} title={e.locked ? 'Unlock piece' : 'Lock piece'} aria-label={e.locked ? 'Unlock piece' : 'Lock piece'}
        data-testid={`tree-piece-lock-${i}`} onClick={(ev) => { ev.stopPropagation(); setPiecesLocked(stamp.id, [e.id], !e.locked); }}>
        {e.locked ? <Lock size={12} /> : <LockOpen size={12} className="dim" />}
      </button>
      </>}
    </div>
  );
}

/**
 * Keys on a focused object row (W-14 S6). Up and Down move to the next row and select it, Home and
 * End go to the first and last row, F2 renames, Enter goes on to the properties beside it (Escape there
 * comes back), and the Menu key or Shift+F10 opens the right-click menu. Returns whether the key was used. Delete, Ctrl+D and
 * the other object shortcuts are the app's own and work here as everywhere.
 */
function rowKey(e: React.KeyboardEvent, row: HTMLElement, id: NodeId, rename: () => void, piece = false): boolean {
  const rows = [...(row.closest('.tree-body')?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])];
  const at = rows.indexOf(row);
  const go = (to: number) => {
    const next = rows[Math.max(0, Math.min(rows.length - 1, to))];
    if (!next || next === row) return;
    next.focus();
    next.click();
  };
  if (e.key === ' ') row.click();
  else if (e.key === 'ArrowDown') go(at + 1);
  else if (e.key === 'ArrowUp') go(at - 1);
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(rows.length - 1);
  else if (e.key === 'F2') rename();
  else if (e.key === 'Enter') { if (!piece) setSelection([id]); requestAnimationFrame(focusProperties); }
  else if (!piece && (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) {
    const r = row.getBoundingClientRect();
    showObjectMenu(r.left + 24, r.bottom, id, { rename });
  } else return false;
  return true;
}

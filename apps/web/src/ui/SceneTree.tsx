import { useState } from 'react';
import { ChevronDown, ChevronRight, Cookie, Eye, EyeOff, GripVertical, Layers, Lock, LockOpen, PenTool, Plus, Shapes, Spline, Stamp, Type } from 'lucide-react';
import { commands, type DesignEntity, type NodeId, type SceneNode, type StampNode } from '@charm-studio/document';
import { docStore, toast, useApp } from '../state/app';
import { setSelection, toggleSelection } from '../state/actions';
import { PrimitiveIcon } from './icons';
import { openAddPanel } from './Library';
import { showObjectMenu } from './objectMenu';
import * as A from '../state/actions';
import { openPage } from '../state/pages';
import { renamePiece, setPiecesHidden, setPiecesLocked, showStamp } from '../state/artwork';
import { livePieces, selectPieces, useWorkspace } from '../state/workspace';

/** Editable scene hierarchy with rename, visibility, locking and drag-to-reparent. */
export function SceneTree() {
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  return (
    <section className="panel tree" aria-label="Objects">
      <div className="tree-head">
        <h2 className="panel-title">
          Objects <span className="count">{Object.keys(project.nodes).length}</span>
        </h2>
        <button type="button" className="btn btn-small" data-testid="add-panel-open" title="Add a shape or stamp artwork" onClick={openAddPanel}><Plus size={14} aria-hidden /> Add</button>
      </div>
      <div
        className="tree-body"
        role={project.rootIds.length ? 'tree' : undefined}
        aria-label={project.rootIds.length ? 'Objects' : undefined}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const id = e.dataTransfer.getData('application/x-charm-studio-node');
          if (id && e.target === e.currentTarget) moveNode(id, null);
        }}
      >
        {project.rootIds.length === 0 && (
          <div className="empty tree-empty">
            <p>Nothing here yet.</p>
            <button type="button" className="btn btn-primary" data-testid="empty-new-cookie" onClick={() => openPage('studio')}><Cookie size={15} aria-hidden /> New cookie cutter</button>
            <button type="button" className="btn" data-testid="empty-add-shape" onClick={openAddPanel}><Plus size={15} aria-hidden /> Add a shape</button>
          </div>
        )}
        {project.rootIds.map((id) => (
          <TreeRow key={id} id={id} depth={0} nodes={project.nodes} errors={results} first={id === project.rootIds[0]} />
        ))}
      </div>
    </section>
  );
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
  if (!n) return null;
  const pieces = n.kind === 'stamp' ? n.artwork.design?.entities ?? [] : [];
  const showPieces = pieces.length > 0 && (piecesOpen || piecesSelected);
  const err = errors.get(id)?.error;
  return (
    <>
      <div
        role="treeitem"
        aria-selected={selected}
        className={`tree-row ${selected ? 'selected' : ''} ${hovered ? 'hovered' : ''} ${n.visible ? '' : 'hidden-node'}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        draggable={!editing}
        data-testid={`tree-${n.name}`}
        onDragStart={(e) => e.dataTransfer.setData('application/x-charm-studio-node', id)}
        onDragOver={(e) => n.kind === 'group' && e.preventDefault()}
        onDrop={(e) => {
          const dragged = e.dataTransfer.getData('application/x-charm-studio-node');
          if (dragged && dragged !== id && n.kind === 'group') {
            e.stopPropagation();
            moveNode(dragged, id);
          }
        }}
        tabIndex={tabStop ? 0 : -1}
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
        {n.kind === 'group' ? (
          <button type="button" className="icon-btn tiny" aria-label={open ? 'Collapse' : 'Expand'} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : pieces.length > 0 ? (
          <button type="button" className="icon-btn tiny" aria-label={showPieces ? 'Hide the artwork pieces' : 'Show the artwork pieces'} aria-expanded={showPieces}
            data-testid={`tree-pieces-toggle-${n.name}`} title={`${pieces.length} artwork piece${pieces.length === 1 ? '' : 's'}`}
            onClick={(e) => { e.stopPropagation(); setPiecesOpen(!showPieces); if (showPieces && piecesSelected) useWorkspace.setState({ pieceSel: { stampId: null, ids: [] } }); }}>
            {showPieces ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <span className="tree-icon" style={{ color: n.role === 'hole' ? '#8a94a6' : n.color }}>
            {n.kind === 'profile' ? <Shapes size={16} /> : n.kind === 'stamp' ? <Stamp size={16} /> : n.kind === 'cutter' ? <Cookie size={16} /> : n.kind === 'handle' ? <GripVertical size={16} /> : n.kind === 'text' ? <Type size={16} /> : n.kind === 'sketch' ? <PenTool size={16} /> : n.kind === 'loft' ? <Layers size={16} /> : n.kind === 'sweep' ? <Spline size={16} /> : <PrimitiveIcon kind={n.primitive} size={16} />}
          </span>
        )}
        {editing ? (
          <input
            className="tree-rename"
            autoFocus
            defaultValue={n.name}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => {
              commands.rename(docStore, id, e.target.value);
              setEditing(false);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') setEditing(false);
            }}
          />
        ) : (
          <span className="tree-name" title={err ? `Error: ${err}` : n.name}>
            <span className="tree-label">{n.name}</span>
            {n.kind === 'group' && <span className="tag">{n.op === 'intersect' ? 'intersect' : 'group'}</span>}
            {n.role === 'hole' && <span className="tag tag-hole">hole</span>}
            {err && <span className="tag tag-error">error</span>}
          </span>
        )}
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
      </div>
      {n.kind === 'group' && open && n.childIds.map((c) => <TreeRow key={c} id={c} depth={depth + 1} nodes={nodes} errors={errors} />)}
      {n.kind === 'stamp' && showPieces && <div role="group" aria-label={`Artwork of ${n.name}`}>{pieces.map((e, i) => <PieceRow key={e.id} stamp={n} e={e} i={i} depth={depth + 1} />)}</div>}
    </>
  );
}

/**
 * One artwork piece of a stamp (W-10): click selects it (Shift or Ctrl adds), the same selection as
 * the 2D view and the panel; double-click or F2 renames; lock and leave-out buttons. Its height
 * above the stamp's working face is shown beside the name.
 */
function PieceRow({ stamp, e, i, depth }: { stamp: StampNode; e: DesignEntity; i: number; depth: number }) {
  const selected = useWorkspace((s) => livePieces(stamp, s.pieceSel).includes(e.id));
  const [editing, setEditing] = useState(false);
  const d = stamp.artwork.design!;
  const height = d.treatments.find((t) => t.id === e.treatmentId)?.heightMm;
  const name = e.name ?? `Piece ${i + 1}`;
  const pick = (add: boolean) => {
    selectPieces(stamp, [e.id], add);
    showStamp(stamp.id);
  };
  return (
    <div role="treeitem" aria-selected={selected} tabIndex={-1}
      className={`tree-row piece-row ${selected ? 'selected' : ''} ${e.excluded ? 'hidden-node' : ''}`}
      style={{ paddingLeft: 6 + depth * 14 }} data-testid={`tree-piece-${i}`}
      onClick={(ev) => pick(ev.shiftKey || ev.ctrlKey || ev.metaKey)}
      onDoubleClick={() => !stamp.locked && setEditing(true)}
      onKeyDown={(ev) => {
        if (editing || ev.target !== ev.currentTarget) return;
        if (ev.key === 'F2') { if (!stamp.locked) setEditing(true); ev.preventDefault(); ev.stopPropagation(); return; }
        const k = rowKey(ev, ev.currentTarget, stamp.id, () => setEditing(true), true);
        if (k) { ev.preventDefault(); ev.stopPropagation(); }
      }}>
      <span className="tree-icon">{e.kind === 'stroke' ? <Spline size={14} /> : e.text ? <Type size={14} /> : <Shapes size={14} />}</span>
      {editing ? (
        <input className="tree-rename" autoFocus defaultValue={name} aria-label="Piece name" data-testid="tree-piece-rename" onClick={(ev) => ev.stopPropagation()}
          onBlur={(ev) => { renamePiece(stamp.id, e.id, ev.target.value); setEditing(false); }}
          onKeyDown={(ev) => {
            ev.stopPropagation();
            if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur();
            if (ev.key === 'Escape') setEditing(false);
          }} />
      ) : (
        <span className="tree-name" title={`${name}${e.kind === 'stroke' ? ' (line)' : ''}${height !== undefined ? ` · ${height} mm above the stamp face` : ''}`}>
          <span className="tree-label">{name}</span>
          {e.groupId && <span className="tag">group</span>}
          {height !== undefined && <span className="tag tag-height">{height} mm</span>}
        </span>
      )}
      <button type="button" className="icon-btn tiny" disabled={stamp.locked} title={e.locked ? 'Unlock piece' : 'Lock piece'} aria-label={e.locked ? 'Unlock piece' : 'Lock piece'}
        data-testid={`tree-piece-lock-${i}`} onClick={(ev) => { ev.stopPropagation(); setPiecesLocked(stamp.id, [e.id], !e.locked); }}>
        {e.locked ? <Lock size={12} /> : <LockOpen size={12} className="dim" />}
      </button>
      <button type="button" className="icon-btn tiny" disabled={stamp.locked || e.locked} title={e.excluded ? 'Build this piece again' : 'Leave this piece out of the stamp'}
        aria-label={e.excluded ? 'Build piece' : 'Leave piece out'} data-testid={`tree-piece-hide-${i}`}
        onClick={(ev) => { ev.stopPropagation(); setPiecesHidden(stamp.id, [e.id], !e.excluded); }}>
        {e.excluded ? <EyeOff size={12} /> : <Eye size={12} />}
      </button>
    </div>
  );
}

/**
 * Keys on a focused object row (W-14 S6). Up and Down move to the next row and select it, Home and
 * End go to the first and last row, F2 renames, Enter fits the object in the view, and the Menu
 * key or Shift+F10 opens the right-click menu. Returns whether the key was used. Delete, Ctrl+D and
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
  if (e.key === 'ArrowDown') go(at + 1);
  else if (e.key === 'ArrowUp') go(at - 1);
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(rows.length - 1);
  else if (e.key === 'F2') rename();
  else if (e.key === 'Enter') { if (!piece) setSelection([id]); A.fitSelection(); }
  else if (!piece && (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) {
    const r = row.getBoundingClientRect();
    showObjectMenu(r.left + 24, r.bottom, id, { rename });
  } else return false;
  return true;
}

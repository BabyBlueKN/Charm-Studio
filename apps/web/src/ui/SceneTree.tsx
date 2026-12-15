import { useState } from 'react';
import { ChevronDown, ChevronRight, Cookie, Eye, EyeOff, GripVertical, Layers, Lock, LockOpen, PenTool, Plus, Shapes, Spline, Stamp, Type } from 'lucide-react';
import { commands, type NodeId, type SceneNode } from '@charm-studio/document';
import { docStore, toast, useApp } from '../state/app';
import { setSelection, toggleSelection } from '../state/actions';
import { PrimitiveIcon } from './icons';
import { openAddPanel } from './Library';
import { openPage } from '../state/pages';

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
          <TreeRow key={id} id={id} depth={0} nodes={project.nodes} errors={results} />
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

function TreeRow({ id, depth, nodes, errors }: { id: NodeId; depth: number; nodes: Record<NodeId, SceneNode>; errors: Map<NodeId, { error?: string }> }) {
  const n = nodes[id];
  const selected = useApp((s) => s.selection.includes(id));
  const hovered = useApp((s) => s.hoverId === id);
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  if (!n) return null;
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
        onClick={(e) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggleSelection(id) : setSelection([id]))}
        onDoubleClick={() => setEditing(true)}
      >
        {n.kind === 'group' ? (
          <button type="button" className="icon-btn tiny" aria-label={open ? 'Collapse' : 'Expand'} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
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
    </>
  );
}

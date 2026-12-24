/** The pieces of a stamp in the list. The lines of one Ungroup are one row with their number, which opens (W-68). */
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { DesignEntity, NodeId, StampNode } from '@charm-studio/document';
import { showStamp } from '../state/artwork';
import { listRows } from '../state/lineGroups';
import { selectPieces, useWorkspace } from '../state/workspace';
import { PiecePicture } from './PartPicture';

type Row = (e: DesignEntity, i: number, depth: number) => ReactNode;
type Keys = (e: KeyboardEvent, row: HTMLElement, id: NodeId, rename: () => void, piece?: boolean) => boolean;

export function PieceRows({ stamp, depth, row, keys }: { stamp: StampNode; depth: number; row: Row; keys: Keys }) {
  return <>{listRows(stamp.artwork.design!.entities).map((r) => ('mark' in r ? <LinesRow key={r.mark} stamp={stamp} pieces={r.pieces} depth={depth} row={row} keys={keys} /> : row(r.e, r.i, depth)))}</>;
}

/** So many chosen lines still show while the row is closed. */
const FEW = 2;

function LinesRow({ stamp, pieces, depth, row, keys }: { stamp: StampNode; pieces: { e: DesignEntity; i: number }[]; depth: number; row: Row; keys: Keys }) {
  const [open, setOpen] = useState(false);
  const sel = useWorkspace((s) => s.pieceSel);
  const chosen = pieces.filter((p) => sel.stampId === stamp.id && sel.ids.includes(p.e.id)), all = chosen.length === pieces.length;
  const ids = pieces.map((p) => p.e.id), label = `${pieces.length} pieces`;
  return (
    <>
      <div role="treeitem" aria-selected={all} aria-expanded={open} tabIndex={-1} className={`tree-row piece-row ${all ? 'selected' : ''}`} style={{ paddingLeft: 6 + depth * 14 }} data-testid="tree-lines"
        onClick={(ev) => { selectPieces(stamp, ids, ev.shiftKey || ev.ctrlKey || ev.metaKey); showStamp(stamp.id); }}
        onKeyDown={(ev) => {
          if (ev.target !== ev.currentTarget) return;
          const side = ev.key === 'ArrowRight' || ev.key === 'ArrowLeft';
          if (side) setOpen(ev.key === 'ArrowRight');
          if (side || keys(ev, ev.currentTarget, stamp.id, () => {}, true)) { ev.preventDefault(); ev.stopPropagation(); }
        }}>
        <span className="tree-icon picture"><PiecePicture design={stamp.artwork.design!} ids={ids} size={24} /></span>
        <span className="tree-name" title="The lines Ungroup made. Click to choose them all."><span className="tree-label">{label}</span></span>
        <button type="button" className="icon-btn tiny" aria-label={open ? 'Close the list of pieces' : `Show the ${label}`} aria-expanded={open} data-testid="tree-lines-toggle" onClick={(ev) => { ev.stopPropagation(); setOpen(!open); }}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
      </div>
      {(open ? pieces : chosen.length <= FEW ? chosen : []).map((p) => row(p.e, p.i, depth + 1))}
    </>
  );
}

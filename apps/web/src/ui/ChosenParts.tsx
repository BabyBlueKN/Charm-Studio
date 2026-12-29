/** Under the list of Edit while several parts are chosen (W-82): what can be done with all of them. */
import { Group, Trash2 } from 'lucide-react';
import { isEffectivelyLocked } from '@charm-studio/document';
import { useApp } from '../state/app';
import * as A from '../state/actions';

export function ChosenParts() {
  const count = useApp((s) => s.selection.filter((id) => s.project.nodes[id]).length), locked = useApp((s) => s.selection.every((id) => !s.project.nodes[id] || isEffectivelyLocked(s.project, id)));
  if (count < 2) return null;
  return (
    <div className="chosen-parts" role="group" aria-label={`${count} parts are chosen`} data-testid="chosen-parts">
      <span>{count} chosen</span>
      <button type="button" className="btn" disabled={locked} title="Make one part of them. Undo takes them apart again" data-testid="chosen-group" onClick={() => void A.groupSelection()}><Group aria-hidden /> Group</button>
      <button type="button" className="btn" disabled={locked} title="Delete them. Undo brings them back" data-testid="chosen-delete" onClick={A.deleteSelection}><Trash2 aria-hidden /> Delete</button>
    </div>
  );
}
